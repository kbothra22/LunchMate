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
  LM.picks = (name, pairs, selected) => `<div class="chips">${pairs.map(([value, label]) =>
    `<label class="pick"><input type="radio" name="${name}" value="${LM.esc(value)}"
      ${String(value) === String(selected) ? "checked" : ""}><span>${LM.esc(label)}</span></label>`).join("")}</div>`;
  LM.diet = (diet) => `<span class="tag ${diet === "vegan" ? "good" : "warm"}">${diet === "vegan" ? "Vegan" : "Vegetarian"}</span>`;
  LM.allergens = (list) => (list.length ? "Contains: " + list.join(", ") : "No listed allergens");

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
  LM.handoverFields = (points, was = {}) => `
    <label>Lunch time<select name="slot">${LM.options(LM.SLOTS.map((s) => [s, s]), was.slot || "12:30")}</select></label>
    <fieldset><legend>How do you want it?</legend>
      ${LM.picks("handover", [["pickup", "Campus pickup (free)"], ["delivery", "Delivery"]], was.handover || "pickup")}
    </fieldset>
    <label data-for="pickup" ${was.handover === "delivery" ? "hidden" : ""}>Pickup point<select name="point">${
      LM.options(points.map((p) => [p.id, p.name]), was.pickup_point_id)}</select></label>
    <label data-for="delivery" ${was.handover === "delivery" ? "" : "hidden"}>Delivery address
      <input name="address" maxlength="200" autocomplete="street-address" value="${LM.esc(was.address || "")}"></label>`;
  LM.wireHandover = (form, onChange) => {
    form.addEventListener("change", () => {
      const chosen = new FormData(form).get("handover");
      form.querySelectorAll("[data-for]").forEach((el) => { el.hidden = el.dataset.for !== chosen; });
      if (onChange) onChange();
    });
  };
  LM.readHandover = (form) => {
    const f = new FormData(form);
    return { slot: f.get("slot"), handover: f.get("handover"), point: f.get("point"), address: f.get("address") };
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

  LM.renderLogin = function (root, api, onSignedIn) {
    const demo = api.mode === "demo";
    // The website links here with ?new to open sign-up directly.
    let creating = new URLSearchParams(location.search).has("new");
    if (location.search) history.replaceState(null, "", location.pathname + location.hash);

    function draw() {
      const accounts = demo ? api.demoEmails() : [];
      root.innerHTML = `
      <main class="login">
        <a class="brand" href="../index.html">${LM.logo}<span>LunchMate</span></a>
        <div class="card login-card">
          <h1>${creating ? "Create your account" : "Log in"}</h1>
          <form id="login-form" novalidate>
            ${creating ? `<label>Your name<input name="name" autocomplete="name" required minlength="2" maxlength="80"></label>` : ""}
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
            <b>asha@example.com</b> (student) or <b>kitchen@example.com</b> (kitchen).</p>` : ""}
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
          const result = await api.signUp(f.get("email"), f.get("password"), f.get("name"));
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
