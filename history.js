// 변경 기록. 계획 파일의 저장 기록을 읽어 누가 언제 무엇을 바꿨는지 보여 주고, 그 변경만 거꾸로 저장한다.
import { FIELDS, TITLES } from "./fields.js";
import { commitLabel, dateLabel, diffTrips, inverse, today, undoState } from "./logic.js";
import { h, icon, toast } from "./ui.js";

const NAMES = { ...TITLES, votes: "식당 투표" };
const LABELS = { by: "이름", option: "고른 곳", done: "완료", rate: "환율" };
const MORE = 20;
const cache = new Map(); // 지난 기록은 바뀌지 않으므로 한 번만 받는다

const parts = (iso) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" }).format(new Date(iso)).split(" ");
const nameOf = (x) => x.title || x.text || x.option || "";
const show = (v) => (v === true ? "예" : v === false ? "아니요" : v || "없음");

export function history(app, root) {
  const page = (...children) => root.replaceChildren(h("div", { className: "page narrow" }, h("h1", {}, "변경 기록"), ...children));
  if (!app.canEdit) return page(h("p", {}, "변경 기록은 고치기를 켠 사람만 볼 수 있어요."), h("p", {}, h("button", { className: "main", onclick: app.settings }, "고치기 켜기")));
  const log = (app.ui.log ??= { list: [], page: 0, open: "", loading: false, end: false });
  // 다시 열었거나 저장이 있었으면 첫 쪽부터 새로 받는다.
  if (log.trip !== app.trip && !log.loading) load(app, log, true);
  let day = "";
  page(h("p", { className: "muted" }, "누르면 바뀐 내용이 나와요. 되돌리면 그 변경만 취소되고, 그 뒤에 고친 다른 것은 그대로 남아요."),
    log.error && h("p", { role: "alert", className: "error" }, log.error),
    !log.list.length && !log.error && h("p", {}, "불러오는 중이에요."),
    h("ul", { className: "log" }, log.list.map((c) => {
      const [date, time] = parts(c.at), { by, text } = commitLabel(c.message), open = log.open === c.sha, head = date !== day;
      day = date;
      return [head && h("li", { className: "log-day" }, date === today() ? "오늘" : dateLabel(date)),
        h("li", {}, h("button", { id: `log-${c.sha}`, "aria-expanded": String(open), onclick: () => { log.open = open ? "" : c.sha; app.render(); if (!open) fetchDiff(app, c); } },
          h("span", { className: `who ${by ? "" : "auto"}`, "aria-hidden": "true" }, by ? [...by][0] : icon("refresh-cw")),
          h("span", {}, h("strong", {}, text), h("small", {}, `${by || "자료 정리"}, ${time}`)), icon("chevron-right")),
        open && detail(app, c))];
    })),
    log.list.length > 0 && !log.end && h("button", { disabled: log.loading, onclick: () => load(app, log) }, "이전 기록 더 보기"));
}

async function load(app, log, fresh = false) {
  log.loading = true;
  if (fresh) log.trip = app.trip;
  const next = fresh ? 1 : log.page + 1;
  try {
    const got = await app.gh.history(next);
    const list = fresh ? got : [...log.list, ...got];
    log.list = list.filter((c, i) => list.findIndex((x) => x.sha === c.sha) === i);
    Object.assign(log, { page: next, end: got.length < MORE, error: "" });
  } catch (e) { log.error = app.explain(e); }
  log.loading = false;
  if (location.hash.startsWith("#/history")) app.render();
}

async function fetchDiff(app, c) {
  if (Array.isArray(cache.get(c.sha))) return;
  cache.delete(c.sha);
  try {
    const [before, after] = await Promise.all([app.gh.tripAt(c.parent), app.gh.tripAt(c.sha)]);
    cache.set(c.sha, diffTrips(before, after));
  } catch (e) { cache.set(c.sha, app.explain(e)); }
  if (location.hash.startsWith("#/history")) app.render();
}

function detail(app, c) {
  const diff = cache.get(c.sha);
  if (!Array.isArray(diff)) return h("div", { className: "log-detail" }, h("p", { className: diff ? "error" : "muted" }, diff ?? "불러오는 중이에요."));
  if (!diff.length) return h("div", { className: "log-detail" }, h("p", { className: "muted" }, "일정이나 목록이 바뀌지 않은 저장이에요."));
  // 날짜나 일정안이 통째로 생기거나 없어진 것은 여기서 되돌리지 않는다.
  const able = diff.filter((d) => !d.whole);
  const undo = (list, button = "되돌리기") => {
    const changes = list.map(inverse), state = undoState(app.trip, changes);
    if (state === "done") return h("p", { className: "muted" }, "지금은 이 변경 전 상태예요.");
    if (state === "changed") return h("p", { className: "muted" }, "그 뒤에 같은 항목이 또 바뀌어서 되돌릴 수 없어요. 더 나중 기록부터 되돌려 주세요.");
    return h("button", { onclick: () => app.quickSave({ action: "all", changes }, `${commitLabel(c.message).text} 되돌리기`, () => toast("되돌렸어요")) }, icon("history"), button);
  };
  return h("div", { className: "log-detail" },
    diff.slice(0, 40).map((d) => h("section", {}, change(app, d), diff.length > 1 && !d.whole && undo([d]))),
    diff.length > 40 && h("p", { className: "muted" }, `그 밖에 ${diff.length - 40}개가 더 바뀌었어요.`),
    diff.length === 1 && able.length === 1 && undo(able),
    diff.length > 1 && able.length === diff.length && undo(able, `${diff.length}개 모두 되돌리기`),
    able.length < diff.length && h("p", { className: "muted" }, "날짜나 일정안이 통째로 바뀐 부분은 여기서 되돌릴 수 없어요."));
}

function change(app, d) {
  if (d.activePlan) {
    const name = (id) => app.trip.plans.find((p) => p.id === id)?.name ?? id;
    return [h("h3", {}, "기준 일정안"), h("p", {}, h("del", {}, name(d.before)), " ", h("ins", {}, name(d.after)))];
  }
  const kind = d.at.list ?? "item", x = d.after ?? d.before;
  const head = h("h3", {}, h("small", {}, [NAMES[kind], d.where && `${d.where.plan} ${dateLabel(d.where.date)}`, !d.before ? "추가" : !d.after ? "지움" : "고침"].filter(Boolean).join(", ")), nameOf(x));
  if (!d.before || !d.after) return head;
  const keys = [...new Set([...Object.keys(d.before), ...Object.keys(d.after)])].filter((k) => JSON.stringify(d.before[k] ?? "") !== JSON.stringify(d.after[k] ?? ""));
  return [head, h("dl", {}, keys.map((k) => h("div", {}, h("dt", {}, (FIELDS[kind]?.[k]?.[0] ?? LABELS[k] ?? k).replace(/\s*\(.*\)$/, "")),
    h("dd", {}, h("del", {}, show(d.before[k])), " ", h("ins", {}, show(d.after[k]))))))];
}
