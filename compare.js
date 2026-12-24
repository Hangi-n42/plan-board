// 일정안 비교. 비용과 가는 곳을 나란히 보여 준다.
import { bestSeller, dateLabel, daysBetween, manwon, nightsByPlace, onlyIn, openState, planCost, planDates } from "./logic.js";
import { h, title, won } from "./ui.js";

export function compare(app, root, f) {
  const { trip, extras } = app, info = extras.compare;
  const plans = [...trip.plans].sort((a, b) => (b.id === trip.activePlan) - (a.id === trip.activePlan));
  const city = f.main?.split("-").at(-1);
  const direct = (extras.panel?.routes ?? []).find((r) => r.name === `${city} 왕복`);
  const rows = plans.map((p) => {
    const d = planDates(p), key = d && `${d.start}~${d.end}`;
    const any = f.fareFor(p), best = bestSeller(direct?.trips[key]);
    const local = f.rate ? planCost(p) * f.rate / 100 : null;
    return { p, d, local, any, day: best && { price: best.price, at: best.at.slice(0, 10) }, only: onlyIn(p, plans.filter((x) => x !== p)),
      closed: p.days.flatMap((x) => (x.items ?? []).filter((i) => openState(i, x.date, extras.restaurants) === "closed").map((i) => `${dateLabel(x.date)} ${i.title}`)) };
  });
  if (!rows.length) return root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "일정 비교"), h("p", {}, "아직 일정이 없어요.")));
  const short = (p) => p.name.replace(/\s*\(.*\)$/, "");
  const fare = (x) => (x ? [won(x.price), h("small", {}, `${dateLabel(x.at)} 확인`)] : h("span", { className: "muted" }, "자료 없음"));
  const sum = (x, local) => (x && local !== null ? h("strong", {}, won(x.price + local)) : h("span", { className: "muted" }, "계산 못 함"));
  const row = (name, cell, className = "") => h("tr", { className }, h("th", { scope: "row" }, name), rows.map((r) => h("td", {}, cell(r))));
  const group = (name) => h("tr", { className: "group" }, h("th", { colSpan: rows.length + 1, scope: "colgroup" }, name));

  const [a, b] = rows, gap = a?.any && b?.any && a.local !== null ? (b.any.price + b.local) - (a.any.price + a.local) : null;
  root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "일정 비교"),
    gap !== null && h("p", { className: "lead" }, `${short(b.p)}은 ${short(a.p)}보다 1인 약 ${manwon(Math.abs(gap))} 원 ${gap > 0 ? "더 들어요" : "덜 들어요"}.`),
    h("div", { className: "scroll" }, h("table", { className: "compare" },
      h("thead", {}, h("tr", {}, h("td", {}), rows.map((r) => h("th", { scope: "col" }, short(r.p), r.p.id === trip.activePlan && h("small", {}, "지금 기준"))))),
      h("tbody", {},
        row("날짜", (r) => (r.d ? [`${dateLabel(r.d.start)}~${dateLabel(r.d.end)}`, h("small", {}, `${daysBetween(r.d.start, r.d.end)}박`)] : "정하지 않음")),
        row("숙박", (r) => Object.entries(nightsByPlace(r.p)).map(([place, n]) => `${place} ${n}박`).join(", ")),
        row("현지 비용", (r) => (r.local === null ? "환율 없음" : won(r.local))),
        group("저녁 출발 포함 최저가"),
        row("항공권", (r) => fare(r.any)), row("1인 합계", (r) => sum(r.any, r.local), "total"),
        group("아침 출발, 저녁 귀국"),
        row("항공권", (r) => fare(r.day)), row("1인 합계", (r) => sum(r.day, r.local), "total")))),
    h("p", { className: "muted" }, `${info?.not_included ?? ""} 현지 비용은 저녁 출발 일정으로 계산했어요.`),
    h("div", { className: "two" },
      h("section", {}, title("한쪽에만 있는 것"), rows.map((r) => h("div", { className: "only" }, h("h3", {}, short(r.p)),
        r.only.length ? h("ul", { className: "dots" }, r.only.map((t) => h("li", {}, t))) : h("p", { className: "muted" }, "따로 더 가는 곳은 없어요."),
        r.closed.length > 0 && h("p", { className: "closed" }, `이날 쉬는 곳: ${r.closed.join(", ")}`)))),
      info?.morning && h("section", {}, title("아침에 출발하면"), h("ul", { className: "dots" }, info.morning.map((t) => h("li", {}, t)))))));
}
