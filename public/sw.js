// Dřívější verze webu byla offline appka se service workerem. Ten v prohlížečích, kde zůstal,
// při další kontrole stáhne tenhle soubor: smaže starou cache, odhlásí se a stránku načte znovu.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key);
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
  })());
});
