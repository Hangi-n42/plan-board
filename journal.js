// 여행 기록. 하루에 사진과 한 줄을 남긴다. 사진은 이 기기에서 줄이면서 찍은 곳과 기기 정보를 지운 뒤 올린다.
import { Conflict, dateLabel, today } from "./logic.js";
import { h, icon, sheet, title, toast } from "./ui.js";

const LONG_SIDE = 1600, MAX = 6;
const urls = new Map(); // 사진 주소. 화면을 다시 그릴 때마다 받지 않는다

// 그림만 새로 그려 저장하므로 원본 파일에 붙어 있던 위치, 시각, 기기 정보는 옮겨지지 않는다.
export async function shrink(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = h("canvas", { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const url = canvas.toDataURL("image/jpeg", 0.82);
  return { url, base64: url.split(",")[1] };
}

export function shot(app, path, alt) {
  const img = h("img", { alt, decoding: "async", loading: "lazy" }), box = h("div", { className: "photo" }, img);
  const load = urls.get(path) ?? app.gh.image(path);
  urls.set(path, load);
  img.addEventListener("error", () => { if (img.src) box.classList.add("empty"); });
  load.then((url) => { img.src = url; }, () => { urls.delete(path); box.classList.add("empty"); });
  return box;
}

const planOf = (app) => app.trip.plans.find((p) => p.id === app.trip.activePlan) ?? app.trip.plans[0];
export const entriesOn = (app, date) => (app.trip.journal ?? []).filter((x) => x.date === date);

export function entry(app, x) {
  return h("article", { className: "memory" },
    x.photos?.length > 0 && h("div", { className: `shots n${Math.min(x.photos.length, 3)}` }, x.photos.map((p, i) =>
      h("button", { "aria-label": "사진 크게 보기", onclick: () => sheet(dateLabel(x.date), shot(app, p, x.text), x.text && h("p", {}, x.text)) }, shot(app, p, x.text || `${dateLabel(x.date)} 사진 ${i + 1}`)))),
    h("div", { className: "memory-text" }, x.text && h("p", {}, x.text),
      app.canEdit && h("small", {}, [x.by, x.private && "둘만 보기"].filter(Boolean).join(", "), h("button", { className: "text", onclick: () => write(app, x.date, x) }, "고치기"))));
}

export function journal(app, root) {
  const plan = planOf(app), now = today(), list = app.trip.journal ?? [];
  const days = [...new Set([...(plan?.days ?? []).map((d) => d.date), ...list.map((x) => x.date)])].filter(Boolean).sort();
  const shown = days.filter((d) => list.some((x) => x.date === d) || (app.canEdit && d <= now));
  root.replaceChildren(h("div", { className: "page narrow" }, h("h1", {}, "여행 기록"),
    app.canEdit && h("p", {}, h("button", { className: "main", onclick: () => write(app, days.includes(now) ? now : days[0] > now ? now : days.at(-1) ?? now) }, icon("camera"), "사진과 한 줄 남기기")),
    !shown.length && h("p", { className: "blank" }, "아직 남긴 기록이 없어요. 여행 중에 하루 한 장씩 남겨 두면 여기에 날짜별로 모여요."),
    shown.map((date) => {
      const day = plan?.days.find((d) => d.date === date), items = entriesOn(app, date);
      return h("section", { className: "memory-day" }, title(`${dateLabel(date)}${day ? ` ${day.title}` : ""}`, app.canEdit && h("button", { className: "ghost", onclick: () => write(app, date) }, icon("plus"), "남기기")),
        items.length ? items.map((x) => entry(app, x)) : h("p", { className: "muted" }, "이날은 아직 비어 있어요."));
    })));
}

// old가 있으면 고치기
export function write(app, date, old = null) {
  let photos = (old?.photos ?? []).map((path) => ({ path })), busy = false;
  const at = { list: "journal" }, id = old?.id ?? crypto.randomUUID(); // 다시 눌러도 같은 기록이 두 개 생기지 않게
  const message = h("p", { role: "alert", className: "error" }), grid = h("div", { className: "picks" });
  const button = h("button", { className: "main" }, "저장"), when = h("input", { id: "j-date", type: "date", required: true, value: old?.date ?? date });
  const text = h("input", { id: "j-text", maxLength: 100, value: old?.text ?? "", autocomplete: "off", placeholder: "오늘 가장 기억나는 것" });
  const secret = h("input", { type: "checkbox", checked: Boolean(old?.private) });
  const files = h("input", { id: "j-files", type: "file", accept: "image/*", multiple: true, className: "file", onchange: async () => {
    message.textContent = "";
    for (const file of [...files.files]) {
      if (photos.length >= MAX) { message.textContent = `사진은 한 번에 ${MAX}장까지예요.`; break; }
      try { photos.push(await shrink(file)); draw(); }
      catch { message.textContent = `${file.name}은 이 브라우저에서 열 수 없는 사진이에요. JPG로 바꿔 다시 골라 주세요.`; }
    }
    files.value = "";
  } });
  const draw = () => grid.replaceChildren(...photos.map((p, i) => h("div", {}, p.url ? h("img", { src: p.url, alt: `고른 사진 ${i + 1}` }) : shot(app, p.path, `사진 ${i + 1}`),
    h("button", { type: "button", "aria-label": `사진 ${i + 1} 빼기`, onclick: () => { photos = photos.filter((x) => x !== p); draw(); } }, icon("trash-2")))),
    h("label", { className: "add-photo", htmlFor: "j-files" }, icon("camera"), "사진 고르기"));
  draw();
  const save = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    if (!photos.length && !text.value.trim()) { message.textContent = "사진이나 한 줄을 남겨 주세요."; return; }
    busy = button.disabled = true;
    message.textContent = "";
    try {
      for (const [i, p] of photos.entries()) {
        if (p.path) continue; // 올리다 끊겼으면 이미 올린 사진은 건너뛴다
        button.textContent = `사진 올리는 중 ${i + 1}/${photos.length}`;
        const path = `journal/${when.value}-${crypto.randomUUID().slice(0, 8)}.jpg`;
        await app.gh.upload(path, p.base64, `${app.me.name}: 여행 사진 추가`);
        p.path = path;
      }
      const item = { id, date: when.value, text: text.value.trim(), photos: photos.map((p) => p.path), by: old?.by ?? app.me.name, ...(secret.checked && { private: true }) };
      await app.save({ action: "save", at, item, base: old }, `${dateLabel(item.date)} 여행 기록 ${old ? "수정" : "추가"}`);
      document.getElementById("dialog").close();
      toast("남겼어요");
    } catch (e) {
      message.textContent = e instanceof Conflict ? "그사이 다른 사람이 이 기록을 고쳤어요. 닫고 다시 열어 주세요." : `저장하지 못했어요. 고른 사진은 그대로 있으니 다시 눌러 주세요. ${app.explain(e)}`;
    }
    busy = button.disabled = false;
    button.textContent = "저장";
  };
  sheet(old ? "기록 고치기" : "여행 기록 남기기", h("form", { onsubmit: save }, grid, files,
    h("label", { htmlFor: "j-text" }, "한 줄", text), h("label", { htmlFor: "j-date" }, "날짜", when),
    h("label", { className: "switch" }, secret, h("span", {}, "둘만 보기", h("small", {}, "켜지 않으면 링크를 가진 누구나 볼 수 있어요. 한번 공개한 사진은 지워도 깃허브 기록에 남을 수 있어요."))),
    h("p", { className: "muted" }, "사진은 크기를 줄이고, 찍은 위치와 기기 정보를 지운 뒤 올려요."),
    message, h("div", { className: "buttons" }, button,
      old && h("button", { type: "button", className: "danger", onclick: () => { document.getElementById("dialog").close(); app.quickSave({ action: "delete", at, base: old, item: old }, `${dateLabel(old.date)} 여행 기록 삭제`, () => toast("지웠어요")); } }, icon("trash-2"), "지우기"))));
}
