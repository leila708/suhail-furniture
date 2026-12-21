/* ============================================================
   أثاثي — طبقة البيانات (Data layer)
   البيانات تُحفظ في متصفح الزائر (localStorage)
   ============================================================ */

const SITE = {
  name: "أثاثي",
  tagline: "للأثاث المنزلي",
  phone: "0662492612",
  whatsapp: "213662492612", // الرقم بصيغة دولية بدون +
  address: "شارع السوق — وسط المدينة",
  city: "الجزائر",
  hours: "السبت – الخميس: من 9:00 إلى 18:00",
  hoursNote: "الجمعة: مغلق",
  // أسعار التوصيل والتركيب الافتراضية
  deliveryCity: 2000,     // سعر التوصيل داخل المدينة (دج)
  installBase: 1500,      // سعر التركيب والتجميع (دج)
  freeOver: 150000,       // توصيل مجاني للطلبات فوق هذا المبلغ
  social: {
    facebook: "https://www.facebook.com/",
    instagram: "https://www.instagram.com/",
    tiktok: "https://www.tiktok.com/"
  }
};

const CATEGORIES = [
  "صالونات",
  "غرف نوم",
  "طاولات",
  "خزائن",
  "كراسي",
  "ديكور",
  "أخرى"
];

/* ---------- صور بديلة (SVG) حسب الفئة ---------- */
const ICONS = {
  "صالونات": '<path d="M4 12V9a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M3 12h18v5H3z"/><path d="M6 17v2M18 17v2"/>',
  "غرف نوم": '<path d="M3 18v-8h11a5 5 0 0 1 5 5v3"/><path d="M3 18h18"/><path d="M6 10V7h6v3"/><path d="M3 21v-3M21 21v-3"/>',
  "طاولات": '<path d="M4 7h16v3H4z"/><path d="M7 10v9M17 10v9"/>',
  "خزائن": '<path d="M5 4h14v16H5z"/><path d="M12 4v16"/><path d="M8.5 11v2M15.5 11v2"/>',
  "كراسي": '<path d="M8 4h8v9H8z"/><path d="M7 13h10v6"/><path d="M7 19v-6M17 19v-6"/>',
  "ديكور": '<path d="M12 3v2"/><path d="M8 5h8v5a4 4 0 0 1-8 0z"/><path d="M12 14v6"/><path d="M9 21h6"/>',
  "أخرى": '<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z"/><path d="M12 12v8M4 8.5 12 12l8-3.5"/>'
};

function placeholder(category) {
  const icon = ICONS[category] || ICONS["أخرى"];
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#fff4ec"/><stop offset=".55" stop-color="#ffe6d6"/>' +
    '<stop offset="1" stop-color="#ffd9e2"/></linearGradient>' +
    '<radialGradient id="s" cx=".75" cy=".2" r=".6"><stop offset="0" stop-color="#ffffff" stop-opacity=".9"/>' +
    '<stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>' +
    '<rect width="800" height="600" fill="url(#g)"/>' +
    '<circle cx="650" cy="120" r="190" fill="url(#s)"/>' +
    '<circle cx="120" cy="520" r="140" fill="#ffffff" opacity=".28"/>' +
    '<g transform="translate(250 190) scale(12.5)" fill="none" stroke="#e0653f" stroke-width="1.2" ' +
    'stroke-linecap="round" stroke-linejoin="round" opacity=".85">' + icon + "</g>" +
    '<text x="400" y="540" text-anchor="middle" font-family="Tahoma, sans-serif" font-size="22" ' +
    'fill="#c8583a" opacity=".7">' + category + "</text>" +
    "</svg>";
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

/* ---------- منتجات البداية ---------- */
const SEED = [
  { id: "p1", name: "طقم صالون خشبي كلاسيكي", category: "صالونات", price: 85000, oldPrice: 105000,
    w: 240, d: 95, h: 90, delivery: 2500, installation: 1500, featured: true,
    desc: "طقم صالون من خشب الزان الطبيعي، 3 مقاعد + كنبة مقعدين + طاولة وسط. التنجيد قماش مقاوم للبقع." },
  { id: "p2", name: "غرفة نوم كاملة — خشب زان", category: "غرف نوم", price: 145000, oldPrice: 170000,
    w: 200, d: 180, h: 110, delivery: 4000, installation: 3000, featured: true,
    desc: "تشمل سرير مزدوج، خزانة 3 أبواب، كومودينو، ومرآة. دهان ورنيش لامع ضد الرطوبة." },
  { id: "p3", name: "طاولة سفرة + 6 كراسي", category: "طاولات", price: 62000, oldPrice: null,
    w: 180, d: 90, h: 76, delivery: 2000, installation: 1000, featured: false,
    desc: "طاولة سفرة قابلة للتمديد تتسع لـ 8 أشخاص عند فتحها، مع 6 كراسي مبطنة." },
  { id: "p4", name: "خزانة ملابس 3 أبواب", category: "خزائن", price: 48000, oldPrice: 55000,
    w: 150, d: 60, h: 200, delivery: 2500, installation: 2000, featured: false,
    desc: "خزانة بثلاثة أبواب ومرآة داخلية، أرفف قابلة للتعديل وقضيب تعليق معدني." },
  { id: "p5", name: "كرسي خشبي منحوت", category: "كراسي", price: 7500, oldPrice: null,
    w: 45, d: 50, h: 95, delivery: 1000, installation: 0, featured: false,
    desc: "كرسي من خشب صلب بنقوش يدوية، مناسب لغرف الاستقبال والمطاعم." },
  { id: "p6", name: "سرير أطفال مع درج تخزين", category: "غرف نوم", price: 32000, oldPrice: null,
    w: 100, d: 190, h: 90, delivery: 2000, installation: 1500, featured: false,
    desc: "سرير أطفال بحواجز أمان ودرج تخزين واسع أسفله. خشب مصقول آمن للأطفال." },
  { id: "p7", name: "طاولة تلفاز عصرية", category: "طاولات", price: 18000, oldPrice: 22000,
    w: 160, d: 40, h: 50, delivery: 1500, installation: 800, featured: false,
    desc: "طاولة تلفاز بتصميم عصري ورفوف مفتوحة لتنظيم الأجهزة والأكسسوارات." },
  { id: "p8", name: "مكتب دراسة + رف", category: "أخرى", price: 25000, oldPrice: null,
    w: 120, d: 55, h: 75, delivery: 1500, installation: 800, featured: false,
    desc: "مكتب دراسة بثلاثة أدراج ورف جداري مطابق، مناسب للطلبة والعمل من المنزل." },
  { id: "p9", name: "مرآة بإطار خشبي مزخرف", category: "ديكور", price: 9000, oldPrice: null,
    w: 70, d: 4, h: 120, delivery: 800, installation: 0, featured: false,
    desc: "مرآة عالية الوضوح بإطار خشبي منقوش، تُعلَّق أفقيًا أو عموديًا." },
  { id: "p10", name: "طقم جلوس مودرن (ركنة)", category: "صالونات", price: 95000, oldPrice: null,
    w: 280, d: 170, h: 85, delivery: 3000, installation: 1500, featured: true,
    desc: "ركنة مودرن بتصميم L، إسفنج عالي الكثافة وقماش قابل للفك والغسل." },
  { id: "p11", name: "كومودينو جانبي", category: "خزائن", price: 12000, oldPrice: 15000,
    w: 50, d: 40, h: 60, delivery: 1000, installation: 500, featured: false,
    desc: "كومودينو بثلاثة أدراج بمقابض معدنية، يوضع بجانب السرير أو في المدخل." },
  { id: "p12", name: "طاولة قهوة زجاجية", category: "طاولات", price: 14000, oldPrice: null,
    w: 100, d: 60, h: 42, delivery: 1200, installation: 500, featured: false,
    desc: "طاولة قهوة بسطح زجاجي مقسّى وهيكل معدني، خفيفة وسهلة التنظيف." }
];

/* ---------- التخزين ---------- */
const STORE_KEY = "athati_products_v2";
let memoryStore = null;

function seedList() {
  const now = Date.now();
  return SEED.map((p, i) => ({ ...p, createdAt: now - i }));
}

function readAll() {
  if (memoryStore) return memoryStore;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) {
      memoryStore = seedList();
      writeAll(memoryStore);
      return memoryStore;
    }
    const parsed = JSON.parse(raw);
    memoryStore = Array.isArray(parsed) ? parsed : [];
    return memoryStore;
  } catch (e) {
    memoryStore = seedList();
    return memoryStore;
  }
}

function writeAll(list) {
  memoryStore = list;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    console.warn("تعذّر الحفظ في المتصفح (المساحة ممتلئة؟)", e);
    return false;
  }
}

/* ---------- واجهة الاستخدام ---------- */
const Store = {
  all() {
    return readAll().slice();
  },
  byId(id) {
    return readAll().find(p => p.id === id) || null;
  },
  add(data) {
    const list = readAll().slice();
    const product = {
      id: "p" + Date.now().toString(36),
      createdAt: Date.now(),
      ...data
    };
    list.unshift(product);
    writeAll(list);
    return product;
  },
  update(id, data) {
    const list = readAll().slice();
    const i = list.findIndex(p => p.id === id);
    if (i === -1) return null;
    list[i] = { ...list[i], ...data, id };
    writeAll(list);
    return list[i];
  },
  remove(id) {
    writeAll(readAll().filter(p => p.id !== id));
  },
  reset() {
    writeAll(seedList());
  },
  replaceAll(list) {
    writeAll(list);
  }
};

/* ---------- أدوات مساعدة ---------- */
function formatPrice(n) {
  return new Intl.NumberFormat("en-US").format(Number(n) || 0) + " دج";
}

function discountPercent(p) {
  if (!p.oldPrice || p.oldPrice <= p.price) return 0;
  return Math.round((1 - p.price / p.oldPrice) * 100);
}

function dimsText(p) {
  if (!p.w && !p.d && !p.h) return "المقاسات عند الطلب";
  return `العرض ${p.w || "-"} × العمق ${p.d || "-"} × الارتفاع ${p.h || "-"} سم`;
}

function imgSrc(p) {
  return p.img || placeholder(p.category);
}

/* ---------- التوصيل والتركيب ---------- */
function deliveryFee(p) {
  return (p.delivery === null || p.delivery === undefined) ? SITE.deliveryCity : Number(p.delivery);
}

function installFee(p) {
  return (p.installation === null || p.installation === undefined) ? SITE.installBase : Number(p.installation);
}

function deliveryText(p) {
  const v = deliveryFee(p);
  return v === 0 ? "مجاني" : formatPrice(v);
}

function installText(p) {
  const v = installFee(p);
  return v === 0 ? "غير مطلوب" : formatPrice(v);
}

function isFreeDelivery(subtotal) {
  return Number(subtotal) >= SITE.freeOver;
}

function telLink() {
  return "tel:" + SITE.phone;
}

function waLink(product, opts) {
  opts = opts || {};
  let msg = product
    ? `مرحباً، أستفسر عن: ${product.name} (${formatPrice(product.price)}).`
    : "مرحباً، أريد الاستفسار عن الأثاث المتوفر لديكم.";

  if (product) {
    if (opts.qty && opts.qty > 1) msg += `\nالكمية: ${opts.qty}`;
    if (opts.delivery) msg += `\nمع التوصيل${opts.deliveryFree ? " (مجاني)" : " (" + formatPrice(opts.delivery) + ")"}`;
    if (opts.install) msg += `\nمع التركيب (${formatPrice(opts.install)})`;
    if (opts.total) msg += `\nالإجمالي التقديري: ${formatPrice(opts.total)}`;
    msg += "\nهل ما زال متوفراً؟";
  } else {
    msg += " هل يمكنكم مساعدتي؟";
  }

  return `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(msg)}`;
}

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* أيقونات SVG صغيرة */
const SVG = {
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20zm4.5-5.9c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.5 6.5 0 0 1-3.2-2.8c-.1-.2 0-.4.1-.5l.4-.5c.1-.2.1-.3 0-.5l-.7-1.7c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.2 0 1.3 1 2.6 1.1 2.7.1.2 1.9 3 4.6 4.1 2.3.9 2.7.7 3.2.7.5-.1 1.6-.7 1.8-1.3.2-.7.2-1.2.2-1.3-.1-.2-.2-.2-.4-.3z"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  ruler: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 15 15 3l6 6L9 21z"/><path d="M7 11l2 2M11 7l2 2M15 15l2 2"/></svg>',
  truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 4h13v11H1z"/><path d="M14 8h4l3 3v4h-7z"/><circle cx="5.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg>',
  tools: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0 5 5L21 21H3l9.7-14.7z"/><path d="M6 6l3 3"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 9h3V6h-3c-2.2 0-4 1.8-4 4v2H8v3h2v7h3v-7h3l1-3h-4v-2c0-.6.4-1 1-1z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 3c.3 2.2 1.6 3.6 3.9 3.8v2.6c-1.4.1-2.7-.3-3.9-1v5.9c0 3.4-2.4 5.7-5.5 5.7A5.4 5.4 0 0 1 5 14.5c0-3.3 2.8-5.7 6-5.3v2.7c-.4-.1-.8-.2-1.2-.2-1.4 0-2.4 1-2.4 2.4 0 1.5 1 2.5 2.4 2.5 1.5 0 2.5-1 2.5-2.6V3H16z"/></svg>'
};
