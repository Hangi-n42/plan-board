// 판매처·항공사 아이콘. logos/ 에 그 회사 아이콘 파일이 있는 곳만 그림을 쓰고, 없으면 이름 첫 글자를 보인다.
import { h } from "./ui.js";

const NAMES = {
  google: ["구글", "구글 항공권"], naver: ["네이버"], skyscanner: ["스카이스캐너"], kayak: ["카약"], agoda: ["아고다"],
  tripdotcom: ["트립닷컴", "Trip.com"], expedia: ["익스피디아", "Expedia"], booking: ["Booking.com"], kiwi: ["Kiwi.com"],
  myrealtrip: ["마이리얼트립"], mytrip: ["마이트립", "Mytrip"], gotogate: ["고투게이트", "Gotogate"], traveloka: ["트래블로카"],
  nol: ["NOL(인터파크)"], hanatour: ["하나투어", "Hana Tour"], modetour: ["모두투어"], verygoodtour: ["참좋은여행"],
  ybtour: ["노랑풍선"], tourvis: ["투어비스", "Tourvis Global"], onlinetour: ["온라인투어"], webtour: ["웹투어"],
  KE: ["대한항공"], LJ: ["진에어"], "7C": ["제주항공"], BX: ["에어부산"], TW: ["티웨이항공"], ZE: ["이스타항공"], RS: ["에어서울"], OZ: ["아시아나"],
};
// logos/ 에 실제로 있는 파일
export const LOGOS = {
  "7C": "7C.png", BX: "BX.png", KE: "KE.png", LJ: "LJ.png", OZ: "OZ.png", RS: "RS.png", TW: "TW.png", agoda: "agoda.png", booking: "booking.png", expedia: "expedia.svg", google: "google.svg", gotogate: "gotogate.png", hanatour: "hanatour.png", kayak: "kayak.jpg", kiwi: "kiwi.png", modetour: "modetour.jpg", myrealtrip: "myrealtrip.png", naver: "naver.svg", nol: "nol.png", onlinetour: "onlinetour.png", skyscanner: "skyscanner.png", tourvis: "tourvis.png", traveloka: "traveloka.png", tripdotcom: "tripdotcom.svg", verygoodtour: "verygoodtour.png",
};
const IDS = new Map(Object.entries(NAMES).flatMap(([id, names]) => names.map((n) => [n, id])));

export const logoOf = (name) => LOGOS[IDS.get(name)] ?? null;

// 아이콘과 이름. 이름 글자가 함께 있으므로 그림은 화면 낭독기에서 감춘다.
export function brand(name) {
  const file = logoOf(name);
  const mark = file
    ? h("img", { src: `logos/${file}`, alt: "", width: 16, height: 16 })
    : !/미확인/.test(name) && h("i", { "aria-hidden": "true" }, name.slice(0, 1));
  return h("span", { className: "brand", title: name }, mark, name);
}
