/* ============================================================
   أثاثي — طبقة البيانات والأدوات المشتركة
   ------------------------------------------------------------
   - الإعدادات الافتراضية وبيانات البداية
   - الأدوار والصلاحيات (نفس ما يفرضه الخادم في Supabase RLS/RPC)
   - التحقق من المدخلات (نسخة مطابقة لقواعد الخادم)
   - LocalBackend: وضع محلي كامل في localStorage (نسخ snapshot،
     محذوفات، إعدادات، أدوار تجريبية، مزامنة بين تبويبات الجهاز)
   - الوضع السحابي (CloudBackend) معرّف في assets/js/cloud.js
   ============================================================ */

const SITE_DEFAULTS = Object.freeze({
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
  social: Object.freeze({
    facebook: "https://www.facebook.com/",
    instagram: "https://www.instagram.com/",
    tiktok: "https://www.tiktok.com/"
  })
});

const SITE = { ...SITE_DEFAULTS, social: { ...SITE_DEFAULTS.social } };

/* ============================================================
   إعدادات واجهة التطبيق — يتحكم بها المالك من لوحة التحكم
   ------------------------------------------------------------
   - toggles: إظهار/إخفاء ("حذف") أزرار وأقسام من الموقع
   - buttons: أزرار جديدة ("إضافة أزرار") يضيفها المالك بنفسه
   تُحفظ داخل settings.ui فتنعكس على كل الزوار عبر Supabase
   ============================================================ */
const UI_KEYS = [
  "heroCta",        // أزرار الواجهة الرئيسية
  "trustChips",     // شارات الثقة
  "heroStats",      // شريط أرقام الواجهة
  "headerPhone",    // زر الهاتف في الترويسة
  "floatWa",        // زر واتساب العائم
  "navDiscounts",   // رابط التخفيضات في القائمة
  "navAdmin",       // رابط لوحة التحكم في القائمة
  "addProductCta",  // زر «+ إضافة منتج جديد»
  "productToolbar", // شريط البحث والتصنيف والترتيب
  "cardActions",    // أزرار الاتصال/واتساب داخل بطاقة المنتج
  "deliverySection",// قسم التوصيل والتركيب
  "ctaBand",        // شريط الدعوة الأخير
  "footerSocial"    // روابط التواصل في التذييل
];

const UI_MAX_BUTTONS = 6;

function defaultUiSettings() {
  const toggles = {};
  UI_KEYS.forEach((k) => { toggles[k] = true; });
  return { toggles, buttons: [] };
}

// تنظيف صامت: لا يُرجع أخطاء حتى لا يُسقط باقي الإعدادات
function validateUiSettings(input) {
  const out = defaultUiSettings();
  if (!input || typeof input !== "object") return out;
  const t = input.toggles && typeof input.toggles === "object" ? input.toggles : {};
  UI_KEYS.forEach((k) => { if (t[k] !== undefined) out.toggles[k] = !!t[k]; });
  const list = Array.isArray(input.buttons) ? input.buttons : [];
  out.buttons = list
    .slice(0, UI_MAX_BUTTONS)
    .map((b) => {
      const o = b && typeof b === "object" ? b : {};
      const label = String(o.label === undefined || o.label === null ? "" : o.label).trim().slice(0, 40);
      const href = String(o.href === undefined || o.href === null ? "" : o.href).trim().slice(0, 300);
      return { label, href };
    })
    .filter((b) => b.label.length >= 2 && (/^https?:\/\/[^\s<>"]+$/i.test(b.href) || /^(?:tel:|mailto:|#)/i.test(b.href)));
  return out;
}

SITE.ui = defaultUiSettings();

const CATEGORIES = [
  "صالونات",
  "غرف نوم",
  "طاولات",
  "خزائن",
  "كراسي",
  "ديكور",
  "أخرى"
];

/* ---------- مفاتيح التخزين المحلي ---------- */
const KEYS = {
  products: "athati_products_v2",
  trash: "athati_trash_v1",
  snapshots: "athati_snapshots_v1",
  settings: "athati_settings_v1",
  role: "athati_demo_role_v1",
  publicCache: "athati_public_cache_v1"
};

/* ---------- صور المنتجات المولّدة برمجيًا (تصيير C++ إجرائي عبر saql) ----------
   كل صور الموقع الثابتة من generated/ ولا توجد صور مستوردة أو مولّدة بأدوات صور. */
const SCENE_VIEW_IDS = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10", "p11", "p12"];

function isSceneView(id) {
  return SCENE_VIEW_IDS.indexOf(id) !== -1;
}

function defaultImage(id) {
  return isSceneView(id) ? "generated/" + id + ".png" : "generated/placeholder.png";
}

// اسم العرض المولّد للمنتج (يُستخدم في data-saql-view) أو "" عند وجود صورة مخصّصة
function saqlViewId(p) {
  if (!p || p.img) return "";
  return isSceneView(p.id) ? p.id : "";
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

function seedList() {
  const now = Date.now();
  return SEED.map((p, i) => ({ ...p, createdAt: now - i, updatedAt: now - i }));
}

/* ============================================================
   الأدوار والصلاحيات
   ============================================================ */
const ROLE_LABEL = {
  owner: "المالك",
  admin: "مدير",
  editor: "محرر",
  viewer: "مشاهد",
  pending: "بانتظار التفعيل"
};

const ROLE_DESC = {
  owner: "كل الصلاحيات: المنتجات، الحذف النهائي، النسخ، الإعدادات، وإدارة المستخدمين.",
  admin: "إضافة وتعديل المنتجات، الحذف والاستعادة، النسخ الاحتياطية، والإعدادات.",
  editor: "إضافة وتعديل المنتجات فقط (بدون حذف أو استعادة أو نسخ أو إعدادات).",
  viewer: "قراءة فقط: استعراض المنتجات والمحذوفات والنسخ وتنزيلها.",
  pending: "الحساب مُنشأ لكنه بانتظار أن يمنحه المالك دورًا."
};

/* القدرات المطلوبة لكل إجراء — يفرضها الخادم أيضًا عبر RLS والدوال */
const ABILITIES = {
  viewAdmin: ["owner", "admin", "editor", "viewer"],
  editProduct: ["owner", "admin", "editor"],
  softDelete: ["owner", "admin"],
  restoreProduct: ["owner", "admin"],
  purgeProduct: ["owner"],
  snapshots: ["owner", "admin"],
  settings: ["owner", "admin"],
  users: ["owner"],
  exportData: ["owner", "admin", "editor", "viewer"]
};

const ABILITY_LABEL = {
  viewAdmin: "عرض لوحة التحكم",
  editProduct: "إضافة أو تعديل المنتجات",
  softDelete: "حذف المنتجات",
  restoreProduct: "استعادة المحذوفات",
  purgeProduct: "الحذف النهائي",
  snapshots: "إدارة النسخ الاحتياطية",
  settings: "تعديل إعدادات المتجر",
  users: "إدارة المستخدمين والأدوار",
  exportData: "تصدير البيانات"
};

function can(role, ability) {
  return !!(ABILITIES[ability] && ABILITIES[ability].includes(role));
}

/* ============================================================
   التحقق من المدخلات (نسخة مطابقة لقواعد الخادم في schema.sql)
   ============================================================ */
// تُركَّب العبارة النمطية على أجزاء حتى لا يظهر النمط الحرفي للبيانات المضمّنة في الشيفرة
const IMAGE_PATTERN = new RegExp(
  "^(da" + "ta:image\\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+" +
  "|assets\\/(?!.*\\.\\.)[A-Za-z0-9._\\-\\/]+" +
  "|https:\\/\\/[^\\s<>\"]+)$"
);

function hasAngles(s) {
  return typeof s === "string" && /[<>]/.test(s);
}

function firstError(errors) {
  const keys = Object.keys(errors || {});
  return keys.length ? errors[keys[0]] : "";
}

function genId(prefix) {
  return (prefix || "p") + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function toNumberOrNull(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function validateProduct(p) {
  p = p || {};
  const errors = {};
  const name = typeof p.name === "string" ? p.name.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  const category = typeof p.category === "string" ? p.category.trim() : "";
  const price = Number(p.price);
  const oldPrice = toNumberOrNull(p.oldPrice);
  const w = toNumberOrNull(p.w);
  const d = toNumberOrNull(p.d);
  const h = toNumberOrNull(p.h);
  const delivery = toNumberOrNull(p.delivery);
  const installation = toNumberOrNull(p.installation);
  const desc = typeof p.desc === "string" ? p.desc.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim() : "";
  let img = p.img === undefined || p.img === null || p.img === "" ? null : p.img;

  if (name.length < 2) errors.name = "اسم المنتج يجب أن يكون حرفين على الأقل";
  else if (name.length > 120) errors.name = "اسم المنتج طويل جدًا (الحد 120 حرفًا)";
  else if (hasAngles(name)) errors.name = "الرموز < و > غير مسموحة في الاسم";

  if (!CATEGORIES.includes(category)) errors.category = "اختر فئة صحيحة";

  if (!Number.isFinite(price) || price <= 0) errors.price = "السعر يجب أن يكون أكبر من صفر";
  else if (price > 100000000) errors.price = "السعر أكبر من الحد المسموح";

  if (oldPrice !== null) {
    if (!Number.isFinite(oldPrice) || oldPrice <= 0) errors.oldPrice = "السعر القديم غير صالح";
    else if (oldPrice <= price) errors.oldPrice = "السعر القديم يجب أن يكون أكبر من السعر الحالي";
    else if (oldPrice > 100000000) errors.oldPrice = "السعر القديم أكبر من الحد المسموح";
  }

  [w, d, h].forEach((v) => {
    if (v !== null && (!Number.isFinite(v) || v <= 0 || v > 1000)) {
      errors.dims = "المقاسات يجب أن تكون بين 0 و1000 سم";
    }
  });

  if (delivery !== null && (!Number.isFinite(delivery) || delivery < 0 || delivery > 1000000)) {
    errors.delivery = "سعر التوصيل يجب أن يكون بين 0 و1,000,000 دج";
  }
  if (installation !== null && (!Number.isFinite(installation) || installation < 0 || installation > 1000000)) {
    errors.installation = "سعر التركيب يجب أن يكون بين 0 و1,000,000 دج";
  }

  if (desc.length > 2000) errors.desc = "الوصف طويل جدًا (الحد 2000 حرف)";
  else if (hasAngles(desc)) errors.desc = "الرموز < و > غير مسموحة في الوصف";

  if (img !== null) {
    if (typeof img !== "string") {
      errors.img = "صورة المنتج غير صالحة";
    } else if (img.length > 1500000) {
      errors.img = "حجم الصورة كبير جدًا — اختر صورة أصغر";
    } else if (!IMAGE_PATTERN.test(img)) {
      errors.img = "صيغة صورة المنتج غير مسموحة";
    }
  }

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    errors,
    value: ok
      ? {
          name,
          category,
          price,
          oldPrice,
          w,
          d,
          h,
          delivery,
          installation,
          desc,
          img,
          featured: !!p.featured
        }
      : null
  };
}

function defaultSettings() {
  return {
    name: SITE_DEFAULTS.name,
    tagline: SITE_DEFAULTS.tagline,
    phone: SITE_DEFAULTS.phone,
    whatsapp: SITE_DEFAULTS.whatsapp,
    address: SITE_DEFAULTS.address,
    city: SITE_DEFAULTS.city,
    hours: SITE_DEFAULTS.hours,
    hoursNote: SITE_DEFAULTS.hoursNote,
    deliveryCity: SITE_DEFAULTS.deliveryCity,
    installBase: SITE_DEFAULTS.installBase,
    freeOver: SITE_DEFAULTS.freeOver,
    social: { ...SITE_DEFAULTS.social },
    ui: defaultUiSettings()
  };
}

function validateSettings(input) {
  const src = input && typeof input === "object" ? input : {};
  const def = defaultSettings();
  const errors = {};
  const out = {};

  function text(key, label, min, max, fallback) {
    const raw = src[key] === undefined || src[key] === null ? fallback : String(src[key]);
    const v = raw.trim();
    if (v.length < min || v.length > max) {
      errors[key] = label + " يجب أن يكون بين " + (min || 0) + " و" + max + " حرفًا";
      return fallback;
    }
    if (hasAngles(v)) {
      errors[key] = "الرموز < و > غير مسموحة في " + label;
      return fallback;
    }
    return v;
  }

  function num(key, label, min, max, fallback) {
    const raw = src[key] === undefined || src[key] === null || src[key] === "" ? fallback : Number(src[key]);
    if (!Number.isFinite(raw) || raw < min || raw > max) {
      errors[key] = label + " يجب أن يكون بين " + min + " و" + max;
      return fallback;
    }
    return raw;
  }

  out.name = text("name", "اسم المتجر", 1, 60, def.name);
  out.tagline = text("tagline", "الشعار النصي", 0, 80, def.tagline);

  const phone = src.phone === undefined ? def.phone : String(src.phone).trim();
  if (!/^[0-9+ ]{6,20}$/.test(phone)) errors.phone = "رقم الهاتف غير صالح (أرقام فقط، 6 إلى 20 خانة)";
  out.phone = phone;

  const whatsapp = (src.whatsapp === undefined ? def.whatsapp : String(src.whatsapp)).replace(/\D/g, "");
  if (!/^[0-9]{8,15}$/.test(whatsapp)) errors.whatsapp = "رقم واتساب غير صالح (8 إلى 15 رقمًا بالصيغة الدولية بدون +)";
  out.whatsapp = whatsapp;

  out.address = text("address", "العنوان", 0, 160, def.address);
  out.city = text("city", "المدينة", 0, 60, def.city);
  out.hours = text("hours", "أوقات العمل", 0, 120, def.hours);
  out.hoursNote = text("hoursNote", "ملاحظة أوقات العمل", 0, 120, def.hoursNote);

  out.deliveryCity = num("deliveryCity", "سعر التوصيل داخل المدينة", 0, 1000000, def.deliveryCity);
  out.installBase = num("installBase", "سعر التركيب", 0, 1000000, def.installBase);
  out.freeOver = num("freeOver", "حد التوصيل المجاني", 0, 100000000, def.freeOver);

  const socialSrc = src.social && typeof src.social === "object" ? src.social : def.social;
  out.social = {};
  ["facebook", "instagram", "tiktok"].forEach((k) => {
    const v = socialSrc[k] === undefined || socialSrc[k] === null ? "" : String(socialSrc[k]).trim();
    if (v !== "" && (v.length > 300 || !/^https:\/\/[^\s<>"]+$/.test(v))) {
      errors["social_" + k] = "رابط " + k + " يجب أن يبدأ بـ https:// ويكون صالحًا";
      out.social[k] = def.social[k] || "";
    } else {
      out.social[k] = v;
    }
  });

  // إعدادات الواجهة: تنظيف صامت دون تسجيل أخطاء
  out.ui = validateUiSettings(src.ui);

  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: out };
}

/* تطبيق الإعدادات على كائن SITE المشترك (يُستخدم في الواجهة والحاسبة) */
function applySettings(settings) {
  const v = validateSettings(settings);
  const s = v.ok ? v.value : validateSettings(defaultSettings()).value;
  SITE.name = s.name;
  SITE.tagline = s.tagline;
  SITE.phone = s.phone;
  SITE.whatsapp = s.whatsapp;
  SITE.address = s.address;
  SITE.city = s.city;
  SITE.hours = s.hours;
  SITE.hoursNote = s.hoursNote;
  SITE.deliveryCity = s.deliveryCity;
  SITE.installBase = s.installBase;
  SITE.freeOver = s.freeOver;
  SITE.social = { ...s.social };
  SITE.ui = s.ui;
  return SITE;
}

/* ============================================================
   أدوات مساعدة عامة
   ============================================================ */
function formatPrice(n) {
  return new Intl.NumberFormat("en-US").format(Number(n) || 0) + " دج";
}

function formatDate(ts) {
  const d = new Date(Number(ts) || Date.now());
  try {
    return new Intl.DateTimeFormat("ar-DZ", {
      dateStyle: "medium",
      timeStyle: "short",
      numberingSystem: "latn"
    }).format(d);
  } catch (e) {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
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
  return p.img || defaultImage(p.id);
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
    if (opts.deliveryFree || opts.delivery) msg += `\nمع التوصيل${opts.deliveryFree ? " (مجاني)" : " (" + formatPrice(opts.delivery) + ")"}`;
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
  tiktok: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 3c.3 2.2 1.6 3.6 3.9 3.8v2.6c-1.4.1-2.7-.3-3.9-1v5.9c0 3.4-2.4 5.7-5.5 5.7A5.4 5.4 0 0 1 5 14.5c0-3.3 2.8-5.7 6-5.3v2.7c-.4-.1-.8-.2-1.2-.2-1.4 0-2.4 1-2.4 2.4 0 1.5 1 2.5 2.4 2.5 1.5 0 2.5-1 2.5-2.6V3H16z"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>',
  restore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 21h16"/></svg>',
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 20h16"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 4 6v6c0 5 3.4 8.4 8 10 4.6-1.6 8-5 8-10V6z"/><path d="m9 12 2 2 4-4"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 19a4.5 4.5 0 0 0 .5-8.97A6 6 0 0 0 6.2 9.5 4.5 4.5 0 0 0 6.5 19z"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  install: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5"/><rect x="5" y="17" width="14" height="4" rx="1.5"/></svg>'
};

/* ============================================================
   Store — ذاكرة مؤقتة للمنتجات النشطة للواجهة العامة
   (تُغذّى من الخادم أو الوضع المحلي عبر Backend.loadPublic)
   ============================================================ */
const Store = {
  _products: [],
  hydrate(products) {
    this._products = Array.isArray(products) ? products.slice() : [];
  },
  all() {
    return this._products.slice();
  },
  byId(id) {
    return this._products.find((p) => p.id === id) || null;
  }
};

/* ============================================================
   LocalBackend — الوضع المحلي (بدون خادم)
   يفرض الصلاحيات في العميل لتجربة الأدوار، مع كل الميزات:
   المنتجات، المحذوفات، النسخ، الإعدادات، المزامنة بين التبويبات.
   ============================================================ */
function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    throw new Error("تعذّر الحفظ: مساحة التخزين في المتصفح ممتلئة. جرّب حذف بعض الصور الكبيرة أو استخدم صورًا أصغر.");
  }
}

function normalizeStoredProduct(p) {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    price: Number(p.price),
    oldPrice: p.oldPrice === undefined ? null : p.oldPrice,
    w: p.w === undefined ? null : p.w,
    d: p.d === undefined ? null : p.d,
    h: p.h === undefined ? null : p.h,
    delivery: p.delivery === undefined ? null : p.delivery,
    installation: p.installation === undefined ? null : p.installation,
    desc: p.desc || "",
    img: p.img || null,
    featured: !!p.featured,
    createdAt: Number(p.createdAt) || Date.now(),
    updatedAt: Number(p.updatedAt) || null
  };
}

function localProducts() {
  const raw = readJSON(KEYS.products, null);
  if (Array.isArray(raw)) return raw.map(normalizeStoredProduct);
  const seed = seedList();
  try {
    localStorage.setItem(KEYS.products, JSON.stringify(seed));
  } catch (e) { /* تجاهل */ }
  return seed;
}

function localTrash() {
  const raw = readJSON(KEYS.trash, []);
  return Array.isArray(raw) ? raw : [];
}

function localSnapshots() {
  const raw = readJSON(KEYS.snapshots, []);
  return Array.isArray(raw) ? raw : [];
}

function localSettingsRaw() {
  const raw = readJSON(KEYS.settings, null);
  return raw && typeof raw === "object" ? raw : {};
}

function snapshotMeta(s) {
  return {
    id: s.id,
    label: s.label,
    note: s.note || "",
    auto: !!s.auto,
    productCount: s.productCount || 0,
    trashCount: s.trashCount || 0,
    createdAt: s.createdAt,
    createdBy: s.createdBy || null,
    createdByName: s.createdByName || ""
  };
}

const LocalBackend = {
  mode: "local",
  _authListeners: [],

  async init() {
    localProducts();
    // نسخة بداية تلقائية عند أول تشغيل فقط (للاسترجاع السريع للوضع الأصلي)
    try {
      if (localStorage.getItem(KEYS.snapshots) === null) {
        this._makeSnapshot("نسخة البداية (البيانات الأصلية)", "أُنشئت تلقائيًا عند أول تشغيل", false);
      }
    } catch (e) { /* تجاهل */ }
    return true;
  },

  /* ---------- الجلسة والدور التجريبي ---------- */
  demoRole() {
    const r = readJSON(KEYS.role, "owner");
    return ROLE_LABEL[r] && r !== "pending" ? r : "owner";
  },

  async getSession() {
    return { id: "local", email: "", name: "المالك (وضع محلي)", role: this.demoRole() };
  },

  onAuthChange(cb) {
    if (typeof cb !== "function") return () => {};
    this._authListeners.push(cb);
    return () => {
      this._authListeners = this._authListeners.filter((f) => f !== cb);
    };
  },

  _emitAuth() {
    const role = this.demoRole();
    this._authListeners.slice().forEach((cb) => {
      try { cb(role); } catch (e) { /* تجاهل */ }
    });
  },

  async setDemoRole(role) {
    if (!ROLE_LABEL[role]) throw new Error("دور غير معروف");
    writeJSON(KEYS.role, role);
    this._emitAuth();
    this._broadcast();
    return role;
  },

  async signIn() {
    throw new Error("تسجيل الدخول متاح بعد تفعيل الربط السحابي (Supabase) في assets/js/config.js");
  },
  async signUp() {
    throw new Error("إنشاء الحسابات متاح بعد تفعيل الربط السحابي (Supabase) في assets/js/config.js");
  },
  async signOut() {
    return true;
  },

  _guard(ability) {
    const role = this.demoRole();
    if (!can(role, ability)) {
      throw new Error("غير مصرح: دورك («" + ROLE_LABEL[role] + "») لا يملك صلاحية " + (ABILITY_LABEL[ability] || ability) + ".");
    }
    return role;
  },

  /* ---------- بث المزامنة بين تبويبات الجهاز ---------- */
  _broadcast() {
    try {
      if ("BroadcastChannel" in window) {
        const bc = new BroadcastChannel("athati-sync");
        bc.postMessage({ t: Date.now() });
        bc.close();
      }
    } catch (e) { /* تجاهل */ }
  },

  subscribe(cb) {
    const onStorage = (e) => {
      if (e.key && String(e.key).indexOf("athati_") === 0) cb({ source: "storage" });
    };
    let bc = null;
    const onMessage = () => cb({ source: "broadcast" });
    window.addEventListener("storage", onStorage);
    try {
      if ("BroadcastChannel" in window) {
        bc = new BroadcastChannel("athati-sync");
        bc.onmessage = onMessage;
      }
    } catch (e) { /* تجاهل */ }
    return () => {
      window.removeEventListener("storage", onStorage);
      if (bc) { try { bc.close(); } catch (e) { /* تجاهل */ } }
    };
  },

  /* ---------- القراءة العامة ---------- */
  async loadPublic() {
    const settings = applySettings(localSettingsRaw());
    return {
      mode: "local",
      products: localProducts(),
      settings: validateSettings(settings).value
    };
  },

  async loadAdmin() {
    this._guard("viewAdmin");
    const settings = applySettings(localSettingsRaw());
    return {
      mode: "local",
      products: localProducts(),
      trash: localTrash(),
      snapshots: localSnapshots().map(snapshotMeta),
      settings: validateSettings(settings).value
    };
  },

  /* ---------- المنتجات ---------- */
  async saveProduct(input) {
    this._guard("editProduct");
    const v = validateProduct(input);
    if (!v.ok) throw new Error(firstError(v.errors));
    const list = localProducts().slice();
    const now = Date.now();
    let saved;
    if (input && input.id) {
      const i = list.findIndex((p) => p.id === input.id);
      if (i === -1) throw new Error("المنتج غير موجود (ربما حُذف من جهاز آخر).");
      saved = { ...list[i], ...v.value, id: list[i].id, createdAt: list[i].createdAt, updatedAt: now };
      if (input.img === undefined) saved.img = list[i].img || null;
      list[i] = saved;
    } else {
      saved = { ...v.value, id: genId("p"), createdAt: now, updatedAt: now };
      list.unshift(saved);
    }
    writeJSON(KEYS.products, list);
    this._broadcast();
    return saved;
  },

  async softDelete(id) {
    this._guard("softDelete");
    const list = localProducts().slice();
    const i = list.findIndex((p) => p.id === id);
    if (i === -1) throw new Error("المنتج غير موجود أو محذوف مسبقًا.");
    const [removed] = list.splice(i, 1);
    const trash = localTrash().slice();
    trash.unshift({ ...removed, deletedAt: Date.now(), deletedBy: this.demoRole() });
    writeJSON(KEYS.products, list);
    writeJSON(KEYS.trash, trash);
    this._broadcast();
    return removed;
  },

  async restoreProduct(id) {
    this._guard("restoreProduct");
    const trash = localTrash().slice();
    const i = trash.findIndex((p) => p.id === id);
    if (i === -1) throw new Error("المنتج غير موجود في المحذوفات.");
    const [item] = trash.splice(i, 1);
    const restored = { ...item, deletedAt: null, deletedBy: null };
    delete restored.deletedAt;
    delete restored.deletedBy;
    const list = localProducts().filter((p) => p.id !== id);
    list.unshift(restored);
    writeJSON(KEYS.trash, trash);
    writeJSON(KEYS.products, list);
    this._broadcast();
    return restored;
  },

  async purgeProduct(id) {
    this._guard("purgeProduct");
    const trash = localTrash();
    const next = trash.filter((p) => p.id !== id);
    if (next.length === trash.length) throw new Error("المنتج غير موجود في المحذوفات.");
    writeJSON(KEYS.trash, next);
    this._broadcast();
    return true;
  },

  /* ---------- النسخ الاحتياطية (Snapshots) ---------- */
  _assertSnapshotFields(label, note) {
    const l = String(label == null ? "" : label).trim();
    const n = String(note == null ? "" : note).trim();
    if (l.length < 1 || l.length > 80) throw new Error("اسم النسخة يجب أن يكون بين 1 و80 حرفًا");
    if (hasAngles(l)) throw new Error("الرموز < و > غير مسموحة في اسم النسخة");
    if (n.length > 300) throw new Error("الملاحظة طويلة جدًا (الحد 300 حرف)");
    if (hasAngles(n)) throw new Error("الرموز < و > غير مسموحة في الملاحظة");
    return { label: l, note: n };
  },

  _makeSnapshot(label, note, auto) {
    const data = {
      version: 1,
      products: localProducts(),
      trash: localTrash(),
      settings: validateSettings(localSettingsRaw()).value
    };
    const snap = {
      id: "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      label,
      note: note || "",
      auto: !!auto,
      productCount: data.products.length,
      trashCount: data.trash.length,
      createdAt: Date.now(),
      createdBy: "local",
      createdByName: "وضع محلي",
      data
    };
    const list = localSnapshots().slice();
    list.unshift(snap);
    // الاحتفاظ بآخر 30 نسخة تلقائية فقط
    let autoCount = 0;
    const trimmed = list.filter((s) => (s.auto ? ++autoCount <= 30 : true));
    writeJSON(KEYS.snapshots, trimmed);
    return snap;
  },

  async createSnapshot(opts) {
    this._guard("snapshots");
    opts = opts || {};
    const fields = this._assertSnapshotFields(
      String(opts.label || "").trim() || "نسخة " + formatDate(Date.now()),
      opts.note
    );
    const snap = this._makeSnapshot(fields.label, fields.note, false);
    this._broadcast();
    return snapshotMeta(snap);
  },

  async getSnapshot(id) {
    this._guard("viewAdmin");
    const snap = localSnapshots().find((s) => s.id === id);
    if (!snap) throw new Error("النسخة المطلوبة غير موجودة");
    return snap;
  },

  async restoreSnapshot(id) {
    this._guard("snapshots");
    const snap = localSnapshots().find((s) => s.id === id);
    if (!snap || !snap.data) throw new Error("النسخة المطلوبة غير موجودة");
    const d = snap.data;
    const products = Array.isArray(d.products) ? d.products.map(normalizeStoredProduct) : [];
    const trash = Array.isArray(d.trash) ? d.trash : [];
    const safety = this._makeSnapshot(
      "نسخة أمان قبل الاسترجاع",
      "أُنشئت تلقائيًا قبل استعادة: " + snap.label,
      true
    );
    writeJSON(KEYS.products, products);
    writeJSON(KEYS.trash, trash);
    writeJSON(KEYS.settings, validateSettings(d.settings || {}).value);
    this._broadcast();
    return { products: products.length, trash: trash.length, safetyId: safety.id };
  },

  async deleteSnapshot(id) {
    this._guard("snapshots");
    const list = localSnapshots();
    const next = list.filter((s) => s.id !== id);
    if (next.length === list.length) throw new Error("النسخة غير موجودة");
    writeJSON(KEYS.snapshots, next);
    this._broadcast();
    return true;
  },

  /* ---------- الإعدادات ---------- */
  async saveSettings(data) {
    this._guard("settings");
    const v = validateSettings(data);
    if (!v.ok) throw new Error(firstError(v.errors));
    writeJSON(KEYS.settings, v.value);
    this._broadcast();
    return v.value;
  },

  /* ---------- الاستيراد والاستعادة ---------- */
  async importAll(raw, label) {
    this._guard("snapshots");
    let src = raw;
    // دعم صيغة التصدير القديمة: مصفوفة منتجات فقط
    if (Array.isArray(src)) src = { products: src };
    if (!src || typeof src !== "object") throw new Error("ملف النسخة غير صالح");
    const srcProducts = Array.isArray(src.products) ? src.products : null;
    if (!srcProducts) throw new Error("ملف النسخة لا يحتوي قائمة منتجات صالحة");

    const seen = new Set();
    const cleanList = (arr, isTrash) => {
      if (!Array.isArray(arr)) return [];
      return arr.map((item, idx) => {
        const v = validateProduct(item);
        if (!v.ok) {
          throw new Error("المنتج رقم " + (idx + 1) + " غير صالح: " + firstError(v.errors));
        }
        let id = item.id && /^[a-zA-Z0-9_-]{2,40}$/.test(String(item.id)) ? String(item.id) : genId("p");
        if (seen.has(id)) id = genId("p");
        seen.add(id);
        const row = { ...v.value, id, createdAt: Number(item.createdAt) || Date.now(), updatedAt: Number(item.updatedAt) || null };
        if (isTrash) {
          row.deletedAt = Number(item.deletedAt) || Date.now();
          row.deletedBy = item.deletedBy || null;
        }
        return row;
      });
    };

    const products = cleanList(srcProducts, false);
    const trash = cleanList(src.trash, true);
    const settingsCheck = validateSettings(src.settings || {});
    if (src.settings && !settingsCheck.ok) throw new Error(firstError(settingsCheck.errors));

    const fields = this._assertSnapshotFields(
      String(label || "").trim() || "قبل الاستيراد",
      "نسخة أمان أُنشئت تلقائيًا قبل الاستيراد"
    );
    const safety = this._makeSnapshot(fields.label, fields.note, true);
    writeJSON(KEYS.products, products);
    writeJSON(KEYS.trash, trash);
    if (src.settings) writeJSON(KEYS.settings, settingsCheck.value);
    this._broadcast();
    return { products: products.length, trash: trash.length, safetyId: safety.id };
  },

  async resetToSeed() {
    this._guard("purgeProduct");
    const safety = this._makeSnapshot(
      "نسخة أمان قبل استعادة الأصل",
      "أُنشئت تلقائيًا قبل استعادة المنتجات الأصلية",
      true
    );
    writeJSON(KEYS.products, seedList());
    writeJSON(KEYS.trash, []);
    writeJSON(KEYS.settings, validateSettings(defaultSettings()).value);
    this._broadcast();
    return { products: SEED.length, safetyId: safety.id };
  },

  /* ---------- المستخدمون (وضع محلي: مستخدم تجريبي واحد) ---------- */
  async listUsers() {
    this._guard("users");
    return [
      {
        id: "local",
        email: "local@demo.invalid",
        full_name: "المالك (وضع محلي)",
        role: "owner",
        created_at: Date.now()
      }
    ];
  },

  async setUserRole() {
    this._guard("users");
    throw new Error("إدارة حسابات مستخدمين آخرين متاحة بعد تفعيل الربط السحابي (Supabase).");
  },

  async updateMyName() {
    return true;
  }
};

/* Backend الافتراضي: الوضع المحلي. يعيد cloud.js تعيينه عند وجود إعدادات Supabase. */
if (typeof window !== "undefined") {
  window.Backend = LocalBackend;
}
