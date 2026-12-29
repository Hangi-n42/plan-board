// 인터넷이 없거나 약해도 화면이 열리게 한다. 늘 새것을 먼저 받아 보고, 안 되면 받아 둔 것을 쓴다.
// 깃허브 API에는 손대지 않는다.
const SHELL = "trip-shell-v60", DATA = "trip-public", PHOTOS = "trip-photos";
const FILES = ["./", "style.css", "app.js", "views.js", "ui.js", "logic.js", "flow.js", "brands.js", "logos/7C.png", "logos/BX.png", "logos/KE.png", "logos/LJ.png", "logos/OZ.png", "logos/RS.png", "logos/TW.png", "logos/agoda.png", "logos/booking.png", "logos/expedia.svg", "logos/google.svg", "logos/gotogate.png", "logos/hanatour.png", "logos/kayak.jpg", "logos/kiwi.png", "logos/modetour.jpg", "logos/myrealtrip.png", "logos/naver.svg", "logos/nol.png", "logos/onlinetour.png", "logos/skyscanner.png", "logos/tourvis.png", "logos/traveloka.png", "logos/tripdotcom.svg", "logos/verygoodtour.png", "github.js", "cards.js", "food.js", "money.js", "compare.js", "fields.js", "history.js", "check.js", "journal.js", "home.js", "plan.js", "shared.js", "stay.js", "yen.js", "live.js", "fonts/pretendard.css", "icon.svg", "manifest.webmanifest"];
const PHOTO_HOST = "https://live.staticflickr.com";
const WAIT_MS = 4000; // 이보다 느리면 받아 둔 화면을 먼저 보여 준다
let slowUntil = 0; // 한 번 느렸으면 잠시 동안은 기다리지 않는다
let outdated = false; // 받아 둔 화면을 내준 뒤에 새 화면이 도착했는지

self.addEventListener("install", (e) => {
  // 처음 연 화면은 이 파일보다 먼저 자료를 받아서, 여행 자료도 여기서 한 번 받아 둔다. 못 받아도 설치는 한다.
  const data = caches.open(DATA).then((c) => c.addAll(["data/site.json", "data/docs.json"].map((f) => new Request(f, { cache: "no-cache" })))).catch(() => {});
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => data).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k.startsWith("trip-shell") && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => { if (e.data === "outdated?" && outdated) announce(); });

async function announce() {
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const page of pages) page.postMessage("outdated");
}

async function cacheFirst(request, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

// 화면은 받아 둔 자료임을 이 표시로 안다.
const saved = async (res) => new Response(await res.blob(), { headers: { "content-type": res.headers.get("content-type") ?? "", "x-saved": "1" } });

async function networkFirst(event, name) {
  const { request } = event, cache = await caches.open(name);
  const old = await cache.match(request, { ignoreSearch: true }) ?? (request.mode === "navigate" ? await cache.match("./") : undefined);
  let served = false;
  const fresh = fetch(request, { cache: "no-cache" }).then(async (res) => {
    if (!res.ok) return res;
    const late = served && name === SHELL && await res.clone().text() !== await old.clone().text();
    await cache.put(request, res.clone());
    if (late) { outdated = true; announce(); }
    return res;
  });
  if (!old) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  const slow = new Promise((done) => setTimeout(done, Date.now() < slowUntil ? 100 : WAIT_MS));
  const res = await Promise.race([fresh.catch(() => null), slow]);
  if (res && (res.ok || res.status < 500)) return res;
  served = true;
  slowUntil = Date.now() + 15000;
  return saved(old.clone());
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (url.origin === PHOTO_HOST && e.request.mode === "cors") return e.respondWith(cacheFirst(e.request, PHOTOS));
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith(".woff2")) return e.respondWith(cacheFirst(e.request, DATA));
  e.respondWith(networkFirst(e, url.pathname.includes("/data/") ? DATA : SHELL));
});
