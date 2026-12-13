// The vendor side: the application form, then the cook list, dishes, earnings and profile.
(function () {
  const LM = window.LM;
  const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri"];

  const dayChecks = (chosen) => `<div class="chips">${DAY_NAMES.map((name, i) => `<label class="pick">
    <input type="checkbox" name="days" value="${i + 1}" ${chosen.includes(i + 1) ? "checked" : ""}><span>${name}</span></label>`).join("")}</div>`;

  const limitSlider = (value) => LM.slider("daily_limit",
    [10, 20, 30, 40, 50, 60, 80, 100, 150, 200].map((n) => [n, `${n} portions`, String(n)]), value, "Most you can cook in a day");

  const header = (title) => `<header class="topbar dash-top"><span class="brand">${LM.logo}<span>${title}</span></span>
    <button class="link" id="out">Log out</button></header>`;

  // ---------------------------------------------------------------- application

  LM.startApply = async function (root, api, me, logOut, onDone, justOrder) {
    const { esc } = LM;
    root.innerHTML = `${header("LunchMate for vendors")}
      <main class="dash">
        <h1>Tell us about your food</h1>
        <p class="muted">Vegetarian and vegan only. The LunchMate team checks every application before students see you.</p>
        <form id="apply" novalidate>
          <section class="card">
            <label>Business name<input name="name" required minlength="2" maxlength="60"></label>
            <fieldset><legend>You are a</legend>${LM.picks("kind", [["home cook", "Home cook"], ["café", "Café"], ["caterer", "Caterer"]], "home cook")}</fieldset>
            <label>Area<input name="area" maxlength="60" placeholder="Earlsdon"></label>
            <label>About your food<textarea name="about" rows="2" maxlength="300"></textarea></label>
          </section>
          <section class="card">
            <fieldset><legend>Your kitchen</legend>${LM.picks("kitchen", Object.entries(LM.KITCHENS), "vegetarian")}</fieldset>
            <label>Council food business registration<input name="registration" required maxlength="60"></label>
            <label>Food hygiene rating<select name="hygiene">${LM.options([["", "Not rated yet"],
              ...[5, 4, 3, 2, 1, 0].map((n) => [n, `${n} out of 5`])])}</select></label>
            <fieldset><legend>Cooking days</legend>${dayChecks([1, 2, 3, 4, 5])}</fieldset>
            ${limitSlider(40)}
            <label class="check"><input type="checkbox" name="agree" required>
              <span>I will list every ingredient and allergen, and drop meals at the campus pickup point on time.</span></label>
          </section>
          <button class="btn primary wide" type="submit">Send application</button>
          <button class="link" type="button" id="student">I only want to order lunch</button>
        </form>
      </main>`;
    root.querySelector("#out").onclick = logOut;
    root.querySelector("#student").onclick = justOrder;
    const form = root.querySelector("#apply");
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const f = new FormData(form);
      await LM.busy(form.querySelector("button[type=submit]"), async () => {
        await api.applyVendor({
          name: f.get("name"), kind: f.get("kind"), area: f.get("area"), about: f.get("about"), kitchen: f.get("kitchen"),
          registration: f.get("registration"), hygiene: f.get("hygiene") === "" ? null : Number(f.get("hygiene")),
          days: f.getAll("days").map(Number), daily_limit: Number(f.get("daily_limit")),
        });
        LM.toast(`Application sent, ${esc(me.name.split(" ")[0])}`);
        await onDone();
      });
    };
  };

  // ---------------------------------------------------------------- dashboard

  LM.startVendor = async function (root, api, me, logOut) {
    const { esc, money } = LM;
    const today = LM.today();
    const days = [...(LM.isoDay(today) <= 5 ? [today] : []), ...LM.lunchDays()];
    const state = { tab: "cook", date: days[0] };
    const TABS = [["cook", "Cook list"], ["meals", "My dishes"], ["earnings", "Earnings"], ["profile", "My kitchen"]];
    let vendor = await api.myVendor();

    root.innerHTML = `${header(esc(vendor.name))}
      <div class="dash"><div id="status"></div><nav class="dash-tabs" aria-label="Dashboard">${TABS.map(([id, label]) =>
        `<button class="chip" data-tab="${id}">${label}</button>`).join("")}</nav><main id="screen"></main></div>`;
    root.querySelector("#out").onclick = logOut;
    root.querySelector(".dash-tabs").onclick = (e) => {
      const button = e.target.closest("[data-tab]");
      if (button) show(button.dataset.tab);
    };
    drawStatus();
    await show(state.tab);

    function drawStatus() {
      root.querySelector("#status").innerHTML = vendor.status === "approved" ? ""
        : vendor.status === "pending"
          ? `<p class="note">Waiting for approval. Add your dishes now: students see them once the LunchMate team approves you.</p>`
          : `<p class="note warn">Your listing is paused, so students cannot order from you. Contact the LunchMate team.</p>`;
    }

    async function show(tab) {
      state.tab = tab;
      root.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
      const screen = root.querySelector("#screen");
      screen.onclick = null;
      screen.onchange = null;
      const views = { cook: viewCook, meals: viewMeals, earnings: viewEarnings, profile: viewProfile };
      await LM.try(() => views[tab](screen));
    }

    async function viewCook(screen) {
      const lists = await Promise.all(days.map((d) => api.cookList(d)));
      if (state.tab !== "cook") return;
      const count = (l) => l.lines.reduce((t, x) => t + x.quantity, 0);
      const chosen = lists[days.indexOf(state.date)];
      const dishes = new Map();
      chosen.lines.forEach((l) => {
        const row = dishes.get(l.name) || { s1: 0, s12: 0, s23: 0 };
        row[l.size_id] += l.quantity;
        dishes.set(l.name, row);
      });
      const stage = chosen.stage || "";
      const flagged = chosen.lines.filter((l) => l.allergies).length;

      screen.innerHTML = `
        <div id="notify"></div>
        <div class="days">${days.map((d, i) => `<button class="day ${d === state.date ? "on" : ""}" data-day="${d}">
          <span>${d === today ? "Today" : LM.date(d).replace(/ [A-Za-z]+$/, "")}</span><b>${count(lists[i])}</b></button>`).join("")}</div>
        <div class="heading"><h1>${LM.date(state.date)}</h1>
          ${LM.isOpen("single", state.date) ? `<span class="tag warm">Orders open until the end of ${LM.date(LM.cutoff("single", state.date))}</span>`
            : `<span class="tag good">Final: cook exactly this</span>`}</div>
        ${flagged ? `<p class="note warn"><b>${flagged} bag${flagged > 1 ? "s have" : " has"} an allergy.</b>
          Read the red labels below before you cook. Allergy details are shared only so you can prepare the order.</p>` : ""}
        ${chosen.lines.length ? `
          <div class="card table-wrap"><table><thead><tr><th>Dish</th>${LM.SIZES.map((s) => `<th>${s.label}</th>`).join("")}</tr></thead>
            <tbody>${[...dishes].sort().map(([name, r]) => `<tr><td>${esc(name)}</td>${
              LM.SIZES.map((s) => `<td>${r[s.id] || "–"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
          <div class="row wrap">
            <button class="btn ${stage === "cooking" ? "primary" : ""}" data-stage="cooking">Cooking</button>
            <button class="btn ${stage === "dropped" ? "primary" : ""}" data-stage="dropped">Dropped off at pickup</button>
          </div>
          <h2>Label each bag</h2>
          <ul class="list card">${chosen.lines.map((l) => `<li class="row between">
            <span><b>${esc(l.slot)}</b> ${esc(l.student)} · ${l.quantity} × ${esc(l.name)} (${LM.sizeLabel(l.size_id)})<br>
              <span class="muted small">${esc(l.point)} · ${esc(l.reference)}</span>${LM.allergyTag(l.allergies, l.clash)}</span></li>`).join("")}</ul>`
          : `<p class="card empty">Nothing to cook for this day yet.</p>`}`;

      LM.push.card(screen.querySelector("#notify"), api, { about: "Hear about new orders for your food." });
      screen.onclick = async (e) => {
        const day = e.target.closest("[data-day]");
        if (day) { state.date = day.dataset.day; return show("cook"); }
        const button = e.target.closest("[data-stage]");
        if (button) {
          await LM.busy(button, async () => {
            await api.setVendorDay(state.date, stage === button.dataset.stage ? "" : button.dataset.stage);
            await show("cook");
          });
        }
        return undefined;
      };
    }

    async function viewMeals(screen) {
      const { products } = await api.catalogue();
      if (state.tab !== "meals") return;
      const mine = products.filter((p) => p.vendor_id === vendor.id);
      screen.innerHTML = `
        <div class="heading"><h1>My dishes</h1><button class="btn primary" data-new>Add a dish</button></div>
        ${mine.length ? `<div class="grid">${mine.map((p) => `<article class="card">
          <div class="row between"><h3>${esc(p.name)}</h3><span class="tag ${p.active ? "good" : ""}">${p.active ? "On sale" : "Hidden"}</span></div>
          <p class="small">${LM.diet(p.diet)} <span class="tag">${esc(p.cuisine)}</span> <b>${money(p.price_pence)}</b></p>
          <p class="muted small">${esc(p.ingredients || "No ingredients listed yet")}</p>
          <button class="btn small-btn" data-edit="${esc(p.id)}">Edit</button></article>`).join("")}</div>`
          : `<p class="card empty">No dishes yet. Add your first one.</p>`}`;
      screen.onclick = (e) => {
        if (e.target.closest("[data-new]")) return mealForm(null);
        const edit = e.target.closest("[data-edit]");
        if (edit) mealForm(mine.find((p) => p.id === edit.dataset.edit));
        return undefined;
      };
    }

    function mealForm(p) {
      const was = p || { kind: "meal", diet: "vegetarian", cuisine: "Indian", allergens: [], active: true };
      const body = LM.sheet(p ? "Edit dish" : "Add a dish", `
        <form id="meal" novalidate>
          ${p ? "" : `<fieldset><legend>Type</legend>${LM.picks("kind", [["meal", "Ready meal"], ["box", "Cook-at-home kit"]], was.kind)}</fieldset>`}
          <label>Name<input name="name" required minlength="2" maxlength="80" value="${esc(was.name || "")}"></label>
          <label>Cuisine<input name="cuisine" required minlength="2" maxlength="30" value="${esc(was.cuisine)}"></label>
          <fieldset><legend>Diet</legend>${LM.picks("diet", [["vegetarian", "Vegetarian"], ["vegan", "Vegan"]], was.diet)}</fieldset>
          <label>Price for serves 1 (£)<input name="price" type="number" step="0.05" min="0.5" max="100" required
            value="${was.price_pence ? (was.price_pence / 100).toFixed(2) : ""}"></label>
          <label>Every ingredient<textarea name="ingredients" rows="3" required minlength="10" maxlength="600">${esc(was.ingredients || "")}</textarea></label>
          <fieldset><legend>Allergens</legend><div class="chips">${LM.ALLERGENS.map((a) => `<label class="pick">
            <input type="checkbox" name="allergens" value="${a}" ${was.allergens.includes(a) ? "checked" : ""}><span>${a}</span></label>`).join("")}</div></fieldset>
          <label>Protein per serves-1 portion (grams)<input name="protein_g" type="number" min="0" max="200" value="${was.protein_g ?? ""}"></label>
          <label class="check"><input type="checkbox" name="no_onion_garlic" ${was.no_onion_garlic ? "checked" : ""}><span>No onion or garlic</span></label>
          <label class="check"><input type="checkbox" name="jain" ${was.jain ? "checked" : ""}><span>Suitable for Jain students (also no root vegetables)</span></label>
          <label>Short description<input name="description" maxlength="300" value="${esc(was.description || "")}"></label>
          ${was.kind === "box" || !p ? `<label data-box ${was.kind === "box" ? "" : "hidden"}>Cooking method<textarea name="steps" rows="2" maxlength="1000">${esc(was.steps || "")}</textarea></label>` : ""}
          <label class="check"><input type="checkbox" name="active" ${was.active ? "checked" : ""}><span>On sale</span></label>
          <button class="btn primary wide" type="submit">Save dish</button>
        </form>`);
      const form = body.querySelector("#meal");
      form.addEventListener("change", () => {
        const box = (new FormData(form).get("kind") || was.kind) === "box";
        form.querySelectorAll("[data-box]").forEach((el) => { el.hidden = !box; });
      });
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (!form.reportValidity()) return;
        const f = new FormData(form);
        await LM.busy(form.querySelector("button[type=submit]"), async () => {
          await api.saveMeal({
            id: p ? p.id : null, kind: f.get("kind") || was.kind, name: f.get("name").trim(), cuisine: f.get("cuisine").trim(),
            diet: f.get("diet"), price_pence: Math.round(Number(f.get("price")) * 100), ingredients: f.get("ingredients").trim(),
            allergens: f.getAll("allergens"), protein_g: f.get("protein_g") === "" ? null : Number(f.get("protein_g")),
            no_onion_garlic: f.get("no_onion_garlic") === "on", jain: f.get("jain") === "on",
            description: f.get("description").trim(), steps: (f.get("steps") || was.steps || "").trim(),
            cook_minutes: was.cook_minutes || null, active: f.get("active") === "on",
          });
          LM.closeSheet();
          LM.toast("Dish saved");
          await show("meals");
        });
      };
    }

    async function viewEarnings(screen) {
      const s = await api.vendorSummary();
      if (state.tab !== "earnings") return;
      const v = s.verdicts || {};
      const rated = (v.too_much || 0) + (v.right || 0) + (v.not_enough || 0);
      screen.innerHTML = `
        <h1>Last 30 days</h1>
        <div class="stats">
          <div class="card stat"><span class="muted">Portions sold</span><b>${s.portions}</b></div>
          <div class="card stat"><span class="muted">Sales</span><b>${money(s.gross_pence)}</b></div>
          <div class="card stat"><span class="muted">You receive</span><b>${money(s.gross_pence - s.commission_pence)}</b></div>
        </div>
        <p class="muted small">LunchMate keeps ${Math.round(LM.COMMISSION * 100)}% (${money(s.commission_pence)}).
          These are demo figures: no real money moves yet.</p>
        <h2>Portion sizes, from students</h2>
        ${rated ? `<div class="card">${[["right", "Just right"], ["too_much", "Too much"], ["not_enough", "Not enough"]].map(([key, label]) => `
          <div class="meter"><div class="row between"><span>${label}</span><b>${v[key] || 0}</b></div>
          <div class="bar"><i style="width:${((v[key] || 0) / rated) * 100}%"></i></div></div>`).join("")}</div>`
          : `<p class="card empty">No portion ratings yet. They help you cook the right amount and waste less.</p>`}`;
    }

    async function viewProfile(screen) {
      vendor = await api.myVendor();
      if (state.tab !== "profile") return;
      drawStatus();
      screen.innerHTML = `
        <h1>My kitchen</h1>
        <form id="kitchen" class="card narrow" novalidate>
          <label>Business name<input name="name" required minlength="2" maxlength="60" value="${esc(vendor.name)}"></label>
          <label>Area<input name="area" maxlength="60" value="${esc(vendor.area)}"></label>
          <label>About your food<textarea name="about" rows="3" maxlength="300">${esc(vendor.about)}</textarea></label>
          <fieldset><legend>Cooking days</legend>${dayChecks(vendor.days)}</fieldset>
          ${limitSlider(vendor.daily_limit)}
          <p class="muted small">${esc(LM.KITCHENS[vendor.kitchen])}${vendor.hygiene != null ? ` · hygiene ${vendor.hygiene}/5` : ""}.
            To change these, contact the LunchMate team so they can be checked.</p>
          <button class="btn primary wide" type="submit">Save</button>
        </form>`;
      const form = screen.querySelector("#kitchen");
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (!form.reportValidity()) return;
        const f = new FormData(form);
        await LM.busy(form.querySelector("button[type=submit]"), async () => {
          await api.saveVendor({
            name: f.get("name"), area: f.get("area"), about: f.get("about"),
            days: f.getAll("days").map(Number), daily_limit: Number(f.get("daily_limit")),
          });
          vendor = await api.myVendor();
          LM.toast("Saved");
        });
      };
    }
  };
})();
