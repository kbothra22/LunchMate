// Shared helpers for the student app and the kitchen dashboard.
(function () {
  const LM = window.LM;

  // Everything that came from a person goes through this before it reaches the page.
  LM.esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  LM.money = (pence) => "£" + (pence / 100).toFixed(2);
  LM.date = (iso) => new Date(iso + "T12:00:00Z")
    .toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  LM.options = (pairs, selected) => pairs.map(([value, label, disabled]) =>
    `<option value="${LM.esc(value)}" ${String(value) === String(selected) ? "selected" : ""}
      ${disabled ? "disabled" : ""}>${LM.esc(label)}</option>`).join("");
  LM.picks = (name, pairs, selected) => `<div class="chips ${pairs.length === 2 ? "switch" : ""}">${pairs.map(([value, label]) =>
    `<label class="pick"><input type="radio" name="${name}" value="${LM.esc(value)}"
      ${String(value) === String(selected) ? "checked" : ""}><span>${LM.esc(label)}</span></label>`).join("")}</div>`;
  LM.diet = (diet) => `<span class="tag ${diet === "vegan" ? "good" : "warm"}">${diet === "vegan" ? "Vegan" : "Vegetarian"}</span>`;
  LM.allergens = (list) => (list.length ? "Contains: " + list.join(", ") : "No listed allergens");

  // A slider over a short list of choices. The hidden field carries the chosen value into the form.
  const fill = (at, min, max) => `--fill:${((at - min) / (max - min)) * 100}%`;
  LM.slider = (name, pairs, selected, label) => {
    const at = Math.max(0, pairs.findIndex(([value]) => String(value) === String(selected)));
    const [value, text] = pairs[at];
    return `<div class="slider" data-values="${LM.esc(JSON.stringify(pairs.map(([v, t]) => [v, t])))}">
      <div class="slider-head"><span>${LM.esc(label)}</span><output>${LM.esc(text)}</output></div>
      <input type="range" min="0" max="${pairs.length - 1}" step="1" value="${at}" style="${fill(at, 0, pairs.length - 1)}"
        aria-label="${LM.esc(label)}" aria-valuetext="${LM.esc(text)}">
      <input type="hidden" name="${name}" value="${LM.esc(value)}">
      <div class="ticks" aria-hidden="true">${pairs.map((p) => `<span>${LM.esc(p[2] || p[1])}</span>`).join("")}</div>
    </div>`;
  };

  // The budget slider: all the way left means no limit.
  const budgetText = (pounds) => (pounds >= 1
    ? `${LM.money(pounds * 100)} a week · about ${LM.money(pounds * 20)} a lunch` : "No limit");
  LM.budgetSlider = (pence) => {
    const pounds = pence ? pence / 100 : 0;
    const max = Math.max(100, Math.ceil(pounds));
    return `<div class="slider">
      <div class="slider-head"><span>Weekly limit</span><output>${budgetText(pounds)}</output></div>
      <input type="range" name="budget" min="0" max="${max}" step="0.5" value="${pounds}" style="${fill(pounds, 0, max)}"
        aria-label="Weekly budget in pounds" aria-valuetext="${budgetText(pounds)}">
      <div class="ticks" aria-hidden="true"><span>No limit</span><span>£${max / 2}</span><span>£${max}</span></div>
    </div>`;
  };

  // capture phase, so the value is ready before any form reacts to the change
  document.addEventListener("input", (e) => {
    const range = e.target;
    const box = range.type === "range" && range.closest(".slider");
    if (!box) return;
    range.style.cssText = fill(Number(range.value), Number(range.min), Number(range.max));
    let text;
    if (box.dataset.values) {
      const [value, label] = JSON.parse(box.dataset.values)[Number(range.value)];
      box.querySelector("input[type=hidden]").value = value;
      text = label;
    } else {
      text = budgetText(Number(range.value));
    }
    box.querySelector("output").textContent = text;
    range.setAttribute("aria-valuetext", text);
  }, true);

  LM.logo = `<svg class="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
    <path class="bowl" d="M3 15h26a13 13 0 0 1-26 0z"/><path class="steam" d="M11 11c-2-3 2-4 0-8M19 11c-2-3 2-4 0-8"/></svg>`;

  // A dish's photo if there is one, otherwise its food icon. "small" is the weekly menu thumbnail.
  LM.picture = (p, small) => {
    const kind = small ? "dish-thumb" : "dish-photo";
    return (window.LUNCHMATE_PHOTOS || []).includes(p.id)
      ? `<img class="${kind}" src="../images/${LM.esc(p.id)}.jpg" alt="" loading="lazy" width="640" height="480">`
      : `<span class="${kind} none" aria-hidden="true">${LM.esc(p.icon)}</span>`;
  };

  LM.toast = function (message, isError) {
    const old = document.querySelector(".toast");
    if (old) old.remove();
    const el = document.createElement("div");
    el.className = "toast" + (isError ? " error" : "");
    el.setAttribute("role", isError ? "alert" : "status");
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  };

  // Run an action and show any problem to the user instead of failing silently.
  LM.try = async function (action) {
    try { return await action(); } catch (error) { LM.toast(error.message, true); return undefined; }
  };

  // A button that runs an action once, however fast it is tapped.
  LM.busy = async function (button, action) {
    button.disabled = true;
    await LM.try(action);
    button.disabled = false;
  };

  // The first tap asks; the second tap does it.
  LM.confirmTap = function (button) {
    if (button.dataset.sure) return true;
    button.dataset.sure = "1";
    button.textContent = "Tap again to confirm";
    return false;
  };

  LM.closeSheet = () => { const el = document.querySelector(".sheet-wrap"); if (el) el.remove(); };

  // A panel that slides up on phones and sits in the middle on larger screens.
  LM.sheet = function (title, html) {
    LM.closeSheet();
    const wrap = document.createElement("div");
    wrap.className = "sheet-wrap";
    wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${LM.esc(title)}">
      <header><h2>${LM.esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">&times;</button></header>
      <div class="sheet-body">${html}</div></div>`;
    wrap.addEventListener("click", (e) => { if (e.target === wrap || e.target.closest("[data-close]")) LM.closeSheet(); });
    document.body.appendChild(wrap);
    return wrap.querySelector(".sheet-body");
  };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") LM.closeSheet(); });

  // The lunch time and pickup-or-delivery questions, shared by every order form.
  // Lunches are collected on campus: choose a time and, if there is more than one, a point.
  LM.handoverFields = (points, was = {}) => `
    ${LM.slider("slot", LM.SLOTS.map((s) => [s, s]), was.slot || "12:30", "Lunch time")}
    <label>Collect from<select name="point">${
      LM.options(points.filter((p) => p.active !== false).map((p) => [p.id, p.name]), was.pickup_point_id)}</select></label>`;
  LM.wireHandover = (form, onChange) => { if (onChange) form.addEventListener("change", onChange); };
  LM.readHandover = (form) => {
    const f = new FormData(form);
    return { slot: f.get("slot"), handover: "pickup", point: f.get("point"), address: null };
  };

  function isSecretKey(key) {
    if (key.startsWith("sb_secret_")) return true;
    try {
      return JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "service_role";
    } catch (e) { return false; }
  }

  LM.createApi = async function () {
    const config = window.LUNCHMATE_CONFIG || {};
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) return LM.createDemoApi();
    if (isSecretKey(config.SUPABASE_ANON_KEY)) {
      throw new Error("config.js holds a SECRET key. Remove it, rotate it in Supabase and use the anon key.");
    }
    return LM.createSupabaseApi(config);
  };

  LM.PITCH = "Home-style veg lunches you can trust, from local cooks, at student prices.";

  // the red label a kitchen sees: what the student shared, and whether this dish contains it
  LM.allergyTag = (allergies, clash) => (!allergies ? "" : `<span class="allergy">&#9888; Allergy: ${
    LM.esc([allergies.allergens.join(", "), allergies.note].filter(Boolean).join(" · "))}</span>${
    clash && clash.length ? `<span class="allergy danger">This dish contains ${LM.esc(clash.join(", "))}. Check before cooking or packing.</span>` : ""}`);

  LM.renderLogin = function (root, api, onSignedIn) {
    const demo = api.mode === "demo";
    // The website links here with ?new to open sign-up directly.
    let creating = new URLSearchParams(location.search).has("new");
    let type = new URLSearchParams(location.search).get("new") === "vendor" ? "vendor" : "student";
    if (location.search) history.replaceState(null, "", location.pathname + location.hash);

    function draw() {
      const accounts = demo ? api.demoEmails() : [];
      root.innerHTML = `
      <main class="login">
        <a class="brand" href="../index.html">${LM.logo}<span>LunchMate</span></a>
        <p class="login-pitch">${LM.esc(LM.PITCH)}</p>
        <div class="card login-card">
          <h1>${creating ? "Create your account" : "Log in"}</h1>
          <form id="login-form" novalidate>
            ${creating ? `${LM.picks("type", [["student", "I'm a student"], ["vendor", "I sell food"]], type)}
              <label>Your name<input name="name" autocomplete="name" required minlength="2" maxlength="80"></label>` : ""}
            <label>Email<input name="email" type="email" autocomplete="username" required
              ${demo && !creating ? `list="demo-emails"` : ""}></label>
            ${demo && !creating ? `<datalist id="demo-emails">${accounts.map((a) =>
              `<option value="${LM.esc(a.email)}">${LM.esc(a.name)}</option>`).join("")}</datalist>` : ""}
            <label>Password<input name="password" type="password" minlength="8"
              autocomplete="${creating ? "new-password" : "current-password"}"
              ${demo ? 'disabled placeholder="Not needed in demo mode"' : "required"}></label>
            <button class="btn primary wide" type="submit">${creating ? "Create account" : "Log in"}</button>
          </form>
          <button class="link" id="toggle">${creating ? "I already have an account" : "New here? Create account"}</button>
          ${demo ? `<p class="note">Demo mode: made-up data, saved only in this browser. Try
            <b>asha@example.com</b> (student), <b>vendor@example.com</b> (vendor) or <b>kitchen@example.com</b> (team).</p>` : ""}
        </div>
      </main>`;

      root.querySelector("#toggle").onclick = () => { creating = !creating; draw(); };

      root.querySelector("#login-form").onsubmit = async (e) => {
        e.preventDefault();
        const form = e.target;
        if (!form.reportValidity()) return;
        const f = new FormData(form);
        await LM.busy(form.querySelector("button[type=submit]"), async () => {
          if (!creating) {
            await api.signIn(f.get("email"), f.get("password"));
            return onSignedIn();
          }
          type = f.get("type");
          const result = await api.signUp(f.get("email"), f.get("password"), f.get("name"), type === "vendor");
          if (result.needsConfirmation) {
            creating = false;
            draw();
            return LM.toast("Check your email to confirm your account, then log in.");
          }
          return onSignedIn();
        });
      };
    }
    draw();
  };

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("../sw.js").catch(() => {});
  }
})();
