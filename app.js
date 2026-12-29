import { applyChange, blankTrip, clock, Conflict, dateLabel, isDate, makeInvite, mapLinks, num, readInvite } from "./logic.js";
import { clearCache, GitHub, PublicSite } from "./github.js";
import { $, external, h, icon, isApple, keepOpen, photo, sheet, toast } from "./ui.js";
import { checkDay } from "./check.js";
import { cardsBlock } from "./cards.js";
import { FIELDS, TITLES } from "./fields.js";
import { planB } from "./food.js";
import { VIEWS } from "./views.js";
import { watchRate } from "./live.js";

const POLL_MS = 15000, VIEW_POLL_MS = 60000, EXTRAS_MS = 5 * 60000;
const TABS = { home: ["홈", "house"], plan: ["일정", "calendar-days"], todo: ["준비", "list-checks"], price: ["가격", "ticket"], yen: ["엔화", "japanese-yen"], more: ["더보기", "menu"] };
const PAGES = [...Object.keys(TABS), "today", "cards", "compare", "food", "money", "history", "journal", "docs"]; // 메뉴에 없는 화면까지

const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(`trip.${k}`)); } catch { return null; } },
  set: (k, v) => localStorage.setItem(`trip.${k}`, JSON.stringify(v)),
  drop: (k) => localStorage.removeItem(`trip.${k}`),
};

export const app = {
  me: store.get("me"),
  trip: store.get("cache") ?? blankTrip(),
  loaded: Boolean(store.get("cache")),
  extras: { config: null, options: null, fares: [], rates: [], weather: [], panel: null, places: null, climate: null, phrases: null, restaurants: null, backups: null, compare: null, yen: null, deadlines: [], hotels: null, photos: [], hero: null },
  extrasReady: false,
  gh: null, // 자료를 가져오는 곳. 키가 있으면 GitHub, 없으면 PublicSite
  get canEdit() { return Boolean(this.me); },
  ui: {},
  save, quickSave, edit, render, explain, go, confirmPlan, settings,
};
let sync = { text: "불러오는 중", bad: false }, saving = 0, extrasAt = 0;

export function explain(e) {
  if (e.status === 401) return "키가 만료됐거나 잘못됐어요. 키를 다시 복사하거나 새 링크를 받아 주세요.";
  if (e.status === 403) return "권한이 없거나 요청이 너무 많았어요. 잠시 뒤 다시 해 주세요.";
  if (e.status === 404) return "찾지 못했어요. 저장소 이름과 키의 권한을 확인해 주세요.";
  if (e instanceof SyntaxError) return "자료 파일의 형식이 깨졌어요. 깃허브에서 plan/trip.json을 확인해 주세요.";
  return "깃허브에 연결하지 못했어요. 인터넷을 확인해 주세요.";
}

// ---------- 처음 연결 ----------

function setup(invite, error = "") {
  $("top").hidden = $("foot").hidden = true;
  document.body.className = "setup";
  delete $("main").dataset.view;
  const invited = Boolean(invite.key), known = Boolean(invite.repo); // known: 저장소는 정해졌고 키만 만들면 되는 링크
  const name = h("input", { id: "f-name", name: "name", required: true, maxLength: 20, value: app.me?.name ?? "", autocomplete: "nickname" });
  const repo = h("input", { id: "f-repo", name: "repo", required: true, value: invite.repo, placeholder: "아이디/저장소", autocapitalize: "none", spellcheck: false });
  const key = h("input", { id: "f-key", name: "key", type: "password", required: true, value: invite.key, autocomplete: "off" });
  const button = h("button", { className: "main" }, "고치기 켜기");
  const message = h("p", { role: "alert", className: "error" }, error);
  $("main").replaceChildren(h("section", { className: "welcome" },
    h("img", { src: "icon.svg", alt: "", width: 72, height: 72 }),
    h("h1", {}, "고치기 켜기"),
    h("p", {}, invited
      ? "이름만 적으면 이 기기에서 바로 고칠 수 있어요."
      : known ? "처음 한 번만 하면 돼요. 끝나면 친구에게 보낼 링크가 바로 나와요."
      : "보기만 할 때는 필요 없어요. 고칠 사람만 저장소와 깃허브 키를 넣어요."),
    known && !invited && keySteps(invite.repo),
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
        if (known && !invited) sheet("이제 친구에게 보내세요", inviteBox());
      } catch (e) {
        message.textContent = explain(e);
        button.disabled = false;
      }
    } },
      h("label", { htmlFor: "f-name" }, "내 이름", name),
      h("label", { hidden: known }, "저장소", repo),
      h("label", { hidden: invited }, "깃허브 키", key),
      message, button,
      h("button", { type: "button", className: "ghost", onclick: start }, "켜지 않고 보기만 하기")),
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

const maps = (kind, item) => kind === "item" && item ? h("div", { className: "map-links" },
  mapLinks(item, app.extras.places).map(([text, url]) => {
    const a = external(url, icon("map-pin"), text);
    a.className = "button";
    return a;
  })) : null;

const dateOf = (item) => app.trip.plans.flatMap((p) => p.days).find((d) => d.items?.some((i) => i.id === item.id))?.date;

// 보기만 할 때 항목을 누르면 내용을 크게 보여 준다.
function view(kind, item) {
  sheet(item.title || item.text,
    item.time && h("p", {}, item.time.includes("~") ? `${item.time.replace("~", "부터 ")}까지` : item.time),
    item.due && h("p", {}, `${isDate(item.due) ? dateLabel(item.due) : item.due}까지`),
    item.status && h("p", {}, item.status),
    num(item.cost) !== null && h("p", {}, `1인 ${num(item.cost).toLocaleString("ko-KR")}엔`),
    item.note && h("p", {}, item.note),
    maps(kind, item),
    kind === "item" && planB(item, dateOf(item), app.extras),
    kind === "item" && cardsBlock(item, app.extras.phrases));
}

// draft: 미리 채워 둘 값. 저장하기 전까지는 원래 항목이 그대로다.
function edit(at, base, draft) {
  const kind = at.list ?? "item", fields = FIELDS[kind], inputs = {};
  if (!app.canEdit) return view(kind, base);
  const labels = Object.entries(fields).map(([name, [label, type, required]]) => {
    const old = String(draft?.[name] ?? base?.[name] ?? (name === "paidBy" ? app.me.name : ""));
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
  const notice = h("div", { role: "alert" }), id = base?.id ?? crypto.randomUUID(); // 다시 눌러도 같은 항목이 두 개 생기지 않게
  const main = h("button", { className: "main" }, "저장");
  const buttons = h("div", { className: "buttons" }, main);
  const submit = async (action) => {
    for (const b of buttons.children) b.disabled = true;
    const item = { ...(base ?? { id }) };
    if (!base && ["decisions", "packing"].includes(kind)) item.done = false;
    for (const [k, el] of Object.entries(inputs)) if (el.value.trim() || k !== "place" || base?.place) item[k] = el.value.trim();
    const label = item.title || item.text;
    const list = action === "delete" ? listOf(at) : null;
    const index = list?.findIndex((x) => x.id === base.id);
    try {
      await save({ action, at, item, base }, `${label} ${action === "delete" ? "삭제" : base ? "수정" : "추가"}`);
      $("dialog").close();
      if (action === "delete") {
        toast("지웠어요", "되돌리기", () => quickSave({ action: "save", at, item: base, base: null, index }, `${label} 되돌리기`, () => toast("되돌렸어요")));
      } else {
        // 고친 일정이 다른 일정과 겹치거나 쉬는 곳이면 바로 알린다.
        const day = kind === "item" && app.trip.plans.find((p) => p.id === at.plan)?.days.find((d) => d.id === at.day);
        const wrong = day && checkDay(day, app.extras).find((x) => x.level !== "note" && x.id === item.id);
        toast(wrong ? `저장했어요. 그런데 ${wrong.text}` : "저장했어요");
      }
    } catch (e) {
      if (!base && e instanceof Conflict && e.current) { base = e.current; return submit(action); } // 응답만 끊겨 이미 저장된 새 항목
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
  sheet(`${TITLES[kind]} ${base ? "고치기" : "추가"}`,
    h("form", { onsubmit: (ev) => { ev.preventDefault(); submit("save"); } }, labels, maps(kind, base), notice, buttons),
    kind === "item" && base && planB(base, dateOf(base), app.extras),
    kind === "item" && cardsBlock(base, app.extras.phrases));
}
const listOf = (at) => at.list ? app.trip[at.list] : app.trip.plans.find((p) => p.id === at.plan)?.days.find((d) => d.id === at.day)?.items;

// ---------- 설정 ----------

async function copy(button, link) {
  try { await navigator.clipboard.writeText(link); button.replaceChildren(icon("check"), "복사했어요"); }
  catch { button.replaceWith(h("input", { readOnly: true, value: link, "aria-label": "링크" })); }
}

function leave() {
  store.drop("me");
  store.drop("cache");
  return clearCache();
}

function settings() {
  const { photos } = app.extras, page = location.origin + location.pathname;
  sheet("공유와 설정",
    h("section", {}, h("h3", {}, "링크 보내기"),
      h("p", {}, "이 링크를 열면 누구나 바로 볼 수 있어요. 고칠 수는 없어요."),
      h("button", { className: "main", onclick: (ev) => copy(ev.currentTarget, page) }, icon("link"), "링크 복사")),
    install(),
    app.canEdit ? editing() : h("section", {}, h("h3", {}, "고치기"),
      h("p", {}, "일정을 고칠 사람만 켜면 돼요. 저장소 권한이 있는 깃허브 키가 필요해요."),
      h("button", { onclick: () => { $("dialog").close(); app.gh = null; setup({ repo: "", key: "" }); } }, "고치기 켜기")),
    photos.length > 0 && h("section", {}, h("h3", {}, "사진 출처"),
      h("ul", { className: "credits" }, photos.map((p) => h("li", {}, external(p.page, p.alt), ` · ${p.author} · `, external(p.licenseUrl, p.license))))));
}

// 깃허브에서 키를 만드는 순서. 저장소 고르기와 만들기 버튼만 직접 누르면 된다.
function keySteps(repo) {
  const [owner, name] = repo.split("/");
  const make = external(`https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: "trip-edit", target_name: owner, expires_in: "80", contents: "write" })}`, "깃허브에서 키 만들기", icon("external-link"));
  make.className = "button";
  return h("ol", { className: "steps" },
    h("li", {}, h("p", {}, make)),
    h("li", {}, "Repository access에서 ", h("b", {}, "Only select repositories"), "를 누르고 ", h("b", {}, name), "만 골라요."),
    h("li", {}, "맨 아래 ", h("b", {}, "Generate token"), "을 누르고, 나온 키를 복사해요."),
    h("li", {}, "여기로 돌아와 이름을 적고 키를 붙여 넣어요."));
}

function inviteBox() {
  const link = makeInvite(location.origin + location.pathname, app.me.repo, app.me.key);
  return h("section", {}, h("p", {}, "이 링크에는 키가 들어 있어서 받은 사람도 고칠 수 있어요. 함께 고칠 친구에게만 직접 보내세요."),
    h("div", { className: "map-links" },
      navigator.share && h("button", { className: "main", onclick: () => navigator.share({ url: link }).catch(() => {}) }, icon("user-plus"), "친구에게 보내기"),
      h("button", { onclick: (ev) => copy(ev.currentTarget, link) }, icon("link"), "고칠 수 있는 링크 복사")));
}

const editing = () => [
  h("section", {}, h("h3", {}, "내 이름"),
    h("form", { className: "inline", onsubmit: (ev) => {
      ev.preventDefault();
      app.me = { ...app.me, name: ev.target.elements.name.value.trim() || app.me.name };
      store.set("me", app.me);
      toast("이름을 바꿨어요");
      render();
    } }, h("input", { name: "name", value: app.me.name, maxLength: 20, required: true, "aria-label": "내 이름" }), h("button", {}, "바꾸기"))),
  h("section", {}, h("h3", {}, "함께 고칠 사람"), inviteBox()),
  h("section", {}, h("h3", {}, "변경 기록"),
    h("p", {}, "누가 언제 무엇을 바꿨는지 보고, 잘못 바꾼 것을 되돌려요."),
    h("button", { onclick: () => { $("dialog").close(); go("history"); } }, icon("history"), "변경 기록 보기")),
  h("section", {}, h("h3", {}, "원본"),
    h("p", { className: "map-link" }, external(`https://github.com/${app.me.repo}`, "깃허브 저장소 열기"), icon("external-link"))),
  h("section", {}, h("h3", {}, "고치기 끄기"),
    h("p", {}, "이 기기에 저장된 키를 지우고 보기만 해요."),
    h("button", { className: "danger", onclick: async () => { await leave(); location.reload(); } }, "키 지우기")),
];

// ---------- 뼈대 ----------

const route = () => {
  const [, tab = "home", ...rest] = decodeURIComponent(location.hash).split("/");
  return PAGES.includes(tab) ? { tab, arg: rest.join("/") } : { tab: "home", arg: "" };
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
  b.classList.toggle("quiet", text === "최신");
  b.lastChild.textContent = text;
}

function render() {
  if (!app.gh) return;
  const { tab, arg } = route();
  document.body.className = `tab-${tab} ${app.canEdit ? "" : "viewing"}`;
  const focus = document.activeElement?.id;
  $("top").hidden = false;
  $("top").replaceChildren(...[
    !TABS[tab] && h("a", { className: "go-up", href: "#/more", "aria-label": "더보기로 돌아가기" }, icon("chevron-left")),
    h("a", { className: "brand", href: "#/home", "aria-label": "우리 계획 홈" }, h("img", { src: "icon.svg", alt: "", width: 28, height: 28 }), h("span", {}, "우리 계획")),
    h("nav", { "aria-label": "주 메뉴" }, Object.entries(TABS).map(([id, [text, name]]) =>
      h("a", { id: `nav-${id}`, href: `#/${id}`, "aria-current": (TABS[tab] ? tab : "more") === id ? "page" : null }, icon(name), h("span", {}, text)))),
    h("div", { className: "tools" },
      h("button", { id: "sync", className: `${sync.bad ? "bad" : ""} ${sync.text === "최신" ? "quiet" : ""}`, title: "지금 새로고침", onclick: () => refresh(true) }, icon("refresh-cw"), h("span", {}, sync.text)),
      app.canEdit
        ? h("button", { id: "me", className: "avatar", "aria-label": "공유와 설정", onclick: settings }, [...app.me.name][0] ?? "나")
        : h("button", { id: "me", className: "share", "aria-label": "공유와 설정", onclick: settings }, icon("link"), "공유"))].filter(Boolean));
  VIEWS[tab](app, $("main"), arg);
  const { photos } = app.extras;
  $("foot").hidden = false;
  $("foot").replaceChildren(h("p", {}, app.canEdit ? "고친 내용은 깃허브에 바로 저장되고, 공개 화면에는 몇 분 뒤에 나와요." : app.extras.updated && `${app.extras.updated} 기준${sync.text === "오프라인" ? "으로 받아 둔 내용" : ""}`),
    photos.length > 0 && h("button", { className: "ghost", onclick: settings }, "사진 출처와 설정"));
  if (focus) $(focus)?.focus({ preventScroll: true });
}

// ---------- 새로고침 ----------

async function loadExtras() {
  extrasAt = Date.now();
  const x = app.extras, before = JSON.stringify(x);
  try {
    const got = await app.gh.extras();
    // 이번에 못 받은 자료는 전에 받은 것을 그대로 둔다.
    for (const k of ["config", "options", "fares", "rates", "weather", "panel", "places", "climate", "phrases", "restaurants", "backups", "compare", "yen", "deadlines", "hotels"]) if (got[k]) x[k] = got[k];
    if (got.photos) {
      x.photos = got.photos.photos.filter((v) => /^https:\/\/live\.staticflickr\.com\//.test(v.url));
      x.hero = x.photos.find((v) => v.id === got.photos.hero) ?? null;
    }
    x.updated = got.updated ?? "";
  } catch { /* 다음 차례에 다시 받는다 */ }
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
    const was = sync.text;
    if (!app.canEdit && app.gh.site?.updated && app.extrasReady && app.gh.site.updated !== app.extras.updated) loadExtras();
    setSync(app.gh.saved ? "오프라인" : "최신", app.gh.saved);
    if (latest || first || Boolean(app.gh.saved) !== (was === "오프라인")) render();
    keepForLater();
  } catch (e) {
    if (e.status === 401 && app.me) {
      await leave();
      app.me = null;
      toast("키가 만료됐거나 지워져서 보기만 할 수 있어요");
      return start();
    }
    setSync(e instanceof SyntaxError ? "파일 오류" : "오프라인", true);
    if (!app.loaded) $("main").replaceChildren(h("section", { className: "page" }, h("p", { role: "alert" }, explain(e)),
      h("button", { onclick: () => refresh(true) }, "다시 시도")));
  }
}

function start() {
  app.gh = app.me ? new GitHub(app.me.repo, app.me.key) : new PublicSite();
  if (!location.hash.startsWith("#/")) history.replaceState(null, "", "#/home");
  render();
  refresh(true);
}

addEventListener("hashchange", () => {
  const invite = readInvite(location.hash);
  if (invite.repo) { history.replaceState(null, "", location.pathname); app.gh = null; return setup(invite); }
  if (!app.gh) return;
  render();
  scrollTo(0, 0);
});
$("skip").addEventListener("click", (e) => { e.preventDefault(); $("main").focus(); });
// 적던 내용이 있으면 바깥을 누르거나 뒤로 가도 바로 닫지 않는다.
$("dialog").addEventListener("click", (e) => { if (e.target === $("dialog") && !keepOpen()) $("dialog").close(); });
$("dialog").addEventListener("cancel", (e) => { if (e.target === $("dialog") && keepOpen()) e.preventDefault(); });
$("dialog").addEventListener("input", (e) => { if (e.target.form) $("dialog").dataset.typed = "1"; });
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
// 여행 중에는 남은 시간이 1분마다 바뀐다.
let shownAt = clock();
setInterval(() => {
  const now = clock();
  if (document.hidden || !app.gh || now.minute === shownAt.minute) return;
  const days = app.trip.plans.flatMap((p) => p.days.map((d) => d.date));
  if (route().tab === "home" && (days.includes(now.date) || now.date !== shownAt.date)) render();
  shownAt = now;
}, 5000);

let polledAt = 0;
setInterval(() => {
  if (document.hidden || Date.now() - polledAt < (app.canEdit ? POLL_MS : VIEW_POLL_MS)) return;
  polledAt = Date.now();
  refresh();
}, POLL_MS);

// ---------- 인터넷 없이 보기 ----------

const worker = navigator.serviceWorker;
let kept = false, installer = null;

// 아직 안 열어 본 문서와 사진도 미리 받아 둔다. 데이터 절약 모드면 하지 않는다.
async function keepForLater() {
  if (kept || !worker?.controller || app.gh.saved || !app.extras.photos.length || navigator.connection?.saveData) return;
  kept = true;
  if (!app.canEdit) app.gh.documents().catch(() => {});
  for (const p of app.extras.photos) photo(p);
}
if (worker) {
  worker.register("sw.js").catch(() => {});
  worker.addEventListener("controllerchange", () => { if (app.loaded) keepForLater(); });
  // 느려서 옛 화면을 먼저 보여 준 사이에 새 화면이 왔으면 갈아 끼운다. 무언가 적고 있으면 다 끝난 뒤에 한다.
  worker.addEventListener("message", (e) => {
    if (e.data !== "outdated" || sessionStorage["trip.reloaded"]) return;
    const swap = () => {
      if ($("dialog").open || !app.gh || saving) return setTimeout(swap, 2000);
      sessionStorage["trip.reloaded"] = "1"; // 한 번만
      location.reload();
    };
    swap();
  });
  worker.ready.then((r) => r.active.postMessage("outdated?"));
}
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installer = e; });
addEventListener("appinstalled", () => { installer = null; toast("홈 화면에 추가했어요"); });

function install() {
  if (matchMedia("(display-mode: standalone)").matches) return null;
  const apple = isApple();
  return h("section", {}, h("h3", {}, "홈 화면에 추가"),
    h("p", {}, "앱처럼 열리고 인터넷이 없어도 볼 수 있어요. 떠나기 전날 한 번 열어 두면 그때 내용이 저장돼요."),
    installer ? h("button", { onclick: async () => { const e = installer; installer = null; $("dialog").close(); await e.prompt(); } }, icon("plus"), "홈 화면에 추가")
      : h("p", { className: "muted" }, apple
        ? "사파리에서 아래쪽 공유 버튼을 누르고 ‘홈 화면에 추가’를 고르세요."
        : "크롬이나 삼성 인터넷의 메뉴에서 ‘홈 화면에 추가’를 고르세요. 카카오톡 안에서 열었다면 먼저 다른 브라우저로 여세요."));
}


// 그래프 크기는 그릴 때 정해지므로, 두 기둥 배치가 바뀌는 폭을 넘나들면 다시 그린다.
matchMedia("(min-width: 1180px)").addEventListener("change", () => { if (app.gh && !$("dialog").open) render(); });

// 시세가 바뀌면 다시 그린다. 엔화 화면은 그래프가 이어지게 받을 때마다. 무언가 적는 중이면 다음 차례에.
watchRate(({ moved }) => {
  if (!app.gh || $("dialog").open || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "")) return;
  if (moved || route().tab === "yen") render();
});

const invite = location.hash.startsWith("#/") ? { repo: "", key: "" } : readInvite(location.hash);
if (location.hash && !location.hash.startsWith("#/")) history.replaceState(null, "", location.pathname); // 주소창과 방문 기록에서 키를 지운다
if (invite.repo) setup(invite);
else start();
