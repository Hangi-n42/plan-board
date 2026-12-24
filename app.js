import { applyChange, blankTrip, byTime, Conflict, makeInvite, priceSection, readInvite, totals } from "./logic.js";
import { GitHub } from "./github.js";

const $ = (id) => document.getElementById(id);
const main = $("main"), dialog = $("dialog"), statusBox = $("status");
const POLL_MS = 15000;
const TABS = { plan: "일정", todo: "할 일", price: "최저가", docs: "문서" };

const store = {
  get: (k) => JSON.parse(localStorage.getItem(`trip.${k}`) ?? "null"),
  set: (k, v) => localStorage.setItem(`trip.${k}`, JSON.stringify(v)),
};
let me = store.get("me");
let trip = store.get("cache") ?? blankTrip();
let gh, tab = "plan", shownPlan = "", doc = "", viewId = 0;

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

function setStatus(text, bad = false) {
  statusBox.hidden = false;
  statusBox.textContent = text;
  statusBox.classList.toggle("bad", bad);
}
const clock = () => new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });

function explain(e) {
  if (e.status === 401) return "키가 만료됐거나 잘못됐어요. 새 초대 링크가 필요해요.";
  if (e.status === 403) return "권한이 없거나 요청이 너무 많았어요. 잠시 뒤 다시 해 주세요.";
  if (e.status === 404) return "저장소를 찾지 못했어요. 저장소 이름과 키의 권한을 확인해 주세요.";
  if (e instanceof SyntaxError) return "일정 파일의 형식이 깨졌어요. 깃허브에서 plan/trip.json을 확인해 주세요.";
  return "깃허브에 연결하지 못했어요. 인터넷을 확인해 주세요.";
}

// ---------- 처음 연결 ----------

function setup(invite, error = "") {
  $("tabs").hidden = true;
  const invited = Boolean(invite.key);
  const name = h("input", { name: "name", required: true, maxLength: 20, value: me?.name ?? "", autocomplete: "nickname" });
  const repo = h("input", { name: "repo", required: true, value: invite.repo, placeholder: "아이디/저장소", autocapitalize: "none" });
  const key = h("input", { name: "key", type: "password", required: true, value: invite.key, autocomplete: "off" });
  const button = h("button", { className: "main" }, "시작하기");
  const message = h("p", { role: "alert" }, error);
  main.replaceChildren(
    h("h2", {}, "처음 한 번만 연결해요"),
    h("p", { className: "muted" }, invited
      ? "초대 링크로 들어왔어요. 이름만 적으면 돼요. 이 기기에 접속 키가 저장되니 공용 기기에서는 쓰지 마세요."
      : "초대 링크를 받았다면 그 링크로 다시 열어 주세요. 처음 만드는 사람은 저장소와 키를 넣어요."),
    h("form", { onsubmit: async (ev) => {
      ev.preventDefault();
      button.disabled = true;
      const next = { name: name.value.trim(), repo: repo.value.trim(), key: key.value.trim() };
      try {
        if (!/^[\w.-]+\/[\w.-]+$/.test(next.repo)) throw { status: 404 };
        await new GitHub(next.repo, next.key).check();
        if (me?.repo !== next.repo) { trip = blankTrip(); localStorage.removeItem("trip.cache"); }
        me = next;
        store.set("me", me);
        start();
      } catch (e) {
        message.textContent = explain(e);
        button.disabled = false;
      }
    } },
      h("label", {}, "내 이름 (누가 고쳤는지 표시)", name),
      h("label", { hidden: invited }, "저장소", repo),
      h("label", { hidden: invited }, "깃허브 키", key),
      message, button));
}

// ---------- 저장 ----------

async function save(change, what) {
  setStatus("저장 중…");
  const before = trip;
  try {
    trip = applyChange(trip, change);
    render();
    trip = await gh.save(change, `${me.name}: ${what}`);
    store.set("cache", trip);
    setStatus(`저장됨 ${clock()}`);
    render();
    return true;
  } catch (e) {
    trip = before;
    if (e instanceof Conflict) {
      setStatus("먼저 바뀐 내용이 있어요", true);
      await refresh();
      throw e;
    }
    setStatus("저장 안 됨", true);
    render();
    throw e;
  }
}

const quickSave = (change, what) => save(change, what).catch((e) => {
  dialog.replaceChildren(
    h("h2", {}, "저장하지 못했어요"),
    h("p", {}, e instanceof Conflict ? "다른 사람이 먼저 바꿨어요. 최신 내용으로 바꿔 뒀으니 확인하고 다시 해 주세요." : explain(e)),
    h("button", { className: "main", onclick: () => dialog.close() }, "확인"));
  dialog.showModal();
});

const FIELDS = {
  item: { title: ["일정", "text", true], time: ["시각 (예: 09:30 또는 09:30~11:00)", "text"], cost: ["1인 비용 (엔)", "number"], note: ["메모", "area"] },
  decisions: { text: ["정할 것", "text", true], due: ["언제까지", "date"] },
  bookings: { text: ["예약할 것", "text", true], status: ["상태", ["예약 전", "예약함", "취소"]], due: ["언제까지", "date"], note: ["메모", "area"] },
  packing: { text: ["준비물", "text", true] },
  expenses: { text: ["내용", "text", true], amount: ["금액", "number", true], currency: ["통화", ["KRW", "JPY"]], paidBy: ["낸 사람", "text"], date: ["날짜", "date"] },
};
const DONE_LISTS = ["decisions", "packing"];

function edit(at, base) {
  const fields = FIELDS[at.list ?? "item"];
  const inputs = {};
  const labels = Object.entries(fields).map(([name, [label, type, required]]) => {
    const old = base?.[name] ?? (name === "paidBy" ? me.name : "");
    // 날짜·금액 칸에 넣을 수 없는 값("1월 말")은 글자 칸으로 보여 주어 지워지지 않게 한다.
    const fits = { date: /^\d{4}-\d\d-\d\d$/, number: /^-?\d+(\.\d+)?$/ }[type];
    const el = Array.isArray(type)
      ? h("select", {}, [...new Set([...type, ...(old ? [old] : [])])].map((o) => h("option", {}, o)))
      : type === "area" ? h("textarea")
        : h("input", { type: fits && old && !fits.test(old) ? "text" : type, required: Boolean(required) });
    if (type === "number") { el.inputMode = "decimal"; el.step = "any"; }
    if (old !== "" || !Array.isArray(type)) el.value = old;
    inputs[name] = el;
    return h("label", {}, label, el);
  });
  const notice = h("div", { role: "alert" });
  const buttons = h("div", { className: "row-buttons" });
  const submit = async (action) => {
    for (const b of buttons.children) b.disabled = true;
    const item = { ...(base ?? { id: crypto.randomUUID() }) };
    if (!base && DONE_LISTS.includes(at.list)) item.done = false;
    for (const [k, el] of Object.entries(inputs)) item[k] = el.value.trim();
    const label = item.title || item.text;
    try {
      await save({ action, at, item, base }, `${label} ${action === "delete" ? "삭제" : base ? "수정" : "추가"}`);
      dialog.close();
    } catch (e) {
      if (e instanceof Conflict && e.current) {
        const now = e.current;
        base = now;
        notice.replaceChildren(
          h("p", {}, "그사이 다른 사람이 이 항목을 바꿨어요. 지금 저장된 내용은 이거예요."),
          h("p", { className: "quote" }, Object.entries(fields).map(([k, [l]]) => `${l}: ${now[k] || "-"}`).join("\n")),
          h("p", {}, "저장을 다시 누르면 내가 적은 내용으로 바뀌어요."));
      } else {
        notice.replaceChildren(h("p", {}, e instanceof Conflict
          ? "그사이 다른 사람이 이 항목을 지웠어요. 내용이 필요하면 복사해 새로 추가해 주세요." : explain(e)));
      }
      for (const b of buttons.children) b.disabled = false;
    }
  };
  buttons.append(
    h("button", { className: "main" }, "저장"),
    h("button", { type: "button", onclick: () => dialog.close() }, "닫기"));
  if (base) {
    let sure = false;
    const del = h("button", { type: "button", className: "danger", onclick: () => {
      if (sure) return submit("delete");
      sure = true;
      del.textContent = "정말 삭제";
    } }, "삭제");
    buttons.append(del);
  }
  dialog.replaceChildren(h("h2", {}, base ? "고치기" : "추가하기"),
    h("form", { onsubmit: (ev) => { ev.preventDefault(); submit("save"); } }, labels, notice, buttons));
  dialog.showModal();
}

// ---------- 화면 ----------

const money = (n, c) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString("ko-KR") + (c === "JPY" ? "엔" : "원") : n);
const addButton = (at, text) => h("button", { className: "add", onclick: () => edit(at, null) }, `+ ${text}`);

function planView() {
  const plans = trip.plans ?? [];
  if (!plans.length) return [h("p", {}, "아직 일정이 없어요. 일정 초안이 올라오면 여기에 나와요.")];
  const plan = plans.find((p) => p.id === shownPlan) ?? plans.find((p) => p.id === trip.activePlan) ?? plans[0];
  return [
    plans.length > 1 && h("div", { className: "row-buttons" }, plans.map((p) =>
      h("button", { "aria-pressed": String(p === plan), onclick: () => { shownPlan = p.id; render(); } },
        p.name + (p.id === trip.activePlan ? " ✓" : "")))),
    plan.note && h("p", { className: "muted" }, plan.note),
    plans.length > 1 && plan.id !== trip.activePlan && h("button", {
      onclick: () => quickSave({ action: "activePlan", item: plan.id }, `${plan.name} 안으로 결정`),
    }, "이 안으로 정하기"),
    (plan.days ?? []).map((day) => [
      h("h2", {}, day.title),
      (day.date || day.stay) && h("p", { className: "muted" }, [day.date, day.stay && `숙박: ${day.stay}`].filter(Boolean).join(" · ")),
      h("div", { className: "list" },
        byTime(day.items ?? []).map((item) => h("div", { className: "item" },
          h("button", { onclick: () => edit({ plan: plan.id, day: day.id }, item) },
            h("time", {}, (item.time || "-").replace("~", "\n~")),
            h("span", {}, item.title,
              (item.cost || item.note) && h("small", {}, [item.cost && money(item.cost, "JPY"), item.note].filter(Boolean).join("\n")))))),
        addButton({ plan: plan.id, day: day.id }, "일정 추가")),
    ]),
  ].flat(3);
}

function listView(list, title, add, sub) {
  return [h("h2", {}, title), h("div", { className: "list" },
    (trip[list] ?? []).map((x) => h("div", { className: `item ${x.done ? "done" : ""}` },
      DONE_LISTS.includes(list) && h("input", {
        type: "checkbox", checked: Boolean(x.done), "aria-label": `${x.text} 완료`,
        onchange: (ev) => quickSave({ action: "save", at: { list }, base: x, item: { ...x, done: ev.target.checked } },
          `${x.text} ${ev.target.checked ? "완료" : "완료 취소"}`),
      }),
      h("button", { onclick: () => edit({ list }, x) }, h("span", {}, x.text, sub(x) && h("small", {}, sub(x)))))),
    addButton({ list }, add))];
}

function todoView() {
  const sum = Object.entries(totals(trip.expenses ?? [])).map(([c, n]) => money(n, c)).join(" + ");
  return [
    listView("decisions", "남은 결정", "결정할 것 추가", (x) => x.due && `${x.due}까지`),
    listView("bookings", "예약", "예약 추가", (x) => [x.status, x.due && `${x.due}까지`, x.note].filter(Boolean).join("\n")),
    listView("packing", "준비물", "준비물 추가", () => ""),
    listView("expenses", sum ? `쓴 돈 ${sum}` : "쓴 돈", "쓴 돈 추가",
      (x) => [money(x.amount, x.currency), x.paidBy, x.date].filter(Boolean).join(" · ")),
    h("h2", {}, "친구 초대"),
    h("p", { className: "muted" }, "이 링크를 가진 사람은 누구나 계획을 보고 고칠 수 있어요. 친구에게 직접 보내고 단체방에는 올리지 마세요."),
    h("button", { onclick: async (ev) => {
      const button = ev.target;
      const link = makeInvite(location.origin + location.pathname, me.repo, me.key);
      try { await navigator.clipboard.writeText(link); button.textContent = "복사했어요"; }
      catch { button.replaceWith(h("input", { readOnly: true, value: link, "aria-label": "초대 링크" })); }
    } }, "초대 링크 복사"),
    h("h2", {}, "이 기기"),
    h("button", { className: "danger", onclick: () => {
      localStorage.removeItem("trip.me");
      localStorage.removeItem("trip.cache");
      location.reload();
    } }, "키와 저장된 내용 지우기"),
  ].flat();
}

// 깃허브가 안전하게 걸러 준 HTML만 넣는다. 스크립트 실행은 index.html의 보안 정책(CSP)이 한 번 더 막는다.
function article(html, from = "") {
  const el = h("article", { className: "doc" });
  el.innerHTML = html;
  el.querySelectorAll('[lang="mermaid"], .highlight-source-mermaid, section').forEach((x) => x.remove());
  el.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href");
    if (/^https?:/.test(href)) { a.target = "_blank"; a.rel = "noopener noreferrer"; return; }
    a.addEventListener("click", (ev) => {
      ev.preventDefault();
      const path = decodeURIComponent(new URL(href, `https://x/${encodeURI(from)}`).pathname.slice(1));
      if (path.endsWith(".md") && path !== from) { doc = path; tab = "docs"; render(); scrollTo(0, 0); }
    });
  });
  return el;
}

async function load(make) {
  const id = ++viewId;
  main.replaceChildren(h("p", { className: "muted" }, "불러오는 중…"));
  try {
    const nodes = await make();
    if (id === viewId) main.replaceChildren(...nodes);
  } catch (e) {
    if (id === viewId) main.replaceChildren(h("p", { role: "alert" }, explain(e)), h("button", { onclick: render }, "다시 시도"));
  }
}

const priceView = async () => {
  const text = priceSection(await gh.raw("README.md"));
  return [h("h2", {}, "지금 최저가"), text ? article(await gh.markdown(text)) : h("p", {}, "아직 모인 가격이 없어요.")];
};

const docsView = async () => {
  if (doc) return [h("button", { onclick: () => { doc = ""; render(); } }, "‹ 문서 목록"), h("p"), article(await gh.rendered(doc), doc)];
  const paths = await gh.docs();
  return [h("h2", {}, "문서"), h("p", { className: "muted" }, "여기서는 보기만 돼요. 고치려면 깃허브에서 고쳐 주세요."),
    h("div", { className: "list" }, paths.map((p) => h("button", { className: "add", onclick: () => { doc = p; render(); scrollTo(0, 0); } },
      p.slice(5, -3).replaceAll("_", " ").replaceAll("/", " › "))))];
};

function render() {
  $("tabs").hidden = false;
  $("tabs").replaceChildren(...Object.entries(TABS).map(([id, name]) => h("button", {
    "aria-current": tab === id ? "page" : null,
    onclick: () => { tab = id; doc = ""; render(); scrollTo(0, 0); },
  }, name)));
  if (tab === "price") return load(priceView);
  if (tab === "docs") return load(docsView);
  viewId++;
  main.replaceChildren(...(tab === "plan" ? planView() : todoView()).filter(Boolean));
}

// ---------- 새로고침 ----------

async function refresh() {
  if (!gh) return;
  try {
    const latest = await gh.poll();
    if (latest) {
      trip = latest;
      store.set("cache", trip);
      if (tab === "plan" || tab === "todo") render();
    }
    setStatus(`최신 ${clock()}`);
  } catch (e) {
    if (e.status === 401) { gh = null; return setup({ repo: me.repo, key: "" }, explain(e)); }
    setStatus(e instanceof SyntaxError ? "일정 파일 오류" : "연결 안 됨 · 저장해 둔 내용", true);
  }
}

function start() {
  gh = new GitHub(me.repo, me.key);
  setStatus("불러오는 중…");
  render();
  refresh();
}

statusBox.addEventListener("click", refresh);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);

const invite = readInvite(location.hash);
if (location.hash) history.replaceState(null, "", location.pathname); // 주소창과 방문 기록에서 키를 지운다
if (invite.key || !me) setup(invite.key || invite.repo ? invite : { repo: "", key: "" });
else start();
