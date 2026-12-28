// 지난 가격 선과, 앞으로 값이 어느 띠에 들어오면 어떻게 할지를 한 그림에. 예측선은 그리지 않는다.
import { dateLabel, manwon } from "./logic.js";
import { h, s, tag, won } from "./ui.js";

const day = (d) => Date.parse(`${d}T00:00:00+09:00`) / 864e5;

const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export function priceFlow(trip, today_) {
  const g = trip?.google_range;
  if (!g?.points?.length || !g.buy) return null;
  // 결제 화면 확인값은 자동으로 갱신되지 않는다. 가장 최근에 확인한 것을 날짜와 함께 보이고, 3일이 지나면 빈 마름모로 바꾼다.
  const seen = (trip.sellers ?? []).filter((x) => x.verified);
  const latest = seen.map((x) => x.at.slice(0, 10)).sort().at(-1);
  const now = latest ? Math.min(...seen.filter((x) => x.at.startsWith(latest)).map((x) => x.price)) : null;
  const old = latest && (day(today_) - day(latest) > 3);
  const main = document.querySelector("main")?.clientWidth || 390;
  const W = Math.max(300, Math.min((matchMedia("(min-width: 1180px)").matches ? main * 0.6 : main) - 60, 920)), H = matchMedia("(min-width: 1180px)").matches ? 585 : 250, L = 44, R = 8, T = 22, B = 26;
  const last = g.points.at(-1), t0 = day(g.points[0][0]), today = day(last[0]), t1 = today + 14;
  const all = [g.low, g.high, g.buy, ...(now ? [now] : [])];
  const lo = Math.floor((Math.min(...all) - 8000) / 10000) * 10000, hi = Math.ceil((Math.max(...all) + 8000) / 10000) * 10000;
  // 지난 구간과 앞 구간. 좁은 화면에서도 앞 구간의 글자가 들어가게 3할을 준다.
  const split = L + (W - L - R) * 0.68;
  const x = (t) => (t <= today ? L + ((t - t0) / (today - t0)) * (split - L) : split + ((t - today) / (t1 - today)) * (W - R - split));
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const text = (tx, ty, str, cls, anchor = "start") => { const e = s("text", { x: tx, y: ty, "text-anchor": anchor, class: cls ?? "" }); e.textContent = str; return e; };
  const line = (x1, y1, x2, y2, cls) => s("line", { x1, y1, x2, y2, class: cls });
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label":
    `구글 가격 흐름 ${g.days}개 값. 최저 ${won(g.low)}, 중간 ${won(g.median)}, 최고 ${won(g.high)}, ${dateLabel(last[0])} ${won(last[1])}.` });
  const band = (top, bottom, cls, label) => {
    svg.append(s("rect", { x: split, y: y(top), width: W - R - split, height: Math.max(0, y(bottom) - y(top)), class: cls }),
      text((split + W - R) / 2, (y(top) + y(bottom)) / 2 + 4, label, "band-label", "middle"));
  };
  band(hi, g.buy, "band wait", "지켜보기");
  band(g.buy, lo, "band buy", "목표: 사기");
  for (const [v, name] of [[g.high, "최고"], [g.median, "중간"], [g.low, "최저"]]) {
    svg.append(line(L, y(v), split, y(v), "grid"), text(L - 4, y(v) + 4, manwon(v), "", "end"), text(L + 3, y(v) - 3, name));
  }
  svg.append(line(split, T - 6, split, H - B, "today-line"), text(split - 3, T - 9, `${md(last[0])} 수집`, "", "end"));
  if (g.event && day(g.event[0]) > today && day(g.event[0]) <= t1) {
    const ex = x(day(g.event[0]));
    svg.append(line(ex, T - 6, ex, H - B, "event-line"), text(ex + 3, T - 9, `${Number(g.event[0].slice(5, 7))}/${Number(g.event[0].slice(8))} 할증료↓`));
  }
  svg.append(s("polyline", { points: g.points.map(([d, v]) => `${x(day(d)).toFixed(1)},${y(v).toFixed(1)}`).join(" "), class: "flow-line" }));
  for (const [d, v] of g.points) {
    const dot = s("circle", { cx: x(day(d)), cy: y(v), r: d === last[0] ? 6 : 3, class: d === last[0] ? "flow-now" : "flow-dot" });
    const tip = s("title", {}); tip.textContent = `${dateLabel(d)} ${won(v)}`; dot.append(tip); svg.append(dot);
  }
  if (now) {
    // 결제 화면에서 확인한 값은 종류가 달라 마름모로 따로 찍는다.
    const cx = split, cy = y(now);
    svg.append(s("rect", { x: cx - 6, y: cy - 6, width: 12, height: 12, transform: `rotate(45 ${cx} ${cy})`, class: old ? "flow-checked old" : "flow-checked" }));
  }
  for (const d of [g.points[0][0], last[0]]) svg.append(text(x(day(d)), H - 8, `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`, "", d === last[0] ? "middle" : "start"));
  return h("figure", { className: "flow" },
    h("figcaption", {}, h("b", {}, `${dateLabel(trip.depart)}~${dateLabel(trip.return)} 가격 흐름`)),
    svg,
    h("ul", { className: "flow-key" },
      h("li", {}, h("i", { className: "k-line" }), `구글 ${md(last[0])} 최저 ${manwon(last[1])}`),
      now && h("li", {}, h("i", { className: old ? "k-checked old" : "k-checked" }), old ? "지난 " : "", tag("paid"), ` ${manwon(now)} (${md(latest)})`)),
    h("p", { className: "muted" }, `구글 값은 항공편·수하물이 고정 안 됨. 점 사이는 이은 것.${g.forecast ? ` ${g.forecast}.` : ""}`));
}
