-- LunchMate database. Run once in the Supabase SQL editor on a new project, then run menu.sql.
-- Security model: row level security is on for every table. Orders, subscriptions, groups and
-- feedback can only be written through functions that check who is asking and apply the rules.
-- Prices, cut-off days and discounts are decided here, never by the app.
-- The same rules are mirrored in docs/js/rules.js: change both together.

-- ---------------------------------------------------------------- tables

create table public.accounts (
  id         uuid primary key references auth.users (id) on delete cascade,
  role       text not null default 'student' check (role in ('student', 'kitchen')),
  full_name  text not null default ''
);

-- The three meal sizes, and no others.
create table public.sizes (
  id          text primary key check (id in ('s1', 's12', 's23')),
  label       text not null,
  multiplier  numeric(3, 2) not null,
  sort        int not null
);
insert into public.sizes values
  ('s1', 'Serves 1', 1.00, 1), ('s12', 'Serves 1-2', 1.50, 2), ('s23', 'Serves 2-3', 2.20, 3);

-- Ready-to-eat meals and ingredient boxes. Vegan and vegetarian only.
create table public.products (
  id            text primary key default gen_random_uuid()::text,
  kind          text not null check (kind in ('meal', 'box')),
  name          text not null check (char_length(name) between 2 and 80),
  cuisine       text not null check (char_length(cuisine) between 2 and 30),
  diet          text not null check (diet in ('vegan', 'vegetarian')),
  price_pence   int  not null check (price_pence between 50 and 10000),
  icon          text not null default '🍽️' check (char_length(icon) <= 8),
  allergens     text[] not null default '{}',
  description   text not null default '' check (char_length(description) <= 300),
  ingredients   text not null default '' check (char_length(ingredients) <= 600),
  steps         text not null default '' check (char_length(steps) <= 1000),
  cook_minutes  int check (cook_minutes between 1 and 180),
  active        boolean not null default true
);

create table public.pickup_points (
  id       text primary key default gen_random_uuid()::text,
  name     text not null,
  details  text not null default ''
);

-- The set menu for each week and diet. day: 1 = Monday ... 5 = Friday.
create table public.weekly_menus (
  week_start  date not null check (extract(isodow from week_start) = 1),
  diet        text not null check (diet in ('vegan', 'vegetarian')),
  day         int  not null check (day between 1 and 5),
  product_id  text not null references public.products (id),
  primary key (week_start, diet, day)
);

create table public.subscriptions (
  id               text primary key default gen_random_uuid()::text,
  student_id       uuid not null references public.accounts (id) on delete cascade,
  diet             text not null check (diet in ('vegan', 'vegetarian')),
  size_id          text not null references public.sizes (id),
  slot             text not null,
  handover         text not null check (handover in ('pickup', 'delivery')),
  pickup_point_id  text references public.pickup_points (id),
  address          text,
  status           text not null default 'active' check (status in ('active', 'stopped')),
  created_at       timestamptz not null default now()
);
create unique index one_active_subscription on public.subscriptions (student_id) where status = 'active';

create table public.friend_groups (
  id               text primary key default gen_random_uuid()::text,
  code             text not null unique,
  host_id          uuid not null references public.accounts (id) on delete cascade,
  for_date         date not null,
  slot             text not null,
  handover         text not null check (handover in ('pickup', 'delivery')),
  pickup_point_id  text references public.pickup_points (id),
  address          text,
  created_at       timestamptz not null default now()
);

-- type 'single': one lunch day. type 'week': a Monday-to-Friday set menu.
-- Payments are a demo: no card details are ever collected or stored.
create table public.orders (
  id               text primary key default gen_random_uuid()::text,
  student_id       uuid not null references public.accounts (id) on delete cascade,
  type             text not null check (type in ('single', 'week')),
  for_date         date not null,   -- the lunch day, or the Monday of the week
  slot             text not null,
  handover         text not null check (handover in ('pickup', 'delivery')),
  pickup_point_id  text references public.pickup_points (id),
  address          text,
  group_id         text references public.friend_groups (id) on delete set null,
  subscription_id  text references public.subscriptions (id) on delete set null,
  diet             text check (diet in ('vegan', 'vegetarian')),
  size_id          text references public.sizes (id),
  subtotal_pence   int not null default 0,
  discount_pence   int not null default 0,
  delivery_pence   int not null default 0,
  total_pence      int generated always as (subtotal_pence - discount_pence + delivery_pence) stored,
  status           text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  reference        text not null,
  created_at       timestamptz not null default now()
);
create unique index one_plan_per_week on public.orders (student_id, for_date)
  where type = 'week' and status = 'confirmed';
create unique index one_order_per_group on public.orders (group_id, student_id) where status = 'confirmed';
create index orders_by_day on public.orders (for_date);

create table public.order_items (
  id          text primary key default gen_random_uuid()::text,
  order_id    text not null references public.orders (id) on delete cascade,
  product_id  text not null references public.products (id),
  size_id     text not null references public.sizes (id),
  name        text not null,
  quantity    int  not null check (quantity between 1 and 10),
  unit_pence  int  not null
);

create table public.feedback (
  id          text primary key default gen_random_uuid()::text,
  student_id  uuid not null references public.accounts (id) on delete cascade,
  topic       text not null check (topic in ('cuisine', 'meal', 'timing')),
  subject     text not null check (char_length(subject) between 2 and 80),
  rating      int  not null check (rating between 1 and 5),
  message     text not null check (char_length(message) between 10 and 500),
  status      text not null default 'received' check (status in ('received', 'planned', 'done', 'declined')),
  reply       text not null default '' check (char_length(reply) <= 500),
  created_at  timestamptz not null default now(),
  due_on      date not null   -- one month after it was sent
);

-- ---------------------------------------------------------------- new sign-ups

-- Every account starts as a student. Kitchen accounts are only made by hand (see README).
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.accounts (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- rules

create function public.uk_today() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'Europe/London')::date $$;

-- The last day an order can be placed or cancelled:
-- the day before a single lunch, three days before a week starts.
create function public.order_cutoff(p_type text, p_date date) returns date
language sql immutable set search_path = public as $$
  select p_date - case when p_type = 'week' then 3 else 1 end
$$;

create function public.size_price(p_base int, p_size text) returns int
language sql stable set search_path = public as $$
  select round(p_base * multiplier)::int from sizes where id = p_size
$$;

-- Friends group discount: 5% for 3 or 4 people, 10% for 5 or more.
create function public.group_percent(p_people int) returns int
language sql immutable set search_path = public as $$
  select case when p_people >= 5 then 10 when p_people >= 3 then 5 else 0 end
$$;

create function public.new_reference() returns text
language sql volatile set search_path = public as $$
  select 'LM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
$$;

create function public.is_kitchen() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from accounts where id = auth.uid() and role = 'kitchen')
$$;

create function public.short_name(p_name text) returns text
language sql immutable set search_path = public as $$
  select case when position(' ' in trim(p_name)) = 0 then trim(p_name)
    else split_part(trim(p_name), ' ', 1) || ' ' || left(regexp_replace(trim(p_name), '^.*\s', ''), 1) || '.' end
$$;

create function public.check_student() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from accounts where id = auth.uid() and role = 'student') then
    raise exception 'Log in with a student account to do this';
  end if;
end $$;

create function public.check_lunch_day(p_date date) returns void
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
end $$;

create function public.check_handover(p_slot text, p_handover text, p_point text, p_address text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(p_slot, '') not in ('12:00', '12:30', '13:00', '13:30', '14:00') then
    raise exception 'Choose a lunch time';
  end if;
  if coalesce(p_handover, '') = 'pickup' then
    if not exists (select 1 from pickup_points where id = p_point) then
      raise exception 'Choose a pickup point';
    end if;
  elsif p_handover = 'delivery' then
    if char_length(trim(coalesce(p_address, ''))) not between 5 and 200 then
      raise exception 'Enter the delivery address';
    end if;
  else
    raise exception 'Choose pickup or delivery';
  end if;
end $$;

-- The discount follows the number of people still in the group. Delivery is free from 3 people.
create function public.reprice_group(p_group text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_people int;
begin
  select count(*) into v_people from orders where group_id = p_group and status = 'confirmed';
  update orders set
    discount_pence = round(subtotal_pence * group_percent(v_people) / 100.0)::int,
    delivery_pence = case when handover = 'delivery' and v_people < 3 then 150 else 0 end
  where group_id = p_group and status = 'confirmed';
end $$;

create function public.insert_week_order(p_student uuid, p_week date, p_diet text, p_size text, p_slot text,
  p_handover text, p_point text, p_address text, p_subscription text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_ref text := new_reference();
begin
  insert into orders (student_id, type, for_date, slot, handover, pickup_point_id, address,
                      subscription_id, diet, size_id, subtotal_pence, delivery_pence, reference)
  values (p_student, 'week', p_week, p_slot, p_handover, p_point, p_address,
          p_subscription, p_diet, p_size, size_price(2250, p_size),
          case when p_handover = 'delivery' then 500 else 0 end, v_ref);
  return v_ref;
end $$;

-- ---------------------------------------------------------------- row level security

alter table public.accounts      enable row level security;
alter table public.sizes         enable row level security;
alter table public.products      enable row level security;
alter table public.pickup_points enable row level security;
alter table public.weekly_menus  enable row level security;
alter table public.subscriptions enable row level security;
alter table public.friend_groups enable row level security;
alter table public.orders        enable row level security;
alter table public.order_items   enable row level security;
alter table public.feedback      enable row level security;

create policy own_account on public.accounts for select to authenticated using (id = auth.uid());
create policy read_sizes  on public.sizes for select to authenticated using (true);
create policy read_points on public.pickup_points for select to authenticated using (true);
create policy read_menus  on public.weekly_menus for select to authenticated using (true);

create policy read_products   on public.products for select to authenticated using (true);
create policy add_products    on public.products for insert to authenticated with check (public.is_kitchen());
create policy change_products on public.products for update to authenticated
  using (public.is_kitchen()) with check (public.is_kitchen());

create policy see_subscriptions on public.subscriptions for select to authenticated
  using (student_id = auth.uid() or public.is_kitchen());
create policy see_orders on public.orders for select to authenticated
  using (student_id = auth.uid() or public.is_kitchen());
create policy see_items on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.student_id = auth.uid() or public.is_kitchen())));
create policy see_feedback on public.feedback for select to authenticated
  using (student_id = auth.uid() or public.is_kitchen());
-- friend_groups has no policy on purpose: it is only read through functions, by join code.

-- Table permissions: nothing for signed-out visitors, and only the writes listed above.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.accounts, public.sizes, public.products, public.pickup_points, public.weekly_menus,
  public.subscriptions, public.orders, public.order_items, public.feedback to authenticated;
grant insert on public.products to authenticated;
grant update (price_pence, active) on public.products to authenticated;

-- ---------------------------------------------------------------- account

create function public.me() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', a.id, 'role', a.role, 'name', a.full_name,
    'email', (select email from auth.users where id = a.id))
  from accounts a where a.id = auth.uid()
$$;

-- ---------------------------------------------------------------- one-off orders

-- p: { items: [{ product_id, size_id, quantity }], date, slot, handover, point, address, group_code }
create function public.place_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_group    friend_groups%rowtype;
  v_code     text := upper(trim(coalesce(p ->> 'group_code', '')));
  v_date     date;
  v_slot     text;
  v_handover text;
  v_point    text;
  v_address  text;
  v_order    text;
  v_ref      text := new_reference();
  v_item     jsonb;
  v_product  products%rowtype;
  v_size     text;
  v_quantity int;
  v_subtotal int := 0;
  v_total    int;
begin
  perform check_student();
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') not between 1 and 10 then
    raise exception 'Your basket needs between 1 and 10 lines';
  end if;

  if v_code <> '' then
    -- the group decides the day, time and place; the lock keeps the head count right
    select * into v_group from friend_groups where code = v_code for update;
    if not found then
      raise exception 'There is no group with that code';
    end if;
    if uk_today() > order_cutoff('single', v_group.for_date) then
      raise exception 'That group order has closed';
    end if;
    if (select count(*) from orders where group_id = v_group.id and status = 'confirmed') >= 20 then
      raise exception 'That group is full';
    end if;
    v_date := v_group.for_date; v_slot := v_group.slot; v_handover := v_group.handover;
    v_point := v_group.pickup_point_id; v_address := v_group.address;
  else
    v_date := (p ->> 'date')::date; v_slot := p ->> 'slot'; v_handover := p ->> 'handover';
    perform check_lunch_day(v_date);
    perform check_handover(v_slot, v_handover, p ->> 'point', p ->> 'address');
    if v_handover = 'pickup' then v_point := p ->> 'point'; else v_address := trim(p ->> 'address'); end if;
  end if;

  insert into orders (student_id, type, for_date, slot, handover, pickup_point_id, address, group_id, reference)
  values (auth.uid(), 'single', v_date, v_slot, v_handover, v_point, v_address, v_group.id, v_ref)
  returning id into v_order;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    select * into v_product from products where id = v_item ->> 'product_id' and active;
    if not found then
      raise exception 'Something in your basket is no longer available';
    end if;
    v_size := v_item ->> 'size_id';
    v_quantity := (v_item ->> 'quantity')::int;
    if not exists (select 1 from sizes where id = v_size) then
      raise exception 'Choose a size';
    end if;
    if v_quantity is null or v_quantity not between 1 and 10 then
      raise exception 'Choose between 1 and 10 of each item';
    end if;
    insert into order_items (order_id, product_id, size_id, name, quantity, unit_pence)
    values (v_order, v_product.id, v_size, v_product.name, v_quantity, size_price(v_product.price_pence, v_size));
    v_subtotal := v_subtotal + v_quantity * size_price(v_product.price_pence, v_size);
  end loop;

  update orders set subtotal_pence = v_subtotal,
    delivery_pence = case when handover = 'delivery' then 150 else 0 end
  where id = v_order;
  if v_group.id is not null then
    perform reprice_group(v_group.id);
  end if;

  select total_pence into v_total from orders where id = v_order;
  return jsonb_build_object('reference', v_ref, 'total_pence', v_total);
exception when unique_violation then
  raise exception 'You already have an order in this group. Cancel it first to change it.';
end $$;

create function public.cancel_order(p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_order orders%rowtype;
begin
  select * into v_order from orders where id = p_id and student_id = auth.uid() and status = 'confirmed';
  if not found then
    raise exception 'That order cannot be cancelled';
  end if;
  if uk_today() > order_cutoff(v_order.type, v_order.for_date) then
    raise exception 'It is too late to cancel this order';
  end if;
  if v_order.group_id is not null then
    perform 1 from friend_groups where id = v_order.group_id for update;
  end if;
  update orders set status = 'cancelled' where id = p_id;
  if v_order.group_id is not null then
    perform reprice_group(v_order.group_id);
  end if;
end $$;

create function public.my_orders() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(row order by row ->> 'for_date', row ->> 'created_at'), '[]'::jsonb)
  from (
    select to_jsonb(o) - 'student_id' || jsonb_build_object(
      'point', (select name from pickup_points where id = o.pickup_point_id),
      'group_code', (select code from friend_groups where id = o.group_id),
      'cutoff', order_cutoff(o.type, o.for_date),
      'can_cancel', o.status = 'confirmed' and uk_today() <= order_cutoff(o.type, o.for_date),
      'items', case when o.type = 'single' then
          (select jsonb_agg(jsonb_build_object('name', i.name, 'size_id', i.size_id, 'quantity', i.quantity))
           from order_items i where i.order_id = o.id)
        else
          (select jsonb_agg(jsonb_build_object('name', pr.name, 'size_id', o.size_id, 'quantity', 1,
                                               'day', m.day) order by m.day)
           from weekly_menus m join products pr on pr.id = m.product_id
           where m.week_start = o.for_date and m.diet = o.diet)
        end) as row
    from orders o where o.student_id = auth.uid()
  ) x
$$;

-- ---------------------------------------------------------------- friends group orders

-- p: { date, slot, handover, point, address }
create function public.create_group(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_date     date := (p ->> 'date')::date;
  v_handover text := p ->> 'handover';
  v_code     text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
begin
  perform check_student();
  perform check_lunch_day(v_date);
  perform check_handover(p ->> 'slot', v_handover, p ->> 'point', p ->> 'address');
  if (select count(*) from friend_groups where host_id = auth.uid() and for_date >= uk_today()) >= 10 then
    raise exception 'You already have 10 upcoming groups';
  end if;
  insert into friend_groups (code, host_id, for_date, slot, handover, pickup_point_id, address)
  values (v_code, auth.uid(), v_date, p ->> 'slot', v_handover,
          case when v_handover = 'pickup' then p ->> 'point' end,
          case when v_handover = 'delivery' then trim(p ->> 'address') end);
  return v_code;
end $$;

-- Anyone with the code sees who is in (first name and initial) and what they chose.
create function public.group_summary(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_group friend_groups%rowtype;
  v_people int;
begin
  select * into v_group from friend_groups where code = upper(trim(p_code));
  if not found then
    raise exception 'There is no group with that code';
  end if;
  select count(*) into v_people from orders where group_id = v_group.id and status = 'confirmed';
  return jsonb_build_object(
    'code', v_group.code, 'date', v_group.for_date, 'slot', v_group.slot, 'handover', v_group.handover,
    'point', (select name from pickup_points where id = v_group.pickup_point_id),
    'address', v_group.address,
    'host', (select short_name(full_name) from accounts where id = v_group.host_id),
    'people', v_people, 'percent', group_percent(v_people),
    'open', uk_today() <= order_cutoff('single', v_group.for_date),
    'joined', exists (select 1 from orders where group_id = v_group.id and status = 'confirmed'
                      and student_id = auth.uid()),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
          'name', short_name(a.full_name), 'me', a.id = auth.uid(),
          'items', (select string_agg(i.quantity || ' × ' || i.name, ', ') from order_items i where i.order_id = o.id))
        order by o.created_at)
      from orders o join accounts a on a.id = o.student_id
      where o.group_id = v_group.id and o.status = 'confirmed'), '[]'::jsonb));
end $$;

create function public.my_groups() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(group_summary(g.code) order by g.for_date, g.created_at), '[]'::jsonb)
  from friend_groups g
  where g.for_date >= uk_today()
    and (g.host_id = auth.uid() or exists (
      select 1 from orders o where o.group_id = g.id and o.student_id = auth.uid() and o.status = 'confirmed'))
$$;

-- ---------------------------------------------------------------- weekly subscriptions

-- Weeks that are now past their cut-off are added for everyone still subscribed.
-- It only ever does what is due, so it is safe to call as often as the app likes.
create function public.renew_subscriptions() returns void
language plpgsql security definer set search_path = public as $$
declare
  s subscriptions%rowtype;
  v_week date;
begin
  for s in select * from subscriptions where status = 'active' for update skip locked loop
    select max(for_date) + 7 into v_week from orders where subscription_id = s.id;
    while v_week is not null and uk_today() > order_cutoff('week', v_week) loop
      if v_week + 4 >= uk_today()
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

-- p: { week, diet, size_id, slot, handover, point, address, repeat }
create function public.subscribe(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_week     date := (p ->> 'week')::date;
  v_diet     text := p ->> 'diet';
  v_size     text := p ->> 'size_id';
  v_handover text := p ->> 'handover';
  v_point    text;
  v_address  text;
  v_sub      text;
begin
  perform check_student();
  if v_week is null or extract(isodow from v_week) <> 1 then
    raise exception 'Choose a week';
  end if;
  if uk_today() > order_cutoff('week', v_week) then
    raise exception 'Choose your week at least 3 days before it starts';
  end if;
  if v_week > uk_today() + 28 then
    raise exception 'Choose a week in the next four weeks';
  end if;
  if coalesce(v_diet, '') not in ('vegan', 'vegetarian') then
    raise exception 'Choose vegetarian or vegan';
  end if;
  if not exists (select 1 from sizes where id = v_size) then
    raise exception 'Choose a size';
  end if;
  perform check_handover(p ->> 'slot', v_handover, p ->> 'point', p ->> 'address');
  if v_handover = 'pickup' then v_point := p ->> 'point'; else v_address := trim(p ->> 'address'); end if;
  if (select count(*) from weekly_menus where week_start = v_week and diet = v_diet) <> 5 then
    raise exception 'The menu for that week is not published yet';
  end if;

  if coalesce((p ->> 'repeat')::boolean, false) then
    if exists (select 1 from subscriptions where student_id = auth.uid() and status = 'active') then
      raise exception 'You already have a subscription. Stop it before starting another.';
    end if;
    insert into subscriptions (student_id, diet, size_id, slot, handover, pickup_point_id, address)
    values (auth.uid(), v_diet, v_size, p ->> 'slot', v_handover, v_point, v_address)
    returning id into v_sub;
  end if;

  return insert_week_order(auth.uid(), v_week, v_diet, v_size, p ->> 'slot', v_handover, v_point, v_address, v_sub);
exception when unique_violation then
  raise exception 'You already have a plan for that week';
end $$;

create function public.stop_subscription() returns void
language plpgsql security definer set search_path = public as $$
begin
  -- a week already past its cut-off is still owed
  perform renew_subscriptions();
  update subscriptions set status = 'stopped' where student_id = auth.uid() and status = 'active';
  if not found then
    raise exception 'You have no active subscription';
  end if;
end $$;

-- ---------------------------------------------------------------- feedback

-- Open to people with 5 or more one-off orders, or two weekly orders in a row.
-- An order counts once it can no longer be cancelled.
create function public.feedback_status() returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select type, for_date from orders
    where student_id = auth.uid() and status = 'confirmed' and uk_today() > order_cutoff(type, for_date)
  ), counts as (
    select
      (select count(*) from mine where type = 'single')::int as singles,
      case
        when exists (select 1 from mine a join mine b on b.type = 'week' and b.for_date = a.for_date + 7
                     where a.type = 'week') then 2
        when exists (select 1 from mine where type = 'week') then 1
        else 0
      end as weeks
  )
  select jsonb_build_object('singles', singles, 'weeks_in_a_row', weeks,
                            'eligible', singles >= 5 or weeks >= 2)
  from counts
$$;

-- p: { topic, subject, rating, message }
create function public.send_feedback(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform check_student();
  if not (feedback_status() ->> 'eligible')::boolean then
    raise exception 'Feedback opens after 5 orders, or 2 weekly orders in a row';
  end if;
  if coalesce(p ->> 'topic', '') not in ('cuisine', 'meal', 'timing') then
    raise exception 'Choose what the feedback is about';
  end if;
  if char_length(trim(coalesce(p ->> 'subject', ''))) not between 2 and 80 then
    raise exception 'Choose a subject';
  end if;
  if coalesce((p ->> 'rating')::int, 0) not between 1 and 5 then
    raise exception 'Choose a rating from 1 to 5';
  end if;
  if char_length(trim(coalesce(p ->> 'message', ''))) not between 10 and 500 then
    raise exception 'Write between 10 and 500 characters';
  end if;
  if (select count(*) from feedback where student_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You can send up to 5 pieces of feedback a day';
  end if;
  insert into feedback (student_id, topic, subject, rating, message, due_on)
  values (auth.uid(), p ->> 'topic', trim(p ->> 'subject'), (p ->> 'rating')::int, trim(p ->> 'message'),
          (uk_today() + interval '1 month')::date);
end $$;

-- ---------------------------------------------------------------- kitchen

create function public.set_weekly_menu(p_week date, p_diet text, p_products text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_kitchen() then
    raise exception 'Only the kitchen can change menus';
  end if;
  if p_week is null or extract(isodow from p_week) <> 1 or uk_today() > order_cutoff('week', p_week) then
    raise exception 'That week is locked: students have already had their last day to choose';
  end if;
  if coalesce(p_diet, '') not in ('vegan', 'vegetarian') or array_length(p_products, 1) is distinct from 5 then
    raise exception 'Choose a dish for each day';
  end if;
  if exists (
    select 1 from unnest(p_products) as chosen (id)
    left join products pr on pr.id = chosen.id and pr.kind = 'meal' and pr.active
      and (p_diet = 'vegetarian' or pr.diet = 'vegan')
    where pr.id is null) then
    raise exception 'Every day needs an available meal that suits this diet';
  end if;
  delete from weekly_menus where week_start = p_week and diet = p_diet;
  insert into weekly_menus (week_start, diet, day, product_id)
  select p_week, p_diet, chosen.day, chosen.id
  from unnest(p_products) with ordinality as chosen (id, day);
end $$;

-- Everything to be handed over on one day.
create function public.kitchen_orders(p_date date) returns jsonb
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
          or (o.type = 'week' and v_day <= 5 and o.for_date = v_week))
    ) x
  );
end $$;

create function public.kitchen_feedback() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_kitchen() then
    raise exception 'Only the kitchen can see this';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(f) - 'student_id' || jsonb_build_object('student', a.full_name)
                              order by f.due_on, f.created_at), '[]'::jsonb)
    from feedback f join accounts a on a.id = f.student_id
  );
end $$;

create function public.answer_feedback(p_id text, p_status text, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_kitchen() then
    raise exception 'Only the kitchen can answer feedback';
  end if;
  update feedback set status = p_status, reply = trim(coalesce(p_reply, '')) where id = p_id;
  if not found then
    raise exception 'That feedback no longer exists';
  end if;
end $$;

-- ---------------------------------------------------------------- who may call what

-- Only signed-in people may call functions, and the internal ones not even they.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.handle_new_user() from authenticated;
revoke execute on function public.reprice_group(text) from authenticated;
revoke execute on function public.insert_week_order(uuid, date, text, text, text, text, text, text, text)
  from authenticated;
