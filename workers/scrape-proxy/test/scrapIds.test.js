import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSourceCitations, stripInlineScrapIds } from "../src/scrapIds.js";
import { formatServerWorkerErrorMessage, getServerMessage } from "../src/scraper.js";

const A = "v8TgerWNaRAz9s81m3oW";
const B = "MQHTt150IiYSCkoIR8zx";
const UNKNOWN = "2IPRcE0huBVeJSC6SEdO";

test("답변의 내부 ID는 지우고 스크랩에 있던 내용은 남긴다", () => {
  const known = new Set([A, B]);
  const strip = (text) => stripInlineScrapIds(text, known).text;
  assert.deepEqual(stripInlineScrapIds(`**카시트 [ID:${A}, ${B}]**\n  - 집`, known), {
    text: "**카시트**\n  - 집",
    ids: [A, B],
  });
  assert.equal(strip(`글 (ID: ${UNKNOWN}) 끝`), "글 끝");
  assert.equal(strip(`글 \`${A}\` 및 ${B} 참고`), "글 및 참고");
  for (const text of [
    "관리자 계정 (ID: admin)으로",
    `https://example.com/${A}`,
    "[링크](https://example.com/abcdefghijklmnopqrstuvwxyz)",
    "| a | b |\n|---|---|",
  ]) {
    assert.equal(strip(text), text);
  }
});

test("인사이트의 출처 표기는 모두 [Source N]으로 통일한다", () => {
  const normalize = (text) => normalizeSourceCitations(text, [A, B]);
  assert.equal(normalize(`x [ID:${B}]`), "x [Source 2]");
  assert.equal(normalize(`x [ID:${A}, ${B}]`), "x [Source 1][Source 2]");
  assert.equal(normalize(`x [Source 1 | ID:${A}]`), "x [Source 1]");
  assert.equal(normalize(`x [Source 1, ID:${B}]`), "x [Source 1][Source 2]");
  assert.equal(normalize(`x (ID: ${A})`), "x [Source 1]");
  assert.equal(normalize(`x [ID:${UNKNOWN}] y`), "x y");
  assert.equal(normalize("x [출처 1, 2]"), "x [Source 1][Source 2]");
  for (const text of ["계정 (ID: admin)", "규격 (S3, 4)", "- [ ] 할 일 [Source 1]"]) {
    assert.equal(normalize(text), text);
  }
});

test("오류 원문은 화면 문구로 쓰지 않는다", () => {
  for (const result of [{ error: "AI response blocked by content policy (SAFETY)" }, null]) {
    assert.equal(formatServerWorkerErrorMessage(result, "ko"), getServerMessage("ko", "analyzeFailed"));
  }
  assert.match(formatServerWorkerErrorMessage({ code: "RATE_LIMITED", retryAfterSeconds: 15 }, "ko"), /15초/);
});
