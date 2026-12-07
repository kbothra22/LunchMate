#!/usr/bin/env python3
"""Made-up customers, orders and kitchen records, all linked to each other.

Writes data/customers.csv, data/orders.csv, data/kitchen.csv and supabase/demo-data.sql.
Run from the project folder:  python3 scripts/generate_demo_data.py

The CSV dates are counted from TODAY below. The SQL file counts from the week it is run in,
so the dashboard has current orders whenever you load it.
"""
import csv
import random
import sys
import uuid
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

sys.dont_write_bytecode = True
from generate_data import BOXES, MEALS, POINTS, ROTATION  # noqa: E402  (same menu as the app)

ROOT = Path(__file__).resolve().parent.parent
TODAY = date(2026, 12, 7)
MONDAY = TODAY - timedelta(days=TODAY.weekday())
rng = random.Random(2026)

# The same numbers as supabase/schema.sql.
SIZES = {"s1": ("Serves 1", 100), "s12": ("Serves 1-2", 150), "s23": ("Serves 2-3", 220)}
WEEK_PRICE, DELIVERY, WEEK_DELIVERY = 2250, 150, 500
SLOTS = ["12:00", "12:30", "13:00", "13:30", "14:00"]


def money_round(numerator, denominator=100):
    return (numerator + denominator // 2) // denominator


def size_price(base, size):
    return money_round(base * SIZES[size][1])


PRODUCTS = {}
for m in MEALS:
    PRODUCTS[m[0]] = dict(id=m[0], kind="meal", name=m[1], cuisine=m[2], diet=m[3], price=m[4])
for b in BOXES:
    PRODUCTS[b[0]] = dict(id=b[0], kind="box", name=b[1], cuisine=b[2], diet=b[3], price=b[4])
POINT_NAMES = {p[0]: p[1] for p in POINTS}

FIRST = ("Aarav Aditi Aisha Alex Amara Ananya Arjun Ben Chen Chloe Daniel Deepa Dev Diya Elena Emma Esha Farah "
         "Gabriel Grace Hana Harsh Ibrahim Isha Jacob Jasmine Kabir Kavya Kiran Lara Leo Lina Maya Meera Mei Mohammed "
         "Neha Nikhil Noah Nora Oliver Omar Pooja Priya Rahul Riya Rohan Ruby Sam Sana Sara Shreya Sofia Tara Tom "
         "Varun Vikram Yara Yusuf Zoya").split()
LAST = ("Ahmed Bhat Brown Carter Chopra Clark Das Evans Fernandes Garcia Gupta Haddad Hall Hussain Iyer Jain Joshi "
        "Kapoor Khan Kim Kumar Lewis Li Martin Mehta Menon Mishra Nair Novak Okafor Patel Pillai Rao Reddy Roberts "
        "Rossi Sen Shah Sharma Singh Smith Taylor Thomas Verma Walker Wang Wilson Wright").split()
STREETS = ["Example Court", "Sample Street", "Placeholder Road", "Demo Mews", "Specimen Lane"]


def customers():
    names = rng.sample([f"{f} {l}" for f in FIRST for l in LAST], 100)
    kinds = ["subscriber"] * 30 + ["regular"] * 45 + ["occasional"] * 25
    rng.shuffle(kinds)
    rows = []
    for n, (name, kind) in enumerate(zip(names, kinds), start=1):
        email = f"customer{n:03d}@example.com"
        delivery = rng.random() < 0.3
        rows.append(dict(
            number=n, id=str(uuid.uuid5(uuid.NAMESPACE_URL, "lunchmate/" + email)), name=name, email=email, kind=kind,
            diet="vegan" if rng.random() < 0.3 else "vegetarian",
            size=rng.choices(list(SIZES), weights=[60, 28, 12])[0],
            slot=rng.choices(SLOTS, weights=[18, 32, 28, 15, 7])[0],
            handover="delivery" if delivery else "pickup",
            point=None if delivery else rng.choice([p[0] for p in POINTS]),
            address=f"Flat {rng.randint(1, 40)}, {rng.randint(1, 90)} {rng.choice(STREETS)}, Coventry" if delivery else None,
            joined=-rng.randint(58, 110), favourite=rng.choices(
                ["Indian", "Italian", "Mexican", "Chinese", "Mediterranean", "Thai"], weights=[45, 12, 12, 11, 11, 9])[0],
        ))
    return rows


def basket(person):
    """One or two lines, leaning to the person's favourite cuisine."""
    kind = "box" if rng.random() < 0.15 else "meal"
    choices = [p for p in PRODUCTS.values() if p["kind"] == kind
               and (person["diet"] == "vegetarian" or p["diet"] == "vegan")]
    weights = [4 if p["cuisine"] == person["favourite"] else 1 for p in choices]
    lines = {}
    for _ in range(2 if rng.random() < 0.12 else 1):
        product = rng.choices(choices, weights=weights)[0]
        lines[product["id"]] = dict(product=product["id"], size=person["size"], quantity=1,
                                    unit=size_price(product["price"], person["size"]))
    return list(lines.values())


orders, subscriptions, groups = [], [], []


def add_order(person, kind, day, created, **extra):
    order = dict(
        id=f"demo-o-{len(orders) + 1:04d}", reference=f"LM-D{len(orders) + 1:05d}", person=person, type=kind, day=day,
        created=created, slot=person["slot"], handover=person["handover"], point=person["point"],
        address=person["address"], group=None, subscription=None, diet=None, size=None, lines=[], subtotal=0,
        discount=0, delivery=0, status="confirmed")
    order.update(extra)
    orders.append(order)
    return order


def single(person, day, **extra):
    lines = basket(person)
    order = add_order(person, "single", day, day - rng.randint(1, 4), lines=lines,
                      subtotal=sum(l["unit"] * l["quantity"] for l in lines), **extra)
    order["delivery"] = DELIVERY if order["handover"] == "delivery" else 0
    return order


def weekday_offsets(first, last):
    """Days counted from this week's Monday, weekdays only."""
    return [d for d in range(first, last + 1) if d % 7 < 5]


def build_orders(people):
    past, coming = weekday_offsets(-56, -1), weekday_offsets(0, 11)
    subscribers = [p for p in people if p["kind"] == "subscriber"]
    for n, person in enumerate(subscribers):
        # 20 carry on, 6 stopped, 4 start next week
        if n < 20:
            weeks, status = range(-rng.randint(2, 8), 1), "active"
        elif n < 26:
            end = -rng.randint(2, 4)
            weeks, status = range(end - rng.randint(1, 3), end + 1), "stopped"
        else:
            weeks, status = [1], "active"
        sub = dict(id=f"demo-s-{n + 1:02d}", person=person, status=status)
        subscriptions.append(sub)
        for week in weeks:
            order = add_order(person, "week", week * 7, week * 7 - rng.randint(3, 8), subscription=sub["id"],
                              diet=person["diet"], size=person["size"], subtotal=size_price(WEEK_PRICE, person["size"]))
            order["delivery"] = WEEK_DELIVERY if person["handover"] == "delivery" else 0

    for person in people:
        if person["kind"] == "regular":
            for day in rng.sample(past, rng.randint(6, 16)):
                single(person, day)
            for day in rng.sample(coming, rng.randint(1, 3)):
                single(person, day)
        elif person["kind"] == "occasional":
            for day in rng.sample(past, rng.randint(1, 4)):
                single(person, day)
            if rng.random() < 0.4:
                single(person, rng.choice(coming))

    for order in orders:
        if order["type"] == "single" and rng.random() < 0.06:
            order["status"] = "cancelled"

    one_off_people = [p for p in people if p["kind"] != "subscriber"]
    for n in range(1, 17):
        day = rng.choice(past if n <= 12 else coming[1:])
        members = rng.sample(one_off_people, rng.choice([2, 3, 3, 4, 4, 5, 6]))
        host = members[0]
        group = dict(id=f"demo-g-{n:02d}", code=f"DEMO{n:04d}", host=host, day=day)
        groups.append(group)
        percent = 10 if len(members) >= 5 else 5 if len(members) >= 3 else 0
        for person in members:
            order = single(person, day, group=group["id"], slot=host["slot"], handover=host["handover"],
                           point=host["point"], address=host["address"])
            order["discount"] = money_round(order["subtotal"] * percent)
            order["delivery"] = DELIVERY if host["handover"] == "delivery" and len(members) < 3 else 0


def eligible_on(person, day):
    """Feedback rule: 5 one-off orders, or 2 weekly orders in a row, already past their cut-off."""
    mine = [o for o in orders if o["person"] is person and o["status"] == "confirmed"]
    singles = sum(1 for o in mine if o["type"] == "single" and day > o["day"] - 1)
    weeks = {o["day"] for o in mine if o["type"] == "week" and day > o["day"] - 3}
    return singles >= 5 or any(w + 7 in weeks for w in weeks)


COMMENTS = [
    ("cuisine", "Indian", 5, "The home-style dishes are great. Could we have a Gujarati thali sometimes?"),
    ("cuisine", "Thai", 4, "Loved the green curry. A pad thai option would be good."),
    ("cuisine", "A new cuisine", 4, "Any chance of Korean food, like a vegan bibimbap?"),
    ("cuisine", "Mexican", 3, "Burrito bowls are good but there is not much choice beyond them."),
    ("cuisine", "Italian", 4, "Please add a baked pasta for the colder weeks."),
    ("meal", "Rajma chawal", 5, "Tastes like home. Please keep this on the weekly menu."),
    ("meal", "Palak paneer & roti", 4, "Really good, but one more roti would help."),
    ("meal", "Veg hakka noodles", 3, "Noodles were a bit soft by lunchtime."),
    ("meal", "Dal tadka & jeera rice", 5, "My favourite. Could the pickle come as an extra?"),
    ("meal", "Falafel & hummus bowl", 4, "Filling and fresh. More hummus please."),
    ("meal", "A new dish", 4, "Masala dosa on Fridays would be amazing."),
    ("meal", "Curd rice with pickle", 3, "Nice in summer, a bit cold for December."),
    ("timing", "A different time", 3, "A 14:30 slot would help on days with long labs."),
    ("timing", "12:00", 4, "The earliest slot works well, 11:45 would be even better."),
    ("timing", "13:00", 3, "Queues at the library are long around one o'clock."),
    ("timing", "13:30", 4, "Good time for me. Please keep it."),
]
REPLIES = {"planned": "Good idea. We are trying it in the kitchen this month.",
           "done": "Done. You will see this on the menu now.",
           "declined": "We cannot do this safely yet, but we have noted it.", "received": ""}


def build_feedback(people):
    rows = []
    for n in range(32):
        age = -rng.randint(33, 40) if n < 5 else -rng.randint(1, 28)
        able = [p for p in people if eligible_on(p, age)]
        if not able:
            continue
        topic, subject, rating, message = COMMENTS[n % len(COMMENTS)]
        status = rng.choice(["done", "done", "received"]) if n < 5 else rng.choices(
            ["received", "planned", "done", "declined"], weights=[50, 25, 17, 8])[0]
        rows.append(dict(id=f"demo-f-{n + 1:02d}", person=rng.choice(able), topic=topic, subject=subject, rating=rating,
                         message=message, status=status, reply=REPLIES[status], created=age))
    return rows


def when(offset):
    return MONDAY + timedelta(days=offset)


def one_month_after(day):
    year, month = (day.year + 1, 1) if day.month == 12 else (day.year, day.month + 1)
    for d in range(day.day, 27, -1):
        try:
            return date(year, month, d)
        except ValueError:
            pass
    return date(year, month, day.day)


def pounds(pence):
    return f"{pence / 100:.2f}"


def describe(order):
    if order["type"] == "week":
        return f"{order['diet'].title()} weekly set menu ({SIZES[order['size']][0]})"
    return "; ".join(f"{l['quantity']} x {PRODUCTS[l['product']]['name']} ({SIZES[l['size']][0]})" for l in order["lines"])


def write_csv(name, header, rows):
    with open(ROOT / "data" / name, "w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)


def kitchen_rows():
    """What the kitchen made each past day: one row per dish, with made-up cost and waste."""
    made = defaultdict(Counter)
    sales = Counter()
    for order in orders:
        if order["status"] != "confirmed":
            continue
        if order["type"] == "single":
            for line in order["lines"]:
                key = (order["day"], line["product"])
                made[key][line["size"]] += line["quantity"]
                paid = line["unit"] * line["quantity"]
                sales[key] += paid - money_round(order["discount"] * paid, order["subtotal"])
        else:
            week = order["day"]
            rotation = ((when(week) - date(2026, 1, 5)).days // 7) % 4
            for i, product in enumerate(ROTATION[order["diet"]][rotation]):
                made[(week + i, product)][order["size"]] += 1
                sales[(week + i, product)] += money_round(order["subtotal"], 5)
    rows = []
    for (day, product), sizes in sorted(made.items()):
        if when(day) >= TODAY:
            continue
        p = PRODUCTS[product]
        ordered = sum(sizes.values())
        servings = sum(SIZES[s][1] * n for s, n in sizes.items()) / 100
        spare = rng.choices([0, 1, 2], weights=[55, 32, 13])[0] if p["kind"] == "meal" else 0
        cost = round(p["price"] * (servings + spare) * rng.uniform(0.34, 0.42))
        rows.append([when(day), when(day).strftime("%a"), p["name"], p["kind"], p["cuisine"], p["diet"],
                     sizes["s1"], sizes["s12"], sizes["s23"], ordered, ordered + spare, spare,
                     pounds(cost), pounds(sales[(day, product)])])
    return rows


def write_data(people, feedback):
    (ROOT / "data").mkdir(exist_ok=True)
    stats = defaultdict(lambda: [0, 0])
    for o in orders:
        if o["status"] == "confirmed":
            stats[o["person"]["id"]][0] += 1
            stats[o["person"]["id"]][1] += o["subtotal"] - o["discount"] + o["delivery"]
    subscribed = {s["person"]["id"]: s["status"] for s in subscriptions}
    write_csv("customers.csv",
              ["customer_id", "name", "email", "joined", "customer_type", "diet", "usual_size", "favourite_cuisine",
               "usual_time", "handover", "pickup_point", "delivery_address", "subscription", "confirmed_orders", "total_spend_gbp"],
              [[f"C{p['number']:03d}", p["name"], p["email"], when(p["joined"]), p["kind"], p["diet"], SIZES[p["size"]][0],
                p["favourite"], p["slot"], p["handover"], POINT_NAMES.get(p["point"], ""), p["address"] or "",
                subscribed.get(p["id"], "none"), stats[p["id"]][0], pounds(stats[p["id"]][1])] for p in people])
    codes = {g["id"]: g["code"] for g in groups}
    write_csv("orders.csv",
              ["reference", "customer_id", "order_type", "ordered_on", "lunch_date_or_week_start", "time", "handover",
               "items", "group_code", "subtotal_gbp", "discount_gbp", "delivery_gbp", "total_gbp", "status"],
              [[o["reference"], f"C{o['person']['number']:03d}", "weekly" if o["type"] == "week" else "one-off",
                when(min(o["created"], 0)), when(o["day"]), o["slot"], o["handover"], describe(o),
                codes.get(o["group"], ""), pounds(o["subtotal"]), pounds(o["discount"]), pounds(o["delivery"]),
                pounds(o["subtotal"] - o["discount"] + o["delivery"]), o["status"]]
               for o in sorted(orders, key=lambda o: (o["day"], o["reference"]))])
    kitchen = kitchen_rows()
    write_csv("kitchen.csv",
              ["date", "day", "dish", "type", "cuisine", "diet", "serves_1", "serves_1_2", "serves_2_3",
               "ordered", "made", "wasted", "ingredient_cost_gbp", "sales_gbp"], kitchen)
    return len(kitchen)


def q(value):
    if value is None:
        return "null"
    if isinstance(value, int):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def values(rows):
    return ",\n".join("  (" + ", ".join(q(v) for v in row) + ")" for row in rows)


THIS_MONDAY = "(select date_trunc('week', public.uk_today())::date as monday) b"


def write_sql(people, feedback):
    out = ["-- Made-up customers, orders and feedback for demonstrations. Run once, after schema.sql and menu.sql.",
           "-- Written by scripts/generate_demo_data.py. Dates are placed around the week you run it in.",
           "-- These customers have no password, so nobody can sign in as them.",
           "--",
           "-- To remove all of it again:",
           "--   delete from auth.users where email ~ '^customer[0-9]{3}@example\\.com$';",
           "", "begin;", ""]
    out.append(
        "insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,\n"
        "  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,\n"
        "  confirmation_token, email_change, email_change_token_new, recovery_token)\n"
        "select '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated', 'authenticated', v.email, '', now(),\n"
        "  '{\"provider\":\"email\",\"providers\":[\"email\"]}'::jsonb, jsonb_build_object('full_name', v.name),\n"
        "  now() + v.joined * interval '1 day', now(), '', '', '', ''\n"
        "from (values\n" + values([[p["id"], p["email"], p["name"], p["joined"]] for p in people]) +
        "\n) as v (id, email, name, joined);\n")
    out.append(
        "insert into public.subscriptions (id, student_id, diet, size_id, slot, handover, pickup_point_id, address, status)\n"
        "select v.id, v.student::uuid, v.diet, v.size, v.slot, v.handover, v.point, v.address, v.status\n"
        "from (values\n" + values([[s["id"], s["person"]["id"], s["person"]["diet"], s["person"]["size"], s["person"]["slot"],
                                    s["person"]["handover"], s["person"]["point"], s["person"]["address"], s["status"]]
                                   for s in subscriptions]) +
        "\n) as v (id, student, diet, size, slot, handover, point, address, status);\n")
    out.append(
        "insert into public.friend_groups (id, code, host_id, for_date, slot, handover, pickup_point_id, address)\n"
        "select v.id, v.code, v.host::uuid, b.monday + v.day, v.slot, v.handover, v.point, v.address\n"
        "from (values\n" + values([[g["id"], g["code"], g["host"]["id"], g["day"], g["host"]["slot"], g["host"]["handover"],
                                    g["host"]["point"], g["host"]["address"]] for g in groups]) +
        "\n) as v (id, code, host, day, slot, handover, point, address)\ncross join " + THIS_MONDAY + ";\n")
    out.append(
        "insert into public.orders (id, student_id, type, for_date, slot, handover, pickup_point_id, address, group_id,\n"
        "  subscription_id, diet, size_id, subtotal_pence, discount_pence, delivery_pence, status, reference, created_at)\n"
        "select v.id, v.student::uuid, v.type, b.monday + v.day, v.slot, v.handover, v.point, v.address, v.group_id,\n"
        "  v.subscription, v.diet, v.size, v.subtotal, v.discount, v.delivery, v.status, v.reference,\n"
        "  least(now(), (b.monday + v.created) + time '18:00')\n"
        "from (values\n" + values([[o["id"], o["person"]["id"], o["type"], o["day"], o["slot"], o["handover"], o["point"],
                                    o["address"], o["group"], o["subscription"], o["diet"], o["size"], o["subtotal"],
                                    o["discount"], o["delivery"], o["status"], o["reference"], o["created"]] for o in orders]) +
        "\n) as v (id, student, type, day, slot, handover, point, address, group_id, subscription, diet, size,\n"
        "  subtotal, discount, delivery, status, reference, created)\ncross join " + THIS_MONDAY + ";\n")
    out.append(
        "insert into public.order_items (order_id, product_id, size_id, name, quantity, unit_pence)\nvalues\n" +
        values([[o["id"], l["product"], l["size"], PRODUCTS[l["product"]]["name"], l["quantity"], l["unit"]]
                for o in orders for l in o["lines"]]) + ";\n")
    out.append(
        "insert into public.feedback (id, student_id, topic, subject, rating, message, status, reply, created_at, due_on)\n"
        "select v.id, v.student::uuid, v.topic, v.subject, v.rating, v.message, v.status, v.reply,\n"
        "  least(now(), (b.monday + v.created) + time '15:00'),\n"
        "  ((b.monday + v.created) + interval '1 month')::date\n"
        "from (values\n" + values([[f["id"], f["person"]["id"], f["topic"], f["subject"], f["rating"], f["message"],
                                    f["status"], f["reply"], f["created"]] for f in feedback]) +
        "\n) as v (id, student, topic, subject, rating, message, status, reply, created)\ncross join " + THIS_MONDAY + ";\n")
    out.append("commit;")
    (ROOT / "supabase/demo-data.sql").write_text("\n".join(out) + "\n", encoding="utf-8")


if __name__ == "__main__":
    people = customers()
    build_orders(people)
    feedback = build_feedback(people)
    kitchen_count = write_data(people, feedback)
    write_sql(people, feedback)
    print(f"{len(people)} customers, {len(orders)} orders, {len(groups)} groups, {len(subscriptions)} subscriptions, "
          f"{len(feedback)} feedback, {kitchen_count} kitchen rows")
