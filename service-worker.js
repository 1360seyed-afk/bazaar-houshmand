/* سرویس‌کار بازار هوشمند: فایل‌های خود سایت را ذخیره می‌کند تا در اینترنت ضعیف روستا
   صفحه بدون دانلود دوباره باز شود. درخواست‌های سرور (Supabase) هرگز کش نمی‌شوند
   تا قیمت‌ها و پیشنهادها همیشه تازه بمانند. */

const CACHE = 'bazaar-houshmand-v6';
const ASSETS = [
  'index.html', 'styles.css', 'manifest.json', 'icon.svg',
  'assets/cartons.jpg', 'assets/chair.jpg', 'assets/cups.png', 'assets/dates.jpg', 'assets/sugar.jpg',
  'js/app.js', 'js/api.js', 'js/bazaar.js', 'js/config.js', 'js/content.js', 'js/nodes.js', 'js/scene.js', 'js/showcase.js', 'js/welcome.js', 'js/plots.js', 'js/market-map.js',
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


/* اعلان گوشی (Web Push): Edge Function notify-push پیام را می‌فرستد و
   همین هندلر آن را نشان می‌دهد. کلیک، بازار یا معاملات را باز می‌کند. */
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { text: event.data ? event.data.text() : '' }; }
  const title = data.title || 'بازار هوشمند';
  const text = data.text || 'اعلان تازه‌ای در بازار هوشمند داری.';
  const target = data.url || 'index.html#notifications';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: text,
      icon: 'icon.svg',
      badge: 'icon.svg',
      dir: 'rtl',
      lang: 'fa',
      tag: data.tag || 'bazaar',
      data: { url: target }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url || 'index.html#notifications';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const open = clients.find((item) => item.url.includes(self.location.origin));
      if (open) {
        open.navigate(target);
        return open.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
