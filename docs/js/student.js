// The student screens: meals, boxes, weekly plan, friends group, orders, feedback and profile.
window.LM.startStudent = async function (root, api, me, logOut) {
  const LM = window.LM;
  const { esc, money } = LM;
  const web = document.body.classList.contains("web");   // the website has its own header and shop layout
  const state = {
    tab: "meals", cuisine: "All", vegan: false, basket: [], group: null, filters: new Set(), search: "",
    kitchens: new Set(), avoid: new Set(), day: 0, maxPrice: 0, sort: "best", kind: "All", vegOnly: false,
    diet: "vegetarian", topic: "cuisine", found: null, again: null,
  };
  let products = [];
  let points = [];
  let prefs = null;         // optional: budget, food preferences and usual order
  let vendors = [];         // local businesses cooking on LunchMate
  let ratings = [];         // how past portions went
  let closed = new Map();   // closed day -> reason

  const SHORT = { s1: "1", s12: "1–2", s23: "2–3" };
  const RATINGS = ["Poor", "Could be better", "OK", "Good", "Great"];
  const VERDICTS = [["too_much", "Too much"], ["right", "Just right"], ["not_enough", "Not enough"]];
  // quick ways to find a dish that suits you
  const FILTERS = [
    ["protein", "High protein", (p) => (p.protein_g || 0) >= 18],
    ["budget", "Under £5.50", (p) => p.price_pence < 550],
    ["jain", "Jain", (p) => p.jain],
    ["plain", "No onion or garlic", (p) => p.no_onion_garlic],
    ["eggfree", "Egg-free", (p) => !p.allergens.includes("eggs")],
    ["glutenfree", "Gluten-free", (p) => !p.allergens.includes("gluten")],
  ];
  const AVOID = [["gluten", "Gluten", ["gluten"]], ["milk", "Milk", ["milk"]], ["nuts", "Nuts", ["peanuts", "tree nuts"]],
    ["soya", "Soya", ["soya"]], ["sesame", "Sesame", ["sesame"]], ["mustard", "Mustard", ["mustard"]], ["eggs", "Eggs", ["eggs"]]];
  const SORTS = [["best", "Recommended"], ["low", "Price: low to high"], ["high", "Price: high to low"], ["protein", "Most protein"]];
  const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const KINDS = { "home cook": ["Home cook", "Home cooks"], "café": ["Café", "Cafés"], caterer: ["Caterer", "Caterers"] };
  const STAGES = ["", "preparing", "ready", "collected"];
  const STATUS = {
    received: ["Received", ""], planned: ["Planned", "warm"], done: ["Done", "good"], declined: ["Not possible", "bad"],
  };
  const TABS = [
    ["meals", "Meals", '<path d="M3 12h18a9 9 0 0 1-18 0zM9 8c-1-2 1-3 0-5M15 8c-1-2 1-3 0-5"/>'],
    ["kitchens", "Kitchens", '<path d="M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-5h4v5"/>'],
    ["boxes", "Boxes", '<path d="M3 8l9-4 9 4v9l-9 4-9-4zM3 8l9 4 9-4M12 12v9"/>'],
    ["weekly", "Weekly", '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>'],
    ["group", "Group", '<circle cx="9" cy="9" r="3.5"/><circle cx="17" cy="10" r="2.5"/><path d="M3 20c1-6 11-6 12 0M16 15c3 0 5 2 5 4"/>'],
    ["orders", "Orders", '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>'],
    ["feedback", "Feedback", '<path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5"/>'],
  ];

  const product = (id) => products.find((p) => p.id === id);
  const linePrice = (l) => LM.sizePrice(product(l.product_id).price_pence, l.size_id) * l.quantity;
  const subtotal = () => state.basket.reduce((t, l) => t + linePrice(l), 0);
  const lunchDays = () => LM.lunchDays().filter((d) => !closed.has(d));
  const budget = () => (prefs && prefs.weekly_budget_pence) || 0;
  const usual = () => prefs || {};
  // the last portion verdict nudges the suggested size up or down
  const lastRating = () => ratings[ratings.length - 1];
  const usualSize = () => LM.suggestSize(lastRating()) || usual().size_id || "s1";
  const vendorOf = (p) => vendors.find((v) => v.id === p.vendor_id);
  // once vendors exist, only dishes from approved ones are offered
  const listed = (p) => p.active && (!vendors.length || !p.vendor_id || Boolean(vendorOf(p) && vendorOf(p).status === "approved"));

  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const hasPhoto = (p) => (window.LUNCHMATE_PHOTOS || []).includes(p.id);
  const dishesOf = (v, kind) => products.filter((p) => p.vendor_id === v.id && listed(p) && (!kind || p.kind === kind));
  const openKitchens = () => vendors.filter((v) => v.status === "approved" && dishesOf(v).length);
  const kindName = (v) => (KINDS[v.kind] || [v.kind])[0];
  const cookDays = (v) => (v.days.length === 5 ? "Mon–Fri" : v.days.map((d) => DAY_NAMES[d - 1]).join(", "));

  const loadClosed = async () => { closed = new Map((await api.closedDays()).map((c) => [c.day, c.reason])); };

  ({ products, points, vendors } = await api.catalogue());
  ratings = await api.myRatings();
  prefs = await api.preferences();
  if (prefs && prefs.diet) { state.diet = prefs.diet; state.vegan = prefs.diet === "vegan"; }
  await loadClosed();
  await api.renew();
  renderShell();
  await show(state.tab);

  function renderShell() {
    const brand = `<span class="brand">${LM.logo}<span>LunchMate</span></span>`;
    const account = `<span class="row"><button class="profile-btn" data-profile aria-label="My profile">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-5.5 15-5.5 16 0"/></svg>
        ${esc(me.name.split(" ")[0])}</button>
      <button class="link" id="out">Log out</button></span>`;
    const tabs = `<nav class="tabbar" aria-label="Main">${TABS.filter(([id]) => web || id !== "kitchens").map(([id, label, icon]) =>
      `<button data-tab="${id}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label}</button>`).join("")}</nav>`;
    const content = `<main class="screen" id="screen"></main><div id="basket-bar"></div>`;
    root.innerHTML = web ? `<header class="webbar">${brand}${tabs}${account}</header>${content}`
      : `<header class="topbar">${brand}${account}</header>${content}${tabs}`;
    root.querySelector("#out").onclick = logOut;
    root.querySelector("[data-profile]").onclick = () => show("profile");
    root.querySelector(".tabbar").onclick = (e) => {
      const button = e.target.closest("[data-tab]");
      if (button) show(button.dataset.tab);
    };
  }

  async function show(tab) {
    const moved = tab !== state.tab;
    state.tab = tab;
    root.querySelectorAll(".tabbar button").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
      b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false");
    });
    root.querySelector("[data-profile]").classList.toggle("active", tab === "profile");
    const screen = root.querySelector("#screen");
    screen.onclick = null;
    screen.onchange = null;
    screen.oninput = null;
    screen.className = moved ? "screen enter" : "screen";
    if (moved) window.scrollTo(0, 0);
    drawBasketBar();
    const views = {
      kitchens: viewKitchens,
      meals: (s) => viewShop(s, "meal"), boxes: (s) => viewShop(s, "box"), weekly: viewWeekly,
      group: viewGroup, orders: viewOrders, feedback: viewFeedback, profile: viewProfile,
    };
    await LM.try(async () => {
      if (moved) await loadClosed();
      await views[tab](screen);
    });
  }

  // ---------------------------------------------------------------- allergies

  // Asked at checkout, when reserving a week and on the profile. Nothing is shared unless ticked.
  function allergyChoice(was = usual()) {
    return `<div class="chips">${LM.ALLERGENS.map((a) => `<label class="pick">
        <input type="checkbox" name="avoid" value="${a}" ${(was.avoid || []).includes(a) ? "checked" : ""}><span>${a}</span></label>`).join("")}</div>
      <label>Note for the kitchen (optional)<input name="note" maxlength="200" placeholder="For example: severe nut allergy"
        value="${esc(was.allergy_note || "")}"></label>
      <label class="check"><input type="checkbox" name="share" ${was.share_allergies ? "checked" : ""}>
        <span>Share my allergies with the kitchens cooking my orders</span></label>
      <p class="small" data-allergy-state></p>`;
  }

  function allergyFields(was = usual()) {
    const some = (was.avoid || []).length || was.allergy_note;
    return `<details class="allergy-box" ${some ? "open" : ""}>
      <summary>${some ? "Allergies" : "Any allergies? Tell the kitchen"}</summary>${allergyChoice(was)}</details>`;
  }

  function readAllergies(form) {
    const f = new FormData(form);
    return { avoid: f.getAll("avoid"), note: (f.get("note") || "").trim(), share: f.has("share") };
  }

  // says in plain words whether the kitchen will be told
  function showAllergyState(form) {
    const a = readAllergies(form);
    const some = a.avoid.length || a.note;
    const line = form.querySelector("[data-allergy-state]");
    line.textContent = !some ? "" : a.share ? "The kitchen will be told. It cannot promise there are no traces."
      : "The kitchen will not see this until you tick the box.";
    line.className = some && !a.share ? "small warn-text" : "small muted";
  }

  // saved before the order goes in, so it is there when the kitchen first sees the order
  async function keepAllergies(form) {
    const a = readAllergies(form);
    const was = usual();
    const same = a.note === (was.allergy_note || "") && a.share === Boolean(was.share_allergies)
      && a.avoid.join() === LM.ALLERGENS.filter((x) => (was.avoid || []).includes(x)).join();
    if (!same) {
      await api.saveAllergies(a);
      prefs = await api.preferences();
    }
    return a.share && (a.avoid.length || a.note) ? " · Allergies shared with the kitchen" : "";
  }

  // ---------------------------------------------------------------- budget

  function budgetBar(orders, monday) {
    const limit = budget();
    const spent = LM.weekSpend(orders, monday);
    const over = spent > limit;
    const week = monday === LM.mondayOf(LM.today()) ? "This week" : "Week of " + LM.date(monday);
    return `<div class="budget ${over ? "over" : ""}">
      <div class="row between tight"><span>${week}: ${money(spent)} of ${money(limit)}</span>
        <b>${over ? money(spent - limit) + " over" : money(limit - spent) + " left"}</b></div>
      <div class="bar"><i style="width:${Math.min(100, (spent / limit) * 100)}%"></i></div></div>`;
  }

  // A warning, never a block.
  function budgetWarning(orders, monday, extra) {
    if (!budget()) return "";
    const over = LM.weekSpend(orders, monday) + extra - budget();
    return over > 0 ? `<p class="note warn">This puts you ${money(over)} over your ${money(budget())} budget for the
      week of ${LM.date(monday)}. You can still order.</p>` : "";
  }

  // ---------------------------------------------------------------- meals and boxes

  function dishCard(p, i = 0) {
    const clashes = LM.clashes(p, prefs);
    return `<article class="card dish ${clashes.length ? "clash" : ""}" style="--i:${Math.min(i, 8)}">
      <button class="dish-media" data-info="${esc(p.id)}" aria-label="Details of ${esc(p.name)}">${LM.picture(p)}</button>
      <div class="dish-body">
        <h3>${esc(p.name)}</h3>
        <p class="dish-meta"><span class="diet ${p.diet}">${p.diet === "vegan" ? "Vegan" : "Vegetarian"}</span>
          ${esc(p.cuisine)}${p.cook_minutes ? ` · ${p.cook_minutes} min` : ""}</p>
        <p class="dish-desc">${esc(p.description)}</p>
        ${vendorOf(p) ? `<button class="vendor-line" data-vendor="${esc(p.vendor_id)}">${esc(vendorOf(p).name)} ·
          ${vendorOf(p).kitchen === "vegetarian" ? "veg kitchen" : "separate veg prep"}</button>` : ""}
        <p class="dish-allergens">${p.protein_g ? `<b>${p.protein_g} g protein</b> · ` : ""}${p.jain ? "Jain · "
          : p.no_onion_garlic ? "No onion or garlic · " : ""}${esc(LM.allergens(p.allergens))}</p>
        ${clashes.length ? `<p class="dish-warning">Not for you: ${esc(clashes.join(", "))}</p>` : ""}
      </div>
      <div class="dish-buy">
        <div class="sizes" role="radiogroup" aria-label="How many it serves"><span>Serves</span>${LM.SIZES.map((s) => `
          <label><input type="radio" name="size-${esc(p.id)}" value="${s.id}" ${s.id === usualSize() ? "checked" : ""}
            aria-label="${s.label}"><span>${SHORT[s.id]}</span></label>`).join("")}</div>
        <b class="price" data-price="${esc(p.id)}">${money(LM.sizePrice(p.price_pence, usualSize()))}</b>
        <button class="btn primary add" data-add="${esc(p.id)}" aria-label="Add ${esc(p.name)}">Add</button>
      </div>
    </article>`;
  }

  function tile(p, i = 0) {
    const clashes = LM.clashes(p, prefs);
    const v = vendorOf(p);
    return `<article class="card tile ${clashes.length ? "clash" : ""}" style="--i:${Math.min(i, 11)}">
      <button class="dish-media" data-info="${esc(p.id)}" aria-label="Details of ${esc(p.name)}">${LM.picture(p)}</button>
      <div class="tile-body">
        <h3><button class="tile-name" data-info="${esc(p.id)}">${esc(p.name)}</button></h3>
        ${v ? `<button class="vendor-line" data-vendor="${esc(p.vendor_id)}">${esc(v.name)}</button>` : ""}
        <p class="dish-meta"><span class="diet ${p.diet}">${p.diet === "vegan" ? "Vegan" : "Vegetarian"}</span>
          ${p.protein_g ? `${p.protein_g} g protein` : esc(p.cuisine)}</p>
        <p class="dish-allergens">${esc(LM.allergens(p.allergens))}</p>
        ${clashes.length ? `<p class="dish-warning">Not for you: ${esc(clashes.join(", "))}</p>` : ""}
      </div>
      <div class="tile-foot" data-foot="${esc(p.id)}">${tileFoot(p)}</div>
    </article>`;
  }

  function tileFoot(p) {
    return `<span class="from">from <b class="price">${money(p.price_pence)}</b></span>
      <button class="btn primary add" data-choose="${esc(p.id)}">Add</button>`;
  }

  // Pressing Add asks one thing: how many does it need to serve?
  function sizeChooser(p) {
    const clashes = LM.clashes(p, prefs);
    return `${clashes.length ? `<p class="dish-warning">Check first: ${esc(clashes.join(", "))}</p>` : ""}
      <span class="choose-label">How many does it serve?</span>
      <div class="choose">${LM.SIZES.map((s) => `<button class="${s.id === usualSize() ? "on" : ""}" data-add="${esc(p.id)}" data-size="${s.id}">
        <span>${SHORT[s.id]}</span><b>${money(LM.sizePrice(p.price_pence, s.id))}</b></button>`).join("")}</div>`;
  }

  function details(p) {
    const clashes = LM.clashes(p, prefs);
    LM.sheet(p.name, `
      <div class="sheet-photo">${LM.picture(p)}</div>
      <p>${esc(p.description)}</p>
      ${p.ingredients ? `<p class="small"><b>Ingredients:</b> ${esc(p.ingredients)}</p>` : ""}
      <p class="muted small">${esc(LM.allergens(p.allergens))}${p.protein_g ? ` · ${p.protein_g} g protein per serves-1` : ""}</p>
      ${vendorOf(p) ? `<p class="note">Cooked by <b>${esc(vendorOf(p).name)}</b>. ${esc(LM.KITCHENS[vendorOf(p).kitchen])}${
        vendorOf(p).hygiene != null ? `, hygiene rating ${vendorOf(p).hygiene}/5` : ""}.</p>` : ""}
      ${clashes.length ? `<p class="note warn">Not for you: ${esc(clashes.join(", "))}</p>` : ""}
      ${p.kind === "box" ? `<p class="small"><b>Method:</b> ${esc(p.steps)}</p>` : ""}
      <ul class="list">${LM.SIZES.map((s) => `<li class="row between"><span>${s.label}</span>
        <b>${money(LM.sizePrice(p.price_pence, s.id))}</b></li>`).join("")}</ul>`);
  }

  // ---------------------------------------------------------------- kitchens and cafés

  function clearFilters() {
    Object.assign(state, { cuisine: "All", vegan: false, search: "", day: 0, maxPrice: 0 });
    state.filters.clear();
    state.kitchens.clear();
    state.avoid.clear();
  }

  function openMenu(id) {
    clearFilters();
    state.kitchens.add(id);
    LM.closeSheet();
    show(state.tab === "boxes" ? "boxes" : "meals");
  }

  function vendorSheet(v) {
    const theirs = dishesOf(v);
    const body = LM.sheet(v.name, `
      <p class="muted small">${esc(kindName(v))}${v.area ? ` in ${esc(v.area)}` : ""}</p>
      <p>${esc(v.about)}</p>
      <p><span class="tag good">${esc(LM.KITCHENS[v.kitchen])}</span>
        ${v.hygiene != null ? `<span class="tag">Hygiene ${v.hygiene}/5</span>` : ""}
        <span class="tag">Cooks ${cookDays(v)}</span></p>
      <ul class="list">${theirs.map((p) => `<li class="row between"><span>${esc(p.name)}</span><b>${money(p.price_pence)}</b></li>`).join("")}</ul>
      <button class="btn primary wide" id="only">Show only their food</button>`);
    body.querySelector("#only").onclick = () => openMenu(v.id);
  }

  // A row of kitchens above the menu: one tap shows only their food.
  function kitchenStrip(kind) {
    const list = openKitchens().filter((v) => dishesOf(v, kind).length);
    if (!list.length) return "";
    return `<section class="strip" aria-label="Kitchens and cafés">
      <div class="strip-head"><h2>Kitchens and cafés</h2><button class="link" data-kitchens>See all ›</button></div>
      <div class="strip-row">${list.map((v) => {
        const dishes = dishesOf(v, kind);
        return `<button class="kitchen-pill ${state.kitchens.has(v.id) ? "on" : ""}" data-strip="${esc(v.id)}"
          aria-pressed="${state.kitchens.has(v.id)}">${LM.picture(dishes.find(hasPhoto) || dishes[0], true)}
          <span><b>${esc(v.name)}</b><small>${esc(kindName(v))} · ${kind === "meal"
            ? count(dishes.length, "dish", "dishes") : count(dishes.length, "kit", "kits")}</small></span></button>`;
      }).join("")}</div></section>`;
  }

  function kitchenCard(v, i) {
    const all = dishesOf(v);
    const meals = all.filter((p) => p.kind === "meal").length;
    const shots = [...all.filter(hasPhoto), ...all.filter((p) => !hasPhoto(p))].slice(0, 3);
    return `<article class="card kitchen" style="--i:${Math.min(i, 8)}">
      <div class="collage">${shots.map((p) => LM.picture(p)).join("")}</div>
      <div class="kitchen-body">
        <h3>${esc(v.name)}</h3>
        <p class="muted small">${esc(kindName(v))}${v.area ? ` · ${esc(v.area)}` : ""} · cooks ${cookDays(v)}</p>
        <p>${esc(v.about)}</p>
        <p><span class="tag good">${esc(LM.KITCHENS[v.kitchen])}</span>
          ${v.hygiene != null ? `<span class="tag">Hygiene ${v.hygiene}/5</span>` : ""}</p>
      </div>
      <div class="kitchen-foot">
        <span class="from">${count(meals, "dish", "dishes")}${all.length > meals ? `, ${count(all.length - meals, "kit", "kits")}` : ""}
          · from <b class="price">${money(Math.min(...all.map((p) => p.price_pence)))}</b></span>
        <button class="btn primary" data-menu="${esc(v.id)}">See menu</button>
      </div>
    </article>`;
  }

  function viewKitchens(screen) {
    const all = openKitchens();
    const kinds = ["All", ...new Set(all.map((v) => v.kind))];
    if (!kinds.includes(state.kind)) state.kind = "All";
    const list = all.filter((v) => (state.kind === "All" || v.kind === state.kind)
      && (!state.vegOnly || v.kitchen === "vegetarian"));
    screen.innerHTML = `
      ${web ? "" : `<button class="link" data-back>‹ Back to meals</button>`}
      <div class="screen-head"><h1>Kitchens and cafés</h1>
        <p class="muted small">Local businesses cooking vegetarian and vegan lunches. You collect from a campus pickup point.</p></div>
      <div class="cuisine-bar">${kinds.map((k) => `<button class="chip ${k === state.kind ? "on" : ""}" data-kind="${esc(k)}">${
          k === "All" ? "All" : esc((KINDS[k] || [k, k])[1])}</button>`).join("")}
        <button class="chip ${state.vegOnly ? "on" : ""}" data-veg-only aria-pressed="${state.vegOnly}">Meat-free kitchens only</button></div>
      <div class="kitchen-grid">${list.map(kitchenCard).join("") || `<p class="empty">No kitchens match.</p>`}</div>
      <p class="muted small">Do you sell food? <a href="../partners.html">Join LunchMate as a vendor</a></p>`;
    screen.onclick = (e) => {
      if (e.target.closest("[data-back]")) return show("meals");
      const kind = e.target.closest("[data-kind]");
      if (kind) { state.kind = kind.dataset.kind; return show("kitchens"); }
      if (e.target.closest("[data-veg-only]")) { state.vegOnly = !state.vegOnly; return show("kitchens"); }
      const menu = e.target.closest("[data-menu]");
      return menu ? openMenu(menu.dataset.menu) : undefined;
    };
  }

  // ---------------------------------------------------------------- the menu

  async function viewShop(screen, kind) {
    const orders = budget() ? await api.myOrders() : [];
    if (state.tab !== (kind === "meal" ? "meals" : "boxes")) return;
    const favourites = usual().cuisines || [];
    const liked = (c) => favourites.includes(c);
    const mine = products.filter((p) => listed(p) && p.kind === kind);
    const cuisines = ["All", ...new Set(mine.map((p) => p.cuisine))].sort((a, b) => (b === "All") - (a === "All")
      || liked(b) - liked(a) || (b === "Indian") - (a === "Indian") || a.localeCompare(b));
    if (!cuisines.includes(state.cuisine)) state.cuisine = "All";
    // the price slider runs from the cheapest to the dearest thing on this page
    const lowest = Math.ceil(Math.min(...mine.map((p) => p.price_pence)) / 10) * 10;
    const highest = Math.ceil(Math.max(...mine.map((p) => p.price_pence)) / 10) * 10;
    if (state.maxPrice && (state.maxPrice >= highest || state.maxPrice < lowest)) state.maxPrice = 0;

    const matches = (p) => {
      const words = state.search.trim().toLowerCase();
      const v = vendorOf(p);
      return (state.cuisine === "All" || p.cuisine === state.cuisine)
        && (!state.vegan || p.diet === "vegan")
        && (!state.kitchens.size || state.kitchens.has(p.vendor_id))
        && FILTERS.every(([id, , fits]) => !state.filters.has(id) || fits(p))
        && AVOID.every(([id, , names]) => !state.avoid.has(id) || !names.some((a) => p.allergens.includes(a)))
        && (!state.day || !v || v.days.includes(state.day))
        && (!state.maxPrice || p.price_pence <= state.maxPrice)
        && (!words || [p.name, p.cuisine, p.description, v && v.name].some((t) => (t || "").toLowerCase().includes(words)));
    };
    const order = {
      best: (a, b) => liked(b.cuisine) - liked(a.cuisine),
      low: (a, b) => a.price_pence - b.price_pence,
      high: (a, b) => b.price_pence - a.price_pence,
      protein: (a, b) => (b.protein_g || 0) - (a.protein_g || 0),
    };
    // anything that clashes with your food preferences goes last
    const found = () => mine.filter(matches).sort((a, b) =>
      (LM.clashes(a, prefs).length > 0) - (LM.clashes(b, prefs).length > 0) || order[state.sort](a, b));

    const days = lunchDays();
    const soon = LM.lunchDays().filter((d) => closed.has(d));
    const title = kind === "meal" ? "Choose your lunch" : "Cook their dish at home";
    // the pitch heads both menus, on the website and the phone
    const banner = `<div class="pitch"><p>${esc(LM.PITCH)}</p>
      <ul><li>Every ingredient listed</li><li>Local kitchens</li><li>Order the day before, collect on campus</li></ul></div>`;
    const notes = `
      ${soon.length ? `<p class="note">Closed ${soon.map((d) => LM.date(d)
        + (closed.get(d) ? ` (${esc(closed.get(d))})` : "")).join(", ")}</p>` : ""}
      ${state.group ? `<p class="note">Ordering with group <b>${esc(state.group.code)}</b> for
        ${LM.date(state.group.date)} at ${esc(state.group.slot)}.
        <button class="link" data-leave>Order on my own instead</button></p>` : ""}
      ${kind === "meal" && lastRating() && lastRating().verdict !== "right" ? `<p class="note">Your last portion was
        ${lastRating().verdict === "too_much" ? "too much" : "not enough"}, so we have picked ${LM.sizeLabel(usualSize())} for you.</p>` : ""}
      ${budget() && days.length ? budgetBar(orders, LM.mondayOf(state.group ? state.group.date : days[0])) : ""}`;
    const credits = `<p class="muted small">Photos are for illustration. <a href="../credits.html">Photo credits</a></p>`;
    const empty = `<p class="empty">Nothing matches all of those. <button class="link" data-clear>Clear the filters</button></p>`;
    const cuisineChips = cuisines.map((c) => `<button class="chip ${c === state.cuisine ? "on" : ""}" data-cuisine="${esc(c)}">${
      liked(c) ? "★ " : ""}${esc(c)}</button>`).join("");

    // every filter that is on, each with its own way off
    const activeChips = () => [
      state.cuisine !== "All" && ["cuisine", state.cuisine],
      state.vegan && ["vegan", "Vegan only"],
      ...FILTERS.filter(([id]) => state.filters.has(id)).map(([id, label]) => [`filter:${id}`, label]),
      ...AVOID.filter(([id]) => state.avoid.has(id)).map(([id, label]) => [`avoid:${id}`, `No ${label.toLowerCase()}`]),
      ...vendors.filter((v) => state.kitchens.has(v.id)).map((v) => [`kitchen:${v.id}`, v.name]),
      state.day && ["day", `Cooked on ${DAY_NAMES[state.day - 1]}`],
      state.maxPrice && ["price", `Up to ${money(state.maxPrice)}`],
      state.search && ["search", `“${state.search}”`],
    ].filter(Boolean);
    function drop(key) {
      const [name, id] = key.split(":");
      if (name === "cuisine") state.cuisine = "All";
      else if (name === "vegan") state.vegan = false;
      else if (name === "filter") state.filters.delete(id);
      else if (name === "avoid") state.avoid.delete(id);
      else if (name === "kitchen") state.kitchens.delete(id);
      else if (name === "day") state.day = 0;
      else if (name === "price") state.maxPrice = 0;
      else state.search = "";
    }

    // website: the page stays put and only the controls and the dishes change
    function sync() {
      const mark = (selector, isOn) => screen.querySelectorAll(selector).forEach((el) => {
        const on = isOn(el);
        if (el.type === "checkbox") { el.checked = on; return; }
        el.classList.toggle("on", on);
        el.setAttribute("aria-pressed", on);
      });
      mark("[data-cuisine]", (el) => el.dataset.cuisine === state.cuisine);
      mark("[data-vegan-box]", () => state.vegan);
      mark("[data-box]", (el) => state.filters.has(el.dataset.box));
      mark("[data-kitchen-box]", (el) => state.kitchens.has(el.dataset.kitchenBox));
      mark("[data-strip]", (el) => state.kitchens.has(el.dataset.strip));
      mark("[data-avoid]", (el) => state.avoid.has(el.dataset.avoid));
      mark("[data-day]", (el) => Number(el.dataset.day) === state.day);
      const price = screen.querySelector("#price");
      price.value = state.maxPrice || highest;
      screen.querySelector("#price-label").textContent = state.maxPrice ? `Up to ${money(state.maxPrice)}` : "Any price";
      const search = screen.querySelector("#search");
      if (search.value !== state.search) search.value = state.search;
    }
    function drawGrid(animate) {
      const list = found();
      screen.querySelector("#count").textContent = `${kind === "meal" ? count(list.length, "dish", "dishes")
        : count(list.length, "kit", "kits")} · order by the end of the day before`;
      const chips = activeChips();
      screen.querySelector("#active").innerHTML = chips.length ? chips.map(([key, label]) =>
        `<button class="active-chip" data-drop="${esc(key)}" aria-label="Remove filter ${esc(label)}">${esc(label)}
          <span aria-hidden="true">×</span></button>`).join("") + `<button class="link" data-clear>Clear all</button>` : "";
      const grid = screen.querySelector("#grid");
      grid.classList.toggle("still", !animate);   // no replay while you type or drag
      grid.innerHTML = list.length ? list.map(tile).join("") : empty;
    }
    const refresh = () => {
      if (!web) return show(state.tab);
      sync();
      return drawGrid(true);
    };

    if (web) {
      const check = (attribute, label, extra = "") => `<label class="check"><input type="checkbox" ${attribute}>
        <span>${label}</span>${extra}</label>`;
      const group = (heading, inside) => `<details class="rail-group" open><summary>${heading}</summary>${inside}</details>`;
      screen.classList.add("shop");
      screen.innerHTML = `
        <aside class="rail" aria-label="Filters">
          ${group("Price", `<output id="price-label"></output>
            <input type="range" id="price" min="${lowest}" max="${highest}" step="10" aria-label="Highest price">`)}
          ${group("Kitchen", openKitchens().filter((v) => dishesOf(v, kind).length).map((v) =>
            check(`data-kitchen-box="${esc(v.id)}"`, esc(v.name), `<small>${dishesOf(v, kind).length}</small>`)).join(""))}
          ${group("Diet", check("data-vegan-box", "Vegan only")
            + FILTERS.filter(([id]) => ["protein", "jain", "plain"].includes(id))
              .map(([id, label]) => check(`data-box="${id}"`, label)).join(""))}
          ${group("Free from", `<div class="minis">${AVOID.map(([id, label]) =>
            `<button class="mini" data-avoid="${id}">${label}</button>`).join("")}</div>`)}
          ${openKitchens().some((v) => v.days.length < 5) ? group("Cooked on", `<div class="minis">${DAY_NAMES.map((d, i) =>
            `<button class="mini" data-day="${i + 1}">${d}</button>`).join("")}</div>`) : ""}
          ${!prefs ? `<p class="small muted">Set a budget and food preferences in
            <button class="link" data-setup>My profile</button>.</p>` : ""}
        </aside>
        <section class="results">
          ${banner}
          <div class="results-head">
            <div><h1>${title}</h1><p class="muted small" id="count"></p></div>
            <div class="results-tools">
              <input type="search" id="search" placeholder="Search dishes or kitchens" aria-label="Search dishes or kitchens">
              <select id="sort" aria-label="Sort by">${LM.options(SORTS, state.sort)}</select>
            </div>
          </div>
          ${notes}
          <div id="notify"></div>
          ${kitchenStrip(kind)}
          <div class="cuisine-bar">${cuisineChips}</div>
          <div class="active-filters" id="active"></div>
          <div class="menu-grid" id="grid"></div>
          ${credits}
        </section>`;
      sync();
      drawGrid(true);
      screen.oninput = (e) => {
        if (e.target.id === "search") state.search = e.target.value;
        else if (e.target.id === "price") state.maxPrice = Number(e.target.value) >= highest ? 0 : Number(e.target.value);
        else return;
        sync();
        drawGrid(false);
      };
    } else {
      const list = found();
      screen.innerHTML = `
        ${banner}
        <div class="screen-head"><h1>${title}</h1></div>
        ${notes}
        <div id="notify"></div>
        ${!prefs && kind === "meal" ? `<p class="note">Set a weekly budget and food preferences in
          <button class="link" data-setup>My profile</button>.</p>` : ""}
        ${kitchenStrip(kind)}
        <div class="chips scroll filters"><button class="chip vegan-chip ${state.vegan ? "on" : ""}" data-vegan
            aria-pressed="${state.vegan}">Vegan only</button>${cuisineChips}
        </div>
        <div class="chips scroll diet-filters">${FILTERS.map(([id, label]) =>
          `<button class="chip ${state.filters.has(id) ? "on" : ""}" data-filter="${id}" aria-pressed="${state.filters.has(id)}">${label}</button>`).join("")}
        </div>
        ${list.length ? list.map(dishCard).join("") : empty}
        ${credits}`;
    }
    LM.push.card(screen.querySelector("#notify"), api, { onlyIfOff: true });

    const size = (id) => screen.querySelector(`input[name="size-${id}"]:checked`).value;
    screen.onchange = (e) => {
      if (e.target.id === "sort") { state.sort = e.target.value; return drawGrid(true); }
      if (e.target.matches("[data-vegan-box]")) { state.vegan = e.target.checked; return refresh(); }
      if (e.target.matches("[data-box]")) {
        if (e.target.checked) state.filters.add(e.target.dataset.box); else state.filters.delete(e.target.dataset.box);
        return refresh();
      }
      if (e.target.matches("[data-kitchen-box]")) {
        const id = e.target.dataset.kitchenBox;
        if (e.target.checked) state.kitchens.add(id); else state.kitchens.delete(id);
        return refresh();
      }
      if (!(e.target.name || "").startsWith("size-")) return undefined;
      const id = e.target.name.slice(5);
      screen.querySelector(`[data-price="${id}"]`).textContent = money(LM.sizePrice(product(id).price_pence, e.target.value));
      return undefined;
    };
    const closeChoosers = () => screen.querySelectorAll(".tile-foot.open").forEach((foot) => {
      foot.classList.remove("open");
      foot.innerHTML = tileFoot(product(foot.dataset.foot));
    });
    screen.onclick = (e) => {
      const cuisine = e.target.closest("[data-cuisine]");
      if (cuisine) { state.cuisine = cuisine.dataset.cuisine; return refresh(); }
      if (e.target.closest("[data-vegan]")) { state.vegan = !state.vegan; return refresh(); }
      if (e.target.closest("[data-leave]")) { state.group = null; return show(state.tab); }
      if (e.target.closest("[data-setup]")) return show("profile");
      if (e.target.closest("[data-kitchens]")) return show("kitchens");
      const strip = e.target.closest("[data-strip]");
      if (strip) {
        const id = strip.dataset.strip;
        const alone = state.kitchens.size === 1 && state.kitchens.has(id);
        state.kitchens.clear();
        if (!alone) state.kitchens.add(id);
        return refresh();
      }
      const filter = e.target.closest("[data-filter]");
      if (filter) {
        const id = filter.dataset.filter;
        if (!state.filters.delete(id)) state.filters.add(id);
        return refresh();
      }
      const avoid = e.target.closest("[data-avoid]");
      if (avoid) {
        const id = avoid.dataset.avoid;
        if (!state.avoid.delete(id)) state.avoid.add(id);
        return refresh();
      }
      const day = e.target.closest("[data-day]");
      if (day) {
        state.day = state.day === Number(day.dataset.day) ? 0 : Number(day.dataset.day);
        return refresh();
      }
      const chip = e.target.closest("[data-drop]");
      if (chip) { drop(chip.dataset.drop); return refresh(); }
      if (e.target.closest("[data-clear]")) { clearFilters(); return refresh(); }
      const who = e.target.closest("[data-vendor]");
      if (who) return vendorSheet(vendors.find((v) => v.id === who.dataset.vendor));
      const info = e.target.closest("[data-info]");
      if (info) return details(product(info.dataset.info));
      const choose = e.target.closest("[data-choose]");
      if (choose) {
        closeChoosers();
        const foot = screen.querySelector(`[data-foot="${choose.dataset.choose}"]`);
        foot.classList.add("open");
        foot.innerHTML = sizeChooser(product(choose.dataset.choose));
        return undefined;
      }
      const add = e.target.closest("[data-add]");
      if (!add) return closeChoosers();
      if (add.dataset.size) {   // website: the size buttons, with any warning shown above them
        const id = add.dataset.add;
        const chosen = add.dataset.size;
        const picture = add.closest(".tile").querySelector(".dish-photo");
        closeChoosers();
        return addToBasket(id, chosen) && fly(picture);
      }
      const clashes = LM.clashes(product(add.dataset.add), prefs);
      if (clashes.length && !add.dataset.sure) {
        add.dataset.sure = "1";
        add.textContent = "Add anyway";
        return LM.toast(`Check first: ${clashes.join(", ")}`, true);
      }
      const picture = add.closest(".card").querySelector(".dish-photo");
      return addToBasket(add.dataset.add, size(add.dataset.add)) && fly(picture);
    };
  }

  // the dish's photo drops into the basket
  function fly(picture) {
    const target = root.querySelector("#basket-bar button");
    if (!picture || !target || !picture.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const from = picture.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const copy = picture.cloneNode(true);
    copy.classList.add("flying");
    Object.assign(copy.style, { left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px" });
    document.body.appendChild(copy);
    copy.animate([{ transform: "none", opacity: 1 }, {
      transform: `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top - from.top - from.height / 2}px) scale(0.08)`,
      opacity: 0.5,
    }], { duration: 600, easing: "cubic-bezier(0.5, -0.1, 0.7, 1)", fill: "forwards" });
    setTimeout(() => copy.remove(), 620);
  }

  function addLine(productId, sizeId, quantity) {
    const same = state.basket.find((l) => l.product_id === productId && l.size_id === sizeId);
    if (same) {
      if (same.quantity >= 10) return false;
      same.quantity = Math.min(10, same.quantity + quantity);
    } else if (state.basket.length >= 10) {
      return false;
    } else {
      state.basket.push({ product_id: productId, size_id: sizeId, quantity });
    }
    return true;
  }

  function addToBasket(productId, sizeId) {
    if (!addLine(productId, sizeId, 1)) { LM.toast("That is the most your basket can hold", true); return false; }
    LM.toast(`Added ${product(productId).name}`);
    drawBasketBar();
    return true;
  }

  function drawBasketBar() {
    const bar = root.querySelector("#basket-bar");
    const items = state.basket.reduce((t, l) => t + l.quantity, 0);
    const visible = items && ["meals", "boxes", "kitchens"].includes(state.tab);
    const before = bar.firstElementChild && bar.firstElementChild.dataset.count;
    const motion = !before ? "appear" : before !== String(items) ? "bump" : "";
    root.classList.toggle("has-basket", Boolean(visible));
    bar.innerHTML = visible ? `<button class="btn primary wide basket-button ${motion}" data-count="${items}">
      <span>${items} item${items > 1 ? "s" : ""} · ${money(subtotal())}</span><span>View basket ›</span></button>` : "";
    if (visible) bar.firstElementChild.onclick = () => LM.try(checkout);
  }

  async function checkout() {
    const group = state.group;
    const orders = budget() ? await api.myOrders() : [];
    await loadClosed();
    const days = lunchDays();
    // anything typed here survives removing a line from the basket
    const draft = state.allergyDraft;
    const told = draft ? { avoid: draft.avoid, allergy_note: draft.note, share_allergies: draft.share } : usual();
    const body = LM.sheet("Your basket", `
      <ul class="list">${state.basket.map((l, i) => `<li class="row between">
        <span>${l.quantity} × ${esc(product(l.product_id).name)}<br>
          <span class="muted small">${LM.sizeLabel(l.size_id)}</span></span>
        <span class="row tight">${money(linePrice(l))}
          <button class="icon-btn" data-remove="${i}" aria-label="Remove ${esc(product(l.product_id).name)}">&times;</button></span>
      </li>`).join("")}</ul>
      <div id="clash"></div>
      <form id="checkout" novalidate>
        ${group ? `<p class="note">Group <b>${esc(group.code)}</b>: ${LM.date(group.date)} at ${esc(group.slot)},
          ${group.handover === "pickup" ? esc(group.point) : "delivered to " + esc(group.address)}.</p>`
          : `<label>Day<select name="date">${LM.options(days.map((d) => [d, LM.date(d)]), days[0])}</select></label>
             ${LM.handoverFields(points, usual())}`}
        ${allergyFields(told)}
        <div id="totals"></div>
        <p class="muted small">Demo checkout: no card details and no real payment.</p>
        <button class="btn primary wide" type="submit" ${group || days.length ? "" : "disabled"}>Place order</button>
      </form>`);
    const form = body.querySelector("#checkout");

    function totals() {
      const chosen = readAllergies(form);
      const clashing = state.basket.map((l) => [product(l.product_id),
        LM.clashes(product(l.product_id), { ...usual(), avoid: chosen.avoid })]).filter(([, why]) => why.length);
      body.querySelector("#clash").innerHTML = clashing.length ? `<p class="note warn">${clashing.map(([p, why]) =>
        `<b>${esc(p.name)}</b>: ${esc(why.join(", "))}`).join("<br>")}</p>` : "";
      const date = group ? group.date : new FormData(form).get("date");
      const percent = group ? LM.groupPercent(group.people + 1) : 0;
      const off = Math.round((subtotal() * percent) / 100);
      const total = subtotal() - off;
      body.querySelector("#totals").innerHTML = `
        ${off ? `<p class="row between"><span>Group discount ${percent}%</span><span>-${money(off)}</span></p>` : ""}
        <p class="total"><span>Total</span><b>${money(total)}</b></p>
        ${date ? budgetWarning(orders, LM.mondayOf(date), total) : `<p class="note">No days are open to order right now.</p>`}
        ${group ? `<p class="muted small">The final discount depends on how many friends are in when the group
          closes at the end of ${LM.date(LM.cutoff("single", group.date))}.</p>`
          : date ? `<p class="muted small">You can cancel until the end of ${LM.date(LM.cutoff("single", date))}.</p>` : ""}`;
    }
    if (!group) LM.wireHandover(form, totals);
    form.addEventListener("input", () => {
      state.allergyDraft = readAllergies(form);
      showAllergyState(form);
      totals();
    });
    showAllergyState(form);
    totals();

    body.onclick = (e) => {
      const remove = e.target.closest("[data-remove]");
      if (!remove) return;
      state.basket.splice(Number(remove.dataset.remove), 1);
      drawBasketBar();
      if (state.basket.length) LM.try(checkout); else LM.closeSheet();
    };

    form.onsubmit = async (e) => {
      e.preventDefault();
      await LM.busy(form.querySelector("button[type=submit]"), async () => {
        const order = group ? { group_code: group.code }
          : { date: new FormData(form).get("date"), ...LM.readHandover(form) };
        const shared = await keepAllergies(form);
        const result = await api.placeOrder({ ...order, items: state.basket });
        state.allergyDraft = null;
        state.basket = [];
        state.group = null;
        drawBasketBar();
        done("Order placed", `Reference ${result.reference} · ${money(result.total_pence)}${shared}`);
      });
    };
  }

  function done(title, detail) {
    const body = LM.sheet(title, `<div class="success"><div class="tick">✓</div>
      <p>${esc(detail)}</p><button class="btn primary" id="see">See my orders</button></div>`);
    body.querySelector("#see").onclick = () => { LM.closeSheet(); show("orders"); };
  }

  // ---------------------------------------------------------------- weekly plan

  async function viewWeekly(screen) {
    const [subscription, orders] = await Promise.all([api.mySubscription(), api.myOrders()]);
    if (state.tab !== "weekly") return;
    const shut = new Set(closed.keys());
    const weeks = LM.openWeeks().filter((w) => LM.openDays(w, shut) > 0);
    if (subscription) state.diet = subscription.diet;
    const again = state.again;
    state.again = null;
    if (again && !subscription) state.diet = again.diet;

    let current = "";
    if (subscription) {
      const mine = orders.filter((o) => o.subscription_id === subscription.id).map((o) => o.for_date);
      const next = mine.length ? LM.addDays(mine[mine.length - 1], 7) : null;
      current = `<article class="card highlight">
        <p class="eyebrow">Your subscription</p>
        <h3>${subscription.diet === "vegan" ? "Vegan" : "Vegetarian"} set menu · ${LM.sizeLabel(subscription.size_id)}</h3>
        <p class="small">Renews every week at ${esc(subscription.slot)} until you stop it.</p>
        ${next ? `<p class="muted small">The week of ${LM.date(next)} is added after
          ${LM.date(LM.cutoff("week", next))}. Stop by the end of that day if you do not want it.</p>` : ""}
        <button class="btn danger" data-stop>Stop subscription</button>
      </article>`;
    }

    const weekLabel = (w) => {
      const open = LM.openDays(w, shut);
      return LM.date(w) + (open < 5 ? ` · ${open} days (closures)` : "");
    };
    screen.innerHTML = `
      <div class="screen-head"><h1>Weekly set menu</h1>
        <p class="muted small">Five lunches from ${money(LM.WEEK_PRICE)}. Choose 3 days before the week starts.</p></div>
      ${current}
      <form id="plan" class="split wide-left" novalidate>
        <div>
        <div class="fields">
        <label>Week starting<select name="week">${LM.options(weeks.map((w) => [w, weekLabel(w)]), weeks[0])}</select></label>
        <fieldset class="half"><legend>Diet</legend>
          ${LM.picks("diet", [["vegetarian", "Vegetarian"], ["vegan", "Vegan"]], state.diet)}</fieldset>
        </div>
        <div id="menu"></div>
        </div>
        <div class="card side">
        ${LM.slider("size_id", LM.SIZES.map((s) => [s.id, `${s.label} · ${money(LM.weekPrice(s.id))} a week`, SHORT[s.id]]),
          again ? again.size_id : usualSize(), "Size")}
        ${LM.handoverFields(points, usual())}
        <label class="check"><input type="checkbox" name="repeat" ${subscription ? "disabled" : "checked"}>
          <span>Renew every week until I stop${subscription ? " (you already have a subscription)" : ""}</span></label>
        ${allergyFields()}
        <div id="week-total"></div>
        <p class="muted small">Demo checkout: no card details and no real payment.</p>
        <button class="btn primary wide" type="submit" ${weeks.length ? "" : "disabled"}>Reserve this week</button>
        </div>
      </form>`;

    const form = screen.querySelector("#plan");
    let latest = 0;
    async function refresh() {
      const f = new FormData(form);
      const week = f.get("week");
      if (!week) {
        screen.querySelector("#menu").innerHTML = `<p class="note">No weeks are open to reserve right now.</p>`;
        return;
      }
      state.diet = f.get("diet");
      const open = LM.openDays(week, shut);
      const price = LM.weekPrice(f.get("size_id"), open);
      screen.querySelector("#week-total").innerHTML = `
        ${open < 5 ? `<p class="note">Closed for ${5 - open} day${open < 4 ? "s" : ""}, so you pay for ${open}.</p>` : ""}
        <p class="total"><span>This week</span><b>${money(price)}</b></p>
        ${budgetWarning(orders, week, price)}
        <p class="muted small">Choose or cancel by the end of ${LM.date(LM.cutoff("week", week))}.</p>`;
      const ticket = ++latest;
      const menu = await api.weekMenu(week, state.diet);
      if (ticket !== latest || !screen.querySelector("#menu")) return;
      const clashDays = menu.filter((p, i) => !shut.has(LM.addDays(week, i)) && LM.clashes(p, prefs).length).length;
      screen.querySelector("#menu").innerHTML = menu.length === 5 ? `
        ${clashDays ? `<p class="note warn">${clashDays} day${clashDays > 1 ? "s" : ""} this week
          ${clashDays > 1 ? "have" : "has"} something you avoid.</p>` : ""}
        <ul class="list card">${menu.map((p, i) => {
          const day = LM.addDays(week, i);
          const why = LM.clashes(p, prefs);
          return `<li class="menu-day ${shut.has(day) ? "shut" : ""}">${LM.picture(p, true)}<span>
            <b>${LM.date(day)}</b> · ${shut.has(day) ? "Closed" : esc(p.name)}<br>
            <span class="muted small">${shut.has(day) ? esc(closed.get(day) || "No lunch this day")
              : `${vendorOf(p) ? esc(vendorOf(p).name) + " · " : ""}${esc(p.cuisine)} · ${esc(LM.allergens(p.allergens))}`}</span>
            ${why.length && !shut.has(day) ? `<span class="dish-warning">Not for you: ${esc(why.join(", "))}</span>` : ""}</span></li>`;
        }).join("")}</ul>`
        : `<p class="note">The menu for this week is not published yet.</p>`;
    }
    LM.wireHandover(form, () => LM.try(refresh));
    form.addEventListener("input", () => showAllergyState(form));
    showAllergyState(form);
    await refresh();

    screen.onclick = async (e) => {
      const stop = e.target.closest("[data-stop]");
      if (stop && LM.confirmTap(stop)) {
        await LM.busy(stop, async () => {
          await api.stopSubscription();
          LM.toast("Subscription stopped. Weeks already reserved are in Orders.");
          await show("weekly");
        });
      }
    };

    form.onsubmit = async (e) => {
      e.preventDefault();
      await LM.busy(form.querySelector("button[type=submit]"), async () => {
        const f = new FormData(form);
        const shared = await keepAllergies(form);
        const reference = await api.subscribe({
          week: f.get("week"), diet: f.get("diet"), size_id: f.get("size_id"),
          repeat: f.get("repeat") === "on", ...LM.readHandover(form),
        });
        done("Week reserved", `Week of ${LM.date(f.get("week"))} · reference ${reference}${shared}`);
        await show("weekly");
      });
    };
  }

  // ---------------------------------------------------------------- friends group

  function discountLine(g) {
    const now = g.percent ? `${g.percent}% off for everyone` : "No discount yet";
    if (g.people >= 5) return now;
    const target = g.people >= 3 ? 5 : 3;
    return `${now}. ${target - g.people} more for ${LM.groupPercent(target)}% off`;
  }

  function groupCard(g) {
    const open = g.open && !closed.has(g.date);
    return `<article class="card">
      <div class="row between"><h3 class="code">${esc(g.code)}</h3>
        <button class="btn" data-copy="${esc(g.code)}">Copy code</button></div>
      <p class="small">${LM.date(g.date)} at ${esc(g.slot)} ·
        ${g.handover === "pickup" ? esc(g.point) : "Delivery to " + esc(g.address)} · started by ${esc(g.host)}</p>
      <p><span class="tag warm">${esc(discountLine(g))}</span></p>
      <ul class="list">${g.members.length ? g.members.map((m) => `<li class="small"><b>${esc(m.name)}${m.me ? " (you)" : ""}</b>:
        ${esc(m.items)}</li>`).join("") : `<li class="muted small">No meals added yet</li>`}</ul>
      ${g.joined ? `<p class="muted small">You're in. To change your meal, cancel it in Orders and add it again.</p>`
        : open ? `<button class="btn primary wide" data-join="${esc(g.code)}">Add my meal</button>`
          : `<p class="muted small">This group has closed.</p>`}
    </article>`;
  }

  async function viewGroup(screen) {
    const groups = await api.myGroups();
    if (state.tab !== "group") return;
    if (state.found) state.found = await LM.try(() => api.groupSummary(state.found.code)) || null;
    const days = lunchDays();
    const shown = [...groups];
    if (state.found && !shown.some((g) => g.code === state.found.code)) shown.unshift(state.found);

    screen.innerHTML = `
      <div class="screen-head"><h1>Order with friends</h1>
        <p class="muted small">Pay your own, collect together. 3-4 people get 5% off, 5 or more 10%.</p></div>
      <div class="split">
      <div>
      <form id="join" class="card" novalidate>
        <h3>Join your friends</h3>
        <label>Group code<input name="code" required maxlength="8" autocapitalize="characters" autocomplete="off"></label>
        <button class="btn primary wide" type="submit">Find group</button>
      </form>
      <details class="card"><summary><b>Start a new group</b></summary>
        <form id="start" novalidate>
          <label>Day<select name="date">${LM.options(days.map((d) => [d, LM.date(d)]), days[0])}</select></label>
          ${LM.handoverFields(points, usual())}
          <button class="btn primary wide" type="submit">Create group code</button>
        </form>
      </details>
      </div>
      <div>${shown.length ? shown.map(groupCard).join("")
        : `<p class="card empty">Groups you start or join show here.</p>`}</div>
      </div>`;

    const join = screen.querySelector("#join");
    join.onsubmit = async (e) => {
      e.preventDefault();
      if (!join.reportValidity()) return;
      await LM.busy(join.querySelector("button"), async () => {
        state.found = await api.groupSummary(new FormData(join).get("code"));
        await show("group");
      });
    };
    const start = screen.querySelector("#start");
    LM.wireHandover(start);
    start.onsubmit = async (e) => {
      e.preventDefault();
      await LM.busy(start.querySelector("button[type=submit]"), async () => {
        const code = await api.createGroup({ date: new FormData(start).get("date"), ...LM.readHandover(start) });
        state.found = await api.groupSummary(code);
        LM.toast(`Group ${code} created. Share the code, then add your meal.`);
        await show("group");
        window.scrollTo(0, 0);
      });
    };

    screen.onclick = async (e) => {
      const copy = e.target.closest("[data-copy]");
      if (copy) {
        try {
          await navigator.clipboard.writeText(copy.dataset.copy);
          LM.toast("Code copied");
        } catch (error) { LM.toast(`Share this code: ${copy.dataset.copy}`); }
      }
      const add = e.target.closest("[data-join]");
      if (add) {
        await LM.try(async () => {
          state.group = await api.groupSummary(add.dataset.join);
          await show("meals");
        });
      }
    };
  }

  // ---------------------------------------------------------------- orders

  function stepper(stage, handover) {
    const at = STAGES.indexOf(stage || "");
    return `<ol class="steps" aria-label="Order status: ${LM.stageLabel(stage, handover)}">${STAGES.map((s, i) =>
      `<li class="${i <= at ? "done" : ""}">${LM.stageLabel(s, handover)}</li>`).join("")}</ol>`;
  }

  function orderCard(o, upcoming) {
    const week = o.type === "week";
    const progress = o.progress || {};
    return `<article class="card">
      <div class="row between"><h3>${week ? "Week of " + LM.date(o.for_date) : LM.date(o.for_date)} · ${esc(o.slot)}</h3>
        ${o.status === "cancelled" ? `<span class="tag bad">Cancelled</span>`
          : `<span class="tag">${week ? "Weekly plan" : o.group_code ? "Group " + esc(o.group_code) : "One-off"}</span>`}</div>
      ${upcoming && !week ? stepper(progress[o.for_date], o.handover) : ""}
      <ul class="list">${(o.items || []).map((i) => {
        const day = week ? LM.addDays(o.for_date, i.day - 1) : null;
        return `<li class="small">${week ? LM.date(day) + ": " : i.quantity + " × "}${i.closed ? "Closed" : esc(i.name)}
          <span class="muted">· ${LM.sizeLabel(i.size_id)}</span>
          ${week && progress[day] ? `<span class="tag good">${LM.stageLabel(progress[day], o.handover)}</span>` : ""}</li>`;
      }).join("")}</ul>
      <p class="small">${o.handover === "pickup" ? "Pickup: " + esc(o.point) : "Delivery: " + esc(o.address)}</p>
      ${!week && o.status === "confirmed" && o.for_date <= LM.today() ? `<div class="portion"><span class="muted small">How was the portion?</span>${
        VERDICTS.map(([value, label]) => `<button class="chip ${(ratings.find((r) => r.order_id === o.id) || {}).verdict === value ? "on" : ""}"
          data-rate="${value}" data-order-id="${esc(o.id)}">${label}</button>`).join("")}</div>` : ""}
      <div class="row between"><span class="muted small">${esc(o.reference)}${
        o.discount_pence ? " · saved " + money(o.discount_pence) : ""}</span><b>${money(o.total_pence)}</b></div>
      ${o.can_cancel ? `<div class="row between"><span class="muted small">Cancel by the end of ${LM.date(o.cutoff)}</span>
        <button class="btn danger small-btn" data-cancel="${esc(o.id)}">Cancel order</button></div>` : ""}
      ${upcoming ? "" : `<button class="btn wide" data-again="${esc(o.id)}">Order again</button>`}
    </article>`;
  }

  async function orderAgain(order) {
    if (order.type === "week") {
      state.again = { diet: order.diet, size_id: order.size_id };
      return show("weekly");
    }
    let missing = 0;
    state.group = null;
    (order.items || []).forEach((i) => {
      const found = products.find((p) => listed(p) && (p.id === i.product_id || p.name === i.name));
      if (!found || !addLine(found.id, i.size_id, i.quantity)) missing += 1;
    });
    if (!state.basket.length) return LM.toast("Those items are not on sale any more", true);
    await show("meals");
    await checkout();
    if (missing) LM.toast("Some items could not be added", true);
    return undefined;
  }

  async function viewOrders(screen) {
    const orders = await api.myOrders();
    if (state.tab !== "orders") return;
    const ends = (o) => (o.type === "week" ? LM.addDays(o.for_date, 4) : o.for_date);
    const coming = orders.filter((o) => o.status === "confirmed" && ends(o) >= LM.today());
    const past = orders.filter((o) => !coming.includes(o)).reverse();
    screen.innerHTML = `
      <div class="screen-head"><h1>My orders</h1><button class="btn small-btn" data-refresh>Refresh status</button></div>
      <h2>Coming up</h2>
      ${coming.length ? `<div class="cards">${coming.map((o) => orderCard(o, true)).join("")}</div>`
        : `<p class="empty">Nothing coming up.</p>`}
      ${past.length ? `<h2>Past and cancelled</h2><div class="cards">${past.map((o) => orderCard(o, false)).join("")}</div>` : ""}`;
    screen.onclick = async (e) => {
      if (e.target.closest("[data-refresh]")) {
        await show("orders");
        return LM.toast("Up to date");
      }
      const rate = e.target.closest("[data-rate]");
      if (rate) {
        return LM.busy(rate, async () => {
          await api.ratePortion(rate.dataset.orderId, rate.dataset.rate);
          ratings = await api.myRatings();
          LM.toast("Thanks. We will suggest your size from this.");
          await show("orders");
        });
      }
      const again = e.target.closest("[data-again]");
      if (again) return LM.try(() => orderAgain(orders.find((o) => o.id === again.dataset.again)));
      const cancel = e.target.closest("[data-cancel]");
      if (cancel && LM.confirmTap(cancel)) {
        await LM.busy(cancel, async () => {
          await api.cancelOrder(cancel.dataset.cancel);
          LM.toast("Order cancelled");
          await show("orders");
        });
      }
      return undefined;
    };
  }

  // ---------------------------------------------------------------- profile

  async function viewProfile(screen) {
    const orders = budget() ? await api.myOrders() : [];
    if (state.tab !== "profile") return;
    const was = usual();
    const cuisines = [...new Set(products.map((p) => p.cuisine))].sort();
    const checks = (name, list, chosen) => `<div class="chips">${list.map((v) => `<label class="pick">
      <input type="checkbox" name="${name}" value="${esc(v)}" ${(chosen || []).includes(v) ? "checked" : ""}>
      <span>${esc(v)}</span></label>`).join("")}</div>`;

    screen.innerHTML = `
      <div class="screen-head"><h1>My profile</h1><p class="muted small">All optional. It makes ordering quicker.</p></div>
      <div id="notify"></div>
      <form id="profile" novalidate>
        <div class="profile-grid">
        <section class="card area-budget"><h3>Weekly budget</h3>
          ${LM.budgetSlider(was.weekly_budget_pence)}
          ${budget() ? budgetBar(orders, LM.mondayOf(LM.today())) : ""}
          <p class="muted small">We warn you before you go over. We never stop you ordering.</p>
        </section>
        <section class="card area-food"><h3>Food preferences</h3>
          <fieldset><legend>I eat</legend>
            ${LM.picks("diet", [["vegetarian", "Vegetarian"], ["vegan", "Vegan only"]], was.diet || "vegetarian")}</fieldset>
          <fieldset><legend>Allergies and foods to warn me about</legend>${allergyChoice(was)}</fieldset>
          <fieldset><legend>Favourite cuisines</legend>${checks("cuisines", cuisines, was.cuisines)}</fieldset>
        </section>
        <section class="card area-usual"><h3>My usual order</h3>
          <div class="fields">
            ${LM.slider("size_id", LM.SIZES.map((s) => [s.id, s.label, SHORT[s.id]]), usualSize(), "Size")}
            ${LM.handoverFields(points, was)}
          </div>
        </section>
        </div>
        <div class="save-bar"><button class="btn primary" type="submit">Save my profile</button></div>
      </form>`;

    LM.push.card(screen.querySelector("#notify"), api);
    const form = screen.querySelector("#profile");
    LM.wireHandover(form);
    form.addEventListener("input", () => showAllergyState(form));
    showAllergyState(form);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const f = new FormData(form);
      const way = LM.readHandover(form);
      await LM.busy(form.querySelector("button[type=submit]"), async () => {
        await api.savePreferences({
          weekly_budget_pence: Number(f.get("budget")) >= 1 ? Math.round(Number(f.get("budget")) * 100) : null,
          diet: f.get("diet"), avoid: f.getAll("avoid"), cuisines: f.getAll("cuisines"), size_id: f.get("size_id"),
          slot: way.slot, handover: way.handover, pickup_point_id: way.point, address: way.address,
        });
        await api.saveAllergies(readAllergies(form));
        prefs = await api.preferences();
        state.vegan = Boolean(prefs && prefs.diet === "vegan");
        state.diet = (prefs && prefs.diet) || "vegetarian";
        LM.toast("Profile saved");
        await show("profile");
      });
    };
  }

  // ---------------------------------------------------------------- feedback

  function subjects(topic) {
    const names = topic === "cuisine" ? [...new Set(products.map((p) => p.cuisine))].sort()
      : topic === "meal" ? products.map((p) => p.name).sort() : LM.SLOTS;
    const other = { cuisine: "A new cuisine", meal: "A new dish", timing: "A different time" }[topic];
    return [...names.map((n) => [n, n]), [other, other]];
  }

  async function viewFeedback(screen) {
    const [status, mine] = await Promise.all([api.feedbackStatus(), api.myFeedback()]);
    if (state.tab !== "feedback") return;
    const meter = (label, have, need) => `<div class="meter"><div class="row between"><span>${label}</span>
      <b>${Math.min(have, need)} of ${need}</b></div><div class="bar"><i style="width:${Math.min(100, (have / need) * 100)}%"></i></div></div>`;

    screen.innerHTML = `
      <div class="screen-head"><h1>Feedback</h1>
        <p class="muted small">On cuisines, meals and timings. We act on it within a month.</p></div>
      <div class="split">
      <div>
      ${status.eligible ? `
        <form id="feedback" class="card" novalidate>
          <fieldset><legend>About</legend>
            ${LM.picks("topic", [["cuisine", "Cuisines"], ["meal", "Meals"], ["timing", "Timings"]], state.topic)}</fieldset>
          <label>Which one?<select name="subject">${LM.options(subjects(state.topic))}</select></label>
          ${LM.slider("rating", RATINGS.map((text, i) => [i + 1, `${i + 1} · ${text}`, String(i + 1)]), 3, "Rating")}
          <label>What should change?<textarea name="message" rows="4" required minlength="10" maxlength="500"></textarea></label>
          <button class="btn primary wide" type="submit">Send feedback</button>
        </form>`
        : `<article class="card">
          <h3>Not open for you yet</h3>
          <p class="muted small">It opens after either of these. An order counts once it can no longer be cancelled.</p>
          ${meter("One-off orders", status.singles, 5)}
          ${meter("Weekly orders in a row", status.weeks_in_a_row, 2)}
        </article>`}
      </div>
      <div>
      ${mine.length ? mine.map((f) => `<article class="card">
        <div class="row between"><h3>${esc(f.subject)}</h3>
          <span class="tag ${STATUS[f.status][1]}">${STATUS[f.status][0]}</span></div>
        <p class="small">${esc(f.message)}</p>
        <p class="muted small">Rated ${f.rating}/5 · due by ${LM.date(f.due_on)}</p>
        ${f.reply ? `<p class="note">Kitchen: ${esc(f.reply)}</p>` : ""}
      </article>`).join("") : `<p class="card empty">Feedback you send shows here, with the date we act by.</p>`}
      </div>
      </div>`;

    const form = screen.querySelector("#feedback");
    if (!form) return;
    form.onchange = (e) => {
      if (e.target.name !== "topic") return;
      state.topic = e.target.value;
      form.elements.subject.innerHTML = LM.options(subjects(state.topic));
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const f = new FormData(form);
      await LM.busy(form.querySelector("button[type=submit]"), async () => {
        await api.sendFeedback({
          topic: f.get("topic"), subject: f.get("subject"), rating: Number(f.get("rating")), message: f.get("message"),
        });
        LM.toast("Thank you. We act on feedback within a month.");
        await show("feedback");
      });
    };
  }
};
