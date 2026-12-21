/* ============================================================
   متجر الأخ سهيل — منطق الواجهة
   ============================================================ */
(function () {
  "use strict";

  const page = document.body.dataset.page || "";
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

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
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 15 15 3l6 6L9 21z"/><path d="M7 11l2 2M11 7l2 2M15 15l2 2"/></svg>
            ${escapeHtml(dimsText(p))}
          </p>
          <div class="price-row">
            <span class="price">${formatPrice(p.price)}</span>
            ${old}
          </div>
          <div class="card-actions">
            <a class="btn btn-ghost" href="${telLink()}" onclick="event.stopPropagation()">اتصال</a>
            <a class="btn btn-wa" href="${waLink(p)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">واتساب</a>
          </div>
        </div>
      </article>`;
  }

  function emptyHTML(title, sub, cta) {
    return `<div class="empty"><strong>${title}</strong>${sub}${cta || ""}</div>`;
  }

  /* ---------------- Modal ---------------- */
  const modal = $("#productModal");
  const modalContent = $("#modalContent");

  function openModal(p) {
    if (!modal || !modalContent || !p) return;
    const off = discountPercent(p);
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
            <div><dt>الفئة</dt><dd>${escapeHtml(p.category)}</dd></div>
            <div><dt>الحالة</dt><dd>${off ? "عليه تخفيض" : "متوفر"}</dd></div>
          </dl>

          <div class="modal-actions">
            <a class="btn btn-primary" href="${telLink()}">${SVG.phone}<span>اتصل الآن</span></a>
            <a class="btn btn-wa" href="${waLink(p)}" target="_blank" rel="noopener">${SVG.whatsapp}<span>واتساب</span></a>
          </div>
          <p style="font-size:12.5px;color:var(--muted);margin:14px 0 0;text-align:center">
            الأسعار قابلة للتفاوض عند شراء أكثر من قطعة — التوفر يُؤكَّد هاتفيًا.
          </p>
        </div>
      </div>`;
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

  /* ---------------- كتالوج (الرئيسية + التخفيضات) ---------------- */
  function initCatalog(opts) {
    const grid = $("#productGrid");
    if (!grid) return;

    const onlySale = !!opts.onlySale;
    const state = { q: "", cat: "all", sort: "newest" };

    const chipsBox = $("#categoryChips");
    if (chipsBox) {
      const cats = ["all"].concat(CATEGORIES);
      chipsBox.innerHTML = cats
        .map((c) => `<button class="chip-btn${c === "all" ? " active" : ""}" data-cat="${c}">${c === "all" ? "كل المنتجات" : c}</button>`)
        .join("");
      chipsBox.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-cat]");
        if (!btn) return;
        state.cat = btn.dataset.cat;
        $$(".chip-btn", chipsBox).forEach((b) => b.classList.toggle("active", b === btn));
        render();
      });
    }

    const search = $("#searchInput");
    if (search) {
      search.addEventListener("input", () => {
        state.q = search.value.trim().toLowerCase();
        render();
      });
    }

    const sortSel = $("#sortSelect");
    if (sortSel) {
      sortSel.addEventListener("change", () => {
        state.sort = sortSel.value;
        render();
      });
    }

    function render() {
      let list = Store.all();
      if (onlySale) list = list.filter((p) => discountPercent(p) > 0);
      if (state.cat !== "all") list = list.filter((p) => p.category === state.cat);
      if (state.q) {
        list = list.filter((p) =>
          (p.name + " " + p.category + " " + (p.desc || "")).toLowerCase().includes(state.q)
        );
      }

      switch (state.sort) {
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
    }

    render();
    return { render };
  }

  /* ---------------- الصفحة الرئيسية ---------------- */
  if (page === "home") {
    initCatalog({ onlySale: false });

    const all = Store.all();
    const sp = $("#statProducts");
    const ss = $("#statSale");
    if (sp) sp.textContent = all.length;
    if (ss) ss.textContent = all.filter((p) => discountPercent(p) > 0).length;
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

    /* رفع الصورة + تصغيرها لتوفير المساحة */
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

    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();

        const name = $("#pName").value.trim();
        const category = $("#pCategory").value;
        const price = Number($("#pPrice").value);
        const oldPrice = $("#pOldPrice").value ? Number($("#pOldPrice").value) : null;
        const w = $("#pW").value ? Number($("#pW").value) : null;
        const d = $("#pD").value ? Number($("#pD").value) : null;
        const h = $("#pH").value ? Number($("#pH").value) : null;
        const desc = $("#pDesc").value.trim();
        const featured = $("#pFeatured").checked;

        if (!name) return toast("اكتب اسم المنتج");
        if (!category) return toast("اختر فئة المنتج");
        if (!price || price <= 0) return toast("أدخل سعرًا صحيحًا");
        if (oldPrice && oldPrice <= price) return toast("السعر القديم يجب أن يكون أكبر من السعر الحالي");

        const data = { name, category, price, oldPrice, w, d, h, desc, featured };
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
        tableBody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--muted)">لا توجد منتجات بعد.</td></tr>`;
        return;
      }

      tableBody.innerHTML = list
        .map((p) => {
          const off = discountPercent(p);
          return `<tr>
            <td><img src="${imgSrc(p)}" alt=""></td>
            <td><strong>${escapeHtml(p.name)}</strong><br><span style="color:var(--muted);font-size:12.5px">${escapeHtml(p.category)}</span></td>
            <td>${formatPrice(p.price)}${off ? `<br><span style="color:var(--sale);font-size:12.5px">-${off}%</span>` : ""}</td>
            <td style="color:var(--muted);font-size:13px">${p.w || "-"} × ${p.d || "-"} × ${p.h || "-"}</td>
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

    /* تصدير / استيراد / استرجاع */
    const exportBtn = $("#exportBtn");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        const blob = new Blob([JSON.stringify(Store.all(), null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "منتجات-الاخ-سهيل-" + new Date().toISOString().slice(0, 10) + ".json";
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
})();
