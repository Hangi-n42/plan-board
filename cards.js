// 점원에게 보여 주는 일본어 카드. 예약한 이름은 이 기기에만 저장한다.
import { cardsFor } from "./logic.js";
import { h, icon, sheet } from "./ui.js";

const NAME = "trip.booking-name";
const savedName = () => { try { return localStorage.getItem(NAME) ?? ""; } catch { return ""; } };

export function showCard(card) {
  const name = h("p", { className: "card-name", lang: "ja" });
  const fill = (value) => { name.textContent = value ? `予約名：${value}` : ""; name.hidden = !value; };
  fill(savedName());
  sheet(card.ko,
    h("p", { className: "card-ja", lang: "ja" }, card.ja),
    card.name && name,
    h("p", { className: "card-read" }, card.read),
    card.name && h("label", { className: "card-input" }, "예약한 이름 (이 기기에만 저장돼요. 여권과 같은 영문으로)",
      h("input", { value: savedName(), maxLength: 40, autocomplete: "off", autocapitalize: "characters", oninput: (ev) => {
        const value = ev.target.value.trim();
        localStorage.setItem(NAME, value);
        fill(value);
      } })));
}

const button = (card) => h("button", { onclick: () => showCard(card) }, h("span", {}, card.ko, h("small", { lang: "ja" }, card.ja)), icon("chevron-right"));

export const cardRows = (cards) => h("ul", { className: "rows" }, cards.map((c) => h("li", {}, button(c))));

// 이 일정에서 쓸 만한 카드
export function cardsBlock(item, phrases) {
  const cards = cardsFor(item, phrases);
  return cards.length ? h("section", { className: "cards" }, h("h3", {}, "점원에게 보여 줄 일본어"), cardRows(cards)) : null;
}
