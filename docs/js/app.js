// The one app: log in, then show the student screens, the vendor dashboard or the team dashboard.
(async function () {
  const LM = window.LM;
  const root = document.getElementById("app");
  // web/ is the website layout; app/ is the phone-style app. Same accounts and screens.
  const web = document.body.classList.contains("web");
  let api;
  let asStudent = false;   // someone who signed up to sell but chose to just order

  try {
    api = await LM.createApi();
  } catch (error) {
    root.innerHTML = `<main class="login"><p class="note">${LM.esc(error.message)}</p></main>`;
    return;
  }
  await start();

  async function start() {
    const me = await LM.try(() => api.me());
    root.className = "";
    if (!me) return LM.renderLogin(root, api, start);
    if (me.role === "kitchen") {
      root.className = web ? "" : "app-body";
      return LM.try(() => LM.startKitchen(root, api, me, logOut));
    }
    if (me.role === "vendor") {
      root.className = web ? "" : "app-body";
      return LM.try(() => LM.startVendor(root, api, me, logOut));
    }
    if (me.wants_vendor && !asStudent) {
      root.className = web ? "" : "app-body";
      return LM.try(() => LM.startApply(root, api, me, logOut, start, () => { asStudent = true; start(); }));
    }
    root.className = web ? "web-body" : "app-body";
    return LM.try(() => LM.startStudent(root, api, me, logOut));
  }

  async function logOut() {
    LM.closeSheet();
    await LM.push.forget(api);
    await LM.try(() => api.signOut());
    // the website goes back to the home page; the phone app stays on its log-in screen
    if (web) return window.location.assign("../");
    return start();
  }
})();
