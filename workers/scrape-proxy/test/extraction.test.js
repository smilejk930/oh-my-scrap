// 운영과 같은 workerd의 HTMLRewriter로 본문 추출을 확인합니다.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

const ENTRY = `
  import { parseHtmlWithRewriter } from "./scraper.js";
  export default {
    async fetch(request) {
      return Response.json(await parseHtmlWithRewriter(await request.text(), "https://example.com/"));
    },
  };`;
const sourceModule = (path) => ({
  type: "ESModule",
  path,
  contents: readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8"),
});
let mf;

before(() => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      compatibilityDate: "2025-03-01",
      modules: [
        { type: "ESModule", path: "entry.js", contents: ENTRY },
        ...["scraper.js", "firestore.js", "compliance.js", "mapLinks.js"].map(sourceModule),
      ],
    })
  );
});
after(() => mf?.dispose());

const extract = async (body) => {
  const res = await mf.dispatchFetch("https://example.com/", {
    method: "POST",
    body: `<html><head><title>T</title></head><body>${body}</body></html>`,
  });
  return (await res.json()).bodyText;
};
const BODY = "본문 내용입니다. ".repeat(40);

test("site menus, page header and footer are left out", async () => {
  const text = await extract(
    `<header><ul><li>HEAD</li></ul></header><nav><li>MENU</li></nav><div><p>${BODY}</p></div><footer><p>FOOT</p></footer>`
  );
  assert.ok(text.startsWith("본문 내용"));
  assert.doesNotMatch(text, /HEAD|MENU|FOOT/);
});

test("a header inside the article keeps its title", async () => {
  const text = await extract(`<article><header><h1>TITLE</h1></header><p>${BODY}</p></article>`);
  assert.match(text, /^TITLE/);
});

for (const [name, html] of [
  ["content placed in a header", `<header><p>${BODY}</p></header><p>short</p>`],
  ["a nav that is never closed", `<nav><li>MENU</li><div><p>${BODY}</p></div>`],
]) {
  test(`${name} is not lost`, async () => {
    assert.match(await extract(html), /본문 내용입니다/);
  });
}
