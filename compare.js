// 일정안 비교. 비용과 가는 곳을 나란히 보여 준다.
import { dateLabel, daysBetween, manwon, nightsByPlace, onlyIn, openState, planCost, planDates, shownPlans, today, compareDates } from "./logic.js";
import { h, title, won } from "./ui.js";

export function compare(app, root, f) {
  const { trip, extras } = app, info = extras.compare;
  const plans = shownPlans(trip).sort((a, b) => (b.id === trip.activePlan) - (a.id === trip.activePlan));
  // 두 안의 항공권은 같은 판매처의 목록가끼리 견준다. 확인값과 목록가를 섞으면 차이가 부풀거나 줄어든다.
  const route = `${f.main?.split("-").at(-1)} 왕복`, panel = (extras.panel?.routes ?? []).find((r) => r.name === route);
  const dates = plans.map(planDates);
  const shared = dates.length === 2 && panel && dates.every(Boolean)
    ? compareDates(dates.map((d) => panel.trips[`${d.start}~${d.end}`]), today(), extras.panel.stale_days ?? 3).rows[0] : null;
  const rows = plans.map((p, i) => {
    const d = dates[i];
    const any = shared ? shared.prices[i] : f.fareFor(p);
    const local = f.rate ? planCost(p) * f.rate / 100 : null;
    return { p, d, local, any, only: onlyIn(p, plans.filter((x) => x !== p)),
      closed: p.days.flatMap((x) => (x.items ?? []).filter((i) => openState(i, x.date, extras.restaurants) === "closed").map((i) => `${dateLabel(x.date)} ${i.title}`)) };
  });
  if (!rows.length) return root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "일정 비교"), h("p", {}, "아직 일정이 없어요.")));
  const short = (p) => p.name.replace(/\s*\(.*\)$/, "");
  const fare = (x) => (x ? [won(x.price), h("small", {}, `${shared ? `${shared.seller} 목록가, ` : ""}${dateLabel(x.at.slice(0, 10))} 확인`)] : h("span", { className: "muted" }, "자료 없음"));
  const sum = (x, local) => (x && local !== null ? h("strong", {}, won(x.price + local)) : h("span", { className: "muted" }, "계산 못 함"));
  const row = (name, cell, className = "") => h("tr", { className }, h("th", { scope: "row" }, name), rows.map((r) => h("td", {}, cell(r))));
  const group = (name) => h("tr", { className: "group" }, h("th", { colSpan: rows.length + 1, scope: "colgroup" }, name));

  const [a, b] = rows, gap = a?.any && b?.any && a.local !== null ? (b.any.price + b.local) - (a.any.price + a.local) : null;
  root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "일정 비교"),
    gap !== null && h("p", { className: "lead" }, `${short(b.p)}은 ${short(a.p)}보다 1인 약 ${manwon(Math.abs(gap))} 원 ${gap > 0 ? "더 들어요" : "덜 들어요"}.`),
    h("div", { className: "scroll" }, h("table", { className: "compare" },
      h("thead", {}, h("tr", {}, h("td", {}), rows.map((r) => h("th", { scope: "col" }, short(r.p), r.p.id === trip.activePlan && h("small", {}, "먼저 보는 안"))))),
      h("tbody", {},
        row("날짜", (r) => (r.d ? [`${dateLabel(r.d.start)}~${dateLabel(r.d.end)}`, h("small", {}, `${daysBetween(r.d.start, r.d.end)}박`)] : "정하지 않음")),
        row("숙박", (r) => Object.entries(nightsByPlace(r.p)).map(([place, n]) => `${place} ${n}박`).join(", ")),
        row("현지 비용", (r) => (r.local === null ? "환율 없음" : won(r.local))),
        group("5박 6일 저녁 출발"),
        row("항공권", (r) => fare(r.any)), row("1인 합계", (r) => sum(r.any, r.local), "total")))),
    h("p", { className: "muted" }, `${info?.not_included ?? ""} 출발일은 아직 정하지 않았어요.`),
    h("div", { className: "two" },
      h("section", {}, title("한쪽에만 있는 것"), rows.map((r) => h("div", { className: "only" }, h("h3", {}, short(r.p)),
        r.only.length ? h("ul", { className: "bullets" }, r.only.map((t) => h("li", {}, t))) : h("p", { className: "muted" }, "따로 더 가는 곳은 없어요."),
        r.closed.length > 0 && h("p", { className: "closed" }, `이날 쉬는 곳: ${r.closed.join(", ")}`)))))));
}
