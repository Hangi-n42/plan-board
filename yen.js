// 원/엔 탭. 현재 환율은 30분마다 받는 시세(못 받으면 하루 한 번 바뀌는 기준 환율), 정세와 확률은 data/yen.json에 날짜를 적어 둔 분석이다.
import { dateLabel, num, today } from "./logic.js";
import { external, h, s, segments, title, won } from "./ui.js";

const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

// 저장해 둔 지난 값 뒤에 자동으로 받은 날짜별 마지막 값을 잇는다.
export function yenSeries(yen, rates) {
  const days = new Map(yen?.daily ?? []);
  const last = [...days.keys()].at(-1) ?? "";
  for (const r of rates) if (r.date > last && num(r.krw_per_100jpy)) days.set(r.date, num(r.krw_per_100jpy));
  return [...days].sort((a, b) => a[0].localeCompare(b[0]));
}

function chart(points, target, monthly) {
  const main = document.querySelector("main")?.clientWidth || 390;
  const W = Math.max(300, Math.min(main, 1480) - 74), H = W > 800 ? 300 : 230, L = 40, R = 8, T = 10, B = 22;
  const step = monthly ? 200 : 20, values = points.map((p) => p[1]);
  const lo = Math.floor((Math.min(...values, target) - 8) / step) * step, hi = Math.ceil((Math.max(...values) + 8) / step) * step;
  const x = (i) => L + (i / (points.length - 1)) * (W - L - R), y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const text = (tx, ty, str, anchor = "start") => s("text", { x: tx, y: ty, "text-anchor": anchor }, str);
  const label = (d) => monthly ? d.slice(0, 4) : `${d.slice(2, 4)}.${Number(d.slice(5, 7))}`;
  const [end, last] = points.at(-1);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `100엔당 원 흐름. ${end} ${last}원, 기준선 ${target}원.` });
  for (let v = lo; v <= hi; v += step) svg.append(s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "grid" }), text(L - 5, y(v) + 4, String(v), "end"));
  for (let k = 0; k < 4; k++) {
    const i = Math.round((k * (points.length - 1)) / 3);
    svg.append(text(x(i), H - 6, label(points[i][0]), k === 0 ? "start" : k === 3 ? "end" : "middle"));
  }
  const cross = s("line", { y1: T, y2: H - B, class: "cross" }), dot = s("circle", { cx: x(points.length - 1), cy: y(last), r: 5, class: "now" });
  svg.append(s("line", { x1: L, x2: W - R, y1: y(target), y2: y(target), class: "target" }), text(W - R, y(target) + 13, `${target}원`, "end"),
    s("polyline", { points: points.map(([, v], i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" "), class: "line" }), cross, dot);
  const tip = h("p", { className: "muted" }, "그래프를 누르면 그날 값이 보여요.");
  const move = (e) => {
    const box = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(points.length - 1, Math.round(((((e.clientX - box.left) * W) / box.width - L) / (W - L - R)) * (points.length - 1))));
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.classList.add("on");
    dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(points[i][1]));
    tip.textContent = `${points[i][0]} · ${points[i][1].toFixed(1)}원`;
  };
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerdown", move);
  return [svg, tip];
}

// 30분마다 새 시세를 직접 받는다. 못 받으면 하루 한 번 모으는 기준 환율을 보여 준다.
const LIVE = "https://api.coinbase.com/v2/exchange-rates?currency=JPY", EVERY = 30 * 60000;
let live = null, asked = 0, timer = 0;

async function refreshLive(app) {
  if (document.hidden || Date.now() - asked < EVERY - 5000) return;
  asked = Date.now();
  try {
    const res = await fetch(LIVE, { cache: "no-store" });
    const rate = Number((await res.json()).data.rates.KRW) * 100;
    if (!res.ok || !(rate > 300 && rate < 2000)) throw new Error("환율 값 없음");
    live = { rate, at: new Date() };
  } catch {
    asked = Date.now() - EVERY + 60000; // 1분 뒤 다시
    if (live && Date.now() - live.at > EVERY * 2) live = null;
  }
  if (document.querySelector("main")?.dataset.view === "yen") app.render();
}

function watch(app) {
  refreshLive(app);
  if (timer) return;
  const again = () => { if (document.querySelector("main")?.dataset.view === "yen") refreshLive(app); };
  timer = setInterval(again, 60000);
  document.addEventListener("visibilitychange", again);
}

export function yenView(app, root) {
  watch(app);
  const y = app.extras.yen, rates = app.extras.rates, latest = rates.at(-1), rate = live?.rate ?? num(latest?.krw_per_100jpy);
  const head = h("div", { className: "page-head" }, h("h1", {}, "엔화"));
  if (!y || !rate) return root.replaceChildren(h("div", { className: "page" }, head,
    h("p", {}, app.extrasReady ? "환율 자료가 아직 없어요." : "환율을 불러오는 중이에요.")));
  const now = today(), at = live && `${String(live.at.getHours()).padStart(2, "0")}:${String(live.at.getMinutes()).padStart(2, "0")}`;
  const series = yenSeries(y, rates), prev = series.filter(([d]) => d < (live ? now : latest.date)).at(-1)?.[1];
  if (live) { if (series.at(-1)?.[0] === now) series.pop(); series.push([now, live.rate]); }
  const diff = prev ? rate - prev : 0, gap = ((rate - y.target) / rate) * 100;
  const range = app.ui.yenRange ?? "year", amount = app.ui.yenAmount ?? 100000;
  const set = (change) => { Object.assign(app.ui, change); app.render(); };
  const cost = (r) => won((amount * r) / 100);
  const side = (name, mark, kind, list) => h("div", { className: `yen-side ${kind}` }, h("h3", {}, `${mark} ${name}`),
    h("ul", {}, list.map(([what, why]) => h("li", {}, h("b", {}, what), h("small", {}, why)))));

  root.replaceChildren(h("div", { className: "page wide yen-page" }, head,
    h("div", { className: "yen-cols" },
      h("section", { className: "yen-now" },
        h("p", { className: "muted" }, live ? `100엔 · ${at}에 받은 시세 (30분마다 새로 받음)` : `100엔 · ${md(latest.date)} 기준 환율 (시세를 못 받아 하루 한 번 값)`),
        h("p", { className: "yen-rate" }, h("strong", {}, `${rate.toFixed(1)}원`),
          Math.abs(diff) >= 0.05 && h("span", { className: `chg ${diff > 0 ? "up" : "down"}` }, `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff).toFixed(1)}`)),
        h("p", { className: "yen-gap" }, rate <= y.target ? `🎯 ${y.target}원 아래예요` : `🎯 ${y.target}원까지 ${gap.toFixed(1)}% 남음`),
        h("p", { className: "muted" }, `${live ? "Coinbase 시세예요. " : ""}은행에서 바꾸는 값과는 달라요. 등락은 전날 값과 비교해요.`)),
      h("section", { className: "yen-call" },
        h("h2", {}, y.headline),
        h("p", { className: "muted" }, `${md(y.asOf)}에 쓴 분석 (자동으로 안 바뀜) · ${y.market.note} ${y.market.rate.toFixed(1)}원`),
        h("ul", { className: "yen-odds" }, y.odds.map(([what, p]) => h("li", {}, h("span", {}, what), h("b", {}, `약 ${p}%`),
          h("span", { className: "bar", "aria-hidden": "true" }, h("i", { css: { width: `${p}%` } }))))),
        h("p", { className: "muted" }, y.oddsNote))),
    h("section", { className: "yen-chart" },
      title("흐름", segments("기간", [["year", "1년"], ["long", "2005년부터"]], range, (v) => set({ yenRange: v }))),
      chart(range === "long" ? y.monthly : series, y.target, range === "long")),
    h("section", {}, title(`무엇이 움직이나 (${md(y.asOf)} 기준)`),
      h("div", { className: "yen-sides" }, side("내리는 힘", "📉", "down", y.down), side("올리는 힘", "📈", "up", y.up))),
    h("div", { className: "yen-cols" },
      h("section", {}, title("환전하면", segments("바꿀 엔", [[50000, "5만 엔"], [100000, "10만 엔"], [200000, "20만 엔"]], amount, (v) => set({ yenAmount: v }))),
        h("dl", { className: "yen-money" },
          h("dt", {}, `지금 ${rate.toFixed(1)}원`), h("dd", {}, cost(rate)),
          h("dt", {}, `${y.target}원이 되면`), h("dd", {}, cost(y.target)),
          h("dt", {}, "850원으로 오르면"), h("dd", {}, cost(850))),
        h("ol", { className: "yen-advice" }, y.advice.map((text) => h("li", {}, text))),
        h("p", { className: "muted" }, `나눠 바꾸기는 ${md(y.asOf)} 의견이에요. 수수료는 뺐어요.`)),
      h("section", {}, title("확인할 날짜"),
        h("ul", { className: "yen-dates" }, y.dates.filter(([d]) => d >= now).map(([d, what]) => h("li", {}, h("b", {}, dateLabel(d)), " ", what))),
        h("details", { open: Boolean(app.ui.yenMore), ontoggle: (e) => { app.ui.yenMore = e.target.open; } },
          h("summary", {}, "기관 전망과 출처"),
          h("ul", { className: "yen-dates" }, y.banks.map(([who, what]) => h("li", {}, h("b", {}, who), " ", what))),
          h("ul", { className: "yen-sources" }, y.sources.map(([name, url]) => h("li", {}, external(url, name)))))))));
}
