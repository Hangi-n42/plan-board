import { applyChange, blankTrip, Conflict, isDate, makeInvite, num, panelData, parseCsv, readInvite } from "./logic.js";
import { clearCache, GitHub } from "./github.js";
import { $, external, h, icon, photo, sheet, toast } from "./ui.js";
import { VIEWS } from "./views.js";

const POLL_MS = 15000, EXTRAS_MS = 5 * 60000;
const TABS = { home: ["홈", "house"], plan: ["일정", "calendar-days"], todo: ["할 일", "list-checks"], price: ["항공권", "plane"], docs: ["문서", "book-open"] };

const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(`trip.${k}`)); } catch { return null; } },
  set: (k, v) => localStorage.setItem(`trip.${k}`, JSON.stringify(v)),
  drop: (k) => localStorage.removeItem(`trip.${k}`),
};

export const app = {
  me: store.get("me"),
  trip: store.get("cache") ?? blankTrip(),
  loaded: Boolean(store.get("cache")),
  extras: { config: null, options: null, fares: [], rates: [], weather: [], panel: null, photos: [], hero: null },
  extrasReady: false,
  gh: null,
  ui: {},
  save, quickSave, edit, render, explain, go, confirmPlan,
};
let sync = { text: "불러오는 중", bad: false }, saving = 0, extrasAt = 0;

export function explain(e) {
  if (e.status === 401) return "키가 만료됐거나 잘못됐어요. 새 초대 링크가 필요해요.";
  if (e.status === 403) return "권한이 없거나 요청이 너무 많았어요. 잠시 뒤 다시 해 주세요.";
  if (e.status === 404) return "찾지 못했어요. 저장소 이름과 키의 권한을 확인해 주세요.";
  if (e instanceof SyntaxError) return "자료 파일의 형식이 깨졌어요. 깃허브에서 plan/trip.json을 확인해 주세요.";
  return "깃허브에 연결하지 못했어요. 인터넷을 확인해 주세요.";
}

// ---------- 처음 연결 ----------

function setup(invite, error = "") {
  $("top").hidden = $("foot").hidden = true;
  document.body.className = "setup";
  const invited = Boolean(invite.key);
  const name = h("input", { id: "f-name", name: "name", required: true, maxLength: 20, value: app.me?.name ?? "", autocomplete: "nickname" });
  const repo = h("input", { id: "f-repo", name: "repo", required: true, value: invite.repo, placeholder: "아이디/저장소", autocapitalize: "none", spellcheck: false });
  const key = h("input", { id: "f-key", name: "key", type: "password", required: true, value: invite.key, autocomplete: "off" });
  const button = h("button", { className: "main" }, "시작하기");
  const message = h("p", { role: "alert", className: "error" }, error);
  $("main").replaceChildren(h("section", { className: "welcome" },
    h("img", { src: "icon.svg", alt: "", width: 72, height: 72 }),
    h("h1", {}, invited ? "초대받으셨어요" : "우리 계획"),
    h("p", {}, invited
      ? "이름만 적으면 함께 보고 고칠 수 있어요."
      : "초대 링크를 받았다면 그 링크로 다시 열어 주세요. 처음 만드는 사람은 저장소와 키를 넣어요."),
    h("form", { onsubmit: async (ev) => {
      ev.preventDefault();
      button.disabled = true;
      message.textContent = "";
      const next = { name: name.value.trim(), repo: repo.value.trim(), key: key.value.trim() };
      try {
        if (!/^[\w.-]+\/[\w.-]+$/.test(next.repo)) throw { status: 404 };
        await new GitHub(next.repo, next.key).check();
        if (app.me?.repo !== next.repo) { app.trip = blankTrip(); app.loaded = false; store.drop("cache"); await clearCache(); }
        app.me = next;
        store.set("me", next);
        start();
      } catch (e) {
        message.textContent = explain(e);
        button.disabled = false;
      }
    } },
      h("label", { htmlFor: "f-name" }, "내 이름", name),
      h("label", { hidden: invited }, "저장소", repo),
      h("label", { hidden: invited }, "깃허브 키", key),
      message, button),
    h("p", { className: "muted" }, "접속 키는 이 기기에만 저장돼요. 공용 기기에서는 쓰지 마세요.")));
}

// ---------- 저장 ----------

async function save(change, what) {
  const before = app.trip;
  saving++;
  setSync("저장 중");
  try {
    app.trip = applyChange(app.trip, change);
    render();
    app.trip = await app.gh.save(change, `${app.me.name}: ${what}`);
    store.set("cache", app.trip);
    setSync("저장됨");
  } catch (e) {
    app.trip = before;
    setSync("저장 안 됨", true);
    if (e instanceof Conflict) await refresh(true);
    throw e;
  } finally {
    saving--;
    render();
  }
}

function quickSave(change, what, done) {
  return save(change, what).then(() => done?.(), (e) => sheet("저장하지 못했어요",
    h("p", {}, e instanceof Conflict ? "다른 사람이 먼저 바꿨어요. 최신 내용으로 바꿔 뒀으니 확인하고 다시 해 주세요." : explain(e)),
    h("button", { className: "main", onclick: () => $("dialog").close() }, "확인")));
}

function confirmPlan(plan) {
  sheet(`${plan.name} 안으로 정할까요?`,
    h("p", {}, "첫 화면과 깃허브의 일정이 이 안으로 바뀌어요. 다른 안은 지워지지 않고, 언제든 다시 바꿀 수 있어요."),
    h("button", { className: "main", onclick: () => {
      $("dialog").close();
      quickSave({ action: "activePlan", item: plan.id }, `${plan.name} 안으로 결정`, () => toast("이 안으로 정했어요"));
    } }, "이 안으로 정하기"));
}

const FIELDS = {
  item: { title: ["일정", "text", true], time: ["시각 (예: 09:30 또는 09:30~11:00)", "text"], cost: ["1인 비용 (엔)", "number"], note: ["메모", "area"] },
  decisions: { text: ["정할 것", "text", true], due: ["언제까지", "date"] },
  bookings: { text: ["예약할 것", "text", true], status: ["상태", ["예약 전", "예약함", "취소"]], due: ["언제까지", "date"], note: ["메모", "area"] },
  packing: { text: ["준비물", "text", true] },
  expenses: { text: ["내용", "text", true], amount: ["금액", "number", true], currency: ["통화", ["KRW", "JPY"]], paidBy: ["낸 사람", "text"], date: ["날짜", "date"] },
};
const TITLES = { item: "일정", decisions: "정할 것", bookings: "예약", packing: "준비물", expenses: "쓴 돈" };

function edit(at, base) {
  const kind = at.list ?? "item", fields = FIELDS[kind], inputs = {};
  const labels = Object.entries(fields).map(([name, [label, type, required]]) => {
    const old = String(base?.[name] ?? (name === "paidBy" ? app.me.name : ""));
    // 날짜·금액 칸에 넣을 수 없는 값("1월 말")은 글자 칸으로 보여 주어 지워지지 않게 한다.
    const fits = type === "date" ? isDate(old) : type === "number" ? num(old) !== null && !old.includes(",") : true;
    const el = Array.isArray(type)
      ? h("select", {}, [...new Set([...type, ...(old ? [old] : [])])].map((o) => h("option", {}, o)))
      : type === "area" ? h("textarea", { rows: 3 })
        : h("input", { type: old && !fits ? "text" : type, required: Boolean(required) });
    if (type === "number") { el.inputMode = "decimal"; el.step = "any"; }
    if (old !== "" || !Array.isArray(type)) el.value = old;
    el.id = `e-${name}`;
    inputs[name] = el;
    return h("label", { htmlFor: el.id }, label, el);
  });
  const notice = h("div", { role: "alert" });
  const main = h("button", { className: "main" }, "저장");
  const buttons = h("div", { className: "buttons" }, main);
  const submit = async (action) => {
    for (const b of buttons.children) b.disabled = true;
    const item = { ...(base ?? { id: crypto.randomUUID() }) };
    if (!base && ["decisions", "packing"].includes(kind)) item.done = false;
    for (const [k, el] of Object.entries(inputs)) item[k] = el.value.trim();
    const label = item.title || item.text;
    const list = action === "delete" ? listOf(at) : null;
    const index = list?.findIndex((x) => x.id === base.id);
    try {
      await save({ action, at, item, base }, `${label} ${action === "delete" ? "삭제" : base ? "수정" : "추가"}`);
      $("dialog").close();
      if (action === "delete") {
        toast("지웠어요", "되돌리기", () => quickSave({ action: "save", at, item: base, base: null, index }, `${label} 되돌리기`, () => toast("되돌렸어요")));
      } else toast("저장했어요");
    } catch (e) {
      if (e instanceof Conflict && e.current) {
        const now = e.current;
        base = now;
        notice.replaceChildren(
          h("p", {}, "그사이 다른 사람이 이 항목을 바꿨어요. 지금 저장된 내용은 이거예요."),
          h("p", { className: "quote" }, Object.entries(fields).map(([k, [l]]) => `${l}: ${now[k] || "-"}`).join("\n")),
          h("p", {}, "저장을 다시 누르면 내가 적은 내용으로 바뀌어요."));
      } else {
        notice.replaceChildren(h("p", { className: "error" }, e instanceof Conflict
          ? "그사이 다른 사람이 이 항목을 지웠어요. 내용이 필요하면 복사해 새로 추가해 주세요." : explain(e)));
      }
      notice.scrollIntoView({ block: "nearest" });
      for (const b of buttons.children) b.disabled = false;
    }
  };
  if (base) buttons.append(h("button", { type: "button", className: "danger", onclick: () => submit("delete") }, icon("trash-2"), "지우기"));
  const map = kind === "item" && base && !/→|^숙박|비행기/.test(base.title)
    ? external(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(base.title.replace(/^[^:]{1,20}:\s*/, ""))}`,
      icon("map-pin"), "지도에서 찾기", icon("external-link")) : null;
  if (map) map.className = "map-link";
  sheet(`${TITLES[kind]} ${base ? "고치기" : "추가"}`,
    h("form", { onsubmit: (ev) => { ev.preventDefault(); submit("save"); } }, labels, map, notice, buttons));
}
const listOf = (at) => at.list ? app.trip[at.list] : app.trip.plans.find((p) => p.id === at.plan)?.days.find((d) => d.id === at.day)?.items;

// ---------- 설정 ----------

function settings() {
  const { photos } = app.extras;
  sheet("함께 쓰기와 설정",
    h("section", {}, h("h3", {}, "친구 초대"),
      h("p", {}, "이 링크를 가진 사람은 누구나 계획을 보고 고칠 수 있어요. 친구에게 직접 보내고 단체방에는 올리지 마세요."),
      h("button", { className: "main", onclick: async (ev) => {
        const button = ev.currentTarget;
        const link = makeInvite(location.origin + location.pathname, app.me.repo, app.me.key);
        try { await navigator.clipboard.writeText(link); button.replaceChildren(icon("check"), "복사했어요"); }
        catch { button.replaceWith(h("input", { readOnly: true, value: link, "aria-label": "초대 링크" })); }
      } }, icon("user-plus"), "초대 링크 복사")),
    h("section", {}, h("h3", {}, "내 이름"),
      h("form", { className: "inline", onsubmit: (ev) => {
        ev.preventDefault();
        app.me = { ...app.me, name: ev.target.elements.name.value.trim() || app.me.name };
        store.set("me", app.me);
        toast("이름을 바꿨어요");
        render();
      } }, h("input", { name: "name", value: app.me.name, maxLength: 20, required: true, "aria-label": "내 이름" }), h("button", {}, "바꾸기"))),
    h("section", {}, h("h3", {}, "원본"),
      h("p", { className: "map-link" }, external(`https://github.com/${app.me.repo}`, "깃허브 저장소 열기"), icon("external-link"))),
    photos.length > 0 && h("section", {}, h("h3", {}, "사진 출처"),
      h("ul", { className: "credits" }, photos.map((p) => h("li", {}, external(p.page, p.alt), ` · ${p.author} · `, external(p.licenseUrl, p.license))))),
    h("section", {}, h("h3", {}, "이 기기에서 나가기"),
      h("p", {}, "이 기기에 저장된 키와 내용을 지워요. 깃허브에 있는 계획은 그대로예요."),
      h("button", { className: "danger", onclick: async () => {
        store.drop("me"); store.drop("cache");
        await clearCache();
        location.reload();
      } }, "키와 저장된 내용 지우기")));
}

// ---------- 뼈대 ----------

const route = () => {
  const [, tab = "home", ...rest] = decodeURIComponent(location.hash).split("/");
  return TABS[tab] ? { tab, arg: rest.join("/") } : { tab: "home", arg: "" };
};
function go(tab, arg = "") {
  const hash = `#/${tab}${arg ? `/${encodeURIComponent(arg)}` : ""}`;
  if (location.hash === hash) render(); else location.hash = hash;
}

function setSync(text, bad = false) {
  sync = { text, bad };
  const b = $("sync");
  if (!b) return;
  b.classList.toggle("bad", bad);
  b.lastChild.textContent = text;
}

function render() {
  if (!app.gh) return;
  const { tab, arg } = route();
  document.body.className = `tab-${tab}`;
  const focus = document.activeElement?.id;
  $("top").hidden = false;
  $("top").replaceChildren(
    h("a", { className: "brand", href: "#/home", "aria-label": "우리 계획 홈" }, h("img", { src: "icon.svg", alt: "", width: 28, height: 28 }), h("span", {}, "우리 계획")),
    h("nav", { "aria-label": "주 메뉴" }, Object.entries(TABS).map(([id, [text, name]]) =>
      h("a", { id: `nav-${id}`, href: `#/${id}`, "aria-current": tab === id ? "page" : null }, icon(name), h("span", {}, text)))),
    h("div", { className: "tools" },
      h("button", { id: "sync", className: sync.bad ? "bad" : "", title: "지금 새로고침", onclick: () => refresh(true) }, icon("refresh-cw"), h("span", {}, sync.text)),
      h("button", { id: "me", className: "avatar", "aria-label": "함께 쓰기와 설정", onclick: settings }, [...app.me.name][0] ?? "나")));
  VIEWS[tab](app, $("main"), arg);
  const { photos } = app.extras;
  $("foot").hidden = false;
  $("foot").replaceChildren(h("p", {}, "고친 내용은 비공개 깃허브 저장소에 바로 저장돼요."),
    photos.length > 0 && h("button", { className: "ghost", onclick: settings }, "사진 출처와 설정"));
  if (focus) $(focus)?.focus({ preventScroll: true });
}

// ---------- 새로고침 ----------

async function loadExtras() {
  extrasAt = Date.now();
  const gh = app.gh, x = app.extras;
  const before = JSON.stringify(x);
  const read = async (path, use) => {
    try { use(await gh.raw(path)); } catch { /* 없는 자료는 그 칸만 비워 둔다 */ }
  };
  await Promise.all([
    read("config.json", (t) => { x.config = JSON.parse(t); }),
    read("data/options.json", (t) => { x.options = JSON.parse(t); }),
    read("data/flights.csv", (t) => { x.fares = parseCsv(t); }),
    read("data/exchange.csv", (t) => { x.rates = parseCsv(t); }),
    read("data/weather.csv", (t) => { x.weather = parseCsv(t); }),
    read("docs/panel/index.html", (t) => { x.panel = panelData(t); }),
    read("assets/photos.json", (t) => {
      const p = JSON.parse(t);
      x.photos = p.photos.filter((v) => /^https:\/\/live\.staticflickr\.com\//.test(v.url));
      x.hero = x.photos.find((v) => v.id === p.hero) ?? null;
    }),
  ]);
  const first = !app.extrasReady;
  app.extrasReady = true;
  if (first || JSON.stringify(x) !== before) render();
}

async function refresh(force = false) {
  if (!app.gh || (saving && !force)) return;
  if (force || Date.now() - extrasAt > EXTRAS_MS) loadExtras();
  try {
    const latest = await app.gh.poll();
    const first = !app.loaded;
    app.loaded = true;
    if (latest) {
      app.trip = latest;
      store.set("cache", latest);
    }
    if (latest || first) render();
    setSync("최신");
  } catch (e) {
    if (e.status === 401) { app.gh = null; return setup({ repo: app.me.repo, key: "" }, explain(e)); }
    setSync(e instanceof SyntaxError ? "파일 오류" : "오프라인", true);
    if (!app.loaded) $("main").replaceChildren(h("section", { className: "page" }, h("p", { role: "alert" }, explain(e)),
      h("button", { onclick: () => refresh(true) }, "다시 시도")));
  }
}

function start() {
  app.gh = new GitHub(app.me.repo, app.me.key);
  if (!location.hash.startsWith("#/")) history.replaceState(null, "", "#/home");
  render();
  refresh(true);
}

addEventListener("hashchange", () => {
  const invite = readInvite(location.hash);
  if (invite.key) { history.replaceState(null, "", location.pathname); app.gh = null; return setup(invite); }
  if (!app.gh) return;
  render();
  scrollTo(0, 0);
});
$("skip").addEventListener("click", (e) => { e.preventDefault(); $("main").focus(); });
$("dialog").addEventListener("click", (e) => { if (e.target === $("dialog")) $("dialog").close(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

const invite = location.hash.startsWith("#/") ? { repo: "", key: "" } : readInvite(location.hash);
if (location.hash && !location.hash.startsWith("#/")) history.replaceState(null, "", location.pathname); // 주소창과 방문 기록에서 키를 지운다
if (invite.key || !app.me) setup(invite);
else start();
