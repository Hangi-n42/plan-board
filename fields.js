// 고치기 화면의 칸 이름과 종류
import { FOR_OTHER, SPEND } from "./logic.js";

export const FIELDS = {
  item: { title: ["일정", "text", true], time: ["시각 (예: 09:30 또는 09:30~11:00)", "text"], cost: ["1인 비용 (엔)", "number"], note: ["메모 (누구나 볼 수 있어요)", "area"], place: ["지도에서 찾을 이름 (비우면 알아서 찾아요)", "text"] },
  decisions: { text: ["정할 것", "text", true], due: ["언제까지", "date"] },
  bookings: { text: ["예약할 것", "text", true], status: ["상태", ["예약 전", "예약함", "취소"]], due: ["언제까지", "date"], note: ["메모 (공개되지 않아요. 예약번호는 여기에)", "area"] },
  packing: { text: ["준비물", "text", true] },
  targets: { text: ["무엇의 목표 가격인지 (도시 이름이 들어가야 해요)", "text", true], amount: ["1인 목표 가격 (원)", "number", true], note: ["메모 (누구나 볼 수 있어요)", "area"] },
  journal: { text: ["한 줄", "text"], date: ["날짜", "date", true] },
  expenses: { text: ["내용", "text", true], kind: ["종류", SPEND], amount: ["금액", "number", true], currency: ["통화", ["KRW", "JPY"]], paidBy: ["낸 사람", "text"], split: ["나누는 방법", ["반반", FOR_OTHER]], date: ["날짜", "date"] },
};
export const TITLES = { item: "일정", decisions: "정할 것", bookings: "예약", packing: "준비물", expenses: "쓴 돈", targets: "목표 가격", budget: "예산", journal: "여행 기록" };
