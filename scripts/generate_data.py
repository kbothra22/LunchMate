#!/usr/bin/env python3
"""Writes the starting menu twice: docs/js/seed-data.js (demo mode) and supabase/menu.sql.

Edit the lists below, then run:  python3 scripts/generate_data.py
Everything here is made up. A real kitchen must check every allergen before selling.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# id, name, cuisine, diet, price of "serves 1" in pence, icon, allergens, description
MEALS = [
    ("m-dal", "Dal tadka & jeera rice", "Indian", "vegan", 500, "🍛", ["mustard"],
     "Yellow lentils with a cumin and garlic tempering, just like at home."),
    ("m-rajma", "Rajma chawal", "Indian", "vegan", 520, "🫘", [],
     "Slow-cooked kidney beans in onion-tomato gravy over basmati rice."),
    ("m-chole", "Chana masala & roti", "Indian", "vegan", 540, "🫓", ["gluten"],
     "Spiced chickpeas with two soft whole-wheat rotis."),
    ("m-aloo", "Aloo gobi, dal & roti", "Indian", "vegan", 580, "🥔", ["gluten", "mustard"],
     "Potato and cauliflower sabzi with a small dal and rotis."),
    ("m-sambar", "Sambar rice & beans poriyal", "Indian", "vegan", 520, "🥘", ["mustard"],
     "South Indian lentil and vegetable sambar with coconut green beans."),
    ("m-khichdi", "Moong dal khichdi with ghee", "Indian", "vegetarian", 480, "🍲", ["milk"],
     "Soft rice and lentils, gently spiced. Comfort food."),
    ("m-paneer", "Palak paneer & roti", "Indian", "vegetarian", 620, "🥬", ["milk", "gluten"],
     "Paneer in a spinach gravy with two rotis."),
    ("m-kadhi", "Kadhi chawal", "Indian", "vegetarian", 500, "🥣", ["milk", "mustard"],
     "Tangy yoghurt and gram-flour curry with steamed rice."),
    ("m-curdrice", "Curd rice with pickle", "Indian", "vegetarian", 450, "🍚", ["milk", "mustard"],
     "Cooling yoghurt rice with a curry leaf tempering."),
    ("m-arrabbiata", "Penne arrabbiata", "Italian", "vegan", 540, "🍝", ["gluten"],
     "Penne in a garlicky chilli tomato sauce with roasted peppers."),
    ("m-pesto", "Pesto pasta & roast veg", "Italian", "vegetarian", 590, "🌿", ["gluten", "milk", "tree nuts"],
     "Basil pesto, courgette and tomatoes with vegetarian hard cheese."),
    ("m-burrito", "Bean burrito bowl", "Mexican", "vegan", 590, "🌯", [],
     "Black beans, lime rice, salsa, sweetcorn and guacamole."),
    ("m-quesadilla", "Veggie quesadilla", "Mexican", "vegetarian", 560, "🧀", ["gluten", "milk"],
     "Peppers, onion and cheddar in a toasted tortilla."),
    ("m-noodles", "Veg hakka noodles", "Chinese", "vegan", 550, "🍜", ["gluten", "soya", "sesame"],
     "Wok-tossed noodles with crunchy vegetables."),
    ("m-tofu", "Tofu fried rice", "Chinese", "vegan", 560, "🥡", ["soya", "sesame"],
     "Fried rice with crisp tofu, spring onion and peas."),
    ("m-falafel", "Falafel & hummus bowl", "Mediterranean", "vegan", 600, "🧆", ["sesame"],
     "Falafel, hummus, herbed rice and a chopped salad."),
    ("m-halloumi", "Halloumi couscous salad", "Mediterranean", "vegetarian", 630, "🥗", ["milk", "gluten"],
     "Grilled halloumi, lemon couscous, cucumber and olives."),
    ("m-green", "Thai green curry & rice", "Thai", "vegan", 620, "🥥", ["soya"],
     "Coconut green curry with tofu and vegetables over jasmine rice."),
]

# id, name, cuisine, diet, price, icon, allergens, minutes, ingredients, steps, description
BOXES = [
    ("b-dal", "Home-style dal & rice kit", "Indian", "vegan", 400, "📦", ["mustard"], 30,
     "Toor dal, basmati rice, onion, tomato, garlic, spice pouch, coriander",
     "Rinse and boil the dal with turmeric. Cook the rice. Temper the spice pouch with onion and garlic, add tomato, then stir into the dal.",
     "Everything for a pot of dal and fluffy rice."),
    ("b-paneer", "Paneer butter masala kit", "Indian", "vegetarian", 550, "📦", ["milk", "tree nuts"], 35,
     "Paneer, tomato purée, butter, cream, cashews, basmati rice, spice pouch",
     "Cook the rice. Simmer purée, cashews and spices, blend or mash, then add butter, cream and paneer.",
     "A weekend favourite you can make on a weekday."),
    ("b-khichdi", "Vegetable khichdi kit", "Indian", "vegan", 400, "📦", ["mustard"], 30,
     "Rice, moong dal, carrot, peas, onion, ginger, spice pouch, oil",
     "Fry the spice pouch and onion, add everything else with water, cover and simmer until soft.",
     "One pot, very little washing up."),
    ("b-pasta", "Tomato basil pasta kit", "Italian", "vegan", 420, "📦", ["gluten"], 20,
     "Penne, chopped tomatoes, garlic, basil, olive oil, chilli flakes",
     "Boil the pasta. Soften garlic in oil, add tomatoes and chilli, simmer, toss with pasta and basil.",
     "Twenty minutes from box to bowl."),
    ("b-tacos", "Bean taco kit", "Mexican", "vegan", 480, "📦", ["gluten"], 20,
     "Wheat tortillas, black beans, sweetcorn, lettuce, salsa, lime, taco spice",
     "Warm the beans and corn with the spice. Heat the tortillas, fill, top with salsa and lime.",
     "Build-your-own tacos, good for sharing."),
    ("b-stirfry", "Tofu stir-fry noodle kit", "Chinese", "vegan", 500, "📦", ["soya", "gluten", "sesame"], 20,
     "Noodles, tofu, mixed vegetables, soy sauce, sesame oil, ginger, garlic",
     "Cook the noodles. Fry tofu until golden, add vegetables and sauce, toss with noodles.",
     "Quicker than waiting for a takeaway."),
]

# Four weeks that repeat, Monday to Friday.
ROTATION = {
    "vegetarian": [
        ["m-dal", "m-paneer", "m-arrabbiata", "m-kadhi", "m-burrito"],
        ["m-rajma", "m-curdrice", "m-noodles", "m-paneer", "m-halloumi"],
        ["m-chole", "m-khichdi", "m-green", "m-aloo", "m-pesto"],
        ["m-sambar", "m-kadhi", "m-falafel", "m-paneer", "m-quesadilla"],
    ],
    "vegan": [
        ["m-dal", "m-chole", "m-arrabbiata", "m-sambar", "m-burrito"],
        ["m-rajma", "m-aloo", "m-noodles", "m-dal", "m-falafel"],
        ["m-chole", "m-sambar", "m-green", "m-aloo", "m-tofu"],
        ["m-rajma", "m-dal", "m-falafel", "m-chole", "m-arrabbiata"],
    ],
}

POINTS = [
    ("p-library", "Library entrance", "Look for the green LunchMate bags"),
    ("p-union", "Students' Union foyer", "By the main doors"),
    ("p-halls", "City centre halls reception", "Ask at the front desk"),
]


def products():
    rows = []
    for pid, name, cuisine, diet, price, icon, allergens, description in MEALS:
        rows.append(dict(id=pid, kind="meal", name=name, cuisine=cuisine, diet=diet, price_pence=price,
                         icon=icon, allergens=allergens, description=description,
                         ingredients="", steps="", cook_minutes=None, active=True))
    for pid, name, cuisine, diet, price, icon, allergens, minutes, ingredients, steps, description in BOXES:
        rows.append(dict(id=pid, kind="box", name=name, cuisine=cuisine, diet=diet, price_pence=price,
                         icon=icon, allergens=allergens, description=description,
                         ingredients=ingredients, steps=steps, cook_minutes=minutes, active=True))
    return rows


def check():
    meals = {m[0]: m for m in MEALS}
    for diet, weeks in ROTATION.items():
        for week in weeks:
            assert len(week) == 5, "each week needs five days"
            for pid in week:
                assert pid in meals, f"unknown meal {pid}"
                assert diet == "vegetarian" or meals[pid][3] == "vegan", f"{pid} is not vegan"
    for p in products():
        if p["diet"] == "vegan":
            assert "milk" not in p["allergens"], f"{p['id']} is marked vegan but contains milk"


def text(value):
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, list):
        return "array[" + ", ".join(text(v) for v in value) + "]::text[]"
    return "'" + value.replace("'", "''") + "'"


def write_js():
    data = dict(
        products=products(),
        points=[dict(id=i, name=n, details=d) for i, n, d in POINTS],
        rotation=ROTATION,
    )
    (ROOT / "docs/js/seed-data.js").write_text(
        "// Made-up starting menu for demo mode. Written by scripts/generate_data.py.\n"
        "window.LUNCHMATE_SEED = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n",
        encoding="utf-8")


def write_sql():
    columns = ["id", "kind", "name", "cuisine", "diet", "price_pence", "icon", "allergens",
               "description", "ingredients", "steps", "cook_minutes", "active"]
    lines = ["-- Starting menu. Run once, after schema.sql. Written by scripts/generate_data.py.",
             "-- All dishes, prices and allergens are made up.", ""]
    lines.append(f"insert into public.products ({', '.join(columns)}) values")
    lines.append(",\n".join("  (" + ", ".join(text(p[c]) for c in columns) + ")" for p in products()) + ";")
    lines.append("")
    lines.append("insert into public.pickup_points (id, name, details) values")
    lines.append(",\n".join(f"  ({text(i)}, {text(n)}, {text(d)})" for i, n, d in POINTS) + ";")
    lines.append("")
    lines.append("-- A year of weekly set menus from the four-week rotation. The kitchen can change any future week.")
    values = []
    for diet, weeks in ROTATION.items():
        for number, week in enumerate(weeks):
            for day, pid in enumerate(week, start=1):
                values.append(f"    ({text(diet)}, {number}, {day}, {text(pid)})")
    lines.append("insert into public.weekly_menus (week_start, diet, day, product_id)\n"
                 "select w.week_start, r.diet, r.day, r.product_id\n"
                 "from (\n"
                 "  select (date_trunc('week', public.uk_today())::date + 7 * n) as week_start\n"
                 "  from generate_series(-8, 52) as n\n"
                 ") w\n"
                 "join (values\n" + ",\n".join(values) + "\n"
                 ") as r (diet, rotation_week, day, product_id)\n"
                 "  -- the same counting as docs/js/rules.js: weeks since Monday 5 January 2026\n"
                 "  on r.rotation_week = mod((w.week_start - date '2026-01-05') / 7, 4);")
    (ROOT / "supabase/menu.sql").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    check()
    (ROOT / "docs/js").mkdir(parents=True, exist_ok=True)
    (ROOT / "supabase").mkdir(parents=True, exist_ok=True)
    write_js()
    write_sql()
    print(f"{len(MEALS)} meals, {len(BOXES)} boxes, {len(POINTS)} pickup points written")
