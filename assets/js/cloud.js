/* ============================================================
   أثاثي — الوضع السحابي (Supabase)
   ------------------------------------------------------------
   يُفعَّل تلقائيًا عند تعبئة supabaseUrl و supabaseAnonKey في
   assets/js/config.js وتشغيل supabase/schema.sql.
   - المصادقة: Supabase Auth (بريد + كلمة مرور) عبر JWT في ترويسة
     Authorization (بدون كوكيز ⇒ لا مجال لهجمات CSRF).
   - البيانات: PostgREST (استعلامات مُعامَلة آمنة ضد SQLi) +
     دوال RPC تخضع لصلاحيات الأدوار داخل قاعدة البيانات (RLS).
   - التحقق من المدخلات: يتم على الخادم عبر triggers/دوال، وهذه
     الطبقة تعرض رسائل الأخطاء العربية القادمة من الخادم.
   - عند انقطاع الشبكة: تُستخدم آخر بيانات محفوظة للعرض العام.
   ============================================================ */
(function () {
  "use strict";

  const cfg = window.ATHATI_CONFIG || {};
  const url = String(cfg.supabaseUrl || "").trim().replace(/\/+$/, "");
  const anonKey = String(cfg.supabaseAnonKey || "").trim();
  const lib = window.supabase;
  const configured =
    /^https:\/\//i.test(url) &&
    anonKey.length > 20 &&
    lib &&
    typeof lib.createClient === "function";

  if (!configured) {
    window.ATHATI_CLOUD_READY = false;
    return; // يبقى LocalBackend من store.js
  }

  const client = lib.createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce"
    }
  });

  let currentUser = null;
  let authReady = false;
  let authListeners = [];

  /* ---------- ترجمة أخطاء الخادم إلى رسائل عربية ---------- */
  function toError(error, fallback) {
    let msg =
      (error && (error.message || error.error_description || error.msg || error.details)) ||
      fallback ||
      "حدث خطأ غير متوقع";
    if (typeof msg !== "string") msg = String(msg);
    if (/row-level security|permission denied|not authorized/i.test(msg)) {
      msg = "غير مصرح: دورك الحالي لا يملك صلاحية تنفيذ هذا الإجراء.";
    } else if (/duplicate key|already exists/i.test(msg)) {
      msg = "هذا العنصر موجود مسبقًا.";
    } else if (/Invalid login credentials/i.test(msg)) {
      msg = "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
    } else if (/Email not confirmed/i.test(msg)) {
      msg = "يرجى تأكيد بريدك الإلكتروني أولًا ثم تسجيل الدخول.";
    } else if (/User already registered|already been registered/i.test(msg)) {
      msg = "هذا البريد مسجّل مسبقًا — سجّل الدخول بدلًا من إنشاء حساب.";
    } else if (/Password should be at least|password.*6/i.test(msg)) {
      msg = "كلمة المرور قصيرة جدًا (6 أحرف على الأقل).";
    } else if (/Failed to fetch|NetworkError|Load failed|network/i.test(msg)) {
      msg = "تعذّر الاتصال بالخادم. تحقق من اتصالك بالإنترنت وحاول مجددًا.";
    } else if (/JWT|token/i.test(msg) && /expired|invalid/i.test(msg)) {
      msg = "انتهت جلسة الدخول — سجّل الدخول من جديد.";
    }
    return new Error(msg);
  }

  /* ---------- تحويل صفوف قاعدة البيانات ↔ كائنات الموقع ---------- */
  function num(v) {
    return v === null || v === undefined || v === "" ? null : Number(v);
  }

  function rowToProduct(r) {
    return {
      id: r.id,
      name: r.name,
      category: r.category,
      price: Number(r.price),
      oldPrice: num(r.old_price),
      w: num(r.w),
      d: num(r.d),
      h: num(r.h),
      delivery: num(r.delivery),
      installation: num(r.installation),
      desc: r.description || "",
      img: r.img || null,
      featured: !!r.featured,
      createdAt: r.created_at ? Date.parse(r.created_at) : Date.now(),
      updatedAt: r.updated_at ? Date.parse(r.updated_at) : null,
      deletedAt: r.deleted_at ? Date.parse(r.deleted_at) : null,
      deletedBy: r.deleted_by || null
    };
  }

  function productToRow(p) {
    return {
      name: p.name,
      category: p.category,
      price: p.price,
      old_price: p.oldPrice === undefined ? null : p.oldPrice,
      w: p.w === undefined ? null : p.w,
      d: p.d === undefined ? null : p.d,
      h: p.h === undefined ? null : p.h,
      delivery: p.delivery === undefined ? null : p.delivery,
      installation: p.installation === undefined ? null : p.installation,
      description: p.desc || null,
      img: p.img === undefined ? null : p.img,
      featured: !!p.featured
    };
  }

  function mapSnapshotMeta(s) {
    return {
      id: s.id,
      label: s.label,
      note: s.note || "",
      auto: !!s.auto,
      productCount: s.product_count || 0,
      trashCount: s.trash_count || 0,
      createdAt: s.created_at ? Date.parse(s.created_at) : Date.now(),
      createdBy: s.created_by || null,
      createdByName: s.created_by_email || ""
    };
  }

  /* ---------- الجلسة والملف الشخصي (الدور) ---------- */
  async function loadProfile(session) {
    if (!session || !session.user) return null;
    const uid = session.user.id;
    const pick = "id,email,full_name,role";
    let res = await client.from("profiles").select(pick).eq("id", uid).maybeSingle();
    if (!res.data) {
      // احتمال تأخر إنشاء الملف من المشغّل (trigger)
      await new Promise((r) => setTimeout(r, 900));
      res = await client.from("profiles").select(pick).eq("id", uid).maybeSingle();
    }
    if (res.error || !res.data) {
      return {
        id: uid,
        email: (session.user.email || "").toLowerCase(),
        name: (session.user.user_metadata && session.user.user_metadata.full_name) || "",
        role: "pending"
      };
    }
    return {
      id: res.data.id,
      email: res.data.email || session.user.email || "",
      name: res.data.full_name || "",
      role: ROLE_LABEL[res.data.role] ? res.data.role : "pending"
    };
  }

  function emitAuth() {
    authListeners.slice().forEach((cb) => {
      try { cb(currentUser); } catch (e) { /* تجاهل */ }
    });
  }

  const CloudBackend = {
    mode: "cloud",

    async init() {
      try {
        const { data } = await client.auth.getSession();
        currentUser = data && data.session ? await loadProfile(data.session) : null;
      } catch (e) {
        currentUser = null;
      }
      authReady = true;
      client.auth.onAuthStateChange((event, session) => {
        if (!authReady || event === "INITIAL_SESSION") return;
        // التأجيل للخارج لتفادي قفل استدعاءات Supabase داخل المعالج
        setTimeout(async () => {
          try {
            currentUser = await loadProfile(session);
          } catch (e) {
            currentUser = null;
          }
          emitAuth();
        }, 0);
      });
      return true;
    },

    async getSession() {
      try {
        const { data } = await client.auth.getSession();
        if (data && data.session) currentUser = await loadProfile(data.session);
        else currentUser = null;
      } catch (e) { /* تجاهل: نُبقي آخر جلسة معروفة */ }
      return currentUser;
    },

    onAuthChange(cb) {
      if (typeof cb !== "function") return () => {};
      authListeners.push(cb);
      return () => {
        authListeners = authListeners.filter((f) => f !== cb);
      };
    },

    async signIn(email, password) {
      email = String(email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("أدخل بريدًا إلكترونيًا صحيحًا");
      if (!password || String(password).length < 6) throw new Error("كلمة المرور 6 أحرف على الأقل");
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw toError(error, "تعذّر تسجيل الدخول");
      currentUser = await loadProfile(data.session);
      emitAuth();
      return currentUser;
    },

    async signUp(email, password, fullName) {
      email = String(email || "").trim().toLowerCase();
      fullName = String(fullName || "").replace(/[<>]/g, "").trim();
      if (fullName.length < 2 || fullName.length > 80) throw new Error("اكتب اسمك الكامل (2 إلى 80 حرفًا)");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("أدخل بريدًا إلكترونيًا صحيحًا");
      if (!password || String(password).length < 6) throw new Error("كلمة المرور 6 أحرف على الأقل");
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } }
      });
      if (error) throw toError(error, "تعذّر إنشاء الحساب");
      if (data && data.session) {
        currentUser = await loadProfile(data.session);
        emitAuth();
        return { user: currentUser, needsConfirmation: false };
      }
      return { user: null, needsConfirmation: true };
    },

    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw toError(error, "تعذّر تسجيل الخروج");
      currentUser = null;
      emitAuth();
      return true;
    },

    async setDemoRole() {
      throw new Error("تبديل الأدوار التجريبي متاح في الوضع المحلي فقط؛ الأدوار هنا حقيقية من الخادم.");
    },

    /* ---------- القراءة العامة (للزوار) ---------- */
    async loadPublic() {
      try {
        const [prodRes, setRes] = await Promise.all([
          client
            .from("products")
            .select("id,name,category,price,old_price,w,d,h,delivery,installation,description,img,featured,created_at,updated_at,deleted_at,deleted_by")
            .is("deleted_at", null)
            .order("created_at", { ascending: false }),
          client.from("site_settings").select("data").eq("id", 1).maybeSingle()
        ]);
        if (prodRes.error) throw prodRes.error;
        if (setRes.error) throw setRes.error;

        const settings = validateSettings(setRes.data && setRes.data.data ? setRes.data.data : {}).value;
        applySettings(settings);
        const products = (prodRes.data || []).map(rowToProduct);
        try {
          localStorage.setItem(KEYS.publicCache, JSON.stringify({ t: Date.now(), products, settings }));
        } catch (e) { /* تجاهل امتلاء التخزين */ }
        return { mode: "cloud", products, settings, offline: false };
      } catch (err) {
        // بديل دون اتصال: آخر بيانات ناجحة محفوظة في هذا المتصفح
        let cached = null;
        try { cached = JSON.parse(localStorage.getItem(KEYS.publicCache) || "null"); } catch (e) { cached = null; }
        if (cached && Array.isArray(cached.products)) {
          const settings = validateSettings(cached.settings || {}).value;
          applySettings(settings);
          return { mode: "cloud", products: cached.products, settings, offline: true };
        }
        throw toError(err, "تعذّر تحميل بيانات المتجر من الخادم");
      }
    },

    /* ---------- لوحة التحكم (تتطلب دورًا مصرحًا له) ---------- */
    async loadAdmin() {
      const user = await this.getSession();
      if (!user) throw new Error("يجب تسجيل الدخول أولًا.");
      if (!can(user.role, "viewAdmin")) {
        throw new Error(
          user.role === "pending"
            ? "حسابك مُنشأ لكنه بانتظار أن يمنحك المالك دورًا."
            : "غير مصرح لك بعرض لوحة التحكم."
        );
      }
      const [prodRes, snapRes, setRes] = await Promise.all([
        client.from("products").select("*").order("created_at", { ascending: false }),
        client
          .from("snapshots")
          .select("id,label,note,auto,product_count,trash_count,created_at,created_by,created_by_email")
          .order("created_at", { ascending: false })
          .limit(200),
        client.from("site_settings").select("data").eq("id", 1).maybeSingle()
      ]);
      if (prodRes.error) throw toError(prodRes.error);
      if (snapRes.error) throw toError(snapRes.error);
      if (setRes.error) throw toError(setRes.error);

      const all = (prodRes.data || []).map(rowToProduct);
      const settings = validateSettings(setRes.data && setRes.data.data ? setRes.data.data : {}).value;
      applySettings(settings);
      return {
        mode: "cloud",
        products: all.filter((p) => !p.deletedAt),
        trash: all.filter((p) => !!p.deletedAt),
        snapshots: (snapRes.data || []).map(mapSnapshotMeta),
        settings,
        user
      };
    },

    /* ---------- المنتجات ---------- */
    async saveProduct(input) {
      input = input || {};
      const checked = validateProduct(input);
      if (!checked.ok) throw new Error(firstError(checked.errors));
      const payload = productToRow(checked.value);
      // عند التعديل دون اختيار صورة جديدة: لا ترسل img حتى لا تمسح الصورة الحالية
      if (input.img === undefined && input.id) delete payload.img;

      if (input.id) {
        const { data, error } = await client
          .from("products")
          .update(payload)
          .eq("id", input.id)
          .select("*")
          .single();
        if (error) throw toError(error);
        return rowToProduct(data);
      }
      payload.id = genId("p");
      const { data, error } = await client.from("products").insert(payload).select("*").single();
      if (error) throw toError(error);
      return rowToProduct(data);
    },

    async softDelete(id) {
      const { error } = await client.rpc("soft_delete_product", { p_id: id });
      if (error) throw toError(error);
      return true;
    },

    async restoreProduct(id) {
      const { error } = await client.rpc("restore_product", { p_id: id });
      if (error) throw toError(error);
      return true;
    },

    async purgeProduct(id) {
      const { error } = await client.rpc("purge_product", { p_id: id });
      if (error) throw toError(error);
      return true;
    },

    /* ---------- النسخ الاحتياطية (Snapshots) ---------- */
    async createSnapshot(opts) {
      opts = opts || {};
      const label = String(opts.label || "").trim() || "نسخة " + formatDate(Date.now());
      const note = String(opts.note || "").trim() || null;
      const { data, error } = await client.rpc("create_snapshot", { p_label: label, p_note: note });
      if (error) throw toError(error);
      const s = Array.isArray(data) ? data[0] : data;
      return mapSnapshotMeta({
        id: s.id,
        label: s.label,
        note: s.note,
        auto: s.auto,
        product_count: s.product_count,
        trash_count: s.trash_count,
        created_at: s.created_at,
        created_by: s.created_by,
        created_by_email: s.created_by_email
      });
    },

    async getSnapshot(id) {
      const { data, error } = await client.from("snapshots").select("*").eq("id", id).single();
      if (error) throw toError(error);
      const d = data.data || {};
      return {
        ...mapSnapshotMeta(data),
        data: {
          version: 1,
          products: Array.isArray(d.products) ? d.products.map((r) => { const p = rowToProduct(r); p.deletedAt = null; return p; }) : [],
          trash: Array.isArray(d.trash) ? d.trash.map((r) => rowToProduct(r)) : [],
          settings: d.settings || {}
        }
      };
    },

    async restoreSnapshot(id) {
      const { data, error } = await client.rpc("restore_snapshot", { p_id: id });
      if (error) throw toError(error);
      return {
        products: (data && data.products) || 0,
        trash: (data && data.trash) || 0,
        safetyId: data && data.safety_snapshot
      };
    },

    async deleteSnapshot(id) {
      const { data, error } = await client.from("snapshots").delete().eq("id", id).select("id");
      if (error) throw toError(error);
      if (!data || !data.length) throw new Error("تعذّر حذف النسخة (غير موجودة أو غير مصرح).");
      return true;
    },

    /* ---------- الإعدادات ---------- */
    async saveSettings(data) {
      const checked = validateSettings(data);
      if (!checked.ok) throw new Error(firstError(checked.errors));
      const { data: saved, error } = await client.rpc("save_settings", { p_data: checked.value });
      if (error) throw toError(error);
      const settings = validateSettings(saved || checked.value).value;
      applySettings(settings);
      return settings;
    },

    /* ---------- الاستيراد ---------- */
    async importAll(raw, label) {
      let src = raw;
      if (Array.isArray(src)) src = { products: src };
      if (!src || typeof src !== "object" || !Array.isArray(src.products)) {
        throw new Error("ملف النسخة غير صالح");
      }

      const seen = new Set();
      const mapItem = (item, idx, isTrash) => {
        const checked = validateProduct(item);
        if (!checked.ok) {
          throw new Error("المنتج رقم " + (idx + 1) + " غير صالح: " + firstError(checked.errors));
        }
        let id = item.id && /^[a-zA-Z0-9_-]{2,40}$/.test(String(item.id)) ? String(item.id) : genId("p");
        if (seen.has(id)) id = genId("p");
        seen.add(id);
        const row = productToRow(checked.value);
        row.id = id;
        row.created_at = new Date(Number(item.createdAt) || Date.now()).toISOString();
        if (isTrash) row.deleted_at = new Date(Number(item.deletedAt) || Date.now()).toISOString();
        return row;
      };

      const products = src.products.map((p, i) => mapItem(p, i, false));
      const trash = Array.isArray(src.trash) ? src.trash.map((p, i) => mapItem(p, i, true)) : [];
      let settings = null;
      if (src.settings) {
        const sc = validateSettings(src.settings);
        if (!sc.ok) throw new Error(firstError(sc.errors));
        settings = sc.value;
      }

      const { data, error } = await client.rpc("import_site_data", {
        p_data: { products, trash, settings },
        p_label: String(label || "").trim() || "استيراد ملف"
      });
      if (error) throw toError(error);
      return {
        products: (data && data.products) || products.length,
        trash: (data && data.trash) || trash.length,
        safetyId: data && data.safety_snapshot
      };
    },

    async resetToSeed() {
      throw new Error("استعادة المنتجات الأصلية متاحة في الوضع المحلي فقط. استخدم استيراد ملف أو استعادة إحدى النسخ.");
    },

    /* ---------- المستخدمون (المالك فقط) ---------- */
    async listUsers() {
      const { data, error } = await client
        .from("profiles")
        .select("id,email,full_name,role,created_at")
        .order("created_at", { ascending: true });
      if (error) throw toError(error);
      return (data || []).map((u) => ({
        id: u.id,
        email: u.email || "",
        full_name: u.full_name || "",
        role: ROLE_LABEL[u.role] ? u.role : "pending",
        created_at: u.created_at ? Date.parse(u.created_at) : null
      }));
    },

    async setUserRole(userId, role) {
      const allowed = ["owner", "admin", "editor", "viewer", "pending"];
      if (!allowed.includes(role)) throw new Error("دور غير معروف");
      const { error } = await client.rpc("set_user_role", { p_user: userId, p_role: role });
      if (error) throw toError(error);
      return true;
    },

    async updateMyName(name) {
      const { error } = await client.rpc("update_my_name", { p_name: name });
      if (error) throw toError(error);
      return true;
    },

    /* ---------- المزامنة الحية (Supabase Realtime) ---------- */
    subscribe(cb) {
      let timer = null;
      const fire = (payload) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          try { cb({ source: "realtime", payload }); } catch (e) { /* تجاهل */ }
        }, 350);
      };
      let channel = client.channel("athati-sync");
      // بعض إصدارات supabase-js تُرجع قناة قابلة للتسلسل وأخرى لا؛ نتعامل مع الحالتين
      const add = (table) => {
        const c = channel.on("postgres_changes", { event: "*", schema: "public", table }, fire);
        if (c) channel = c;
      };
      add("products");
      add("site_settings");
      add("snapshots");
      const sub = channel.subscribe();
      return () => {
        clearTimeout(timer);
        try {
          if (sub && typeof sub.unsubscribe === "function") sub.unsubscribe();
          else client.removeChannel(channel);
        } catch (e) { /* تجاهل */ }
      };
    }
  };

  window.ATHATI_CLOUD_READY = true;
  window.Backend = CloudBackend;
})();
