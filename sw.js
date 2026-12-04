// Offline cache for the games. VERSION is replaced with the commit id at build time,
// so every deploy installs a fresh copy and drops the old one.
const VERSION = '71c9a5f';
const CORE = `games-${VERSION}`;
const FONTS = 'games-fonts';
const FILES = [
  './',
  'index.html',
  'fjollespil.html',
  'logikleg.html',
  'index.webmanifest',
  'fjollespil.webmanifest',
  'logikleg.webmanifest',
  'icons/fjollespil.png',
  'icons/logikleg.png',
];

// The games' web fonts. Cached at install so the first offline launch already has them.
const FONT_CSS = [
  'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap',
  'https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;700;800&display=swap',
];

function cacheFonts() {
  return caches.open(FONTS).then((c) => Promise.all(FONT_CSS.map((u) =>
    fetch(u, { mode: 'cors' }).then((res) => {
      if (!res.ok) return;
      c.put(u, res.clone());
      return res.text().then((css) => {
        const files = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
        return Promise.all(files.map((f) => fetch(f, { mode: 'cors' }).then((r) => r.ok && c.put(f, r))));
      });
    })
  ))).catch(() => {}); // best effort: the games fall back to a system font
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CORE).then((c) => c.addAll(FILES))
      .then(cacheFonts)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CORE && k !== FONTS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Online: fetch the newest page (falling back to the cache after 3 s on slow wifi).
// Offline: serve from the cache.
function networkFirst(req) {
  const fromCache = () => caches.match(req, { ignoreSearch: true });
  // no-cache: always ask GitHub Pages if there is a newer page, instead of reusing
  // the browser's copy for up to 10 minutes (Pages sends max-age=600).
  const net = fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) caches.open(CORE).then((c) => c.put(req, res.clone()));
    return res;
  });
  const slow = new Promise((resolve) => setTimeout(resolve, 3000)).then(fromCache);
  return Promise.race([net.catch(fromCache), slow.then((r) => r || net)]).then((r) => r || fromCache());
}

// Google Fonts never change for a given URL, so keep the first copy.
function cacheFirst(req) {
  return caches.open(FONTS).then((c) =>
    c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }))
  );
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(cacheFirst(e.request));
  } else if (url.origin === self.location.origin) {
    e.respondWith(networkFirst(e.request));
  }
});
