import assert from "node:assert/strict";
import { test } from "node:test";
import { applyChange, byTime, calendar, Conflict, decodeText, encodeText, makeInvite, parseCsv, photosForDays, readInvite, settle } from "./logic.js";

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
