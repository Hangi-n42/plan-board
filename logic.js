// 화면과 상관없는 계산만 모은 파일. 테스트: node --test site/logic.test.mjs

export const LISTS = ["decisions", "bookings", "packing", "expenses"];

export function blankTrip() {
  return { version: 1, activePlan: "", plans: [], decisions: [], bookings: [], packing: [], expenses: [] };
}

export function getList(trip, at) {
  if (LISTS.includes(at.list)) return (trip[at.list] ??= []);
  const day = trip.plans?.find((p) => p.id === at.plan)?.days?.find((d) => d.id === at.day);
  return day ? (day.items ??= []) : null;
}

export class Conflict extends Error {
  constructor(current) {
    super("conflict");
    this.current = current; // 깃허브에 있는 최신 항목. 지워졌으면 null
  }
}

const canonical = (v) =>
  Array.isArray(v) ? v.map(canonical)
    : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]))
      : v;
export const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

// 최신 데이터에 "항목 하나의 변경"만 얹는다. 다른 사람이 다른 항목을 바꾼 것은 그대로 남는다.
// base: 고치기 시작할 때 보던 항목. 새 항목이면 null.
export function applyChange(trip, { action, at, item, base }) {
  const next = structuredClone(trip);
  if (action === "activePlan") {
    next.activePlan = item;
    return next;
  }
  const list = getList(next, at);
  if (!list) throw new Conflict(null);
  const i = list.findIndex((x) => x.id === (base ?? item).id);
  if (action === "delete") {
    if (i < 0) return next;
    if (!same(list[i], base)) throw new Conflict(list[i]);
    list.splice(i, 1);
    return next;
  }
  if (!base) {
    if (i < 0) list.push(item);
    return next;
  }
  if (i < 0) throw new Conflict(null);
  if (!same(list[i], base) && !same(list[i], item)) throw new Conflict(list[i]);
  list[i] = item;
  return next;
}

export function byTime(items) {
  const key = (x) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(x.time ?? "");
    return m ? Number(m[1]) * 60 + Number(m[2]) : 9999;
  };
  return [...items].sort((a, b) => key(a) - key(b));
}

export function totals(expenses) {
  const out = {};
  for (const e of expenses) {
    const n = Number(String(e.amount).replace(/[^\d.-]/g, ""));
    if (n) out[e.currency || "KRW"] = (out[e.currency || "KRW"] ?? 0) + n;
  }
  return out;
}

export function encodeText(text) {
  const bytes = new TextEncoder().encode(text);
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

export function decodeText(b64) {
  return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
}

export function priceSection(readme) {
  return /<!-- auto:start -->([\s\S]*?)<!-- auto:end -->/.exec(readme)?.[1].trim() ?? "";
}

// 주소의 # 뒤는 서버로 전송되지 않는다.
export function readInvite(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  return { repo: p.get("repo") ?? "", key: p.get("key") ?? "" };
}
export const makeInvite = (page, repo, key) => `${page}#${new URLSearchParams({ repo, key })}`;
