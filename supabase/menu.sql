-- Starting menu. Run once, after schema.sql. Written by scripts/generate_data.py.
-- All dishes, prices and allergens are made up.

insert into public.products (id, kind, name, cuisine, diet, price_pence, icon, allergens, description, ingredients, steps, cook_minutes, active) values
  ('m-dal', 'meal', 'Dal tadka & jeera rice', 'Indian', 'vegan', 500, '🍛', array['mustard']::text[], 'Yellow lentils with a cumin and garlic tempering, just like at home.', '', '', null, true),
  ('m-rajma', 'meal', 'Rajma chawal', 'Indian', 'vegan', 520, '🫘', array[]::text[], 'Slow-cooked kidney beans in onion-tomato gravy over basmati rice.', '', '', null, true),
  ('m-chole', 'meal', 'Chana masala & roti', 'Indian', 'vegan', 540, '🫓', array['gluten']::text[], 'Spiced chickpeas with two soft whole-wheat rotis.', '', '', null, true),
  ('m-aloo', 'meal', 'Aloo gobi, dal & roti', 'Indian', 'vegan', 580, '🥔', array['gluten', 'mustard']::text[], 'Potato and cauliflower sabzi with a small dal and rotis.', '', '', null, true),
  ('m-sambar', 'meal', 'Sambar rice & beans poriyal', 'Indian', 'vegan', 520, '🥘', array['mustard']::text[], 'South Indian lentil and vegetable sambar with coconut green beans.', '', '', null, true),
  ('m-khichdi', 'meal', 'Moong dal khichdi with ghee', 'Indian', 'vegetarian', 480, '🍲', array['milk']::text[], 'Soft rice and lentils, gently spiced. Comfort food.', '', '', null, true),
  ('m-paneer', 'meal', 'Palak paneer & roti', 'Indian', 'vegetarian', 620, '🥬', array['milk', 'gluten']::text[], 'Paneer in a spinach gravy with two rotis.', '', '', null, true),
  ('m-kadhi', 'meal', 'Kadhi chawal', 'Indian', 'vegetarian', 500, '🥣', array['milk', 'mustard']::text[], 'Tangy yoghurt and gram-flour curry with steamed rice.', '', '', null, true),
  ('m-curdrice', 'meal', 'Curd rice with pickle', 'Indian', 'vegetarian', 450, '🍚', array['milk', 'mustard']::text[], 'Cooling yoghurt rice with a curry leaf tempering.', '', '', null, true),
  ('m-arrabbiata', 'meal', 'Penne arrabbiata', 'Italian', 'vegan', 540, '🍝', array['gluten']::text[], 'Penne in a garlicky chilli tomato sauce with roasted peppers.', '', '', null, true),
  ('m-pesto', 'meal', 'Pesto pasta & roast veg', 'Italian', 'vegetarian', 590, '🌿', array['gluten', 'milk', 'tree nuts']::text[], 'Basil pesto, courgette and tomatoes with vegetarian hard cheese.', '', '', null, true),
  ('m-burrito', 'meal', 'Bean burrito bowl', 'Mexican', 'vegan', 590, '🌯', array[]::text[], 'Black beans, lime rice, salsa, sweetcorn and guacamole.', '', '', null, true),
  ('m-quesadilla', 'meal', 'Veggie quesadilla', 'Mexican', 'vegetarian', 560, '🧀', array['gluten', 'milk']::text[], 'Peppers, onion and cheddar in a toasted tortilla.', '', '', null, true),
  ('m-noodles', 'meal', 'Veg hakka noodles', 'Chinese', 'vegan', 550, '🍜', array['gluten', 'soya', 'sesame']::text[], 'Wok-tossed noodles with crunchy vegetables.', '', '', null, true),
  ('m-tofu', 'meal', 'Tofu fried rice', 'Chinese', 'vegan', 560, '🥡', array['soya', 'sesame']::text[], 'Fried rice with crisp tofu, spring onion and peas.', '', '', null, true),
  ('m-falafel', 'meal', 'Falafel & hummus bowl', 'Mediterranean', 'vegan', 600, '🧆', array['sesame']::text[], 'Falafel, hummus, herbed rice and a chopped salad.', '', '', null, true),
  ('m-halloumi', 'meal', 'Halloumi couscous salad', 'Mediterranean', 'vegetarian', 630, '🥗', array['milk', 'gluten']::text[], 'Grilled halloumi, lemon couscous, cucumber and olives.', '', '', null, true),
  ('m-green', 'meal', 'Thai green curry & rice', 'Thai', 'vegan', 620, '🥥', array['soya']::text[], 'Coconut green curry with tofu and vegetables over jasmine rice.', '', '', null, true),
  ('b-dal', 'box', 'Home-style dal & rice kit', 'Indian', 'vegan', 400, '📦', array['mustard']::text[], 'Everything for a pot of dal and fluffy rice.', 'Toor dal, basmati rice, onion, tomato, garlic, spice pouch, coriander', 'Rinse and boil the dal with turmeric. Cook the rice. Temper the spice pouch with onion and garlic, add tomato, then stir into the dal.', 30, true),
  ('b-paneer', 'box', 'Paneer butter masala kit', 'Indian', 'vegetarian', 550, '📦', array['milk', 'tree nuts']::text[], 'A weekend favourite you can make on a weekday.', 'Paneer, tomato purée, butter, cream, cashews, basmati rice, spice pouch', 'Cook the rice. Simmer purée, cashews and spices, blend or mash, then add butter, cream and paneer.', 35, true),
  ('b-khichdi', 'box', 'Vegetable khichdi kit', 'Indian', 'vegan', 400, '📦', array['mustard']::text[], 'One pot, very little washing up.', 'Rice, moong dal, carrot, peas, onion, ginger, spice pouch, oil', 'Fry the spice pouch and onion, add everything else with water, cover and simmer until soft.', 30, true),
  ('b-pasta', 'box', 'Tomato basil pasta kit', 'Italian', 'vegan', 420, '📦', array['gluten']::text[], 'Twenty minutes from box to bowl.', 'Penne, chopped tomatoes, garlic, basil, olive oil, chilli flakes', 'Boil the pasta. Soften garlic in oil, add tomatoes and chilli, simmer, toss with pasta and basil.', 20, true),
  ('b-tacos', 'box', 'Bean taco kit', 'Mexican', 'vegan', 480, '📦', array['gluten']::text[], 'Build-your-own tacos, good for sharing.', 'Wheat tortillas, black beans, sweetcorn, lettuce, salsa, lime, taco spice', 'Warm the beans and corn with the spice. Heat the tortillas, fill, top with salsa and lime.', 20, true),
  ('b-stirfry', 'box', 'Tofu stir-fry noodle kit', 'Chinese', 'vegan', 500, '📦', array['soya', 'gluten', 'sesame']::text[], 'Quicker than waiting for a takeaway.', 'Noodles, tofu, mixed vegetables, soy sauce, sesame oil, ginger, garlic', 'Cook the noodles. Fry tofu until golden, add vegetables and sauce, toss with noodles.', 20, true);

insert into public.pickup_points (id, name, details) values
  ('p-library', 'Library entrance', 'Look for the green LunchMate bags'),
  ('p-union', 'Students'' Union foyer', 'By the main doors'),
  ('p-halls', 'City centre halls reception', 'Ask at the front desk');

-- A year of weekly set menus from the four-week rotation. The kitchen can change any future week.
insert into public.weekly_menus (week_start, diet, day, product_id)
select w.week_start, r.diet, r.day, r.product_id
from (
  select (date_trunc('week', public.uk_today())::date + 7 * n) as week_start
  from generate_series(-8, 52) as n
) w
join (values
    ('vegetarian', 0, 1, 'm-dal'),
    ('vegetarian', 0, 2, 'm-paneer'),
    ('vegetarian', 0, 3, 'm-arrabbiata'),
    ('vegetarian', 0, 4, 'm-kadhi'),
    ('vegetarian', 0, 5, 'm-burrito'),
    ('vegetarian', 1, 1, 'm-rajma'),
    ('vegetarian', 1, 2, 'm-curdrice'),
    ('vegetarian', 1, 3, 'm-noodles'),
    ('vegetarian', 1, 4, 'm-paneer'),
    ('vegetarian', 1, 5, 'm-halloumi'),
    ('vegetarian', 2, 1, 'm-chole'),
    ('vegetarian', 2, 2, 'm-khichdi'),
    ('vegetarian', 2, 3, 'm-green'),
    ('vegetarian', 2, 4, 'm-aloo'),
    ('vegetarian', 2, 5, 'm-pesto'),
    ('vegetarian', 3, 1, 'm-sambar'),
    ('vegetarian', 3, 2, 'm-kadhi'),
    ('vegetarian', 3, 3, 'm-falafel'),
    ('vegetarian', 3, 4, 'm-paneer'),
    ('vegetarian', 3, 5, 'm-quesadilla'),
    ('vegan', 0, 1, 'm-dal'),
    ('vegan', 0, 2, 'm-chole'),
    ('vegan', 0, 3, 'm-arrabbiata'),
    ('vegan', 0, 4, 'm-sambar'),
    ('vegan', 0, 5, 'm-burrito'),
    ('vegan', 1, 1, 'm-rajma'),
    ('vegan', 1, 2, 'm-aloo'),
    ('vegan', 1, 3, 'm-noodles'),
    ('vegan', 1, 4, 'm-dal'),
    ('vegan', 1, 5, 'm-falafel'),
    ('vegan', 2, 1, 'm-chole'),
    ('vegan', 2, 2, 'm-sambar'),
    ('vegan', 2, 3, 'm-green'),
    ('vegan', 2, 4, 'm-aloo'),
    ('vegan', 2, 5, 'm-tofu'),
    ('vegan', 3, 1, 'm-rajma'),
    ('vegan', 3, 2, 'm-dal'),
    ('vegan', 3, 3, 'm-falafel'),
    ('vegan', 3, 4, 'm-chole'),
    ('vegan', 3, 5, 'm-arrabbiata')
) as r (diet, rotation_week, day, product_id)
  -- the same counting as docs/js/rules.js: weeks since Monday 5 January 2026
  on r.rotation_week = mod((w.week_start - date '2026-01-05') / 7, 4);
