// 첫 화면. 여행 전에는 지금 할 일과 전체 노선을, 여행 중에는 오늘 할 일만 보여 준다.
import { cardRows } from "./cards.js";
import { checkPlan } from "./check.js";
import { planB } from "./food.js";
import { entriesOn, write } from "./journal.js";
import { tripSignals, byTime, cardsFor, clock, countdown, dateLabel, dayState, dayWeather, daysBetween, duration, isDate, isMove, kindOf, manwon, num, photosForDays, planDates, today, openDates } from "./logic.js";
import { budget, left } from "./money.js";
import { bar, degrees, facts, mapButtons, STATES, wayColors, wear } from "./shared.js";
import { external, h, icon, link, photo, title, won } from "./ui.js";

export function home(app, root) {
  const { trip, extras } = app, f = facts(app), p = f.plan;
  if (!p) return root.replaceChildren(h("section", { className: "page" }, h("p", {}, app.loaded ? "아직 일정이 없어요. 일정 초안이 올라오면 여기에 나와요." : "불러오는 중이에요.")));
  const dates = planDates(p), now = today(), nights = dates && daysBetween(dates.start, dates.end);
  if (p.days.some((d) => d.date === now)) return root.replaceChildren(...onTrip(app, p, clock()));
  const over = dates && now > dates.end;
  root.replaceChildren(
    h("section", { className: "hero" }, photo(extras.hero, "cover"),
      h("div", { className: "hero-text" },
        dates && h("p", { className: "count" }, over ? "다녀왔어요" : countdown(dates.start, now)),
        h("h1", {}, [...new Set(p.days.map((d) => d.stay).filter(Boolean))].join(", ") || p.name),
        dates && h("p", { className: "when" }, openDates(trip).length
          ? `${nights}박 ${nights + 1}일 저녁 출발. 출발일 미정: ${openDates(trip).map((o) => dateLabel(o.start)).join(" 또는 ")}`
          : `${dateLabel(dates.start)}부터 ${dateLabel(dates.end)}까지 ${nights}박 ${nights + 1}일`)),
      extras.hero && external(extras.hero.page, `사진 ${extras.hero.author}, ${extras.hero.license}`)),
    h("div", { className: "page bands home" },
      over ? memories(app) : next(app, p),
      h("section", { className: "rail-box" }, title("전체 일정", link("#/plan", "자세히 보기")), rail(app, p)),
      !over && prices(app, f)));
}

// 정할 것, 예약, 자동 점검 가운데 가장 급한 것부터
function next(app, p) {
  const { trip } = app, now = today();
  const all = [
    ...trip.decisions.filter((x) => !x.done).map((x) => ({ x, list: "decisions", kind: "정하기" })),
    ...trip.bookings.filter((x) => x.status === "예약 전").map((x) => ({ x, list: "bookings", kind: "예약" })),
  ].sort((a, b) => ((isDate(a.x.due) ? a.x.due : "9") < (isDate(b.x.due) ? b.x.due : "9") ? -1 : 1));
  const wrong = checkPlan(p, app.extras).filter((x) => x.level !== "note");
  const live = trip.bookings.filter((b) => b.status !== "취소"), booked = live.filter((b) => b.status === "예약함").length;
  return h("section", { className: "next" }, title("지금 할 일", link("#/todo", all.length > 3 ? `${all.length}개 모두 보기` : "모두 보기")),
    all.length ? h("ul", { className: "next-list" }, all.slice(0, 3).map(({ x, list, kind }) => {
      const days = isDate(x.due) ? daysBetween(now, x.due) : null;
      return h("li", {}, h("button", { onclick: () => app.edit({ list }, x) },
        h("b", { className: `when-due ${days !== null && days <= 7 ? "soon" : ""}` }, days === null ? "미정" : days < 0 ? "지남" : countdown(x.due, now)),
        h("span", {}, h("strong", {}, x.text), h("small", {}, days === null ? kind : `${kind}, ${dateLabel(x.due)}까지`)), icon("chevron-right")));
    })) : h("p", { className: "blank" }, "모두 정하고 예약했어요."),
    h("p", { className: "progress-line" }, `예약 ${booked}/${live.length}`, bar(booked, live.length)),
    wrong.length > 0 && h("a", { className: "notice", href: `#/plan/${wrong[0].day}` }, h("span", {}, h("b", {}, `${wrong[0].level === "bad" ? "고쳐야 할 일정" : "시간이 빠듯한 일정"} ${wrong.length}곳`), h("small", {}, `${dateLabel(wrong[0].date)} ${wrong[0].item.title}`)), icon("chevron-right")));
}

// 하루가 역 하나인 노선도
function rail(app, p) {
  const { extras } = app, way = wayColors(p, extras.places), photos = photosForDays(p.days, extras.photos);
  return h("ol", { className: "rail" }, p.days.map((d, i) => {
    const w = dayWeather(d, { ...extras, now: today() });
    const stops = byTime(d.items ?? []).filter((x) => !isMove(x) && !["bed-double", "luggage", "plane"].includes(kindOf(x.title)) && !/지하철|교환|체크인$/.test(x.title));
    const names = stops.map((x) => x.title.replace(/^.*?(점심|저녁|아침): /, "").split(",")[0]).slice(0, 3);
    return h("li", { css: { "--way": way.days[i].color, "--next": way.days[i + 1]?.color ?? way.days[i].color } }, h("a", { href: `#/plan/${d.id}` },
      h("span", { className: "station", "aria-hidden": "true" }),
      h("span", { className: "rail-text" },
        h("small", { className: "rail-date" }, dateLabel(d.date), w && h("span", {}, degrees({ min: Math.min(...w.places.map((x) => x.min)), max: Math.max(...w.places.map((x) => x.max)) }))),
        h("strong", {}, d.title), h("small", {}, names.join(", "))),
      photo(photos[d.id])));
  }));
}

function prices(app, f) {
  const total = f.totalFor(f.plan), target = app.trip.targets?.[0];
  // 가격 화면 맨 위와 같은 기준: 결제 화면에서 확인한 값이 있으면 그것, 없으면 목록가.
  const found = target ? tripSignals(target, { fares: app.extras.fares ?? [], panel: app.extras.panel, window: app.extras.config?.window, now: today() }).filter((x) => x.best) : [];
  const sign = found.filter((x) => x.best.verified).sort((a, b) => a.best.price - b.best.price)[0] ?? found.sort((a, b) => a.best.price - b.best.price)[0];
  const stays = Object.values(app.extras.hotels?.stays ?? []).filter((s) => f.plan.days.some((d) => d.date === s.checkin)).length;
  return h("section", {}, title("비용"),
    h("div", { className: "tiles" },
      h("a", { href: "#/price" }, h("span", {}, sign ? (sign.best.verified ? "항공권 (결제 화면 확인)" : "항공권 (목록가)") : "항공권 최저가"), h("strong", {}, sign?.best ? won(sign.best.price) : f.lowest ? won(f.lowest.price) : "-"),
        sign?.best ? h("small", {}, h("b", { className: `state ${sign.state}` }, STATES[sign.state]), ` 기준 ${manwon(num(target.amount))}`) : h("small", {}, "1인 왕복")),
      h("a", { href: "#/plan" }, h("span", {}, "1인 예상 비용"), h("strong", {}, total ? `${manwon(total.sum)} 원` : "-"), h("small", {}, total ? `항공 ${manwon(total.fare)}, 현지 ${manwon(total.local)}` : "가격 자료 없음"))),
    stays > 0 && h("p", {}, link("#/price/stay", "숙소 가격 보기")));
}

const memories = (app) => h("section", {}, title("여행 기록", link("#/journal", "모두 보기")), h("p", {}, (app.trip.journal ?? []).length ? `${app.trip.journal.length}개를 남겼어요.` : "아직 남긴 기록이 없어요."),
  app.canEdit && h("p", {}, h("a", { className: "button", href: "#/money" }, icon("wallet"), "정산 보기")));

// ---------- 여행 중 '오늘' ----------

const hhmm = (n) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
export function onTrip(app, p, { date, minute }) {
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
      app.canEdit && h("section", { className: "today-money" }, purse && left(purse),
        h("div", { className: "quick" }, h("a", { className: "button", href: "#/money" }, icon("wallet"), "쓴 돈 적기"), h("button", { onclick: () => write(app, date) }, icon("camera"), "사진 남기기")),
        entriesOn(app, date).length > 0 && link("#/journal", `오늘 남긴 기록 ${entriesOn(app, date).length}개`)),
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

// 여행 전에 날짜와 시각을 골라 미리 본다.
export function preview(app, root) {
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
