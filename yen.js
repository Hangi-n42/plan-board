// 원/엔 탭. 현재 환율은 30분마다 받는 시세(못 받으면 하루 한 번 바뀌는 기준 환율), 정세와 확률은 data/yen.json에 날짜를 적어 둔 분석이다.
import { dateLabel, num, today } from "./logic.js";
import { dayFailed, dayPoints, livePoints, loadDay, liveFailed, liveRate, liveSource, rateNow } from "./live.js";
import { external, h, s, segments, title, won } from "./ui.js";

const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

// 저장해 둔 지난 값 뒤에 자동으로 받은 날짜별 마지막 값을 잇는다.
export function yenSeries(yen, rates) {
  const days = new Map(yen?.daily ?? []);
  const last = [...days.keys()].at(-1) ?? "";
  for (const r of rates) if (r.date > last && num(r.krw_per_100jpy)) days.set(r.date, num(r.krw_per_100jpy));
  return [...days].sort((a, b) => a[0].localeCompare(b[0]));
}

// 1분마다 다시 그려도 커서를 올려 둔 자리의 값이 남게 적어 둔다.
let pointed = null;

function chart(points, target, kind) {
  const main = document.querySelector("main")?.clientWidth || 390;
  const W = Math.max(300, Math.min(main, 1480) - 74), H = W > 800 ? 300 : 230, L = 44, R = 8, T = 10, B = 22;
  const day = kind === "live" || kind === "day", values = points.map((p) => p[1]);
  // 실시간은 오늘 움직임이 보이게 좁게 잡는다. 기준선은 범위 안에 들 때만 긋는다.
  const all = day ? values : [...values, target];
  const min = Math.min(...all), max = Math.max(...all);
  const step = kind === "long" ? 200 : kind === "year" ? 20 : [0.2, 0.5, 1, 2, 5, 10].find((v) => (max - min) / v <= 6) ?? 20;
  const pad = day ? step / 2 : 8;
  const lo = Math.floor((min - pad) / step) * step, hi = Math.ceil((max + pad) / step) * step;
  const first = day ? points[0][2] : 0, span = day ? points.at(-1)[2] - first : points.length - 1;
  const xs = points.map((p, i) => L + (((day ? p[2] - first : i)) / (span || 1)) * (W - L - R));
  const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const text = (tx, ty, str, anchor = "start") => s("text", { x: tx, y: ty, "text-anchor": anchor }, str);
  const label = (d) => day ? d : kind === "long" ? d.slice(0, 4) : `${d.slice(2, 4)}.${Number(d.slice(5, 7))}`;
  const [end, last] = points.at(-1);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `100엔당 원 흐름. ${end} ${last}원, 기준선 ${target}원.` });
  for (let n = 0; n <= Math.round((hi - lo) / step); n++) {
    const v = lo + n * step;
    svg.append(s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "grid" }), text(L - 5, y(v) + 4, step < 1 ? v.toFixed(1) : String(Math.round(v)), "end"));
  }
  for (let k = 0; k < 4; k++) {
    const i = Math.round((k * (points.length - 1)) / 3);
    svg.append(text(L + (k / 3) * (W - L - R), H - 6, label(points[day ? xs.findLastIndex((v) => v <= L + (k / 3) * (W - L - R) + 0.5) : i][0]), k === 0 ? "start" : k === 3 ? "end" : "middle"));
  }
  const cross = s("line", { y1: T, y2: H - B, class: "cross" }), dot = s("circle", { cx: xs.at(-1), cy: y(last), r: 5, class: "now" });
  if (target >= lo && target <= hi) svg.append(s("line", { x1: L, x2: W - R, y1: y(target), y2: y(target), class: "target" }), text(W - R, y(target) + 13, `${target}원`, "end"));
  svg.append(s("polyline", { points: points.map(([, v], i) => `${xs[i].toFixed(1)},${y(v).toFixed(1)}`).join(" "), class: "line" }), cross, dot);
  const tip = h("div", { className: "yen-tip", "aria-live": "polite" });
  const show = (i) => {
    const x = xs[i], py = y(points[i][1]);
    cross.setAttribute("x1", x); cross.setAttribute("x2", x); cross.classList.add("on");
    dot.setAttribute("cx", x); dot.setAttribute("cy", py);
    tip.replaceChildren(h("b", {}, `${points[i][1].toFixed(1)}원`), h("small", {}, points[i][0]));
    tip.style.left = `${(x / W) * 100}%`; tip.style.top = `${(py / H) * 100}%`;
    tip.className = `yen-tip on${x > W * 0.7 ? " left" : ""}${py < 60 ? " below" : ""}`;
  };
  const move = (e) => {
    const box = svg.getBoundingClientRect(), at = ((e.clientX - box.left) * W) / box.width;
    let i = 0;
    for (let k = 1; k < xs.length; k++) if (Math.abs(xs[k] - at) < Math.abs(xs[i] - at)) i = k;
    pointed = { kind, at: points[i][0], end: i === points.length - 1 };
    show(i);
  };
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerdown", move);
  // 마우스는 그래프를 벗어나면 지우고, 손가락으로 누른 값은 남긴다.
  svg.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    pointed = null;
    tip.className = "yen-tip"; cross.classList.remove("on");
    dot.setAttribute("cx", xs.at(-1)); dot.setAttribute("cy", y(last));
  });
  const kept = pointed?.kind === kind ? pointed.end ? points.length - 1 : points.findIndex((p) => p[0] === pointed.at) : -1;
  if (kept >= 0) show(kept);
  return [h("div", { className: "yen-plot" }, svg, tip), h("p", { className: "muted" }, "그래프에 커서를 올리거나 누르면 그때 값이 보여요.")];
}

const clockOf = (ms) => new Date(ms).toTimeString().slice(0, 5);

export function yenView(app, root) {
  const y = app.extras.yen, rates = app.extras.rates, latest = rates.at(-1), live = liveRate(), rate = rateNow(app.extras);
  const head = h("div", { className: "page-head" }, h("h1", {}, "엔화"));
  if (!y || !rate) return root.replaceChildren(h("div", { className: "page" }, head,
    h("p", {}, app.extrasReady ? "환율 자료가 아직 없어요." : "환율을 불러오는 중이에요.")));
  const now = today(), at = live && clockOf(live.at), waiting = !live && !liveFailed();
  const series = yenSeries(y, rates), prev = series.filter(([d]) => d < (live ? now : latest.date)).at(-1)?.[1];
  if (live) { if (series.at(-1)?.[0] === now) series.pop(); series.push([now, live.rate]); }
  const diff = prev ? rate - prev : 0, gap = ((rate - y.target) / rate) * 100;
  const range = app.ui.yenRange ?? "live", amount = app.ui.yenAmount ?? 100000;
  const set = (change) => { Object.assign(app.ui, change); app.render(); };
  const dots = livePoints().map(([ms, v]) => [clockOf(ms), v, ms]);
  if (range === "day") loadDay(() => app.render());
  // 지난 값 뒤에 방금 받은 시세를 잇는다. 오늘이 아닌 시각에는 "어제"를 붙인다.
  const past = dayPoints().filter(([ms]) => !live || ms < live.at.getTime());
  if (past.length && live) past.push([live.at.getTime(), live.rate]);
  const hourly = past.map(([ms, v]) => [`${new Date(ms).toDateString() === new Date().toDateString() ? "" : "어제 "}${clockOf(ms)}`, v, ms]);
  const cost = (r) => won((amount * r) / 100);
  const side = (name, mark, kind, list) => h("div", { className: `yen-side ${kind}` }, h("h3", {}, `${mark} ${name}`),
    h("ul", {}, list.map(([what, why]) => h("li", {}, h("b", {}, what), h("small", {}, why)))));

  root.replaceChildren(h("div", { className: "page wide yen-page" }, head,
    h("div", { className: "yen-cols" },
      h("section", { className: "yen-now" },
        h("p", { className: "muted" }, live ? `100엔 · ${at}에 받은 시세 (1분마다 새로 받음)` : waiting ? "100엔 · 지금 시세를 받는 중" : `100엔 · ${md(latest.date)} 기준 환율 (지금 시세를 못 받았어요)`),
        h("p", { className: "yen-rate" }, h("strong", {}, waiting ? "…" : `${rate.toFixed(1)}원`),
          !waiting && Math.abs(diff) >= 0.05 && h("span", { className: `chg ${diff > 0 ? "up" : "down"}` }, `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff).toFixed(1)}`)),
        !waiting && h("p", { className: "yen-gap" }, rate <= y.target ? `🎯 ${y.target}원 아래예요` : `🎯 ${y.target}원까지 ${gap.toFixed(1)}% 남음`),
        h("p", { className: "muted" }, `${live && liveSource() ? `${liveSource()} 시세예요. ` : ""}은행에서 바꾸는 값과는 달라요. 등락은 전날 값과 비교해요.`)),
      h("section", { className: "yen-call" },
        h("h2", {}, y.headline),
        h("p", { className: "muted" }, `${md(y.asOf)}에 쓴 분석 (자동으로 안 바뀜) · ${y.market.note} ${y.market.rate.toFixed(1)}원`),
        h("ul", { className: "yen-odds" }, y.odds.map(([what, p]) => h("li", {}, h("span", {}, what), h("b", {}, `약 ${p}%`),
          h("span", { className: "bar", "aria-hidden": "true" }, h("i", { css: { width: `${p}%` } }))))),
        h("p", { className: "muted" }, y.oddsNote))),
    h("section", { className: "yen-chart" },
      title("흐름", segments("기간", [["live", "실시간"], ["day", "1일"], ["year", "1년"], ["long", "2005년부터"]], range, (v) => set({ yenRange: v }))),
      range === "day" ? (hourly.length > 1 ? [...chart(hourly, y.target, "day"), h("p", { className: "muted" }, "지난 24시간의 1시간 간격 값(FXRatesAPI)과 방금 받은 시세예요.")]
        : h("p", { className: "blank" }, dayFailed() ? "지난 하루 값을 못 받았어요. 잠시 뒤 다시 시도해요." : "지난 하루 값을 받는 중이에요."))
        : range !== "live" ? chart(range === "long" ? y.monthly : series, y.target, range)
        : dots.length > 1 ? [...chart(dots, y.target, "live"), h("p", { className: "muted" }, "이 기기에서 화면을 열어 둔 동안 받은 값이에요 (최근 24시간). 닫아 둔 시간은 선으로만 이어져요.")]
          : h("p", { className: "blank" }, liveFailed() ? "지금 시세를 못 받아 실시간 그래프를 그릴 수 없어요." : "방금부터 1분마다 점이 쌓여요. 잠시만 열어 두세요.")),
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
