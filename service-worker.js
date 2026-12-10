/* سرویس‌کار بازار هوشمند: فایل‌های خود سایت را ذخیره می‌کند تا در اینترنت ضعیف روستا
   صفحه بدون دانلود دوباره باز شود. درخواست‌های سرور (Supabase) هرگز کش نمی‌شوند
   تا قیمت‌ها و پیشنهادها همیشه تازه بمانند. */

const CACHE = 'bazaar-houshmand-v1';
const ASSETS = [
  'index.html', 'styles.css', 'manifest.json', 'icon.svg',
  'assets/cartons.jpg', 'assets/chair.jpg', 'assets/cups.png', 'assets/dates.jpg', 'assets/sugar.jpg',
  'js/app.js', 'js/api.js', 'js/config.js', 'js/content.js', 'js/nodes.js', 'js/scene.js', 'js/showcase.js', 'js/welcome.js',
  'vendor/three.module.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase و esm.sh همیشه از شبکه
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        return response;
      }).catch(() => caches.match(request).then((hit) => hit || caches.match('index.html')))
    );
    return;
  }
  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) {
        fetch(request).then((response) => {
          if (response && response.ok) caches.open(CACHE).then((cache) => cache.put(request, response)).catch(() => {});
        }).catch(() => {});
        return hit;
      }
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      });
    })
  );
});
