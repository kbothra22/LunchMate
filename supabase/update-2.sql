-- LunchMate update 2: profiles and budgets, order status, closed days.
-- Run once in the SQL Editor, after schema.sql and menu.sql. Existing accounts and orders are kept.
-- It is safe to run again.

begin;

-- ---------------------------------------------------------------- tables

-- Optional, and private to the student: the kitchen cannot read it.
create table if not exists public.preferences (
  student_id           uuid primary key references public.accounts (id) on delete cascade,
  weekly_budget_pence  int check (weekly_budget_pence between 100 and 100000),
  diet                 text check (diet in ('vegan', 'vegetarian')),
  avoid                text[] not null default '{}',
  cuisines             text[] not null default '{}',
  size_id              text references public.sizes (id),
  slot                 text,
  handover             text check (handover in ('pickup', 'delivery')),
  pickup_point_id      text references public.pickup_points (id),
  address              text check (char_length(address) <= 200)
);

create table if not exists public.closed_days (
  day     date primary key check (extract(isodow from day) <= 5),
  reason  text not null default '' check (char_length(reason) <= 80)
);

-- Where each lunch has got to. No row means the kitchen has not started it.
create table if not exists public.order_progress (
  order_id    text not null references public.orders (id) on delete cascade,
  lunch_date  date not null,
  stage       text not null check (stage in ('preparing', 'ready', 'collected')),
  primary key (order_id, lunch_date)
);

alter table public.preferences    enable row level security;
alter table public.closed_days    enable row level security;
alter table public.order_progress enable row level security;

drop policy if exists own_preferences on public.preferences;
create policy own_preferences on public.preferences for select to authenticated using (student_id = auth.uid());
drop policy if exists read_closed_days on public.closed_days;
create policy read_closed_days on public.closed_days for select to authenticated using (true);
drop policy if exists see_progress on public.order_progress;
create policy see_progress on public.order_progress for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.student_id = auth.uid() or public.is_kitchen())));

revoke all on public.preferences, public.closed_days, public.order_progress from anon, authenticated;
grant select on public.preferences, public.closed_days, public.order_progress to authenticated;

-- ---------------------------------------------------------------- profile

create or replace function public.save_preferences(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_budget   int  := (p ->> 'weekly_budget_pence')::int;
  v_avoid    text[] := array(select jsonb_array_elements_text(coalesce(p -> 'avoid', '[]'::jsonb)));
  v_cuisines text[] := array(select left(jsonb_array_elements_text(coalesce(p -> 'cuisines', '[]'::jsonb)), 30));
begin
  perform check_student();
  if v_budget is not null and v_budget not between 100 and 100000 then
    raise exception 'Enter a weekly budget from £1 to £1000';
  end if;
  if not v_avoid <@ array['celery', 'eggs', 'gluten', 'lupin', 'milk', 'mustard', 'peanuts', 'sesame', 'soya',
                          'sulphites', 'tree nuts'] or cardinality(v_cuisines) > 20 then
    raise exception 'Check your food preferences';
  end if;
  if nullif(p ->> 'slot', '') is not null and p ->> 'slot' not in ('12:00', '12:30', '13:00', '13:30', '14:00') then
    raise exception 'Choose a lunch time';
  end if;

  insert into preferences (student_id, weekly_budget_pence, diet, avoid, cuisines, size_id, slot, handover,
                           pickup_point_id, address)
  values (auth.uid(), v_budget, nullif(p ->> 'diet', ''), v_avoid, v_cuisines, nullif(p ->> 'size_id', ''),
          nullif(p ->> 'slot', ''), nullif(p ->> 'handover', ''), nullif(p ->> 'pickup_point_id', ''),
          nullif(trim(coalesce(p ->> 'address', '')), ''))
  on conflict (student_id) do update set
    weekly_budget_pence = excluded.weekly_budget_pence, diet = excluded.diet, avoid = excluded.avoid,
    cuisines = excluded.cuisines, size_id = excluded.size_id, slot = excluded.slot, handover = excluded.handover,
    pickup_point_id = excluded.pickup_point_id, address = excluded.address;
end $$;

-- ---------------------------------------------------------------- closed days

create or replace function public.open_days(p_week date) returns int
language sql stable security definer set search_path = public as $$
  select 5 - count(*)::int from closed_days where day between p_week and p_week + 4
$$;

-- No new lunches on a closed day; a week with closed days costs less.
create or replace function public.apply_closed_days() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_open int;
begin
  if new.type = 'single' then
    if exists (select 1 from closed_days where day = new.for_date) then
      raise exception 'LunchMate is closed that day';
    end if;
  else
    v_open := open_days(new.for_date);
    if v_open = 0 then
      raise exception 'LunchMate is closed all that week';
    end if;
    new.subtotal_pence := round(size_price(2250, new.size_id) * v_open / 5.0)::int;
    new.delivery_pence := case when new.handover = 'delivery' then round(500 * v_open / 5.0)::int else 0 end;
  end if;
  return new;
end $$;

drop trigger if exists orders_closed_days on public.orders;
create trigger orders_closed_days before insert on public.orders
  for each row execute function public.apply_closed_days();

create or replace function public.check_lunch_day(p_date date) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_date is null then
    raise exception 'Choose a day';
  end if;
  if uk_today() > order_cutoff('single', p_date) then
    raise exception 'Order at least one day ahead';
  end if;
  if p_date > uk_today() + 14 then
    raise exception 'Choose a day in the next two weeks';
  end if;
  if extract(isodow from p_date) > 5 then
    raise exception 'Lunches run Monday to Friday';
  end if;
  if exists (select 1 from closed_days where day = p_date) then
    raise exception 'LunchMate is closed that day';
  end if;
end $$;

-- Closing cancels (refunds) that day's one-off orders and reprices the week's plans.
-- Reopening does not bring cancelled orders back.
create or replace function public.set_closed_day(p_day date, p_closed boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_week date;
  v_open int;
begin
  if not is_kitchen() then
    raise exception 'Only the kitchen can close days';
  end if;
  if p_day is null or extract(isodow from p_day) > 5 then
    raise exception 'Choose a weekday';
  end if;
  if p_day < uk_today() then
    raise exception 'That day has passed';
  end if;

  if p_closed then
    insert into closed_days (day, reason) values (p_day, left(trim(coalesce(p_reason, '')), 80))
    on conflict (day) do update set reason = excluded.reason;
    update orders set status = 'cancelled' where type = 'single' and for_date = p_day and status = 'confirmed';
  else
    delete from closed_days where day = p_day;
  end if;

  v_week := p_day - (extract(isodow from p_day)::int - 1);
  v_open := open_days(v_week);
  if v_open = 0 then
    update orders set status = 'cancelled' where type = 'week' and for_date = v_week and status = 'confirmed';
  else
    update orders set
      subtotal_pence = round(size_price(2250, size_id) * v_open / 5.0)::int,
      delivery_pence = case when handover = 'delivery' then round(500 * v_open / 5.0)::int else 0 end
    where type = 'week' and for_date = v_week and status = 'confirmed';
  end if;
end $$;

-- As before, but a week that is closed from start to finish is skipped.
create or replace function public.renew_subscriptions() returns void
language plpgsql security definer set search_path = public as $$
declare
  s subscriptions%rowtype;
  v_week date;
begin
  for s in select * from subscriptions where status = 'active' for update skip locked loop
    select max(for_date) + 7 into v_week from orders where subscription_id = s.id;
    while v_week is not null and uk_today() > order_cutoff('week', v_week) loop
      if v_week + 4 >= uk_today() and open_days(v_week) > 0
         and (select count(*) from weekly_menus where week_start = v_week and diet = s.diet) = 5
         and not exists (select 1 from orders where student_id = s.student_id and type = 'week' and for_date = v_week)
      then
        perform insert_week_order(s.student_id, v_week, s.diet, s.size_id, s.slot, s.handover,
                                  s.pickup_point_id, s.address, s.id);
      end if;
      v_week := v_week + 7;
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------- order status

create or replace function public.set_order_stage(p_reference text, p_date date, p_stage text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_order text;
begin
  if not is_kitchen() then
    raise exception 'Only the kitchen can update orders';
  end if;
  select id into v_order from orders
  where reference = p_reference and status = 'confirmed'
    and ((type = 'single' and for_date = p_date) or (type = 'week' and p_date between for_date and for_date + 4))
  for update;
  if v_order is null then
    raise exception 'That order is no longer active';
  end if;
  if coalesce(p_stage, '') = '' then
    delete from order_progress where order_id = v_order and lunch_date = p_date;
  else
    insert into order_progress (order_id, lunch_date, stage) values (v_order, p_date, p_stage)
    on conflict (order_id, lunch_date) do update set stage = excluded.stage;
  end if;
end $$;

create or replace function public.cancel_order(p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_order orders%rowtype;
begin
  select * into v_order from orders where id = p_id and student_id = auth.uid() and status = 'confirmed' for update;
  if not found then
    raise exception 'That order cannot be cancelled';
  end if;
  if uk_today() > order_cutoff(v_order.type, v_order.for_date) then
    raise exception 'It is too late to cancel this order';
  end if;
  if exists (select 1 from order_progress where order_id = p_id) then
    raise exception 'The kitchen has already started on this order';
  end if;
  if v_order.group_id is not null then
    perform 1 from friend_groups where id = v_order.group_id for update;
  end if;
  update orders set status = 'cancelled' where id = p_id;
  if v_order.group_id is not null then
    perform reprice_group(v_order.group_id);
  end if;
end $$;

create or replace function public.my_orders() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(row order by row ->> 'for_date', row ->> 'created_at'), '[]'::jsonb)
  from (
    select to_jsonb(o) - 'student_id' || jsonb_build_object(
      'point', (select name from pickup_points where id = o.pickup_point_id),
      'group_code', (select code from friend_groups where id = o.group_id),
      'cutoff', order_cutoff(o.type, o.for_date),
      'can_cancel', o.status = 'confirmed' and uk_today() <= order_cutoff(o.type, o.for_date)
                    and not exists (select 1 from order_progress g where g.order_id = o.id),
      'progress', coalesce((select jsonb_object_agg(g.lunch_date, g.stage)
                            from order_progress g where g.order_id = o.id), '{}'::jsonb),
      'items', case when o.type = 'single' then
          (select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.name, 'size_id', i.size_id,
                                               'quantity', i.quantity))
           from order_items i where i.order_id = o.id)
        else
          (select jsonb_agg(jsonb_build_object('product_id', pr.id, 'name', pr.name, 'size_id', o.size_id,
              'quantity', 1, 'day', m.day,
              'closed', exists (select 1 from closed_days c where c.day = o.for_date + m.day - 1)) order by m.day)
           from weekly_menus m join products pr on pr.id = m.product_id
           where m.week_start = o.for_date and m.diet = o.diet)
        end) as row
    from orders o where o.student_id = auth.uid()
  ) x
$$;

create or replace function public.kitchen_orders(p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_week date := p_date - (extract(isodow from p_date)::int - 1);
  v_day  int  := extract(isodow from p_date)::int;
begin
  if not is_kitchen() then
    raise exception 'Only the kitchen can see this';
  end if;
  return (
    select coalesce(jsonb_agg(row order by row ->> 'slot', row ->> 'student'), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'reference', o.reference, 'student', a.full_name, 'type', o.type, 'slot', o.slot,
        'handover', o.handover, 'point', (select name from pickup_points where id = o.pickup_point_id),
        'address', o.address, 'group_code', (select code from friend_groups where id = o.group_id),
        'stage', (select stage from order_progress g where g.order_id = o.id and g.lunch_date = p_date),
        'items', case when o.type = 'single' then
            (select jsonb_agg(jsonb_build_object('name', i.name, 'size_id', i.size_id, 'quantity', i.quantity))
             from order_items i where i.order_id = o.id)
          else
            (select jsonb_agg(jsonb_build_object('name', pr.name, 'size_id', o.size_id, 'quantity', 1))
             from weekly_menus m join products pr on pr.id = m.product_id
             where m.week_start = v_week and m.diet = o.diet and m.day = v_day)
          end) as row
      from orders o join accounts a on a.id = o.student_id
      where o.status = 'confirmed'
        and ((o.type = 'single' and o.for_date = p_date)
          or (o.type = 'week' and v_day <= 5 and o.for_date = v_week
              and not exists (select 1 from closed_days where day = p_date)))
    ) x
  );
end $$;

-- ---------------------------------------------------------------- who may call what

revoke execute on function public.save_preferences(jsonb), public.open_days(date), public.apply_closed_days(),
  public.set_closed_day(date, boolean, text), public.set_order_stage(text, date, text) from public, anon;
grant execute on function public.save_preferences(jsonb), public.open_days(date),
  public.set_closed_day(date, boolean, text), public.set_order_stage(text, date, text) to authenticated;
revoke execute on function public.apply_closed_days() from authenticated;

commit;
