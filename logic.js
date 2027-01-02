// 화면과 상관없는 계산만 모은 파일.

export const LISTS = ["decisions", "bookings", "packing", "expenses", "targets", "votes", "budget", "journal"];

export function blankTrip() {
  return { version: 1, activePlan: "", plans: [], decisions: [], bookings: [], packing: [], expenses: [], targets: [], votes: [], budget: [], journal: [] };
}

export function getList(trip, at) {
  if (LISTS.includes(at.list)) return (trip[at.list] ??= []);
  const day = trip.plans?.find((p) => p.id === at.plan)?.days?.find((d) => d.id === at.day);
  return day ? (day.items ??= []) : null;
}

export class Conflict extends Error {
  constructor(current) {
    super("conflict");
    this.current = current; // 깃허브에 있는 최신 항목. 지워졌으면 null
  }
}

const canonical = (v) =>
  Array.isArray(v) ? v.map(canonical)
    : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]))
      : v;
export const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

// 최신 데이터에 "항목 하나의 변경"만 얹는다. 다른 사람이 다른 항목을 바꾼 것은 그대로 남는다.
// base: 고치기 시작할 때 보던 항목. 새 항목이면 null.
export function applyChange(trip, { action, at, item, base, index, changes }) {
  if (action === "all") return changes.reduce(applyChange, trip); // 여러 개를 한 번에. 하나라도 안 되면 모두 하지 않는다.
  const next = structuredClone(trip);
  if (action === "activePlan") {
    if (base && ![base, item].includes(next.activePlan)) throw new Conflict(next.activePlan);
    next.activePlan = item;
    return next;
  }
  const list = getList(next, at);
  if (!list) throw new Conflict(null);
  const i = list.findIndex((x) => x.id === (base ?? item).id);
  if (action === "delete") {
    if (i < 0) return next;
    if (!same(list[i], base)) throw new Conflict(list[i]);
    list.splice(i, 1);
    return next;
  }
  if (!base) {
    if (i < 0) list.splice(index ?? list.length, 0, item);
    else if (!same(list[i], item)) throw new Conflict(list[i]); // 저장됐는데 응답만 끊긴 뒤 다시 저장할 때는 같은 항목이라 그냥 지나간다
    return next;
  }
  if (i < 0) throw new Conflict(null);
  if (!same(list[i], base) && !same(list[i], item)) throw new Conflict(list[i]);
  list[i] = item;
  return next;
}

// ---------- 변경 기록 ----------

// 두 시점 사이에 바뀐 항목. at은 applyChange에 그대로 넣는 자리다.
export function diffTrips(before, after) {
  const out = [];
  const lists = (trip) => [
    ...LISTS.map((list) => ({ at: { list }, items: trip[list] ?? [] })),
    ...(trip.plans ?? []).flatMap((p) => (p.days ?? []).map((d) => ({ at: { plan: p.id, day: d.id }, where: { plan: p.name, date: d.date }, items: d.items ?? [] }))),
  ];
  const key = (l) => JSON.stringify(l.at), old = new Map(lists(before).map((l) => [key(l), l]));
  for (const now of lists(after)) {
    const was = old.get(key(now));
    old.delete(key(now));
    const row = { at: now.at, where: now.where, ...(!was && { whole: true }) };
    for (const [index, x] of (was?.items ?? []).entries()) {
      const y = now.items.find((i) => i.id === x.id);
      if (!y) out.push({ ...row, before: x, after: null, index });
      else if (!same(x, y)) out.push({ ...row, before: x, after: y });
    }
    for (const y of now.items) if (!was?.items.some((i) => i.id === y.id)) out.push({ ...row, before: null, after: y });
  }
  for (const gone of old.values()) for (const [index, x] of gone.items.entries()) out.push({ at: gone.at, where: gone.where, whole: true, before: x, after: null, index });
  if (before.activePlan !== after.activePlan && before.activePlan) out.push({ activePlan: true, before: before.activePlan, after: after.activePlan });
  return out;
}

// 그 변경만 거꾸로 하는 변경. 그 뒤에 다른 항목을 고친 것은 건드리지 않는다.
export function inverse(d) {
  if (d.activePlan) return { action: "activePlan", item: d.before, base: d.after };
  if (!d.before) return { action: "delete", at: d.at, item: d.after, base: d.after };
  return { action: "save", at: d.at, item: d.before, base: d.after, index: d.index };
}
// 지금 되돌릴 수 있는지. done: 이미 그전 상태, changed: 그 뒤에 또 바뀜
export function undoState(trip, changes) {
  try { return same(applyChange(trip, { action: "all", changes }), trip) ? "done" : "ready"; }
  catch (e) { if (e instanceof Conflict) return "changed"; throw e; }
}

// 사이트에서 저장한 기록은 "이름: 내용" 꼴이다. 나머지는 자료를 정리하며 바뀐 것이다.
export function commitLabel(message) {
  const line = message.split("\n")[0], m = /^([^:]{1,20}): (.+)$/.exec(line);
  return m ? { by: m[1], text: m[2] } : { by: "", text: line };
}

// 시각이 없는 항목은 적힌 자리(바로 앞 항목 뒤)에 그대로 둔다.
export function byTime(items) {
  let last = -1;
  const keyed = items.map((x, i) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(x.time ?? "");
    if (m) last = Number(m[1]) * 60 + Number(m[2]);
    return { x, i, t: last };
  });
  return keyed.sort((a, b) => a.t - b.t || a.i - b.i).map((k) => k.x);
}

// ---------- 날짜 ----------

const WEEK = "일월화수목금토";
const utc = (iso) => new Date(`${iso}T00:00:00Z`);
export const isDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s ?? "");
export const addDays = (iso, n) => new Date(utc(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const weekday = (iso) => utc(iso).getUTCDay();
export function dateLabel(iso) {
  if (!isDate(iso)) return iso ?? "";
  return `${Number(iso.slice(5, 7))}/${Number(iso.slice(8))}(${WEEK[weekday(iso)]})`;
}
export function today(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(now);
}
export function countdown(iso, now) {
  const n = daysBetween(now, iso);
  return n > 0 ? `D-${n}` : n === 0 ? "D-DAY" : `D+${-n}`;
}

// ---------- 숫자 ----------

export function num(v) {
  const s = String(v ?? "").replace(/,/g, "").trim();
  return s !== "" && Number.isFinite(Number(s)) ? Number(s) : null;
}
export const manwon = (n) => `${(n / 10000).toFixed(1)}만`;
export const dayCost = (day) => (day.items ?? []).reduce((sum, i) => sum + (num(i.cost) ?? 0), 0);
export const planCost = (plan) => (plan.days ?? []).reduce((sum, d) => sum + dayCost(d), 0);
export function planDates(plan) {
  const dates = (plan?.days ?? []).map((d) => d.date).filter(isDate).sort();
  return dates.length ? { start: dates[0], end: dates.at(-1) } : null;
}

// 둘이 쓴 돈을 원화로 바꿔 더하고, 누가 누구에게 얼마를 주면 되는지 구한다.
// 엔화는 적은 날의 환율(rate, 100엔당 원)로, 없으면 지금 환율로 바꾼다.
export const FOR_OTHER = "상대 몫을 대신 냄";
export function settle(expenses, rate) {
  const paid = {}, net = {}, skipped = [];
  let total = 0;
  for (const e of expenses) {
    const krw = num(e.amount) * (e.currency === "JPY" ? (num(e.rate) ?? rate) / 100 : 1);
    if (!krw || !e.paidBy) { skipped.push(e); continue; }
    total += krw;
    paid[e.paidBy] = (paid[e.paidBy] ?? 0) + krw;
    net[e.paidBy] = (net[e.paidBy] ?? 0) + (e.split === FOR_OTHER ? krw : krw / 2);
  }
  const names = Object.keys(paid).sort((a, b) => net[b] - net[a]);
  const owe = names.length && names.length <= 2 ? Math.round(net[names[0]] - (net[names[1]] ?? 0)) : 0;
  return { total, paid, names, skipped, owe: owe ? { to: names[0], from: names[1] ?? "", amount: owe } : null };
}

// ---------- 예산 ----------

export const SPEND = ["먹는 것", "교통", "구경", "쇼핑", "숙소", "항공권", "기타"];
const PAID_AHEAD = ["숙소", "항공권"]; // 하루하루 쓰는 돈이 아니라서 오늘 쓸 돈에서는 뺀다
const SPEND_OF_ICON = { utensils: "먹는 것", "bed-double": "숙소", plane: "항공권", "train-front": "교통", bus: "교통", luggage: "교통", "shopping-bag": "쇼핑" };
const SPEND_WORDS = [[/밥|간식|점심|저녁|아침|술|카페|커피/, "먹는 것"], [/교통|버스|지하철|택시|기차|열차/, "교통"], [/숙소|호텔/, "숙소"], [/항공|비행기/, "항공권"], [/입장/, "구경"], [/쇼핑|선물|기념품/, "쇼핑"]];
export const spendKind = (e) => e.kind || (SPEND_WORDS.find(([re]) => re.test(e.text ?? ""))?.[1] ?? "기타");

// 두 사람의 예상 비용과 쓴 돈(원). left는 오늘 더 쓸 수 있는 돈으로, 남은 날에 쓰기로 한 돈은 빼 둔다.
// limit이 있으면 숙소와 항공권을 뺀 전체 예산을 그 금액으로 본다.
export function budgetOf(plan, expenses, { rate, now, limit }) {
  const krw = (e) => num(e.amount) * (e.currency === "JPY" ? (num(e.rate) ?? rate) / 100 : 1);
  const zero = () => Object.fromEntries(SPEND.map((k) => [k, 0]));
  const expect = zero(), spent = zero(), days = plan.days.map((d) => ({ date: d.date, title: d.title, expect: 0, spent: 0 }));
  plan.days.forEach((d, i) => {
    for (const item of d.items ?? []) {
      const kind = SPEND_OF_ICON[kindOf(item.title)] ?? "구경", cost = (num(item.cost) ?? 0) * 2 * rate / 100;
      expect[kind] += cost;
      if (!PAID_AHEAD.includes(kind)) days[i].expect += cost;
    }
  });
  let used = 0, usedToday = 0;
  for (const e of expenses) {
    const kind = spendKind(e), cost = krw(e);
    if (!cost) continue;
    spent[kind] += cost;
    if (PAID_AHEAD.includes(kind)) continue;
    used += cost;
    if (e.date === now) usedToday += cost;
    const day = days.find((d) => d.date === e.date);
    if (day) day.spent += cost;
  }
  const planned = days.reduce((sum, d) => sum + d.expect, 0), total = limit || planned;
  const later = days.filter((d) => d.date > now).reduce((sum, d) => sum + d.expect, 0);
  return { total, planned, used, usedToday, rest: total - used, left: total - used - later, days, today: days.find((d) => d.date === now) ?? null,
    kinds: SPEND.map((kind) => ({ kind, expect: expect[kind], spent: spent[kind] })).filter((k) => k.expect || k.spent) };
}

// ---------- 일정 항목의 종류 (아이콘) ----------

const KINDS = [
  [/비행기|항공/, "plane"], [/^숙박/, "bed-double"], [/로커|캐리어|짐/, "luggage"],
  [/점심|저녁|아침:|조식|라멘|카페/, "utensils"], [/버스|셔틀/, "bus"],
  [/지하철|특급|열차|전철|→/, "train-front"], [/쇼핑|기념품|시장|상점가/, "shopping-bag"],
  [/산책|거리|구경/, "footprints"],
];
export const kindOf = (title) => KINDS.find(([re]) => re.test(title ?? ""))?.[1] ?? "landmark";

// ---------- 자료 읽기 ----------

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  const [head, ...body] = rows.filter((r) => r.some((c) => c !== ""));
  return head ? body.map((r) => Object.fromEntries(head.map((k, i) => [k.trim(), r[i] ?? ""]))) : [];
}

// { 노선: { "출발~귀국": { depart, return, price, at, source } } }. 같은 조합은 가장 최근에 본 값.
// 4박5일의 저녁 출발(15시 이후)은 그렇게 가지 않기로 해서 화면에서 뺀다.
const fourNights = (r) => isDate(r.depart) && isDate(r.return) && daysBetween(r.depart, r.return) === 4;
export function hiddenTrip(r) {
  return fourNights(r) && /(1[5-9]|2[0-3]):\d{2}/.test(r.source ?? "");
}

// 목록에서 봤지만 결제 화면에서 열리지 않은 값은 최저가에 쓰지 않는다.
const unverified = (r) => /결제 화면에서 확인 안 됨/.test(r.source ?? "");

// 같은 날짜에 더 나중(같은 날 포함)의 저녁 출발 기록이 있으면, 그 전의 시각 모르는 값도 저녁편일 수 있어 함께 뺀다.
export function shownFares(rows) {
  const key = (r) => `${r.route} ${r.depart} ${r.return}`, evening = new Map();
  for (const r of rows.filter(hiddenTrip)) if (!evening.has(key(r)) || r.checked_at > evening.get(key(r))) evening.set(key(r), r.checked_at);
  const unknown = (r) => !/\d{1,2}:\d{2}|오전|아침/.test(r.source ?? "");
  return rows.filter((r) => !unverified(r) && !hiddenTrip(r) && !(unknown(r) && evening.has(key(r)) && r.checked_at.slice(0, 10) <= evening.get(key(r)).slice(0, 10)));
}

// 판매처 비교의 4박5일 왕복 값도 '시간대 무관'에 넣는다. 저녁 출발을 빼도 달력이 비지 않게.
export function panelFares(panel) {
  return (panel?.routes ?? []).filter((x) => x.name.endsWith(" 왕복")).flatMap((x) => Object.values(x.trips)
    .filter((t) => fourNights(t))
    .flatMap((t) => (t.sellers ?? []).map((s) => ({ checked_at: s.at.slice(0, 10), route: `김해-${x.name.replace(" 왕복", "")}`,
      depart: t.depart, return: t.return, price_krw: String(s.price), source: `${s.seller} (${s.out ?? ""})` }))));
}

// 판매처마다 가장 나중에 본 값만 남긴다. 옛 결제 확인값이 더 새로 본 값을 이기지 않게. 같은 때면 확인값.
export function newestBySeller(list) {
  const out = new Map();
  for (const x of list) {
    const y = out.get(x.seller);
    if (!y || x.at > y.at || (x.at === y.at && x.verified && !y.verified)) out.set(x.seller, x);
  }
  return [...out.values()];
}

const cheapestOf = (list) => list.reduce((a, b) => (!a || b.price < a.price ? b : a), null);
// 위탁수하물이 포함된 값(없으면 전체) 가운데 가장 최근에 본 날의 최저가.
export function judged(sellers) {
  const bagged = sellers.filter((x) => x.baggage === "포함" || x.verified); // 결제 확인값은 수하물까지 본 값이다
  return cheapestOf(latestOnly(bagged.length ? bagged : sellers));
}

// 결제 화면까지 열어 확인한 값. 확인한 지 stale일 안이면 그 날짜의 대표 가격으로 쓴다(목록가보다 우선).
export function withVerified(fares, panel, now) {
  const out = Object.fromEntries(Object.entries(fares).map(([route, cells]) => [route, { ...cells }]));
  for (const r of (panel?.routes ?? []).filter((x) => x.name.endsWith(" 왕복"))) {
    const route = `김해-${r.name.replace(" 왕복", "")}`;
    for (const [key, t] of Object.entries(r.trips)) {
      // 결제 확인값이 있던 날짜는 판정과 같은 값을 대표 가격으로 쓴다.
      if (!(t.sellers ?? []).some((s) => s.verified)) continue;
      const x = judged(newestBySeller(t.sellers).filter((s) => daysBetween(s.at.slice(0, 10), now) <= (panel.stale_days ?? 3)
        && !hiddenTrip({ depart: t.depart, return: t.return, source: s.out })));
      if (x) (out[route] ??= {})[key] = { depart: t.depart, return: t.return, price: x.price, at: x.at, source: `${x.seller} (${x.out ?? ""})`, back: x.back ?? "", deal: x.deal ?? "", verified: !!x.verified };
    }
  }
  return out;
}

export function faresByRoute(rows) {
  const out = {};
  // 4박5일은 같은 날 본 값 가운데 싼 것, 나머지는 마지막에 적은 것
  const order = (a, b) => (a.checked_at !== b.checked_at ? (a.checked_at < b.checked_at ? -1 : 1) : fourNights(a) && fourNights(b) ? num(b.price_krw) - num(a.price_krw) : 0);
  for (const r of shownFares(rows).sort(order)) {
    const price = num(r.price_krw);
    if (!price || !isDate(r.depart) || !isDate(r.return)) continue;
    (out[r.route] ??= {})[`${r.depart}~${r.return}`] =
      { depart: r.depart, return: r.return, price, at: r.checked_at, source: r.source };
  }
  return out;
}

export function panelData(html) {
  const m = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html ?? "");
  return m ? JSON.parse(m[1]) : null;
}

// 판매처 가격: 가장 최근 기록에서 하루 안에 본 값 가운데 최저.
const stamp = (s) => new Date(s.length > 10 ? `${s.replace(" ", "T")}:00+09:00` : `${s}T00:00:00+09:00`).getTime();
export function bestSeller(trip) {
  if (!trip?.sellers?.length) return null;
  const newest = Math.max(...trip.sellers.map((s) => stamp(s.at)));
  return trip.sellers.filter((s) => newest - stamp(s.at) <= 864e5).reduce((a, b) => (b.price < a.price ? b : a));
}
// 편명 앞 두 글자로 항공사를 안다. 기록에 없는 것은 지어내지 않고 '미확인'.
const AIRLINES = { KE: "대한항공", LJ: "진에어", "7C": "제주항공", BX: "에어부산", TW: "티웨이항공", ZE: "이스타항공", RS: "에어서울", OZ: "아시아나" };
export function flightInfo(text) {
  const t = (text ?? "").trim();
  if (!t) return { airline: "항공사 미확인", time: "시각 미확인" };
  const code = /^([A-Z][A-Z0-9]|[0-9][A-Z])\s?\d{2,4}/.exec(t)?.[1];
  const time = /\d{1,2}:\d{2}/.exec(t)?.[0];
  const name = t.replace(/\s*(\d{1,2}:\d{2}.*|오전|아침)/, "").trim();
  return { airline: code ? AIRLINES[code] ?? code : name || "항공사 미확인", time: time ?? (/오전|아침/.test(t) ? "오전(시각 미확인)" : "시각 미확인") };
}

// 가는 편 출발이 오전인지 오후인지. 모르면 null.
const departHour = (text) => (/(\d{1,2}):\d{2}/.exec(text ?? "") ? Number(/(\d{1,2}):\d{2}/.exec(text)[1]) : null);
function isMorning(text) {
  const hour = departHour(text);
  return hour === null ? /오전|아침/.test(text ?? "") || null : hour < 12;
}

// 같은 날짜의 값들을 오전 출발과 오후·저녁 출발로 나눠 각각의 최저(하루 안에 본 값 먼저)를 고른다.
export function byDeparture(list) {
  const pick = (morning) => {
    const found = list.filter((x) => isMorning(x.out) === morning);
    return found.length ? byFreshness(found)[0][0] : null;
  };
  const am = pick(true), pm = pick(false), unknown = pick(null), hour = departHour(pm?.out);
  // 오전 값보다 하루 넘게 묵은 '시각 미확인' 값은 나란히 놓지 않는다.
  const current = unknown && (!am || stamp(am.at) - stamp(unknown.at) <= 864e5) ? unknown : null;
  return { am, pm, unknown: current, diff: am && pm ? am.price - pm.price : null, impact: hour === null ? "" : hour >= 15 ? "첫날 관광 어려움" : "첫날 일부만 관광" };
}

// "구글 항공권 자동 (KE 2133 17:30 출발)" -> 본 곳, 가는 편, 자동인지.
export function seenSource(source) {
  const m = /^(.*?)\s*(?:\((.*?)(?:\s*출발)?\))?$/.exec((source ?? "").trim());
  return { site: m[1].replace(/\s*(자동|직접)$/, "") || "미확인", out: m[2] ?? "", how: m[1].endsWith("자동") ? "자동" : "직접 확인" };
}

// 시간대를 가리지 않은 기록에서 그 날짜의 사이트별 가장 최근 값.
export function siteOffers(rows, route, depart, ret) {
  const bySite = new Map();
  for (const r of shownFares(rows).sort((a, b) => (a.checked_at < b.checked_at ? -1 : 1))) {
    const price = num(r.price_krw);
    if (!price || r.route !== route || r.depart !== depart || r.return !== ret) continue;
    const s = seenSource(r.source);
    bySite.set(s.site, { seller: s.site, price, at: r.checked_at, out: s.out, back: "", baggage: "미확인", how: s.how });
  }
  return [...bySite.values()];
}

// 가장 새 기록에서 하루 안에 본 값과 그보다 앞서 본 값을 나눈다.
export function byFreshness(list) {
  const newest = Math.max(...list.map((s) => stamp(s.at)));
  const sorted = [...list].sort((a, b) => a.price - b.price);
  return [sorted.filter((s) => newest - stamp(s.at) <= 864e5), sorted.filter((s) => newest - stamp(s.at) > 864e5)];
}

// 지금 가장 싼 항공편 5개의 시간별 가격. 한 줄은 '판매처 + 항공사'이고, 최근 확인이 오래된 것은 뺀다.
export function topLines(history, { limit = 5, staleDays = 3, hours: width = 48, latestDay = false } = {}) {
  const lines = new Map();
  for (const [at, seller, out, price] of [...(history ?? [])].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const { airline, time } = flightInfo(out), id = `${seller}|${airline}`, hour = at.slice(0, 13);
    const line = lines.get(id) ?? { seller, airline, points: new Map() };
    line.time = time;
    line.points.set(hour, Math.min(line.points.get(hour) ?? Infinity, price));
    lines.set(id, line);
  }
  const all = [...lines.values()].map((l) => {
    const [hour, price] = [...l.points].at(-1);
    return { ...l, hour, price };
  });
  if (!all.length) return { hours: [], lines: [] };
  const newest = Math.max(...all.map((l) => stamp(`${l.hour}:00`)));
  const day = all.map((l) => l.hour.slice(0, 10)).sort().at(-1);
  const top = all.filter((l) => (latestDay ? l.hour.startsWith(day) : newest - stamp(`${l.hour}:00`) <= staleDays * 864e5)).sort((a, b) => a.price - b.price).slice(0, limit);
  const hours = [...new Set(top.flatMap((l) => [...l.points.keys()]))].sort().slice(-width);
  return { hours, lines: top };
}

// 판매처 이름 끝에 (감시)가 붙은 값은 자동 감시 기록. 한 번만 본 감시 값은 추이가 아니라서 뺀다.
export function splitWatch(history) {
  const direct = [], seen = new Map();
  for (const [at, seller, ...rest] of history ?? []) {
    if (!seller.endsWith("(감시)")) { direct.push([at, seller, ...rest]); continue; }
    const name = seller.slice(0, -4);
    seen.set(name, [...(seen.get(name) ?? []), [at, name, ...rest]]);
  }
  return { direct, watch: [...seen.values()].filter((points) => points.length > 1).flat() };
}

export function lowHistory(trip) {
  const low = new Map();
  for (const points of Object.values(trip?.series ?? {})) {
    for (const [at, price] of points) low.set(at, Math.min(low.get(at) ?? Infinity, price));
  }
  return [...low].map(([at, price]) => ({ at, t: stamp(at), price })).sort((a, b) => a.t - b.t);
}

export function calendar(window, nights, cells) {
  const out = [];
  const first = addDays(window.start, -weekday(window.start));
  const last = addDays(window.end, 6 - weekday(window.end));
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const inside = d >= window.start && d <= window.end;
    const fits = inside && addDays(d, nights) <= window.end;
    out.push({ date: d, inside, fits, ...(fits ? cells[`${d}~${addDays(d, nights)}`] : null) });
  }
  return out;
}

// 같은 화면의 가격들 사이에서 싼 쪽 1/3, 가운데, 비싼 쪽 1/3
export function priceLevel(price, all) {
  const lo = Math.min(...all), hi = Math.max(...all);
  if (hi === lo) return "low";
  const r = (price - lo) / (hi - lo);
  return r < 1 / 3 ? "low" : r < 2 / 3 ? "mid" : "high";
}

// 하루마다 겹치지 않는 사진을 고른다. 제목에 맞는 사진이 먼저다.
export function photosForDays(days, photos) {
  const used = new Set(), out = {};
  const hit = (p, text) => (p.match ?? []).some((w) => text.includes(w));
  for (const texts of [(d) => d.title, (d) => (d.items ?? []).map((i) => i.title).join(" ")]) {
    for (const d of days) {
      if (out[d.id]) continue;
      const p = photos.find((x) => !used.has(x.id) && hit(x, texts(d) ?? ""));
      if (p) { out[d.id] = p; used.add(p.id); }
    }
  }
  return out;
}

// ---------- 저장, 초대 ----------

export function encodeText(text) {
  const bytes = new TextEncoder().encode(text);
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

export function decodeText(b64) {
  return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
}

// 주소의 # 뒤는 서버로 전송되지 않는다.
export function readInvite(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  return { repo: p.get("repo") ?? "", key: p.get("key") ?? "" };
}
export const makeInvite = (page, repo, key) => `${page}#${new URLSearchParams({ repo, key })}`;

// ---------- 지도 ----------

const MAPS = "https://www.google.com/maps/";
const isStay = (item) => /^숙박/.test(item.title ?? "");
const MOVE = /^(.+?)\s*→\s*(.+)$/;
export const isMove = (item) => MOVE.test(item.title ?? "");

export function findPlace(item, places) {
  if (item.place) return { query: item.place, area: "" };
  return isMove(item) ? null : (places?.places ?? []).find((p) => p.match.some((w) => (item.title ?? "").includes(w))) ?? null;
}

const directions = (o) => `${MAPS}dir/?${new URLSearchParams({ api: "1", ...o })}`;
const pin = (query) => `${MAPS}search/?${new URLSearchParams({ api: "1", query })}`;

// 항목 하나의 지도 주소들. 이동이면 타는 곳에서 내리는 곳까지, 장소면 위치와 지금 있는 곳에서 가는 길.
export function mapLinks(item, places) {
  const m = MOVE.exec(item.title ?? "");
  if (m && !item.place) {
    const how = kindOf(item.title) === "plane" ? "air" : kindOf(item.title) === "bus" ? "bus" : "train";
    const stop = (text) => (places?.stops ?? []).find((x) => text.includes(x.match) && x[how])?.[how];
    const from = stop(m[1]), to = stop(m[2]);
    if (!from) return [];
    const board = ["타는 곳까지 가는 길", directions({ destination: from })];
    return how === "air" || !to ? [board] : [board, ["타는 곳에서 내리는 곳까지", directions({ origin: from, destination: to, travelmode: "transit" })]];
  }
  const place = findPlace(item, places);
  const query = place?.query ?? (isStay(item) || /지하철/.test(item.title) || !places || !item.title ? "" : item.title.replace(/^[^:]{1,20}:\s*/, ""));
  return query ? [["지도에서 보기", pin(query)], ["여기로 가는 길", directions({ destination: query })]] : [];
}

// 하루 동선. 기차나 버스를 타면 끊고, 휴대폰 지도가 받는 다섯 곳씩 나눈다.
export function dayRoutes(day, places) {
  const runs = [[]];
  for (const item of byTime(day.items ?? [])) {
    if (isMove(item)) { runs.push([]); continue; }
    const p = isStay(item) ? null : findPlace(item, places);
    if (p && runs.at(-1).at(-1)?.query !== p.query) runs.at(-1).push(p);
  }
  const out = [];
  for (const run of runs) {
    for (let i = 0; i + 1 < run.length; i += 4) {
      const part = run.slice(i, i + 5), areas = new Set(part.map((p) => p.area));
      const area = areas.size === 1 ? part[0].area : "";
      const stops = part.map((p) => p.query);
      out.push({ area, count: part.length, url: directions({
        origin: stops[0], destination: stops.at(-1),
        ...(stops.length > 2 && { waypoints: stops.slice(1, -1).join("|") }),
        ...(places.walk?.includes(area) && { travelmode: "walking" }) }) });
    }
  }
  return out;
}

// ---------- 여행 중 '오늘' ----------

// 지금 날짜와 분. 한국과 일본은 시각이 같다.
export function clock(now = new Date()) {
  const [date, time] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo", dateStyle: "short", timeStyle: "short" }).format(now).split(" ");
  return { date, minute: minutes(time) };
}
export function minutes(text) {
  const m = /^(\d{1,2}):(\d{2})/.exec(text ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
export function duration(n) {
  const h = Math.floor(n / 60), m = n % 60;
  return [h && `${h}시간`, (m || !h) && `${m}분`].filter(Boolean).join(" ");
}

// 지금 하는 일, 다음 일, 다음에 탈 것. 끝나는 시각이 적혀 있고 이미 지났으면 지금은 비어 있는 시간이다.
export function dayState(day, minute) {
  const list = byTime(day.items ?? []).map((item) => {
    const [from, to] = (item.time ?? "").split("~");
    return { item, start: minutes(from), end: minutes(to) };
  }).filter((x) => x.start !== null);
  const now = list.filter((x) => x.start <= minute).at(-1);
  const later = list.filter((x) => x.start > minute);
  return {
    now: now && (now.end === null || now.end > minute) ? now : null,
    next: later[0] ?? null,
    ride: later.find((x) => isMove(x.item)) ?? null,
    later,
    stay: (day.items ?? []).find(isStay) ?? null,
  };
}

// ---------- 항공권 구매 신호 ----------

// 목표 문장에 도시 이름이 있는 노선만 모아 시간대별로 가장 싼 값을 본다.
// 확인한 지 오래된 값만 있으면 목표보다 싸도 'buy'라고 하지 않는다.
export function buySignals(target, { fares, panel, window: w, now }) {
  const goal = num(target.amount), fits = (o) => !w || (o.depart >= w.start && o.return <= w.end && w.nights.includes(daysBetween(o.depart, o.return)));
  if (!goal) return [];
  const all = Object.entries(fares).filter(([route]) => target.text.includes(route.split("-").at(-1)))
    .flatMap(([route, cells]) => Object.values(cells).map((c) => ({ ...c, route, at: c.at.slice(0, 10) })));
  const time = (panel?.routes ?? []).filter((r) => r.name.endsWith("왕복") && target.text.includes(r.name.split(" ")[0]))
    .flatMap((r) => Object.values(r.trips).flatMap((t) => {
      const best = bestSeller(t);
      return best ? [{ depart: t.depart, return: t.return, price: best.price, at: best.at.slice(0, 10), source: best.seller, out: best.out, baggage: best.baggage, route: r.code, url: t.google_url }] : [];
    }));
  return [["all", all], ["time", time]].map(([basis, list]) => {
    const offers = list.filter(fits).sort((a, b) => a.price - b.price);
    const fresh = offers.filter((o) => daysBetween(o.at, now) <= (panel?.stale_days ?? 3));
    const best = fresh[0] ?? offers[0] ?? null;
    return { basis, best, goal, diff: best ? best.price - goal : null, under: fresh.filter((o) => o.price <= goal),
      state: !best ? "none" : !fresh.length ? "old" : best.price <= goal ? "buy" : "wait" };
  });
}

// 지금 고민하는 두 일정. 출발 시각을 모르는 값은 오전이나 저녁으로 치지 않는다.
export const TRIP_KINDS = [
  { id: "am4", name: "4박 5일 오전 출발", nights: 4, fits: (out) => isMorning(out) === true },
  { id: "eve5", name: "5박 6일 저녁 출발", nights: 5, fits: (out) => departHour(out) >= 15 },
];

export function tripSignals(target, { fares, panel, window: w, now }) {
  const goal = num(target.amount), stale = panel?.stale_days ?? 3;
  if (!goal) return [];
  const inside = (o) => !w || (o.depart >= w.start && o.return <= w.end);
  const offers = [];
  for (const r of (panel?.routes ?? []).filter((x) => x.name.endsWith(" 왕복") && target.text.includes(x.name.split(" ")[0]))) {
    for (const t of Object.values(r.trips)) {
      for (const x of t.sellers ?? []) offers.push({ basis: "time", route: r.code, depart: t.depart, return: t.return, price: x.price, at: x.at, seller: x.seller, out: x.out, verified: x.verified, baggage: x.baggage, deal: x.deal });
    }
  }
  for (const route of [...new Set((fares ?? []).map((x) => x.route))].filter((x) => target.text.includes(x.split("-").at(-1)))) {
    for (const key of [...new Set(fares.filter((x) => x.route === route).map((x) => `${x.depart}~${x.return}`))]) {
      const [depart, ret] = key.split("~");
      for (const x of siteOffers(fares, route, depart, ret)) offers.push({ basis: "all", route, depart, return: ret, price: x.price, at: x.at, seller: x.seller, out: x.out });
    }
  }
  return TRIP_KINDS.map((kind) => {
    // 날짜마다 가장 최근(하루 안)에 본 값 가운데 싼 것. 달력처럼, 더 새 값이 있으면 묵은 싼 값은 쓰지 않는다.
    const byDate = new Map();
    for (const o of offers.filter((o) => inside(o) && daysBetween(o.depart, o.return) === kind.nights && kind.fits(o.out))) {
      const key = `${o.route.replace(/^김해-/, "")}|${o.depart}`;
      byDate.set(key, [...(byDate.get(key) ?? []), o]);
    }
    const recent = (o) => daysBetween(o.at.slice(0, 10), now) <= stale;
    const list = [...byDate.values()].map((same) => byFreshness(same)[0][0]).sort((a, b) => a.price - b.price);
    const fresh = list.filter(recent);
    // 결제 화면에서 확인한 값이 있으면 그것을 대표로 하고, 더 싼 목록가는 참고로만 돌려준다.
    const checked = [...byDate.values()].flat().filter((o) => o.verified && recent(o)).sort((a, b) => a.price - b.price)[0];
    const best = checked ?? fresh[0] ?? list[0] ?? null;
    const listed = checked && fresh[0] && fresh[0].price < checked.price ? fresh[0] : null;
    return { kind, best, listed, goal, diff: best ? best.price - goal : null, under: new Set(fresh.filter((o) => o.price <= goal).map((o) => o.depart)).size,
      state: !best ? "none" : !fresh.length ? "old" : best.price <= goal ? "buy" : "wait" };
  });
}

// ---------- 날씨와 옷차림 ----------

// 그날 들르는 곳마다 가장 최근 예보를 쓰고, 예보가 없으면 평년값을 쓴다. normal이면 예보가 아니다.
export function dayWeather(day, { weather = [], climate, now }) {
  const text = [day.title, day.stay, ...(day.items ?? []).map((i) => i.title)].join(" ");
  const names = [...new Set([...Object.keys(climate?.places ?? {}), ...weather.map((w) => w.place)])].filter((p) => text.includes(p));
  const places = names.flatMap((place) => {
    const w = weather.filter((x) => x.place === place && x.date === day.date && num(x.min_c) !== null).sort((a, b) => (a.collected_at < b.collected_at ? 1 : -1))[0];
    if (w) return [{ place, min: num(w.min_c), max: num(w.max_c), snow: num(w.snow_cm) ?? 0, rain: num(w.precip_mm) ?? 0, at: w.collected_at.slice(0, 10), old: daysBetween(w.collected_at.slice(0, 10), now) > 3 && day.date >= now }];
    const c = climate?.places?.[place];
    return c ? [{ place, min: c.min_c, max: c.max_c, normal: true }] : [];
  });
  return places.length ? { places, clothes: clothes(places) } : null;
}
function clothes(places) {
  const min = Math.min(...places.map((p) => p.min)), warmest = Math.max(...places.map((p) => p.min));
  return [
    min <= -3 ? "두꺼운 패딩, 목도리, 장갑" : min <= 3 ? "겨울 외투와 목도리" : min <= 10 ? "외투와 니트" : "가벼운 겉옷",
    (places.some((p) => p.snow > 0) || min <= -3) && "눈길에 젖지 않고 덜 미끄러운 신발",
    places.some((p) => p.rain >= 1 && !p.snow) && "우산",
    warmest - min >= 5 && "지역마다 기온 차이가 커서 벗기 쉽게 겹쳐 입기",
  ].filter(Boolean);
}

// ---------- 일본어 카드 ----------

export const cardsFor = (item, phrases) =>
  (phrases ?? []).flatMap((g) => g.cards).filter((c) => (c.match ?? []).some((w) => item?.title?.includes(w)));

// ---------- 쉬는 날, 플랜 B, 식당 투표 ----------

// 그날 여는지. 쉬는 날이 일정하지 않거나 모르면 unknown
export function openOn(place, date, holidays = []) {
  if (!isDate(date)) return "unknown";
  if (place.openDates?.includes(date)) return "open";
  if (place.closedDates?.includes(date)) return "closed";
  const holiday = holidays.includes(date), day = weekday(date), nth = Math.ceil(Number(date.slice(8)) / 7);
  if (holiday && place.closedHolidays) return "closed";
  if (place.closedDays?.includes(day) && !(holiday && place.openHolidays)) return "closed";
  if (place.closedNth?.some(([n, d]) => n === nth && d === day)) return "closed";
  return place.irregular ? "unknown" : "open";
}
const named = (x, item) => (x.match ?? []).some((w) => item?.title?.includes(w));
export function pollOf(item, restaurants) {
  for (const poll of restaurants?.polls ?? []) {
    const current = poll.options.find((o) => named(o, item));
    if (current) return { poll, current };
  }
  return null;
}
export function openState(item, date, restaurants) {
  const found = pollOf(item, restaurants);
  return found ? openOn(found.current, date, restaurants.holidays) : null;
}

// 이 일정 대신 할 것. 식당이면 같은 끼니의 다른 후보 가운데 그날 쉬는 곳을 뺀다.
export function backupsFor(item, date, { restaurants, backups }) {
  const holidays = restaurants?.holidays, found = pollOf(item, restaurants);
  const shops = (found?.poll.options ?? []).filter((o) => o !== found.current).map((o) => ({
    when: "쉬거나 자리가 없으면", to: o.name, detail: [`${o.menu}, ${o.price}`, o.hours, o.rest, o.note].filter(Boolean).join(". "),
    query: o.query, url: o.url, state: openOn(o, date, holidays) }));
  const others = (backups?.plans ?? []).filter((b) => named(b, item)).map((b) => ({ ...b, state: openOn(b, date, holidays) }));
  return [...others, ...shops].filter((b) => b.state !== "closed");
}

// 식당마다 몇 표인지. 공개 자료에는 이름 없이 count만 있다.
export function tally(votes, poll) {
  const out = {};
  for (const v of votes ?? []) {
    if (v.poll !== poll) continue;
    const o = (out[v.option] ??= { count: 0, by: [] });
    o.count += v.count ?? 1;
    if (v.by) o.by.push(v.by);
  }
  return out;
}

// ---------- 일정안 비교 ----------

// 이동과 숙박을 뺀 일정 가운데 다른 안에는 없는 것
export function onlyIn(plan, others) {
  const names = (p) => p.days.flatMap((d) => (d.items ?? []).filter((i) => !isStay(i) && !isMove(i) && !/지하철/.test(i.title)).map((i) => i.title));
  const rest = new Set(others.flatMap(names));
  return names(plan).filter((t) => !rest.has(t));
}
export function nightsByPlace(plan) {
  const out = {};
  for (const d of plan.days) if (d.stay) out[d.stay] = (out[d.stay] ?? 0) + 1;
  return out;
}

// 가격을 종류별로 마지막에 받은 시각. 값이 없으면 빈 문자열.
export function lastChecked(panel, extras = {}) {
  const trips = (panel?.routes ?? []).flatMap((r) => Object.values(r.trips ?? {}));
  const sellers = trips.flatMap((t) => t.sellers ?? []);
  const history = trips.flatMap((t) => t.history ?? []);
  const newest = (values) => values.filter(Boolean).sort().at(-1) ?? "";
  return {
    google: newest([...history.filter((x) => x[1] === "구글 항공권").map((x) => x[0]), ...sellers.filter((x) => x.seller === "구글 항공권" && x.how === "자동").map((x) => x.at)]),
    sellers: newest(sellers.filter((x) => x.how === "자동" && x.seller !== "구글 항공권").map((x) => x.at)),
    verified: newest(sellers.filter((x) => x.verified).map((x) => x.at)),
    rates: newest((extras.rates ?? []).map((x) => x.date)),
    hotels: extras.hotels?.checked ?? "",
  };
}

// 화면에 보일 일정안. 후보에서 뺀 안은 기록만 남기고 숨긴다.
export const shownPlans = (trip) => (trip.plans ?? []).filter((p) => !p.hidden);

// 출발일을 아직 정하지 않았으면 후보 일정 [{plan, start, end}]을 이른 순으로, 정했으면 빈 배열.
export function openDates(trip) {
  if (!trip.decisions?.some((d) => d.id === "dec-dates" && !d.done)) return [];
  const list = shownPlans(trip).map((plan) => ({ plan, ...planDates(plan) })).filter((x) => x.start)
    .sort((a, b) => (a.start < b.start ? -1 : 1));
  return list.length > 1 ? list : [];
}

// 두 출발일의 같은 판매처 가격. 각 판매처의 값은 basis(결제 확인값 또는 목록가)가 같은 것끼리만 견준다.
export function compareDates(trips, now, stale = 3) {
  const fresh = (x) => daysBetween(x.at.slice(0, 10), now) <= stale;
  const sides = trips.map((t) => {
    const sellers = (t?.sellers ?? []).filter(fresh);
    const cheapest = (list) => list.reduce((a, b) => (!a || b.price < a.price ? b : a), null);
    return { sellers, verified: cheapest(sellers.filter((x) => x.verified)), listed: cheapest(latestOnly(sellers.filter((x) => !x.verified))) };
  });
  const [a, b] = sides;
  const pairs = [...new Set(a.sellers.map((x) => x.seller))].flatMap((seller) => {
    const pick = (side) => side.sellers.find((x) => x.seller === seller && !x.verified);
    const x = pick(a), y = pick(b);
    return x && y ? [{ seller, prices: [x, y] }] : [];
  });
  // 두 날짜를 같은 날 본 판매처가 있으면 그것끼리만 견준다.
  const sameDay = pairs.filter((r) => r.prices[0].at.slice(0, 10) === r.prices[1].at.slice(0, 10));
  const rows = (sameDay.length ? sameDay : pairs).sort((x, y) => Math.min(...x.prices.map((p) => p.price)) - Math.min(...y.prices.map((p) => p.price)));
  return { sides, rows };
}

// 출발일별 가격 추이 요약. 변화는 같은 판매처·같은 조건의 직전 값과만 비교한다(panel의 trends.change).
// level: buy(목표 미만) / check(수하물 미확인 값만 목표 미만) / watch(목표 이상) / none(최근 값 없음)
export function trendSummary(trips, now, { limit, stale = 3 }) {
  return trips.map((t) => {
    const fresh = (day) => daysBetween(day.slice(0, 10), now) <= stale;
    const sellers = newestBySeller(t?.sellers ?? []).filter((x) => fresh(x.at));
    const cheapest = (list) => list.reduce((a, b) => (!a || b.price < a.price ? b : a), null);
    // 위탁수하물이 포함된 값으로 판단한다(그런 값이 없으면 전체). 가장 최근에 본 날의 것만.
    const price = judged(sellers);
    const any = cheapest(latestOnly(sellers));
    const lower = price && any.price < price.price ? any : null; // 수하물 확인이 안 돼 판정에서 뺀 더 싼 값
    const level = !price ? "none" : price.price < limit ? "buy" : lower && lower.price < limit ? "check" : "watch";
    const diffs = Object.values(t?.trends ?? {}).map((v) => v.change)
      .filter((c) => c && fresh(c.to) && daysBetween(c.from, c.to) <= 7).map((c) => c.diff).sort((a, b) => a - b);
    const mid = diffs.length >> 1;
    const diff = !diffs.length ? null : diffs.length % 2 ? diffs[mid] : Math.round((diffs[mid - 1] + diffs[mid]) / 2);
    // 한 곳만의 변화는 그 판매처 사정일 수 있어 추이로 말하지 않는다.
    const move = diffs.length < 2 ? "unknown" : diff <= -5000 ? "down" : diff >= 5000 ? "up" : "flat";
    return { price, lower, level, move, diff, count: diffs.length };
  });
}

// 가장 최근에 값을 본 날의 것만.
export function latestOnly(list) {
  const day = list.reduce((d, x) => (x.at.slice(0, 10) > d ? x.at.slice(0, 10) : d), "");
  return list.filter((x) => x.at.startsWith(day));
}

// 어느 출발일을 권할지. 같은 판매처끼리 더 싼 곳이 많은 쪽, 비기면 지금 값이 싼 쪽. 값이 없으면 null.
export function recommendDate(list, rows) {
  const priced = list.map((s, i) => ({ ...s, i })).filter((s) => s.price);
  if (!priced.length) return null;
  const wins = [0, 1].map((i) => rows.filter((r) => r.prices[i].price < r.prices[1 - i]?.price).length);
  const byWin = wins[0] === wins[1] ? null : priced.find((s) => s.i === (wins[0] > wins[1] ? 0 : 1));
  return byWin ?? priced.reduce((a, b) => (b.price.price < a.price.price ? b : a));
}
