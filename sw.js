// Offline copy of the app.
// Pages: always the newest version when online, the saved copy when not.
// Fonts, sign-in code and card pictures: saved the first time they're seen.
// Collection data and prices are never handled here; the app keeps its own copy.
const APP = "pokedex-app-v1";
const MEDIA = "pokedex-media-v1";
const MAX_MEDIA = 600;
const SHELL = ["./", "manifest.json", "app-icon-180.png", "app-icon-192.png"];
const SIGN_IN_CODE = [
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js",
];
const CODE_HOSTS = ["www.gstatic.com", "fonts.googleapis.com", "fonts.gstatic.com"];
const MEDIA_HOSTS = ["tcgplayer-cdn.tcgplayer.com", "raw.githubusercontent.com"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(APP);
    await cache.addAll(SHELL);
    await Promise.allSettled(SIGN_IN_CODE.map(u => cache.add(u)));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("pokedex-") && name !== APP && name !== MEDIA) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

async function page(request) {
  const cache = await caches.open(APP);
  const url = new URL(request.url);
  const key = url.origin + url.pathname; // visitor links differ only after the "?"
  const fresh = fetch(request.url, { cache: "no-cache", credentials: "same-origin" }).then(res => {
    if (res.ok) cache.put(key, res.clone());
    return res;
  });
  fresh.catch(() => {});
  const saved = await cache.match(key);
  if (!saved) return fresh;
  // On a very slow connection, don't leave a blank screen
  const slow = new Promise(resolve => setTimeout(() => resolve(saved), 5000));
  return Promise.race([fresh.catch(() => saved), slow]);
}

async function keep(cacheName, event, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(event.request, { ignoreVary: true });
  const load = () => fetchAndKeep(cache, event, limit);
  if (!hit) return load();
  // An opaque copy might be a saved error, so check it again in the background
  if (hit.type === "opaque") event.waitUntil(load().catch(() => {}));
  return hit;
}
async function fetchAndKeep(cache, event, limit) {
  const res = await fetch(event.request);
  // Pictures come back "opaque": their status can't be read, but they can be shown
  if (res.ok || res.type === "opaque") {
    const copy = res.clone();
    const save = async () => {
      await cache.put(event.request, copy);
      if (!limit) return;
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(old);
    };
    save().catch(() => {});
  }
  return res;
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (e.request.mode === "navigate") {
    if (url.origin === location.origin) e.respondWith(page(e.request));
  } else if (url.origin === location.origin) {
    if (/\.(png|json)$/.test(url.pathname)) e.respondWith(keep(APP, e));
  } else if (CODE_HOSTS.includes(url.hostname)) {
    e.respondWith(keep(APP, e));
  } else if (MEDIA_HOSTS.includes(url.hostname) && e.request.destination === "image") {
    e.respondWith(keep(MEDIA, e, MAX_MEDIA));
  }
});
