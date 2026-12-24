// 식당 고르기와 플랜 B
import { backupsFor, dateLabel, openOn, pollOf, tally } from "./logic.js";
import { external, h, icon, title } from "./ui.js";

const mapUrl = (query) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
const mapLink = (query) => {
  const a = external(mapUrl(query), icon("map-pin"), "지도");
  a.className = "button";
  return a;
};

// 이 일정이 안 될 때 대신 할 것. 접어 두고 누르면 펼친다.
export function planB(item, date, extras) {
  const list = backupsFor(item, date, extras);
  if (!list.length) return null;
  return h("details", { className: "plan-b" }, h("summary", {}, `플랜 B ${list.length}개`),
    h("ul", {}, list.map((b) => h("li", {},
      h("small", {}, b.when), h("strong", {}, b.to), h("p", {}, b.detail),
      (b.state === "unknown" || b.checked === false) && h("p", { className: "unsure" }, b.checked === false ? "[미확인] 가기 전에 확인하세요." : "이날 여는지는 [미확인]이에요."),
      h("p", { className: "links" }, b.query && external(mapUrl(b.query), "지도"), b.status && external(b.status, "운행 상황"), b.url && external(b.url, "자세히"))))));
}

const OPEN = { open: "정기 휴무 아님", closed: "이날 쉼", unknown: "휴무 확인 필요" };

export function food(app, root) {
  const { trip, extras } = app, data = extras.restaurants;
  if (!data) return root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "식당 고르기"), h("p", {}, app.extrasReady ? "식당 자료가 아직 없어요." : "불러오는 중이에요.")));
  const order = [...trip.plans].sort((a, b) => (b.id === trip.activePlan) - (a.id === trip.activePlan));
  // 이 끼니가 들어 있는 일정. 지금 기준으로 삼은 안을 먼저 본다.
  const slot = (poll) => {
    for (const plan of order) for (const day of plan.days) for (const item of day.items ?? []) {
      const found = pollOf(item, data);
      if (found?.poll === poll) return { plan, day, item, current: found.current };
    }
    return null;
  };
  const slots = data.polls.map((poll) => ({ poll, at: slot(poll) })).filter((x) => x.at)
    .sort((a, b) => (a.at.plan !== order[0]) - (b.at.plan !== order[0]) || (a.at.day.date < b.at.day.date ? -1 : a.at.day.date > b.at.day.date ? 1 : 0));
  root.replaceChildren(h("div", { className: "page" }, h("h1", {}, "식당 고르기"),
    app.canEdit ? h("p", { className: "muted" }, "끼니마다 하나씩 골라요. 고른 사람 이름은 고치기를 켠 사람에게만 보여요.")
      : h("p", { className: "muted" }, "투표하려면 처음에 한 번 고치기를 켜야 해요. ", h("button", { className: "text", onclick: app.settings }, "고치기 켜기")),
    h("p", { className: "muted" }, "2월 임시휴무는 모두 [미확인]이에요. 가기 전에 다시 확인하세요."),
    slots.map(({ poll, at }) => meal(app, poll, at, order[0]))));
}

function meal(app, poll, at, active) {
  const { trip, extras } = app, votes = tally(trip.votes, poll.id);
  const time = at.item.time?.split("~")[0];
  return h("section", { className: "meal" },
    title(poll.title, h("span", { className: "tally" }, `${dateLabel(at.day.date)} ${time ?? ""}`)),
    at.plan !== active && h("p", { className: "muted" }, `${at.plan.name}에만 있는 끼니예요.`),
    h("ul", { className: "shops" }, poll.options.map((o) => shop(app, poll, at, o, votes[o.id], openOn(o, at.day.date, extras.restaurants.holidays)))));
}

function shop(app, poll, at, o, vote, open) {
  const mine = (app.trip.votes ?? []).find((v) => v.poll === poll.id && v.by === app.me?.name);
  const chosen = mine?.option === o.id, current = o === at.current, count = vote?.count ?? 0;
  const pick = () => {
    const at = { list: "votes" };
    if (chosen) return app.quickSave({ action: "delete", at, item: mine, base: mine }, `${poll.title} 투표 취소`);
    // 한 사람이 한 끼니에 한 표. 같은 id를 쓰므로 다른 기기에서 눌러도 표가 늘지 않는다.
    const item = { id: `${poll.id}:${app.me.name}`, poll: poll.id, option: o.id, by: app.me.name };
    return app.quickSave({ action: "save", at, base: mine ?? null, item }, `${poll.title} 투표`);
  };
  // 일정 제목의 "점심: " 앞부분은 두고 가게만 바꾼다.
  const swap = () => app.edit({ plan: at.plan.id, day: at.day.id }, at.item, {
    title: `${at.item.title.includes(": ") ? at.item.title.split(": ")[0] : poll.title}: ${o.name}`,
    cost: /\d[\d,]*/.exec(o.price)?.[0].replaceAll(",", "") ?? "",
    note: [o.hours, o.rest, o.note].filter(Boolean).join(". "), place: "" });
  const source = external(o.url, "가게 정보");
  return h("li", { className: chosen ? "mine" : "" },
    h("div", { className: "shop-head" }, h("h3", {}, o.name), h("span", { lang: "ja" }, o.ja)),
    h("p", { className: "tags" }, current && h("b", { className: "state" }, "지금 일정"), h("b", { className: `state ${open === "closed" ? "old" : open === "open" ? "buy" : ""}` }, OPEN[open]),
      count > 0 && h("b", { className: "state votes" }, count >= 2 ? "둘 다 골랐어요" : `${count}표`), vote?.by.length > 0 && h("span", {}, vote.by.join(", "))),
    h("p", {}, o.menu, ", ", h("strong", {}, o.price)),
    h("p", { className: "muted" }, [o.hours, o.rest, o.note].filter(Boolean).join(". ")),
    h("div", { className: "map-links" },
      app.canEdit && h("button", { "aria-pressed": String(chosen), className: chosen ? "main" : "", disabled: open === "closed" && !chosen, onclick: pick }, icon("check"), chosen ? "내가 골랐어요" : "여기로 할래요"),
      app.canEdit && !current && count > 0 && h("button", { onclick: swap }, `${at.plan.name.split(" ")[0]} 일정에 넣기`),
      mapLink(o.query), source));
}
