// 숙소 가격. 지금 정한 일정의 날짜와 맞는 묶음만 보여 준다.
import { addDays, dateLabel, daysBetween, num } from "./logic.js";
import { external, h, icon, title, won, yen } from "./ui.js";

// 이어서 같은 곳에서 자는 날들을 묶는다.
export function staysOf(plan) {
  const out = [];
  for (const d of plan?.days ?? []) {
    const last = out.at(-1);
    if (!d.stay) continue;
    if (last?.place === d.stay && last.checkout === d.date) last.checkout = addDays(d.date, 1);
    else out.push({ place: d.stay, checkin: d.date, checkout: addDays(d.date, 1) });
  }
  return out;
}

export function stay(app, f) {
  const data = app.extras.hotels;
  if (!data?.stays?.length) return h("p", { className: "blank" }, app.extrasReady ? "숙소 가격 자료가 아직 없어요." : "불러오는 중이에요.");
  return h("div", {}, h("p", { className: "muted" }, "둘이 한 방, 머무는 동안의 총액이에요. 하루에 한 번 모아요. 모은 값은 세금이 따로이고 방 종류가 다를 수 있으니 예약 화면에서 다시 확인하세요."),
    staysOf(f.plan).map((s) => {
      const found = data.stays.find((x) => x.place === s.place && x.checkin === s.checkin && x.checkout === s.checkout), nights = daysBetween(s.checkin, s.checkout);
      return h("section", { className: "stay" }, title(`${s.place} ${nights}박`, h("span", { className: "muted" }, `${dateLabel(s.checkin)}~${dateLabel(s.checkout)}`)),
        found?.hotels.length ? h("ul", { className: "hotels" }, [...found.hotels].sort((a, b) => a.price_jpy - b.price_jpy).map((x) => hotel(x, f.rate))) : h("p", { className: "blank" }, "이 날짜로 모은 가격이 아직 없어요."));
    }));
}

function hotel(x, rate) {
  const krw = (n) => rate && `약 ${won(n * rate / 100)}`, past = x.history ?? [], before = num(past.at(-2)?.[1]), diff = before === null ? 0 : x.price_jpy - before;
  const link = external(x.url, "예약 화면 열기", icon("external-link"));
  link.className = "button";
  return h("li", {}, h("h3", {}, x.name),
    h("p", { className: "hotel-price" }, h("strong", {}, yen(x.price_jpy)), h("span", {}, krw(x.price_jpy))),
    h("p", { className: "muted" }, [`${dateLabel(x.at)} ${x.source}`, x.tax && `세금 ${x.tax}`, x.room].filter(Boolean).join(", "), diff !== 0 && h("b", { className: diff < 0 ? "down" : "up" }, ` 지난번보다 ${yen(Math.abs(diff))} ${diff < 0 ? "내렸어요" : "올랐어요"}`)),
    x.direct && h("p", { className: "direct" }, h("b", {}, "직접 본 값 "), `${yen(x.direct.price_jpy)} (${[x.direct.room, x.direct.source, dateLabel(x.direct.at)].filter(Boolean).join(", ")}, 세금 포함)`),
    x.cancel && h("p", { className: "muted" }, `취소: ${x.cancel}`), h("p", {}, link));
}
