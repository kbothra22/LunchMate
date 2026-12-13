// Supabase backend: the same methods as api-demo.js.
(function () {
  const LIBRARY = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";

  function loadLibrary() {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = LIBRARY;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Could not load Supabase. Check your connection."));
      document.head.appendChild(script);
    });
  }

  window.LM.createSupabaseApi = async function (config) {
    await loadLibrary();
    const db = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
      auth: { storageKey: "lunchmate" },
    });

    async function run(query) {
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data;
    }
    const rpc = (name, args) => run(db.rpc(name, args));
    const userId = async () => {
      const { data } = await db.auth.getSession();
      return data.session ? data.session.user.id : null;
    };

    return {
      mode: "supabase",

      async me() {
        const { data } = await db.auth.getSession();
        if (!data.session) return null;
        const me = await rpc("me");
        if (!me) {
          await db.auth.signOut({ scope: "local" });
          return null;
        }
        me.wants_vendor = me.role === "student"
          && (data.session.user.user_metadata || {}).account_type === "vendor";
        return me;
      },

      async signIn(email, password) {
        const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
        if (error) {
          throw new Error(error.message === "Invalid login credentials"
            ? "Wrong email or password. New here? Choose Create account."
            : error.message);
        }
      },

      async signUp(email, password, name, asVendor) {
        const { data, error } = await db.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim(), account_type: asVendor ? "vendor" : "student" }, emailRedirectTo: location.href.split("#")[0] },
        });
        if (error) throw new Error(error.message);
        return { needsConfirmation: !data.session };
      },

      async signOut() { await db.auth.signOut({ scope: "local" }); },

      async catalogue() {
        const [products, points] = await Promise.all([
          run(db.from("products").select("*").order("name")),
          run(db.from("pickup_points").select("*").order("name")),
        ]);
        // empty until supabase/update-3.sql has been run
        const { data: vendors } = await db.from("vendors")
          .select("id, name, kind, about, area, kitchen, hygiene, days, daily_limit, status").order("name");
        return { products, points, vendors: vendors || [] };
      },
      async weekMenu(week, diet) {
        const rows = await run(db.from("weekly_menus").select("day, products(*)")
          .eq("week_start", week).eq("diet", diet).order("day"));
        return rows.map((r) => r.products);
      },

      myOrders: () => rpc("my_orders"),
      placeOrder: (order) => rpc("place_order", { p: order }),
      cancelOrder: (id) => rpc("cancel_order", { p_id: id }),
      createGroup: (group) => rpc("create_group", { p: group }),
      groupSummary: (code) => rpc("group_summary", { p_code: code }),
      myGroups: () => rpc("my_groups"),

      renew: () => rpc("renew_subscriptions"),
      async mySubscription() {
        return run(db.from("subscriptions").select("*").eq("student_id", await userId())
          .eq("status", "active").maybeSingle());
      },
      subscribe: (plan) => rpc("subscribe", { p: plan }),
      stopSubscription: () => rpc("stop_subscription"),

      feedbackStatus: () => rpc("feedback_status"),
      async myFeedback() {
        return run(db.from("feedback").select("*").eq("student_id", await userId())
          .order("created_at", { ascending: false }));
      },
      sendFeedback: (feedback) => rpc("send_feedback", { p: feedback }),

      // These two return nothing, rather than failing, until supabase/update-2.sql has been run.
      async preferences() {
        try {
          return await run(db.from("preferences").select("*").eq("student_id", await userId()).maybeSingle());
        } catch (error) { return null; }
      },
      savePreferences: (preferences) => rpc("save_preferences", { p: preferences }),
      saveAllergies: (allergies) => rpc("save_allergies", { p: allergies }),
      async closedDays() {
        try {
          return await run(db.from("closed_days").select("day, reason")
            .gte("day", window.LM.addDays(window.LM.today(), -35)).order("day"));
        } catch (error) { return []; }
      },

      savePush: (endpoint, p256dh, auth) =>
        rpc("save_push_subscription", { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth }),
      removePush: (endpoint) => rpc("delete_push_subscription", { p_endpoint: endpoint }),

      ratePortion: (order, verdict) => rpc("rate_portion", { p_order: order, p_verdict: verdict }),
      async myRatings() {
        const { data } = await db.from("portion_ratings").select("order_id, verdict, size_id");
        return data || [];
      },

      // ------------------------------------------------------------ vendor

      applyVendor: (vendor) => rpc("apply_vendor", { p: vendor }),
      myVendor: () => rpc("my_vendor"),
      saveVendor: (vendor) => rpc("save_vendor", { p: vendor }),
      saveMeal: (meal) => rpc("save_meal", { p: meal }),
      cookList: (date) => rpc("vendor_cook_list", { p_date: date }),
      setVendorDay: (date, stage) => rpc("set_vendor_day", { p_date: date, p_stage: stage }),
      vendorSummary: () => rpc("vendor_summary"),

      // ------------------------------------------------------------ LunchMate team

      teamVendors: () => rpc("team_vendors"),
      setVendorStatus: (id, status) => rpc("set_vendor_status", { p_id: id, p_status: status }),
      async dropoffs(date) {
        const { data } = await db.rpc("team_dropoffs", { p_date: date });
        return data || [];
      },

      // ------------------------------------------------------------ kitchen

      setClosedDay: (day, closed, reason) => rpc("set_closed_day", { p_day: day, p_closed: closed, p_reason: reason }),
      setStage: (reference, date, stage) => rpc("set_order_stage", { p_reference: reference, p_date: date, p_stage: stage }),

      kitchenOrders: (date) => rpc("kitchen_orders", { p_date: date }),
      latestOrders: () => run(db.from("orders").select("reference, for_date, type, created_at")
        .eq("status", "confirmed").order("created_at", { ascending: false }).limit(5)),
      addProduct: (product) => run(db.from("products").insert(product)),
      updateProduct: (id, changes) => run(db.from("products").update(changes).eq("id", id)),
      setWeeklyMenu: (week, diet, ids) => rpc("set_weekly_menu", { p_week: week, p_diet: diet, p_products: ids }),
      kitchenFeedback: () => rpc("kitchen_feedback"),
      answerFeedback: (id, status, reply) => rpc("answer_feedback", { p_id: id, p_status: status, p_reply: reply }),
    };
  };
})();
