// Service worker: appka se otevře i bez signálu. Vždy zkouší síť (ať jsou změny hned vidět), cache je záloha.
const VERSION = 'codepsat-v3';
// cesty jsou relativní, ať appka běží v kořeni webu i v podsložce (GitHub Pages)
const ROOT = new URL('./', self.location).href;
const SHELL = ['./', 'css/app.css', 'css/screens.css', 'js/main.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/favicon.svg'].map((p) => new URL(p, ROOT).href);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin && url.href.startsWith(new URL('api/', ROOT).href)) return;
  const isFont = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (url.origin !== location.origin && !isFont) return;

  if (isFont) {
    // písma se nemění: nejdřív cache
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copy));
      return res;
    })));
    return;
  }

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req.mode === 'navigate' ? ROOT : req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req.mode === 'navigate' ? ROOT : req).then((hit) => hit || caches.match(ROOT))),
  );
});
