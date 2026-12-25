// 일정 자동 점검. 확실한 문제(bad), 빠듯한 것(warn), 가기 전에 확인할 것(note)을 찾는다.
import { byTime, dateLabel, duration, findPlace, isMove, kindOf, minutes, openOn, pollOf } from "./logic.js";

const MEAL = 40, VISIT = 20, STEP = 5, AIRPORT = 120, ARRIVAL = 60; // 분
const span = (item) => {
  const [from, to] = (item.time ?? "").split("~"), start = minutes(from);
  let end = minutes(to);
  if (end !== null && end < start) end += 1440; // 자정을 넘김
  return { item, start, end };
};
const short = (item) => item.title.replace(/\s*\(.*\)$/, "").replace(/^[^:]{1,20}:\s*/, "");
const hours = (open) => open.map((o) => o.join("~")).join(", ");

export function checkDay(day, { restaurants, places } = {}) {
  const out = [], add = (item, level, text) => out.push({ day: day.id, date: day.date, id: item.id, item, level, text });
  const list = byTime(day.items ?? []).map(span).filter((x) => x.start !== null);
  let area = "";
  list.forEach((x, i) => {
    const { item, start, end } = x, next = list[i + 1], kind = kindOf(item.title), move = isMove(item);
    const place = findPlace(item, places);
    // 이동 없이 다른 동네로 넘어가는지
    if (move) area = (places?.places ?? []).map((p) => p.area).find((a) => a && item.title.split("→")[1].includes(a)) ?? "";
    else if (place?.area) {
      if (area && area !== place.area) add(item, "bad", `${area}에서 ${place.area}까지 가는 이동이 일정에 없어요.`);
      area = place.area;
    }
    if (next) {
      const left = next.start - (end ?? start), name = short(next.item);
      const need = end !== null || move ? 0 : kind === "utensils" ? MEAL : kind === "luggage" ? STEP : VISIT;
      if (end !== null && left < 0) add(item, "bad", `다음 일정(${name})과 ${duration(-left)} 겹쳐요.`);
      else if (left < need) add(item, left === 0 ? "bad" : "warn", left === 0 ? `다음 일정(${name})과 시작 시각이 같아요.` : `${kind === "utensils" ? "식사" : "둘러볼"} 시간이 이동까지 합쳐 ${duration(left)}뿐이에요. 다음은 ${name}.`);
      else if (kindOf(next.item.title) === "plane" && left < AIRPORT) add(next.item, "warn", `앞 일정이 끝나고 비행기 출발까지 ${duration(left)}이에요. 국제선은 2시간 전 공항 도착이 안전해요.`);
      else if (kind === "plane" && move && left < ARRIVAL) add(item, "warn", `내려서 다음 일정까지 ${duration(left)}이에요. 입국 심사와 짐 찾기에 더 걸릴 수 있어요.`);
      else if (move && end !== null && left < STEP) add(next.item, "warn", `내린 뒤 ${left ? `${duration(left)} 만에` : "바로"} 시작해요. 걸어갈 시간이 빠듯해요.`);
    }
    if (move) return;
    const shop = pollOf(item, restaurants)?.current ?? place;
    if (!shop) return;
    const state = openOn(shop, day.date, restaurants?.holidays);
    if (state === "closed") return add(item, "bad", `${dateLabel(day.date)}은 쉬는 날이에요.`);
    if (state === "unknown") add(item, "note", "쉬는 날이 일정하지 않아요. 전날 여는지 확인하세요.");
    if (!shop.open?.length) return;
    const windows = shop.open.map(([a, b]) => [minutes(a), minutes(b)]);
    const now = windows.find(([a, b]) => start >= a && start < b);
    if (!now) add(item, "bad", `${item.time.split("~")[0]}에는 문을 열지 않아요. 영업시간은 ${hours(shop.open)}이에요.`);
    else if (now[1] - start < (kind === "utensils" ? MEAL : 30)) add(item, "warn", `문 닫기 ${duration(now[1] - start)} 전에 도착해요. 영업시간은 ${hours(shop.open)}이에요.`);
  });
  return out;
}

const ORDER = { bad: 0, warn: 1, note: 2 };
export const LEVELS = { bad: "고쳐야 해요", warn: "빠듯해요", note: "확인하세요" };
export const checkPlan = (plan, extras) => plan.days.flatMap((d) => checkDay(d, extras)).sort((a, b) => ORDER[a.level] - ORDER[b.level]);
