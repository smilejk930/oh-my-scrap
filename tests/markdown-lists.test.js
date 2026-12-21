import test from "node:test";
import assert from "node:assert/strict";

import { parseMarkdownBlocks, stripMarkdownToPlainText } from "../src/utils/markdown.js";

/** 목록을 읽기 쉬운 중첩 배열로 바꿉니다. */
const outline = (list) => [
  list.type,
  ...list.items.map((item) =>
    item.children.length ? [item.text, ...item.children.map(outline)] : item.text
  ),
];

test("indented items become a nested list and the parent list continues", () => {
  const md = "- 신청 기간\n- 제출 서류:\n  - 신청서\n  - 확인서\n- 신청 방법";
  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 1);
  assert.deepEqual(outline(blocks[0]), [
    "ul", "신청 기간", ["제출 서류:", ["ul", "신청서", "확인서"]], "신청 방법",
  ]);
  assert.equal(stripMarkdownToPlainText(md), "신청 기간 제출 서류: 신청서 확인서 신청 방법");
});

test("bullets under a numbered item do not restart the numbering", () => {
  const blocks = parseMarkdownBlocks("1. a\n   - x\n   1. y\n2. b");
  assert.deepEqual(blocks.map(outline), [["ol", ["a", ["ul", "x"], ["ol", "y"]], "b"]]);
});

test("flat, slightly misaligned and indented-first lists stay flat", () => {
  for (const md of ["- a\n- b\n- c", "- a\n - b\n- c", "    - a\n- b\n- c"]) {
    assert.deepEqual(parseMarkdownBlocks(md).map(outline), [["ul", "a", "b", "c"]]);
  }
  assert.deepEqual(parseMarkdownBlocks("- a\n1. b").map(outline), [["ul", "a"], ["ol", "b"]]);
});

test("checklists stay separate blocks with their original line numbers", () => {
  const blocks = parseMarkdownBlocks("- a\n  - [ ] todo\n- b");
  assert.deepEqual(blocks.map((b) => b.type), ["ul", "checklist", "ul"]);
  assert.equal(blocks[1].items[0].lineIdx, 1);
});

test("very deep nesting is flattened without losing items", () => {
  const md = Array.from({ length: 300 }, (_, i) => `${"  ".repeat(i)}- n${i}`).join("\n");
  assert.equal(stripMarkdownToPlainText(md).split(" ").length, 300);
});
