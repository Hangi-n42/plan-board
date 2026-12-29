import { applyChange, blankTrip, decodeText, encodeText, panelData, parseCsv } from "./logic.js";

const API = "https://api.github.com";
const FILE = "plan/trip.json";

export class ApiError extends Error {
  constructor(status) {
    super(`GitHub ${status}`);
    this.status = status;
  }
}

// 키 없이 볼 때 쓰는 공개 자료. 이 사이트의 data 폴더에 있고, 비공개 저장소가 골라서 올려 준다.
export class PublicSite {
  constructor() {
    this.files = {};
  }

  async load(name) {
    const res = await fetch(`data/${name}.json`, { cache: "no-cache" });
    if (!res.ok) throw new ApiError(res.status);
    if (name === "site") this.saved = res.headers.has("x-saved"); // 인터넷이 안 돼서 받아 둔 것이 왔다 (sw.js)
    return res.json();
  }

  async poll() {
    const site = await this.load("site");
    const text = JSON.stringify(site.trip);
    this.site = site;
    if (text === this.last) return null;
    this.last = text;
    return site.trip;
  }

  async extras() {
    return this.site ?? this.load("site");
  }

  async documents() {
    return (this.pages ??= await this.load("docs"));
  }

  async image(path) {
    return `data/${path}`;
  }

  async docs() {
    return Object.keys(await this.documents());
  }

  async rendered(path) {
    const html = (await this.documents())[path];
    if (!html) throw new ApiError(404);
    return html;
  }
}

export class GitHub {
  constructor(repo, key) {
    this.repo = repo;
    this.key = key;
    this.etag = "";
    this.version = 0;
    this.queue = Promise.resolve();
  }

  async call(path, { accept = "application/vnd.github+json", headers = {}, ...init } = {}) {
    const res = await fetch(API + path, {
      ...init,
      cache: "no-store",
      headers: { Accept: accept, Authorization: `Bearer ${this.key}`, ...headers },
    });
    if (!res.ok && res.status !== 304) throw new ApiError(res.status);
    return res;
  }

  // 읽기만 되는 키를 처음에 걸러 낸다. 어디에도 연결되지 않는 빈 조각을 만들어 보므로 저장소 내용은 그대로다.
  async check() {
    await this.call(`/repos/${this.repo}`);
    await this.call(`/repos/${this.repo}/git/blobs`, { method: "POST", body: JSON.stringify({ content: "" }) });
  }

  file(path) {
    return `/repos/${this.repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  }

  async fetchTrip() {
    try {
      const res = await this.call(this.file(FILE));
      const body = await res.json();
      return { trip: JSON.parse(decodeText(body.content)), sha: body.sha, etag: res.headers.get("etag") };
    } catch (e) {
      if (e.status === 404) return { trip: blankTrip(), sha: undefined, etag: "" };
      throw e;
    }
  }

  // 바뀐 것이 없으면 null. 확인하는 사이에 저장이 끝났으면 옛 내용일 수 있어 버린다.
  async poll() {
    const started = this.version;
    if (this.etag) {
      const res = await this.call(this.file(FILE), { headers: { "If-None-Match": this.etag } });
      if (res.status === 304) return null;
    }
    const latest = await this.fetchTrip();
    if (started !== this.version) return null;
    this.etag = latest.etag;
    return latest.trip;
  }

  // 저장은 한 번에 하나씩. 그사이 파일이 바뀌었으면 최신본을 다시 받아 얹는다.
  save(change, message) {
    const run = this.queue.then(async () => {
      for (let attempt = 0; ; attempt++) {
        const { trip, sha } = await this.fetchTrip();
        const next = applyChange(trip, change);
        try {
          await this.call(this.file(FILE), {
            method: "PUT",
            body: JSON.stringify({ message, content: encodeText(JSON.stringify(next, null, 2) + "\n"), sha }),
          });
          this.version++;
          this.etag = "";
          return next;
        } catch (e) {
          if (![409, 422].includes(e.status) || attempt >= 4) throw e;
          await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
        }
      }
    });
    this.queue = run.catch(() => {});
    return run;
  }

  // 사진 파일 올리기. 이름이 겹치지 않으므로 다른 저장과 부딪히면 그대로 다시 올린다.
  async upload(path, base64, message) {
    const run = this.queue.then(async () => {
      for (let attempt = 0; ; attempt++) {
        try { return await this.call(this.file(path), { method: "PUT", body: JSON.stringify({ message, content: base64 }) }); }
        catch (e) {
          if (e.status !== 409 || attempt >= 4) throw e;
          await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
        }
      }
    });
    this.queue = run.catch(() => {});
    return run;
  }

  // 기록 사진의 주소. 한 번 받은 사진은 이 기기에 둔다.
  async image(path) {
    const cache = await openCache(), url = `https://cache.invalid/${encodeURIComponent(path)}`;
    let res = await cache?.match(url);
    if (!res) {
      res = await this.call(this.file(path), { accept: "application/vnd.github.raw+json" });
      await cache?.put(url, res.clone());
    }
    return URL.createObjectURL(new Blob([await res.blob()], { type: "image/jpeg" }));
  }

  // 계획 파일이 바뀐 기록. 새것부터 page쪽씩
  async history(page = 1) {
    const list = await (await this.call(`/repos/${this.repo}/commits?path=${FILE}&per_page=20&page=${page}`)).json();
    return list.map((c) => ({ sha: c.sha, parent: c.parents[0]?.sha, message: c.commit.message, at: c.commit.committer.date }));
  }

  async tripAt(sha) {
    if (!sha) return blankTrip();
    try { return JSON.parse(await (await this.call(`${this.file(FILE)}?ref=${sha}`, { accept: "application/vnd.github.raw+json" })).text()); }
    catch (e) { if (e.status === 404) return blankTrip(); throw e; }
  }

  async docs() {
    const text = await this.keep(`tree`, async () =>
      (await this.call(`/repos/${this.repo}/git/trees/HEAD?recursive=1`)).text());
    return JSON.parse(text).tree.map((f) => f.path).filter((p) => p.startsWith("docs/") && p.endsWith(".md"));
  }

  // PublicSite.extras와 같은 모양. 없는 자료는 그 칸만 비워 둔다.
  async extras() {
    const read = (path, parse) => this.raw(path).then(parse).catch(() => null);
    const [config, options, fares, rates, weather, panel, photos, places, climate, phrases, restaurants, backups, compare, open] = await Promise.all([
      read("config.json", JSON.parse), read("data/options.json", JSON.parse), read("data/flights.csv", parseCsv),
      read("data/exchange.csv", parseCsv), read("data/weather.csv", parseCsv),
      read("docs/panel/index.html", panelData), read("assets/photos.json", JSON.parse),
      read("data/places.json", JSON.parse), read("data/climate.json", JSON.parse), read("data/phrases.json", JSON.parse),
      read("data/restaurants.json", JSON.parse), read("data/backups.json", JSON.parse), read("data/compare.json", JSON.parse),
      fetch("data/site.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => null)]); // 마감일과 숙소 가격은 공개 자료에만 정리돼 있다
    return { config, options, fares, rates, weather, panel, photos, places, climate, phrases, restaurants, backups, compare, yen: open?.yen, deadlines: open?.deadlines, hotels: open?.hotels };
  }

  rendered(path) {
    return this.keep(`html:${path}`, async () =>
      (await this.call(this.file(path), { accept: "application/vnd.github.html+json" })).text());
  }

  raw(path) {
    return this.keep(`raw:${path}`, async () =>
      (await this.call(this.file(path), { accept: "application/vnd.github.raw+json" })).text());
  }

  // 인터넷이 끊기면 마지막으로 받은 내용을 돌려준다.
  async keep(name, load) {
    const cache = await openCache();
    const url = `https://cache.invalid/${encodeURIComponent(name)}`;
    try {
      const text = await load();
      await cache?.put(url, new Response(text));
      return text;
    } catch (e) {
      const old = e instanceof ApiError ? null : await cache?.match(url);
      if (old) return old.text();
      throw e;
    }
  }
}

const CACHE = "trip-data";
const openCache = () => (globalThis.caches ? caches.open(CACHE).catch(() => null) : null);
export const clearCache = () => globalThis.caches?.delete(CACHE);
