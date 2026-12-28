// 여러 화면이 함께 쓰는 계산과 조각
import { brand } from "./brands.js";
import { priceFlow } from "./flow.js";
import {
  tripSignals, dateLabel, dayWeather, daysBetween, faresByRoute, withVerified, isDate, countdown, manwon, mapLinks, num, planCost, planDates, today, flightInfo, panelFares, lastChecked, openDates, compareDates, trendSummary } from "./logic.js";
import { bagTag, external, h, icon, link, tag, timeText, title, won } from "./ui.js";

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

// 목표 가격과 비교한 결과를 지금 고민하는 두 일정별로 보여 준다.
// 고른 박수의 일정 정보만 보인다.
export function signals(app, f, nights) {
  const { trip, extras, ui } = app, now = today();
  const due = trip.decisions.find((d) => !d.done && d.text.includes("항공권") && isDate(d.due))?.due;
  return (trip.targets ?? []).map((target) => {
    const found = tripSignals(target, { fares: extras.fares ?? [], panel: extras.panel, window: extras.config?.window, now }).filter((x) => x.kind.nights === nights);
    if (!found.length) return null;
    const open = (x) => {
      Object.assign(ui, { basis: x.best.basis, route: x.best.route, nights: x.kind.nights, date: x.best.depart });
      app.go("price");
    };
    const why = (x) => {
      const price = `${won(Math.abs(x.diff))} ${x.diff > 0 ? "비싸요" : "싸요"}`;
      if (x.state === "old") return "오래된 값이라 다시 확인해야 해요.";
      return x.diff === 0 ? "기준과 같아요." : `기준보다 ${price}.`;
    };
    const left = due && daysBetween(now, due);
    const tripOf = (o) => (extras.panel?.routes ?? []).find((r) => r.name.endsWith(" 왕복") && o.route.includes(r.name.replace(" 왕복", "")) || r.code === o.route)
      ?.trips[`${o.depart}~${o.return}`];
    // 항공편과 어디서 언제 본 값인지 한 줄로
    const where = (x) => {
      const f = flightInfo(x.best.out);
      return h("p", { className: "where" }, brand(f.airline), h("span", {}, timeText(f.time), " 출발"), brand(x.best.seller), `${dateLabel(x.best.at.slice(0, 10))} 확인`);
    };
    return h("section", { className: "signals" },
      title("지금 얼마에 살 수 있나", app.canEdit && h("button", { className: "ghost", onclick: () => app.edit({ list: "targets" }, target) }, "기준 바꾸기")),
      h("p", { className: "muted" }, `1인 왕복 가격이에요. 사기로 한 기준은 ${won(num(target.amount))} 이하.`,
        left >= 0 && (left <= 7 ? ` 항공권을 정하기로 한 날(${dateLabel(due)})이 ${left ? `${left}일 남았어요` : "오늘이에요"}.` : ` ${dateLabel(due)}까지 정하기로 했어요.`)),
      h("ul", {}, found.map((x) => h("li", {},
        h("div", {}, h("span", {}, x.kind.name), x.best && h("b", { className: `state ${x.state}` }, STATES[x.state])),
        x.best ? [h("button", { onclick: () => open(x) }, h("strong", {}, won(x.best.price)),
          h("span", {}, `${dateLabel(x.best.depart)}~${dateLabel(x.best.return)}`), icon("chevron-right")),
          h("p", { className: x.best.verified ? "kind-tag checked" : "kind-tag" }, x.best.verified ? tag("paid", "결제 확인") : tag("list", "목록가"), " ", bagTag(x.best.baggage)),
          where(x), x.best.deal && h("p", { className: "muted" }, `${x.best.deal}에도 살 수 있어요(해당 결제 수단만).`),
          h("p", { className: "muted" }, why(x), x.listed && ` 목록에는 ${won(x.listed.price)}(${x.listed.seller})도 있지만 확인 전이에요.`)]
          : h("p", {}, "출발 시각까지 확인한 가격이 아직 없어요.")))),
      (extras.panel?.routes ?? []).flatMap((r) => Object.values(r.trips)).filter((t) => daysBetween(t.depart, t.return) === nights).map((t) => priceFlow(t, now)));
  });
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
    ["구글 항공권 가격", "주기", now <= "2027-01-23" ? "2/22 출발은 하루 4번 (1:23·7:23·13:23·19:23 예약, 3~8시간 늦기도 함), 2/20 출발은 하루 1번. 다른 날짜는 갱신 안 함" : "2/22 출발 하루 4번, 2/20 출발 하루 1번", last.google],
    ["판매처별 가격", "주기", now <= "2027-01-03" ? "1/3까지 2/22 출발 하루 2번, 2/20 출발 하루 1번" : now <= "2027-01-23" ? "1/4~23은 쉼 (조회 한도)" : "2/22 출발만 하루 1번", last.sellers],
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
        r.prices.map((x, i) => h("td", { className: x.price < r.prices[1 - i].price ? "low" : "" }, won(x.price), h("small", {}, stamp(x)))))))));
}

// 가격 탭 맨 위 두세 줄. 문장은 모두 가격 자료에서 계산한다.
export function summary(app, route) {
  const open = openDates(app.trip), active = app.trip.plans?.find((p) => p.id === app.trip.activePlan);
  const dates = open.length ? open : active && planDates(active) ? [planDates(active)] : [];
  const panel = (app.extras.panel?.routes ?? []).find((r) => r.name === route);
  const ok = Number(app.trip.targets?.[0]?.amount);
  if (!panel || !dates.length || !ok) return null;
  const trips = dates.map((d) => panel.trips[`${d.start}~${d.end}`]);
  const buy = trips.map((t) => t?.google_range?.buy).find(Boolean) ?? ok;
  const list = trendSummary(trips, today(), { buy, ok, stale: app.extras.panel.stale_days ?? 3 });
  const name = (i) => `${dateLabel(dates[i].start)} 출발`;
  const change = (s) => (s.move === "down" ? `같은 판매처 ${s.count}곳에서 직전보다 ${won(-s.diff)} 내렸어요`
    : s.move === "up" ? `같은 판매처 ${s.count}곳에서 직전보다 ${won(s.diff)} 올랐어요`
    : s.move === "flat" ? `같은 판매처 ${s.count}곳에서 거의 그대로예요` : "변화를 말하기엔 기록이 부족해요");
  const priced = list.map((s, i) => ({ ...s, i })).filter((s) => s.price).sort((a, b) => a.price.price - b.price.price);
  const best = priced[0];
  let head = "최근 값이 없어 지금은 판단하지 않아요.";
  if (best) {
    const who = dates.length > 1 ? name(best.i) : "지금", check = best.price.verified ? "" : " 결제 화면에서 확인한 뒤";
    const fell = best.move === "down" ? "내려서 " : "";
    head = best.level === "buy" ? `${who}이 ${fell}${manwon(buy)} 원 이하예요.${check || " 지금"} 사세요.`
      : best.level === "ok" ? `${who}이 ${fell}사도 되는 가격(${manwon(ok)} 원 이하)이에요.${check ? " 사려면 결제 화면부터 확인하세요." : ""}`
      : `지켜보세요. 가장 싼 ${who}도 ${manwon(ok)} 원을 넘어요.`;
  }
  return h("section", { className: "trend-summary", "aria-label": "가격 추이 요약" },
    h("p", { className: "lead" }, head),
    h("ul", {}, list.map((s, i) => h("li", {}, h("b", {}, name(i)), " ",
      s.price ? `${won(s.price.price)} (${s.price.verified ? "결제 확인" : "목록가"}, ${dateLabel(s.price.at.slice(0, 10))}). ${change(s)}.` : "최근 3일 안에 본 값이 없어요."))));
}
