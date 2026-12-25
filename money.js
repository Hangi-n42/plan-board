// 간편 정산. 쓴 돈은 비공개 저장소에만 저장되고 공개 자료에는 들어가지 않는다.
import { budgetOf, Conflict, dateLabel, FOR_OTHER, num, settle, SPEND, today } from "./logic.js";
import { h, icon, segments, title, toast, won, yen } from "./ui.js";


export function money(app, root) {
  if (!app.canEdit) {
    return root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "쓴 돈"),
      h("p", {}, "쓴 돈은 공개하지 않아요. 고치기를 켠 사람만 보고 적을 수 있어요."),
      h("p", {}, h("button", { className: "main", onclick: app.settings }, "고치기 켜기"))));
  }
  const rate = num(app.extras.rates.at(-1)?.krw_per_100jpy), list = app.trip.expenses ?? [];
  const sum = settle(list, rate), b = budget(app);
  root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "쓴 돈"),
    b && left(b), h("div", { className: "two" }, h("div", {}, entry(app, sum, rate), result(sum)), h("div", {}, b && versus(app, b), history(app, list, rate)))));
}

// 지금 기준으로 삼은 일정의 예상 비용과 쓴 돈. 환율이 없으면 계산하지 않는다.
export function budget(app, now = today()) {
  const plan = app.trip.plans.find((p) => p.id === app.trip.activePlan) ?? app.trip.plans[0], rate = num(app.extras.rates.at(-1)?.krw_per_100jpy);
  return app.canEdit && plan && rate ? budgetOf(plan, app.trip.expenses ?? [], { rate, now, limit: num(limitOf(app)?.amount) }) : null;
}
const limitOf = (app) => (app.trip.budget ?? []).find((b) => b.id === "limit");

export function left(b) {
  const on = b.today, over = (on ? b.left : b.rest) < 0, n = Math.abs(on ? b.left : b.rest);
  return h("section", { className: `left ${over ? "over" : ""}` },
    h("p", {}, on ? (over ? "오늘까지 둘이 넘게 쓴 돈" : "오늘 둘이 더 쓸 수 있는 돈") : over ? "예산을 넘은 돈" : "둘이 현지에서 쓸 수 있는 돈"),
    h("strong", {}, won(n)),
    meter(b.used, b.total),
    h("p", { className: "muted" }, `${won(b.total)} 가운데 ${won(b.used)} 썼어요.${on ? ` 오늘은 ${won(b.usedToday)}.` : ""}${on && !over ? " 남은 날에 쓰기로 한 돈은 빼 뒀어요." : ""}`));
}
const meter = (n, all) => h("span", { className: `meter ${n > all ? "over" : ""}`, "aria-hidden": "true" }, h("i", { css: { width: `${all ? Math.min(100, (n / all) * 100) : 0}%` } }));

function versus(app, b) {
  const old = limitOf(app), input = h("input", { id: "m-limit", inputMode: "numeric", autocomplete: "off", value: app.ui.limit ?? old?.amount ?? "", placeholder: String(Math.round(b.planned)), oninput: (ev) => { app.ui.limit = ev.target.value; } });
  return h("section", {}, title("예상과 비교"),
    h("ul", { className: "versus" }, b.kinds.map((k) => h("li", {}, h("div", {}, h("b", {}, k.kind), h("span", {}, `${won(k.spent)} / ${k.expect ? won(k.expect) : "예상 없음"}`)), meter(k.spent, k.expect)))),
    h("p", { className: "muted" }, "두 사람 몫이에요. 예상은 지금 정한 일정에 적힌 비용이라 쇼핑과 간식은 거의 들어 있지 않아요."),
    h("details", {}, h("summary", {}, old ? "정한 예산 바꾸기" : "예산을 직접 정하기"),
      h("form", { onsubmit: (ev) => {
        ev.preventDefault();
        const n = num(input.value), at = { list: "budget" };
        if (input.value.trim() && !(n > 0)) return toast("금액을 숫자로 적어 주세요");
        app.ui.limit = undefined;
        if (n) app.quickSave({ action: "save", at, base: old ?? null, item: { id: "limit", amount: String(n) } }, "예산 정하기", () => toast("예산을 정했어요"));
        else if (old) app.quickSave({ action: "delete", at, base: old, item: old }, "예산 지우기", () => toast("일정의 예상 비용으로 계산해요"));
      } }, h("label", { htmlFor: "m-limit" }, "둘이 현지에서 쓸 돈 (원, 숙소와 항공권 빼고)", input), h("button", {}, "정하기")),
      h("p", { className: "muted" }, "비워 두면 일정에 적힌 비용을 예산으로 봐요.")));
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
  const draft = (app.ui.spend ??= { amount: "", text: "", currency: "JPY", split: "", kind: "먹는 것", paidBy: app.me.name, date: "" });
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
  button.disabled = Boolean(draft.busy);
  const message = h("p", { role: "alert", className: "error" }, draft.error);
  return h("section", {}, title("새로 적기"),
    h("form", { onsubmit: async (ev) => {
      ev.preventDefault();
      if (!(num(draft.amount) > 0)) { message.textContent = "금액을 숫자로 적어 주세요."; return; }
      if (draft.busy) return;
      // 저장하는 동안 화면이 다시 그려지므로 상태를 draft에 둔다. id를 그대로 써서, 응답만 끊긴 뒤 다시 눌러도 두 번 적히지 않는다.
      Object.assign(draft, { busy: true, error: "", id: draft.id ?? crypto.randomUUID() });
      const item = { id: draft.id, text: draft.text.trim() || draft.kind, kind: draft.kind, amount: String(num(draft.amount)), currency: draft.currency, paidBy: draft.paidBy.trim(), date: draft.date || today(), split: draft.split };
      if (draft.currency === "JPY" && rate) item.rate = String(rate);
      try {
        const put = (base) => app.save({ action: "save", at: { list: "expenses" }, item, base }, "쓴 돈 추가");
        await put(null).catch((e) => { if (e instanceof Conflict && e.current) return put(e.current); throw e; }); // 이미 저장된 것을 고쳐서 다시 눌렀다
        app.ui.spend = null;
      } catch (e) {
        Object.assign(draft, { busy: false, error: `저장하지 못했어요. 적은 내용은 그대로 있고, 다시 눌러도 두 번 적히지 않아요. ${app.explain(e)}` });
      }
      app.render();
    } },
      segments("통화", [["JPY", "엔"], ["KRW", "원"]], draft.currency, (v) => set({ currency: v })),
      h("label", { htmlFor: "m-amount" }, "금액", h("input", { id: "m-amount", inputMode: "decimal", autocomplete: "off", value: draft.amount, required: true, oninput: bind("amount") })), preview,
      h("div", { className: "chips", role: "group", "aria-label": "종류" }, SPEND.map((k) => h("button", { type: "button", "aria-pressed": String(draft.kind === k), onclick: () => set({ kind: k }) }, k))),
      h("label", { htmlFor: "m-text" }, "무엇에 썼나요 (비워도 돼요)", h("input", { id: "m-text", value: draft.text, maxLength: 60, autocomplete: "off", oninput: bind("text") })),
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
