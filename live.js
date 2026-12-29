// 지금 원/엔 시세(100엔당 원). 화면이 열려 있는 동안 1분마다 받고, 받은 값은 이 기기에 하루치를 남겨 실시간 그래프로 쓴다.
import { num } from "./logic.js";

// 보안 프로그램이나 인터넷망이 한 곳을 막아도 보이게, 앞에서부터 차례로 받는다. 되는 곳은 다음에도 먼저 부른다.
const SOURCES = [
  ["Coinbase", "https://api.coinbase.com/v2/exchange-rates?currency=JPY", (d) => Number(d.data.rates.KRW)],
  ["FXRatesAPI", "https://api.fxratesapi.com/latest?base=JPY&currencies=KRW", (d) => Number(d.rates.KRW)],
  ["마나나", "https://api.manana.kr/exchange/rate/KRW/JPY.json", (d) => Number(d[0].rate)],
];
let first = 0;
const EVERY = 60000, FRESH = 30 * 60000, DAY = 864e5, KEY = "trip.yen";
let points = load(), failed = false, asked = 0, started = false;

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)).filter(([t, v]) => Date.now() - t < DAY && v > 300 && v < 2000); } catch { return []; }
}

export const livePoints = () => points;
// 마지막 값을 어디서 받았는지.
export const liveSource = () => points.at(-1)?.[2] ?? "";
// 30분 넘게 묵은 값은 지금 시세라고 하지 않는다.
export function liveRate() {
  const [at, rate] = points.at(-1) ?? [];
  return at && Date.now() - at < FRESH ? { at: new Date(at), rate } : null;
}
export const liveFailed = () => failed;
// 비용 계산에 쓰는 환율. 시세를 못 받으면 하루 한 번 모으는 기준 환율을 쓴다.
export const rateNow = (extras) => liveRate()?.rate ?? num(extras.rates.at(-1)?.krw_per_100jpy);

async function refresh(changed) {
  if (document.hidden || Date.now() - asked < EVERY - 5000) return;
  asked = Date.now();
  const before = liveRate()?.rate, was = failed;
  failed = true;
  for (let n = 0; n < SOURCES.length; n++) {
    const i = (first + n) % SOURCES.length, [name, url, pick] = SOURCES[i];
    try {
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      const rate = Math.round(pick(await res.json()) * 100000) / 1000;
      if (!res.ok || !(rate > 300 && rate < 2000)) continue;
      points = [...points.filter(([t]) => Date.now() - t < DAY), [Date.now(), rate, name]];
      failed = false;
      first = i;
      try { localStorage.setItem(KEY, JSON.stringify(points)); } catch { /* 저장이 안 되면 이번에 받은 것만 쓴다 */ }
      break;
    } catch { /* 다음 곳을 부른다 */ }
  }
  changed({ moved: liveRate()?.rate !== before || failed !== was });
}

export function watchRate(changed) {
  if (started) return;
  started = true;
  refresh(changed);
  setInterval(() => refresh(changed), 5000);
  document.addEventListener("visibilitychange", () => refresh(changed));
}
