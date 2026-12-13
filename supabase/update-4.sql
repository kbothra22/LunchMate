-- LunchMate update 4: repairs special characters that were garbled when update-3.sql was copied.
-- Run once in the SQL Editor. It is safe to run again.

begin;

alter table public.vendors drop constraint if exists vendors_kind_check;
update public.vendors set kind = U&'caf\00e9' where kind like 'caf%';
alter table public.vendors add constraint vendors_kind_check check (kind in ('home cook', U&'caf\00e9', 'caterer'));
update public.vendors set name = U&'Green Fork Caf\00e9', about = U&'A vegetarian caf\00e9 cooking Mediterranean, Italian and Mexican lunches.' where id = 'v-green';

update public.products p set icon = v.icon from (values
  ('m-jain-dal', U&'\+01f35b'),
  ('m-jain-paneer', U&'\+01fad1'),
  ('m-jain-pulao', U&'\+01f35a'),
  ('m-dosa', U&'\+01f95e'),
  ('m-biryani', U&'\+01f35b'),
  ('m-idli', U&'\+01f358'),
  ('m-pavbhaji', U&'\+01f35e'),
  ('m-dhokla', U&'\+01f370'),
  ('m-upma', U&'\+01f963'),
  ('m-thepla', U&'\+01fad3'),
  ('m-risotto', U&'\+01f344'),
  ('m-lasagne', U&'\+01f35d'),
  ('m-shawarma', U&'\+01f32f'),
  ('m-soup', U&'\+01f372'),
  ('m-padthai', U&'\+01f35c'),
  ('m-manchurian', U&'\+01f961'),
  ('m-katsu', U&'\+01f371'),
  ('m-ramen', U&'\+01f35c'),
  ('m-bibimbap', U&'\+01f35a'),
  ('b-dosa', U&'\+01f4e6'),
  ('b-ramen', U&'\+01f4e6')
) as v (id, icon) where p.id = v.id;
-- dishes vendors added themselves
update public.products set icon = case when kind = 'box' then U&'\+01f4e6' else U&'\+01f37d\fe0f' end
where vendor_id is not null and id not like 'm-%' and id not like 'b-%';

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

commit;
