import {
  bestSeller, buySignals, byTime, cardsFor, clock, dayRoutes, dayState, dayWeather, duration, isMove, mapLinks, calendar, countdown, dateLabel, dayCost, daysBetween, faresByRoute, isDate, kindOf,
  lowHistory, manwon, num, photosForDays, planCost, planDates, priceLevel, today,
} from "./logic.js";
import { cardRows } from "./cards.js";
import { journal } from "./journal.js";
import { compare } from "./compare.js";
import { food, planB } from "./food.js";
import { checkPlan, LEVELS } from "./check.js";
import { history } from "./history.js";
import { budget, left, money } from "./money.js";
import { $, external, h, icon, isApple, link, photo, s, segments, title, won, yen } from "./ui.js";

// ---------- 함께 쓰는 계산 ----------

function facts(app) {
  const { trip, extras } = app;
  const plan = trip.plans.find((p) => p.id === trip.activePlan) ?? trip.plans[0];
  const rate = num(extras.rates.at(-1)?.krw_per_100jpy);
  const fares = faresByRoute(extras.fares);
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

// ---------- 홈 ----------

function home(app, root) {
  const { trip, extras } = app;
  const f = facts(app);
  if (!f.plan) return root.replaceChildren(h("section", { className: "page" }, h("p", {}, app.loaded ? "아직 일정이 없어요. 일정 초안이 올라오면 여기에 나와요." : "불러오는 중이에요.")));
  const dates = planDates(f.plan), now = today();
  const places = [...new Set(f.plan.days.map((d) => d.stay).filter(Boolean))];
  const photos = photosForDays(f.plan.days, extras.photos);
  if (f.plan.days.some((d) => d.date === now)) {
    return root.replaceChildren(...onTrip(app, f.plan, clock()), h("div", { className: "page" }, strip(f.plan, photos), weather(f.plan, extras)));
  }
  const total = f.totalFor(f.plan);
  const left = trip.decisions.filter((d) => !d.done);
  const booked = trip.bookings.filter((b) => b.status !== "취소");

  root.replaceChildren(
    h("section", { className: "hero" }, photo(extras.hero, "cover"),
      h("div", { className: "hero-text" },
        dates && h("p", { className: "count" }, countdown(dates.start, now)),
        h("h1", {}, places.join(", ") || f.plan.name),
        dates && h("p", { className: "when" }, `${dateLabel(dates.start)}부터 ${dateLabel(dates.end)}까지, ${daysBetween(dates.start, dates.end)}박 ${daysBetween(dates.start, dates.end) + 1}일`),
        h("a", { className: "button light", href: "#/plan" }, "일정 보기", icon("arrow-right"))),
      extras.hero && external(extras.hero.page, `사진 ${extras.hero.author}, ${extras.hero.license}`)),

    h("div", { className: "page" },
      h("section", { className: "figures", "aria-label": "한눈에 보기" },
        figure("1인 예상 비용", total && `${manwon(total.sum)} 원`, total ? `항공 ${manwon(total.fare)} + 현지 ${manwon(total.local)}` : "가격 자료 없음", "#/plan"),
        figure("항공권 최저가", f.lowest && won(f.lowest.price), f.lowest ? `${dateLabel(f.lowest.depart)}~${dateLabel(f.lowest.return)}, ${dateLabel(f.lowest.at)} 확인` : "가격 자료 없음", "#/price"),
        figure("남은 결정", `${left.length}개`, left[0]?.due ? `가장 빠른 기한 ${dateLabel(left.map((d) => d.due).filter(isDate).sort()[0])}` : "기한 없음", "#/todo"),
        figure("100엔", f.rate && `${f.rate.toFixed(1)}원`, extras.rates.length ? `${dateLabel(extras.rates.at(-1).date)} 기준` : "환율 자료 없음")),

      signals(app, f),
      strip(f.plan, photos),
      h("section", { className: "quick" }, h("a", { className: "button", href: "#/today" }, icon("map-pin"), "여행 중 화면 미리 보기"),
        trip.plans.length > 1 && h("a", { className: "button", href: "#/compare" }, icon("list-checks"), "일정 비교"),
        h("a", { className: "button", href: "#/food" }, icon("utensils"), "식당 고르기"),
        h("a", { className: "button", href: "#/cards" }, icon("message"), "점원에게 보여 줄 일본어")),

      h("div", { className: "two" },
        h("section", {}, title("먼저 정할 것", link("#/todo", "할 일 모두 보기")),
          left.length ? h("ul", { className: "rows" }, [...left].sort((a, b) => (a.due || "9") < (b.due || "9") ? -1 : 1).slice(0, 4).map((d) => decision(app, d)))
            : h("p", { className: "blank" }, "모두 정했어요."),
          h("p", { className: "progress-line" }, `예약 ${booked.filter((b) => b.status === "예약함").length}/${booked.length}개`, bar(booked.filter((b) => b.status === "예약함").length, booked.length))),
        ways(app, f)),
      weather(f.plan, extras)));
}

const STATES = { buy: "살 만함", wait: "더 기다리기", old: "다시 확인", none: "자료 없음" };
const BASES = { all: "모든 시간대 (저녁 출발 포함)", time: "아침 출발, 저녁 귀국" };

// 목표 가격과 비교한 결과를 시간대별로 보여 준다.
function signals(app, f) {
  const { trip, extras, ui } = app, now = today();
  const due = trip.decisions.find((d) => !d.done && d.text.includes("항공권") && isDate(d.due))?.due;
  return (trip.targets ?? []).map((target) => {
    const found = buySignals(target, { fares: f.fares, panel: extras.panel, window: extras.config?.window, now });
    if (!found.length) return null;
    const open = (x) => {
      Object.assign(ui, { basis: x.basis, route: x.best.route, nights: daysBetween(x.best.depart, x.best.return), date: x.best.depart });
      app.go("price");
    };
    const why = (x) => {
      const price = `${won(Math.abs(x.diff))} ${x.diff > 0 ? "비싸요" : "싸요"}`;
      if (x.state === "old") return `${dateLabel(x.best.at)}에 본 값이라 오래됐어요. 지금 가격을 다시 확인해야 판단할 수 있어요.`;
      if (x.state === "buy") return `기준보다 ${price}. 기준에 든 날짜는 ${x.under.length}개예요.`;
      return x.diff === 0 ? "기준과 같아요." : `기준보다 ${price}.`;
    };
    const left = due && daysBetween(now, due);
    return h("section", { className: "signals" },
      title("지금 사도 될까", app.canEdit && h("button", { className: "ghost", onclick: () => app.edit({ list: "targets" }, target) }, "기준 바꾸기")),
      h("p", {}, `${target.text} ${won(num(target.amount))} 이하면 사기로 했어요.`),
      h("ul", {}, found.map((x) => h("li", {},
        h("div", {}, h("b", { className: `state ${x.state}` }, STATES[x.state]), h("span", {}, BASES[x.basis])),
        x.best ? [h("button", { onclick: () => open(x) }, h("strong", {}, won(x.best.price)),
          h("span", {}, `${dateLabel(x.best.depart)}~${dateLabel(x.best.return)}`), icon("chevron-right")),
          h("p", {}, why(x)), h("small", {}, `${dateLabel(x.best.at)} ${x.best.source}에서 본 값`)]
          : h("p", {}, "아직 확인한 가격이 없어요.")))),
      h("p", { className: "muted" }, found.some((x) => x.state === "buy") && "본 뒤에 값이 바뀌었거나 자리가 없을 수 있어요. 결제 전에 지금 가격, 편 시각, 수하물을 꼭 다시 확인하세요. ",
        left >= 0 && (left <= 7 ? `항공권을 정하기로 한 날(${dateLabel(due)})이 ${left ? `${left}일 남았어요` : "오늘이에요"}.` : `항공권은 ${dateLabel(due)}까지 정하기로 했어요.`)));
  });
}

const strip = (p, photos) => h("section", {}, title("하루하루", link("#/plan", "전체 일정")),
  h("div", { className: "days-strip" }, p.days.map((d, i) => h("a", { className: "day-card", href: `#/plan/${d.id}` },
    photo(photos[d.id]),
    h("span", { className: "day-no" }, `${i + 1}일차 ${dateLabel(d.date)}`),
    h("strong", {}, d.title),
    h("small", {}, d.stay ? `${d.stay}에서 숙박` : "집으로")))));

// ---------- 여행 중 '오늘' ----------

const hhmm = (n) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const mapButtons = (item, places) => mapLinks(item, places).map(([text, url]) => {
  const a = external(url, icon("map-pin"), text);
  a.className = "button";
  return a;
});

function onTrip(app, p, { date, minute }) {
  const i = p.days.findIndex((d) => d.date === date), day = p.days[i], tomorrow = p.days[i + 1];
  const places = app.extras.places, s = dayState(day, minute);
  const line = (label, x) => h("div", { className: "now-item" }, h("p", {}, label),
    h("h2", {}, x.item.title), x.item.note && h("p", { className: "muted" }, x.item.note),
    h("div", { className: "map-links" }, mapButtons(x.item, places)), planB(x.item, date, app.extras));
  const rest = s.later.filter((x) => x !== s.ride && x !== s.next);
  // 지금과 다음 일정에서 쓸 만한 카드
  const soon = [...new Set([s.now, s.next, s.ride].flatMap((x) => (x ? cardsFor(x.item, app.extras.phrases) : [])))].slice(0, 5);
  const riding = s.now && isMove(s.now.item), purse = budget(app, date);
  return [
    h("section", { className: "today-head" }, photo(photosForDays(p.days, app.extras.photos)[day.id], "cover"),
      h("div", { className: "hero-text" }, h("p", { className: "when" }, `${i + 1}일차, ${dateLabel(day.date)} ${hhmm(minute)}`), h("h1", {}, day.title))),
    h("div", { className: "page now" },
      s.ride && h("section", { className: `ride ${s.ride.start - minute <= 15 ? "soon" : ""}` },
        h("p", {}, icon(kindOf(s.ride.item.title)), `${hhmm(s.ride.start)} 출발까지`),
        h("strong", {}, duration(s.ride.start - minute)),
        h("h2", {}, s.ride.item.title), s.ride.item.note && h("p", { className: "muted" }, s.ride.item.note),
        h("div", { className: "map-links" }, mapButtons(s.ride.item, places)), planB(s.ride.item, date, app.extras)),
      h("section", {},
        s.now ? line(riding && s.now.end !== null ? `이동 중, ${hhmm(s.now.end)} 도착까지 ${duration(s.now.end - minute)}` : `지금, ${hhmm(s.now.start)}부터`, s.now)
          : h("div", { className: "now-item" }, h("p", {}, "지금"), h("h2", {}, s.next ? "비어 있는 시간이에요" : "오늘 일정이 끝났어요")),
        s.next && s.next !== s.ride && line(`다음, ${hhmm(s.next.start)} (${duration(s.next.start - minute)} 뒤)`, s.next),
        !s.next && s.stay && line("오늘 밤", { item: s.stay })),
      app.canEdit && h("section", { className: "today-money" }, purse && left(purse), h("a", { className: "button", href: "#/money" }, icon("wallet"), "쓴 돈 적기")),
      soon.length > 0 && h("section", {}, title("보여 줄 일본어", link("#/cards", "모두 보기")), cardRows(soon)),
      h("section", {}, title("날씨와 옷차림"), wear(day, app.extras)),
      rest.length > 0 && h("section", {}, title("그다음 일정", link(`#/plan/${day.id}`, "하루 전체")),
        h("ul", { className: "rows" }, rest.map((x) => h("li", {}, h("button", { onclick: () => app.edit({ plan: p.id, day: day.id }, x.item) },
          h("span", {}, x.item.title), h("b", {}, hhmm(x.start))))))),
      !s.later.length && tomorrow && h("section", {}, title(`내일은 ${tomorrow.title}`, link(`#/plan/${tomorrow.id}`, "내일 일정")),
        h("ul", { className: "rows" }, byTime(tomorrow.items ?? []).slice(0, 3).map((x) => h("li", {}, h("button", { onclick: () => app.edit({ plan: p.id, day: tomorrow.id }, x) },
          h("span", {}, x.title), h("b", {}, (x.time || "").split("~")[0]))))))),
  ];
}

function cards(app, root) {
  const groups = app.extras.phrases ?? [];
  root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "점원에게 보여 줄 일본어"),
    h("p", { className: "muted" }, groups.length ? "누르면 크게 나와요. 화면을 그대로 보여 주세요. 인터넷이 없어도 열려요." : "카드를 불러오는 중이에요."),
    h("div", { className: "card-groups" }, groups.map((g) => h("section", {}, title(g.group), cardRows(g.cards))))));
}

// 여행 전에 날짜와 시각을 골라 미리 본다.
function preview(app, root) {
  const p = facts(app).plan, days = (p?.days ?? []).filter((d) => isDate(d.date));
  if (!days.length) return root.replaceChildren(h("div", { className: "page" }, h("p", {}, "날짜가 정해진 일정이 아직 없어요.")));
  const { ui } = app;
  if (!days.some((d) => d.date === ui.previewDate)) ui.previewDate = (days[1] ?? days[0]).date;
  ui.previewMinute ??= 500;
  const body = h("div", {});
  const draw = () => body.replaceChildren(...onTrip(app, p, { date: ui.previewDate, minute: ui.previewMinute }));
  const time = h("output", {}, hhmm(ui.previewMinute));
  draw();
  root.replaceChildren(h("div", { className: "preview" },
    h("p", {}, "미리 보기예요. 여행 날이 되면 첫 화면이 이렇게 바뀌어요."),
    h("select", { id: "preview-day", "aria-label": "날짜", onchange: (ev) => { ui.previewDate = ev.target.value; draw(); } },
      days.map((d) => h("option", { value: d.date, selected: d.date === ui.previewDate }, `${dateLabel(d.date)} ${d.title}`))),
    h("div", {}, h("input", { id: "preview-time", type: "range", min: 360, max: 1410, step: 10, value: ui.previewMinute, "aria-label": "시각",
      oninput: (ev) => { ui.previewMinute = Number(ev.target.value); time.textContent = hhmm(ui.previewMinute); draw(); } }), time)), body);
}

const figure = (label, value, sub, href) => h(href ? "a" : "div", { className: "figure", ...(href && { href }) },
  h("span", {}, label), h("strong", {}, value || "-"), h("small", {}, sub));

const bar = (n, all) => h("span", { className: "bar", "aria-hidden": "true" }, h("i", { css: { width: `${all ? (n / all) * 100 : 0}%` } }));

function ways(app, f) {
  const list = (app.extras.options?.options ?? []).map((o) => {
    const fare = f.fareFor(f.plan, o.route);
    const move = o.transport.reduce((sum, [, y]) => sum + y, 0);
    return fare && f.rate ? { name: o.name, door: o.door, fare: fare.price, move: move * f.rate / 100, sum: fare.price + move * f.rate / 100 } : null;
  }).filter(Boolean);
  if (!list.length) return h("section", {}, title("어떻게 갈까"), h("p", { className: "blank" }, app.extrasReady ? "이 날짜로 비교할 가격이 아직 없어요." : "불러오는 중이에요."));
  const max = Math.max(...list.map((x) => x.sum));
  return h("section", {}, title("어떻게 갈까", link("#/docs/docs%2F총비용_비교.md", "계산 보기")),
    h("ul", { className: "ways" }, list.map((x) => h("li", {},
      h("div", {}, h("strong", {}, x.name), h("b", {}, `${manwon(x.sum)} 원`)),
      h("span", { className: "stack", "aria-hidden": "true" },
        h("i", { css: { width: `${(x.fare / max) * 100}%` } }), h("i", { className: "move", css: { width: `${(x.move / max) * 100}%` } })),
      h("small", {}, `항공 ${manwon(x.fare)} + 현지 이동 ${manwon(x.move)}. 공항에서 ${x.door}`)))));
}

const degrees = (p) => `${Math.round(p.min)}°~${Math.round(p.max)}°`;
const forecast = (day, extras) => dayWeather(day, { ...extras, now: today() });

// 하루의 기온과 옷차림. 평년값은 예보가 아니라고 꼭 적는다.
function wear(day, extras) {
  const w = forecast(day, extras);
  if (!w) return null;
  const real = w.places.filter((p) => !p.normal);
  return h("div", { className: "wear" },
    h("p", {}, w.places.map((p) => h("span", {}, `${p.place} `, h("b", {}, degrees(p)), p.snow > 0 && ` 눈 ${p.snow}cm`, p.normal && real.length > 0 && " (평년값)"))),
    h("p", {}, w.clothes.join(", ")),
    h("small", {}, real.length ? `${dateLabel(real[0].at)}에 나온 예보${real.some((p) => p.old) ? ", 오래돼서 달라졌을 수 있어요" : ""}` : "예보가 아니라 2월 평년값이에요"));
}

function weather(p, extras) {
  const rows = p.days.filter((d) => isDate(d.date)).map((d) => [d, wear(d, extras)]).filter(([, el]) => el);
  if (!rows.length) return null;
  return h("section", {}, title("날씨와 옷차림"),
    h("ul", { className: "wears" }, rows.map(([d, el]) => h("li", {}, h("b", {}, dateLabel(d.date)), el))),
    h("p", { className: "muted" }, "예보는 여행 16일쯤 전부터 하루씩 채워져요. 그전에는 평년값을 보여 줘요. 예보 ", external("https://open-meteo.com/", "Open-Meteo"), " (CC BY 4.0)",
      extras.climate?.source && [", 평년값 ", external(extras.climate.source, "일본 기상청 평년값 정리")]));
}

// ---------- 일정 ----------

function plan(app, root, arg) {
  const { trip, ui, extras } = app;
  const f = facts(app);
  if (arg) {
    const owner = trip.plans.find((p) => p.days.some((d) => d.id === arg));
    if (owner) ui.plan = owner.id;
  }
  const p = trip.plans.find((x) => x.id === ui.plan) ?? f.plan;
  if (!p) return root.replaceChildren(h("section", { className: "page" }, h("p", {}, "아직 일정이 없어요.")));
  const photos = photosForDays(p.days, extras.photos);
  const total = f.totalFor(p);
  const active = p.id === f.plan.id;
  const issues = checkPlan(p, extras);
  root.replaceChildren(h("div", { className: "page plan" },
    h("aside", {},
      h("h1", {}, "일정"),
      trip.plans.length > 1 && segments("일정안", trip.plans.map((x) => [x.id, x.name.replace(/\s*\(.*\)$/, "")]), p.id, (id) => { ui.plan = id; app.go("plan"); app.render(); }),
      p.note && h("p", { className: "muted" }, p.note),
      h("dl", { className: "sum" },
        h("div", {}, h("dt", {}, "항공"), h("dd", {}, total ? won(total.fare) : "자료 없음")),
        h("div", {}, h("dt", {}, `현지 ${yen(planCost(p))}`), h("dd", {}, f.rate ? won(planCost(p) * f.rate / 100) : "-")),
        h("div", { className: "all" }, h("dt", {}, "1인 합계"), h("dd", {}, total ? won(total.sum) : "-"))),
      active ? h("p", { className: "chosen" }, icon("check"), "지금 기준으로 삼은 안")
        : app.canEdit && h("button", { onclick: () => app.confirmPlan(p) }, "이 안으로 정하기"),
      trip.plans.length > 1 && h("p", {}, h("a", { className: "button", href: "#/compare" }, "두 안 비교하기")),
      h("nav", { className: "day-nav", "aria-label": "날짜로 이동" }, p.days.map((d, i) =>
        h("button", { onclick: () => jump(d.id) }, h("b", {}, isDate(d.date) ? dateLabel(d.date) : `${i + 1}일차`), h("span", {}, d.title))))),
    h("div", { className: "days" }, checks(app, p, issues), p.days.map((d, i) => h("section", { className: "day", id: `day-${d.id}`, "aria-label": `${i + 1}일차 ${d.title}` },
      h("div", { className: "day-head" }, photo(photos[d.id], "cover"),
        h("div", {}, h("p", {}, `${i + 1}일차, ${dateLabel(d.date)}`), h("h2", {}, d.title), d.stay && h("p", {}, icon("bed-double"), `${d.stay} 숙박`))),
      wear(d, extras),
      h("ol", { className: "timeline" }, byTime(d.items ?? []).map((item) => {
        const [from, to] = (item.time || "").split("~");
        return h("li", {}, h("button", { onclick: () => app.edit({ plan: p.id, day: d.id }, item) },
          h("time", {}, from, to && h("small", {}, to)),
          h("span", { className: "dot" }, icon(kindOf(item.title))),
          h("span", { className: "what" }, h("strong", {}, item.title), issues.filter((x) => x.day === d.id && x.id === item.id).map((x) => h("small", { className: `flag ${x.level}` }, x.text)), item.note && h("small", {}, item.note)),
          num(item.cost) !== null && h("span", { className: "cost" }, yen(num(item.cost)))),
          pinLink(item, extras.places), planB(item, d.date, extras));
      })),
      routes(d, extras.places),
      h("div", { className: "day-foot" },
        app.canEdit && h("button", { className: "ghost", onclick: () => app.edit({ plan: p.id, day: d.id }, null) }, icon("plus"), "일정 추가"),
        h("span", {}, `이날 1인 ${yen(dayCost(d))}`)))))));
  if (arg && ui.jumped !== arg) { ui.jumped = arg; requestAnimationFrame(() => jump(arg)); }
  if (!arg) ui.jumped = "";
}
// 자동 점검 결과. 누르면 그 일정을 열어 바로 고친다.
function checks(app, p, issues) {
  if (!issues.length) return h("p", { className: "checks ok" }, icon("check"), "자동 점검에서 겹치거나 쉬는 곳이 없었어요.");
  const n = (level) => issues.filter((x) => x.level === level).length;
  return h("details", { className: "checks", open: n("bad") > 0 },
    h("summary", {}, h("b", {}, "자동 점검"), Object.keys(LEVELS).filter(n).map((l) => h("span", { className: `flag ${l}` }, `${LEVELS[l]} ${n(l)}`))),
    h("ul", {}, issues.map((x) => h("li", {}, h("button", { onclick: () => app.edit({ plan: p.id, day: x.day }, x.item) },
      h("span", { className: `flag ${x.level}` }, `${dateLabel(x.date)} ${(x.item.time ?? "").split("~")[0]}`), h("span", {}, h("strong", {}, x.item.title), h("small", {}, x.text)), icon("chevron-right"))))));
}
function pinLink(item, places) {
  const [first] = mapLinks(item, places);
  if (!first) return null;
  const a = external(first[1], icon("map-pin"));
  a.className = "pin";
  a.setAttribute("aria-label", `${item.title} 지도 열기`);
  return a;
}
function routes(day, places) {
  const list = dayRoutes(day, places);
  return list.length > 0 && h("p", { className: "map-links" }, list.map((r) => {
    const a = external(r.url, icon("footprints"), `${r.area ? `${r.area} ` : ""}동선 ${r.count}곳`);
    a.className = "button";
    return a;
  }));
}
const jump = (id) => $(`day-${id}`)?.scrollIntoView({ block: "start" });

// ---------- 할 일 ----------

function decision(app, d) {
  const at = { list: "decisions" };
  return check(app, at, d, isDate(d.due) && !d.done && h("span", { className: `due ${daysBetween(today(), d.due) <= 7 ? "soon" : ""}` }, `${dateLabel(d.due)} ${countdown(d.due, today())}`));
}
function check(app, at, x, extra) {
  return h("li", { className: x.done ? "done" : "" },
    h("label", { className: "tick" }, h("input", { type: "checkbox", checked: Boolean(x.done), disabled: !app.canEdit, "aria-label": `${x.text} 완료`, onchange: (ev) =>
      app.quickSave({ action: "save", at, base: x, item: { ...x, done: ev.target.checked } }, `${x.text} ${ev.target.checked ? "완료" : "완료 취소"}`) })),
    h("button", { onclick: () => app.edit(at, x) }, h("span", {}, x.text), extra));
}

function todo(app, root) {
  const { trip } = app;
  const add = (list, text) => app.canEdit && h("button", { className: "add", onclick: () => app.edit({ list }, null) }, icon("plus"), text);
  const undone = trip.decisions.filter((d) => !d.done), packed = trip.packing.filter((x) => x.done).length;
  const live = trip.bookings.filter((b) => b.status !== "취소"), booked = live.filter((b) => b.status === "예약함").length;
  const head = (name, n, all) => h("div", { className: "section-title" }, h("h2", {}, name), all > 0 && h("span", { className: "tally" }, `${n}/${all}`, bar(n, all)));
  const next = { "예약 전": "예약함", "예약함": "예약 전" };
  root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "할 일"),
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
        deadlines(app),
        h("section", {}, title("쓴 돈"), h("p", {}, h("a", { className: "button", href: "#/money" }, icon("wallet"), "쓴 돈 적고 나누기")))))));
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

function price(app, root) {
  const { ui, extras } = app;
  const f = facts(app), w = extras.config?.window ?? extras.panel?.window;
  if (!w) return root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "항공권"), h("p", {}, app.extrasReady ? "가격 자료가 아직 없어요." : "가격을 불러오는 중이에요.")));
  const inWindow = (t) => t.depart >= w.start && t.return <= w.end;
  const panel = (extras.panel?.routes ?? []).map((r) => ({ id: r.code, name: r.name, cells: Object.fromEntries(
    Object.entries(r.trips).filter(([, t]) => inWindow(t) && bestSeller(t)).map(([k, t]) => [k, { depart: t.depart, return: t.return, price: bestSeller(t).price, trip: t }])) }));
  const hasPanel = panel.some((r) => Object.keys(r.cells).length);
  const basis = ui.basis === "time" && hasPanel ? "time" : "all";
  const routes = basis === "time" ? panel.filter((r) => Object.keys(r.cells).length)
    : Object.entries(f.fares).map(([name, cells]) => ({ id: name, name, cells: Object.fromEntries(Object.entries(cells).filter(([, t]) => inWindow(t))) }));
  const r = routes.find((x) => x.id === ui.route) ?? routes[0];
  const has = (n) => Object.values(r?.cells ?? {}).some((t) => daysBetween(t.depart, t.return) === n);
  const nights = has(ui.nights) ? ui.nights : w.nights.find(has) ?? w.nights[0];
  const cells = r ? calendar(w, nights, r.cells) : [];
  const all = cells.filter((c) => c.price).map((c) => c.price);
  const low = Math.min(...all);
  const sel = cells.find((c) => c.date === ui.date && c.price) ?? cells.find((c) => c.price === low);
  const set = (change) => { Object.assign(ui, change); app.render(); };

  root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "항공권"), signals(app, f),
    h("div", { className: "controls" },
      hasPanel && segments("시간대", [["all", "모든 시간대"], ["time", "아침 출발, 저녁 귀국"]], basis, (v) => set({ basis: v, route: "", date: "" })),
      routes.length > 1 && segments("노선", routes.map((x) => [x.id, x.name]), r.id, (v) => set({ route: v })),
      segments("박수", w.nights.map((n) => [n, `${n}박 ${n + 1}일`]), nights, (v) => set({ nights: v }))),
    !r || !all.length ? h("p", { className: "blank" }, "이 조건으로 기록된 가격이 없어요.") : h("div", { className: "two price" },
      h("section", {}, title("출발일별 1인 왕복"),
        h("div", { className: "cal" }, [..."일월화수목금토"].map((d) => h("b", {}, d)),
          cells.map((c) => c.price
            ? h("button", { id: `c-${c.date}`, className: `cell ${priceLevel(c.price, all)}`, "aria-pressed": String(c === sel), "aria-label": `${dateLabel(c.date)} 출발 ${won(c.price)}`, onclick: () => set({ date: c.date }) },
              h("span", {}, Number(c.date.slice(8))), h("strong", {}, manwon(c.price)), c.price === low && h("em", {}, "최저"))
            : h("div", { className: `cell none ${c.inside ? "" : "out"}` }, h("span", {}, Number(c.date.slice(8))), c.fits && h("small", {}, "기록 없음")))),
        h("p", { className: "legend" }, h("i", { className: "low" }), "싼 편", h("i", { className: "mid" }), "중간", h("i", { className: "high" }), "비싼 편"),
        h("p", { className: "muted" }, basis === "time" ? `${extras.panel.hours}만 모은 가격이에요.` : "편 시각을 가리지 않은 그날의 최저가예요. 직접 보고 적은 값이라 결제 전에 다시 확인해 주세요.")),
      detail(app, f, r, sel, basis)),
    h("div", { className: "ways-box" }, ways(app, f))));
}

// 구글 항공권을 같은 노선과 날짜로 연다.
const AIRPORTS = { 김해: "PUS", 나고야: "NGO", 오사카: "KIX" };
function googleFlights(route, c) {
  const [from, to] = route.split("-").map((x) => AIRPORTS[x]);
  const q = from && to ? `&q=${encodeURIComponent(`Flights to ${to} from ${from} on ${c.depart} through ${c.return}`)}` : "";
  return `https://www.google.com/travel/flights?hl=ko&curr=KRW${q}`;
}

function detail(app, f, r, c, basis) {
  const box = (...children) => h("section", { className: "detail" }, children);
  const head = [h("p", { className: "muted" }, r.name), h("h2", {}, `${dateLabel(c.depart)} 출발, ${dateLabel(c.return)} 귀국`),
    h("p", { className: "big" }, won(c.price)), h("p", { className: "muted" }, `두 사람이면 ${won(c.price * 2)}`)];
  const search = external(/^https:\/\/www\.google\.com\//.test(c.trip?.google_url) ? c.trip.google_url : googleFlights(r.name, c), "구글 항공권에서 다시 보기", icon("external-link"));
  search.className = "button";
  if (basis === "all") {
    const others = Object.entries(f.fares).filter(([name]) => name !== r.name).map(([name, x]) => [name, x[`${c.depart}~${c.return}`]]).filter(([, x]) => x);
    return box(head, h("dl", { className: "sum" }, h("div", {}, h("dt", {}, "확인한 날"), h("dd", {}, dateLabel(c.at))), h("div", {}, h("dt", {}, "본 곳"), h("dd", {}, c.source)),
      others.map(([name, x]) => h("div", {}, h("dt", {}, `같은 날 ${name}`), h("dd", {}, won(x.price))))), search);
  }
  const trip = c.trip, best = bestSeller(trip), max = Math.max(...trip.sellers.map((x) => x.price));
  const old = (at) => daysBetween(at.slice(0, 10), today()) > (app.extras.panel.stale_days ?? 3);
  const list = [...trip.sellers].sort((a, b) => a.price - b.price), few = app.ui.allSellers ? list : list.slice(0, 6);
  return box(head, h("h3", {}, "판매처별 가격"),
    h("ul", { className: "sellers" }, few.map((x) => h("li", { className: `${x === best ? "best" : ""} ${old(x.at) ? "old" : ""}` },
      h("div", {}, h("span", {}, x.seller), h("b", {}, won(x.price))),
      h("span", { className: "bar", "aria-hidden": "true" }, h("i", { css: { width: `${(x.price / max) * 100}%` } })),
      h("small", {}, `${x.kind}, 수하물 ${x.baggage}, ${dateLabel(x.at.slice(0, 10))} ${x.how}`)))),
    list.length > few.length && h("button", { onclick: () => { app.ui.allSellers = true; app.render(); } }, `나머지 ${list.length - few.length}곳 보기`),
    trend(trip), search);
}

function trend(trip) {
  const low = lowHistory(trip);
  const google = (trip.google ?? []).map(([at, price]) => ({ at, t: Date.parse(`${at.slice(0, 10)}T00:00:00+09:00`), price }));
  const points = [...google, ...low];
  if (new Set(points.map((p) => p.t)).size < 2) return h("p", { className: "muted" }, "가격 추이는 기록이 이틀 이상 쌓이면 그래프로 보여요.");
  const W = Math.max(280, Math.min(($("main").clientWidth || 390) - 40, 480)), H = 210, L = 44, R = 12, T = 14, B = 28;
  const t0 = Math.min(...points.map((p) => p.t)), t1 = Math.max(...points.map((p) => p.t));
  const lo = Math.floor(Math.min(...points.map((p) => p.price)) / 20000) * 20000, hi = Math.ceil(Math.max(...points.map((p) => p.price)) / 20000) * 20000 || lo + 20000;
  const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R), y = (v) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const path = (list) => list.map((p) => `${x(p.t).toFixed(1)},${y(p.price).toFixed(1)}`).join(" ");
  const label = (tx, ty, anchor, text) => { const e = s("text", { x: tx, y: ty, "text-anchor": anchor }); e.textContent = text; return e; };
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `최저가 추이, ${manwon(points[0].price)}에서 ${manwon(low.at(-1)?.price ?? points.at(-1).price)}` });
  for (let i = 0; i <= 2; i++) {
    const v = lo + ((hi - lo) * i) / 2;
    svg.append(s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "grid" }), label(L - 6, y(v) + 4, "end", manwon(v)));
  }
  const day = (t) => { const d = new Date(t + 9 * 36e5); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
  svg.append(label(L, H - 8, "start", day(t0)), label(W - R, H - 8, "end", day(t1)));
  if (google.length) svg.append(s("polyline", { points: path(google), class: "past" }));
  svg.append(s("polyline", { points: path(low), class: "line" }));
  for (const p of low.slice(-12)) svg.append(s("circle", { cx: x(p.t), cy: y(p.price), r: 3, class: "point" }));
  return h("div", { className: "trend" }, h("h3", {}, "가격 추이"), svg,
    h("p", { className: "legend" }, h("i", { className: "line" }), "기록한 최저가", google.length > 0 && [h("i", { className: "past" }), "구글이 보여 준 과거 가격"]));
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

export const VIEWS = Object.fromEntries(Object.entries({ home, today: preview, cards, compare: (app, root) => compare(app, root, facts(app)), food, money, history, journal, plan, todo, price, docs }).map(([k, view]) => [k, (app, root, arg) => {
  if (k !== "docs") { root.dataset.view = k; docId++; }
  view(app, root, arg);
}]));
