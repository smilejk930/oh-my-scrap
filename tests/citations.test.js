import test from "node:test";
import assert from "node:assert/strict";
import { expandGroupedCitations, splitCitations } from "../src/utils/citations.js";
import { buildSharedSpaceSnapshot } from "../src/utils/sharedSpaceSnapshot.js";

const A = "v8TgerWNaRAz9s81m3oW";
const B = "MQHTt150IiYSCkoIR8zx";
const UNKNOWN = "2IPRcE0huBVeJSC6SEdO";
const VARIANTS = [
  `[ID:${A}]`,
  `[ID: ${A}]`,
  `[ID:${A}, ${B}]`,
  `[Source 1 | ID:${A}]`,
  `[Source 1, ID:${B}]`,
  `(ID: ${A})`,
  `[ID:${UNKNOWN}, ${A}]`,
];

test("어떤 형태의 출처 표기도 화면 글자에 스크랩 ID를 남기지 않는다", () => {
  for (const marker of VARIANTS) {
    const shown = splitCitations(expandGroupedCitations(`글 ${marker} 끝`)).filter(
      (part) => typeof part === "string"
    );
    assert.equal(shown.join(""), "글  끝", marker);
  }
});

test("공개 스냅샷에 스크랩 ID를 남기지 않는다", () => {
  for (const marker of VARIANTS) {
    const snapshot = buildSharedSpaceSnapshot({
      space: { name: "공간" },
      artifacts: [{ title: "제목", content: `글 ${marker}`, sourceScrapIds: [A, B] }],
    });
    assert.doesNotMatch(JSON.stringify(snapshot), new RegExp(`${A}|${B}|${UNKNOWN}`), marker);
    assert.match(snapshot.artifacts[0].content, /\[Source 1\]/, marker);
  }
});

test("출처가 아닌 괄호 표기는 그대로 둔다", () => {
  for (const text of ["계정 (ID: admin)", "규격 (S3, 4)", "[Source 2]", "- [ ] 할 일"]) {
    assert.equal(expandGroupedCitations(text), text);
  }
  assert.equal(expandGroupedCitations("[Source 1, 3]"), "[Source 1][Source 3]");
});
