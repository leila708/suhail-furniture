/* ============================================================
   أثاثي — منطق الواجهة
   - الصفحات العامة: عرض المنتجات والإعدادات من طبقة Backend
     (سحابي عند ضبط Supabase، أو محلي) مع تحديث حي عند المزامنة
   - لوحة التحكم: مصادقة، أدوار وصلاحيات، منتجات، محذوفات،
     نسخ احتياطية (Snapshots)، إعدادات، ومستخدمون
   - PWA: تسجيل Service Worker + زر التثبيت
   ============================================================ */
(function () {
  "use strict";

  const page = document.body.dataset.page || "";
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const Backend = window.Backend;

  let currentUser = null;

  /* ---------------- عناصر مشتركة ---------------- */
  const nav = $("#nav");
  const navToggle = $("#navToggle");

  if (navToggle && nav) {
    navToggle.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      navToggle.setAttribute("aria-expanded", String(open));
    });
    nav.addEventListener("click", (e) => {
      if (e.target.closest("a")) nav.classList.remove("open");
    });
  }

  const yearEl = $("#year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ---------------- Toast ---------------- */
  let toastTimer = null;
  function toast(msg, opts) {
    opts = opts || {};
    let el = $("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.className = "toast";
      el.setAttribute("role", "status");
      el.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg><span></span>';
      document.body.appendChild(el);
    }
    el.classList.toggle("toast-error", !!opts.error);
    el.querySelector("span").textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), opts.long ? 6000 : 3400);
  }

  function copyUser(user) {
    currentUser = user || null;
    return currentUser;
  }

  /* ============================================================
     محتوى الموقع القابل للتعديل (الإعدادات) + PWA
     ============================================================ */
  function bindSiteContent() {
    $$('a[href^="tel:"]').forEach((a) => {
      a.setAttribute("href", telLink());
      const span = a.querySelector("span");
      const target = span || a;
      if (/^[0-9+\s-]+$/.test((target.textContent || "").trim())) target.textContent = SITE.phone;
    });
    $$('a[href*="wa.me/"]').forEach((a) => {
      const href = a.getAttribute("href") || "";
      a.setAttribute("href", href.replace(/wa\.me\/\d+/, "wa.me/" + SITE.whatsapp));
    });
    $$("a[href]").forEach((a) => {
      const href = a.getAttribute("href") || "";
      const m = href.match(/^https:\/\/(?:www\.)?(facebook|instagram|tiktok)\.com/i);
      if (!m) return;
      const target = SITE.social && SITE.social[m[1]];
      if (target) a.setAttribute("href", target);
      else a.style.display = "none";
    });
    $$("[data-site]").forEach((el) => {
      const key = el.getAttribute("data-site");
      if (key === "address") el.textContent = SITE.address;
      else if (key === "addressFull") el.textContent = SITE.address + (SITE.city ? "، " + SITE.city : "");
      else if (key === "hours") el.textContent = SITE.hours;
      else if (key === "hoursNote") el.textContent = SITE.hoursNote;
    });
    // اسم المتجر والشعار النصي القابلان للتعديل من لوحة التحكم
    $$(".brand-text").forEach((el) => {
      const name = el.querySelector("strong");
      const tag = el.querySelector("span");
      if (name) name.textContent = SITE.name;
      if (tag) tag.textContent = SITE.tagline;
    });

    applyUiSettings();
  }

  /* ============================================================
     تحكّم المالك في تفاصيل التطبيق
     ------------------------------------------------------------
     - إخفاء/إظهار أزرار وأقسام (data-ui) حسب settings.ui.toggles
     - إضافة أزرار جديدة يحدّدها المالك (settings.ui.buttons)
     ============================================================ */
  const UI_LABELS = {
    heroCta: ["أزرار الواجهة الرئيسية", "تصفح المنتجات + واتساب"],
    trustChips: ["شارات الثقة", "أسعار معلنة · مقاسات دقيقة · توصيل وتركيب"],
    heroStats: ["شريط أرقام الواجهة", "عدد القطع والتخفيضات وسعر التوصيل"],
    headerPhone: ["زر الهاتف في الترويسة", "0662492612"],
    floatWa: ["زر واتساب العائم", "الزر الدائري أسفل الشاشة"],
    navDiscounts: ["رابط التخفيضات", "في القائمة العلوية"],
    navAdmin: ["رابط لوحة التحكم", "في القائمة العلوية"],
    addProductCta: ["زر «+ إضافة منتج جديد»", "أعلى قسم المنتجات"],
    productToolbar: ["شريط البحث والتصنيف", "البحث + الفئات + الترتيب"],
    cardActions: ["أزرار البطاقة", "اتصال و واتساب داخل كل منتج"],
    deliverySection: ["قسم التوصيل والتركيب", "أسعار التوصيل والتركيب"],
    ctaBand: ["شريط الدعوة الأخير", "«لديك قطعة أثاث قديمة؟»"],
    footerSocial: ["روابط التواصل الاجتماعي", "فيسبوك · إنستغرام · تيك توك"]
  };

  function applyUiSettings() {
    const ui = (SITE.ui && typeof SITE.ui === "object") ? SITE.ui : defaultUiSettings();
    const toggles = ui.toggles || {};

    $$("[data-ui]").forEach((el) => {
      const key = el.getAttribute("data-ui");
      if (!Object.prototype.hasOwnProperty.call(UI_LABELS, key)) return;
      el.hidden = toggles[key] === false;
    });

    // أزرار البطاقات تُبنى ديناميكيًا فتُخفى بفئة على الجذر
    document.body.classList.toggle("hide-card-actions", toggles.cardActions === false);

    // الأزرار الجديدة التي يضيفها المالك
    const host = $("#customActions");
    if (host) {
      const list = Array.isArray(ui.buttons) ? ui.buttons : [];
      host.innerHTML = list
        .map((b) => {
          const external = /^https?:/i.test(b.href);
          return `<a class="btn btn-ghost btn-lg" href="${escapeHtml(b.href)}"${external ? ' target="_blank" rel="noopener"' : ""}>${escapeHtml(b.label)}</a>`;
        })
        .join("");
      host.hidden = list.length === 0;
    }
  }

  function setupPwa() {
    // تسجيل Service Worker (يتطلب https أو localhost)
    if ("serviceWorker" in navigator) {
      const local = location.hostname === "localhost" || location.hostname === "127.0.0.1";
      if (location.protocol === "https:" || local) {
        window.addEventListener("load", () => {
          navigator.serviceWorker.register("sw.js").catch((err) => {
            console.warn("[أثاثي] تعذّر تسجيل Service Worker:", err);
          });
        });
      }
    }

    // زر تثبيت التطبيق (يظهر عندما يعرضه المتصفح، أو إرشاد على iOS)
    const actions = $(".header-actions");
    if (!actions) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "installBtn";
    btn.className = "btn btn-soft btn-install";
    btn.hidden = true;
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/></svg><span>تثبيت التطبيق</span>';
    actions.insertBefore(btn, navToggle || null);

    let deferred = null;
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferred = e;
      btn.hidden = false;
    });
    btn.addEventListener("click", async () => {
      if (deferred) {
        const promptEvent = deferred;
        deferred = null;
        btn.hidden = true;
        try {
          promptEvent.prompt();
          const choice = await promptEvent.userChoice;
          if (choice && choice.outcome === "accepted") toast("تم تثبيت «أثاثي» كتطبيق على جهازك");
        } catch (e) { /* تجاهل */ }
      } else {
        toast("لتثبيت التطبيق على الآيفون: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».", { long: true });
      }
    });
    window.addEventListener("appinstalled", () => {
      btn.hidden = true;
      toast("تم تثبيت «أثاثي» كتطبيق على جهازك");
    });

    const ua = navigator.userAgent || "";
    const isIos = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    if (isIos && !standalone) btn.hidden = false;
  }

  /* ============================================================
     مشاهد saql ثلاثية الأبعاد (WebGL 2) — الهندسة مولّدة في C++
     - مشهد صالة العرض في الواجهة الرئيسية (كل قطع المعرض)
     - عارض تفاعلي لكل قطعة داخل نافذة المنتج (شبكة القطعة وحدها)
     - سحب بالماوس/اللمس، أسهم و +/− للوحة المفاتيح، أزرار إيقاف/إعادة ضبط
     - يحترم prefers-reduced-motion ويوقف الرسم خارج الشاشة
     - عند غياب WebGL2 تبقى الصورة المولّدة من C++ ظاهرة
     ============================================================ */
  const Scene3D = (() => {
    const scene = window.SAQL_SCENE;
    const ready = !!(window.saql && scene && Array.isArray(scene.parts) && scene.parts.length);
    // أدنى مسافة آمنة لكل قطعة (محسوبة من شبكة C++ بحيث لا تُقتطع عند الدوران الكامل 360°)
    const PRODUCT_DIST = { p1: 2.75, p2: 3.16, p3: 2.07, p4: 2.38, p5: 1.34, p6: 1.66, p7: 1.8, p8: 2.17, p9: 1.64, p10: 2.57, p11: 1.06, p12: 1.36 };
    const ZOOM_MIN = 0.62, ZOOM_MAX = 1.75;

    function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

    // معرّف العرض المولّد للمنتج (فقط إن لم تكن له صورة مخصّصة)
    function productViewId(p) {
      const id = typeof saqlViewId === "function" ? saqlViewId(p) : "";
      if (!id || !scene) return "";
      return scene.parts.some((part) => part.id.indexOf(id + "_") === 0) ? id : "";
    }

    function productDistance(id) {
      return PRODUCT_DIST[id] || 2.4;
    }

    function createViewer(opts) {
      const canvas = opts.canvas;
      if (!canvas) return null;
      const wrap = opts.wrap || canvas.parentElement;
      const fail = (err) => {
        if (err) console.warn("[أثاثي] تعذّر تشغيل مشهد WebGL2:", err);
        if (wrap) { wrap.classList.remove("live"); wrap.classList.add("no-gl"); }
        canvas.hidden = true;
        return null;
      };
      if (!ready) return fail();
      let renderer;
      try {
        renderer = window.saql(canvas, opts.scene);
      } catch (err) {
        return fail(err);
      }
      if (wrap) { wrap.classList.remove("no-gl"); wrap.classList.add("live"); }
      canvas.hidden = false;

      const home = { yaw: opts.yaw, pitch: opts.pitch };
      const pMin = opts.pitchMin || 0.12, pMax = opts.pitchMax || 1.05;
      const state = {
        yaw: home.yaw, pitch: home.pitch, zoom: 1, vYaw: 0, vPitch: 0, movedAt: 0,
        paused: !!opts.paused, drag: false, inView: true, raf: 0, last: 0, px: 0, py: 0
      };
      let disposed = false;

      function distance() {
        const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
        return opts.distance(w / Math.max(1, h)) * state.zoom;
      }
      function draw() {
        if (disposed) return;
        renderer.draw({
          yaw: state.yaw,
          pitch: clamp(state.pitch, pMin, pMax),
          distance: distance(),
          progress: opts.progress || 0
        });
      }
      function spinning() {
        return !state.paused && !reduceMotion && state.inView && !document.hidden && !state.drag;
      }
      function inertia() {
        return !reduceMotion && (Math.abs(state.vYaw) > 0.0002 || Math.abs(state.vPitch) > 0.0002);
      }
      function needsFrames() { return !disposed && (spinning() || inertia()); }
      function schedule() {
        if (disposed || state.raf || !needsFrames()) return;
        state.raf = requestAnimationFrame(frame);
      }
      function wake() {
        state.last = 0;
        if (needsFrames()) schedule();
      }
      function frame(t) {
        state.raf = 0;
        if (!needsFrames()) { state.last = 0; return; }
        const dt = state.last ? Math.min(0.06, (t - state.last) / 1000) : 0.016;
        state.last = t;
        if (spinning()) state.yaw += dt * (opts.spinSpeed || 0.12);
        if (inertia()) {
          state.yaw += state.vYaw * dt * 60;
          state.pitch = clamp(state.pitch + state.vPitch * dt * 60, pMin, pMax);
          const decay = Math.pow(0.02, dt);
          state.vYaw *= decay;
          state.vPitch *= decay;
        }
        draw();
        if (needsFrames()) schedule();
      }

      function reset() {
        state.yaw = home.yaw;
        state.pitch = home.pitch;
        state.zoom = 1;
        state.vYaw = 0;
        state.vPitch = 0;
        draw();
        wake();
      }
      function zoomBy(factor) {
        state.zoom = clamp(state.zoom * factor, ZOOM_MIN, ZOOM_MAX);
        draw();
      }
      function syncPauseBtn() {
        const btn = opts.pauseBtn;
        if (!btn) return;
        btn.setAttribute("aria-pressed", String(state.paused));
        btn.textContent = state.paused ? "▶ تشغيل الدوران" : "⏸ إيقاف الدوران";
      }
      function togglePause() {
        state.paused = !state.paused;
        state.vYaw = 0;
        state.vPitch = 0;
        syncPauseBtn();
        if (state.paused) draw();
        else wake();
      }

      function onDown(e) {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        state.drag = true;
        state.px = e.clientX;
        state.py = e.clientY;
        state.vYaw = 0;
        state.vPitch = 0;
        state.movedAt = 0;
        canvas.classList.add("dragging");
        try { canvas.focus({ preventScroll: true }); } catch (_) {}
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
      }
      function onMove(e) {
        if (!state.drag) return;
        const dx = e.clientX - state.px, dy = e.clientY - state.py;
        if (!dx && !dy) return;
        state.px = e.clientX;
        state.py = e.clientY;
        const k = opts.dragSpeed || 0.0085;
        const dYaw = dx * k, dPitch = dy * k * 0.55;
        state.yaw += dYaw;
        state.pitch = clamp(state.pitch + dPitch, pMin, pMax);
        state.vYaw = dYaw;
        state.vPitch = dPitch;
        state.movedAt = performance.now();
        draw();
      }
      function endDrag(e) {
        if (!state.drag) return;
        state.drag = false;
        canvas.classList.remove("dragging");
        if (e && e.pointerId != null) {
          try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
        }
        if (reduceMotion || performance.now() - (state.movedAt || 0) > 90) {
          state.vYaw = 0;
          state.vPitch = 0;
        }
        schedule();
      }
      function onWheel(e) {
        if (!(e.ctrlKey || document.activeElement === canvas)) return;
        e.preventDefault();
        zoomBy(e.deltaY > 0 ? 1.08 : 1 / 1.08);
      }
      function onKey(e) {
        let used = true;
        switch (e.key) {
          case "ArrowLeft": state.yaw -= 0.16; state.vYaw = 0; break;
          case "ArrowRight": state.yaw += 0.16; state.vYaw = 0; break;
          case "ArrowUp": state.pitch = clamp(state.pitch - 0.08, pMin, pMax); state.vPitch = 0; break;
          case "ArrowDown": state.pitch = clamp(state.pitch + 0.08, pMin, pMax); state.vPitch = 0; break;
          case "+": case "=": state.zoom = clamp(state.zoom / 1.1, ZOOM_MIN, ZOOM_MAX); break;
          case "-": case "_": state.zoom = clamp(state.zoom * 1.1, ZOOM_MIN, ZOOM_MAX); break;
          case "0": case "Home": reset(); used = false; break;
          case " ": togglePause(); used = false; break;
          default: used = false;
        }
        if (used) {
          e.preventDefault();
          state.vYaw = 0;
          state.vPitch = 0;
          draw();
        }
      }

      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", endDrag);
      canvas.addEventListener("pointercancel", endDrag);
      canvas.addEventListener("lostpointercapture", endDrag);
      canvas.addEventListener("wheel", onWheel, { passive: false });
      canvas.addEventListener("keydown", onKey);
      window.addEventListener("pointerup", endDrag);
      window.addEventListener("pointercancel", endDrag);
      if (opts.pauseBtn) opts.pauseBtn.addEventListener("click", togglePause);
      if (opts.resetBtn) opts.resetBtn.addEventListener("click", reset);
      if (opts.zoomInBtn) opts.zoomInBtn.addEventListener("click", () => zoomBy(1 / 1.12));
      if (opts.zoomOutBtn) opts.zoomOutBtn.addEventListener("click", () => zoomBy(1.12));
      syncPauseBtn();

      let io = null, ro = null;
      if ("IntersectionObserver" in window) {
        io = new IntersectionObserver((entries) => {
          for (const en of entries) state.inView = en.isIntersecting;
          if (state.inView) wake();
        }, { threshold: 0.06 });
        io.observe(canvas);
      }
      const onResize = () => {
        if (!disposed && canvas.clientWidth > 0 && canvas.clientHeight > 0) draw();
      };
      if ("ResizeObserver" in window) {
        ro = new ResizeObserver(onResize);
        ro.observe(canvas);
      }
      window.addEventListener("resize", onResize);
      document.addEventListener("visibilitychange", wake);

      // أول رسم فوري (يعمل أيضًا مع prefers-reduced-motion)
      try {
        draw();
      } catch (err) {
        if (io) io.disconnect();
        if (ro) ro.disconnect();
        window.removeEventListener("resize", onResize);
        window.removeEventListener("pointerup", endDrag);
        window.removeEventListener("pointercancel", endDrag);
        document.removeEventListener("visibilitychange", wake);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", endDrag);
        canvas.removeEventListener("pointercancel", endDrag);
        canvas.removeEventListener("lostpointercapture", endDrag);
        canvas.removeEventListener("wheel", onWheel);
        canvas.removeEventListener("keydown", onKey);
        try { renderer.dispose(); } catch (_) {}
        return fail(err);
      }
      wake();

      function dispose() {
        if (disposed) return;
        disposed = true;
        if (state.raf) cancelAnimationFrame(state.raf);
        if (io) io.disconnect();
        if (ro) ro.disconnect();
        window.removeEventListener("resize", onResize);
        window.removeEventListener("pointerup", endDrag);
        window.removeEventListener("pointercancel", endDrag);
        document.removeEventListener("visibilitychange", wake);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", endDrag);
        canvas.removeEventListener("pointercancel", endDrag);
        canvas.removeEventListener("lostpointercapture", endDrag);
        canvas.removeEventListener("wheel", onWheel);
        canvas.removeEventListener("keydown", onKey);
        try { renderer.dispose(); } catch (_) {}
      }
      return { dispose, reset, draw, canvas };
    }

    let heroViewer = null;
    let productViewer = null;

    function initHeroScene() {
      const canvas = $("#heroScene");
      if (!canvas || heroViewer) return heroViewer;
      const wrap = canvas.closest(".scene-wrap") || canvas.parentElement;
      heroViewer = createViewer({
        canvas,
        wrap,
        scene,
        progress: 1,
        yaw: 0.62,
        pitch: 0.46,
        paused: reduceMotion,
        spinSpeed: 0.1,
        dragSpeed: 0.0068,
        // يكفي لإظهار كامل الأثاث أثناء الدوران 360° دون اقتطاع (يزداد تلقائيًا في الشاشات الضيقة)
        distance: (aspect) => Math.max(5.62, 6.1 / Math.max(0.62, aspect)),
        pauseBtn: $("#heroPause"),
        resetBtn: $("#heroReset"),
        zoomInBtn: $("#heroZoomIn"),
        zoomOutBtn: $("#heroZoomOut")
      });
      return heroViewer;
    }

    function disposeProductScene() {
      if (productViewer) {
        try { productViewer.dispose(); } catch (_) {}
        productViewer = null;
      }
    }

    function mountProductScene(p) {
      disposeProductScene();
      const view = productViewId(p);
      const canvas = $("#modalScene");
      if (!view || !canvas || !ready) return null;
      const wrap = canvas.closest(".modal-stage") || canvas.parentElement;
      const parts = scene.parts.filter((part) => part.id.indexOf(view + "_") === 0);
      productViewer = createViewer({
        canvas,
        wrap,
        scene: Object.assign({}, scene, { parts }),
        progress: 0,
        yaw: 0.62,
        pitch: 0.3,
        paused: reduceMotion,
        spinSpeed: 0.3,
        dragSpeed: 0.0095,
        distance: () => productDistance(view),
        pauseBtn: $("#modalPause"),
        resetBtn: $("#modalReset")
      });
      return productViewer;
    }

    return { ready, initHeroScene, mountProductScene, disposeProductScene, productViewId };
  })();

  /* ============================================================
     الكرت + النافذة المنبثقة + الحاسبة (صفحات الزوار)
     ============================================================ */
  function cardHTML(p) {
    const off = discountPercent(p);
    let badge = "";
    if (off) badge = `<span class="badge">-${off}%</span>`;
    else if (p.featured) badge = `<span class="badge badge-new">مميّز</span>`;

    const old = p.oldPrice && p.oldPrice > p.price
      ? `<s>${formatPrice(p.oldPrice)}</s>`
      : "";

    const freeDelivery = isFreeDelivery(p.price);
    const view = saqlViewId(p);
    const viewAttr = view ? ` data-saql-view="${escapeHtml(view)}"` : "";

    return `
      <article class="card" data-id="${escapeHtml(p.id)}" tabindex="0" aria-label="${escapeHtml(p.name)}">
        <div class="card-media">
          <img src="${escapeHtml(imgSrc(p))}"${viewAttr} alt="${escapeHtml(p.name)}" decoding="async">
          ${badge}
        </div>
        <div class="card-body">
          <span class="card-cat">${escapeHtml(p.category)}</span>
          <h3 class="card-title">${escapeHtml(p.name)}</h3>
          <p class="card-dims">
            ${SVG.ruler}
            ${escapeHtml(dimsText(p))}
          </p>
          <div class="fee-line">
            <span class="fee-chip delivery">${SVG.truck}${freeDelivery ? "توصيل مجاني" : "توصيل " + deliveryText(p)}</span>
            <span class="fee-chip install">${SVG.tools}${installText(p) === "غير مطلوب" ? "تركيب: غير مطلوب" : "تركيب " + installText(p)}</span>
          </div>
          <div class="price-row">
            <span class="price">${formatPrice(p.price)}</span>
            ${old}
          </div>
          <div class="card-actions">
            <a class="btn btn-ghost" href="${telLink()}">اتصال</a>
            <a class="btn btn-wa" href="${escapeHtml(waLink(p))}" target="_blank" rel="noopener">واتساب</a>
          </div>
        </div>
      </article>`;
  }

  function emptyHTML(title, sub, cta) {
    return `<div class="empty"><strong>${title}</strong>${sub}${cta || ""}</div>`;
  }

  /* ---------------- Modal + حاسبة التكلفة ---------------- */
  const modal = $("#productModal");
  const modalContent = $("#modalContent");
  const calcState = { qty: 1, delivery: true, install: true, product: null };

  function openModal(p) {
    if (!modal || !modalContent || !p) return;

    calcState.qty = 1;
    calcState.delivery = true;
    calcState.install = true;
    calcState.product = p;

    const off = discountPercent(p);
    const dFee = deliveryFee(p);
    const iFee = installFee(p);
    const hasInstall = iFee > 0;
    const view = Scene3D.productViewId(p);
    const viewAttr = view ? ` data-saql-view="${escapeHtml(view)}"` : "";

    Scene3D.disposeProductScene();
    modalContent.innerHTML = `
      <div class="modal-grid">
        <div class="modal-media">
          <div class="modal-stage${view ? "" : " static"}">
            <img class="modal-still" src="${escapeHtml(imgSrc(p))}"${viewAttr} alt="${escapeHtml(p.name)}" decoding="async">
            ${view ? `<canvas class="modal-canvas" id="modalScene" tabindex="0" role="img" aria-label="عرض ثلاثي الأبعاد تفاعلي لـ ${escapeHtml(p.name)} — اسحب للتدوير، والأسهم للتحكم"></canvas>
            <div class="scene-tools modal-tools">
              <button type="button" class="tool-btn" id="modalPause" aria-pressed="false" title="إيقاف أو تشغيل الدوران التلقائي">⏸ إيقاف الدوران</button>
              <button type="button" class="tool-btn" id="modalReset" title="إعادة ضبط الزاوية">↺ إعادة الضبط</button>
            </div>` : ""}
          </div>
        </div>
        <div class="modal-body">
          <span class="card-cat">${escapeHtml(p.category)}</span>
          <h2 id="modalTitle">${escapeHtml(p.name)}</h2>
          <p style="color:var(--muted);margin-bottom:0">${escapeHtml(p.desc || "قطعة أثاث متوفرة في المتجر، تواصل معنا لمزيد من التفاصيل.")}</p>

          <div class="modal-price">
            <span class="price">${formatPrice(p.price)}</span>
            ${off ? `<s>${formatPrice(p.oldPrice)}</s><span class="save">توفّر ${off}%</span>` : ""}
          </div>

          <dl class="spec-list">
            <div><dt>العرض</dt><dd>${p.w ? escapeHtml(p.w) + " سم" : "—"}</dd></div>
            <div><dt>العمق</dt><dd>${p.d ? escapeHtml(p.d) + " سم" : "—"}</dd></div>
            <div><dt>الارتفاع</dt><dd>${p.h ? escapeHtml(p.h) + " سم" : "—"}</dd></div>
            <div><dt>سعر التوصيل</dt><dd>${dFee === 0 ? "مجاني" : formatPrice(dFee)}</dd></div>
            <div><dt>سعر التركيب</dt><dd>${hasInstall ? formatPrice(iFee) : "غير مطلوب"}</dd></div>
          </dl>

          <div class="calc">
            <h4>${SVG.truck} احسب التكلفة الإجمالية</h4>

            <div class="calc-row">
              <span>الكمية</span>
              <div class="qty">
                <button type="button" data-q="-1" aria-label="تقليل الكمية">−</button>
                <output id="qtyOut">1</output>
                <button type="button" data-q="1" aria-label="زيادة الكمية">+</button>
              </div>
            </div>

            <label class="calc-check">
              <input type="checkbox" id="chkDelivery" checked>
              <span>إضافة التوصيل</span>
              <span class="val" id="deliveryVal">${dFee === 0 ? "مجاني" : formatPrice(dFee)}</span>
            </label>

            <label class="calc-check" ${hasInstall ? "" : 'style="opacity:.55"'}>
              <input type="checkbox" id="chkInstall" ${hasInstall ? "checked" : "disabled"}>
              <span>إضافة التركيب</span>
              <span class="val" id="installVal">${hasInstall ? formatPrice(iFee) : "غير مطلوب"}</span>
            </label>

            <div class="calc-total">
              <span>الإجمالي التقديري</span>
              <strong id="calcTotal">${formatPrice(p.price)}</strong>
            </div>

            <p class="calc-note" id="calcNote">يشمل السعر المختار — يُؤكَّد نهائيًا هاتفيًا.</p>
          </div>

          <div class="modal-actions">
            <a class="btn btn-primary" href="${telLink()}">${SVG.phone}<span>اتصل الآن</span></a>
            <a class="btn btn-wa" id="modalWa" href="${escapeHtml(waLink(p))}" target="_blank" rel="noopener">${SVG.whatsapp}<span>واتساب</span></a>
          </div>
          <p style="font-size:12px;color:var(--muted);margin:12px 0 0;text-align:center">
            الأسعار قابلة للتفاوض عند شراء أكثر من قطعة — التوفر يُؤكَّد هاتفيًا.
          </p>
        </div>
      </div>`;

    const qtyOut = $("#qtyOut", modalContent);
    const totalEl = $("#calcTotal", modalContent);
    const noteEl = $("#calcNote", modalContent);
    const chkD = $("#chkDelivery", modalContent);
    const chkI = $("#chkInstall", modalContent);
    const dVal = $("#deliveryVal", modalContent);
    const waBtn = $("#modalWa", modalContent);

    function update() {
      const sub = p.price * calcState.qty;
      const free = isFreeDelivery(sub);
      const dCost = calcState.delivery ? (free ? 0 : dFee) : 0;
      const iCost = calcState.install && hasInstall ? iFee : 0;
      const total = sub + dCost + iCost;

      qtyOut.textContent = calcState.qty;
      totalEl.textContent = formatPrice(total);

      if (dFee === 0) dVal.textContent = "مجاني";
      else if (free) dVal.textContent = "مجاني";
      else dVal.textContent = formatPrice(dFee);
      dVal.classList.toggle("free", dFee === 0 || free);

      if (noteEl) {
        if (calcState.delivery && free && dFee > 0) {
          noteEl.textContent = "توصيل مجاني لأن قيمة الطلب تجاوزت " + formatPrice(SITE.freeOver) + ".";
        } else if (calcState.qty > 1) {
          noteEl.textContent = `سعر القطعة × ${calcState.qty} + الخدمات المختارة.`;
        } else {
          noteEl.textContent = "يشمل السعر المختار — يُؤكَّد نهائيًا هاتفيًا.";
        }
      }

      const msg =
        `مرحباً، أستفسر عن: ${p.name} (${formatPrice(p.price)}).` +
        (calcState.qty > 1 ? `\nالكمية: ${calcState.qty}` : "") +
        (calcState.delivery ? `\nمع التوصيل${free ? " (مجاني)" : " (" + formatPrice(dFee) + ")"}` : "") +
        (calcState.install && hasInstall ? `\nمع التركيب (${formatPrice(iFee)})` : "") +
        `\nالإجمالي التقديري: ${formatPrice(total)}\nهل ما زال متوفراً؟`;

      waBtn.href = `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(msg)}`;
    }

    $$("[data-q]", modalContent).forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = calcState.qty + Number(btn.dataset.q);
        calcState.qty = Math.min(9, Math.max(1, next));
        update();
      });
    });

    chkD.addEventListener("change", () => { calcState.delivery = chkD.checked; update(); });
    chkI.addEventListener("change", () => { calcState.install = chkI.checked; update(); });

    update();
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
    if (view) Scene3D.mountProductScene(p);
  }

  function closeModal() {
    if (!modal) return;
    Scene3D.disposeProductScene();
    modal.classList.remove("open");
    document.body.style.overflow = "";
  }

  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModal();
    });
  }

  document.addEventListener("click", (e) => {
    const card = e.target.closest(".card[data-id]");
    if (!card) return;
    if (e.target.closest("a")) return;
    openModal(Store.byId(card.dataset.id));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const card = document.activeElement;
    if (card && card.classList && card.classList.contains("card")) {
      openModal(Store.byId(card.dataset.id));
    }
  });

  /* ---------------- الكتالوج ---------------- */
  function initCatalog(opts) {
    const grid = $("#productGrid");
    if (!grid) return null;

    const onlySale = !!opts.onlySale;
    const st = { q: "", cat: "all", sort: "newest" };

    const chipsBox = $("#categoryChips");
    if (chipsBox) {
      const cats = ["all"].concat(CATEGORIES);
      chipsBox.innerHTML = cats
        .map((c) => `<button class="chip-btn${c === "all" ? " active" : ""}" data-cat="${escapeHtml(c)}">${c === "all" ? "كل المنتجات" : escapeHtml(c)}</button>`)
        .join("");
      chipsBox.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-cat]");
        if (!btn) return;
        st.cat = btn.dataset.cat;
        $$(".chip-btn", chipsBox).forEach((b) => b.classList.toggle("active", b === btn));
        render();
      });
    }

    const search = $("#searchInput");
    if (search) {
      search.addEventListener("input", () => {
        st.q = search.value.trim().toLowerCase();
        render();
      });
    }

    const sortSel = $("#sortSelect");
    if (sortSel) {
      sortSel.addEventListener("change", () => {
        st.sort = sortSel.value;
        render();
      });
    }

    function bindTilt() {
      if (reduceMotion) return;
      $$(".card", grid).forEach((card) => {
        card.addEventListener("mousemove", (e) => {
          const r = card.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width - 0.5;
          const py = (e.clientY - r.top) / r.height - 0.5;
          card.style.setProperty("--ry", (px * 7).toFixed(2) + "deg");
          card.style.setProperty("--rx", (-py * 7).toFixed(2) + "deg");
        });
        card.addEventListener("mouseleave", () => {
          card.style.setProperty("--ry", "0deg");
          card.style.setProperty("--rx", "0deg");
        });
      });
    }

    function render() {
      let list = Store.all();
      if (onlySale) list = list.filter((p) => discountPercent(p) > 0);
      if (st.cat !== "all") list = list.filter((p) => p.category === st.cat);
      if (st.q) {
        list = list.filter((p) =>
          (p.name + " " + p.category + " " + (p.desc || "")).toLowerCase().includes(st.q)
        );
      }

      switch (st.sort) {
        case "price-asc": list.sort((a, b) => a.price - b.price); break;
        case "price-desc": list.sort((a, b) => b.price - a.price); break;
        case "name": list.sort((a, b) => a.name.localeCompare(b.name, "ar")); break;
        default: list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      }

      const count = $("#resultCount");
      if (count) {
        count.textContent = list.length
          ? `${list.length} قطعة${onlySale ? " عليها تخفيض" : " معروضة"}`
          : "";
      }

      grid.innerHTML = list.length
        ? list.map(cardHTML).join("")
        : emptyHTML(
            onlySale ? "لا توجد تخفيضات حاليًا" : "لا توجد نتائج مطابقة",
            onlySale ? "تصفح كل المنتجات، فقد تجد ما يناسبك بسعره الأصلي." : "جرّب تغيير الفئة أو كلمة البحث.",
            `<div style="margin-top:18px"><a class="btn btn-ghost" href="index.html#products">عرض كل المنتجات</a></div>`
          );

      bindTilt();
    }

    render();
    return { render };
  }

  /* ---------------- حركة الظهور + الميلان ثلاثي الأبعاد ---------------- */
  function initMotion() {
    if (reduceMotion) {
      $$(".reveal").forEach((el) => el.classList.add("in"));
      return;
    }

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
      $$(".reveal").forEach((el) => io.observe(el));
    } else {
      $$(".reveal").forEach((el) => el.classList.add("in"));
    }

    // شبكة أمان: لا يبقى أي قسم مخفيًا إن تأخّر رصد التمرير
    setTimeout(() => {
      $$(".reveal:not(.in)").forEach((el) => el.classList.add("in", "revealed"));
    }, 1400);
  }

  /* ============================================================
     الصفحات العامة
     ============================================================ */
  let catalog = null;

  function renderHomeStats() {
    const all = Store.all();
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set("#statProducts", all.length);
    set("#statSale", all.filter((p) => discountPercent(p) > 0).length);
    set("#heroDelivery", formatPrice(SITE.deliveryCity));
    set("#heroInstall", formatPrice(SITE.installBase));
    set("#statDelivery", formatPrice(SITE.deliveryCity));
    set("#deliveryCityAmount", formatPrice(SITE.deliveryCity));
    set("#installBaseAmount", formatPrice(SITE.installBase));
    set("#freeOverAmount", formatPrice(SITE.freeOver));
  }

  function renderSaleStats() {
    const sale = Store.all().filter((p) => discountPercent(p) > 0);
    const maxOff = sale.reduce((m, p) => Math.max(m, discountPercent(p)), 0);
    const total = sale.reduce((s, p) => s + ((p.oldPrice || 0) - p.price), 0);
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set("#saleCount", sale.length);
    set("#maxOff", maxOff + "%");
    set("#totalSave", formatPrice(total));
  }

  function renderContactInfo() {
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set("#contactDelivery", formatPrice(SITE.deliveryCity));
    set("#contactInstall", formatPrice(SITE.installBase));
    set("#contactFreeOver", formatPrice(SITE.freeOver));
  }

  async function initPublicData() {
    try {
      const res = await Backend.loadPublic();
      applySettings(res.settings || defaultSettings());
      Store.hydrate(res.products || []);
      bindSiteContent();
      if (res.offline) toast("أنت غير متصل — تُعرض آخر بيانات محفوظة على جهازك.", { long: true });
      return res;
    } catch (err) {
      toast(err && err.message ? err.message : "تعذّر تحميل بيانات المتجر", { long: true });
      Store.hydrate(seedList());
      bindSiteContent();
      return { products: Store.all(), settings: defaultSettings(), error: err };
    }
  }

  async function bootPublic() {
    await initPublicData();

    if (page === "home") {
      catalog = initCatalog({ onlySale: false });
      renderHomeStats();
    }

    if (page === "discounts") {
      catalog = initCatalog({ onlySale: true });
      renderSaleStats();
    }

    if (page === "contact") {
      renderContactInfo();
      const form = $("#contactForm");
      if (form) {
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          const name = $("#cName").value.trim();
          const phone = $("#cPhone").value.trim();
          const msg = $("#cMsg").value.trim();

          if (!name) return toast("اكتب اسمك");
          if (!msg) return toast("اكتب رسالتك");

          const text =
            `مرحباً، أنا ${name}` +
            (phone ? ` (هاتف: ${phone})` : "") +
            `.\n${msg}`;

          window.open(`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
          toast("يتم فتح واتساب لإرسال رسالتك");
          form.reset();
        });
      }
    }

    // مزامنة حية: عند تغيّر البيانات من جهاز/تبويب آخر نعيد التحميل والعرض
    let t = null;
    Backend.subscribe(() => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const res = await initPublicData();
        if (res.error) return;
        if (catalog) catalog.render();
        if (page === "home") renderHomeStats();
        if (page === "discounts") renderSaleStats();
        if (page === "contact") renderContactInfo();
      }, 350);
    });
  }

  /* ============================================================
     لوحة التحكم
     ============================================================ */
  const admin = {
    bound: false,
    data: { products: [], trash: [], snapshots: [], settings: null },
    users: [],
    usersLoaded: false,
    editingId: null,
    currentImage: null,
    tab: "products",
    settingsDirty: false
  };

  function role() {
    if (currentUser && currentUser.role) return currentUser.role;
    if (Backend.mode === "local") return Backend.demoRole();
    return "pending";
  }

  function canDo(ability) {
    return can(role(), ability);
  }

  function showFormError(id, msg) {
    const el = $(id);
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  function showAuthCard() {
    const boot = $("#bootNote");
    if (boot) boot.hidden = true;
    $("#dashApp").hidden = true;
    $("#pendingCard").hidden = true;
    $("#authCard").hidden = false;
  }

  function showPendingCard(msg) {
    const boot = $("#bootNote");
    if (boot) boot.hidden = true;
    $("#dashApp").hidden = true;
    $("#authCard").hidden = true;
    $("#pendingCard").hidden = false;
    if (msg) $("#pendingText").textContent = msg;
  }

  function showDash() {
    const boot = $("#bootNote");
    if (boot) boot.hidden = true;
    $("#authCard").hidden = true;
    $("#pendingCard").hidden = true;
    $("#dashApp").hidden = false;
  }

  function setAuthMsg(msg, ok) {
    const el = $("#authMsg");
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || "";
    el.classList.toggle("ok", !!ok);
  }

  /* ---------- تبويبات لوحة التحكم ---------- */
  function activateTab(name) {
    if (name === "users" && !(Backend.mode === "cloud" && canDo("users"))) name = "products";
    admin.tab = name;
    $$(".dash-tab").forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    $$(".dash-panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + name));
    if (name === "users") loadUsers();
    if (name === "settings") fillSettingsForm(true);
    if (name === "ui") renderUiPanel();
  }

  /* ---------- تحديث الواجهة حسب الدور ---------- */
  function applyRoleUI() {
    const r = role();
    const local = Backend.mode === "local";

    const userBox = $("#dashUser");
    if (userBox) {
      const u = currentUser || {};
      const name = u.name || (local ? "المالك (وضع تجريبي)" : "");
      const email = u.email ? `<span class="dash-email" dir="ltr">${escapeHtml(u.email)}</span>` : "";
      userBox.innerHTML =
        `<span class="dash-avatar">${SVG.user}</span>` +
        `<span class="dash-ident"><strong>${escapeHtml(name || "مستخدم")}</strong>${email}</span>` +
        `<span class="role-pill role-${escapeHtml(r)}">${escapeHtml(ROLE_LABEL[r] || r)}</span>` +
        `<span class="mode-pill ${local ? "mode-local" : "mode-cloud"}">${local ? "وضع محلي" : "سحابي متزامن"}</span>`;
    }

    const demoBox = $("#demoRoleBox");
    if (demoBox) {
      demoBox.hidden = !local;
      const sel = $("#demoRole");
      if (sel && sel.value !== r) sel.value = r;
    }

    const logoutBtn = $("#logoutBtn");
    if (logoutBtn) logoutBtn.hidden = local;

    const roleNote = $("#roleNote");
    if (roleNote) {
      roleNote.hidden = false;
      roleNote.innerHTML =
        `<strong>دورك: ${escapeHtml(ROLE_LABEL[r] || r)}</strong> — ${escapeHtml(ROLE_DESC[r] || "")}` +
        (local
          ? ' <span class="role-note-extra">هذا وضع محلي: البيانات محفوظة في هذا المتصفح فقط، والمزامنة بين تبويباته. فعّل Supabase لمزامنة كل الزوار وصلاحيات على الخادم.</span>'
          : ' <span class="role-note-extra">الصلاحيات مفروضة على الخادم (RLS + دوال آمنة) وليس في الواجهة فقط.</span>');
    }

    const modeEl = $("#statMode");
    if (modeEl) modeEl.textContent = local ? "محلي (هذا المتصفح)" : "سحابي — Supabase";
    if (modeEl) modeEl.classList.toggle("is-cloud", !local);

    const tabUsers = $("#tabUsers");
    if (tabUsers) tabUsers.hidden = !(Backend.mode === "cloud" && canDo("users"));

    // المنتجات
    const formCard = $("#productFormCard");
    if (formCard) formCard.hidden = !canDo("editProduct");
    const exportBtn = $("#exportBtn");
    if (exportBtn) exportBtn.hidden = !canDo("exportData");
    const importLabel = $("#importLabel");
    if (importLabel) importLabel.hidden = !canDo("snapshots");
    const resetBtn = $("#resetBtn");
    if (resetBtn) resetBtn.hidden = !(local && canDo("purgeProduct"));

    // النسخ
    const snapFormCard = $("#snapshotFormCard");
    if (snapFormCard) snapFormCard.hidden = !canDo("snapshots");

    // الإعدادات
    const settingsEditable = canDo("settings");
    $$("#settingsForm input").forEach((inp) => { inp.disabled = !settingsEditable; });
    const saveBtn = $("#settingsSaveBtn");
    if (saveBtn) saveBtn.hidden = !settingsEditable;

    // واجهة التطبيق (تحكم المالك)
    $$("#panel-ui input").forEach((inp) => { inp.disabled = !settingsEditable; });
    const uiSaveBtn = $("#uiSaveBtn");
    if (uiSaveBtn) uiSaveBtn.hidden = !settingsEditable;
    const uiAddBtn = $("#btnAddRow");
    if (uiAddBtn) uiAddBtn.disabled = !settingsEditable;

    if (admin.tab === "users" && tabUsers && tabUsers.hidden) activateTab("products");
  }

  /* ---------- الإحصائيات ---------- */
  function renderStats() {
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set("#statActive", admin.data.products.length);
    set("#statTrash", admin.data.trash.length);
    set("#statSnaps", admin.data.snapshots.length);
    set("#tabCountTrash", admin.data.trash.length);
    set("#tabCountSnaps", admin.data.snapshots.length);
  }

  /* ---------- جدول المنتجات ---------- */
  function renderProductsTable() {
    const body = $("#adminTableBody");
    if (!body) return;
    const list = admin.data.products;
    const canEdit = canDo("editProduct");
    const canDelete = canDo("softDelete");

    if (!list.length) {
      body.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--muted)">لا توجد منتجات بعد.</td></tr>`;
      return;
    }

    body.innerHTML = list
      .map((p) => {
        const off = discountPercent(p);
        let actions = "";
        if (canEdit) {
          actions += `<button type="button" class="icon-btn" data-edit="${escapeHtml(p.id)}" title="تعديل" aria-label="تعديل ${escapeHtml(p.name)}">${SVG.edit}</button>`;
        }
        if (canDelete) {
          actions += `<button type="button" class="icon-btn danger" data-del="${escapeHtml(p.id)}" title="نقل إلى المحذوفات" aria-label="حذف ${escapeHtml(p.name)}">${SVG.trash}</button>`;
        }
        const view = saqlViewId(p);
        const viewAttr = view ? ` data-saql-view="${escapeHtml(view)}"` : "";
        return `<tr>
          <td><img src="${escapeHtml(imgSrc(p))}"${viewAttr} alt=""></td>
          <td><strong>${escapeHtml(p.name)}</strong><br><span style="color:var(--muted);font-size:12px">${escapeHtml(p.category)}</span></td>
          <td>${formatPrice(p.price)}${off ? `<br><span style="color:var(--brand-ink);font-size:12px">-${off}%</span>` : ""}</td>
          <td style="color:var(--muted);font-size:12.5px">${escapeHtml(p.w || "-")} × ${escapeHtml(p.d || "-")} × ${escapeHtml(p.h || "-")}</td>
          <td style="font-size:12.5px;white-space:nowrap">
            <span style="color:var(--mint-dark)">${deliveryText(p)}</span><br>
            <span style="color:var(--violet)">${installText(p)}</span>
          </td>
          <td>${p.featured ? "نعم" : "—"}</td>
          <td>${actions ? `<div class="row-actions">${actions}</div>` : '<span style="color:var(--muted)">للعرض</span>'}</td>
        </tr>`;
      })
      .join("");
  }

  /* ---------- جدول المحذوفات ---------- */
  function renderTrash() {
    const body = $("#trashTableBody");
    if (!body) return;
    const list = admin.data.trash;
    const canRestore = canDo("restoreProduct");
    const canPurge = canDo("purgeProduct");

    if (!list.length) {
      body.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--muted)">المحذوفات فارغة — لا توجد منتجات محذوفة.</td></tr>`;
      return;
    }

    body.innerHTML = list
      .map((p) => {
        let actions = "";
        if (canRestore) {
          actions += `<button type="button" class="btn btn-soft btn-sm" data-restore="${escapeHtml(p.id)}">${SVG.restore}<span>استعادة</span></button>`;
        }
        if (canPurge) {
          actions += `<button type="button" class="icon-btn danger" data-purge="${escapeHtml(p.id)}" title="حذف نهائي" aria-label="حذف نهائي ${escapeHtml(p.name)}">${SVG.trash}</button>`;
        }
        const view = saqlViewId(p);
        const viewAttr = view ? ` data-saql-view="${escapeHtml(view)}"` : "";
        return `<tr>
          <td><img src="${escapeHtml(imgSrc(p))}"${viewAttr} alt=""></td>
          <td><strong>${escapeHtml(p.name)}</strong></td>
          <td>${escapeHtml(p.category)}</td>
          <td>${formatPrice(p.price)}</td>
          <td style="font-size:12.5px;color:var(--muted)">${p.deletedAt ? formatDate(p.deletedAt) : "—"}</td>
          <td>${actions ? `<div class="row-actions">${actions}</div>` : '<span style="color:var(--muted)">للعرض</span>'}</td>
        </tr>`;
      })
      .join("");
  }

  /* ---------- النسخ الاحتياطية ---------- */
  function renderSnapshots() {
    const box = $("#snapshotList");
    if (!box) return;
    const list = admin.data.snapshots;
    const canManage = canDo("snapshots");
    const canDownload = canDo("exportData");

    if (!list.length) {
      box.innerHTML = `<div class="empty"><strong>لا توجد نسخ محفوظة بعد</strong>احفظ أول نسخة من النموذج أعلاه${canManage ? "" : " — إنشاء النسخ متاح للمالك والمدير"}.</div>`;
      return;
    }

    box.innerHTML = list
      .map((s) => {
        const note = s.note ? `<p class="snap-note">${escapeHtml(s.note)}</p>` : "";
        const by = s.createdByName ? ` · بواسطة ${escapeHtml(s.createdByName)}` : "";
        let actions = "";
        if (canDownload) {
          actions += `<button type="button" class="btn btn-ghost btn-sm" data-snap-download="${escapeHtml(s.id)}">${SVG.download}<span>تنزيل</span></button>`;
        }
        if (canManage) {
          actions += `<button type="button" class="btn btn-soft btn-sm" data-snap-restore="${escapeHtml(s.id)}">${SVG.restore}<span>استرجاع</span></button>`;
          actions += `<button type="button" class="icon-btn danger" data-snap-delete="${escapeHtml(s.id)}" title="حذف النسخة" aria-label="حذف النسخة ${escapeHtml(s.label)}">${SVG.trash}</button>`;
        }
        return `<article class="snap-card">
          <div class="snap-main">
            <span class="snap-icon">${SVG.history}</span>
            <div>
              <h3>${escapeHtml(s.label)} ${s.auto ? '<span class="pill pill-auto">تلقائية</span>' : ""}</h3>
              <p class="snap-meta">
                ${formatDate(s.createdAt)} · ${s.productCount} منتج معروض · ${s.trashCount} في المحذوفات${by}
              </p>
              ${note}
            </div>
          </div>
          <div class="row-actions">${actions}</div>
        </article>`;
      })
      .join("");
  }

  /* ---------- نموذج المنتج ---------- */
  function resetProductForm() {
    admin.editingId = null;
    admin.currentImage = null;
    const form = $("#productForm");
    if (form) form.reset();
    const preview = $("#imgPreview");
    if (preview) {
      preview.classList.remove("show");
      const img = preview.querySelector("img");
      if (img) img.src = "";
    }
    showFormError("#productFormError", "");
    const title = $("#formTitle");
    if (title) title.textContent = "إضافة منتج جديد";
    const submit = $("#submitBtn");
    if (submit) submit.textContent = "حفظ المنتج";
    const cancel = $("#cancelEdit");
    if (cancel) cancel.style.display = "none";
  }

  function fillProductForm(p) {
    admin.editingId = p.id;
    admin.currentImage = p.img || null;
    const val = (id, v) => { const el = $(id); if (el) el.value = v; };
    val("#pName", p.name || "");
    val("#pCategory", p.category || "");
    val("#pPrice", p.price || "");
    val("#pOldPrice", p.oldPrice || "");
    val("#pW", p.w || "");
    val("#pD", p.d || "");
    val("#pH", p.h || "");
    val("#pDelivery", (p.delivery === null || p.delivery === undefined) ? "" : p.delivery);
    val("#pInstall", (p.installation === null || p.installation === undefined) ? "" : p.installation);
    val("#pDesc", p.desc || "");
    const feat = $("#pFeatured");
    if (feat) feat.checked = !!p.featured;
    const preview = $("#imgPreview");
    if (preview) {
      const img = preview.querySelector("img");
      if (admin.currentImage && img) {
        img.src = admin.currentImage;
        preview.classList.add("show");
      } else {
        preview.classList.remove("show");
      }
    }
    const title = $("#formTitle");
    if (title) title.textContent = "تعديل: " + p.name;
    const submit = $("#submitBtn");
    if (submit) submit.textContent = "حفظ التعديلات";
    const cancel = $("#cancelEdit");
    if (cancel) cancel.style.display = "inline-flex";
    showFormError("#productFormError", "");
    const form = $("#productForm");
    if (form && form.scrollIntoView) form.scrollIntoView({ behavior: "smooth", block: "start" });
    const name = $("#pName");
    if (name) name.focus({ preventScroll: true });
  }

  function numOrNull(id) {
    const el = $(id);
    if (!el) return null;
    const raw = el.value.trim();
    return raw === "" ? null : Number(raw);
  }

  /* ---------- نموذج الإعدادات ---------- */
  function fillSettingsForm(force) {
    if (!admin.data.settings) return;
    if (!force && admin.settingsDirty) return;
    const s = admin.data.settings;
    const val = (id, v) => { const el = $(id); if (el) el.value = v === null || v === undefined ? "" : v; };
    val("#sName", s.name);
    val("#sTagline", s.tagline);
    val("#sPhone", s.phone);
    val("#sWhatsapp", s.whatsapp);
    val("#sAddress", s.address);
    val("#sCity", s.city);
    val("#sHours", s.hours);
    val("#sHoursNote", s.hoursNote);
    val("#sDelivery", s.deliveryCity);
    val("#sInstall", s.installBase);
    val("#sFreeOver", s.freeOver);
    val("#sFacebook", s.social && s.social.facebook);
    val("#sInstagram", s.social && s.social.instagram);
    val("#sTiktok", s.social && s.social.tiktok);
    admin.settingsDirty = false;
    showFormError("#settingsFormError", "");
  }

  /* ---------- تحكّم المالك في تفاصيل التطبيق (إظهار/إخفاء + أزرار) ---------- */
  function uiSettingsNow() {
    const s = admin.data.settings;
    return s && s.ui && typeof s.ui === "object" ? validateUiSettings(s.ui) : defaultUiSettings();
  }

  function collectUiButtons() {
    const editor = $("#btnEditor");
    if (!editor) return [];
    return $$(".btn-row", editor).map((row) => ({
      label: ($('[data-field="label"]', row) || {}).value || "",
      href: ($('[data-field="href"]', row) || {}).value || ""
    }));
  }

  function renderBtnEditor(buttons) {
    const editor = $("#btnEditor");
    if (!editor) return;
    editor.innerHTML = buttons.length
      ? buttons
          .map(
            (b, i) => `<div class="btn-row" data-index="${i}">
        <input type="text" maxlength="40" placeholder="نص الزر (مثال: عروض الأسبوع)" value="${escapeHtml(b.label)}" data-field="label" aria-label="نص الزر">
        <input type="text" maxlength="300" dir="ltr" placeholder="https://example.com/…" value="${escapeHtml(b.href)}" data-field="href" aria-label="رابط الزر">
        <button type="button" class="btn-del" data-del-btn="${i}" aria-label="حذف هذا الزر">✕</button>
      </div>`
          )
          .join("")
      : `<p class="ui-empty">لا توجد أزرار مخصّصة بعد — اضغط «+ إضافة زر» ليظهر زر جديد للزوار بجانب أزرار الواجهة.</p>`;
    const add = $("#btnAddRow");
    if (add) add.disabled = buttons.length >= UI_MAX_BUTTONS;
  }

  function renderUiPanel() {
    const list = $("#uiToggleList");
    if (!list) return;
    const ui = uiSettingsNow();
    const toggles = ui.toggles || {};

    list.innerHTML = UI_KEYS.map((key) => {
      const meta = UI_LABELS[key] || [key, ""];
      const on = toggles[key] !== false;
      return `<label class="ui-item">
        <input type="checkbox" data-ui-key="${escapeHtml(key)}"${on ? " checked" : ""}>
        <span>${escapeHtml(meta[0])}<small>${escapeHtml(meta[1])}</small></span>
      </label>`;
    }).join("");

    renderBtnEditor(ui.buttons);

    const editable = canDo("settings");
    $$("#panel-ui input, #panel-ui button").forEach((el) => { el.disabled = !editable; });
    const add = $("#btnAddRow");
    if (add && editable) add.disabled = ui.buttons.length >= UI_MAX_BUTTONS;
    const save = $("#uiSaveBtn");
    if (save) save.hidden = !editable;
  }

  async function persistUiSettings(next) {
    if (!canDo("settings")) {
      toast("غير مصرح: تعديل واجهة التطبيق متاح للمالك والمدير فقط.", { error: true });
      return false;
    }
    const base = admin.data.settings || defaultSettings();
    const check = validateSettings(Object.assign({}, base, { ui: next }));
    if (!check.ok) {
      toast(firstError(check.errors), { error: true });
      return false;
    }
    const btn = $("#uiSaveBtn");
    if (btn) { btn.disabled = true; btn.textContent = "جارٍ الحفظ…"; }
    try {
      const saved = await Backend.saveSettings(check.value);
      admin.data.settings = saved;
      admin.settingsDirty = false;
      applySettings(saved);
      applyUiSettings();
      toast("تم حفظ إعدادات الواجهة — ستظهر لكل الزوار");
      return true;
    } catch (err) {
      toast((err && err && err.message) || "تعذّر حفظ إعدادات الواجهة", { error: true, long: true });
      return false;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "حفظ إعدادات الواجهة"; }
    }
  }

  // حفظ متسلسل: نقرات متتالية سريعة لا تُطغى بعضها على بعض
  let uiSaveChain = Promise.resolve();
  function saveUiSettings(next) {
    const job = () => persistUiSettings(next);
    const run = uiSaveChain.then(job, job);
    uiSaveChain = run.catch(() => false);
    return run;
  }

  // المصدر الوحيد للحقيقة أثناء الحفظ: عناصر اللوحة نفسها (محدَّثة لحظيًا)
  function readUiFromDom() {
    const ui = defaultUiSettings();
    $$("#uiToggleList [data-ui-key]").forEach((cb) => {
      if (Object.prototype.hasOwnProperty.call(ui.toggles, cb.dataset.uiKey)) {
        ui.toggles[cb.dataset.uiKey] = cb.checked;
      }
    });
    ui.buttons = collectUiButtons();
    return ui;
  }

  // حفظ مؤجَّل: تغييرات متتابعة سريعة تُدمج في كتابة واحدة
  let uiSaveTimer = null;
  function scheduleUiSave() {
    admin.settingsDirty = true;
    clearTimeout(uiSaveTimer);
    uiSaveTimer = setTimeout(() => { uiSaveTimer = null; saveUiSettings(readUiFromDom()); }, 600);
  }
  function flushUiSave() {
    if (uiSaveTimer) { clearTimeout(uiSaveTimer); uiSaveTimer = null; return saveUiSettings(readUiFromDom()); }
    return Promise.resolve(true);
  }

  /* ---------- المستخدمون (المالك) ---------- */
  async function loadUsers() {
    const body = $("#usersTableBody");
    if (!body) return;
    if (!(Backend.mode === "cloud" && canDo("users"))) {
      body.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:26px;color:var(--muted)">إدارة المستخدمين متاحة للمالك في الوضع السحابي فقط.</td></tr>`;
      return;
    }
    body.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:26px;color:var(--muted)">جارٍ تحميل المستخدمين…</td></tr>`;
    try {
      admin.users = await Backend.listUsers();
      admin.usersLoaded = true;
      renderUsers();
    } catch (err) {
      body.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:26px;color:var(--muted)">${escapeHtml(err.message || "تعذّر تحميل المستخدمين")}</td></tr>`;
    }
  }

  function renderUsers() {
    const body = $("#usersTableBody");
    if (!body) return;
    if (!admin.users.length) {
      body.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:26px;color:var(--muted)">لا يوجد مستخدمون بعد.</td></tr>`;
      return;
    }
    const roles = ["owner", "admin", "editor", "viewer", "pending"];
    body.innerHTML = admin.users
      .map((u) => {
        const isMe = currentUser && u.id === currentUser.id;
        const opts = roles
          .map((r) => `<option value="${r}"${u.role === r ? " selected" : ""}>${ROLE_LABEL[r]}${r === "pending" ? "" : ""}</option>`)
          .join("");
        return `<tr>
          <td dir="ltr" style="text-align:right">${escapeHtml(u.email || "—")}${isMe ? ' <span class="pill">أنت</span>' : ""}</td>
          <td>${escapeHtml(u.full_name || "—")}</td>
          <td><select class="user-role" data-user="${escapeHtml(u.id)}" aria-label="دور ${escapeHtml(u.email || "")}">${opts}</select></td>
          <td style="font-size:12.5px;color:var(--muted)">${u.created_at ? formatDate(u.created_at) : "—"}</td>
        </tr>`;
      })
      .join("");
  }

  /* ---------- تحميل بيانات اللوحة وعرضها ---------- */
  let adminRefreshing = false;
  let adminRefreshQueued = false;

  async function refreshAdmin(opts) {
    opts = opts || {};
    if (adminRefreshing) {
      adminRefreshQueued = true;
      return;
    }
    adminRefreshing = true;
    try {
      const res = await Backend.loadAdmin();
      admin.data = {
        products: res.products || [],
        trash: res.trash || [],
        snapshots: res.snapshots || [],
        settings: res.settings || validateSettings({}).value
      };
      if (res.user) copyUser(res.user);
      if (Backend.mode === "local") copyUser(await Backend.getSession());

      applyRoleUI();
      renderStats();
      renderProductsTable();
      renderTrash();
      renderSnapshots();
      fillSettingsForm(!admin.settingsDirty);
      if (admin.tab === "users") loadUsers();
    } catch (err) {
      const msg = (err && err.message) || "تعذّر تحميل لوحة التحكم";
      if (Backend.mode === "cloud" && /تسجيل الدخول|انتهت جلسة|بانتظار/.test(msg)) {
        if (/بانتظار/.test(msg)) showPendingCard(msg);
        else showAuthCard();
      } else if (opts.toast !== false) {
        toast(msg, { error: true, long: true });
      }
    } finally {
      adminRefreshing = false;
      if (adminRefreshQueued) {
        adminRefreshQueued = false;
        refreshAdmin({ toast: false });
      }
    }
  }

  /* ---------- أدوات التنزيل والاستيراد ---------- */
  function fileSafe(s) {
    return String(s || "")
      .replace(/[\\/:*?"<>|\s]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "نسخة";
  }

  function downloadJSON(filename, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    const url = window.URL["createObjectURL"](blob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => window.URL["revokeObjectURL"](url), 5000);
  }

  function exportPayload() {
    return {
      app: "أثاثي",
      version: 1,
      exportedAt: new Date().toISOString(),
      products: admin.data.products,
      trash: admin.data.trash,
      settings: admin.data.settings
    };
  }

  /* ---------- ربط أحداث لوحة التحكم (مرة واحدة) ---------- */
  function bindAdminStatic() {
    if (admin.bound) return;
    admin.bound = true;

    /* المصادقة */
    $$("[data-auth-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.authTab;
        $$("[data-auth-tab]").forEach((b) => {
          const on = b === btn;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", String(on));
        });
        $("#loginForm").hidden = mode !== "login";
        $("#signupForm").hidden = mode !== "signup";
        setAuthMsg("");
      });
    });

    const loginForm = $("#loginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        setAuthMsg("");
        const email = $("#loginEmail").value;
        const password = $("#loginPassword").value;
        const btn = $("#loginBtn");
        btn.disabled = true;
        btn.textContent = "جارٍ الدخول…";
        try {
          const user = await Backend.signIn(email, password);
          copyUser(user);
          loginForm.reset();
          await bootAdmin();
        } catch (err) {
          setAuthMsg(err.message || "تعذّر تسجيل الدخول");
        } finally {
          btn.disabled = false;
          btn.textContent = "دخول";
        }
      });
    }

    const signupForm = $("#signupForm");
    if (signupForm) {
      signupForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        setAuthMsg("");
        const name = $("#signupName").value;
        const email = $("#signupEmail").value;
        const password = $("#signupPassword").value;
        const btn = $("#signupBtn");
        btn.disabled = true;
        btn.textContent = "جارٍ إنشاء الحساب…";
        try {
          const res = await Backend.signUp(email, password, name);
          if (res.needsConfirmation) {
            signupForm.reset();
            setAuthMsg("تم إنشاء الحساب. افتح بريدك الإلكتروني وأكّد الحساب ثم سجّل الدخول. أول حساب يُنشأ يصبح المالك.", true);
          } else {
            copyUser(res.user);
            signupForm.reset();
            await bootAdmin();
          }
        } catch (err) {
          setAuthMsg(err.message || "تعذّر إنشاء الحساب");
        } finally {
          btn.disabled = false;
          btn.textContent = "إنشاء الحساب";
        }
      });
    }

    const pendingRefresh = $("#pendingRefresh");
    if (pendingRefresh) {
      pendingRefresh.addEventListener("click", async () => {
        pendingRefresh.disabled = true;
        try {
          const user = await Backend.getSession();
          copyUser(user);
          await bootAdmin();
        } finally {
          pendingRefresh.disabled = false;
        }
      });
    }

    ["#pendingLogout", "#logoutBtn"].forEach((sel) => {
      const el = $(sel);
      if (!el) return;
      el.addEventListener("click", async () => {
        try { await Backend.signOut(); } catch (e) { /* تجاهل */ }
        copyUser(null);
        location.reload();
      });
    });

    /* تبديل الدور التجريبي (الوضع المحلي فقط) */
    const demoRole = $("#demoRole");
    if (demoRole) {
      demoRole.addEventListener("change", async () => {
        try {
          const newRole = await Backend.setDemoRole(demoRole.value);
          copyUser(await Backend.getSession());
          toast("الدور التجريبي الآن: " + (ROLE_LABEL[newRole] || newRole));
          resetProductForm();
          await refreshAdmin();
          if (admin.tab === "users") activateTab("products");
        } catch (err) {
          toast(err.message, { error: true });
        }
      });
    }

    /* التبويبات */
    const tabs = $("#dashTabs");
    if (tabs) {
      tabs.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-tab]");
        if (!btn) return;
        activateTab(btn.dataset.tab);
      });
    }

    /* نموذج المنتج */
    const catSelect = $("#pCategory");
    if (catSelect) {
      catSelect.innerHTML =
        '<option value="">اختر الفئة…</option>' +
        CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
    }

    const fileInput = $("#pImage");
    const preview = $("#imgPreview");
    if (fileInput) {
      fileInput.addEventListener("change", () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
          toast("الملف المختار ليس صورة", { error: true });
          fileInput.value = "";
          return;
        }
        if (file.size > 15 * 1024 * 1024) {
          toast("حجم الصورة كبير جدًا (الحد 15 ميغابايت)", { error: true });
          fileInput.value = "";
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxW = 900;
            const scale = Math.min(1, maxW / img.width);
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            let out = canvas["toDataURL"]("image/jpeg", 0.82);
            if (out.length > 1400000) out = canvas["toDataURL"]("image/jpeg", 0.66);
            if (out.length > 1500000) {
              toast("الصورة كبيرة جدًا حتى بعد الضغط — اختر صورة أصغر", { error: true });
              fileInput.value = "";
              return;
            }
            admin.currentImage = out;
            if (preview) {
              preview.querySelector("img").src = out;
              preview.classList.add("show");
            }
          };
          img.onerror = () => toast("تعذّر قراءة الصورة المختارة", { error: true });
          img.src = reader.result;
        };
        reader["readAsDataURL"](file);
      });
    }

    const productForm = $("#productForm");
    if (productForm) {
      productForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        showFormError("#productFormError", "");
        if (!canDo("editProduct")) {
          showFormError("#productFormError", "غير مصرح: دورك الحالي لا يملك صلاحية إضافة أو تعديل المنتجات.");
          return;
        }

        const data = {
          name: $("#pName").value.trim(),
          category: $("#pCategory").value,
          price: Number($("#pPrice").value),
          oldPrice: $("#pOldPrice").value.trim() === "" ? null : Number($("#pOldPrice").value),
          w: numOrNull("#pW"),
          d: numOrNull("#pD"),
          h: numOrNull("#pH"),
          delivery: numOrNull("#pDelivery"),
          installation: numOrNull("#pInstall"),
          desc: $("#pDesc").value.trim(),
          featured: $("#pFeatured").checked
        };
        if (admin.currentImage) data.img = admin.currentImage;
        if (admin.editingId) data.id = admin.editingId;

        // تحقق فوري على المتصفح (نفس قواعد الخادم) قبل الإرسال
        const check = validateProduct(data);
        if (!check.ok) {
          const msg = firstError(check.errors);
          showFormError("#productFormError", msg);
          toast(msg, { error: true });
          return;
        }

        const btn = $("#submitBtn");
        const wasEditing = !!admin.editingId;
        btn.disabled = true;
        btn.textContent = "جارٍ الحفظ…";
        try {
          await Backend.saveProduct(data);
          toast(wasEditing ? "تم تحديث المنتج بنجاح" : "تمت إضافة المنتج بنجاح — سيظهر لكل الزوار");
          resetProductForm();
          await refreshAdmin();
        } catch (err) {
          const msg = (err && err.message) || "تعذّر حفظ المنتج";
          showFormError("#productFormError", msg);
          toast(msg, { error: true, long: true });
        } finally {
          btn.disabled = false;
          btn.textContent = wasEditing ? "حفظ التعديلات" : "حفظ المنتج";
        }
      });
    }

    const cancelBtn = $("#cancelEdit");
    if (cancelBtn) cancelBtn.addEventListener("click", resetProductForm);

    /* جدول المنتجات: تعديل / حذف */
    const adminBody = $("#adminTableBody");
    if (adminBody) {
      adminBody.addEventListener("click", async (e) => {
        const editBtn = e.target.closest("[data-edit]");
        const delBtn = e.target.closest("[data-del]");

        if (editBtn) {
          if (!canDo("editProduct")) return toast("غير مصرح: لا تملك صلاحية التعديل.", { error: true });
          const p = admin.data.products.find((x) => x.id === editBtn.dataset.edit);
          if (p) fillProductForm(p);
        }

        if (delBtn) {
          if (!canDo("softDelete")) return toast("غير مصرح: الحذف متاح للمالك والمدير فقط.", { error: true });
          const p = admin.data.products.find((x) => x.id === delBtn.dataset.del);
          if (!p) return;
          if (!confirm(`نقل «${p.name}» إلى المحذوفات؟\nلن يظهر للزوار، ويمكنك استعادته من تبويب المحذوفات.`)) return;
          try {
            await Backend.softDelete(p.id);
            if (admin.editingId === p.id) resetProductForm();
            toast("نُقل المنتج إلى المحذوفات — يمكنك استعادته في أي وقت");
            await refreshAdmin();
          } catch (err) {
            toast((err && err.message) || "تعذّر حذف المنتج", { error: true, long: true });
          }
        }
      });
    }

    /* جدول المحذوفات: استعادة / حذف نهائي */
    const trashBody = $("#trashTableBody");
    if (trashBody) {
      trashBody.addEventListener("click", async (e) => {
        const restoreBtn = e.target.closest("[data-restore]");
        const purgeBtn = e.target.closest("[data-purge]");

        if (restoreBtn) {
          if (!canDo("restoreProduct")) return toast("غير مصرح: الاستعادة متاحة للمالك والمدير فقط.", { error: true });
          const p = admin.data.trash.find((x) => x.id === restoreBtn.dataset.restore);
          if (!p) return;
          if (!confirm(`استعادة «${p.name}» إلى المنتجات المعروضة؟`)) return;
          try {
            await Backend.restoreProduct(p.id);
            toast("تمت استعادة المنتج بنجاح");
            await refreshAdmin();
          } catch (err) {
            toast((err && err.message) || "تعذّرت الاستعادة", { error: true, long: true });
          }
        }

        if (purgeBtn) {
          if (!canDo("purgeProduct")) return toast("غير مصرح: الحذف النهائي للمالك فقط.", { error: true });
          const p = admin.data.trash.find((x) => x.id === purgeBtn.dataset.purge);
          if (!p) return;
          if (!confirm(`حذف «${p.name}» نهائيًا؟\nلا يمكن التراجع عن هذا الإجراء.`)) return;
          try {
            await Backend.purgeProduct(p.id);
            toast("تم حذف المنتج نهائيًا");
            await refreshAdmin();
          } catch (err) {
            toast((err && err.message) || "تعذّر الحذف النهائي", { error: true, long: true });
          }
        }
      });
    }

    /* نموذج حفظ نسخة */
    const snapshotForm = $("#snapshotForm");
    if (snapshotForm) {
      snapshotForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        showFormError("#snapshotFormError", "");
        if (!canDo("snapshots")) {
          showFormError("#snapshotFormError", "غير مصرح: إنشاء النسخ متاح للمالك والمدير فقط.");
          return;
        }
        const label = $("#snapLabel").value.trim();
        const note = $("#snapNote").value.trim();
        if (label.length > 80) return showFormError("#snapshotFormError", "اسم النسخة يجب ألا يتجاوز 80 حرفًا");
        if (note.length > 300) return showFormError("#snapshotFormError", "الملاحظة يجب ألا تتجاوز 300 حرف");
        if (hasAngles(label) || hasAngles(note)) return showFormError("#snapshotFormError", "الرموز < و > غير مسموحة");
        const btn = $("#snapCreateBtn");
        btn.disabled = true;
        btn.textContent = "جارٍ حفظ النسخة…";
        try {
          const snap = await Backend.createSnapshot({ label, note });
          $("#snapLabel").value = "";
          $("#snapNote").value = "";
          toast(`تم حفظ النسخة «${snap.label}» (${snap.productCount} منتجًا، ${snap.trashCount} محذوفًا)`);
          await refreshAdmin();
        } catch (err) {
          const msg = (err && err.message) || "تعذّر حفظ النسخة";
          showFormError("#snapshotFormError", msg);
          toast(msg, { error: true, long: true });
        } finally {
          btn.disabled = false;
          btn.textContent = "حفظ نسخة الآن";
        }
      });
    }

    /* قائمة النسخ: تنزيل / استرجاع / حذف */
    const snapList = $("#snapshotList");
    if (snapList) {
      snapList.addEventListener("click", async (e) => {
        const dlBtn = e.target.closest("[data-snap-download]");
        const rsBtn = e.target.closest("[data-snap-restore]");
        const delBtn = e.target.closest("[data-snap-delete]");

        if (dlBtn) {
          if (!canDo("exportData")) return toast("غير مصرح", { error: true });
          try {
            const snap = await Backend.getSnapshot(dlBtn.dataset.snapDownload);
            const payload = {
              app: "أثاثي",
              version: 1,
              exportedAt: new Date().toISOString(),
              label: snap.label,
              note: snap.note || "",
              products: (snap.data && snap.data.products) || [],
              trash: (snap.data && snap.data.trash) || [],
              settings: (snap.data && snap.data.settings) || {}
            };
            downloadJSON(`نسخة-أثاثي-${fileSafe(snap.label)}.json`, payload);
            toast("تم تنزيل النسخة كملف JSON");
          } catch (err) {
            toast((err && err.message) || "تعذّر تنزيل النسخة", { error: true, long: true });
          }
        }

        if (rsBtn) {
          if (!canDo("snapshots")) return toast("غير مصرح: الاسترجاع متاح للمالك والمدير فقط.", { error: true });
          const s = admin.data.snapshots.find((x) => x.id === rsBtn.dataset.snapRestore);
          if (!s) return;
          if (!confirm(`استرجاع النسخة «${s.label}»؟\nسيُستبدل المحتوى الحالي (المنتجات + المحذوفات + الإعدادات) بما في النسخة.\nستُنشأ نسخة أمان تلقائية للوضع الحالي أولًا.`)) return;
          rsBtn.disabled = true;
          try {
            const res = await Backend.restoreSnapshot(s.id);
            toast(`تم الاسترجاع: ${res.products} منتجًا معروضًا و${res.trash} في المحذوفات — مع نسخة أمان تلقائية`);
            resetProductForm();
            admin.settingsDirty = false;
            await refreshAdmin();
          } catch (err) {
            toast((err && err.message) || "تعذّر الاسترجاع", { error: true, long: true });
          } finally {
            rsBtn.disabled = false;
          }
        }

        if (delBtn) {
          if (!canDo("snapshots")) return toast("غير مصرح: حذف النسخ متاح للمالك والمدير فقط.", { error: true });
          const s = admin.data.snapshots.find((x) => x.id === delBtn.dataset.snapDelete);
          if (!s) return;
          if (!confirm(`حذف النسخة «${s.label}» من السجل؟\nلن يتأثر المحتوى الحالي.`)) return;
          try {
            await Backend.deleteSnapshot(s.id);
            toast("تم حذف النسخة من السجل");
            await refreshAdmin();
          } catch (err) {
            toast((err && err.message) || "تعذّر حذف النسخة", { error: true, long: true });
          }
        }
      });
    }

    /* نموذج الإعدادات */
    const settingsForm = $("#settingsForm");
    if (settingsForm) {
      settingsForm.addEventListener("input", () => { admin.settingsDirty = true; });
      settingsForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        showFormError("#settingsFormError", "");
        if (!canDo("settings")) {
          showFormError("#settingsFormError", "غير مصرح: تعديل الإعدادات متاح للمالك والمدير فقط.");
          return;
        }
        const data = {
          name: $("#sName").value.trim(),
          tagline: $("#sTagline").value.trim(),
          phone: $("#sPhone").value.trim(),
          whatsapp: $("#sWhatsapp").value.trim(),
          address: $("#sAddress").value.trim(),
          city: $("#sCity").value.trim(),
          hours: $("#sHours").value.trim(),
          hoursNote: $("#sHoursNote").value.trim(),
          deliveryCity: Number($("#sDelivery").value),
          installBase: Number($("#sInstall").value),
          freeOver: Number($("#sFreeOver").value),
          social: {
            facebook: $("#sFacebook").value.trim(),
            instagram: $("#sInstagram").value.trim(),
            tiktok: $("#sTiktok").value.trim()
          },
          // إعدادات الواجهة التي يديرها المالك من تبويب «واجهة التطبيق»
          ui: admin.data.settings && admin.data.settings.ui ? admin.data.settings.ui : defaultUiSettings()
        };
        const check = validateSettings(data);
        if (!check.ok) {
          const msg = firstError(check.errors);
          showFormError("#settingsFormError", msg);
          toast(msg, { error: true });
          return;
        }
        const btn = $("#settingsSaveBtn");
        btn.disabled = true;
        btn.textContent = "جارٍ الحفظ…";
        try {
          const saved = await Backend.saveSettings(check.value);
          admin.data.settings = saved;
          admin.settingsDirty = false;
          fillSettingsForm(true);
          toast("تم حفظ الإعدادات — ستظهر لكل الزوار");
          await refreshAdmin();
        } catch (err) {
          const msg = (err && err.message) || "تعذّر حفظ الإعدادات";
          showFormError("#settingsFormError", msg);
          toast(msg, { error: true, long: true });
        } finally {
          btn.disabled = false;
          btn.textContent = "حفظ الإعدادات";
        }
      });
    }

    /* تحكّم المالك في تفاصيل التطبيق: إظهار/إخفاء + أزرار جديدة */
    const uiPanel = $("#panel-ui");
    if (uiPanel) {
      uiPanel.addEventListener("change", (e) => {
        if (e.target.closest("[data-ui-key]")) scheduleUiSave();
      });

      uiPanel.addEventListener("click", (e) => {
        const del = e.target.closest("[data-del-btn]");
        if (del) {
          const rows = collectUiButtons();
          rows.splice(Number(del.dataset.delBtn), 1);
          renderBtnEditor(rows);
          admin.settingsDirty = true;
          return;
        }
        if (e.target.closest("#btnAddRow")) {
          const rows = collectUiButtons();
          if (rows.length >= UI_MAX_BUTTONS) return;
          rows.push({ label: "", href: "" });
          renderBtnEditor(rows);
          admin.settingsDirty = true;
          const inputs = $$('#btnEditor [data-field="label"]');
          const last = inputs[inputs.length - 1];
          if (last) last.focus();
        }
      });

      const uiSave = $("#uiSaveBtn");
      if (uiSave) {
        uiSave.addEventListener("click", async () => {
          const ok = await flushUiSave();
          if (ok) renderUiPanel();
        });
      }
    }

    /* جدول المستخدمين: تغيير الدور */
    const usersBody = $("#usersTableBody");
    if (usersBody) {
      usersBody.addEventListener("change", async (e) => {
        const sel = e.target.closest(".user-role");
        if (!sel) return;
        if (!canDo("users")) return toast("غير مصرح: إدارة الأدوار للمالك فقط.", { error: true });
        const uid = sel.dataset.user;
        const newRole = sel.value;
        const u = admin.users.find((x) => x.id === uid);
        if (!u) return;
        if (!confirm(`تغيير دور «${u.email || u.full_name}» من «${ROLE_LABEL[u.role]}» إلى «${ROLE_LABEL[newRole]}»؟`)) {
          sel.value = u.role;
          return;
        }
        sel.disabled = true;
        try {
          await Backend.setUserRole(uid, newRole);
          toast("تم تحديث دور المستخدم");
          await loadUsers();
        } catch (err) {
          toast((err && err.message) || "تعذّر تحديث الدور", { error: true, long: true });
          sel.value = u.role;
        } finally {
          sel.disabled = false;
        }
      });
    }

    const usersRefresh = $("#usersRefresh");
    if (usersRefresh) usersRefresh.addEventListener("click", () => loadUsers());

    /* تنزيل نسخة كاملة / استيراد / استعادة الأصل */
    const exportBtn = $("#exportBtn");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        if (!canDo("exportData")) return toast("غير مصرح", { error: true });
        downloadJSON(`نسخة-أثاثي-${new Date().toISOString().slice(0, 10)}.json`, exportPayload());
        toast("تم تنزيل نسخة كاملة (منتجات + محذوفات + إعدادات)");
      });
    }

    const importInput = $("#importFile");
    if (importInput) {
      importInput.addEventListener("change", () => {
        const file = importInput.files && importInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
          importInput.value = "";
          let data;
          try {
            data = JSON.parse(reader.result);
          } catch (err) {
            return toast("ملف غير صالح — تعذّر قراءة JSON", { error: true });
          }
          if (!data || typeof data !== "object") return toast("ملف النسخة غير صالح", { error: true });
          if (!canDo("snapshots")) return toast("غير مصرح: الاستيراد متاح للمالك والمدير فقط.", { error: true });
          if (!confirm("سيُستورد الملف وتُستبدل المنتجات والمحذوفات والإعدادات.\nستُنشأ نسخة أمان تلقائية للوضع الحالي أولًا. متابعة؟")) return;
          try {
            const label = ("قبل استيراد " + file.name).replace(/[<>]/g, "").slice(0, 80);
            const res = await Backend.importAll(data, label);
            toast(`تم الاستيراد: ${res.products} منتجًا معروضًا و${res.trash} في المحذوفات — مع نسخة أمان تلقائية`);
            resetProductForm();
            admin.settingsDirty = false;
            await refreshAdmin();
          } catch (err) {
            toast((err && err.message) || "تعذّر الاستيراد", { error: true, long: true });
          }
        };
        reader.readAsText(file);
      });
    }

    const resetBtn = $("#resetBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", async () => {
        if (!(Backend.mode === "local" && canDo("purgeProduct"))) {
          return toast("غير مصرح: استعادة المنتجات الأصلية متاحة للمالك في الوضع المحلي.", { error: true });
        }
        if (!confirm("سيتم استبدال المنتجات والمحذوفات والإعدادات بالنسخة الأصلية.\nستُنشأ نسخة أمان تلقائية للوضع الحالي أولًا. متابعة؟")) return;
        try {
          await Backend.resetToSeed();
          toast("تمت استعادة المنتجات الأصلية — ويمكنك الرجوع عبر نسخة الأمان");
          resetProductForm();
          admin.settingsDirty = false;
          await refreshAdmin();
        } catch (err) {
          toast((err && err.message) || "تعذّرت الاستعادة", { error: true, long: true });
        }
      });
    }
  }

  async function bootAdmin() {
    bindAdminStatic();
    showFormError("#productFormError", "");
    showFormError("#snapshotFormError", "");
    showFormError("#settingsFormError", "");

    if (Backend.mode === "cloud" && !currentUser) {
      currentUser = await Backend.getSession();
      if (!currentUser) {
        showAuthCard();
        return;
      }
    }
    if (!currentUser) currentUser = await Backend.getSession();

    if (!currentUser || !can(currentUser.role, "viewAdmin")) {
      if (Backend.mode === "cloud" && currentUser && currentUser.role === "pending") showPendingCard();
      else showAuthCard();
      return;
    }

    await refreshAdmin({ toast: false });
    if (!admin.data.settings) {
      // فشل تحميل البيانات (مثلًا انقطاع الشبكة دون كاش)
      return;
    }
    showDash();
    applyRoleUI();
    activateTab(admin.tab);

    // مزامنة حية بين الأجهزة/التبويبات
    let t = null;
    Backend.subscribe(() => {
      clearTimeout(t);
      t = setTimeout(() => { refreshAdmin({ toast: false }); }, 400);
    });
  }

  /* ============================================================
     الإقلاع
     ============================================================ */
  // مشهد الصالة ثلاثي الأبعاد يعمل فورًا دون انتظار جلب البيانات
  Scene3D.initHeroScene();

  (async function boot() {
    setupPwa();

    try {
      await Backend.init();
    } catch (err) {
      console.warn("[أثاثي] init:", err);
    }

    if (page === "admin") {
      await bootAdmin();
      initMotion();
      return;
    }

    await bootPublic();
    initMotion();
  })();
})();
