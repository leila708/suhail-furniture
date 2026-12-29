/* ============================================================
   أثاثي — Service Worker (PWA)
   - تخزين مسبق لهيكل الموقع (shell) للعمل دون اتصال
   - صفحات HTML: الشبكة أولًا ثم الكاش ثم صفحة عدم الاتصال
   - أصول ثابتة (CSS/JS/صور/أيقونات): الكاش أولًا مع تحديث بالخلفية
   - لا يتم اعتراض طلبات Supabase أو الخطوط الخارجية إطلاقًا
   ============================================================ */
const VERSION = "athati-v2.1.0";
const SHELL_CACHE = VERSION + "-shell";
const RUNTIME_CACHE = VERSION + "-runtime";

// الأصول المولّدة برمجيًا (C++ / saql): scene.js + لكمة WebGL2 + الصور والأيقونات
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./discounts.html",
  "./add-product.html",
  "./contact.html",
  "./offline.html",
  "./manifest.webmanifest",
  "./assets/css/styles.css",
  "./assets/js/config.js",
  "./assets/js/store.js",
  "./assets/js/vendor/supabase.js",
  "./assets/js/cloud.js",
  "./assets/js/app.js",
  "./engine/viewer.js",
  "./generated/scene.js",
  "./assets/img/hero-home.jpg",
  "./generated/placeholder.png",
  "./generated/p1.png",
  "./generated/p2.png",
  "./generated/p3.png",
  "./generated/p4.png",
  "./generated/p5.png",
  "./generated/p6.png",
  "./generated/p7.png",
  "./generated/p8.png",
  "./generated/p9.png",
  "./generated/p10.png",
  "./generated/p11.png",
  "./generated/p12.png",
  "./generated/icon-192.png",
  "./generated/icon-512.png",
  "./generated/icon-maskable-192.png",
  "./generated/icon-maskable-512.png",
  "./generated/apple-touch-icon.png",
  "./generated/favicon-64.png"
];

const OFFLINE_URL = "./offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        // نضيف كل أصل على حدة حتى لا يُفشل أصلٌ مفقود التثبيت كله
        Promise.all(
          SHELL_ASSETS.map((url) =>
            fetch(new Request(url, { cache: "reload" }))
              .then((res) => (res && res.ok ? cache.put(url, res) : null))
              .catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("athati-") && key !== SHELL_CACHE && key !== RUNTIME_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

function isCacheableAsset(url) {
  return /\.(css|js|mjs|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|webmanifest)$/i.test(url.pathname);
}

async function networkFirstPage(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const fresh = await fetch(request, { signal: controller.signal });
    clearTimeout(timer);
    if (fresh && fresh.ok) {
      const copy = fresh.clone();
      cache.put(request, copy).catch(() => {});
    }
    return fresh;
  } catch (err) {
    const cached =
      (await cache.match(request, { ignoreSearch: true })) ||
      (await cache.match(request.url.split("?")[0], { ignoreSearch: true }));
    if (cached) return cached;
    const offline = await cache.match(OFFLINE_URL);
    if (offline) return offline;
    return new Response("لا يوجد اتصال بالإنترنت", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      if (res && res.ok && res.type === "basic") {
        cache.put(request, res.clone()).catch(() => {});
      }
      return res;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(network.catch(() => null));
    return cached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  const shell = await caches.open(SHELL_CACHE);
  const fallback = await shell.match(request.url.split("?")[0], { ignoreSearch: true });
  return fallback || new Response("", { status: 504, statusText: "Offline" });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // لا نتدخل إلا في طلبات GET من نفس الأصل
  if (request.method !== "GET") return;
  let url;
  try {
    url = new (self.URL)(request.url);
  } catch (err) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (request.headers.has("range")) return;

  // طلبات التنقل بين الصفحات: الشبكة أولًا مع بديل محفوظ
  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }

  // طلبات واجهة برمجة التطبيقات نفسها لا تُخزَّن أبدًا (Supabase أصله مختلف أصلًا)
  if (/\/rest\/|\/auth\/|\/realtime\/|\/storage\//.test(url.pathname)) return;

  if (isCacheableAsset(url)) {
    event.respondWith(staleWhileRevalidate(event, request));
    return;
  }

  // أي طلب آخر من نفس الأصل: الشبكة ثم الكاش
  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches.match(request, { ignoreSearch: true });
      return cached || Response.error();
    })
  );
});
