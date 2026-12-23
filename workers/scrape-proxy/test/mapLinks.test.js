// 네이버 지도·카카오맵 공유 링크는 AI 없이 상호나 길찾기 정보만 저장합니다. 주소는 실제 공유 링크가 이동하는 곳입니다.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { cleanMapPlaceName, parseMapLink } from "../src/mapLinks.js";
import { toReadablePageUrl } from "../src/scraper.js";
import { createHarness, json } from "./helpers/workerHarness.js";

const NAVER_PLACE = "https://map.naver.com?app=Y&pinType=site&appMenu=location&pinId=1994921085&menu=location&version=2";
const NAVER_PAGE = "https://pcmap.place.naver.com/place/1994921085/home";
const NAVER_FINAL = "https://pcmap.place.naver.com/restaurant/1994921085/home";
const KAKAO_PLACE = "https://applink.map.kakao.com/place?id=20438571&t_src=share&t_obj=place";
const KAKAO_PAGE = "https://place.map.kakao.com/20438571";
const naverRoute = (type, to) =>
  `https://map.naver.com?eText=${encodeURIComponent(to)}&appMenu=route&routeType=${type}&sText=${encodeURIComponent("가리봉동 133-72")}&menu=route`;
const kakaoRoute = (target, to) =>
  `https://map.kakao.com/?map_type=TYPE_MAP&target=${target}&rt1=${encodeURIComponent("가리봉동 127-30")}&rt2=${encodeURIComponent(to)}`;

const redirect = (location) => () => new Response(null, { status: 301, headers: { Location: location } });
const page = (head, init = {}) => () =>
  new Response(`<head>${head}</head><body></body>`, {
    ...init,
    headers: { "Content-Type": "text/html; charset=utf-8", ...init.headers },
  });
const NAVER_HEAD =
  '<title>네이버 플레이스</title><meta property="og:title" content="꽈배기&amp;호떡 : 네이버\u001c"><meta property="og:description" content="방문자리뷰 218"><meta property="og:image" content="https://img.example.com/n.jpg">';
const KAKAO_HEAD =
  '<title>낭만부대찌개 | 카카오맵</title><meta property="og:title" content="낭만부대찌개"><meta property="og:description" content="서울 구로구 디지털로 288"><meta property="og:image" content="//img.example.com/k.jpg">';

const save = async (routes, body, envOverrides = {}) => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 22, 12) });
  const h = createHarness(envOverrides);
  const requests = [];
  h.page = (url) => {
    if (url.pathname === "/robots.txt" && routes[url.href]) return routes[url.href]();
    if (url.pathname === "/robots.txt") return new Response("", { status: 404 });
    requests.push(url.href);
    return routes[url.href]?.() ?? new Response("", { status: 404 });
  };
  h.gemini = () => json({ error: { message: "AI must not be called" } }, 500);
  try {
    await h.enqueue("u1", "s1", { sourceType: "url", image: undefined, language: "ko", ...body });
    await h.runIngest("u1");
    return {
      doc: h.docs.get("s1"),
      requests,
      aiCalls: h.geminiPayloads.length,
      credits: h.usage("u1")[0]?.credits ?? 0,
      urlChanged: h.patches.some(({ fields }) => "url" in fields),
    };
  } finally {
    h.dispose();
    mock.timers.reset();
  }
};
const assertFree = (result) =>
  assert.deepEqual([result.aiCalls, result.credits, result.urlChanged], [0, 0, false]);

const SHORT = "https://naver.me/abcd1234";
const KAKAO_SHORT = "https://kko.to/abcd1234";

test("map links: addresses are recognized", () => {
  for (const [url, expected] of [
    [NAVER_PLACE, { service: "naver", kind: "place", placeId: "1994921085" }],
    ["https://map.naver.com/p/entry/place/1994921085?c=15", { service: "naver", kind: "place", placeId: "1994921085" }],
    ["https://map.naver.com/p/search/%EA%BD%88/place/1994921085", { service: "naver", kind: "place", placeId: "1994921085" }],
    ["https://m.place.naver.com/restaurant/1994921085/home", { service: "naver", kind: "place", placeId: "1994921085" }],
    [KAKAO_PLACE, { service: "kakao", kind: "place", placeId: "20438571" }],
    ["https://m.place.naver.com/share?id=1994921085&tabsPath=%2Fhome", { service: "naver", kind: "place", placeId: "1994921085" }],
    [
      `https://map.kakao.com/?target=car&rt3=${encodeURIComponent("도착")}&rt2=${encodeURIComponent("경유")}&rt1=${encodeURIComponent("출발")}&rtIds=1,2,3`,
      { service: "kakao", kind: "route", from: "출발", to: "도착", mode: "car" },
    ],
    ["https://map.kakao.com/?itemId=20438571", { service: "kakao", kind: "place", placeId: "20438571" }],
    [
      `https://map.naver.com/p/directions/3ze181,2AIqSM,${encodeURIComponent("출발")},,/3zcuo1,2AI1kX,${encodeURIComponent("도착")},1899828482,PLACE_POI/-/transit?`,
      { service: "naver", kind: "route", from: "출발", to: "도착", mode: "transit" },
    ],
    [naverRoute(9, "도착"), { service: "naver", kind: "route", from: "가리봉동 133-72", to: "도착", mode: null }],
    ["https://map.naver.com/", { service: "naver", kind: "other" }],
    ["https://map.kakao.com/?q=%EC%B9%B4%ED%8E%98", { service: "kakao", kind: "other" }],
    ["https://blog.naver.com/someone/223000000002", null],
    ["https://map.naver.com.example.com/p/entry/place/1", null],
  ]) {
    assert.deepEqual(parseMapLink(url), expected, url);
  }
});

test("map links: places are read from the page that has their details", () => {
  assert.equal(toReadablePageUrl("https://map.naver.com/p/entry/place/1994921085"), NAVER_PAGE);
  assert.equal(toReadablePageUrl(KAKAO_PLACE), KAKAO_PAGE);
  // 사이트가 업종별 주소로 옮겨 주므로 다시 바꾸면 끝없이 돌게 됩니다.
  for (const url of [NAVER_FINAL, KAKAO_PAGE, naverRoute(1, "도착")]) assert.equal(toReadablePageUrl(url), url);
});

test("map links: service names are not place names", () => {
  assert.deepEqual(
    ["카카오맵", "네이버 플레이스", "낭만부대찌개 | 카카오맵", "꽈배기 : 네이버\u001c"].map(cleanMapPlaceName),
    ["", "", "낭만부대찌개", "꽈배기"]
  );
});

for (const [name, url, routes, expected] of [
  ["Naver", SHORT, { [SHORT]: redirect(NAVER_PLACE), [NAVER_PAGE]: redirect(NAVER_FINAL), [NAVER_FINAL]: page(NAVER_HEAD) },
    ["꽈배기&호떡", "방문자리뷰 218", "https://img.example.com/n.jpg"]],
  ["Kakao", KAKAO_SHORT, { [KAKAO_SHORT]: redirect(KAKAO_PLACE), [KAKAO_PAGE]: page(KAKAO_HEAD) },
    ["낭만부대찌개", "서울 구로구 디지털로 288", "https://img.example.com/k.jpg"]],
]) {
  for (const mode of ["create", "reanalyze"]) {
    test(`map links: a ${name} place is saved without AI (${mode})`, async () => {
      const result = await save(routes, { url, ...(mode === "reanalyze" ? { mode } : {}) });
      const { doc } = result;
      assert.deepEqual([doc.title, doc.fullSummary, doc.thumbnail], expected);
      assert.deepEqual([doc.status, doc.contentType, doc.errorMessage], ["ready", "place", null]);
      assertFree(result);
    });
  }
}

for (const [url, target, title, description] of [
  [SHORT, naverRoute(1, "광명 2단지"), "광명 2단지 자동차 길찾기", "가리봉동 133-72 → 광명 2단지"],
  [SHORT, naverRoute(2, "광명 2단지"), "광명 2단지 대중교통 길찾기", "가리봉동 133-72 → 광명 2단지"],
  [SHORT, naverRoute(4, "현대아울렛"), "현대아울렛 도보 길찾기", "가리봉동 133-72 → 현대아울렛"],
  [SHORT, naverRoute(9, "현대아울렛"), "현대아울렛 길찾기", "가리봉동 133-72 → 현대아울렛"],
  [KAKAO_SHORT, kakaoRoute("car", "광명 아파트"), "광명 아파트 자동차 길찾기", "가리봉동 127-30 → 광명 아파트"],
  [KAKAO_SHORT, kakaoRoute("traffic", "광명 아파트"), "광명 아파트 대중교통 길찾기", "가리봉동 127-30 → 광명 아파트"],
  [KAKAO_SHORT, kakaoRoute("walk", "현대아울렛"), "현대아울렛 도보 길찾기", "가리봉동 127-30 → 현대아울렛"],
]) {
  test(`map links: ${new URL(url).hostname} "${title}" comes from the address alone`, async () => {
    const result = await save({ [url]: redirect(target) }, { url });
    assert.deepEqual([result.doc.title, result.doc.fullSummary, result.doc.status], [title, description, "ready"]);
    assert.deepEqual(result.requests, [url]);
    assertFree(result);
  });
}

const BLOCKED_PLACE = { [SHORT]: redirect(NAVER_PLACE), [NAVER_PAGE]: page("", { status: 429 }) };

test("map links: the shared text is used when the place page is blocked", async () => {
  const result = await save(BLOCKED_PLACE, {
    url: SHORT,
    shareContext: { title: "", text: `[네이버지도]\n꽈배기&호떡\n경기 광명시 광명로918번길 4\n${SHORT}` },
  });
  assert.deepEqual([result.doc.title, result.doc.fullSummary], ["꽈배기&호떡", "경기 광명시 광명로918번길 4"]);
  assertFree(result);
});

test("map links: a blocked place without shared text keeps a readable title and the notice", async () => {
  const result = await save(BLOCKED_PLACE, { url: SHORT });
  assert.deepEqual([result.doc.status, result.doc.title, result.doc.fullSummary], ["ready", "네이버 지도 링크", ""]);
  assert.match(result.doc.errorMessage, /접근이 제한/);
  assertFree(result);
});

test("map links: re-analysis keeps the saved text when the place cannot be read", async () => {
  const { doc } = await save(BLOCKED_PLACE, { url: SHORT, mode: "reanalyze" });
  assert.equal(doc.status, "failed");
  assert.equal("title" in doc || "fullSummary" in doc, false);
});

test("map links: an unrecognized map address is followed to the place or route behind it", async () => {
  const link = "https://map.kakao.com/link/map/20438571";
  const place = await save(
    { [link]: redirect("/?itemId=20438571"), [KAKAO_PAGE]: page(KAKAO_HEAD) },
    { url: link }
  );
  assert.deepEqual([place.doc.title, place.requests], ["낭만부대찌개", [link, KAKAO_PAGE]]);
  assertFree(place);

  const to = "https://map.kakao.com/link/to/20438571";
  const route = await save({ [to]: redirect(`/?target=car&rt1=&rt2=${encodeURIComponent("낭만부대찌개")}`) }, { url: to });
  assert.deepEqual([route.doc.title, route.doc.fullSummary], ["낭만부대찌개 자동차 길찾기", "낭만부대찌개"]);
  assertFree(route);
});

test("map links: a map view without a place keeps a readable title and is not summarized", async () => {
  const url = "https://map.kakao.com/?q=cafe";
  const result = await save(
    { [url]: page('<meta property="og:title" content="카카오맵"><meta property="og:description" content="좋은 곳을 함께 찾아가는 지도, 카카오맵">') },
    { url }
  );
  assert.deepEqual([result.doc.title, result.doc.fullSummary], ["카카오맵 링크", ""]);
  assertFree(result);
});

// ---------- 다른 주소로 바꿔 읽어도 원래 사이트의 거부를 지킵니다.

const BLOG = "https://blog.naver.com/someone/223000000002";
const MOBILE_BLOG = "https://m.blog.naver.com/someone/223000000002";
const NAVER_ENTRY = "https://map.naver.com/p/entry/place/1994921085";
const refuseBot = () => new Response("User-agent: OhMyScrapBot\nDisallow: /");

for (const [name, url, routes, host] of [
  ["a short link to a route", SHORT, { [SHORT]: redirect(naverRoute(4, "도착")) }, "map.naver.com"],
  ["a short link to a place", SHORT, { [SHORT]: redirect(NAVER_PLACE), [NAVER_PAGE]: page(NAVER_HEAD) }, "map.naver.com"],
  ["a place address", NAVER_ENTRY, { [NAVER_PAGE]: page(NAVER_HEAD) }, "map.naver.com"],
  ["a short link to a blog post", SHORT, { [SHORT]: redirect(BLOG), [MOBILE_BLOG]: page("<title>글</title>") }, "blog.naver.com"],
  ["a blog post", BLOG, { [MOBILE_BLOG]: page("<title>글</title>") }, "blog.naver.com"],
]) {
  const allowed = url === SHORT ? [SHORT] : [];
  test(`rewritten addresses: ${name} is refused when the original domain is blocked`, async () => {
    const result = await save(routes, { url }, { BLOCKED_DOMAINS: host });
    assert.deepEqual([result.requests, result.doc.fullSummary], [allowed, ""]);
    assert.match(result.doc.errorMessage, /차단된 도메인/);
    assertFree(result);
  });
  test(`rewritten addresses: ${name} is refused when the original robots.txt names our bot`, async () => {
    const result = await save({ ...routes, [`https://${host}/robots.txt`]: refuseBot }, { url });
    assert.deepEqual([result.requests, result.doc.fullSummary], [allowed, ""]);
    assert.match(result.doc.errorMessage, /robots\.txt/);
    assertFree(result);
  });
}
