/* ============================================================
   أثاثي — منطق الواجهة
   ============================================================ */
(function () {
  "use strict";

  const page = document.body.dataset.page || "";
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  function toast(msg) {
    let el = $("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.className = "toast";
      el.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg><span></span>';
      document.body.appendChild(el);
    }
    el.querySelector("span").textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }

  /* ---------------- كرت المنتج ---------------- */
  function cardHTML(p) {
    const off = discountPercent(p);
    let badge = "";
    if (off) badge = `<span class="badge">-${off}%</span>`;
    else if (p.featured) badge = `<span class="badge badge-new">مميّز</span>`;

    const old = p.oldPrice && p.oldPrice > p.price
      ? `<s>${formatPrice(p.oldPrice)}</s>`
      : "";

    const freeDelivery = isFreeDelivery(p.price);

    return `
      <article class="card" data-id="${p.id}" tabindex="0" aria-label="${escapeHtml(p.name)}">
        <div class="card-media">
          <img src="${imgSrc(p)}" alt="${escapeHtml(p.name)}" loading="lazy">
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
            <a class="btn btn-wa" href="${waLink(p)}" target="_blank" rel="noopener">واتساب</a>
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
  const state = { qty: 1, delivery: true, install: true, product: null };

  function openModal(p) {
    if (!modal || !modalContent || !p) return;

    state.qty = 1;
    state.delivery = true;
    state.install = true;
    state.product = p;

    const off = discountPercent(p);
    const dFee = deliveryFee(p);
    const iFee = installFee(p);
    const hasInstall = iFee > 0;

    modalContent.innerHTML = `
      <div class="modal-grid">
        <div class="modal-media"><img src="${imgSrc(p)}" alt="${escapeHtml(p.name)}"></div>
        <div class="modal-body">
          <span class="card-cat">${escapeHtml(p.category)}</span>
          <h2 id="modalTitle">${escapeHtml(p.name)}</h2>
          <p style="color:var(--muted);margin-bottom:0">${escapeHtml(p.desc || "قطعة أثاث متوفرة في المتجر، تواصل معنا لمزيد من التفاصيل.")}</p>

          <div class="modal-price">
            <span class="price">${formatPrice(p.price)}</span>
            ${off ? `<s>${formatPrice(p.oldPrice)}</s><span class="save">توفّر ${off}%</span>` : ""}
          </div>

          <dl class="spec-list">
            <div><dt>العرض</dt><dd>${p.w ? p.w + " سم" : "—"}</dd></div>
            <div><dt>العمق</dt><dd>${p.d ? p.d + " سم" : "—"}</dd></div>
            <div><dt>الارتفاع</dt><dd>${p.h ? p.h + " سم" : "—"}</dd></div>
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
            <a class="btn btn-wa" id="modalWa" href="${waLink(p)}" target="_blank" rel="noopener">${SVG.whatsapp}<span>واتساب</span></a>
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
    const iVal = $("#installVal", modalContent);
    const waBtn = $("#modalWa", modalContent);

    function update() {
      const sub = p.price * state.qty;
      const free = isFreeDelivery(sub);
      const dCost = state.delivery ? (free ? 0 : dFee) : 0;
      const iCost = state.install && hasInstall ? iFee : 0;
      const total = sub + dCost + iCost;

      qtyOut.textContent = state.qty;
      totalEl.textContent = formatPrice(total);

      if (dFee === 0) dVal.textContent = "مجاني";
      else if (free) dVal.textContent = "مجاني";
      else dVal.textContent = formatPrice(dFee);
      dVal.classList.toggle("free", dFee === 0 || free);

      if (noteEl) {
        if (state.delivery && free && dFee > 0) {
          noteEl.textContent = "توصيل مجاني لأن قيمة الطلب تجاوزت " + formatPrice(SITE.freeOver) + ".";
        } else if (state.qty > 1) {
          noteEl.textContent = `سعر القطعة × ${state.qty} + الخدمات المختارة.`;
        } else {
          noteEl.textContent = "يشمل السعر المختار — يُؤكَّد نهائيًا هاتفيًا.";
        }
      }

      const msg =
        `مرحباً، أستفسر عن: ${p.name} (${formatPrice(p.price)}).` +
        (state.qty > 1 ? `\nالكمية: ${state.qty}` : "") +
        (state.delivery ? `\nمع التوصيل${free ? " (مجاني)" : " (" + formatPrice(dFee) + ")"}` : "") +
        (state.install && hasInstall ? `\nمع التركيب (${formatPrice(iFee)})` : "") +
        `\nالإجمالي التقديري: ${formatPrice(total)}\nهل ما زال متوفراً؟`;

      waBtn.href = `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(msg)}`;
    }

    $$("[data-q]", modalContent).forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = state.qty + Number(btn.dataset.q);
        state.qty = Math.min(9, Math.max(1, next));
        update();
      });
    });

    chkD.addEventListener("change", () => { state.delivery = chkD.checked; update(); });
    chkI.addEventListener("change", () => { state.install = chkI.checked; update(); });

    update();
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    if (!modal) return;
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

  /* ---------------- كتالوج ---------------- */
  function initCatalog(opts) {
    const grid = $("#productGrid");
    if (!grid) return;

    const onlySale = !!opts.onlySale;
    const st = { q: "", cat: "all", sort: "newest" };

    const chipsBox = $("#categoryChips");
    if (chipsBox) {
      const cats = ["all"].concat(CATEGORIES);
      chipsBox.innerHTML = cats
        .map((c) => `<button class="chip-btn${c === "all" ? " active" : ""}" data-cat="${c}">${c === "all" ? "كل المنتجات" : c}</button>`)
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
            "لا توجد نتائج مطابقة",
            "جرّب تغيير الفئة أو كلمة البحث.",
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

    const visual = $("#heroVisual");
    const stage = $("#stage");
    if (visual && stage) {
      visual.addEventListener("mousemove", (e) => {
        const r = visual.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        stage.style.transform =
          `rotateY(${(-11 + px * 10).toFixed(2)}deg) rotateX(${(6 - py * 8).toFixed(2)}deg) rotateZ(1deg)`;
      });
      visual.addEventListener("mouseleave", () => {
        stage.style.transform = "";
      });
    }
  }

  /* ---------------- الصفحة الرئيسية ---------------- */
  if (page === "home") {
    initCatalog({ onlySale: false });

    const all = Store.all();
    const sp = $("#statProducts");
    const ss = $("#statSale");
    if (sp) sp.textContent = all.length;
    if (ss) ss.textContent = all.filter((p) => discountPercent(p) > 0).length;

    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set("#heroDelivery", formatPrice(SITE.deliveryCity));
    set("#heroInstall", formatPrice(SITE.installBase));
    set("#statDelivery", formatPrice(SITE.deliveryCity));
    set("#deliveryCityAmount", formatPrice(SITE.deliveryCity));
    set("#installBaseAmount", formatPrice(SITE.installBase));
    set("#freeOverAmount", formatPrice(SITE.freeOver));
  }

  /* ---------------- صفحة التخفيضات ---------------- */
  if (page === "discounts") {
    initCatalog({ onlySale: true });

    const sale = Store.all().filter((p) => discountPercent(p) > 0);
    const maxOff = sale.reduce((m, p) => Math.max(m, discountPercent(p)), 0);
    const total = sale.reduce((s, p) => s + (p.oldPrice - p.price), 0);

    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set("#saleCount", sale.length);
    set("#maxOff", maxOff + "%");
    set("#totalSave", formatPrice(total));
  }

  /* ---------------- صفحة إضافة منتج ---------------- */
  if (page === "admin") {
    const form = $("#productForm");
    const tableBody = $("#adminTableBody");
    const catSelect = $("#pCategory");
    let editingId = null;
    let currentImage = null;

    if (catSelect) {
      catSelect.innerHTML =
        '<option value="">اختر الفئة…</option>' +
        CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join("");
    }

    const fileInput = $("#pImage");
    const preview = $("#imgPreview");
    if (fileInput) {
      fileInput.addEventListener("change", () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
          toast("الملف المختار ليس صورة");
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxW = 900;
            const scale = Math.min(1, maxW / img.width);
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
            currentImage = canvas.toDataURL("image/jpeg", 0.82);
            preview.querySelector("img").src = currentImage;
            preview.classList.add("show");
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    }

    function resetForm() {
      editingId = null;
      currentImage = null;
      form.reset();
      if (preview) {
        preview.classList.remove("show");
        preview.querySelector("img").src = "";
      }
      $("#formTitle").textContent = "إضافة منتج جديد";
      $("#submitBtn").textContent = "حفظ المنتج";
      $("#cancelEdit").style.display = "none";
    }

    function numOrNull(id) {
      const raw = $(id).value.trim();
      return raw === "" ? null : Number(raw);
    }

    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();

        const name = $("#pName").value.trim();
        const category = $("#pCategory").value;
        const price = Number($("#pPrice").value);
        const oldPrice = $("#pOldPrice").value ? Number($("#pOldPrice").value) : null;
        const w = numOrNull("#pW");
        const d = numOrNull("#pD");
        const h = numOrNull("#pH");
        const delivery = numOrNull("#pDelivery");
        const installation = numOrNull("#pInstall");
        const desc = $("#pDesc").value.trim();
        const featured = $("#pFeatured").checked;

        if (!name) return toast("اكتب اسم المنتج");
        if (!category) return toast("اختر فئة المنتج");
        if (!price || price <= 0) return toast("أدخل سعرًا صحيحًا");
        if (oldPrice && oldPrice <= price) return toast("السعر القديم يجب أن يكون أكبر من السعر الحالي");
        if (delivery !== null && delivery < 0) return toast("سعر التوصيل لا يكون سالبًا");
        if (installation !== null && installation < 0) return toast("سعر التركيب لا يكون سالبًا");

        const data = { name, category, price, oldPrice, w, d, h, delivery, installation, desc, featured };
        if (currentImage) data.img = currentImage;

        if (editingId) {
          Store.update(editingId, data);
          toast("تم تحديث المنتج بنجاح");
        } else {
          Store.add(data);
          toast("تمت إضافة المنتج بنجاح");
        }

        resetForm();
        renderTable();
      });
    }

    const cancelBtn = $("#cancelEdit");
    if (cancelBtn) cancelBtn.addEventListener("click", resetForm);

    function renderTable() {
      if (!tableBody) return;
      const list = Store.all();

      if (!list.length) {
        tableBody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--muted)">لا توجد منتجات بعد.</td></tr>`;
        return;
      }

      tableBody.innerHTML = list
        .map((p) => {
          const off = discountPercent(p);
          return `<tr>
            <td><img src="${imgSrc(p)}" alt=""></td>
            <td><strong>${escapeHtml(p.name)}</strong><br><span style="color:var(--muted);font-size:12px">${escapeHtml(p.category)}</span></td>
            <td>${formatPrice(p.price)}${off ? `<br><span style="color:var(--brand-ink);font-size:12px">-${off}%</span>` : ""}</td>
            <td style="color:var(--muted);font-size:12.5px">${p.w || "-"} × ${p.d || "-"} × ${p.h || "-"}</td>
            <td style="font-size:12.5px;white-space:nowrap">
              <span style="color:var(--mint-dark)">${deliveryText(p)}</span><br>
              <span style="color:var(--violet)">${installText(p)}</span>
            </td>
            <td>${p.featured ? "نعم" : "—"}</td>
            <td>
              <div class="row-actions">
                <button class="icon-btn" data-edit="${p.id}" title="تعديل" aria-label="تعديل">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
                </button>
                <button class="icon-btn danger" data-del="${p.id}" title="حذف" aria-label="حذف">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>
                </button>
              </div>
            </td>
          </tr>`;
        })
        .join("");
    }

    if (tableBody) {
      tableBody.addEventListener("click", (e) => {
        const editBtn = e.target.closest("[data-edit]");
        const delBtn = e.target.closest("[data-del]");

        if (editBtn) {
          const p = Store.byId(editBtn.dataset.edit);
          if (!p) return;
          editingId = p.id;
          currentImage = p.img || null;
          $("#pName").value = p.name || "";
          $("#pCategory").value = p.category || "";
          $("#pPrice").value = p.price || "";
          $("#pOldPrice").value = p.oldPrice || "";
          $("#pW").value = p.w || "";
          $("#pD").value = p.d || "";
          $("#pH").value = p.h || "";
          $("#pDelivery").value = (p.delivery === null || p.delivery === undefined) ? "" : p.delivery;
          $("#pInstall").value = (p.installation === null || p.installation === undefined) ? "" : p.installation;
          $("#pDesc").value = p.desc || "";
          $("#pFeatured").checked = !!p.featured;
          if (preview) {
            if (currentImage) {
              preview.querySelector("img").src = currentImage;
              preview.classList.add("show");
            } else {
              preview.classList.remove("show");
            }
          }
          $("#formTitle").textContent = "تعديل: " + p.name;
          $("#submitBtn").textContent = "حفظ التعديلات";
          $("#cancelEdit").style.display = "inline-flex";
          form.scrollIntoView({ behavior: "smooth", block: "start" });
          $("#pName").focus({ preventScroll: true });
        }

        if (delBtn) {
          const p = Store.byId(delBtn.dataset.del);
          if (!p) return;
          if (confirm(`حذف «${p.name}» نهائيًا؟`)) {
            Store.remove(p.id);
            if (editingId === p.id) resetForm();
            renderTable();
            toast("تم حذف المنتج");
          }
        }
      });
    }

    const exportBtn = $("#exportBtn");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        const blob = new Blob([JSON.stringify(Store.all(), null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "منتجات-أثاثي-" + new Date().toISOString().slice(0, 10) + ".json";
        a.click();
        URL.revokeObjectURL(a.href);
        toast("تم تنزيل نسخة من المنتجات");
      });
    }

    const importInput = $("#importFile");
    if (importInput) {
      importInput.addEventListener("change", () => {
        const file = importInput.files && importInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const data = JSON.parse(reader.result);
            if (!Array.isArray(data)) throw new Error("bad");
            Store.replaceAll(data);
            renderTable();
            toast("تم استيراد " + data.length + " منتجًا");
          } catch (err) {
            toast("ملف غير صالح");
          }
        };
        reader.readAsText(file);
        importInput.value = "";
      });
    }

    const resetBtn = $("#resetBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        if (confirm("سيتم حذف كل التعديلات والعودة للمنتجات الأصلية. متابعة؟")) {
          Store.reset();
          renderTable();
          toast("تمت استعادة المنتجات الأصلية");
        }
      });
    }

    renderTable();
  }

  /* ---------------- صفحة التواصل ---------------- */
  if (page === "contact") {
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set("#contactDelivery", formatPrice(SITE.deliveryCity));
    set("#contactInstall", formatPrice(SITE.installBase));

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

        window.open(`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(text)}`, "_blank");
        toast("يتم فتح واتساب لإرسال رسالتك");
        form.reset();
      });
    }
  }

  initMotion();
})();
