-- Optional, for demonstrations. Gives the sample kitchen "Amma's Tiffin Box" a vendor login,
-- with made-up orders to look at.
--
-- 1. On the website: Create account and choose "I sell food", with your own choice of email and
--    password. Do not send the application form that appears.
-- 2. Run this whole script in the SQL Editor, then reload the website.
--
-- Run it again whenever you want fresh upcoming orders. No notifications are sent.

do $$
declare
  v_user  uuid;
  v_found int;
  v_list  text;
begin
  -- already set up? then this run only refreshes the orders
  select owner_id into v_user from public.vendors where id = 'v-amma';
  if v_user is null then
    -- the account that signed up to sell and is still waiting. If several are, the one named Demo Vendor.
    with waiting as (
      select a.id, a.full_name, u.email
      from public.accounts a join auth.users u on u.id = a.id
      where u.raw_user_meta_data ->> 'account_type' = 'vendor'
        and (a.role = 'student' or exists (select 1 from public.vendors v where v.owner_id = a.id and v.status = 'pending'
          and not exists (select 1 from public.products p where p.vendor_id = v.id)))
        and not exists (select 1 from public.orders o where o.student_id = a.id)
    )
    select count(*), (array_agg(id))[1], string_agg(full_name || ' <' || email || '>', ', ')
    into v_found, v_user, v_list
    from waiting
    where lower(trim(full_name)) = 'demo vendor'
      or not exists (select 1 from waiting where lower(trim(full_name)) = 'demo vendor');
    if v_found = 0 then
      raise exception 'No account has signed up with "I sell food" yet. Create it on the website, then run this again.';
    end if;
    if v_found > 1 then
      raise exception 'More than one seller sign-up is waiting (%). Create one with the name Demo Vendor.', v_list;
    end if;
  end if;

  -- an application sent by mistake, with no dishes yet, is dropped
  delete from public.vendors v where v.owner_id = v_user and v.id <> 'v-amma' and v.status = 'pending'
    and not exists (select 1 from public.products p where p.vendor_id = v.id);
  update public.vendors set owner_id = v_user where id = 'v-amma';
  update public.accounts set role = 'vendor' where id = v_user;

  -- made-up orders for the last two weeks and the next one, placed by the sample customers
  delete from public.orders where reference like 'LM-VD-%';
  drop table if exists vendor_demo;
  create temporary table vendor_demo on commit drop as
  with days as (
    select d::date as day, row_number() over (order by d) as dn
    from generate_series(public.uk_today() - 14, public.uk_today() + 9, interval '1 day') as d
    where extract(isodow from d) < 6 and d::date not in (select day from public.closed_days)
  ), students as (
    select id, row_number() over (order by email) as sn, count(*) over () as total
    from auth.users where email ~ '^customer[0-9]{3}@example\.com$'
  ), dishes as (
    select id, name, price_pence, row_number() over (order by id) as pn, count(*) over () as total
    from public.products where vendor_id = 'v-amma' and kind = 'meal' and active
  ), wanted as (
    select day, dn, k from days, generate_series(1, 6) as k where k <= 3 + dn % 4
  )
  select 'LM-VD-' || to_char(w.day, 'MMDD') || '-' || w.k as reference, s.id as student, w.day,
    (array['12:00', '12:30', '13:00', '13:30'])[1 + (w.dn + w.k) % 4] as slot,
    (select id from public.pickup_points where active order by name limit 1) as point,
    d.id as product, d.name, z.size, public.size_price(d.price_pence, z.size) as unit,
    case when (w.dn + w.k) % 5 = 0 then 2 else 1 end as quantity
  from wanted w
  join students s on s.sn = 1 + (w.dn * 7 + w.k) % s.total
  join dishes d on d.pn = 1 + (w.dn + w.k * 3) % d.total
  cross join lateral (select (array['s1', 's1', 's12', 's23'])[1 + (w.dn * 3 + w.k) % 4] as size) z;

  alter table public.orders disable trigger user;
  insert into public.orders (student_id, type, for_date, slot, handover, pickup_point_id, subtotal_pence, reference, created_at)
  select student, 'single', day, slot, 'pickup', point, unit * quantity, reference,
    least(now(), (day - 2) + time '18:00')
  from vendor_demo;
  alter table public.orders enable trigger user;

  alter table public.order_items disable trigger items_notify_vendor;
  insert into public.order_items (order_id, product_id, size_id, name, quantity, unit_pence)
  select o.id, v.product, v.size, v.name, v.quantity, v.unit
  from vendor_demo v join public.orders o on o.reference = v.reference;
  alter table public.order_items enable trigger items_notify_vendor;

  -- what some of them thought of the portion
  insert into public.portion_ratings (order_id, student_id, verdict, size_id)
  select o.id, o.student_id,
    (array['right', 'right', 'right', 'too_much', 'not_enough'])[1 + (row_number() over (order by o.reference))::int % 5],
    v.size
  from vendor_demo v join public.orders o on o.reference = v.reference
  where v.day < public.uk_today() and right(v.reference, 1) in ('1', '2', '3');
end $$;

-- what to log in with, and how much there is to see
select u.email as log_in_with, v.name as kitchen,
  (select count(*) from public.orders where reference like 'LM-VD-%') as made_up_orders
from public.vendors v join auth.users u on u.id = v.owner_id
where v.id = 'v-amma';

-- To undo it later:
--   delete from public.orders where reference like 'LM-VD-%';
--   update public.vendors set owner_id = null where id = 'v-amma';
