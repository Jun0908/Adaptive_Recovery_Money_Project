const CACHE = "bluetruth-desk-v4";
const FILES = [
  "/bluetruth/", "/bluetruth/desk.js", "/bluetruth/desk.css", "/bluetruth/qrcode.mjs",
  "/bluetruth/ledger.js", "/bluetruth/serial.js",
  "/bluetruth/handover.js",
  "/page-language.js", "/language.js", "/style.css", "/kamome-logo.png",
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map(path => new Request(path, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("bluetruth-desk-") && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  const key = url.pathname === "/bluetruth/index.html" ? "/bluetruth/" : url.pathname;
  if (event.request.method !== "GET" || url.origin !== self.location.origin || !FILES.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(key)) || fetch(event.request);
  })());
});
