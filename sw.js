// 인터넷이 약해도 화면이 열리게 한다. 깃허브 API와 사진 요청에는 손대지 않는다.
const SHELL = "trip-shell-v3";
const FILES = ["./", "style.css", "app.js", "views.js", "ui.js", "logic.js", "github.js", "fonts/pretendard.css", "icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k.startsWith("trip-shell") && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function cacheFirst(request, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}
async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request, { cache: "no-cache" });
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(request, { ignoreSearch: true }) ?? (request.mode === "navigate" && await cache.match("./"));
    if (hit) return hit;
    throw e;
  }
}
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (url.origin !== location.origin) return;
  e.respondWith(url.pathname.endsWith(".woff2") ? cacheFirst(e.request, SHELL) : networkFirst(e.request));
});
