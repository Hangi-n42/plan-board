import { staysOf } from "./stay.js";
import { checkDay } from "./check.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyChange, blankTrip, backupsFor, buySignals, byTime, calendar, cardsFor, clock, Conflict, decodeText, encodeText, dayRoutes, dayState, dayWeather, duration, FOR_OTHER, makeInvite, mapLinks, nightsByPlace, onlyIn, openOn, parseCsv, photosForDays, readInvite, settle, tally, commitLabel, diffTrips, inverse, undoState, budgetOf, spendKind, byDeparture, faresByRoute, shownFares, topLines, trendSummary, aiPick } from "./logic.js";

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

test("응답만 끊긴 새 항목을 다시 저장해도 하나만 남고, 내용이 다르면 알린다", () => {
  const trip = { ...blankTrip(), expenses: [{ id: "x", amount: "1000" }] }, at = { list: "expenses" };
  assert.equal(applyChange(trip, { action: "save", at, base: null, item: { id: "x", amount: "1000" } }).expenses.length, 1);
  assert.throws(() => applyChange(trip, { action: "save", at, base: null, item: { id: "x", amount: "2000" } }), Conflict);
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

test("정산: 엔화는 원화로 바꾸고, 상대 몫은 전부 돌려받고, 모르는 것은 뺀다", () => {
  const r = settle([{ amount: "10,000", currency: "JPY", paidBy: "가", rate: "800" }, { amount: "1000", currency: "JPY", paidBy: "나" }, { amount: "5000", currency: "KRW", paidBy: "나", split: FOR_OTHER }, { amount: "100", currency: "KRW" }], 1000);
  assert.equal(r.total, 95000);
  assert.deepEqual(r.owe, { to: "가", from: "나", amount: 30000 });
  assert.equal(r.skipped.length, 1);
  assert.equal(settle([{ amount: "10", currency: "JPY", paidBy: "가" }], null).skipped.length, 1);
  assert.equal(settle([1, 2, 3].map((n) => ({ amount: "9", currency: "KRW", paidBy: `${n}` }))).owe, null);
  assert.equal(settle([]).total, 0);
});

test("쉬는 날: 요일, 공휴일, 몇째 주, 정해진 날", () => {
  const on = (p, d) => openOn(p, d, ["2030-01-01"]); // 화요일이자 공휴일
  assert.equal(on({ closedDays: [2] }, "2030-01-08"), "closed");
  assert.equal(on({ closedDays: [2], openHolidays: true }, "2030-01-01"), "open");
  assert.equal(on({ closedHolidays: true }, "2030-01-01"), "closed");
  assert.equal(on({ closedNth: [[3, 1]] }, "2030-01-21"), "closed");
  assert.equal(on({ closedNth: [[3, 1]] }, "2030-01-28"), "open");
  assert.equal(on({ closedDays: [1], openDates: ["2030-01-07"] }, "2030-01-07"), "open");
  assert.equal(on({ irregular: true }, "2030-01-07"), "unknown");
  assert.equal(on({}, ""), "unknown");
});

test("플랜 B: 같은 끼니의 후보 중 쉬는 곳은 빼고, 투표는 이름이 없어도 센다", () => {
  const restaurants = { holidays: [], polls: [{ id: "p", options: [{ id: "a", name: "가", match: ["가게"] }, { id: "b", name: "나", closedDays: [1] }, { id: "c", name: "다" }] }] };
  const backups = { plans: [{ match: ["가게"], to: "숙소" }, { match: ["버스"], to: "열차" }] };
  assert.deepEqual(backupsFor({ title: "점심: 가게" }, "2030-01-07", { restaurants, backups }).map((x) => x.to), ["숙소", "다"]);
  assert.deepEqual(tally([{ poll: "p", option: "a", count: 2 }, { poll: "p", option: "c", by: "나" }, { poll: "q", option: "a" }], "p"), { a: { count: 2, by: [] }, c: { count: 1, by: ["나"] } });
});

test("일정 비교: 한쪽에만 있는 곳", () => {
  const p = (...titles) => ({ days: [{ stay: "가", items: titles.map((title) => ({ title })) }] });
  assert.deepEqual(onlyIn(p("성", "점심: 국수", "가 → 나 버스", "숙박: 가"), [p("점심: 국수")]), ["성"]);
  assert.deepEqual(nightsByPlace(p()), { 가: 1 });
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

test("날씨: 최근 예보가 먼저고, 없으면 평년값이라고 표시한다", () => {
  const climate = { places: { 도시: { min_c: 1.4, max_c: 10 }, 산골: { min_c: -5, max_c: 4 } } };
  const row = (collected_at, min_c, extra = {}) => ({ collected_at, place: "도시", date: "2030-02-10", min_c, max_c: "9", precip_mm: "0", snow_cm: "0", ...extra });
  const day = { date: "2030-02-10", title: "도시 → 산골", items: [] };
  const plain = dayWeather(day, { climate, now: "2030-01-01" });
  assert.ok(plain.places.every((p) => p.normal));
  assert.equal(plain.clothes.length, 3);
  const got = dayWeather({ ...day, title: "도시" }, { climate, weather: [row("2030-02-01 09:00", "8"), row("2030-02-03 09:00", "5", { precip_mm: "4" })], now: "2030-02-04" });
  assert.deepEqual(got.places, [{ place: "도시", min: 5, max: 9, snow: 0, rain: 4, at: "2030-02-03", old: false }]);
  assert.deepEqual(got.clothes, ["외투와 니트", "우산"]);
  assert.equal(dayWeather({ ...day, title: "도시" }, { climate, weather: [row("2030-02-01", "8")], now: "2030-02-08" }).places[0].old, true);
  assert.equal(dayWeather({ ...day, title: "바다" }, { climate, now: "2030-02-08" }), null);
});

test("일본어 카드: 일정 제목에 맞는 것만", () => {
  const phrases = [{ group: "가", cards: [{ ko: "1", match: ["점심"] }, { ko: "2", match: [] }] }, { group: "나", cards: [{ ko: "3", match: ["버스", "점심"] }] }];
  assert.deepEqual(cardsFor({ title: "점심: 국수" }, phrases).map((c) => c.ko), ["1", "3"]);
  assert.deepEqual(cardsFor(null, phrases), []);
  assert.deepEqual(cardsFor({ title: "버스" }, null), []);
});

test("변경 기록: 바뀐 것만 되돌리고 나중에 고친 다른 것은 남긴다", () => {
  const trip = (items, extra = {}) => ({ activePlan: "a", plans: [{ id: "a", name: "가", days: [{ id: "d", date: "2030-01-01", items }] }], packing: [], ...extra });
  const x = { id: "x", title: "원래" }, y = { id: "y", title: "둘째" };
  const was = trip([x, y]), now = trip([{ ...x, title: "바뀜" }], { packing: [{ id: "p", text: "우산" }] });
  const diff = diffTrips(was, now);
  assert.deepEqual(diff.map((d) => [d.before?.id, d.after?.id]), [[undefined, "p"], ["x", "x"], ["y", undefined]]);
  const later = structuredClone(now);
  later.plans[0].days[0].items.push({ id: "z", title: "나중에 추가" });
  const back = applyChange(later, { action: "all", changes: diff.map(inverse) });
  assert.deepEqual(back.plans[0].days[0].items.map((i) => i.title), ["원래", "둘째", "나중에 추가"]);
  assert.deepEqual(back.packing, []);
  const one = [inverse(diff[1])];
  assert.equal(undoState(later, one), "ready");
  assert.equal(undoState(back, one), "done");
  later.plans[0].days[0].items[0].title = "또 바뀜";
  assert.equal(undoState(later, one), "changed");
  assert.equal(diffTrips(was, { ...was, activePlan: "b" })[0].activePlan, true);
  assert.equal(undoState({ ...was, activePlan: "c" }, diffTrips(was, { ...was, activePlan: "b" }).map(inverse)), "changed");
  assert.deepEqual([commitLabel("가나: 점심 수정\n\n꼬리"), commitLabel("자료 정리")], [{ by: "가나", text: "점심 수정" }, { by: "", text: "자료 정리" }]);
});

test("자동 점검: 겹침, 부족한 시간, 쉬는 날, 영업시간, 빠진 이동", () => {
  const places = { places: [{ match: ["성"], query: "q", area: "가시", open: [["09:00", "16:30"]] }, { match: ["탑"], query: "t", area: "나시" }] };
  const restaurants = { holidays: [], polls: [{ id: "p", options: [{ id: "o", match: ["국수"], closedDays: [2], open: [["11:00", "14:00"], ["17:00", "20:00"]] }] }] };
  const run = (items, date = "2030-01-02") => checkDay({ id: "d", date, items: items.map(([time, title], i) => ({ id: String(i), time, title })) }, { places, restaurants }).map((x) => `${x.id} ${x.level} ${x.text}`);
  assert.deepEqual(run([["09:00", "성 구경"], ["11:00", "점심: 국수"], ["12:00", "가시 → 나시 버스"], ["13:00", "탑 구경"]]), []);
  assert.match(run([["09:00~11:30", "공원"], ["11:00", "점심: 국수"]])[0], /^0 bad .*30분 겹쳐요/);
  assert.match(run([["11:00", "점심: 국수"], ["11:20", "공원"]])[0], /^0 warn 식사 시간이 .*20분뿐/);
  assert.match(run([["11:00", "점심: 국수"]], "2030-01-01")[0], /^0 bad 1\/1\(화\)은 쉬는 날/);
  assert.match(run([["15:00", "점심: 국수"]])[0], /^0 bad 15:00에는 문을 열지 않아요/);
  assert.match(run([["16:15", "성 구경"]])[0], /^0 warn 문 닫기 15분 전/);
  assert.match(run([["10:00", "성 구경"], ["13:00", "탑 구경"]])[0], /^1 bad 가시에서 나시까지/);
  assert.match(run([["10:00~12:00", "시내 → 공항 (전철)"], ["13:00", "가시 → 집 비행기"]])[0], /^1 warn .*1시간이에요/);
  assert.deepEqual(run([["", "숙박: 호텔"], ["언제든", "산책"]]), []);
});

test("예산: 남은 날에 쓸 돈을 빼고 오늘 더 쓸 수 있는 돈을 구한다", () => {
  const day = (date, ...costs) => ({ date, title: date, items: costs.map(([title, cost]) => ({ title, cost })) });
  const plan = { days: [day("2030-01-01", ["점심: 밥", "1000"], ["숙박: 호텔", "9000"]), day("2030-01-02", ["성", "2000"]), day("2030-01-03", ["점심: 면", "3000"])] };
  const spend = [{ amount: "1000", currency: "JPY", rate: "1000", text: "밥", date: "2030-01-01" }, { amount: "5000", currency: "KRW", text: "성", kind: "구경", date: "2030-01-02" }, { amount: "90000", currency: "KRW", text: "숙소", date: "2030-01-01" }];
  const b = budgetOf(plan, spend, { rate: 1000, now: "2030-01-02" });
  assert.deepEqual([b.total, b.used, b.usedToday, b.rest, b.left], [120000, 15000, 5000, 105000, 45000]);
  assert.deepEqual(b.kinds.find((k) => k.kind === "숙소"), { kind: "숙소", expect: 180000, spent: 90000 });
  assert.equal(budgetOf(plan, spend, { rate: 1000, now: "2030-01-02", limit: 60000 }).left, -15000);
  assert.deepEqual([spendKind({ text: "택시" }), spendKind({ text: "?" }), spendKind({ text: "택시", kind: "기타" })], ["교통", "기타", "기타"]);
});

test("숙소: 이어서 자는 날을 묶는다", () => {
  const plan = { days: [["2030-01-01", "가시"], ["2030-01-02", "나시"], ["2030-01-03", "나시"], ["2030-01-04", "가시"], ["2030-01-05", ""]].map(([date, stay]) => ({ date, stay })) };
  assert.deepEqual(staysOf(plan).map((s) => `${s.place} ${s.checkin.slice(8)}-${s.checkout.slice(8)}`), ["가시 01-02", "나시 02-04", "가시 04-05"]);
});

test("출발 시간대별 최저: 모르는 시각은 빼고, 저녁 출발은 영향 표시", () => {
  const o = (price, out, at = "2026-12-27 16:00") => ({ price, out, at, seller: "x" });
  const r = byDeparture([o(456033, "진에어 오전"), o(357800, "KE 2133 17:30"), o(100, "진에어")]);
  assert.equal(r.am.price, 456033);
  assert.equal(r.pm.price, 357800);
  assert.equal(r.diff, 98233);
  assert.equal(r.impact, "첫날 관광 어려움");
  assert.equal(byDeparture([o(1, "")]).am, null);
});

test("4박5일 저녁 출발은 빼고 5박6일은 남긴다", () => {
  const row = (ret, price, source) => ({ checked_at: "2026-12-27", route: "김해-나고야", depart: "2027-02-22", return: ret, price_krw: price, source });
  const fares = faresByRoute([row("2027-02-26", "357800", "a (KE 2133 17:30 출발)"), row("2027-02-26", "456033", "b (진에어 오전)"),
    row("2027-02-26", "478300", "c (진에어 오전)"), row("2027-02-27", "410700", "d (KE 2133 17:30 출발)")])["김해-나고야"];
  assert.equal(fares["2027-02-22~2027-02-26"].price, 456033);
  assert.equal(fares["2027-02-22~2027-02-27"].price, 410700);
});

test("저녁편 기록보다 묵은 시각 미확인 값은 함께 뺀다", () => {
  const row = (checked_at, price, source) => ({ checked_at, route: "김해-나고야", depart: "2027-02-13", return: "2027-02-17", price_krw: price, source });
  assert.equal(faresByRoute([row("2026-12-24", "430300", "구글 항공권"), row("2026-12-27", "430000", "구글 항공권 자동 (KE 2133 17:30 출발)")])["김해-나고야"], undefined);
});

test("시간별 그래프: 싼 5개만, 오래된 것은 빼고 한 번 본 것은 점 하나", () => {
  const h = [["2026-12-20 10:00", "old", "", 1], ...[1, 2, 3, 4, 5, 6].map((n) => ["2026-12-27 16:00", `s${n}`, "진에어 오전", n * 100]), ["2026-12-26 09:30", "s1", "LJ 731 08:40", 150]];
  const { hours, lines } = topLines(h);
  assert.deepEqual(lines.map((l) => l.seller), ["s1", "s2", "s3", "s4", "s5"]);
  assert.deepEqual(hours, ["2026-12-26 09", "2026-12-27 16"]);
  assert.equal(lines[0].points.size, 2);
  assert.equal(lines[1].points.size, 1);
});

test("'아침'과 '오전'은 같은 항공편 줄로 본다", () => {
  const { lines } = topLines([["2026-12-23 19:40", "카약", "진에어 아침", 460400], ["2026-12-27 16:00", "카약", "진에어 오전", 456033]]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].points.size, 2);
});

test("감시 기록은 직접 조회와 나누고, 한 번뿐인 감시 값은 뺀다", async () => {
  const { splitWatch } = await import("./logic.js");
  const got = splitWatch([["2026-12-21 01:00", "마이트립", "", 1], ["2026-12-21 01:47", "마이트립(감시)", "", 2],
    ["2026-12-21 02:47", "마이트립(감시)", "", 3], ["2026-12-21 01:47", "트립닷컴(감시)", "", 4]]);
  assert.deepEqual(got.direct.map((p) => p[3]), [1]);
  assert.deepEqual(got.watch.map((p) => [p[1], p[3]]), [["마이트립", 2], ["마이트립", 3]]);
});

test("두 일정 신호는 시각을 모르는 값을 오전·저녁으로 치지 않는다", async () => {
  const { tripSignals } = await import("./logic.js");
  const sell = (price, out) => ({ seller: "카약", price, at: "2030-03-01 10:00", out });
  const panel = { routes: [{ code: "N", name: "나 왕복", trips: {
    a: { depart: "2030-03-02", return: "2030-03-06", sellers: [{ ...sell(200000, "진에어 오전"), at: "2030-02-28 09:00" }, sell(300000, ""), sell(440000, "진에어 오전"), sell(350000, "KE 2133 17:30")] },
    b: { depart: "2030-03-02", return: "2030-03-07", sellers: [sell(410000, "KE 2133 17:30")] } } }] };
  const [am, eve] = tripSignals({ text: "나 왕복", amount: "420000" }, { fares: [], panel, window: { start: "2030-03-01", end: "2030-03-10" }, now: "2030-03-02" });
  assert.deepEqual([am.best.price, am.state, eve.best.price, eve.state], [440000, "wait", 410000, "buy"]);
});

test("결제 화면에서 확인 안 된 값은 최저가에 쓰지 않는다", () => {
  const row = { route: "김해-나고야", depart: "2027-02-22", return: "2027-02-27", checked_at: "2026-12-27" };
  const rows = [{ ...row, price_krw: "410700", source: "카약 (KE 2133 17:30 출발)" },
    { ...row, price_krw: "382900", source: "스카이스캐너 (KE 2133 17:30 출발) 결제 화면에서 확인 안 됨" }];
  assert.deepEqual(shownFares(rows).map((r) => r.price_krw), ["410700"]);
});

test("결제 화면에서 확인한 값이 있으면 더 싼 목록가보다 먼저 쓴다", async () => {
  const { tripSignals, withVerified } = await import("./logic.js");
  const sell = (seller, price, verified) => ({ seller, price, verified, at: "2030-03-01 10:00", out: "KE 2133 17:30" });
  const panel = { routes: [{ code: "N", name: "나 왕복", trips: {
    "2030-03-02~2030-03-07": { depart: "2030-03-02", return: "2030-03-07", sellers: [sell("카약", 410000, false), sell("트립닷컴", 412000, true)] } } }] };
  const eve = tripSignals({ text: "나 왕복", amount: "420000" }, { fares: [], panel, now: "2030-03-02" })[1];
  assert.deepEqual([eve.best.price, eve.listed.price], [412000, 410000]);
  assert.equal(withVerified({}, panel, "2030-03-02")["김해-나"]["2030-03-02~2030-03-07"].price, 412000);
});

test("추이 요약: 같은 판매처의 직전 값과만 비교하고, 하락·상승·그대로·자료 부족을 가른다", () => {
  const seller = (price, extra = {}) => ({ seller: "a", price, at: "2027-01-05 10:00", verified: false, ...extra });
  const change = (diff, to = "2027-01-05") => ({ change: { from: "2027-01-04", to, diff } });
  const run = (trends, sellers = [seller(415000)]) => trendSummary([{ sellers, trends }], "2027-01-05", { buy: 400000, ok: 420000 })[0];
  assert.deepEqual([run({ a: change(-20000), b: change(-10000) }).move, run({ a: change(-20000), b: change(-10000) }).diff], ["down", -15000]);
  assert.equal(run({ a: change(9000), b: change(12000), c: change(0) }).move, "up");
  assert.equal(run({ a: change(0), b: change(1000) }).move, "flat");
  assert.equal(run({ a: change(-30000) }).move, "unknown"); // 한 곳뿐
  assert.equal(run({ a: change(-30000, "2026-12-28"), b: change(-30000, "2026-12-28") }).move, "unknown"); // 오래됨
  assert.equal(run({}, [seller(399000, { at: "2026-12-30 10:00" })]).level, "none");
  assert.equal(run({}, [seller(399000)]).level, "buy");
  assert.equal(run({}, [seller(421000)]).level, "watch");
  const paid = run({}, [seller(390000), seller(416000, { verified: true })]);
  assert.deepEqual([paid.level, paid.price.price], ["ok", 416000]); // 확인값이 있으면 그것으로 판단
});

test("AI 추천은 같은 기준 시각의 자료에 있는 값일 때만 새 추천이다", () => {
  const row = { seller: "가", price: 400000, at: "2027-01-05 10:00", verified: true };
  const panel = { newest: "2027-01-05 10:00", routes: [{ name: "나고야 왕복", trips: { "a~b": { sellers: [row] } } }] };
  const ai = { data_at: "2027-01-05 10:00", pick: { depart: "a", return: "b", seller: "가", price: 400000, checked_at: row.at, checkout_verified: true } };
  assert.equal(aiPick(ai, panel, "나고야 왕복").state, "fresh");
  assert.equal(aiPick({ ...ai, data_at: "2027-01-04 10:00" }, panel, "나고야 왕복").state, "old");
  assert.equal(aiPick({ ...ai, pick: { ...ai.pick, price: 390000 } }, panel, "나고야 왕복").state, "old");
  assert.equal(aiPick(null, panel, "나고야 왕복").state, "none");
});
