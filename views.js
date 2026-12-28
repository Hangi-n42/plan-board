import { latestOnly, shownPlans, bestSeller, calendar, dateLabel, daysBetween, isDate, manwon, priceLevel, today, byFreshness, flightInfo, seenSource, siteOffers, byDeparture, splitWatch, topLines } from "./logic.js";
import { brand } from "./brands.js";
import { cardRows } from "./cards.js";
import { compare } from "./compare.js";
import { food } from "./food.js";
import { history } from "./history.js";
import { home, preview } from "./home.js";
import { journal } from "./journal.js";
import { money } from "./money.js";
import { plan } from "./plan.js";
import { bar, check, dateCompare, decision, recommend, flows, facts, freshness, ways } from "./shared.js";
import { stay } from "./stay.js";
import { $, external, h, icon, isApple, link, s, segments, title, won, bagTag, tag, tagLegend, timeText, change } from "./ui.js";

// ---------- 더보기 ----------

const row = (href, name, text, sub) => h("a", { href }, icon(name), h("span", {}, text, h("small", {}, sub)), icon("chevron-right"));

function more(app, root) {
  const edit = app.canEdit;
  root.replaceChildren(h("div", { className: "page bands more-page" }, h("h1", {}, "더보기"),
    h("section", {}, title("여행 중에"), h("div", { className: "menu" },
      row("#/cards", "message", "점원에게 보여 줄 일본어", "누르면 크게 나와요"),
      row("#/money", "wallet", "쓴 돈과 예산", edit ? "적고, 나누고, 남은 돈 보기" : "고치기를 켠 사람만 볼 수 있어요"),
      row("#/journal", "camera", "여행 기록", "하루에 사진과 한 줄"),
      row("#/today", "map-pin", "여행 중 화면 미리 보기", "여행 날 첫 화면이 이렇게 바뀌어요"))),
    h("section", {}, title("고르고 비교하기"), h("div", { className: "menu" },
      row("#/food", "utensils", "식당 고르기", "끼니마다 후보를 보고 투표하기"),
      shownPlans(app.trip).length > 1 && row("#/compare", "list-checks", "일정 비교", shownPlans(app.trip).map((p) => p.name.replace(/\s*\(.*\)$/, "")).join(", ")))),
    h("section", {}, title("자료와 설정"), h("div", { className: "menu" },
      row("#/docs", "book-open", "문서", "일정표, 비용 계산, 조사 자료"),
      edit && row("#/history", "history", "변경 기록", "누가 바꿨는지 보고 되돌리기"),
      h("button", { onclick: app.settings }, icon("settings"), h("span", {}, "공유와 설정", h("small", {}, edit ? "링크 보내기, 친구 초대, 홈 화면에 추가" : "링크 보내기, 고치기 켜기, 홈 화면에 추가")), icon("chevron-right"))))));
}

function cards(app, root) {
  const groups = app.extras.phrases ?? [];
  root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "점원에게 보여 줄 일본어"),
    h("p", { className: "muted" }, groups.length ? "누르면 크게 나와요. 화면을 그대로 보여 주세요. 인터넷이 없어도 열려요." : "카드를 불러오는 중이에요."),
    h("div", { className: "card-groups" }, groups.map((g) => h("section", {}, title(g.group), cardRows(g.cards))))));
}

// ---------- 할 일 ----------

function todo(app, root) {
  const { trip } = app;
  const add = (list, text) => app.canEdit && h("button", { className: "add", onclick: () => app.edit({ list }, null) }, icon("plus"), text);
  const undone = trip.decisions.filter((d) => !d.done), packed = trip.packing.filter((x) => x.done).length;
  const live = trip.bookings.filter((b) => b.status !== "취소"), booked = live.filter((b) => b.status === "예약함").length;
  const head = (name, n, all) => h("div", { className: "section-title" }, h("h2", {}, name), all > 0 && h("span", { className: "tally" }, `${n}/${all}`, bar(n, all)));
  const next = { "예약 전": "예약함", "예약함": "예약 전" };
  root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "준비"),
    h("div", { className: "two todo" },
      h("div", {},
        h("section", {}, head("정할 것", trip.decisions.length - undone.length, trip.decisions.length),
          h("ul", { className: "rows" }, trip.decisions.map((d) => decision(app, d))), add("decisions", "정할 것 추가")),
        h("section", {}, head("예약", booked, live.length),
          h("ul", { className: "rows" }, trip.bookings.map((b) => h("li", { className: b.status === "취소" ? "done" : "" },
            h("button", { onclick: () => app.edit({ list: "bookings" }, b) }, h("span", {}, b.text, (b.due || b.note) && h("small", {}, [isDate(b.due) ? `${dateLabel(b.due)}까지` : b.due, b.note].filter(Boolean).join(". ")))),
            h("button", { className: `status ${b.status === "예약함" ? "ok" : ""}`, disabled: !next[b.status] || !app.canEdit, "aria-label": `${b.text} ${b.status}, 눌러서 바꾸기`,
              onclick: () => app.quickSave({ action: "save", at: { list: "bookings" }, base: b, item: { ...b, status: next[b.status] } }, `${b.text} ${next[b.status]}`) },
              b.status === "예약함" && icon("check"), b.status)))), add("bookings", "예약 추가"))),
      h("div", {},
        h("section", {}, head("준비물", packed, trip.packing.length),
          h("ul", { className: "rows tight" }, trip.packing.map((x) => check(app, { list: "packing" }, x))), add("packing", "준비물 추가")),
        deadlines(app)))));
}

// 예약과 결정 마감일. 휴대폰 캘린더에 넣는 파일은 비공개 저장소가 만들어 준다.
function deadlines(app) {
  const list = (app.extras.deadlines ?? []).filter((d) => d.date >= today());
  if (!list.length) return null;
  const save = h("a", { className: "button", href: isApple() ? new URL("data/calendar.ics", location.href).href.replace(/^https?:/, "webcal:") : "data/calendar.ics" }, icon("calendar-days"), "폰 캘린더에 넣기");
  return h("section", {}, title("다가오는 날짜"),
    h("ul", { className: "rows" }, list.slice(0, 5).map((d) => h("li", { className: "plain" }, h("span", {}, d.title), h("b", {}, dateLabel(d.date))))),
    h("p", {}, save),
    h("p", { className: "muted" }, isApple() ? "구독하면 날짜가 바뀌어도 알아서 고쳐져요." : "내려받은 파일을 캘린더 앱으로 여세요. 날짜가 바뀌면 다시 받아야 해요."));
}

// ---------- 항공권 ----------

const PRICE_TABS = [["flight", "항공권"], ["stay", "숙소"]];
function price(app, root, arg) {
  const tabs = (now) => segments("무엇의 가격", PRICE_TABS, now, (id) => app.go("price", id === "stay" ? "stay" : ""));
  const head = (now) => h("div", { className: "page-head" }, h("h1", {}, "가격"), tabs(now));
  if (arg === "stay") return root.replaceChildren(h("div", { className: "page" }, head("stay"), stay(app, facts(app)), freshness(app)));
  const { ui, extras } = app;
  const f = facts(app), w = extras.config?.window ?? extras.panel?.window;
  if (!w) return root.replaceChildren(h("div", { className: "page" }, head("flight"), h("p", {}, app.extrasReady ? "가격 자료가 아직 없어요." : "가격을 불러오는 중이에요.")));
  const inWindow = (t) => t.depart >= w.start && t.return <= w.end;
  const panel = (extras.panel?.routes ?? []).map((r) => ({ id: r.code, name: r.name, cells: Object.fromEntries(
    Object.entries(r.trips).filter(([, t]) => inWindow(t) && bestSeller(t)).map(([k, t]) => [k, { depart: t.depart, return: t.return, price: bestSeller(t).price, trip: t }])) }));
  const hasPanel = panel.some((r) => Object.keys(r.cells).length);
  const basis = "all";
  const routes = basis === "time" ? panel.filter((r) => Object.keys(r.cells).length)
    : Object.entries(f.fares).map(([name, cells]) => ({ id: name, name, cells: Object.fromEntries(Object.entries(cells).filter(([, t]) => inWindow(t))) }));
  const r = routes.find((x) => x.id === ui.route) ?? routes[0];
  const has = (n) => Object.values(r?.cells ?? {}).some((t) => daysBetween(t.depart, t.return) === n);
  const nights = has(ui.nights) ? ui.nights : w.nights.find(has) ?? w.nights[0];
  const cells = r ? calendar(w, nights, r.cells) : [];
  const all = cells.filter((c) => c.price).map((c) => c.price);
  // 4박5일에서 출발 시각을 모르는 값은 '최저'로 치지 않고 '시각?'을 붙인다.
  const unsure = (c) => basis === "all" && nights === 4 && !/\d{1,2}:\d{2}|오전|아침/.test(c.source ?? "");
  const sure = cells.filter((c) => c.price && !unsure(c)).map((c) => c.price);
  const low = Math.min(...(sure.length ? sure : all));
  const sel = cells.find((c) => c.date === ui.date && c.price) ?? cells.find((c) => c.price === low && (!sure.length || !unsure(c))) ?? cells.find((c) => c.price);
  const set = (change) => { Object.assign(ui, change); app.render(); };

  // 넓은 화면에서는 총비용 비교가 왼쪽 두 열의 아래를 채운다.
  const after = () => h("div", { className: "ways-box" }, ways(app, f, sel));

  root.replaceChildren(h("div", { className: "page wide" }, head("flight"),
    h("div", { className: "controls" },
      routes.length > 1 && segments("노선", routes.map((x) => [x.id, x.name]), r.id, (v) => set({ route: v })),
      w.nights.length > 1 && segments("박수", w.nights.map((n) => [n, `${n}박 ${n + 1}일`]), nights, (v) => set({ nights: v, date: "" }))),
    r && recommend(app, `${r.name.split("-").at(-1).replace(" 왕복", "")} 왕복`, (date) => set({ date })),
    tagLegend(),
    r && dateCompare(app, `${r.name.split("-").at(-1).replace(" 왕복", "")} 왕복`, (date) => set({ date })),
    flows(app, nights),
    !r || !all.length ? h("p", { className: "blank" }, "이 조건으로 기록된 가격이 없어요.") : h("div", { className: "board" },
      h("div", { className: "stack-col" },
      h("section", {}, title("출발일별 1인 왕복 가격"),
        h("div", { className: "cal" }, [..."일월화수목금토"].map((d) => h("b", {}, d)),
          cells.map((c) => c.price
            ? h("button", { id: `c-${c.date}`, className: `cell ${priceLevel(c.price, all)}`, "aria-pressed": String(c === sel), "aria-label": `${dateLabel(c.date)} 출발 ${won(c.price)}${c.verified ? " 결제 화면에서 확인" : ""}`, onclick: () => set({ date: c.date }) },
              h("span", {}, Number(c.date.slice(8))), h("strong", {}, manwon(c.price)), c.price === low && !unsure(c) && h("em", {}, "최저"), c.verified && h("small", {}, tag("paid")), unsure(c) && h("small", {}, tag("noTime")))
            : h("div", { className: `cell none ${c.inside ? "" : "out"}` }, h("span", {}, Number(c.date.slice(8))), c.fits && h("small", {}, "기록 없음")))),
        h("p", { className: "legend" }, h("i", { className: "low" }), "싼 편", h("i", { className: "mid" }), "중간", h("i", { className: "high" }), "비싼 편"),
        ),
      sel && departures(app, r, sel)),
      detail(app, f, r, sel, basis), after()),
    (!r || !all.length) && after(),
    freshness(app)));
}

// 구글 항공권을 같은 노선과 날짜로 연다.
const AIRPORTS = { 김해: "PUS", 나고야: "NGO", 오사카: "KIX" };
function googleFlights(route, c) {
  const [from, to] = route.split("-").map((x) => AIRPORTS[x]);
  const q = from && to ? `&q=${encodeURIComponent(`Flights to ${to} from ${from} on ${c.depart} through ${c.return}`)}` : "";
  return `https://www.google.com/travel/flights?hl=ko&curr=KRW${q}`;
}

// 값을 자동으로 모으지 않는 곳을 같은 노선과 날짜로 연다. 왕복 노선만.
function otherSearches(route, c) {
  const [from, to] = route.split("-").map((x) => AIRPORTS[x]);
  if (!from || !to) return [];
  const d = (s) => s.replaceAll("-", "");
  return [
    ["네이버 항공권", `https://flight.naver.com/flights/international/${from}-${to}-${d(c.depart)}/${to}-${from}-${d(c.return)}?adult=1&fareType=Y`],
    ["스카이스캐너", `https://www.skyscanner.co.kr/transport/flights/${from.toLowerCase()}/${to.toLowerCase()}/${d(c.depart).slice(2)}/${d(c.return).slice(2)}/?adultsv2=1&preferdirects=true`],
    ["카약", `https://www.kayak.co.kr/flights/${from}-${to}/${c.depart}/${c.return}?fs=stops=0`],
  ];
}

// 지금 후보가 아닌 박수로 남아 있는 같은 도시의 가격 기록.
function pastRecord(app, w, route) {
  const city = route.replace(/^김해-| 왕복$/g, "");
  const trips = Object.values((app.extras.panel?.routes ?? []).find((x) => x.name === `${city} 왕복`)?.trips ?? {})
    .filter((t) => !w.nights.includes(daysBetween(t.depart, t.return)) && daysBetween(t.depart, t.return) !== 4 && t.history?.length > 1);
  if (!trips.length) return null;
  const n = daysBetween(trips[0].depart, trips[0].return);
  const label = `${trips.map((t) => `${dateLabel(t.depart)}~${dateLabel(t.return)}`).join(", ")} (${n}박 ${n + 1}일)`;
  return { label, ...splitWatch(trips.flatMap((t) => t.history)) };
}

// 직접 본 값은 원본 저장소의 Actions에서 올린다. 권한이 있는 사람에게만 보인다.
const ADD_PRICE = "https://github.com/Hangi-n42/japan-trip-2027/actions/workflows/add-price.yml";
function addPrice(app) {
  if (!app.canEdit) return null;
  const a = external(ADD_PRICE, "직접 본 값 넣기", icon("external-link"));
  a.className = "button";
  return a;
}

function detail(app, f, r, c, basis) {
  // 탑승권·시간 그래프 상자와 사이트 비교 상자로 나눈다.
  const box = (first, ...second) => h("div", { className: "detail" }, h("section", {}, first), h("section", {}, second));
  // 고른 날짜를 탑승권 모양으로 보여 준다.
  const plain = basis === "all" ? r.name : r.name.endsWith(" 왕복") ? `김해-${r.name.replace(" 왕복", "")}` : "";
  const [from, to] = plain.split("-").map((x) => AIRPORTS[x]);
  const head = [h("div", { className: "pass" },
    h("div", {}, h("p", {}, r.name), from && to && h("p", { className: "leg" }, `${from} ⇄ ${to}`),
      h("h2", {}, `${dateLabel(c.depart)} 출발, ${dateLabel(c.return)} 귀국`)),
    h("div", { className: "stub" }, h("p", { className: c.verified ? "kind-tag checked" : "kind-tag" }, c.verified ? tag("paid", "결제 확인") : tag("list", "목록가")),
      h("p", { className: "big" }, won(c.price)), h("p", {}, `1인 왕복 · 두 사람 ${won(c.price * 2)}`), c.verified && c.deal && h("p", {}, `조건부 할인: ${c.deal}`)))];
  const search = external(/^https:\/\/www\.google\.com\//.test(c.trip?.google_url) ? c.trip.google_url : googleFlights(r.name, c), "구글 항공권에서 다시 보기", icon("external-link"));
  search.prepend(brand("구글").firstChild);
  search.className = "button";
  const searches = otherSearches(plain, c).map(([name, url]) => {
    const a = external(url, `${name}에서 보기`, icon("external-link"));
    a.prepend(brand(name).firstChild);
    a.className = "button";
    return a;
  });
  const trip = c.trip;
  // 그날 가격을 본 곳을 모두 모은다. '시간대 무관'에는 판매처 비교 값도 함께 넣는다.
  const key = `${c.depart}~${c.return}`;
  const panelRoute = basis === "all" && (app.extras.panel?.routes ?? []).find((x) => x.name === `${r.name.split("-").at(-1)} 왕복`);
  const sellers = basis === "time" ? trip.sellers : panelRoute?.trips[key]?.sellers ?? [];
  const sites = basis === "time" ? [] : siteOffers(app.extras.fares, r.name, c.depart, c.return);
  // 같은 곳은 더 최근 날짜의 값, 같은 날이면 싼 값 하나만 남긴다.
  const bySite = new Map();
  for (const x of [...sellers, ...sites]) {
    const old = bySite.get(x.seller), day = x.at.slice(0, 10);
    if (!old || day > old.at.slice(0, 10) || (day === old.at.slice(0, 10) && x.price < old.price)) bySite.set(x.seller, x);
  }
  const list = [...bySite.values()];
  // 큰 글씨의 가격이 어디서 본 어느 편인지
  const seen = basis === "all" ? seenSource(c.source) : null;
  const top = basis === "all" ? { seller: seen.site, out: seen.out, back: c.back ?? "", at: c.at } : bestSeller(trip);
  const leg = (label, text) => { const x = flightInfo(text); return h("div", {}, h("dt", {}, label), h("dd", {}, h("b", {}, timeText(x.time)), h("span", {}, brand(x.airline)))); };
  head[0].append(h("dl", { className: "legs" }, leg("가는 편", top.out), leg("오는 편", top.back),
    h("div", {}, h("dt", {}, "확인한 곳"), h("dd", {}, h("b", {}, brand(top.seller)), h("span", {}, `${dateLabel(top.at.slice(0, 10))} ${top.at.slice(11, 16)}`)))));
  const history = (basis === "time" ? trip : panelRoute?.trips[key])?.history;
  return box([head, priceGraph(app, history, pastRecord(app, app.extras.config.window, r.name))], list.length > 0 && compareSites(list, (basis === "time" ? trip : panelRoute?.trips[key]) || {}),
    h("div", { className: "searches" }, search, searches, addPrice(app)));
}

// 그 날짜를 본 모든 값. 판매처 비교 값과 시간대 무관 기록을 함께 본다.
function dayOffers(app, r, c) {
  const city = r.name.endsWith(" 왕복") ? r.name.replace(" 왕복", "") : r.name.startsWith("김해-") ? r.name.slice(3) : "";
  const key = `${c.depart}~${c.return}`;
  const sellers = city ? (app.extras.panel?.routes ?? []).find((x) => x.name === `${city} 왕복`)?.trips[key]?.sellers ?? [] : c.trip?.sellers ?? [];
  return [...sellers, ...(city ? siteOffers(app.extras.fares, `김해-${city}`, c.depart, c.return) : [])];
}

// 오전 출발과 저녁 출발의 최저를 나란히.
function departures(app, r, c) {
  const list = dayOffers(app, r, c);
  if (!list.length) return null;
  const { am, pm, unknown, diff, impact } = byDeparture(list);
  if (!am || !pm) return null; // 비교할 두 시간대가 있을 때만 보인다.
  const four = daysBetween(c.depart, c.return) === 4;
  const side = (name, x, note) => {
    if (!x) return h("div", {}, h("p", {}, name), h("b", {}, "기록 없음"));
    const f = flightInfo(x.out);
    return h("div", { className: diff !== null && x.price === Math.min(am.price, pm.price) ? "cheap" : "" }, h("p", {}, name), h("b", {}, won(x.price)),
      h("small", {}, brand(x.seller), brand(f.airline), timeText(f.time)), h("small", {}, `${dateLabel(x.at.slice(0, 10))} ${x.at.slice(11, 16)} 확인 `, bagTag(x.baggage), tag(x.verified ? "paid" : "list")), note && h("em", {}, note));
  };
  const flags = [diff > 0 && `저녁이 ${won(diff)} 싸요`, diff < 0 && `오전이 ${won(-diff)} 싸요`].filter(Boolean);
  return h("section", { className: "departures", "aria-label": "출발 시간대별 최저가" },
    h("h3", {}, `${dateLabel(c.depart)}~${dateLabel(c.return)} 출발 시간대 비교`),
    h("div", { className: "sides" }, side("오전 출발", am), (pm || !four) && side(four ? "오후 출발" : "오후·저녁 출발", pm, impact),
      four && unknown && side("출발 시각 미확인", unknown, "오전인지 확인 필요")),
    h("ul", { className: "chips" }, flags.map((t) => h("li", {}, t))));
}

// 판정에 필요한 5일 가운데 며칠치가 모였는지 칸으로. 다 차면 판정을 글로 붙인다.
function records(t) {
  const label = t.days < 5 ? `${t.days}/5일` : t.verdict;
  return h("small", { className: "records", role: "img", "aria-label": `가격 기록 5일 중 ${Math.min(t.days, 5)}일, ${t.verdict}` },
    "기록", h("span", {}, [0, 1, 2, 3, 4].map((i) => h("i", { className: i < t.days ? "on" : "" }))), label);
}

// 사이트별 가격을 한 줄에 점 하나로. 채운 점은 수하물 포함, 빈 점은 미확인이나 미포함.
function compareSites(list, { unverified, trends }) {
  const newest = latestOnly(list), fresh = [...newest].sort((a, b) => a.price - b.price);
  const earlier = list.filter((x) => !newest.includes(x)).sort((a, b) => a.price - b.price);
  const prices = list.map((x) => x.price), lo = Math.min(...prices), hi = Math.max(...prices);
  const at = (p) => (hi === lo ? 50 : 4 + ((p - lo) / (hi - lo)) * 92);
  const best = fresh[0];
  const row = (x) => {
    const f = flightInfo(x.out);
    const bag = x.baggage === "포함" ? "full" : x.baggage === "일부 포함" ? "half" : "empty";
    return h("li", { className: x === best ? "best" : "" },
      h("span", { className: "site" }, brand(x.seller)),
      h("span", { className: "track", "aria-hidden": "true" }, h("i", { className: `dot ${bag}`, css: { left: `${at(x.price)}%` } })),
      h("b", {}, won(x.price), change(trends?.[x.seller], x)),
      h("small", {}, brand(f.airline), " ", timeText(f.time), ` · ${dateLabel(x.at.slice(0, 10))} ${x.at.slice(11, 16)} `,
        bagTag(x.baggage), tag(x.verified ? "paid" : "list"), tag(/자동/.test(x.how ?? "") ? "auto" : "manual"),
        earlier.includes(x) && h("em", { className: "old" }, /자동/.test(x.how ?? "") ? "이번 수집에 없었음" : "직접 본 값이라 자동 갱신 안 됨")),
      trends?.[x.seller] && records(trends[x.seller]));
  };
  const group = (name, rows) => rows.length > 0 && [h("p", { className: "group" }, name), h("ul", { className: "dots" }, rows.map(row))];
  return h("div", { className: "compare" }, h("h3", {}, `사이트 ${list.length}곳 비교 (1인 왕복)`),
    h("p", { className: "axis" }, h("span", {}, `← ${manwon(lo)} 싼 쪽`), h("span", {}, `${manwon(hi)} →`)),
    group(`${fresh.length ? dateLabel(fresh[0].at.slice(0, 10)) : ""}에 새로 본 값`, fresh),
    group("그 전에 본 값 (새로 갱신 안 됨)", earlier),
    unverified?.length > 0 && [h("p", { className: "group" }, "결제 화면에서 확인 안 됨 (최저가에서 제외)"),
      h("ul", { className: "unverified" }, unverified.map((x) => h("li", {}, brand(x.seller), ` ${won(x.price)} · ${dateLabel(x.at.slice(0, 10))} ${x.at.slice(11, 16)}에 본 값`)))],
    h("p", { className: "legend" }, h("i", { className: "dot full" }), tag("bagYes"), h("i", { className: "dot half" }), tag("bagHalf"), h("i", { className: "dot empty" }), tag("bagUnknown"), tag("bagNo")));
}

// 지금 싼 항공편 5개를 확인한 시각(시간 단위)마다 점으로 찍고 선으로 잇는다. 한 번만 본 것은 점 하나.
// 지난 기록은 같은 시간축의 앞쪽에 음영과 점선으로 붙인다. 여행 날짜가 달라 지금 선과 잇지 않고, 직접 조회와 자동 감시도 섞지 않는다.
function priceGraph(app, history, past) {
  const staleDays = app.extras.panel?.stale_days;
  const mode = past && past[app.ui.past]?.length ? app.ui.past : "off"; // 지난 기록은 고르기 전에는 숨긴다.
  const now = topLines(history, { staleDays });
  const old = mode === "off" ? { hours: [], lines: [] } : topLines(past[mode], { staleDays, hours: 500 });
  const hours = [...new Set([...old.hours, ...now.hours])].sort();
  const toggle = past && segments("지난 기록", [["direct", "과거: 직접 본 값"], ["watch", "과거: 자동 기록"], ["off", "과거 숨김"]], mode,
    (v) => { app.ui.past = v; app.render(); });
  if (!hours.length) return toggle && h("div", { className: "trend hourly" }, toggle);
  // 같은 판매처는 같은 색. 지난 기록에만 있는 판매처는 남는 색을 쓴다.
  const colors = new Map(now.lines.map((l, k) => [l.seller, k]));
  let next = 5;
  for (const l of old.lines) if (!colors.has(l.seller)) colors.set(l.seller, next++);

  const W = Math.max(300, Math.min(($("main").clientWidth || 390) - 40, 480)), H = 260, L = 46, R = 22, T = 18, B = 34;
  const all = [...old.lines, ...now.lines];
  const prices = all.flatMap((l) => hours.map((at) => l.points.get(at)).filter(Boolean));
  const lo = Math.floor(Math.min(...prices) / 10000) * 10000, hi = Math.max(Math.ceil(Math.max(...prices) / 10000) * 10000, lo + 20000);
  // 가로축은 실제 시간에 비례한다. 기록이 없는 기간은 빈 채로 남는다.
  const time = (at) => Date.parse(`${at.slice(0, 10)}T${at.slice(11, 13) || "00"}:00:00+09:00`);
  const t0 = time(hours[0]), t1 = time(hours.at(-1));
  const x = (t) => (t1 === t0 ? (L + W - R) / 2 : L + 10 + ((t - t0) / (t1 - t0)) * (W - L - R - 20));
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const label = (tx, ty, anchor, text) => { const e = s("text", { x: tx, y: ty, "text-anchor": anchor }); e.textContent = text; return e; };
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `싼 항공편의 시간별 가격${old.lines.length ? `. 음영은 ${past.label} 지난 기록` : ""}` });
  if (old.hours.length) {
    const from = x(time(old.hours[0])) - 6, to = x(time(old.hours.at(-1))) + 6;
    svg.append(s("rect", { x: from, y: T - 8, width: to - from, height: H - T - B + 16, class: "old-area" }), label(from + 4, T - 10, "start", "지난 기록"));
  }
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4;
    svg.append(s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "grid" }), label(L - 6, y(v) + 4, "end", manwon(v)));
  }
  // 날짜 눈금. 겹치지 않게 일부만 쓴다.
  if (t1 - t0 < 36 * 36e5) {
    const step = Math.ceil(hours.length / 5);
    hours.forEach((at, i) => (hours.length - 1 - i) % step === 0 && svg.append(label(x(time(at)), H - 10, "middle", `${Number(at.slice(8, 10))}일 ${Number(at.slice(11, 13))}시`)));
  } else {
    const days = [];
    for (let t = time(`${hours[0].slice(0, 10)} 00`) + 864e5; t <= t1; t += 864e5) days.push(t);
    const step = Math.ceil(days.length / Math.floor((W - L - R) / 44));
    days.forEach((t, i) => (days.length - 1 - i) % step === 0 && svg.append(label(x(t), H - 10, "middle", new Date(t + 9 * 36e5).toISOString().slice(5, 10).replace("-", "/"))));
  }
  const draw = (lines, past) => [...lines].reverse().forEach((l) => {
    const k = colors.get(l.seller);
    const points = hours.filter((at) => l.points.has(at)).map((at) => [x(time(at)), y(l.points.get(at)), at, l.points.get(at)]);
    if (points.length > 1) svg.append(s("polyline", { points: points.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" "), class: `series n${k}${past ? " old" : ""}` }));
    for (const [cx, cy, at, price] of points) {
      const tip = s("title", {}); tip.textContent = `${past ? "지난 기록 " : ""}${l.seller} ${won(price)} (${at.slice(5)}시 확인)`;
      const dot = s("circle", { cx, cy, r: past || points.length > 20 ? 2.5 : 4.5, class: `mark n${k}` }); dot.append(tip); svg.append(dot);
    }
  });
  draw(old.lines, true);
  draw(now.lines, false);
  const keys = (lines) => h("ol", { className: "keys" }, lines.map((l) => h("li", {}, h("i", { className: `n${colors.get(l.seller)}` }),
    h("span", { className: "flight" }, brand(l.seller), brand(l.airline), timeText(l.time)), h("b", {}, won(l.price)))));
  return h("div", { className: "trend hourly" }, h("h3", {}, `싼 항공편 ${now.lines.length}개의 가격 변화 (1인)`), toggle, svg,
    keys(now.lines),
    old.lines.length > 0 && [h("p", { className: "group" }, `음영·점선: 지난 안 ${past.label}. 지금 날짜와 바로 비교하지 마세요`), keys(old.lines),
      h("p", { className: "muted" }, mode === "watch" ? "자동 감시는 달러 표시를 환산한 값이에요. 일부는 카드 할인가" : "일부 값은 카드 할인 적용가예요")],
    h("p", { className: "muted" }, "가로축은 확인한 시각. 점 하나는 한 번만 본 값"));
}

// ---------- 문서 ----------

let docId = 0;
async function load(app, box, make) {
  const id = ++docId;
  box.replaceChildren(h("div", { className: "skeleton", role: "status", "aria-label": "불러오는 중" }, h("i"), h("i"), h("i")));
  try {
    const nodes = await make();
    if (id === docId) box.replaceChildren(...nodes.filter(Boolean));
  } catch (e) {
    if (id === docId) box.replaceChildren(h("p", { role: "alert" }, app.explain(e)), h("button", { onclick: () => { app.ui.docKey = ""; app.render(); } }, "다시 시도"));
  }
}

// 목록 순서이자 아이콘
const DOC_ICONS = [[/일정/, "calendar-days"], [/비용/, "wallet"], [/항공/, "plane"], [/준비|예약/, "backpack"], [/숙소/, "bed-double"], [/맛집/, "utensils"], [/교통/, "train-front"], [/결정/, "check"], [/./, "book-open"]];
const docKind = (path) => DOC_ICONS.findIndex(([re]) => re.test(docName(path)));
const docName = (path) => path.split("/").at(-1).replace(/\.md$/, "").replaceAll("_", " ");

function docs(app, root, path) {
  const key = path || "list";
  if (app.ui.docKey === key && root.dataset.view === `docs:${key}`) return; // 읽는 중에 새로고침돼도 다시 그리지 않는다
  app.ui.docKey = key;
  const box = h("div", {});
  root.replaceChildren(h("div", { className: `page ${path ? "reading" : ""}` },
    path ? h("a", { className: "back", href: "#/docs" }, icon("chevron-left"), "문서 목록") : h("h1", {}, "문서"), box));
  root.dataset.view = `docs:${key}`;
  if (path) {
    return load(app, box, async () => [article(app, await app.gh.rendered(path), path, app.canEdit ? [] : await app.gh.docs()),
      app.canEdit && h("p", { className: "doc-foot" }, external(`https://github.com/${app.me.repo}/blob/HEAD/${path.split("/").map(encodeURIComponent).join("/")}`, "깃허브에서 열기", icon("external-link")))]);
  }
  load(app, box, async () => {
    const all = (await app.gh.docs()).sort((a, b) => docKind(a) - docKind(b) || a.localeCompare(b, "ko"));
    const groups = [["지금 계획", all.filter((p) => p.split("/").length === 2)], ["조사 자료", all.filter((p) => p.split("/").length > 2)]];
    return groups.filter(([, list]) => list.length).map(([name, list]) => h("section", {}, title(name),
      name === "조사 자료" && h("p", { className: "muted" }, "예전 날짜로 조사한 자료예요. 가게와 장소는 참고하고, 가격과 시각은 다시 확인해 주세요."),
      h("div", { className: "doc-list" }, list.map((p) => h("a", { href: `#/docs/${encodeURIComponent(p)}` }, icon(DOC_ICONS[docKind(p)][1]), h("span", {}, docName(p)), icon("chevron-right"))))));
  });
}

// 깃허브가 안전하게 걸러 준 HTML만 넣는다. 스크립트 실행은 index.html의 보안 정책(CSP)이 한 번 더 막는다.
function article(app, html, from, published) {
  const el = h("article", { className: "doc" });
  el.innerHTML = html;
  el.querySelectorAll('[lang="mermaid"], .highlight-source-mermaid, section.js-render-needs-enrichment, .anchor').forEach((x) => x.remove());
  el.querySelectorAll("img").forEach((x) => { if (!/^https:\/\/live\.staticflickr\.com\//.test(x.src)) x.remove(); });
  el.querySelectorAll("details").forEach((x) => { if (x.textContent.trim() === x.querySelector("summary")?.textContent.trim()) x.remove(); }); // 그림만 있던 칸
  el.querySelectorAll("table").forEach((t) => { const box = h("div", { className: "scroll", tabIndex: 0 }); t.replaceWith(box); box.append(t); });
  el.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href");
    if (href.startsWith("#")) {
      a.addEventListener("click", (ev) => {
        ev.preventDefault();
        document.getElementById(`user-content-${decodeURIComponent(href.slice(1))}`)?.parentElement.scrollIntoView();
      });
      return;
    }
    if (!/^https?:/.test(href)) {
      const path = decodeURIComponent(new URL(href, `https://x/${encodeURI(from)}`).pathname.slice(1));
      if (!app.canEdit && !published.includes(path)) { a.replaceWith(...a.childNodes); return; } // 공개하지 않은 파일
      if (path.endsWith(".md")) { a.href = `#/docs/${encodeURIComponent(path)}`; return; }
      a.href = `https://github.com/${app.me.repo}/blob/HEAD/${path}`;
    }
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  });
  return el;
}

export const VIEWS = Object.fromEntries(Object.entries({ home, today: preview, cards, compare: (app, root) => compare(app, root, facts(app)), food, money, history, journal, more, plan, todo, price, docs }).map(([k, view]) => [k, (app, root, arg) => {
  if (k !== "docs") { root.dataset.view = k; docId++; }
  view(app, root, arg);
}]));
