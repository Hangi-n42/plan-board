// 일정 화면
import { backupsFor, byTime, dateLabel, dayCost, dayRoutes, duration, findPlace, isDate, isMove, kindOf, mapLinks, minutes, num, photosForDays, planCost, shownPlans, today } from "./logic.js";
import { checkPlan, LEVELS } from "./check.js";
import { facts, wayColors, wear } from "./shared.js";
import { $, external, h, icon, photo, segments, title, won, yen } from "./ui.js";

const WEEK = "일월화수목금토";
let watcher = null;

export function plan(app, root, arg) {
  const { trip, ui, extras } = app, f = facts(app);
  if (arg) {
    const owner = trip.plans.find((p) => p.days.some((d) => d.id === arg));
    if (owner) ui.plan = owner.id;
  }
  const p = trip.plans.find((x) => x.id === ui.plan) ?? f.plan;
  if (!p) return root.replaceChildren(h("section", { className: "page" }, h("p", {}, "아직 일정이 없어요.")));
  const photos = photosForDays(p.days, extras.photos), way = wayColors(p, extras.places), issues = checkPlan(p, extras), active = p.id === f.plan.id;
  const tabs = h("nav", { className: "day-tabs", "aria-label": "날짜로 이동" }, p.days.map((d, i) =>
    h("button", { id: `tab-${d.id}`, css: { "--way": way.days[i].color }, "aria-label": `${dateLabel(d.date)} ${d.title}`, onclick: () => jump(d.id) },
      h("small", {}, isDate(d.date) ? WEEK[new Date(`${d.date}T00:00:00Z`).getUTCDay()] : "일차"), h("b", {}, isDate(d.date) ? Number(d.date.slice(8)) : i + 1), h("span", {}, d.title))));
  root.replaceChildren(h("div", { className: "page plan" },
    h("div", { className: "page-head" }, h("h1", {}, "일정"),
      shownPlans(trip).length > 1 && segments("일정안", shownPlans(trip).map((x) => [x.id, x.name.replace(/\s*\(.*\)$/, "")]), p.id, (id) => { ui.plan = id; app.go("plan"); app.render(); })),
    tabs,
    h("div", { className: "days" },
      !active && h("p", { className: "blank" }, "비교용으로 둔 안이에요.", app.canEdit && h("button", { onclick: () => app.confirmPlan(p) }, "이 안으로 정하기")),
      checks(app, p, issues),
      p.days.map((d, i) => dayBlock(app, p, d, i, { photo: photos[d.id], way, issues })),
      costs(app, f, p))));
  tabs.children[0]?.setAttribute("aria-current", "true");
  watcher?.disconnect();
  watcher = new IntersectionObserver((list) => {
    for (const x of list) if (x.isIntersecting) for (const b of tabs.children) b.setAttribute("aria-current", String(b.id === `tab-${x.target.id.slice(4)}`));
  }, { rootMargin: "-25% 0px -70%" });
  for (const d of p.days) watcher.observe($(`day-${d.id}`));
  // 여행 중에 그냥 열면 오늘로 간다.
  const target = arg || (ui.jumped === undefined && p.days.find((d) => d.date === today())?.id) || "";
  if (target && ui.jumped !== target) requestAnimationFrame(() => jump(target));
  ui.jumped = target;
}

function dayBlock(app, p, d, i, { photo: pic, way, issues }) {
  const { extras } = app, at = { plan: p.id, day: d.id };
  let color = i ? way.of(p.days[i - 1].stay || way.days[i - 1].area) : "var(--way-x)"; // 전날 잔 곳의 노선에서 이어진다
  return h("section", { className: "day", id: `day-${d.id}`, "aria-label": `${i + 1}일차 ${d.title}`, css: { "--way": way.days[i].color } },
    photo(pic, "banner"),
    h("div", { className: "day-head" }, h("p", {}, `${i + 1}일차, ${dateLabel(d.date)}`), h("h2", {}, d.title), wear(d, extras)),
    h("ol", { className: "timeline" }, byTime(d.items ?? []).map((item) => {
      const [from, to] = (item.time || "").split("~"), move = isMove(item), before = color;
      const area = move ? way.inText(item.title.split("→")[1]) : findPlace(item, extras.places)?.area;
      if (area) color = way.of(area);
      const rest = backupsFor(item, d.date, extras).length, cost = num(item.cost), span = to && minutes(to) - minutes(from);
      const wrong = issues.filter((x) => x.day === d.id && x.id === item.id);
      return h("li", { className: move ? "move" : "", css: { "--from": before, "--to": color } },
        h("button", { onclick: () => app.edit(at, item) },
          h("time", {}, from, to && h("small", {}, to)),
          h("span", { className: "dot" }, icon(kindOf(item.title))),
          h("span", { className: "what" }, h("strong", {}, item.title),
            wrong.map((x) => h("small", { className: `flag ${x.level}` }, x.text)),
            item.note && h("small", { className: "note" }, item.note),
            (cost !== null || rest > 0 || span > 0) && h("small", { className: "meta" }, span > 0 && h("span", {}, duration(span)), cost !== null && h("span", {}, yen(cost)), rest > 0 && h("span", {}, `대안 ${rest}개`)))),
        pinLink(item, extras.places));
    })),
    h("div", { className: "day-foot" },
      app.canEdit && h("button", { onclick: () => app.edit(at, null) }, icon("plus"), "일정 추가"),
      routes(d, extras.places),
      h("span", {}, `이날 1인 ${yen(dayCost(d))}`)));
}

function costs(app, f, p) {
  const total = f.totalFor(p);
  return h("section", { className: "costs" }, title("1인 예상 비용", shownPlans(app.trip).length > 1 && h("a", { className: "more", href: "#/compare" }, "두 안 비교", icon("chevron-right"))),
    h("dl", { className: "sum" },
      h("div", {}, h("dt", {}, "항공"), h("dd", {}, total ? won(total.fare) : "자료 없음")),
      h("div", {}, h("dt", {}, `현지 ${yen(planCost(p))}`), h("dd", {}, f.rate ? won(planCost(p) * f.rate / 100) : "-")),
      h("div", { className: "all" }, h("dt", {}, "합계"), h("dd", {}, total ? won(total.sum) : "-"))),
    p.note && h("p", { className: "muted" }, p.note));
}

// 자동 점검 결과. 누르면 그 일정을 열어 바로 고친다.
function checks(app, p, issues) {
  if (!issues.length) return h("p", { className: "checks ok" }, icon("check"), "겹치거나 쉬는 곳이 없어요.");
  const n = (level) => issues.filter((x) => x.level === level).length;
  return h("details", { className: "checks", open: n("bad") > 0 },
    h("summary", {}, h("b", {}, "자동 점검"), Object.keys(LEVELS).filter(n).map((l) => h("span", { className: `flag ${l}` }, `${LEVELS[l]} ${n(l)}`)), icon("chevron-right")),
    h("ul", {}, issues.map((x) => h("li", {}, h("button", { onclick: () => app.edit({ plan: p.id, day: x.day }, x.item) },
      h("span", { className: `flag ${x.level}` }, `${dateLabel(x.date)} ${(x.item.time ?? "").split("~")[0]}`), h("span", {}, h("strong", {}, x.item.title), h("small", {}, x.text)))))));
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
  return dayRoutes(day, places).map((r) => {
    const a = external(r.url, icon("footprints"), `${r.area ? `${r.area} ` : ""}동선 ${r.count}곳`);
    a.className = "button";
    return a;
  });
}
const jump = (id) => $(`day-${id}`)?.scrollIntoView({ block: "start" });
