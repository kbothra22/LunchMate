// Prices, cut-off days and discounts. The database enforces these in supabase/schema.sql;
// this copy is for showing them on screen and for demo mode. Change both together.
window.LM = window.LM || {};
(function () {
  const LM = window.LM;

  LM.SIZES = [
    { id: "s1", label: "Serves 1", multiplier: 1 },
    { id: "s12", label: "Serves 1-2", multiplier: 1.5 },
    { id: "s23", label: "Serves 2-3", multiplier: 2.2 },
  ];
  LM.SLOTS = ["12:00", "12:30", "13:00", "13:30", "14:00"];
  LM.WEEK_PRICE = 2250;      // five set-menu lunches, serves 1
  LM.DELIVERY = 150;         // per one-off order; free in groups of 3 or more
  LM.WEEK_DELIVERY = 500;    // per week

  LM.sizeLabel = (id) => (LM.SIZES.find((s) => s.id === id) || { label: id }).label;
  LM.sizePrice = (base, id) => Math.round(base * LM.SIZES.find((s) => s.id === id).multiplier);
  LM.groupPercent = (people) => (people >= 5 ? 10 : people >= 3 ? 5 : 0);

  // All dates are plain "YYYY-MM-DD" strings in UK time.
  const ukDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
  });
  LM.today = () => ukDate.format(new Date());
  const at = (iso) => new Date(iso + "T12:00:00Z");
  LM.addDays = (iso, n) => { const d = at(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  LM.isoDay = (iso) => ((at(iso).getUTCDay() + 6) % 7) + 1;   // 1 = Monday
  LM.mondayOf = (iso) => LM.addDays(iso, 1 - LM.isoDay(iso));

  // Last day to order or cancel: the day before a lunch, three days before a week.
  LM.cutoff = (type, date) => LM.addDays(date, type === "week" ? -3 : -1);
  LM.isOpen = (type, date) => LM.today() <= LM.cutoff(type, date);

  LM.lunchDays = () => Array.from({ length: 14 }, (_, i) => LM.addDays(LM.today(), i + 1))
    .filter((d) => LM.isoDay(d) <= 5);
  LM.openWeeks = () => Array.from({ length: 5 }, (_, i) => LM.addDays(LM.mondayOf(LM.today()), 7 * (i + 1)))
    .filter((w) => LM.isOpen("week", w) && w <= LM.addDays(LM.today(), 28));

  LM.ALLERGENS = ["celery", "eggs", "gluten", "lupin", "milk", "mustard", "peanuts", "sesame", "soya",
    "sulphites", "tree nuts"];

  // A week with closed days costs less: one fifth off for each.
  LM.openDays = (week, closed) => [0, 1, 2, 3, 4].filter((i) => !closed.has(LM.addDays(week, i))).length;
  LM.weekPrice = (size, open = 5) => Math.round((LM.sizePrice(LM.WEEK_PRICE, size) * open) / 5);
  LM.weekFee = (open = 5) => Math.round((LM.WEEK_DELIVERY * open) / 5);

  // Lunches in the week starting on "monday", for the budget bar.
  LM.weekSpend = (orders, monday) => orders
    .filter((o) => o.status === "confirmed" && LM.mondayOf(o.for_date) === monday)
    .reduce((t, o) => t + o.total_pence, 0);

  // Why a dish does not fit someone's preferences. An empty list means it fits.
  LM.clashes = (p, prefs) => {
    if (!prefs) return [];
    const found = (p.allergens || []).filter((a) => (prefs.avoid || []).includes(a));
    const why = found.length ? [`contains ${found.join(", ")}`] : [];
    if (prefs.diet === "vegan" && p.diet !== "vegan") why.push("not vegan");
    return why;
  };

  LM.stageLabel = (stage, handover) => ({
    preparing: "Preparing", ready: "Ready", collected: handover === "delivery" ? "Delivered" : "Collected",
  })[stage] || "Received";

  LM.KITCHENS = { vegetarian: "Fully vegetarian kitchen", separate: "Separate veg prep area", shared: "Shared kitchen" };
  LM.COMMISSION = 0.15;   // LunchMate's share of a vendor's sales

  // The size to suggest after someone says how a portion went.
  LM.suggestSize = (rating) => {
    if (!rating) return null;
    const at = LM.SIZES.findIndex((s) => s.id === rating.size_id);
    const next = at + (rating.verdict === "too_much" ? -1 : rating.verdict === "not_enough" ? 1 : 0);
    return LM.SIZES[Math.max(0, Math.min(LM.SIZES.length - 1, next))].id;
  };

  // Which of the four rotating menus a week uses when the kitchen has not changed it.
  LM.rotationWeek = (monday) => {
    const weeks = Math.round((at(monday) - at("2026-01-05")) / (7 * 864e5));
    return ((weeks % 4) + 4) % 4;
  };
})();
