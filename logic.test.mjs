import assert from "node:assert/strict";
import { test } from "node:test";
import { applyChange, buySignals, byTime, calendar, clock, Conflict, decodeText, encodeText, dayRoutes, dayState, duration, makeInvite, mapLinks, parseCsv, photosForDays, readInvite, settle } from "./logic.js";

const trip = () => ({ activePlan: "a", plans: [{ id: "a", days: [{ id: "d", items: [{ id: "1", title: "점심", memo: "그대로" }, { id: "2", title: "저녁" }] }] }], decisions: [], bookings: [], packing: [], expenses: [] });
const at = { plan: "a", day: "d" };
const items = (t) => t.plans[0].days[0].items;

test("내 화면이 옛것이어도 다른 항목은 덮지 않고, 같은 항목이면 멈춘다", () => {
  const base = items(trip())[0], latest = trip();
  items(latest)[1].title = "친구가 고침";
  const next = applyChange(latest, { action: "save", at, base, item: { ...base, title: "아침" } });
  assert.deepEqual(items(next).map((x) => x.title), ["아침", "친구가 고침"]);
  assert.equal(items(next)[0].memo, "그대로");
  items(latest)[0].title = "친구가 먼저";
  assert.throws(() => applyChange(latest, { action: "save", at, base, item: { ...base, title: "아침" } }), Conflict);
  assert.throws(() => applyChange(latest, { action: "delete", at, base }), Conflict);
});

test("지운 항목은 있던 자리로 되돌아온다", () => {
  const base = items(trip())[0];
  const gone = applyChange(trip(), { action: "delete", at, base });
  assert.deepEqual(applyChange(gone, { action: "save", at, item: base, base: null, index: 0 }), trip());
});

test("시각순으로 놓고, 시각 없는 항목은 앞 항목을 따라간다", () => {
  const list = [{ id: "늦음", time: "21:00" }, { id: "숙박", time: "" }, { id: "이름", time: "9:30~10:00" }];
  assert.deepEqual(byTime(list).map((x) => x.id), ["이름", "늦음", "숙박"]);
});

test("정산은 통화별로 하고, 낸 사람을 모르면 계산하지 않는다", () => {
  const r = settle([{ amount: "9,000", currency: "JPY", paidBy: "가" }, { amount: "2000", currency: "JPY", paidBy: "나" }, { amount: "100", currency: "KRW" }]);
  assert.deepEqual(r.JPY.owe, { to: "가", from: "나", amount: 3500 });
  assert.equal(r.KRW.owe, undefined);
});

test("달력은 돌아오는 날이 기간 안인 출발일만 가격을 붙인다", () => {
  const c = calendar({ start: "2030-01-01", end: "2030-01-10" }, 4, { "2030-01-06~2030-01-10": { price: 5 }, "2030-01-07~2030-01-11": { price: 1 } });
  assert.deepEqual(c.filter((x) => x.price).map((x) => x.date), ["2030-01-06"]);
  assert.equal(c.length % 7, 0);
});

test("CSV, 한글 저장, 초대 링크", () => {
  assert.deepEqual(parseCsv('a,b\n1,"x, ""y"""\n'), [{ a: "1", b: 'x, "y"' }]);
  assert.equal(decodeText(encodeText("가나다 😀")), "가나다 😀");
  const link = makeInvite("https://x/", "a/b", "k+/=");
  assert.deepEqual(readInvite(new URL(link).hash), { repo: "a/b", key: "k+/=" });
});

test("사진은 날 제목으로 먼저 맞추고 두 번 쓰지 않는다", () => {
  const days = [{ id: "1", title: "도착", items: [{ title: "산" }] }, { id: "2", title: "산", items: [] }];
  assert.deepEqual(photosForDays(days, [{ id: "p", match: ["산"] }]), { 2: { id: "p", match: ["산"] } });
});

const PLACES = { walk: ["산골"], places: [{ match: ["찻집"], query: "茶屋", area: "산골" }, { match: ["절"], query: "寺", area: "산골" }, { match: ["성"], query: "城", area: "도시" }],
  stops: [{ match: "도시", train: "都駅", air: "空港" }, { match: "산골", train: "山駅", bus: "山バス" }] };
const q = (url, k) => new URL(url).searchParams.get(k);

test("지도: 이동은 역끼리 잇고, 장소는 일본어 이름으로 찾고, 직접 적은 이름이 먼저다", () => {
  const [board, ride] = mapLinks({ title: "도시 → 산골 (특급 3호)" }, PLACES);
  assert.equal(q(board[1], "destination"), "都駅");
  assert.deepEqual([q(ride[1], "origin"), q(ride[1], "destination"), q(ride[1], "travelmode")], ["都駅", "山駅", "transit"]);
  assert.equal(q(mapLinks({ title: "점심: 찻집" }, PLACES)[0][1], "query"), "茶屋");
  assert.equal(q(mapLinks({ title: "점심: 찻집", place: "別の店" }, PLACES)[0][1], "query"), "別の店");
  assert.equal(q(mapLinks({ title: "점심: 모르는 집" }, PLACES)[0][1], "query"), "모르는 집");
  assert.deepEqual(mapLinks({ title: "숙박: 역 근처" }, PLACES), []);
});

test("하루 동선은 기차에서 끊고, 걷는 동네만 걷기로 연다", () => {
  const items = ["성 구경", "도시 → 산골", "찻집", "찻집에서 쉬기", "절"].map((title, i) => ({ id: String(i), title, time: `1${i}:00` }));
  const r = dayRoutes({ items }, PLACES);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].count, q(r[0].url, "origin"), q(r[0].url, "travelmode")], [2, "茶屋", "walking"]);
});

test("오늘: 지금 일정, 빈 시간, 다음에 탈 것", () => {
  const day = { items: [{ id: "a", time: "08:43~10:58", title: "도시 → 산골 (특급)" }, { id: "b", time: "11:40", title: "점심" }, { id: "c", time: "15:00", title: "산골 → 도시" }, { id: "d", time: "", title: "숙박: 역 앞" }] };
  const at = (m) => { const s = dayState(day, m); return [s.now?.item.id, s.next?.item.id, s.ride?.item.id]; };
  assert.deepEqual(at(500), [undefined, "a", "a"]);
  assert.deepEqual(at(600), ["a", "b", "c"]);
  assert.deepEqual(at(670), [undefined, "b", "c"]);
  assert.deepEqual(at(800), ["b", "c", "c"]);
  assert.deepEqual(at(1200), ["c", undefined, undefined]);
  assert.equal(dayState(day, 1200).stay.id, "d");
  assert.deepEqual([duration(23), duration(60), duration(125)], ["23분", "1시간", "2시간 5분"]);
  assert.deepEqual(clock(new Date("2030-01-01T15:30:00Z")), { date: "2030-01-02", minute: 30 });
});

test("구매 신호: 시간대별로 판단하고, 오래된 값으로는 사라고 하지 않는다", () => {
  const fare = (depart, ret, price, at = "2030-01-01") => ({ depart, return: ret, price, at, source: "x" });
  const fares = { "가-나": { a: fare("2030-03-01", "2030-03-05", 400000), b: fare("2030-03-02", "2030-03-06", 430000), c: fare("2030-05-01", "2030-05-05", 100000) }, "가-다": { a: fare("2030-03-01", "2030-03-05", 100000) } };
  const panel = { stale_days: 3, routes: [{ code: "N", name: "나 왕복", trips: { a: { depart: "2030-03-01", return: "2030-03-05", sellers: [{ seller: "s", price: 460000, at: "2030-01-01 10:00" }] } } }] };
  const ask = (now, f = fares) => buySignals({ text: "나 왕복 1인", amount: "420000" }, { fares: f, panel, window: { start: "2030-03-01", end: "2030-03-10", nights: [4] }, now });
  assert.deepEqual(ask("2030-01-02").map((x) => [x.basis, x.state, x.diff, x.under.length]), [["all", "buy", -20000, 1], ["time", "wait", 40000, 0]]);
  assert.deepEqual(ask("2030-01-09").map((x) => x.state), ["old", "old"]);
  assert.equal(ask("2030-01-02", {})[0].state, "none");
  assert.deepEqual(buySignals({ text: "나", amount: "" }, { fares, panel, now: "2030-01-02" }), []);
});
