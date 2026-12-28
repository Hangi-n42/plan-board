// 여러 화면이 함께 쓰는 계산과 조각
import { brand } from "./brands.js";
import { priceFlow } from "./flow.js";
import {
  tripSignals, dateLabel, dayWeather, daysBetween, faresByRoute, withVerified, isDate, countdown, manwon, mapLinks, num, planCost, planDates, today, flightInfo, panelFares, lastChecked, openDates, compareDates, trendSummary, recommendDate, aiPick } from "./logic.js";
import { bagTag, external, h, icon, link, tag, timeText, title, won, change } from "./ui.js";

// ---------- 함께 쓰는 계산 ----------

export function facts(app) {
  const { trip, extras } = app;
  const plan = trip.plans.find((p) => p.id === trip.activePlan) ?? trip.plans[0];
  const rate = num(extras.rates.at(-1)?.krw_per_100jpy);
  const fares = withVerified(faresByRoute([...extras.fares, ...panelFares(extras.panel)]), extras.panel, today());
  const main = extras.options?.options?.[0]?.route ?? extras.config?.routes?.[0];
  const fareFor = (p, route = main) => {
    const d = planDates(p);
    return d ? fares[route]?.[`${d.start}~${d.end}`] : undefined;
  };
  const totalFor = (p) => {
    const fare = fareFor(p);
    return fare && rate ? { fare: fare.price, local: planCost(p) * rate / 100, sum: fare.price + planCost(p) * rate / 100 } : null;
  };
  const w = extras.config?.window;
  const inWindow = Object.values(fares[main] ?? {}).filter((f) => !w ||
    (f.depart >= w.start && f.return <= w.end && w.nights.includes(daysBetween(f.depart, f.return))));
  const lowest = inWindow.length ? inWindow.reduce((a, b) => (b.price < a.price ? b : a)) : null;
  return { plan, rate, fares, main, fareFor, totalFor, lowest };
}

export const STATES = { buy: "기준 이하", wait: "기준 초과", old: "다시 확인", none: "자료 없음" };

// 가격 흐름 그림. 고른 박수의 일정만.
export function flows(app, nights) {
  const charts = (app.extras.panel?.routes ?? []).flatMap((r) => Object.values(r.trips))
    .filter((t) => daysBetween(t.depart, t.return) === nights).map((t) => priceFlow(t, today())).filter(Boolean);
  return charts.length ? h("section", { className: "signals" }, title("가격 흐름"), charts) : null;
}

export const mapButtons = (item, places) => mapLinks(item, places).map(([text, url]) => {
  const a = external(url, icon("map-pin"), text);
  a.className = "button";
  return a;
});

export const bar = (n, all) => h("span", { className: "bar", "aria-hidden": "true" }, h("i", { css: { width: `${all ? (n / all) * 100 : 0}%` } }));


// trip 을 주면 그 날짜의 항공권으로, 없으면 지금 계획의 날짜로 견준다.
export function ways(app, f, trip) {
  const dates = trip ? { start: trip.depart, end: trip.return } : planDates(f.plan);
  const list = (app.extras.options?.options ?? []).map((o) => {
    const fare = trip ? f.fares[o.route]?.[`${trip.depart}~${trip.return}`] : f.fareFor(f.plan, o.route);
    const move = o.transport.reduce((sum, [, y]) => sum + y, 0);
    return fare && f.rate ? { name: o.name, door: o.door, fare: fare.price, move: move * f.rate / 100, sum: fare.price + move * f.rate / 100 } : null;
  }).filter(Boolean);
  if (!list.length) return h("section", {}, title("1인 총비용 비교"), h("p", { className: "blank" }, app.extrasReady ? "이 날짜로 비교할 가격이 아직 없어요." : "불러오는 중이에요."));
  const max = Math.max(...list.map((x) => x.sum));
  return h("section", {}, title("1인 총비용 비교", link("#/docs/docs%2F총비용_비교.md", "계산 보기")),
    h("p", { className: "muted" }, `항공권 + 현지 이동비. ${dateLabel(dates.start)}~${dateLabel(dates.end)} 일정 기준`),
    h("ul", { className: "ways" }, list.map((x) => h("li", {},
      h("div", {}, h("strong", {}, x.name), h("b", {}, `${manwon(x.sum)} 원`)),
      h("span", { className: "stack", "aria-hidden": "true" },
        h("i", { css: { width: `${(x.fare / max) * 100}%` } }), h("i", { className: "move", css: { width: `${(x.move / max) * 100}%` } })),
      h("small", {}, `항공 ${manwon(x.fare)} + 현지 이동 ${manwon(x.move)}. 공항에서 ${x.door}`)))));
}

export const degrees = (p) => `${Math.round(p.min)}°~${Math.round(p.max)}°`;
export const forecast = (day, extras) => dayWeather(day, { ...extras, now: today() });

// 하루의 기온과 옷차림. 평년값은 예보가 아니라고 꼭 적는다.
export function wear(day, extras) {
  const w = forecast(day, extras);
  if (!w) return null;
  const real = w.places.filter((p) => !p.normal);
  return h("div", { className: "wear" },
    h("p", {}, w.places.map((p) => h("span", {}, `${p.place} `, h("b", {}, degrees(p)), p.snow > 0 && ` 눈 ${p.snow}cm`, p.normal && real.length > 0 && " (평년값)"))),
    h("p", {}, w.clothes.join(", ")),
    h("small", {}, real.length ? `${dateLabel(real[0].at)}에 나온 예보${real.some((p) => p.old) ? ", 오래돼서 달라졌을 수 있어요" : ""}` : "예보가 아니라 2월 평년값이에요"));
}

export function decision(app, d) {
  const at = { list: "decisions" };
  return check(app, at, d, isDate(d.due) && !d.done && h("span", { className: `due ${daysBetween(today(), d.due) <= 7 ? "soon" : ""}` }, `${dateLabel(d.due)} ${countdown(d.due, today())}`));
}
export function check(app, at, x, extra) {
  return h("li", { className: x.done ? "done" : "" },
    h("label", { className: "tick" }, h("input", { type: "checkbox", checked: Boolean(x.done), disabled: !app.canEdit, "aria-label": `${x.text} 완료`, onchange: (ev) =>
      app.quickSave({ action: "save", at, base: x, item: { ...x, done: ev.target.checked } }, `${x.text} ${ev.target.checked ? "완료" : "완료 취소"}`) })),
    h("button", { onclick: () => app.edit(at, x) }, h("span", {}, x.text), extra));
}


const hue = (n) => (n < 0 ? "var(--way-x)" : `var(--way-${n % 5})`);

// 곳마다 노선 색을 하나씩 준다. 일정에 나오는 차례대로 정한다.
export function wayColors(plan, places) {
  const areas = [...new Set([...(places?.places ?? []).map((p) => p.area), ...plan.days.map((d) => d.stay)].filter(Boolean))], seen = [];
  const at = (area) => { if (area && !seen.includes(area)) seen.push(area); return seen.indexOf(area ?? ""); };
  const inText = (text) => areas.filter((a) => text.includes(a)).sort((a, b) => text.lastIndexOf(b) - text.lastIndexOf(a))[0] ?? "";
  const days = plan.days.map((d) => { const area = inText(d.title) || d.stay || seen.at(-1) || ""; return { area, color: hue(at(area)) }; });
  return { days, of: (area) => hue(area ? at(area) : -1), inText };
}

// 무엇이 얼마마다 바뀌고 마지막으로 언제 받았는지. 수집 예약은 japan-trip-2027 의 collect.yml.
export function freshness(app) {
  const { extras } = app, last = lastChecked(extras.panel, extras), now = today();
  const when = (at) => at ? `${dateLabel(at.slice(0, 10))}${at.length > 10 ? ` ${at.slice(11, 16)}` : ""}` : "기록 없음";
  const rows = [
    ["열어 둔 화면", "자동", "1분마다 새 자료 확인", extras.updated, "자료 올라온 때"],
    ["구글 항공권 가격", "주기", now <= "2027-01-05" ? "1/5까지 두 날짜 모두 하루 4번 (1:23·7:23·13:23·19:23 예약, 3~8시간 늦기도 함). 다른 날짜는 갱신 안 함" : now <= "2027-01-23" ? "1/6~23은 쉼 (조회 한도)" : "2/22 출발 하루 4번, 2/20 출발 하루 1번", last.google],
    ["판매처별 가격", "주기", now <= "2027-01-05" ? "1/5까지 2/22 출발 하루 4번, 2/20 출발 하루 2번" : now <= "2027-01-23" ? "1/6~23은 쉼 (조회 한도)" : "2/22 출발만 하루 1번", last.sellers],
    ["AI 추천", app.extras.ai?.by?.startsWith("gemini") ? "주기" : "수동", app.extras.ai?.by?.startsWith("gemini") ? "가격을 새로 받을 때마다" : "자동 실행을 아직 켜지 않았어요. 값이 바뀌면 추천은 내려가요", app.extras.ai?.at],
    ["결제 화면 확인", now <= "2027-01-05" ? "조건부" : "수동", now <= "2027-01-05" ? "1/5까지 매일 20:41 점검. 1인 40만 원 이하일 때만 결제 화면을 열어 봄 (확인용 PC가 켜져 있어야 함)" : "필요할 때 직접 확인", last.verified],
    ["환율", "주기", "하루 4번 받음 (기준값은 하루 한 번 바뀜)", last.rates],
    ["숙소 가격", "주기", "하루 1번", last.hotels],
    ["날씨 예보", "주기", now < "2027-01-29" ? "1월 말부터 (지금은 평년값)" : "하루 4번", ""],
  ];
  return h("section", { className: "fresh" }, title("언제 바뀌나"),
    h("ul", {}, rows.map(([name, kind, how, at, label]) => h("li", {},
      h("strong", {}, name), h("span", { className: `fresh-kind ${kind === "자동" ? "live" : ""}` }, kind), h("span", {}, how),
      h("small", {}, name === "날씨 예보" ? "" : `${label ?? "마지막"} ${when(at)}`)))),
    h("p", { className: "muted" }, "항공권·숙소는 실시간 시세가 아니에요. 사기 전에 판매처에서 다시 확인하세요."));
}

// 출발일 후보 두 개의 가격을 나란히. 고르면 아래 달력과 탑승권이 그 날짜가 된다.
export function dateCompare(app, route, pick) {
  const options = openDates(app.trip), panel = (app.extras.panel?.routes ?? []).find((r) => r.name === route);
  if (options.length !== 2 || !panel) return null;
  const trips = options.map((o) => panel.trips[`${o.start}~${o.end}`]);
  const { sides, rows } = compareDates(trips, today(), app.extras.panel.stale_days ?? 3);
  const name = (o) => `${dateLabel(o.start)} 출발`, stamp = (x) => `${Number(x.at.slice(5, 7))}/${Number(x.at.slice(8, 10))} ${x.at.slice(11, 16)}`;
  const cheaper = [0, 1].map((i) => rows.filter((r) => r.prices[i].price < r.prices[1 - i].price).length);
  const win = cheaper[0] === cheaper[1] ? null : cheaper[0] > cheaper[1] ? 0 : 1;
  const gaps = win === null ? [] : rows.map((r) => r.prices[1 - win].price - r.prices[win].price).filter((d) => d > 0).sort((a, b) => a - b);
  const price = (x, key) => x ? h("p", {}, tag(key), " ", h("b", {}, won(x.price)), h("small", {}, brand(x.seller), ` ${stamp(x)}`))
    : h("p", { className: "muted" }, tag(key), " 최근 값 없음");
  return h("section", { className: "date-compare" }, title("출발일 비교 (5박 6일, 1인 왕복)"),
    h("p", { className: "lead" }, rows.length === 0 ? "같은 판매처에서 두 날짜를 모두 본 최근 값이 아직 없어요."
      : win === null ? `같은 판매처 ${rows.length}곳에서는 우열이 갈려요.`
      : `${name(options[win])}이 더 싸요. 같은 판매처 ${rows.length}곳 중 ${cheaper[win]}곳에서 ${won(gaps[0])}~${won(gaps.at(-1))} 차이.`),
    h("div", { className: "sides" }, options.map((o, i) => h("button", { onclick: () => pick(o.start) },
      h("strong", {}, `${dateLabel(o.start)}~${dateLabel(o.end)}`), price(sides[i].verified, "paid"), price(sides[i].listed, "list")))),
    rows.length > 0 && h("table", {},
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "판매처 (목록가)"), options.map((o) => h("th", { scope: "col" }, name(o))))),
      h("tbody", {}, rows.slice(0, 6).map((r) => h("tr", {}, h("th", { scope: "row" }, brand(r.seller)),
        r.prices.map((x, i) => h("td", { className: x.price < r.prices[1 - i].price ? "low" : "" }, won(x.price), change(trips[i]?.trends?.[r.seller], x), h("small", {}, stamp(x)))))))));
}

// 가격 탭 맨 위. AI 모델이 지금 자료를 읽고 쓴 추천이 있으면 그것을, 없으면 규칙으로 계산한 추천을 보인다.
export function recommend(app, route, pick) {
  const open = openDates(app.trip), active = app.trip.plans?.find((p) => p.id === app.trip.activePlan);
  const dates = open.length ? open : active && planDates(active) ? [planDates(active)] : [];
  const panel = (app.extras.panel?.routes ?? []).find((r) => r.name === route);
  const target = app.trip.targets?.[0], ok = Number(target?.amount);
  if (!panel || !dates.length || !ok) return null;
  const trips = dates.map((d) => panel.trips[`${d.start}~${d.end}`]), stale = app.extras.panel.stale_days ?? 3;
  const buy = trips.map((t) => t?.google_range?.buy).find(Boolean) ?? ok;
  const list = trendSummary(trips, today(), { buy, ok, stale });
  const best = recommendDate(list, dates.length === 2 ? compareDates(trips, today(), stale).rows : []);
  const name = (i) => `${dateLabel(dates[i].start)} 출발`;
  const stamp = (x) => `${Number(x.at.slice(5, 7))}/${Number(x.at.slice(8, 10))} ${x.at.slice(11, 16)}`;
  const moved = (s) => (s.move === "down" ? ["down", `▼ ${won(-s.diff)}`] : s.move === "up" ? ["up", `▲ ${won(s.diff)}`] : s.move === "flat" ? ["same", "– 그대로"] : ["same", "변동 기록 부족"]);
  const edit = app.canEdit && h("button", { className: "ghost", onclick: () => app.edit({ list: "targets" }, target) }, "기준 바꾸기");
  if (!best) return h("section", { className: "ai-pick" }, title("AI 추천", edit), h("p", { className: "lead" }, "최근 값이 없어 지금은 추천하지 않아요."));
  const ai = aiPick(app.extras.ai, app.extras.panel, route);
  const said = ai.state === "fresh" ? app.extras.ai : null;
  if (said) { const i = dates.findIndex((d) => d.start === said.pick.depart); if (i < 0) ai.state = "old"; else Object.assign(best, { i, price: ai.row }); }
  const use = said && ai.state === "fresh";
  const x = best.price, f = flightInfo(x.out), fell = best.move === "down" ? "값이 내렸어요. " : "";
  const verdict = best.level === "watch" ? `지켜보세요. ${manwon(ok)} 원을 넘어요.`
    : `${fell}${best.level === "buy" ? `${manwon(buy)} 원 이하, 살 때예요.` : `사도 되는 가격이에요(${manwon(ok)} 원 이하).`}${x.verified ? "" : " 결제 화면에서 먼저 확인하세요."}`;
  const heading = use ? "AI 추천" : "지금 추천 (자동 계산)";
  const DO = { buy: "사도 돼요.", check: "결제 화면에서 확인하고 사세요.", wait: "지금은 기다리세요." };
  return h("section", { className: `ai-pick ${best.level}`, "aria-label": heading },
    title(heading, edit),
    h("button", { className: "pick", onclick: () => pick(dates[best.i].start) },
      h("span", {}, `${name(best.i)} (${dateLabel(dates[best.i].start)}~${dateLabel(dates[best.i].end)})`),
      h("strong", {}, won(x.price)),
      h("span", {}, brand(x.seller), brand(f.airline), timeText(f.time), " ", tag(x.verified ? "paid" : "list", x.verified ? "결제 확인" : "목록가"), " ", bagTag(x.baggage), ` ${stamp(x)} 확인`)),
    h("p", { className: "lead" }, use ? DO[said.action] : verdict),
    use && h("p", {}, said.reason),
    use ? h("p", { className: "muted" }, `${said.by}, ${stamp(said)} 작성. 이유 글은 AI가 쓴 것이라 틀릴 수 있어요. 가격과 판매처는 수집한 자료 그대로예요.`)
      : ai.state === "old" ? h("p", { className: "muted" }, "이전 AI 추천은 그 뒤 값이 바뀌어 내렸어요. 지금은 규칙으로 계산한 결과예요.") : h("p", { className: "muted" }, "AI 추천은 아직 없어요."),
    x.deal && h("p", { className: "muted" }, `${x.deal}에도 살 수 있어요(해당 결제 수단만).`),
    h("ul", { className: "moves" }, list.map((s, i) => { const [kind, text] = moved(s);
      return h("li", {}, h("b", {}, name(i)), " ", s.price ? won(s.price.price) : "최근 값 없음", " ", h("span", { className: `chg ${kind}` }, text)); })),
    h("p", { className: "muted" }, `화살표는 같은 판매처의 직전 값과 비교한 가운데값이에요.`));
}
