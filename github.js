import { applyChange, blankTrip, decodeText, encodeText } from "./logic.js";

const API = "https://api.github.com";
const FILE = "plan/trip.json";

export class ApiError extends Error {
  constructor(status) {
    super(`GitHub ${status}`);
    this.status = status;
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

  check() {
    return this.call(`/repos/${this.repo}`);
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

  async docs() {
    const tree = await (await this.call(`/repos/${this.repo}/git/trees/HEAD?recursive=1`)).json();
    return tree.tree.map((f) => f.path).filter((p) => p.startsWith("docs/") && p.endsWith(".md"));
  }

  async rendered(path) {
    return (await this.call(this.file(path), { accept: "application/vnd.github.html+json" })).text();
  }

  async raw(path) {
    return (await this.call(this.file(path), { accept: "application/vnd.github.raw+json" })).text();
  }

  async markdown(text) {
    return (await this.call("/markdown", { method: "POST", body: JSON.stringify({ text, mode: "gfm" }) })).text();
  }
}
