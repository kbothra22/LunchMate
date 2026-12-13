// The kitchen dashboard: what to cook, the menu, weekly set menus and feedback.
window.LM.startKitchen = async function (root, api, me, logOut) {
  const LM = window.LM;
  const { esc, money } = LM;
  const today = LM.today();
  const state = {
    tab: "orders",
    date: LM.isoDay(today) <= 5 ? today : LM.addDays(LM.mondayOf(today), 7),
    week: LM.openWeeks()[0], diet: "vegetarian",
  };
  const TABS = [["orders", "To prepare"], ["menu", "Menu and prices"], ["weekly", "Weekly menus"], ["closed", "Closed days"], ["vendors", "Vendors"], ["feedback", "Feedback"]];
  const ALLERGENS = LM.ALLERGENS;

  await api.renew();
  root.innerHTML = `
    <header class="topbar dash-top"><span class="brand">${LM.logo}<span>LunchMate Team</span></span>
      <button class="link" id="out">Log out</button></header>
    <div class="dash"><nav class="dash-tabs" aria-label="Dashboard">${TABS.map(([id, label]) =>
      `<button class="chip" data-tab="${id}">${label}</button>`).join("")}</nav><main id="screen"></main></div>`;
  root.querySelector("#out").onclick = logOut;
  root.querySelector(".dash-tabs").onclick = (e) => {
    const button = e.target.closest("[data-tab]");
    if (button) show(button.dataset.tab);
  };
  await show(state.tab);

  async function show(tab) {
    state.tab = tab;
    root.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
    const screen = root.querySelector("#screen");
    screen.onclick = null;
    screen.onchange = null;
    const views = { orders: viewOrders, menu: viewMenu, weekly: viewWeekly, closed: viewClosed, vendors: viewVendors, feedback: viewFeedback };
    await LM.try(() => views[tab](screen));
  }

  // ---------------------------------------------------------------- to prepare

  // function declarations, so they exist before the first screen is drawn above
  function placedAt(iso) {
    return new Date(iso).toLocaleString("en-GB",
      { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  }
  function itemText(items) {
    return (items || []).map((i) => `${i.quantity} × ${esc(i.name)} (${LM.sizeLabel(i.size_id)})`).join("<br>");
  }

  async function viewOrders(screen) {
    await api.renew();
    // today (if it is a lunch day) and the next two weeks: students order from tomorrow onwards
    const days = [...(LM.isoDay(today) <= 5 ? [today] : []), ...LM.lunchDays()];
    const latest = await api.latestOrders();
    const shut = new Set((await api.closedDays()).map((c) => c.day));
    const wanted = [...new Set([...days, state.date, ...latest.map((o) => o.for_date)])];
    const drops = await api.dropoffs(state.date);
    const lists = await Promise.all(wanted.map((d) => api.kitchenOrders(d)));
    if (state.tab !== "orders") return;
    const byDay = new Map(wanted.map((d, i) => [d, lists[i]]));
    const orders = byDay.get(state.date);
    const newest = latest.map((o) => ({ ...o, ...(byDay.get(o.for_date).find((x) => x.reference === o.reference) || {}) }));

    const dishes = new Map();
    orders.forEach((o) => (o.items || []).forEach((i) => {
      const row = dishes.get(i.name) || { s1: 0, s12: 0, s23: 0 };
      row[i.size_id] += i.quantity;
      dishes.set(i.name, row);
    }));
    const portions = [...dishes.values()].reduce((t, r) => t + r.s1 + r.s12 + r.s23, 0);
    const final = !LM.isOpen("single", state.date);
    const allergyOf = (o) => LM.allergyTag(o.allergies, [...new Set((o.items || []).flatMap((i) => i.clash || []))]);

    screen.innerHTML = `
      <div id="notify"></div>
      <div class="heading"><h2>Newest orders</h2><button class="btn small-btn" data-refresh>Refresh</button></div>
      <div class="card feed">${newest.length ? newest.map((o) => `
        <button class="feed-row" data-day="${o.for_date}" data-ref="${esc(o.reference)}">
          <span class="grow"><b>${esc(o.student || "")}</b> · ${(o.items || []).map((i) => `${i.quantity} × ${esc(i.name)}`).join(", ")}
            <span class="muted small">${o.type === "week" ? "Weekly plan, week of" : "For"} ${LM.date(o.for_date)} · placed ${placedAt(o.created_at)}</span>${allergyOf(o)}</span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>`).join("") : `<p class="empty">No orders yet.</p>`}</div>

      <h2>By lunch day</h2>
      <div class="days">${days.map((d) => `<button class="day ${d === state.date ? "on" : ""}" data-day="${d}">
        <span>${d === today ? "Today" : LM.date(d).replace(/ [A-Za-z]+$/, "")}</span><b>${shut.has(d) ? "Closed" : byDay.get(d).length}</b></button>`).join("")}
        <label class="day other">Other day<input type="date" id="day" value="${state.date}"></label>
      </div>
      <div class="heading"><h1>${LM.date(state.date)}</h1>
        ${shut.has(state.date) ? `<span class="tag bad">Closed day</span>`
          : final ? `<span class="tag good">Final: ordering closed</span>`
          : `<span class="tag warm">Open until the end of ${LM.date(LM.cutoff("single", state.date))}</span>`}</div>
      <div class="stats">
        <div class="card stat"><span class="muted">Orders</span><b>${orders.length}</b></div>
        <div class="card stat"><span class="muted">Items to make</span><b>${portions}</b></div>
        <div class="card stat"><span class="muted">Deliveries</span><b>${orders.filter((o) => o.handover === "delivery").length}</b></div>
      </div>
      ${drops.length ? `<h2>Vendor drop-offs</h2><ul class="list card">${drops.map((v) => `<li class="row between">
        <span>${esc(v.name)} <span class="muted small">${v.portions} portion${v.portions > 1 ? "s" : ""}</span></span>
        <span class="tag ${v.stage === "dropped" ? "good" : v.stage === "cooking" ? "warm" : ""}">${
          v.stage === "dropped" ? "Arrived" : v.stage === "cooking" ? "Cooking" : "Not started"}</span></li>`).join("")}</ul>` : ""}
      ${orders.some((o) => o.allergies) ? `<p class="note warn"><b>${orders.filter((o) => o.allergies).length} with an allergy.</b>
        Check the red labels in the handover list before packing.</p>` : ""}
      ${orders.length ? `
        <h2>Packing list</h2>
        <div class="card table-wrap"><table><thead><tr><th>Item</th>${LM.SIZES.map((s) => `<th>${s.label}</th>`).join("")}</tr></thead>
          <tbody>${[...dishes].sort().map(([name, r]) => `<tr><td>${esc(name)}</td>${
            LM.SIZES.map((s) => `<td>${r[s.id] || "–"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <h2>Handover</h2>
        <div class="card table-wrap"><table class="stack"><thead><tr><th>Time</th><th>Name</th><th>Where</th><th>Items</th><th>Status</th><th>Reference</th></tr></thead>
          <tbody>${orders.map((o) => `<tr data-order="${esc(o.reference)}"><td>${esc(o.slot)}</td><td><b>${esc(o.student)}</b>${allergyOf(o)}</td>
            <td>${o.handover === "pickup" ? esc(o.point) : "Deliver: " + esc(o.address)}</td>
            <td>${itemText(o.items)}</td>
            <td><select class="stage ${o.stage || ""}" data-stage="${esc(o.reference)}" aria-label="Status for ${esc(o.student)}">${
              LM.options(["", "preparing", "ready", "collected"].map((s) => [s, LM.stageLabel(s, o.handover)]), o.stage || "")}</select></td>
            <td class="muted small">${esc(o.reference)}${o.type === "week" ? " · weekly" : o.group_code ? " · group " + esc(o.group_code) : ""}</td></tr>`).join("")}
          </tbody></table></div>` : `<p class="empty">No orders for this day.</p>`}`;

    LM.push.card(screen.querySelector("#notify"), api, { about: "Hear about new orders, cancellations and feedback." });
    screen.onchange = async (e) => {
      if (e.target.id === "day" && e.target.value) { state.date = e.target.value; show("orders"); }
      const select = e.target.closest("[data-stage]");
      if (!select) return;
      await LM.try(async () => {
        await api.setStage(select.dataset.stage, state.date, select.value);
        select.className = `stage ${select.value}`;
        LM.toast("Status updated");
      });
    };
    screen.onclick = async (e) => {
      if (e.target.closest("[data-refresh]")) {
        await show("orders");
        return LM.toast("Up to date");
      }
      const day = e.target.closest("[data-day]");
      if (!day) return undefined;
      state.date = day.dataset.day;
      await show("orders");
      const row = day.dataset.ref && screen.querySelector(`[data-order="${day.dataset.ref}"]`);
      if (row) { row.classList.add("found"); row.scrollIntoView({ block: "center" }); }
      return undefined;
    };
  }

  // ---------------------------------------------------------------- menu and prices

  async function viewMenu(screen) {
    const { products } = await api.catalogue();
    if (state.tab !== "menu") return;
    const table = (kind, title) => `<h2>${title}</h2><div class="card table-wrap"><table class="stack menu-table">
      <thead><tr><th>Item</th><th>Cuisine</th><th>Diet</th><th>Serves 1 price (£)</th><th>On sale</th><th></th></tr></thead>
      <tbody>${products.filter((p) => p.kind === kind).map((p) => `<tr data-row="${esc(p.id)}">
        <td>${esc(p.icon)} ${esc(p.name)}</td><td>${esc(p.cuisine)}</td><td>${LM.diet(p.diet)}</td>
        <td><input class="price" type="number" step="0.05" min="0.5" max="100" value="${(p.price_pence / 100).toFixed(2)}"
          aria-label="Price of ${esc(p.name)}"></td>
        <td><input type="checkbox" class="on-sale" ${p.active ? "checked" : ""} aria-label="${esc(p.name)} on sale"></td>
        <td><button class="btn" data-save="${esc(p.id)}">Save</button></td></tr>`).join("")}</tbody></table></div>`;
    screen.innerHTML = `
      <div class="heading"><h1>Menu and prices</h1><button class="btn primary" data-new>Add an item</button></div>
      <p class="muted small">Larger sizes are priced automatically: 1.5 times for serves 1-2, 2.2 times for serves 2-3
        (${money(500)} becomes ${money(750)} and ${money(1100)}).</p>
      ${table("meal", "Ready-to-eat meals")}${table("box", "Ingredient boxes")}`;
    screen.onclick = async (e) => {
      if (e.target.closest("[data-new]")) return newItem(products);
      const save = e.target.closest("[data-save]");
      if (save) {
        const row = screen.querySelector(`[data-row="${save.dataset.save}"]`);
        const pence = Math.round(Number(row.querySelector(".price").value) * 100);
        if (!(pence >= 50 && pence <= 10000)) return LM.toast("Enter a price from £0.50 to £100", true);
        await LM.busy(save, async () => {
          await api.updateProduct(save.dataset.save, { price_pence: pence, active: row.querySelector(".on-sale").checked });
          LM.toast("Saved");
        });
      }
      return undefined;
    };
  }

  function newItem(products) {
    const cuisines = [...new Set(products.map((p) => p.cuisine))].sort();
    const body = LM.sheet("Add an item", `
      <form id="item" novalidate>
        <fieldset><legend>Type</legend>${LM.picks("kind", [["meal", "Ready-to-eat meal"], ["box", "Ingredient box"]], "meal")}</fieldset>
        <label>Name<input name="name" required minlength="2" maxlength="80"></label>
        <label>Cuisine<input name="cuisine" required minlength="2" maxlength="30" list="cuisines"></label>
        <datalist id="cuisines">${cuisines.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
        <fieldset><legend>Diet</legend>${LM.picks("diet", [["vegetarian", "Vegetarian"], ["vegan", "Vegan"]], "vegetarian")}</fieldset>
        <label>Price for serves 1 (£)<input name="price" type="number" step="0.05" min="0.5" max="100" required></label>
        <fieldset><legend>Allergens it contains</legend><div class="chips">${ALLERGENS.map((a) =>
          `<label class="pick"><input type="checkbox" name="allergens" value="${a}"><span>${a}</span></label>`).join("")}</div></fieldset>
        <label>Description<input name="description" maxlength="300"></label>
        <label data-box hidden>Ingredients in the box<textarea name="ingredients" rows="2" maxlength="600"></textarea></label>
        <label data-box hidden>Cooking method<textarea name="steps" rows="3" maxlength="1000"></textarea></label>
        <label data-box hidden>Cooking time (minutes)<input name="cook_minutes" type="number" min="1" max="180"></label>
        <button class="btn primary wide" type="submit">Add to menu</button>
      </form>`);
    const form = body.querySelector("#item");
    form.onchange = () => {
      const box = new FormData(form).get("kind") === "box";
      form.querySelectorAll("[data-box]").forEach((el) => { el.hidden = !box; });
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const f = new FormData(form);
      const box = f.get("kind") === "box";
      const allergens = f.getAll("allergens");
      if (f.get("diet") === "vegan" && allergens.includes("milk")) return LM.toast("A vegan item cannot contain milk", true);
      await LM.busy(form.querySelector("button[type=submit]"), async () => {
        await api.addProduct({
          kind: f.get("kind"), name: f.get("name").trim(), cuisine: f.get("cuisine").trim(), diet: f.get("diet"),
          price_pence: Math.round(Number(f.get("price")) * 100), icon: box ? "📦" : "🍽️", allergens,
          description: f.get("description").trim(), ingredients: box ? f.get("ingredients").trim() : "",
          steps: box ? f.get("steps").trim() : "", cook_minutes: box && f.get("cook_minutes") ? Number(f.get("cook_minutes")) : null,
        });
        LM.closeSheet();
        LM.toast("Added to the menu");
        await show("menu");
      });
      return undefined;
    };
  }

  // ---------------------------------------------------------------- weekly menus

  async function viewWeekly(screen) {
    const [{ products }, menu] = await Promise.all([api.catalogue(), api.weekMenu(state.week, state.diet)]);
    if (state.tab !== "weekly") return;
    const meals = products.filter((p) => p.kind === "meal" && p.active && (state.diet === "vegetarian" || p.diet === "vegan"))
      .sort((a, b) => a.cuisine.localeCompare(b.cuisine) || a.name.localeCompare(b.name));
    const weeks = Array.from({ length: 8 }, (_, i) => LM.addDays(LM.mondayOf(today), 7 * (i + 1)))
      .filter((w) => LM.isOpen("week", w));

    screen.innerHTML = `
      <h1>Weekly set menus</h1>
      <p class="muted small">A week locks 3 days before it starts, so students get what they saw when they chose.</p>
      <form id="weekly" class="card" novalidate>
        <div class="fields">
        <label>Week starting<select name="week">${LM.options(weeks.map((w) => [w, LM.date(w)]), state.week)}</select></label>
        <fieldset class="half"><legend>Menu</legend>${LM.picks("diet", [["vegetarian", "Vegetarian"], ["vegan", "Vegan"]], state.diet)}</fieldset>
        </div>
        <div class="week-days">
        ${[0, 1, 2, 3, 4].map((i) => `<label>${LM.date(LM.addDays(state.week, i))}<select name="day${i}">
          <option value="">Choose a dish</option>${LM.options(meals.map((p) => [p.id, `${p.name} (${p.cuisine})`]),
            menu[i] && menu[i].id)}</select></label>`).join("")}
        </div>
        <button class="btn primary wide" type="submit">Save this week</button>
      </form>`;

    const form = screen.querySelector("#weekly");
    form.onchange = (e) => {
      if (e.target.name !== "week" && e.target.name !== "diet") return;
      const f = new FormData(form);
      state.week = f.get("week");
      state.diet = f.get("diet");
      show("weekly");
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const ids = [0, 1, 2, 3, 4].map((i) => f.get(`day${i}`));
      if (ids.some((id) => !id)) return LM.toast("Choose a dish for each day", true);
      await LM.busy(form.querySelector("button[type=submit]"), async () => {
        await api.setWeeklyMenu(state.week, state.diet, ids);
        LM.toast("Weekly menu saved");
      });
      return undefined;
    };
  }

  // ---------------------------------------------------------------- closed days

  async function viewClosed(screen) {
    const list = (await api.closedDays()).filter((c) => c.day >= today);
    if (state.tab !== "closed") return;
    screen.innerHTML = `
      <h1>Closed days</h1>
      <p class="muted small">Students cannot order for a closed day. Closing one cancels its one-off orders
        and takes a fifth off weekly plans for that week.</p>
      <div class="split">
      <form id="close" class="card" novalidate>
        <label>Day<input type="date" name="day" required min="${today}"></label>
        <label>Reason students will see<input name="reason" maxlength="80" placeholder="Christmas Day"></label>
        <p class="note warn" id="effect" hidden></p>
        <button class="btn primary wide" type="submit">Close this day</button>
      </form>
      <div>
      ${list.length ? `<ul class="list card">${list.map((c) => `<li class="row between">
        <span><b>${LM.date(c.day)}</b> <span class="muted">${esc(c.reason)}</span></span>
        <button class="btn small-btn" data-reopen="${c.day}">Reopen</button></li>`).join("")}</ul>`
        : `<p class="card empty">No closed days coming up.</p>`}
      </div>
      </div>`;

    const form = screen.querySelector("#close");
    const button = form.querySelector("button[type=submit]");
    let confirmed = null;
    form.oninput = () => { confirmed = null; button.textContent = "Close this day"; screen.querySelector("#effect").hidden = true; };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const f = new FormData(form);
      const day = f.get("day");
      await LM.busy(button, async () => {
        // first press shows what will happen, the second does it
        if (confirmed !== day) {
          const orders = await api.kitchenOrders(day);
          const singles = orders.filter((o) => o.type === "single").length;
          const weekly = orders.length - singles;
          const effect = screen.querySelector("#effect");
          effect.hidden = false;
          effect.textContent = `${LM.date(day)}: ${singles} one-off order(s) will be cancelled and ${weekly} weekly plan(s) `
            + "charged less. Reopening does not bring cancelled orders back.";
          confirmed = day;
          button.textContent = "Confirm: close this day";
          return;
        }
        await api.setClosedDay(day, true, f.get("reason"));
        LM.toast(`${LM.date(day)} is now closed`);
        await show("closed");
      });
    };
    screen.onclick = async (e) => {
      const reopen = e.target.closest("[data-reopen]");
      if (!reopen) return;
      await LM.busy(reopen, async () => {
        await api.setClosedDay(reopen.dataset.reopen, false, "");
        LM.toast("Day reopened");
        await show("closed");
      });
    };
  }

  // ---------------------------------------------------------------- vendors

  async function viewVendors(screen) {
    const list = await api.teamVendors();
    if (state.tab !== "vendors") return;
    const waiting = list.filter((v) => v.status === "pending").length;
    screen.innerHTML = `
      <h1>Vendors</h1>
      <p class="muted small">${waiting ? `${waiting} waiting for approval. ` : ""}Check the council registration and hygiene
        rating before approving: students trust these labels.</p>
      <div class="grid">${list.map((v) => `<article class="card">
        <div class="row between"><h3>${esc(v.name)}</h3>
          <span class="tag ${v.status === "approved" ? "good" : v.status === "pending" ? "warm" : "bad"}">${
            v.status === "approved" ? "Approved" : v.status === "pending" ? "Waiting" : "Paused"}</span></div>
        <p class="small">${esc(v.kind)}${v.area ? " · " + esc(v.area) : ""} · ${v.dishes} dishes</p>
        <p class="small">${esc(LM.KITCHENS[v.kitchen])}<br>Registration: ${esc(v.registration || "none")} ·
          Hygiene: ${v.hygiene != null ? v.hygiene + "/5" : "not rated"}${v.email ? "<br>" + esc(v.email) : ""}</p>
        <div class="row">${v.status !== "approved" ? `<button class="btn primary small-btn" data-status="approved" data-id="${esc(v.id)}">Approve</button>` : ""}
          ${v.status !== "paused" ? `<button class="btn danger small-btn" data-status="paused" data-id="${esc(v.id)}">Pause</button>` : ""}</div>
      </article>`).join("")}</div>`;
    screen.onclick = async (e) => {
      const button = e.target.closest("[data-status]");
      if (!button || (button.dataset.status === "paused" && !LM.confirmTap(button))) return;
      await LM.busy(button, async () => {
        await api.setVendorStatus(button.dataset.id, button.dataset.status);
        LM.toast("Saved");
        await show("vendors");
      });
    };
  }

  // ---------------------------------------------------------------- feedback

  async function viewFeedback(screen) {
    const list = await api.kitchenFeedback();
    if (state.tab !== "feedback") return;
    const open = (f) => f.status === "received" || f.status === "planned";
    const sorted = [...list.filter(open), ...list.filter((f) => !open(f))];
    const STATUSES = [["received", "Received"], ["planned", "Planned"], ["done", "Done"], ["declined", "Not possible"]];
    screen.innerHTML = `
      <h1>Feedback</h1>
      <div class="stats">
        <div class="card stat"><span class="muted">Open</span><b>${list.filter(open).length}</b></div>
        <div class="card stat"><span class="muted">Overdue</span><b>${list.filter((f) => open(f) && f.due_on < today).length}</b></div>
        <div class="card stat"><span class="muted">Done</span><b>${list.filter((f) => f.status === "done").length}</b></div>
      </div>
      ${sorted.length ? `<div class="grid">${sorted.map((f) => `<article class="card" data-row="${esc(f.id)}">
        <p class="eyebrow">${esc(f.topic)} · rated ${f.rating}/5</p>
        <h3>${esc(f.subject)}</h3>
        <p class="small">${esc(f.message)}</p>
        <p class="small"><span class="muted">${esc(f.student)} · due ${LM.date(f.due_on)}</span>
          ${open(f) && f.due_on < today ? `<span class="tag bad">Overdue</span>` : ""}</p>
        <label>Status<select class="status">${LM.options(STATUSES, f.status)}</select></label>
        <label>Reply to the student<input class="reply" maxlength="500" value="${esc(f.reply)}"></label>
        <button class="btn" data-save="${esc(f.id)}">Save</button>
      </article>`).join("")}</div>` : `<p class="empty">No feedback yet.</p>`}`;
    screen.onclick = async (e) => {
      const save = e.target.closest("[data-save]");
      if (save) {
        const row = screen.querySelector(`[data-row="${save.dataset.save}"]`);
        await LM.busy(save, async () => {
          await api.answerFeedback(save.dataset.save, row.querySelector(".status").value, row.querySelector(".reply").value);
          LM.toast("Saved");
          await show("feedback");
        });
      }
    };
  }
};
