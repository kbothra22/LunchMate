-- LunchMate update 5: students can share their allergies with whoever cooks their order.
-- Run once in the SQL Editor. It is safe to run again.
--
-- Allergies are health information. Nothing is shared unless the student ticks the box, and it stops
-- as soon as they untick it. A vendor sees it only for upcoming orders of their own food.

begin;

alter table public.preferences add column if not exists share_allergies boolean not null default false;
alter table public.preferences add column if not exists allergy_note text not null default ''
  check (char_length(allergy_note) <= 200);

create or replace function public.save_allergies(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_avoid text[] := array(select distinct jsonb_array_elements_text(coalesce(p -> 'avoid', '[]'::jsonb)));
  v_note  text := trim(coalesce(p ->> 'note', ''));
begin
  perform check_student();
  if not v_avoid <@ array['celery', 'eggs', 'gluten', 'lupin', 'milk', 'mustard', 'peanuts', 'sesame', 'soya',
                          'sulphites', 'tree nuts'] then
    raise exception 'Check your allergies';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'Keep the note to 200 characters';
  end if;
  insert into preferences (student_id, avoid, allergy_note, share_allergies)
  values (auth.uid(), v_avoid, v_note, coalesce((p ->> 'share')::boolean, false))
  on conflict (student_id) do update set
    avoid = excluded.avoid, allergy_note = excluded.allergy_note, share_allergies = excluded.share_allergies;
end $$;

-- What a student has chosen to share, or nothing. Only the two functions below may ask.
create or replace function public.shared_allergies(p_student uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('allergens', to_jsonb(avoid), 'note', allergy_note)
  from preferences
  where student_id = p_student and share_allergies and (cardinality(avoid) > 0 or allergy_note <> '')
$$;

-- Allergens in a dish that the student has shared that they avoid.
create or replace function public.allergy_clash(p_student uuid, p_allergens text[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(a), '[]'::jsonb) from preferences p, unnest(p.avoid) as a
  where p.student_id = p_student and p.share_allergies and a = any (p_allergens)
$$;

create or replace function public.vendor_cook_list(p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_vendor text := my_vendor_id();
  v_open   boolean := p_date >= uk_today();   -- past customers' allergies are not shown
  v_lines  jsonb;
begin
  if v_vendor is null then
    raise exception 'Only vendors can see this';
  end if;
  with lines as (
    select o.reference, o.student_id, short_name(a.full_name) as student, o.slot, o.pickup_point_id, pr.name,
           pr.allergens, i.size_id, i.quantity
    from order_items i join orders o on o.id = i.order_id join products pr on pr.id = i.product_id
    join accounts a on a.id = o.student_id
    where o.status = 'confirmed' and o.type = 'single' and o.for_date = p_date
      and coalesce(i.vendor_id, pr.vendor_id) = v_vendor
    union all
    select o.reference, o.student_id, short_name(a.full_name), o.slot, o.pickup_point_id, pr.name,
           pr.allergens, o.size_id, 1
    from orders o join accounts a on a.id = o.student_id
    join weekly_menus m on m.week_start = o.for_date and m.diet = o.diet and m.day = extract(isodow from p_date)::int
    join products pr on pr.id = m.product_id
    where o.status = 'confirmed' and o.type = 'week' and pr.vendor_id = v_vendor
      and o.for_date = p_date - (extract(isodow from p_date)::int - 1)
      and not exists (select 1 from closed_days where day = p_date)
  )
  select coalesce(jsonb_agg(jsonb_build_object('reference', reference, 'student', student, 'slot', slot,
      'point', (select name from pickup_points where id = pickup_point_id),
      'name', name, 'size_id', size_id, 'quantity', quantity,
      'allergies', case when v_open then shared_allergies(student_id) end,
      'clash', case when v_open then allergy_clash(student_id, allergens) else '[]'::jsonb end)
    order by slot, student, name), '[]'::jsonb)
  into v_lines from lines;
  return jsonb_build_object('lines', v_lines,
    'stage', (select stage from vendor_days where vendor_id = v_vendor and day = p_date));
end $$;

create or replace function public.kitchen_orders(p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_week date := p_date - (extract(isodow from p_date)::int - 1);
  v_day  int  := extract(isodow from p_date)::int;
  v_open boolean := p_date >= uk_today();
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
        'allergies', case when v_open then shared_allergies(o.student_id) end,
        'items', case when o.type = 'single' then
            (select jsonb_agg(jsonb_build_object('name', i.name, 'size_id', i.size_id, 'quantity', i.quantity,
               'clash', case when v_open then allergy_clash(o.student_id, pr.allergens) else '[]'::jsonb end))
             from order_items i join products pr on pr.id = i.product_id where i.order_id = o.id)
          else
            (select jsonb_agg(jsonb_build_object('name', pr.name, 'size_id', o.size_id, 'quantity', 1,
               'clash', case when v_open then allergy_clash(o.student_id, pr.allergens) else '[]'::jsonb end))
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

revoke execute on function public.shared_allergies(uuid), public.allergy_clash(uuid, text[])
  from public, anon, authenticated;
revoke execute on function public.save_allergies(jsonb) from public, anon;
grant execute on function public.save_allergies(jsonb) to authenticated;

-- A few of the made-up sample customers share an allergy, so there is something to see.
insert into public.preferences (student_id, avoid, allergy_note, share_allergies)
select s.id,
  case (s.n / 9) % 3 when 0 then array['peanuts', 'tree nuts'] when 1 then array['milk'] else array['gluten'] end,
  case (s.n / 9) % 3 when 0 then 'Severe nut allergy' when 1 then 'Lactose intolerant' else 'Coeliac' end,
  true
from (
  select id, substring(email from 9 for 3)::int as n from auth.users where email ~ '^customer[0-9]{3}@example\.com$'
) s
where s.n % 9 = 0
on conflict (student_id) do nothing;

commit;
