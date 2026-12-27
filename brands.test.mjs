import assert from "node:assert";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { LOGOS, logoOf } from "./brands.js";

test("아이콘 파일이 실제로 있고, 모르는 곳은 비운다", () => {
  for (const file of Object.values(LOGOS)) assert.ok(existsSync(new URL(`./logos/${file}`, import.meta.url)), file);
  assert.equal(logoOf("네이버"), "naver.svg");
  assert.equal(logoOf("없는여행사"), null);
});
