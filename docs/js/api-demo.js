// Demo backend: the same methods as api-supabase.js, with data kept in this browser.
(function () {
  const LM = window.LM;
  const STORE = "lunchmate-demo-v3";
  const SESSION = "lunchmate-demo-session";

  const copy = (x) => JSON.parse(JSON.stringify(x));
  const newId = () => Math.random().toString(36).slice(2, 10);
  const newRef = () => "LM-" + newId().toUpperCase();
  const fail = (message) => { throw new Error(message); };

  function shortName(name) {
    const parts = name.trim().split(/\s+/);
    return parts.length < 2 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0]}.`;
  }

  const total = (o) => o.subtotal_pence - o.discount_pence + o.delivery_pence;

  function newOrder(fields) {
    return {
      id: newId(), type: "single", slot: "12:30", handover: "pickup", pickup_point_id: "p-union",
      address: null, group_id: null, subscription_id: null, diet: null, size_id: null, items: [],
      subtotal_pence: 0, discount_pence: 0, delivery_pence: 0, status: "confirmed",
      reference: newRef(), created_at: new Date().toISOString(), ...fields,
    };
  }

  function line(db, productId, sizeId, quantity) {
    const p = db.products.find((x) => x.id === productId);
    return { product_id: p.id, size_id: sizeId, name: p.name, quantity, unit_pence: LM.sizePrice(p.price_pence, sizeId) };
  }

  const sum = (items) => items.reduce((t, i) => t + i.unit_pence * i.quantity, 0);

  function reprice(db, groupId) {
    const orders = db.orders.filter((o) => o.group_id === groupId && o.status === "confirmed");
    orders.forEach((o) => {
      o.discount_pence = Math.round((o.subtotal_pence * LM.groupPercent(orders.length)) / 100);
    });
  }

  // Made-up people with enough history to show every part of the app.
  function freshDatabase() {
    const seed = copy(window.LUNCHMATE_SEED);
    const db = {
      products: seed.products, points: seed.points, vendors: seed.vendors, rotation: seed.rotation, menus: {},
      vendorDays: {}, ratings: {},
      orders: [], subscriptions: [], groups: [], feedback: [], closed: [], progress: {},
      preferences: { dev: { avoid: ["peanuts"], cuisines: [], allergy_note: "Severe nut allergy", share_allergies: true } },
      accounts: [
        ["asha", "Asha Rao", "student"], ["ben", "Ben Carter", "student"], ["chloe", "Chloe Martin", "student"],
        ["dev", "Dev Shah", "student"], ["esha", "Esha Nair", "student"], ["kitchen", "LunchMate Team", "kitchen"],
        ["vendor", "Amma Iyer", "vendor"],
      ].map(([id, name, role]) => ({ id, name, role, email: `${id}@example.com` })),
    };

    const pastDays = [];
    for (let i = 1; pastDays.length < 6; i += 1) {
      const d = LM.addDays(LM.today(), -i);
      if (LM.isoDay(d) <= 5) pastDays.push(d);
    }
    const single = (student, date, productId, extra) => {
      const items = [line(db, productId, "s1", 1)];
      db.orders.push(newOrder({ student_id: student, for_date: date, items, subtotal_pence: sum(items), ...extra }));
    };
    ["m-dal", "m-rajma", "m-burrito", "m-chole", "m-noodles", "m-paneer"]
      .forEach((p, i) => single("asha", pastDays[i], p));
    ["m-falafel", "m-green", "m-sambar"].forEach((p, i) => single("chloe", pastDays[i], p));

    const thisWeek = LM.mondayOf(LM.today());
    db.subscriptions.push({
      id: "sub-ben", student_id: "ben", diet: "vegan", size_id: "s12", slot: "13:00",
      handover: "pickup", pickup_point_id: "p-union", address: null, status: "active",
    });
    [-7, 0].forEach((offset) => db.orders.push(newOrder({
      student_id: "ben", type: "week", for_date: LM.addDays(thisWeek, offset), slot: "13:00",
      pickup_point_id: "p-union", subscription_id: "sub-ben", diet: "vegan", size_id: "s12",
      subtotal_pence: LM.sizePrice(LM.WEEK_PRICE, "s12"),
    })));

    const next = LM.lunchDays()[0];
    single("asha", next, "m-kadhi");
    const later = LM.lunchDays()[2];
    db.groups.push({
      id: "g-demo", code: "LUNCH123", host_id: "dev", for_date: later, slot: "13:00",
      handover: "pickup", pickup_point_id: "p-union", address: null,
    });
    single("dev", later, "m-chole", { group_id: "g-demo", slot: "13:00" });
    single("esha", later, "m-tofu", { group_id: "g-demo", slot: "13:00" });

    db.vendors.find((v) => v.id === "v-amma").owner_id = "vendor";

    db.feedback.push({
      id: "f-demo", student_id: "ben", topic: "timing", subject: "13:30", rating: 3,
      message: "A later slot would help on days with a long morning lab.", status: "received", reply: "",
      created_at: new Date().toISOString(), due_on: oneMonthAfter(LM.today()),
    });
    return db;
  }

  function oneMonthAfter(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d, lastDay))).toISOString().slice(0, 10);
  }

  LM.createDemoApi = function () {
    let memory = null;
    function save(db) {
      try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) { memory = db; }
    }
    // Re-read on every call so two tabs (student and kitchen) stay in step.
    function read() {
      if (memory) return memory;
      try {
        const saved = JSON.parse(localStorage.getItem(STORE));
        if (saved) return saved;
      } catch (e) { /* unreadable: start again */ }
      const db = freshDatabase();
      save(db);
      return db;
    }

    let sessionId = null;
    try { sessionId = localStorage.getItem(SESSION); } catch (e) { /* private window */ }
    function setSession(id) {
      sessionId = id;
      try { id ? localStorage.setItem(SESSION, id) : localStorage.removeItem(SESSION); } catch (e) { /* ignore */ }
    }

    const account = (db, id) => db.accounts.find((a) => a.id === id);
    const checkStudent = (db) => {
      if ((account(db, sessionId) || {}).role !== "student") fail("Log in with a student account to do this");
    };
    const checkKitchen = (db) => {
      if ((account(db, sessionId) || {}).role !== "kitchen") fail("Only the kitchen can do this");
    };
    const pointName = (db, id) => (db.points.find((p) => p.id === id) || {}).name || null;
    const groupCode = (db, id) => (db.groups.find((g) => g.id === id) || {}).code || null;

    const closedSet = (db) => new Set(db.closed.map((c) => c.day));
    const started = (db, order) => Object.keys(db.progress).some((k) => k.startsWith(order.id + "|"));

    function checkLunchDay(db, date) {
      if (!date) fail("Choose a day");
      if (!LM.isOpen("single", date)) fail("Order at least one day ahead");
      if (date > LM.addDays(LM.today(), 14)) fail("Choose a day in the next two weeks");
      if (LM.isoDay(date) > 5) fail("Lunches run Monday to Friday");
      if (closedSet(db).has(date)) fail("LunchMate is closed that day");
    }
    function checkHandover(db, p) {
      if (!LM.SLOTS.includes(p.slot)) fail("Choose a lunch time");
      if (p.handover !== "pickup") fail("Lunches are collected from the campus pickup point");
      if (!db.points.some((x) => x.id === p.point && x.active)) fail("Choose a pickup point");
    }
    const place = (p) => ({
      slot: p.slot, handover: p.handover,
      pickup_point_id: p.handover === "pickup" ? p.point : null,
      address: p.handover === "delivery" ? p.address.trim() : null,
    });

    function menuFor(db, week, diet) {
      const monday = LM.mondayOf(LM.today());
      const ids = db.menus[`${week}|${diet}`]
        || (week >= LM.addDays(monday, -56) && week <= LM.addDays(monday, 364)
          ? db.rotation[diet][LM.rotationWeek(week)] : []);
      return ids.map((id) => db.products.find((p) => p.id === id));
    }

    const myVendorRow = (db) => db.vendors.find((v) => v.owner_id === sessionId
      && (account(db, sessionId) || {}).role === "vendor") || fail("Only vendors can do this");

    // what a student has chosen to share, only for lunches that have not happened yet
    const shared = (db, studentId, date) => {
      const p = db.preferences[studentId];
      return date >= LM.today() && p && p.share_allergies && ((p.avoid || []).length || p.allergy_note)
        ? { allergens: p.avoid || [], note: p.allergy_note || "" } : null;
    };
    const clashOf = (db, studentId, date, productId) => {
      const told = shared(db, studentId, date);
      const dish = db.products.find((p) => p.id === productId);
      return told && dish ? (dish.allergens || []).filter((a) => told.allergens.includes(a)) : [];
    };

    // Every line a vendor has to cook on one day.
    function vendorLines(db, vendorId, date) {
      const week = LM.mondayOf(date);
      const day = LM.isoDay(date);
      const lines = [];
      db.orders.filter((o) => o.status === "confirmed").forEach((o) => {
        const base = () => ({
          reference: o.reference, student: shortName(account(db, o.student_id).name), slot: o.slot,
          point: pointName(db, o.pickup_point_id), allergies: shared(db, o.student_id, date),
        });
        if (o.type === "single" && o.for_date === date) {
          o.items.filter((i) => db.products.find((p) => p.id === i.product_id).vendor_id === vendorId)
            .forEach((i) => lines.push({ ...base(), name: i.name, size_id: i.size_id, quantity: i.quantity,
              clash: clashOf(db, o.student_id, date, i.product_id) }));
        } else if (o.type === "week" && o.for_date === week && day <= 5 && !closedSet(db).has(date)) {
          const dish = menuFor(db, o.for_date, o.diet)[day - 1];
          if (dish && dish.vendor_id === vendorId) {
            lines.push({ ...base(), name: dish.name, size_id: o.size_id, quantity: 1, clash: clashOf(db, o.student_id, date, dish.id) });
          }
        }
      });
      return lines.sort((a, b) => a.slot.localeCompare(b.slot) || a.student.localeCompare(b.student));
    }
    const portions = (db, vendorId, date) => vendorLines(db, vendorId, date).reduce((t, l) => t + l.quantity, 0);

    function checkVendorItem(db, product, date, quantity) {
      const v = db.vendors.find((x) => x.id === product.vendor_id);
      if (!v) return;
      if (v.status !== "approved") fail(`${v.name} is not taking orders right now`);
      if (!v.days.includes(LM.isoDay(date))) fail(`${v.name} does not cook on that day`);
      if (portions(db, v.id, date) + quantity > v.daily_limit) fail(`${v.name} is sold out for that day`);
    }

    function checkVendorDetails(p) {
      if ((p.name || "").trim().length < 2) fail("Enter your business name");
      if (!p.days || !p.days.length) fail("Choose at least one cooking day");
      if (!(p.daily_limit >= 1 && p.daily_limit <= 500)) fail("Set a daily limit from 1 to 500");
    }

    function weekOrder(db, studentId, week, plan, subscriptionId) {
      if (db.orders.some((o) => o.student_id === studentId && o.type === "week" && o.for_date === week
        && o.status === "confirmed")) fail("You already have a plan for that week");
      const open = LM.openDays(week, closedSet(db));
      if (!open) fail("LunchMate is closed all that week");
      const order = newOrder({
        student_id: studentId, type: "week", for_date: week, slot: plan.slot, handover: plan.handover,
        pickup_point_id: plan.pickup_point_id, address: plan.address, subscription_id: subscriptionId,
        diet: plan.diet, size_id: plan.size_id, subtotal_pence: LM.weekPrice(plan.size_id, open),
        delivery_pence: plan.handover === "delivery" ? LM.weekFee(open) : 0,
      });
      db.orders.push(order);
      return order.reference;
    }

    function renew(db) {
      db.subscriptions.filter((s) => s.status === "active").forEach((s) => {
        const weeks = db.orders.filter((o) => o.subscription_id === s.id).map((o) => o.for_date).sort();
        if (!weeks.length) return;
        for (let week = LM.addDays(weeks[weeks.length - 1], 7); !LM.isOpen("week", week); week = LM.addDays(week, 7)) {
          const taken = db.orders.some((o) => o.student_id === s.student_id && o.type === "week" && o.for_date === week);
          if (!taken && LM.addDays(week, 4) >= LM.today() && LM.openDays(week, closedSet(db))
            && menuFor(db, week, s.diet).length === 5) {
            weekOrder(db, s.student_id, week, s, s.id);
          }
        }
      });
    }

    function summary(db, code) {
      const g = db.groups.find((x) => x.code === String(code).trim().toUpperCase())
        || fail("There is no group with that code");
      const orders = db.orders.filter((o) => o.group_id === g.id && o.status === "confirmed");
      return {
        code: g.code, date: g.for_date, slot: g.slot, handover: g.handover,
        point: pointName(db, g.pickup_point_id), address: g.address,
        host: shortName(account(db, g.host_id).name), people: orders.length,
        percent: LM.groupPercent(orders.length), open: LM.isOpen("single", g.for_date),
        joined: orders.some((o) => o.student_id === sessionId),
        members: orders.map((o) => ({
          name: shortName(account(db, o.student_id).name), me: o.student_id === sessionId,
          items: o.items.map((i) => `${i.quantity} × ${i.name}`).join(", "),
        })),
      };
    }

    const weekItems = (db, o, day) => menuFor(db, o.for_date, o.diet)
      .map((p, i) => ({
        product_id: p.id, name: p.name, size_id: o.size_id, quantity: 1, day: i + 1,
        closed: closedSet(db).has(LM.addDays(o.for_date, i)),
      }))
      .filter((i) => !day || i.day === day);

    function feedbackStatus(db) {
      const done = db.orders.filter((o) => o.student_id === sessionId && o.status === "confirmed"
        && !LM.isOpen(o.type, o.for_date));
      const singles = done.filter((o) => o.type === "single").length;
      const weeks = done.filter((o) => o.type === "week").map((o) => o.for_date);
      const inARow = weeks.some((w) => weeks.includes(LM.addDays(w, 7))) ? 2 : weeks.length ? 1 : 0;
      return { singles, weeks_in_a_row: inARow, eligible: singles >= 5 || inARow >= 2 };
    }

    return {
      mode: "demo",

      demoEmails() { return read().accounts.map((a) => ({ email: a.email, name: a.name })); },

      async me() {
        const a = account(read(), sessionId);
        return a ? { id: a.id, role: a.role, name: a.name, email: a.email, wants_vendor: a.role === "student" && a.wants_vendor } : null;
      },
      async signIn(email) {
        const a = read().accounts.find((x) => x.email === email.trim().toLowerCase());
        if (!a) fail("No demo account with that email. Pick one from the list, or create one.");
        setSession(a.id);
      },
      async signUp(email, password, name, asVendor) {
        const db = read();
        const address = email.trim().toLowerCase();
        if (db.accounts.some((a) => a.email === address)) fail("That email already has an account");
        const a = { id: newId(), name: name.trim(), role: "student", email: address, wants_vendor: Boolean(asVendor) };
        db.accounts.push(a);
        save(db);
        setSession(a.id);
        return { needsConfirmation: false };
      },
      async signOut() { setSession(null); },

      async catalogue() {
        const db = read();
        return {
          products: copy(db.products), points: copy(db.points),
          vendors: copy(db.vendors.filter((v) => v.status === "approved" || v.owner_id === sessionId)),
        };
      },
      async weekMenu(week, diet) { return copy(menuFor(read(), week, diet)); },

      async myOrders() {
        const db = read();
        return db.orders.filter((o) => o.student_id === sessionId)
          .sort((a, b) => a.for_date.localeCompare(b.for_date) || a.created_at.localeCompare(b.created_at))
          .map((o) => ({
            ...copy(o), total_pence: total(o), point: pointName(db, o.pickup_point_id),
            group_code: groupCode(db, o.group_id), cutoff: LM.cutoff(o.type, o.for_date),
            can_cancel: o.status === "confirmed" && LM.isOpen(o.type, o.for_date) && !started(db, o),
            progress: Object.fromEntries(Object.entries(db.progress)
              .filter(([k]) => k.startsWith(o.id + "|")).map(([k, stage]) => [k.split("|")[1], stage])),
            items: o.type === "single" ? copy(o.items) : weekItems(db, o),
          }));
      },

      async placeOrder(p) {
        const db = read();
        checkStudent(db);
        if (!p.items.length || p.items.length > 10) fail("Your basket needs between 1 and 10 lines");
        let group = null;
        let where;
        let date = p.date;
        if (p.group_code) {
          group = db.groups.find((g) => g.code === p.group_code.trim().toUpperCase())
            || fail("There is no group with that code");
          if (!LM.isOpen("single", group.for_date)) fail("That group order has closed");
          const members = db.orders.filter((o) => o.group_id === group.id && o.status === "confirmed");
          if (members.some((o) => o.student_id === sessionId)) {
            fail("You already have an order in this group. Cancel it first to change it.");
          }
          if (members.length >= 20) fail("That group is full");
          date = group.for_date;
          if (closedSet(db).has(date)) fail("LunchMate is closed that day");
          where = { slot: group.slot, handover: group.handover, pickup_point_id: group.pickup_point_id, address: group.address };
        } else {
          checkLunchDay(db, date);
          checkHandover(db, p);
          where = place(p);
        }
        const items = p.items.map((i) => {
          const product = db.products.find((x) => x.id === i.product_id && x.active);
          if (!product) fail("Something in your basket is no longer available");
          if (!(i.quantity >= 1 && i.quantity <= 10)) fail("Choose between 1 and 10 of each item");
          checkVendorItem(db, product, date, i.quantity);
          return line(db, i.product_id, i.size_id, i.quantity);
        });
        const order = newOrder({
          student_id: sessionId, for_date: date, ...where, group_id: group ? group.id : null,
          items, subtotal_pence: sum(items),
        });
        db.orders.push(order);
        if (group) reprice(db, group.id);
        save(db);
        return { reference: order.reference, total_pence: total(order) };
      },

      async cancelOrder(id) {
        const db = read();
        const o = db.orders.find((x) => x.id === id && x.student_id === sessionId && x.status === "confirmed")
          || fail("That order cannot be cancelled");
        if (!LM.isOpen(o.type, o.for_date)) fail("It is too late to cancel this order");
        if (started(db, o)) fail("The kitchen has already started on this order");
        o.status = "cancelled";
        if (o.group_id) reprice(db, o.group_id);
        save(db);
      },

      async createGroup(p) {
        const db = read();
        checkStudent(db);
        checkLunchDay(db, p.date);
        checkHandover(db, p);
        if (db.groups.filter((g) => g.host_id === sessionId && g.for_date >= LM.today()).length >= 10) {
          fail("You already have 10 upcoming groups");
        }
        const group = { id: newId(), code: newId().toUpperCase(), host_id: sessionId, for_date: p.date, ...place(p) };
        db.groups.push(group);
        save(db);
        return group.code;
      },
      async groupSummary(code) { return summary(read(), code); },
      async myGroups() {
        const db = read();
        return db.groups
          .filter((g) => g.for_date >= LM.today() && (g.host_id === sessionId || db.orders.some(
            (o) => o.group_id === g.id && o.student_id === sessionId && o.status === "confirmed")))
          .sort((a, b) => a.for_date.localeCompare(b.for_date))
          .map((g) => summary(db, g.code));
      },

      async renew() { const db = read(); renew(db); save(db); },
      async mySubscription() {
        return copy(read().subscriptions.find((s) => s.student_id === sessionId && s.status === "active") || null);
      },
      async subscribe(p) {
        const db = read();
        checkStudent(db);
        if (!p.week || LM.isoDay(p.week) !== 1) fail("Choose a week");
        if (!LM.isOpen("week", p.week)) fail("Choose your week at least 3 days before it starts");
        if (p.week > LM.addDays(LM.today(), 28)) fail("Choose a week in the next four weeks");
        checkHandover(db, p);
        if (menuFor(db, p.week, p.diet).length !== 5) fail("The menu for that week is not published yet");
        const plan = { diet: p.diet, size_id: p.size_id, ...place(p) };
        let subscriptionId = null;
        if (p.repeat) {
          if (db.subscriptions.some((s) => s.student_id === sessionId && s.status === "active")) {
            fail("You already have a subscription. Stop it before starting another.");
          }
          subscriptionId = newId();
          db.subscriptions.push({ id: subscriptionId, student_id: sessionId, status: "active", ...plan });
        }
        const reference = weekOrder(db, sessionId, p.week, plan, subscriptionId);
        save(db);
        return reference;
      },
      async stopSubscription() {
        const db = read();
        renew(db);
        const s = db.subscriptions.find((x) => x.student_id === sessionId && x.status === "active")
          || fail("You have no active subscription");
        s.status = "stopped";
        save(db);
      },

      async feedbackStatus() { return feedbackStatus(read()); },
      async myFeedback() {
        return copy(read().feedback.filter((f) => f.student_id === sessionId)
          .sort((a, b) => b.created_at.localeCompare(a.created_at)));
      },
      async sendFeedback(p) {
        const db = read();
        checkStudent(db);
        if (!feedbackStatus(db).eligible) fail("Feedback opens after 5 orders, or 2 weekly orders in a row");
        const message = (p.message || "").trim();
        if ((p.subject || "").trim().length < 2) fail("Choose a subject");
        if (!(p.rating >= 1 && p.rating <= 5)) fail("Choose a rating from 1 to 5");
        if (message.length < 10 || message.length > 500) fail("Write between 10 and 500 characters");
        const dayAgo = new Date(Date.now() - 864e5).toISOString();
        if (db.feedback.filter((f) => f.student_id === sessionId && f.created_at > dayAgo).length >= 5) {
          fail("You can send up to 5 pieces of feedback a day");
        }
        db.feedback.push({
          id: newId(), student_id: sessionId, topic: p.topic, subject: p.subject.trim(), rating: p.rating,
          message, status: "received", reply: "", created_at: new Date().toISOString(),
          due_on: oneMonthAfter(LM.today()),
        });
        save(db);
      },

      async preferences() { return copy(read().preferences[sessionId] || null); },
      async savePreferences(p) {
        const db = read();
        checkStudent(db);
        const budget = p.weekly_budget_pence;
        if (budget != null && !(budget >= 100 && budget <= 100000)) fail("Enter a weekly budget from £1 to £1000");
        const old = db.preferences[sessionId] || {};
        db.preferences[sessionId] = { allergy_note: old.allergy_note || "", share_allergies: Boolean(old.share_allergies), ...copy(p) };
        save(db);
      },
      async saveAllergies(a) {
        const db = read();
        checkStudent(db);
        if ((a.note || "").length > 200) fail("Keep the note to 200 characters");
        db.preferences[sessionId] = { cuisines: [], ...(db.preferences[sessionId] || {}), avoid: copy(a.avoid),
          allergy_note: (a.note || "").trim(), share_allergies: Boolean(a.share) };
        save(db);
      },
      async closedDays() { return copy(read().closed).sort((a, b) => a.day.localeCompare(b.day)); },

      async ratePortion(orderId, verdict) {
        const db = read();
        const o = db.orders.find((x) => x.id === orderId && x.student_id === sessionId && x.status === "confirmed"
          && x.type === "single" && x.for_date <= LM.today()) || fail("You can rate a portion once you have had the lunch");
        db.ratings[orderId] = { order_id: orderId, student_id: sessionId, verdict, size_id: o.items[0].size_id };
        save(db);
      },
      async myRatings() { return copy(Object.values(read().ratings).filter((r) => r.student_id === sessionId)); },

      // ------------------------------------------------------------ vendor

      async applyVendor(p) {
        const db = read();
        const a = account(db, sessionId);
        if (!a || a.role !== "student") fail("This account cannot apply");
        if (db.orders.some((o) => o.student_id === sessionId)) {
          fail("This account has student orders. Use a different email for your business.");
        }
        checkVendorDetails(p);
        if ((p.registration || "").trim().length < 3) fail("Enter your council food business registration");
        db.vendors.push({ ...copy(p), id: "v-" + newId(), owner_id: sessionId, status: "pending" });
        a.role = "vendor";
        save(db);
      },
      async myVendor() { return copy(myVendorRow(read())); },
      async saveVendor(p) {
        const db = read();
        checkVendorDetails(p);
        Object.assign(myVendorRow(db), {
          name: p.name.trim(), about: p.about, area: p.area, days: p.days, daily_limit: p.daily_limit,
        });
        save(db);
      },
      async saveMeal(p) {
        const db = read();
        const v = myVendorRow(db);
        if ((p.name || "").trim().length < 2 || (p.cuisine || "").trim().length < 2) fail("Enter the dish name and cuisine");
        if ((p.ingredients || "").trim().length < 10) fail("List every ingredient");
        if (p.diet === "vegan" && p.allergens.some((a) => a === "milk" || a === "eggs")) fail("A vegan dish cannot contain milk or eggs");
        const fields = { ...copy(p), no_onion_garlic: p.no_onion_garlic || p.jain };
        delete fields.id;
        if (p.id) {
          const mine = db.products.find((x) => x.id === p.id && x.vendor_id === v.id) || fail("That is not one of your dishes");
          Object.assign(mine, fields);
        } else {
          db.products.push({ ...fields, id: newId(), vendor_id: v.id, icon: p.kind === "box" ? "📦" : "🍽️" });
        }
        save(db);
      },
      async cookList(date) {
        const db = read();
        const v = myVendorRow(db);
        return { lines: vendorLines(db, v.id, date), stage: db.vendorDays[`${v.id}|${date}`] || null };
      },
      async setVendorDay(date, stage) {
        const db = read();
        const v = myVendorRow(db);
        if (stage) db.vendorDays[`${v.id}|${date}`] = stage; else delete db.vendorDays[`${v.id}|${date}`];
        save(db);
      },
      async vendorSummary() {
        const db = read();
        const v = myVendorRow(db);
        let gross = 0;
        let count = 0;
        const mine = (id) => db.products.find((p) => p.id === id).vendor_id === v.id;
        const from = LM.addDays(LM.today(), -30);
        db.orders.filter((o) => o.status === "confirmed").forEach((o) => {
          if (o.type === "single" && o.for_date >= from && o.for_date <= LM.today()) {
            o.items.filter((i) => mine(i.product_id)).forEach((i) => { gross += i.unit_pence * i.quantity; count += i.quantity; });
          } else if (o.type === "week") {
            menuFor(db, o.for_date, o.diet).forEach((p, i) => {
              const day = LM.addDays(o.for_date, i);
              if (p.vendor_id === v.id && day >= from && day <= LM.today()) { gross += Math.round(o.subtotal_pence / 5); count += 1; }
            });
          }
        });
        const verdicts = {};
        Object.values(db.ratings).forEach((r) => {
          const o = db.orders.find((x) => x.id === r.order_id);
          if (o.items.some((i) => mine(i.product_id))) verdicts[r.verdict] = (verdicts[r.verdict] || 0) + 1;
        });
        return { portions: count, gross_pence: gross, commission_pence: Math.round(gross * LM.COMMISSION), verdicts };
      },

      // ------------------------------------------------------------ LunchMate team

      async teamVendors() {
        const db = read();
        checkKitchen(db);
        return db.vendors.map((v) => ({
          ...copy(v), dishes: db.products.filter((p) => p.vendor_id === v.id && p.active).length,
          email: (account(db, v.owner_id) || {}).email || null,
        })).sort((a, b) => (a.status !== "pending") - (b.status !== "pending") || a.name.localeCompare(b.name));
      },
      async setVendorStatus(id, status) {
        const db = read();
        checkKitchen(db);
        db.vendors.find((v) => v.id === id).status = status;
        save(db);
      },
      async dropoffs(date) {
        const db = read();
        checkKitchen(db);
        return db.vendors.map((v) => ({
          name: v.name, portions: portions(db, v.id, date), stage: db.vendorDays[`${v.id}|${date}`] || null,
        })).filter((v) => v.portions > 0);
      },

      // ------------------------------------------------------------ kitchen

      async setStage(reference, date, stage) {
        const db = read();
        checkKitchen(db);
        const o = db.orders.find((x) => x.reference === reference && x.status === "confirmed")
          || fail("That order is no longer active");
        if (stage) db.progress[`${o.id}|${date}`] = stage;
        else delete db.progress[`${o.id}|${date}`];
        save(db);
      },
      async setClosedDay(day, closed, reason) {
        const db = read();
        checkKitchen(db);
        if (!day || LM.isoDay(day) > 5) fail("Choose a weekday");
        if (day < LM.today()) fail("That day has passed");
        db.closed = db.closed.filter((c) => c.day !== day);
        if (closed) {
          db.closed.push({ day, reason: (reason || "").trim().slice(0, 80) });
          db.orders.filter((o) => o.type === "single" && o.for_date === day).forEach((o) => { o.status = "cancelled"; });
        }
        const week = LM.mondayOf(day);
        const open = LM.openDays(week, closedSet(db));
        db.orders.filter((o) => o.type === "week" && o.for_date === week && o.status === "confirmed").forEach((o) => {
          if (!open) { o.status = "cancelled"; return; }
          o.subtotal_pence = LM.weekPrice(o.size_id, open);
          o.delivery_pence = o.handover === "delivery" ? LM.weekFee(open) : 0;
        });
        save(db);
      },

      async latestOrders() {
        const db = read();
        checkKitchen(db);
        return db.orders.filter((o) => o.status === "confirmed")
          .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5)
          .map(({ reference, for_date, type, created_at }) => ({ reference, for_date, type, created_at }));
      },
      async kitchenOrders(date) {
        const db = read();
        checkKitchen(db);
        const week = LM.mondayOf(date);
        const day = LM.isoDay(date);
        return db.orders.filter((o) => o.status === "confirmed"
          && ((o.type === "single" && o.for_date === date)
            || (o.type === "week" && day <= 5 && o.for_date === week && !closedSet(db).has(date))))
          .map((o) => ({
            reference: o.reference, student: account(db, o.student_id).name, type: o.type, slot: o.slot,
            handover: o.handover, point: pointName(db, o.pickup_point_id), address: o.address,
            group_code: groupCode(db, o.group_id), stage: db.progress[`${o.id}|${date}`] || null,
            allergies: shared(db, o.student_id, date),
            items: (o.type === "single" ? copy(o.items) : weekItems(db, o, day))
              .map((i) => ({ ...i, clash: clashOf(db, o.student_id, date, i.product_id) })),
          }))
          .sort((a, b) => a.slot.localeCompare(b.slot) || a.student.localeCompare(b.student));
      },
      async addProduct(product) {
        const db = read();
        checkKitchen(db);
        db.products.push({ id: newId(), active: true, ...product });
        save(db);
      },
      async updateProduct(id, changes) {
        const db = read();
        checkKitchen(db);
        Object.assign(db.products.find((p) => p.id === id), changes);
        save(db);
      },
      async setWeeklyMenu(week, diet, ids) {
        const db = read();
        checkKitchen(db);
        if (!LM.isOpen("week", week)) fail("That week is locked: students have already had their last day to choose");
        const fits = (id) => db.products.some((p) => p.id === id && p.kind === "meal" && p.active
          && (diet === "vegetarian" || p.diet === "vegan"));
        if (new Set(ids).size !== 5) fail("Choose a different dish for each day");
        if (ids.length !== 5 || !ids.every(fits)) fail("Every day needs an available meal that suits this diet");
        db.menus[`${week}|${diet}`] = ids;
        save(db);
      },
      async kitchenFeedback() {
        const db = read();
        checkKitchen(db);
        return db.feedback.map((f) => ({ ...copy(f), student: account(db, f.student_id).name }))
          .sort((a, b) => a.due_on.localeCompare(b.due_on) || a.created_at.localeCompare(b.created_at));
      },
      async answerFeedback(id, status, reply) {
        const db = read();
        checkKitchen(db);
        const f = db.feedback.find((x) => x.id === id) || fail("That feedback no longer exists");
        f.status = status;
        f.reply = reply.trim();
        save(db);
      },
    };
  };
})();
