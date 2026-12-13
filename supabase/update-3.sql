-- LunchMate update 3: local vendors, meal-first browsing, campus pickup, portion feedback.
-- Run once in the SQL Editor, after update-2.sql and notifications.sql. Existing accounts and orders are kept.
-- It is safe to run again. The sample vendors, ingredients and protein figures are made up.

begin;

-- ---------------------------------------------------------------- tables

alter table public.accounts drop constraint if exists accounts_role_check;
alter table public.accounts add constraint accounts_role_check check (role in ('student', 'kitchen', 'vendor'));

create table if not exists public.vendors (
  id            text primary key default gen_random_uuid()::text,
  owner_id      uuid unique references public.accounts (id) on delete set null,
  name          text not null check (char_length(name) between 2 and 60),
  kind          text not null check (kind in ('home cook', U&'caf\00e9', 'caterer')),
  about         text not null default '' check (char_length(about) <= 300),
  area          text not null default '' check (char_length(area) <= 60),
  kitchen       text not null check (kitchen in ('vegetarian', 'separate', 'shared')),
  registration  text not null default '' check (char_length(registration) <= 60),
  hygiene       int check (hygiene between 0 and 5),
  days          int[] not null default '{1,2,3,4,5}',
  daily_limit   int not null default 40 check (daily_limit between 1 and 500),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'paused'))
);

alter table public.products add column if not exists vendor_id text references public.vendors (id);
alter table public.products add column if not exists protein_g int check (protein_g between 0 and 200);
alter table public.products add column if not exists jain boolean not null default false;
alter table public.products add column if not exists no_onion_garlic boolean not null default false;
alter table public.order_items add column if not exists vendor_id text references public.vendors (id);
alter table public.pickup_points add column if not exists active boolean not null default true;

-- Where each vendor's food for a day has got to.
create table if not exists public.vendor_days (
  vendor_id  text not null references public.vendors (id) on delete cascade,
  day        date not null,
  stage      text not null check (stage in ('cooking', 'dropped')),
  primary key (vendor_id, day)
);

create table if not exists public.portion_ratings (
  order_id    text primary key references public.orders (id) on delete cascade,
  student_id  uuid not null references public.accounts (id) on delete cascade,
  verdict     text not null check (verdict in ('too_much', 'right', 'not_enough')),
  size_id     text not null references public.sizes (id)
);

alter table public.vendors         enable row level security;
alter table public.vendor_days     enable row level security;
alter table public.portion_ratings enable row level security;

drop policy if exists see_vendors on public.vendors;
create policy see_vendors on public.vendors for select to authenticated
  using (status = 'approved' or owner_id = auth.uid() or public.is_kitchen());
drop policy if exists own_ratings on public.portion_ratings;
create policy own_ratings on public.portion_ratings for select to authenticated using (student_id = auth.uid());

-- Students see a vendor's public details only, never who owns it or its registration number.
revoke all on public.vendors, public.vendor_days, public.portion_ratings from anon, authenticated;
grant select (id, name, kind, about, area, kitchen, hygiene, days, daily_limit, status)
  on public.vendors to authenticated;
grant select on public.portion_ratings to authenticated;

-- ---------------------------------------------------------------- campus pickup only

update public.pickup_points set active = (id = 'p-union');
update public.subscriptions set handover = 'pickup', pickup_point_id = 'p-union', address = null
where status = 'active' and (handover = 'delivery' or pickup_point_id is distinct from 'p-union');
update public.preferences set handover = null, address = null, pickup_point_id = null;

create or replace function public.check_handover(p_slot text, p_handover text, p_point text, p_address text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(p_slot, '') not in ('12:00', '12:30', '13:00', '13:30', '14:00') then
    raise exception 'Choose a lunch time';
  end if;
  if coalesce(p_handover, '') <> 'pickup' then
    raise exception 'Lunches are collected from the campus pickup point';
  end if;
  if not exists (select 1 from pickup_points where id = p_point and active) then
    raise exception 'Choose a pickup point';
  end if;
end $$;

-- Group discount only: there is no delivery fee any more.
create or replace function public.reprice_group(p_group text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_people int;
begin
  select count(*) into v_people from orders where group_id = p_group and status = 'confirmed';
  update orders set discount_pence = round(subtotal_pence * group_percent(v_people) / 100.0)::int
  where group_id = p_group and status = 'confirmed';
end $$;

-- ---------------------------------------------------------------- vendors

create or replace function public.my_vendor_id() returns text
language sql stable security definer set search_path = public as $$
  select v.id from vendors v join accounts a on a.id = v.owner_id
  where v.owner_id = auth.uid() and a.role = 'vendor'
$$;

create or replace function public.check_vendor_details(p jsonb) returns void
language plpgsql stable set search_path = public as $$
begin
  if char_length(trim(coalesce(p ->> 'name', ''))) not between 2 and 60 then
    raise exception 'Enter your business name';
  end if;
  if jsonb_typeof(p -> 'days') is distinct from 'array' or jsonb_array_length(p -> 'days') = 0 then
    raise exception 'Choose at least one cooking day';
  end if;
  if exists (select 1 from jsonb_array_elements_text(p -> 'days') d where d not in ('1', '2', '3', '4', '5')) then
    raise exception 'Cooking days are Monday to Friday';
  end if;
  if coalesce((p ->> 'daily_limit')::int, 0) not between 1 and 500 then
    raise exception 'Set a daily limit from 1 to 500';
  end if;
end $$;

-- A new account becomes a vendor, waiting for the LunchMate team to approve it.
create or replace function public.apply_vendor(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_id text;
begin
  perform 1 from accounts where id = auth.uid() and role = 'student' for update;
  if not found then
    raise exception 'This account cannot apply';
  end if;
  if exists (select 1 from orders where student_id = auth.uid()) then
    raise exception 'This account has student orders. Use a different email for your business.';
  end if;
  perform check_vendor_details(p);
  if char_length(trim(coalesce(p ->> 'registration', ''))) < 3 then
    raise exception 'Enter your council food business registration';
  end if;
  insert into vendors (owner_id, name, kind, about, area, kitchen, registration, hygiene, days, daily_limit)
  values (auth.uid(), trim(p ->> 'name'), p ->> 'kind', trim(coalesce(p ->> 'about', '')),
          trim(coalesce(p ->> 'area', '')), p ->> 'kitchen', trim(p ->> 'registration'),
          nullif(p ->> 'hygiene', '')::int,
          array(select jsonb_array_elements_text(p -> 'days')::int order by 1), (p ->> 'daily_limit')::int)
  returning id into v_id;
  update accounts set role = 'vendor' where id = auth.uid();
  return v_id;
end $$;

create or replace function public.my_vendor() returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(v) - 'owner_id' from vendors v where v.id = my_vendor_id()
$$;

create or replace function public.save_vendor(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_vendor_id() is null then
    raise exception 'Only vendors can do this';
  end if;
  perform check_vendor_details(p);
  update vendors set name = trim(p ->> 'name'), about = trim(coalesce(p ->> 'about', '')),
    area = trim(coalesce(p ->> 'area', '')),
    days = array(select jsonb_array_elements_text(p -> 'days')::int order by 1),
    daily_limit = (p ->> 'daily_limit')::int
  where id = my_vendor_id();
end $$;

-- A vendor adds or changes one of their own dishes. Ingredients are always required.
create or replace function public.save_meal(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_vendor   text := my_vendor_id();
  v_id       text := nullif(p ->> 'id', '');
  v_diet     text := p ->> 'diet';
  v_allergen text[] := array(select jsonb_array_elements_text(coalesce(p -> 'allergens', '[]'::jsonb)));
  v_jain     boolean := coalesce((p ->> 'jain')::boolean, false);
  v_plain    boolean := coalesce((p ->> 'no_onion_garlic')::boolean, false) or coalesce((p ->> 'jain')::boolean, false);
begin
  if v_vendor is null then
    raise exception 'Only vendors can do this';
  end if;
  if coalesce(p ->> 'kind', '') not in ('meal', 'box') or coalesce(v_diet, '') not in ('vegan', 'vegetarian') then
    raise exception 'Choose the type and diet';
  end if;
  if char_length(trim(coalesce(p ->> 'name', ''))) not between 2 and 80
     or char_length(trim(coalesce(p ->> 'cuisine', ''))) not between 2 and 30 then
    raise exception 'Enter the dish name and cuisine';
  end if;
  if char_length(trim(coalesce(p ->> 'ingredients', ''))) < 10 then
    raise exception 'List every ingredient';
  end if;
  if not v_allergen <@ array['celery', 'eggs', 'gluten', 'lupin', 'milk', 'mustard', 'peanuts', 'sesame', 'soya',
                             'sulphites', 'tree nuts'] then
    raise exception 'Check the allergens';
  end if;
  if v_diet = 'vegan' and v_allergen && array['milk', 'eggs'] then
    raise exception 'A vegan dish cannot contain milk or eggs';
  end if;

  if v_id is null then
    insert into products (vendor_id, kind, name, cuisine, diet, price_pence, icon, allergens, description, ingredients,
                          steps, cook_minutes, protein_g, jain, no_onion_garlic, active)
    values (v_vendor, p ->> 'kind', trim(p ->> 'name'), trim(p ->> 'cuisine'), v_diet, (p ->> 'price_pence')::int,
            case when p ->> 'kind' = 'box' then U&'\+01f4e6' else U&'\+01f37d\fe0f' end, v_allergen,
            trim(coalesce(p ->> 'description', '')), trim(p ->> 'ingredients'), trim(coalesce(p ->> 'steps', '')),
            nullif(p ->> 'cook_minutes', '')::int, nullif(p ->> 'protein_g', '')::int, v_jain, v_plain,
            coalesce((p ->> 'active')::boolean, true))
    returning id into v_id;
  else
    update products set name = trim(p ->> 'name'), cuisine = trim(p ->> 'cuisine'), diet = v_diet,
      price_pence = (p ->> 'price_pence')::int, allergens = v_allergen,
      description = trim(coalesce(p ->> 'description', '')), ingredients = trim(p ->> 'ingredients'),
      steps = trim(coalesce(p ->> 'steps', '')), cook_minutes = nullif(p ->> 'cook_minutes', '')::int,
      protein_g = nullif(p ->> 'protein_g', '')::int, jain = v_jain, no_onion_garlic = v_plain,
      active = coalesce((p ->> 'active')::boolean, true)
    where id = v_id and vendor_id = v_vendor;
    if not found then
      raise exception 'That is not one of your dishes';
    end if;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------- cooking days and daily limits

-- Portions a vendor already has to cook on one day.
create or replace function public.vendor_portions(p_vendor text, p_day date) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((
      select sum(i.quantity) from order_items i join orders o on o.id = i.order_id
      join products pr on pr.id = i.product_id
      where o.status = 'confirmed' and o.type = 'single' and o.for_date = p_day
        and coalesce(i.vendor_id, pr.vendor_id) = p_vendor), 0)::int
    + coalesce((
      select count(*) from orders o
      join weekly_menus m on m.week_start = o.for_date and m.diet = o.diet and m.day = extract(isodow from p_day)::int
      join products pr on pr.id = m.product_id
      where o.status = 'confirmed' and o.type = 'week' and pr.vendor_id = p_vendor
        and o.for_date = p_day - (extract(isodow from p_day)::int - 1)
        and not exists (select 1 from closed_days where day = p_day)), 0)::int
$$;

create or replace function public.check_vendor_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_vendor vendors%rowtype;
  v_date   date;
  v_id     text;
begin
  select vendor_id into v_id from products where id = new.product_id;
  new.vendor_id := v_id;
  if v_id is null then
    return new;
  end if;
  select for_date into v_date from orders where id = new.order_id;
  if v_date < uk_today() then
    return new;
  end if;
  select * into v_vendor from vendors where id = v_id for update;   -- two people cannot take the last portion
  if v_vendor.status <> 'approved' then
    raise exception '% is not taking orders right now', v_vendor.name;
  end if;
  if not (extract(isodow from v_date)::int = any (v_vendor.days)) then
    raise exception '% does not cook on that day', v_vendor.name;
  end if;
  if vendor_portions(v_id, v_date) + new.quantity > v_vendor.daily_limit then
    raise exception '% is sold out for that day', v_vendor.name;
  end if;
  return new;
end $$;
drop trigger if exists items_vendor_rules on public.order_items;
create trigger items_vendor_rules before insert on public.order_items
  for each row execute function public.check_vendor_item();

-- Tell a vendor about a new order for their food (only when notifications are set up).
create or replace function public.notify_vendor_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_when  date;
begin
  if (select count(*) from order_items where order_id = new.order_id and vendor_id = new.vendor_id) = 1 then
    select owner_id into v_owner from vendors where id = new.vendor_id;
    select for_date into v_when from orders where id = new.order_id;
    if v_owner is not null and v_when >= uk_today() then
      perform notify_user(v_owner, 'New order to cook', new.name || ' for ' || to_char(v_when, 'Dy FMDD Mon'));
    end if;
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists items_notify_vendor on public.order_items;
create trigger items_notify_vendor after insert on public.order_items
  for each row execute function public.notify_vendor_item();

-- A vendor's cook list for one day: only their own dishes, and only what they need to label each bag.
create or replace function public.vendor_cook_list(p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_vendor text := my_vendor_id();
  v_lines  jsonb;
begin
  if v_vendor is null then
    raise exception 'Only vendors can see this';
  end if;
  with lines as (
    select o.reference, short_name(a.full_name) as student, o.slot, o.pickup_point_id, pr.name, i.size_id, i.quantity
    from order_items i join orders o on o.id = i.order_id join products pr on pr.id = i.product_id
    join accounts a on a.id = o.student_id
    where o.status = 'confirmed' and o.type = 'single' and o.for_date = p_date
      and coalesce(i.vendor_id, pr.vendor_id) = v_vendor
    union all
    select o.reference, short_name(a.full_name), o.slot, o.pickup_point_id, pr.name, o.size_id, 1
    from orders o join accounts a on a.id = o.student_id
    join weekly_menus m on m.week_start = o.for_date and m.diet = o.diet and m.day = extract(isodow from p_date)::int
    join products pr on pr.id = m.product_id
    where o.status = 'confirmed' and o.type = 'week' and pr.vendor_id = v_vendor
      and o.for_date = p_date - (extract(isodow from p_date)::int - 1)
      and not exists (select 1 from closed_days where day = p_date)
  )
  select coalesce(jsonb_agg(jsonb_build_object('reference', reference, 'student', student, 'slot', slot,
      'point', (select name from pickup_points where id = pickup_point_id),
      'name', name, 'size_id', size_id, 'quantity', quantity) order by slot, student, name), '[]'::jsonb)
  into v_lines from lines;
  return jsonb_build_object('lines', v_lines,
    'stage', (select stage from vendor_days where vendor_id = v_vendor and day = p_date));
end $$;

create or replace function public.set_vendor_day(p_date date, p_stage text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_vendor text := my_vendor_id();
begin
  if v_vendor is null then
    raise exception 'Only vendors can do this';
  end if;
  if coalesce(p_stage, '') = '' then
    delete from vendor_days where vendor_id = v_vendor and day = p_date;
  else
    insert into vendor_days (vendor_id, day, stage) values (v_vendor, p_date, p_stage)
    on conflict (vendor_id, day) do update set stage = excluded.stage;
  end if;
end $$;

-- The last 30 days: what sold, LunchMate's 15% commission, and what students said about portions.
create or replace function public.vendor_summary() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_vendor text := my_vendor_id();
  v_gross  int;
  v_count  int;
begin
  if v_vendor is null then
    raise exception 'Only vendors can see this';
  end if;
  with sold as (
    select i.quantity as n, i.quantity * i.unit_pence as pence
    from order_items i join orders o on o.id = i.order_id join products pr on pr.id = i.product_id
    where o.status = 'confirmed' and o.type = 'single' and o.for_date between uk_today() - 30 and uk_today()
      and coalesce(i.vendor_id, pr.vendor_id) = v_vendor
    union all
    select 1, round(o.subtotal_pence / 5.0)::int
    from orders o join weekly_menus m on m.week_start = o.for_date and m.diet = o.diet
    join products pr on pr.id = m.product_id
    where o.status = 'confirmed' and o.type = 'week' and pr.vendor_id = v_vendor
      and o.for_date + m.day - 1 between uk_today() - 30 and uk_today()
      and not exists (select 1 from closed_days where day = o.for_date + m.day - 1)
  )
  select coalesce(sum(pence), 0)::int, coalesce(sum(n), 0)::int into v_gross, v_count from sold;
  return jsonb_build_object(
    'portions', v_count, 'gross_pence', v_gross, 'commission_pence', round(v_gross * 0.15)::int,
    'verdicts', (
      select coalesce(jsonb_object_agg(verdict, n), '{}'::jsonb) from (
        select r.verdict, count(distinct r.order_id) as n from portion_ratings r
        join order_items i on i.order_id = r.order_id join products pr on pr.id = i.product_id
        where coalesce(i.vendor_id, pr.vendor_id) = v_vendor group by r.verdict) x));
end $$;

-- ---------------------------------------------------------------- portion feedback

create or replace function public.rate_portion(p_order text, p_verdict text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_size text;
begin
  select (select size_id from order_items where order_id = o.id order by id limit 1) into v_size
  from orders o
  where o.id = p_order and o.student_id = auth.uid() and o.status = 'confirmed'
    and o.type = 'single' and o.for_date <= uk_today();
  if v_size is null then
    raise exception 'You can rate a portion once you have had the lunch';
  end if;
  insert into portion_ratings (order_id, student_id, verdict, size_id) values (p_order, auth.uid(), p_verdict, v_size)
  on conflict (order_id) do update set verdict = excluded.verdict;
end $$;

-- ---------------------------------------------------------------- LunchMate team

create or replace function public.team_vendors() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_kitchen() then
    raise exception 'Only the LunchMate team can see this';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(v) - 'owner_id' || jsonb_build_object(
      'dishes', (select count(*) from products where vendor_id = v.id and active),
      'email', (select email from auth.users where id = v.owner_id))
    order by (v.status <> 'pending'), v.name), '[]'::jsonb) from vendors v);
end $$;

create or replace function public.set_vendor_status(p_id text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_kitchen() then
    raise exception 'Only the LunchMate team can do this';
  end if;
  update vendors set status = p_status where id = p_id;
  if not found then
    raise exception 'That vendor no longer exists';
  end if;
end $$;

-- What each vendor owes the pickup point on a day, and whether it has arrived.
create or replace function public.team_dropoffs(p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_kitchen() then
    raise exception 'Only the LunchMate team can see this';
  end if;
  return (select coalesce(jsonb_agg(row order by row ->> 'name'), '[]'::jsonb) from (
    select jsonb_build_object('name', v.name, 'portions', vendor_portions(v.id, p_date),
      'stage', (select stage from vendor_days where vendor_id = v.id and day = p_date)) as row
    from vendors v where vendor_portions(v.id, p_date) > 0) x);
end $$;

-- A week's set menu: approved vendors, the right diet, and no dish twice.
create or replace function public.set_weekly_menu(p_week date, p_diet text, p_products text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_kitchen() then
    raise exception 'Only the LunchMate team can change menus';
  end if;
  if p_week is null or extract(isodow from p_week) <> 1 or uk_today() > order_cutoff('week', p_week) then
    raise exception 'That week is locked: students have already had their last day to choose';
  end if;
  if coalesce(p_diet, '') not in ('vegan', 'vegetarian') or array_length(p_products, 1) is distinct from 5 then
    raise exception 'Choose a dish for each day';
  end if;
  if (select count(distinct id) from unnest(p_products) as chosen (id)) <> 5 then
    raise exception 'Choose a different dish for each day';
  end if;
  if exists (
    select 1 from unnest(p_products) as chosen (id)
    left join products pr on pr.id = chosen.id and pr.kind = 'meal' and pr.active
      and (p_diet = 'vegetarian' or pr.diet = 'vegan')
      and (pr.vendor_id is null or exists (select 1 from vendors v where v.id = pr.vendor_id and v.status = 'approved'))
    where pr.id is null) then
    raise exception 'Every day needs an available meal that suits this diet';
  end if;
  delete from weekly_menus where week_start = p_week and diet = p_diet;
  insert into weekly_menus (week_start, diet, day, product_id)
  select p_week, p_diet, chosen.day, chosen.id
  from unnest(p_products) with ordinality as chosen (id, day);
end $$;

-- ---------------------------------------------------------------- who may call what

revoke execute on function public.check_handover(text, text, text, text), public.my_vendor_id(),
  public.check_vendor_details(jsonb), public.apply_vendor(jsonb), public.my_vendor(), public.save_vendor(jsonb),
  public.save_meal(jsonb), public.vendor_portions(text, date), public.check_vendor_item(), public.notify_vendor_item(),
  public.vendor_cook_list(date), public.set_vendor_day(date, text), public.vendor_summary(),
  public.rate_portion(text, text), public.team_vendors(), public.set_vendor_status(text, text),
  public.team_dropoffs(date) from public, anon;
grant execute on function public.check_handover(text, text, text, text), public.my_vendor_id(),
  public.check_vendor_details(jsonb), public.apply_vendor(jsonb), public.my_vendor(), public.save_vendor(jsonb),
  public.save_meal(jsonb), public.vendor_cook_list(date), public.set_vendor_day(date, text), public.vendor_summary(),
  public.rate_portion(text, text), public.team_vendors(), public.set_vendor_status(text, text),
  public.team_dropoffs(date) to authenticated;
revoke execute on function public.vendor_portions(text, date), public.check_vendor_item(), public.notify_vendor_item()
  from authenticated;

-- ---------------------------------------------------------------- sample vendors and dish details

-- BEGIN DATA
insert into public.vendors (id, name, kind, about, area, kitchen, registration, hygiene, daily_limit, status) values
  ('v-amma', 'Amma''s Tiffin Box', 'home cook', 'South and North Indian home cooking, packed in tiffins.', 'Earlsdon', 'vegetarian', 'SAMPLE', 5, 40, 'approved'),
  ('v-shuddh', 'Shuddh Rasoi', 'home cook', 'A Jain-friendly kitchen: no onion or garlic in the Jain dishes.', 'Foleshill', 'vegetarian', 'SAMPLE', 5, 30, 'approved'),
  ('v-green', U&'Green Fork Caf\00e9', U&'caf\00e9', U&'A vegetarian caf\00e9 cooking Mediterranean, Italian and Mexican lunches.', 'City centre', 'vegetarian', 'SAMPLE', 4, 50, 'approved'),
  ('v-wok', 'Lotus Wok Kitchen', 'caterer', 'Wok and curry dishes. Meat-free food has its own pans and prep area.', 'Cheylesmore', 'separate', 'SAMPLE', 4, 35, 'approved')
on conflict (id) do nothing;

insert into public.products (id, kind, name, cuisine, diet, price_pence, icon, allergens, description, ingredients, steps, cook_minutes, active) values
  ('m-jain-dal', 'meal', 'Jain moong dal & rice', 'Indian', 'vegan', 500, U&'\+01f35b', array[]::text[], 'Yellow moong dal with tomato and cumin. No onion, garlic or root vegetables.', 'Moong dal, basmati rice, tomato, green chilli, cumin, turmeric, rapeseed oil, coriander, salt', '', null, true),
  ('m-jain-paneer', 'meal', 'Jain paneer capsicum & roti', 'Indian', 'vegetarian', 620, U&'\+01fad1', array['gluten', 'milk']::text[], 'Paneer and peppers in a tomato gravy with two rotis.', 'Paneer, capsicum, tomato, whole-wheat roti, cumin, coriander, turmeric, rapeseed oil, salt', '', null, true),
  ('m-jain-pulao', 'meal', 'Jain pea pulao & raita', 'Indian', 'vegetarian', 540, U&'\+01f35a', array['milk']::text[], 'Fragrant rice with peas and a cucumber raita.', 'Basmati rice, peas, tomato, whole spices, ghee, yoghurt, cucumber, salt', '', null, true),
  ('m-dosa', 'meal', 'Masala dosa', 'Indian', 'vegan', 560, U&'\+01f95e', array['mustard']::text[], 'A crisp dosa filled with spiced potato, with coconut chutney.', 'Rice and urad dal batter, potato, onion, mustard seeds, curry leaves, turmeric, rapeseed oil, coconut, green chilli, salt', '', null, true),
  ('m-biryani', 'meal', 'Vegetable biryani & raita', 'Indian', 'vegetarian', 620, U&'\+01f35b', array['milk']::text[], 'Layered spiced rice with vegetables and a cool raita.', 'Basmati rice, carrot, peas, cauliflower, onion, ginger, garlic, biryani spices, ghee, yoghurt, cucumber, salt', '', null, true),
  ('m-idli', 'meal', 'Idli sambar', 'Indian', 'vegan', 450, U&'\+01f358', array['mustard']::text[], 'Soft steamed idlis with sambar and coconut chutney.', 'Rice and urad dal, toor dal, carrot, onion, tamarind, mustard seeds, sambar spices, coconut, green chilli, salt', '', null, true),
  ('m-pavbhaji', 'meal', 'Pav bhaji', 'Indian', 'vegetarian', 540, U&'\+01f35e', array['gluten', 'milk']::text[], 'Buttery mashed vegetable curry with toasted rolls.', 'Wheat bread rolls, potato, cauliflower, peas, tomato, onion, garlic, butter, pav bhaji spices, lemon, salt', '', null, true),
  ('m-dhokla', 'meal', 'Dhokla & green chutney', 'Indian', 'vegetarian', 430, U&'\+01f370', array['milk', 'mustard']::text[], 'Light steamed gram-flour squares, a filling snack lunch.', 'Gram flour, yoghurt, lemon, mustard seeds, green chilli, coriander, sugar, rapeseed oil, salt', '', null, true),
  ('m-upma', 'meal', 'Vegetable upma', 'Indian', 'vegan', 420, U&'\+01f963', array['gluten', 'mustard', 'peanuts']::text[], 'Warm semolina with peas and peanuts.', 'Wheat semolina, peas, tomato, peanuts, mustard seeds, curry leaves, green chilli, rapeseed oil, salt', '', null, true),
  ('m-thepla', 'meal', 'Methi thepla & yoghurt', 'Indian', 'vegetarian', 470, U&'\+01fad3', array['gluten', 'milk']::text[], 'Gujarati fenugreek flatbreads with yoghurt.', 'Whole-wheat flour, fenugreek leaves, yoghurt, cumin, turmeric, green chilli, rapeseed oil, salt', '', null, true),
  ('m-risotto', 'meal', 'Mushroom risotto', 'Italian', 'vegetarian', 610, U&'\+01f344', array['celery', 'milk']::text[], 'Creamy arborio rice with mushrooms.', 'Arborio rice, mushrooms, onion, garlic, vegetable stock with celery, butter, vegetarian hard cheese, parsley', '', null, true),
  ('m-lasagne', 'meal', 'Vegetable lasagne', 'Italian', 'vegetarian', 630, U&'\+01f35d', array['gluten', 'milk']::text[], 'Layers of roast vegetables, tomato and white sauce.', 'Wheat pasta, tomato, courgette, spinach, onion, garlic, milk, wheat flour, butter, mozzarella with vegetarian rennet', '', null, true),
  ('m-shawarma', 'meal', 'Chickpea shawarma wrap', 'Mediterranean', 'vegan', 520, U&'\+01f32f', array['gluten', 'sesame']::text[], 'Spiced chickpeas, crunchy salad and tahini in a flatbread.', 'Wheat flatbread, chickpeas, red cabbage, cucumber, tomato, tahini, garlic, lemon, shawarma spices, olive oil', '', null, true),
  ('m-soup', 'meal', 'Lentil soup & sourdough', 'Mediterranean', 'vegan', 420, U&'\+01f372', array['celery', 'gluten']::text[], 'A hearty budget lunch.', 'Red lentils, carrot, celery, onion, garlic, cumin, vegetable stock, wheat sourdough, olive oil, salt', '', null, true),
  ('m-padthai', 'meal', 'Tofu pad thai', 'Thai', 'vegan', 620, U&'\+01f35c', array['peanuts', 'soya']::text[], 'Rice noodles with tofu, peanuts and lime.', 'Rice noodles, tofu, beansprouts, spring onion, garlic, tamarind, soy sauce, peanuts, lime, chilli, rapeseed oil', '', null, true),
  ('m-manchurian', 'meal', 'Veg manchurian & fried rice', 'Chinese', 'vegan', 580, U&'\+01f961', array['gluten', 'soya']::text[], 'Indo-Chinese vegetable dumplings in a chilli soy sauce.', 'Cabbage, carrot, wheat flour, cornflour, rice, spring onion, garlic, ginger, soy sauce, chilli, rapeseed oil', '', null, true),
  ('m-katsu', 'meal', 'Katsu tofu curry', 'Japanese', 'vegan', 630, U&'\+01f371', array['gluten', 'soya']::text[], 'Crisp tofu cutlet with a mild curry sauce and rice.', 'Tofu, wheat breadcrumbs, rice, onion, carrot, garlic, wheat flour, curry powder, soy sauce, rapeseed oil', '', null, true),
  ('m-ramen', 'meal', 'Miso mushroom ramen', 'Japanese', 'vegan', 610, U&'\+01f35c', array['gluten', 'sesame', 'soya']::text[], 'Noodles in a miso broth with mushrooms and greens.', 'Wheat noodles, soya miso, mushrooms, pak choi, sweetcorn, spring onion, garlic, ginger, sesame oil', '', null, true),
  ('m-bibimbap', 'meal', 'Tofu bibimbap', 'Korean', 'vegan', 640, U&'\+01f35a', array['gluten', 'sesame', 'soya']::text[], 'Rice bowl with tofu, vegetables and gochujang.', 'Rice, tofu, spinach, carrot, courgette, beansprouts, gochujang with wheat, soy sauce, sesame oil, garlic', '', null, true),
  ('b-dosa', 'box', 'Dosa night kit', 'Indian', 'vegan', 520, U&'\+01f4e6', array['mustard']::text[], 'Batter and filling to make your own masala dosas.', 'Rice and urad dal batter, potatoes, onion, spice pouch with mustard seeds, coconut chutney mix', 'Boil and mash the potatoes, then fry with the spice pouch and onion. Spread batter thinly on a hot pan, cook until crisp, fill and fold.', 30, true),
  ('b-ramen', 'box', 'Miso ramen kit', 'Japanese', 'vegan', 560, U&'\+01f4e6', array['gluten', 'sesame', 'soya']::text[], 'Broth paste, noodles and toppings.', 'Wheat noodles, soya miso paste, mushrooms, pak choi, spring onion, sesame oil, garlic, ginger', 'Simmer the miso paste in water with garlic and ginger. Cook the noodles, soften the mushrooms and greens, then assemble.', 20, true)
on conflict (id) do nothing;

update public.products set vendor_id = 'v-amma', protein_g = 18, jain = false, no_onion_garlic = false, ingredients = 'Toor dal, basmati rice, onion, tomato, garlic, cumin, mustard seeds, turmeric, rapeseed oil, salt' where id = 'm-dal';
update public.products set vendor_id = 'v-amma', protein_g = 17, jain = false, no_onion_garlic = false, ingredients = 'Kidney beans, basmati rice, onion, tomato, ginger, garlic, spices, rapeseed oil, salt' where id = 'm-rajma';
update public.products set vendor_id = 'v-amma', protein_g = 16, jain = false, no_onion_garlic = false, ingredients = 'Chickpeas, whole-wheat roti, onion, tomato, ginger, garlic, spices, rapeseed oil, salt' where id = 'm-chole';
update public.products set vendor_id = 'v-amma', protein_g = 14, jain = false, no_onion_garlic = false, ingredients = 'Potato, cauliflower, toor dal, whole-wheat roti, onion, garlic, mustard seeds, spices, rapeseed oil' where id = 'm-aloo';
update public.products set vendor_id = 'v-amma', protein_g = 13, jain = false, no_onion_garlic = false, ingredients = 'Toor dal, rice, onion, carrot, green beans, coconut, tamarind, mustard seeds, sambar spices' where id = 'm-sambar';
update public.products set vendor_id = 'v-shuddh', protein_g = 15, jain = false, no_onion_garlic = false, ingredients = 'Rice, moong dal, onion, ghee, cumin, turmeric, salt' where id = 'm-khichdi';
update public.products set vendor_id = 'v-shuddh', protein_g = 24, jain = false, no_onion_garlic = false, ingredients = 'Paneer, spinach, whole-wheat roti, onion, garlic, tomato, spices, rapeseed oil' where id = 'm-paneer';
update public.products set vendor_id = 'v-amma', protein_g = 12, jain = false, no_onion_garlic = false, ingredients = 'Yoghurt, gram flour, rice, onion, mustard seeds, curry leaves, spices, salt' where id = 'm-kadhi';
update public.products set vendor_id = 'v-amma', protein_g = 11, jain = false, no_onion_garlic = true, ingredients = 'Rice, yoghurt, milk, mustard seeds, curry leaves, green chilli, salt' where id = 'm-curdrice';
update public.products set vendor_id = 'v-green', protein_g = 13, jain = false, no_onion_garlic = false, ingredients = 'Durum wheat penne, tomato, peppers, garlic, chilli, olive oil, basil, salt' where id = 'm-arrabbiata';
update public.products set vendor_id = 'v-green', protein_g = 19, jain = false, no_onion_garlic = false, ingredients = 'Durum wheat pasta, basil, pine nuts, vegetarian hard cheese, garlic, courgette, tomato, olive oil' where id = 'm-pesto';
update public.products set vendor_id = 'v-green', protein_g = 18, jain = false, no_onion_garlic = false, ingredients = 'Black beans, rice, sweetcorn, avocado, tomato, onion, lime, coriander, spices' where id = 'm-burrito';
update public.products set vendor_id = 'v-green', protein_g = 21, jain = false, no_onion_garlic = false, ingredients = 'Wheat tortilla, cheddar made with vegetarian rennet, peppers, onion, spices' where id = 'm-quesadilla';
update public.products set vendor_id = 'v-wok', protein_g = 14, jain = false, no_onion_garlic = false, ingredients = 'Wheat noodles, cabbage, carrot, peppers, spring onion, garlic, soy sauce, sesame oil' where id = 'm-noodles';
update public.products set vendor_id = 'v-wok', protein_g = 20, jain = false, no_onion_garlic = false, ingredients = 'Tofu, rice, peas, spring onion, garlic, soy sauce, sesame oil' where id = 'm-tofu';
update public.products set vendor_id = 'v-green', protein_g = 19, jain = false, no_onion_garlic = false, ingredients = 'Chickpeas, herbs, onion, garlic, tahini, rice, cucumber, tomato, lemon, olive oil' where id = 'm-falafel';
update public.products set vendor_id = 'v-green', protein_g = 23, jain = false, no_onion_garlic = false, ingredients = 'Halloumi made with vegetarian rennet, wheat couscous, cucumber, olives, lemon, olive oil' where id = 'm-halloumi';
update public.products set vendor_id = 'v-wok', protein_g = 17, jain = false, no_onion_garlic = false, ingredients = 'Coconut milk, tofu, aubergine, green beans, green chilli, lemongrass, garlic, basil, soy sauce' where id = 'm-green';
update public.products set vendor_id = 'v-amma', protein_g = 17, jain = false, no_onion_garlic = false where id = 'b-dal';
update public.products set vendor_id = 'v-shuddh', protein_g = 22, jain = false, no_onion_garlic = false where id = 'b-paneer';
update public.products set vendor_id = 'v-amma', protein_g = 14, jain = false, no_onion_garlic = false where id = 'b-khichdi';
update public.products set vendor_id = 'v-green', protein_g = 12, jain = false, no_onion_garlic = false where id = 'b-pasta';
update public.products set vendor_id = 'v-green', protein_g = 16, jain = false, no_onion_garlic = false where id = 'b-tacos';
update public.products set vendor_id = 'v-wok', protein_g = 19, jain = false, no_onion_garlic = false where id = 'b-stirfry';
update public.products set vendor_id = 'v-shuddh', protein_g = 16, jain = true, no_onion_garlic = true, ingredients = 'Moong dal, basmati rice, tomato, green chilli, cumin, turmeric, rapeseed oil, coriander, salt' where id = 'm-jain-dal';
update public.products set vendor_id = 'v-shuddh', protein_g = 23, jain = true, no_onion_garlic = true, ingredients = 'Paneer, capsicum, tomato, whole-wheat roti, cumin, coriander, turmeric, rapeseed oil, salt' where id = 'm-jain-paneer';
update public.products set vendor_id = 'v-shuddh', protein_g = 13, jain = true, no_onion_garlic = true, ingredients = 'Basmati rice, peas, tomato, whole spices, ghee, yoghurt, cucumber, salt' where id = 'm-jain-pulao';
update public.products set vendor_id = 'v-amma', protein_g = 11, jain = false, no_onion_garlic = false, ingredients = 'Rice and urad dal batter, potato, onion, mustard seeds, curry leaves, turmeric, rapeseed oil, coconut, green chilli, salt' where id = 'm-dosa';
update public.products set vendor_id = 'v-amma', protein_g = 14, jain = false, no_onion_garlic = false, ingredients = 'Basmati rice, carrot, peas, cauliflower, onion, ginger, garlic, biryani spices, ghee, yoghurt, cucumber, salt' where id = 'm-biryani';
update public.products set vendor_id = 'v-amma', protein_g = 13, jain = false, no_onion_garlic = false, ingredients = 'Rice and urad dal, toor dal, carrot, onion, tamarind, mustard seeds, sambar spices, coconut, green chilli, salt' where id = 'm-idli';
update public.products set vendor_id = 'v-amma', protein_g = 13, jain = false, no_onion_garlic = false, ingredients = 'Wheat bread rolls, potato, cauliflower, peas, tomato, onion, garlic, butter, pav bhaji spices, lemon, salt' where id = 'm-pavbhaji';
update public.products set vendor_id = 'v-shuddh', protein_g = 12, jain = true, no_onion_garlic = true, ingredients = 'Gram flour, yoghurt, lemon, mustard seeds, green chilli, coriander, sugar, rapeseed oil, salt' where id = 'm-dhokla';
update public.products set vendor_id = 'v-shuddh', protein_g = 10, jain = true, no_onion_garlic = true, ingredients = 'Wheat semolina, peas, tomato, peanuts, mustard seeds, curry leaves, green chilli, rapeseed oil, salt' where id = 'm-upma';
update public.products set vendor_id = 'v-shuddh', protein_g = 12, jain = true, no_onion_garlic = true, ingredients = 'Whole-wheat flour, fenugreek leaves, yoghurt, cumin, turmeric, green chilli, rapeseed oil, salt' where id = 'm-thepla';
update public.products set vendor_id = 'v-green', protein_g = 14, jain = false, no_onion_garlic = false, ingredients = 'Arborio rice, mushrooms, onion, garlic, vegetable stock with celery, butter, vegetarian hard cheese, parsley' where id = 'm-risotto';
update public.products set vendor_id = 'v-green', protein_g = 22, jain = false, no_onion_garlic = false, ingredients = 'Wheat pasta, tomato, courgette, spinach, onion, garlic, milk, wheat flour, butter, mozzarella with vegetarian rennet' where id = 'm-lasagne';
update public.products set vendor_id = 'v-green', protein_g = 18, jain = false, no_onion_garlic = false, ingredients = 'Wheat flatbread, chickpeas, red cabbage, cucumber, tomato, tahini, garlic, lemon, shawarma spices, olive oil' where id = 'm-shawarma';
update public.products set vendor_id = 'v-green', protein_g = 17, jain = false, no_onion_garlic = false, ingredients = 'Red lentils, carrot, celery, onion, garlic, cumin, vegetable stock, wheat sourdough, olive oil, salt' where id = 'm-soup';
update public.products set vendor_id = 'v-wok', protein_g = 21, jain = false, no_onion_garlic = false, ingredients = 'Rice noodles, tofu, beansprouts, spring onion, garlic, tamarind, soy sauce, peanuts, lime, chilli, rapeseed oil' where id = 'm-padthai';
update public.products set vendor_id = 'v-wok', protein_g = 12, jain = false, no_onion_garlic = false, ingredients = 'Cabbage, carrot, wheat flour, cornflour, rice, spring onion, garlic, ginger, soy sauce, chilli, rapeseed oil' where id = 'm-manchurian';
update public.products set vendor_id = 'v-wok', protein_g = 22, jain = false, no_onion_garlic = false, ingredients = 'Tofu, wheat breadcrumbs, rice, onion, carrot, garlic, wheat flour, curry powder, soy sauce, rapeseed oil' where id = 'm-katsu';
update public.products set vendor_id = 'v-wok', protein_g = 18, jain = false, no_onion_garlic = false, ingredients = 'Wheat noodles, soya miso, mushrooms, pak choi, sweetcorn, spring onion, garlic, ginger, sesame oil' where id = 'm-ramen';
update public.products set vendor_id = 'v-wok', protein_g = 22, jain = false, no_onion_garlic = false, ingredients = 'Rice, tofu, spinach, carrot, courgette, beansprouts, gochujang with wheat, soy sauce, sesame oil, garlic' where id = 'm-bibimbap';
update public.products set vendor_id = 'v-amma', protein_g = 12, jain = false, no_onion_garlic = false where id = 'b-dosa';
update public.products set vendor_id = 'v-wok', protein_g = 16, jain = false, no_onion_garlic = false where id = 'b-ramen';

update public.order_items i set vendor_id = p.vendor_id from public.products p
where p.id = i.product_id and i.vendor_id is null;
-- END DATA

commit;
