// 화면 조각. 사용자가 적은 글자는 모두 textContent로만 넣는다.

export const $ = (id) => document.getElementById(id);

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "css") for (const [name, value] of Object.entries(v)) el.style.setProperty(name, value);
    else if (k in el) el[k] = v;
    else if (v !== false) el.setAttribute(k, v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false && c !== ""));
  return el;
}

const SVG = "http://www.w3.org/2000/svg";
export function s(tag, props = {}, ...children) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

export function icon(name) {
  return s("svg", { class: "icon", "aria-hidden": "true" }, s("use", { href: `#i-${name}` }));
}

export function photo(p, className = "") {
  if (!p) return h("div", { className: `photo empty ${className}`, "aria-hidden": "true" });
  const img = h("img", { src: p.url, alt: p.alt ?? "", decoding: "async", crossOrigin: "anonymous", referrerPolicy: "no-referrer" });
  if (p.focus) img.style.objectPosition = p.focus;
  const box = h("div", { className: `photo ${className}` }, img);
  img.addEventListener("error", () => { img.remove(); box.classList.add("empty"); });
  return box;
}

export function segments(label, options, value, pick) {
  return h("div", { className: "segments", role: "group", "aria-label": label }, options.map(([id, text]) =>
    h("button", { type: "button", "aria-pressed": String(id === value), onclick: () => pick(id) }, text)));
}

export const external = (href, ...children) =>
  h("a", { href, target: "_blank", rel: "noopener noreferrer" }, ...children);

export const isApple = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const won = (n) => `${Math.round(n).toLocaleString("ko-KR")}원`;
export const yen = (n) => `${Math.round(n).toLocaleString("ko-KR")}엔`;
export const title = (text, more) => h("div", { className: "section-title" }, h("h2", {}, text), more);
export const link = (href, text) => h("a", { href, className: "more" }, text, icon("chevron-right"));

let timer;
export function toast(text, action, run) {
  const box = $("toast");
  box.replaceChildren(h("span", {}, text), action
    ? h("button", { onclick: () => { box.classList.remove("on"); run(); } }, action) : "");
  box.classList.add("on");
  clearTimeout(timer);
  timer = setTimeout(() => box.classList.remove("on"), action || text.length > 30 ? 7000 : 2600);
}

// 적던 내용이 있으면 닫는 방법을 알려 주고 true
export function keepOpen() {
  const dialog = $("dialog");
  if (!dialog.dataset.typed) return false;
  if (!$("typed-notice")) dialog.querySelector(".sheet-head").after(h("p", { id: "typed-notice", role: "alert", className: "error" }, "적던 내용이 있어요. 저장하지 않고 닫으려면 위의 ‘닫기’를 누르세요."));
  dialog.scrollTo({ top: 0 });
  return true;
}

export function sheet(title, ...children) {
  const dialog = $("dialog");
  delete dialog.dataset.typed;
  dialog.replaceChildren(
    h("div", { className: "sheet-head" }, h("h2", { id: "dialog-title" }, title),
      h("button", { type: "button", className: "ghost", "aria-label": "닫기", onclick: () => dialog.close() }, "닫기")),
    ...children.flat(2).filter(Boolean));
  if (!dialog.open) dialog.showModal();
}

// 되풀이되는 말은 이모티콘으로. 뜻은 tagLegend 와 읽어 주는 이름(aria-label)에 남긴다.
export const TAGS = {
  paid: ["💳", "결제 화면에서 확인"],
  list: ["🏷️", "목록가 (결제 전 확인 안 됨)"],
  auto: ["🤖", "자동 수집"],
  manual: ["👀", "직접 확인"],
  bagYes: ["🧳✅", "위탁수하물 포함"],
  bagHalf: ["🧳½", "위탁수하물 일부 포함"],
  bagUnknown: ["🧳❔", "수하물 미확인"],
  bagNo: ["🧳❌", "수하물 미포함"],
  noTime: ["🕒❔", "출발 시각 미확인"],
};
export const bagTag = (baggage) => tag(baggage === "포함" ? "bagYes" : baggage === "일부 포함" ? "bagHalf" : baggage === "미포함" ? "bagNo" : "bagUnknown");
export const timeText = (time) => !time.includes("시각 미확인") ? time : h("span", {}, time.startsWith("오전") ? "오전 " : "", tag("noTime"));
export function tag(key, text) {
  const [mark, label] = TAGS[key];
  return h("span", { className: "tag", title: label },
    h("span", { role: "img", "aria-label": label }, mark), text && h("span", { "aria-hidden": "true" }, ` ${text}`));
}
export const tagLegend = () => h("ul", { className: "tag-legend", "aria-label": "이모티콘 뜻" },
  Object.values(TAGS).map(([mark, label]) => h("li", {}, h("span", { "aria-hidden": "true" }, mark), ` ${label}`)));

// 직전에 본 값보다 오르면 빨간 ▲, 내리면 초록 ▼. 비교할 값이 없으면 아무것도 안 보인다.
export function change(trend, row) {
  const c = trend?.change;
  if (!c || row.verified || !row.at.startsWith(c.to)) return null;
  const n = Math.abs(c.diff).toLocaleString("ko-KR");
  const [kind, text, label] = c.diff > 0 ? ["up", `▲ ${n}`, `${n}원 오름`] : c.diff < 0 ? ["down", `▼ ${n}`, `${n}원 내림`] : ["same", "– 그대로", "변동 없음"];
  return h("span", { className: `chg ${kind}`, role: "img", "aria-label": `직전(${Number(c.from.slice(5, 7))}/${Number(c.from.slice(8, 10))})보다 ${label}` }, text);
}
