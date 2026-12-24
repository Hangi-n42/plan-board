// 간편 정산. 쓴 돈은 비공개 저장소에만 저장되고 공개 자료에는 들어가지 않는다.
import { dateLabel, FOR_OTHER, num, settle, today } from "./logic.js";
import { h, icon, segments, title, won, yen } from "./ui.js";

const KINDS = ["밥", "간식", "교통", "숙소", "입장료", "쇼핑", "기타"];

export function money(app, root) {
  if (!app.canEdit) {
    return root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "쓴 돈"),
      h("p", {}, "쓴 돈은 공개하지 않아요. 고치기를 켠 사람만 보고 적을 수 있어요."),
      h("p", {}, h("button", { className: "main", onclick: app.settings }, "고치기 켜기"))));
  }
  const rate = num(app.extras.rates.at(-1)?.krw_per_100jpy), list = app.trip.expenses ?? [];
  const sum = settle(list, rate);
  root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "쓴 돈"),
    h("div", { className: "two" }, h("div", {}, result(sum), entry(app, sum, rate)), history(app, list, rate))));
}

function result(sum) {
  if (!sum.total) return null;
  return h("section", { className: "ride" },
    sum.names.length > 2 ? h("p", { className: "error" }, `낸 사람 이름이 ${sum.names.join(", ")} 세 개 이상이라 계산할 수 없어요. 잘못 적은 이름을 고쳐 주세요.`)
      : sum.owe ? [h("p", {}, sum.owe.from ? `${sum.owe.from}님이 ${sum.owe.to}님에게` : `${sum.owe.to}님이 받을 돈`), h("strong", {}, won(sum.owe.amount))]
        : [h("p", {}, "서로 줄 돈이"), h("strong", {}, "없어요")],
    h("p", { className: "muted" }, `모두 ${won(sum.total)}. ${sum.names.map((n) => `${n} ${won(sum.paid[n])}`).join(", ")}`),
    sum.skipped.length > 0 && h("p", { className: "error" }, `금액이나 낸 사람이 없는 ${sum.skipped.length}개는 빼고 계산했어요.`));
}

function entry(app, sum, rate) {
  // 저장하지 않은 입력은 화면을 다시 그려도 남긴다.
  const draft = (app.ui.spend ??= { amount: "", text: "", currency: "JPY", split: "", paidBy: app.me.name, date: "" });
  const people = [...new Set([app.me.name, ...sum.names, ...(app.trip.votes ?? []).map((v) => v.by)])].slice(0, 3);
  const set = (change) => { Object.assign(draft, change); app.render(); };
  const preview = h("p", { className: "muted", "aria-live": "polite" });
  const show = () => {
    const n = num(draft.amount);
    preview.textContent = draft.currency === "JPY" ? (rate ? `${n ? `약 ${won(n * rate / 100)}. ` : ""}100엔에 ${rate.toFixed(1)}원으로 계산해요.` : "환율을 아직 못 받아서 원화로 바꿀 수 없어요.") : "";
  };
  show();
  const bind = (key) => (ev) => { draft[key] = ev.target.value; show(); };
  const button = h("button", { className: "main" }, "적기");
  const message = h("p", { role: "alert", className: "error" });
  return h("section", {}, title("새로 적기"),
    h("form", { onsubmit: async (ev) => {
      ev.preventDefault();
      if (!(num(draft.amount) > 0)) { message.textContent = "금액을 숫자로 적어 주세요."; return; }
      button.disabled = true;
      const item = { id: crypto.randomUUID(), text: draft.text.trim() || "기타", amount: String(num(draft.amount)), currency: draft.currency, paidBy: draft.paidBy.trim(), date: draft.date || today(), split: draft.split };
      if (draft.currency === "JPY" && rate) item.rate = String(rate);
      try {
        await app.save({ action: "save", at: { list: "expenses" }, item, base: null }, "쓴 돈 추가");
        app.ui.spend = null;
        app.render();
      } catch (e) {
        message.textContent = `저장하지 못했어요. 적은 내용은 그대로 있어요. ${app.explain(e)}`;
        button.disabled = false;
      }
    } },
      segments("통화", [["JPY", "엔"], ["KRW", "원"]], draft.currency, (v) => set({ currency: v })),
      h("label", { htmlFor: "m-amount" }, "금액", h("input", { id: "m-amount", inputMode: "decimal", autocomplete: "off", value: draft.amount, required: true, oninput: bind("amount") })), preview,
      h("label", { htmlFor: "m-text" }, "무엇에 썼나요", h("input", { id: "m-text", value: draft.text, maxLength: 60, autocomplete: "off", oninput: bind("text") })),
      h("div", { className: "chips" }, KINDS.map((k) => h("button", { type: "button", "aria-pressed": String(draft.text === k), onclick: () => set({ text: k }) }, k))),
      h("label", { htmlFor: "m-by" }, "낸 사람", h("input", { id: "m-by", value: draft.paidBy, maxLength: 20, required: true, autocomplete: "off", oninput: bind("paidBy") })),
      people.length > 1 && h("div", { className: "chips" }, people.map((n) => h("button", { type: "button", "aria-pressed": String(draft.paidBy === n), onclick: () => set({ paidBy: n }) }, n))),
      segments("나누는 방법", [["", "반반"], [FOR_OTHER, "상대 몫을 대신 냄"]], draft.split, (v) => set({ split: v })),
      h("label", { htmlFor: "m-date" }, "날짜", h("input", { id: "m-date", type: "date", value: draft.date || today(), oninput: bind("date") })),
      message, button));
}

function history(app, list, rate) {
  const sorted = [...list].reverse().sort((a, b) => ((a.date || "") < (b.date || "") ? 1 : -1));
  return h("section", {}, title("적은 내용"),
    list.length ? h("ul", { className: "rows" }, sorted.map((e) => {
      const n = num(e.amount), jpy = e.currency === "JPY", per = num(e.rate) ?? rate;
      return h("li", {}, h("button", { onclick: () => app.edit({ list: "expenses" }, e) },
        h("span", {}, e.text, h("small", {}, [dateLabel(e.date), e.paidBy && `${e.paidBy} 냄`, e.split].filter(Boolean).join(", "))),
        h("b", {}, n === null ? e.amount : jpy ? yen(n) : won(n), jpy && per && n !== null && h("small", {}, won(n * per / 100)))));
    })) : h("p", { className: "blank" }, "아직 적은 게 없어요. 쓸 때마다 적어 두면 서로 줄 돈을 계산해 드려요."),
    h("p", { className: "muted" }, icon("check"), "이 내용은 비공개 저장소에만 저장돼요. 카드 결제액은 카드사 환율 때문에 조금 다를 수 있어요."));
}
