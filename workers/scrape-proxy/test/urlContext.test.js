import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readGeminiUsage } from "../src/aiUsage.js";
import { getAlternatePageUrls, toReadablePageUrl } from "../src/scraper.js";
import { createHarness, createVirtualClock, geminiJson, json } from "./helpers/workerHarness.js";

const PAGE_URL = "https://shop.example.com/goods/1";
const SHARE_TEXT = "공유한 글입니다. ".repeat(6);
const LONG_BODY = "본문 내용입니다. ".repeat(30);

const workerTest = (name, envOverrides, fn) =>
  test(name, async () => {
    mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 22, 12) });
    const h = createHarness(envOverrides);
    try {
      await fn(h);
    } finally {
      h.dispose();
      mock.timers.reset();
    }
  });

const html = (head, body = "", init = {}) =>
  new Response(`<head>${head}</head><body>${body}</body>`, {
    ...init,
    headers: { "Content-Type": "text/html; charset=utf-8", ...init.headers },
  });
const redirect = (location) => new Response(null, { status: 302, headers: { Location: location } });
/** routes: 주소 => () => Response. 없는 주소와 robots.txt는 404입니다. */
const site = (h, routes) => {
  h.pageRequests = [];
  h.page = (url) => {
    if (url.pathname === "/robots.txt" && !routes[url.href]) return new Response("", { status: 404 });
    h.pageRequests.push(url.href);
    return routes[url.href]?.() ?? new Response("", { status: 404 });
  };
};
const blocked = (init = {}) => () => html("<title>Forbidden</title>", "", { status: 403, ...init });

/** 구글이 대신 읽는 호출과 일반 요약 호출에 각각 답합니다. */
const google = (h, { result, retrieved = "SUCCESS", readTokens = 8000, summary } = {}) => {
  h.gemini = (payload) => {
    if (!payload.tools) return geminiJson({ title: "글 요약 제목", tags: ["글"], contentType: "general", fullSummary: "글 요약", ...summary });
    const body = result ?? {
      pageTitle: "원래 상품명",
      title: "AI 제목",
      tags: ["상품"],
      contentType: "product",
      fullSummary: "상품 요약",
    };
    return json({
      candidates: [
        {
          content: { parts: [{ text: JSON.stringify(body) }] },
          finishReason: "STOP",
          urlContextMetadata: {
            urlMetadata: [{ retrievedUrl: PAGE_URL, urlRetrievalStatus: `URL_RETRIEVAL_STATUS_${retrieved}` }],
          },
        },
      ],
      usageMetadata: {
        promptTokenCount: 1000,
        toolUsePromptTokenCount: 1000 + readTokens,
        candidatesTokenCount: 100,
      },
    });
  };
};
const save = async (h, body = {}) => {
  await h.enqueue("u1", "s1", { sourceType: "url", image: undefined, url: PAGE_URL, language: "ko", ...body });
  await h.runIngest("u1");
  return h.docs.get("s1");
};
const credits = (h) => h.usage("u1")[0]?.credits ?? 0;
const refunds = (h) =>
  h.env.QUOTA_GUARD.rows("user:u1", "SELECT refund_count FROM daily_usage")[0]?.refund_count ?? 0;
const urlContextCalls = (h) => h.geminiPayloads.filter((payload) => payload.tools).length;

const RESTRICTED = /자동화된 본문 접근이 제한/;

for (const [name, routes, env] of [
  ["a refused page", { [PAGE_URL]: blocked() }],
  ["an anti-bot challenge", { [PAGE_URL]: () => html("<title>Just a moment...</title>", LONG_BODY) }],
  ["a network failure", { [PAGE_URL]: () => { throw new TypeError("fetch failed"); } }],
  ["an empty response", { [PAGE_URL]: () => new Response("", { headers: { "Content-Type": "text/html" } }) }],
  ["a title-only page", { [PAGE_URL]: () => html("<title>원래 상품명</title>", "<div id=root></div>") }],
]) {
  workerTest(`url context: Google reads ${name} for one credit`, env ?? {}, async (h) => {
    site(h, routes);
    google(h);
    const doc = await save(h);
    assert.deepEqual(
      [doc.status, doc.title, doc.originalTitle, doc.fullSummary, doc.contentType, doc.errorMessage],
      ["ready", "AI 제목", "원래 상품명", "상품 요약", "product", null]
    );
    assert.deepEqual(h.geminiModels, ["gemini-3.5-flash-lite"]);
    assert.deepEqual(h.geminiPayloads[0].tools, [{ url_context: {} }]);
    assert.ok(h.geminiPayloads[0].contents[0].parts[0].text.includes(`<document>\n${PAGE_URL}\n</document>`));
    assert.equal(credits(h), 1);
  });
}

for (const [name, answer] of [
  ["the model says it is unreadable", { result: { unreadable: true } }],
  ["the summary was made up without the page", { retrieved: "ERROR" }],
  ["Google received nothing but a title", { readTokens: 150 }],
  ["the answer has no summary", { result: { title: "제목" } }],
]) {
  workerTest(`url context: falls back to the notice when ${name}`, {}, async (h) => {
    site(h, { [PAGE_URL]: blocked() });
    google(h, answer);
    const doc = await save(h);
    assert.deepEqual([doc.status, doc.fullSummary], ["ready", ""]);
    assert.match(doc.errorMessage, RESTRICTED);
    assert.equal(h.geminiPayloads.length, 1);
    // 읽지 못한 것은 사용자 잘못이 아니므로 하루 환불 횟수를 쓰지 않습니다.
    assert.deepEqual([credits(h), refunds(h)], [0, 0]);
  });
}

workerTest("url context: shared text is summarized when Google cannot read the page", {}, async (h) => {
  site(h, { [PAGE_URL]: blocked() });
  google(h, { retrieved: "ERROR" });
  const doc = await save(h, { shareContext: { title: "", text: SHARE_TEXT } });
  assert.deepEqual([doc.status, doc.title, doc.fullSummary], ["ready", "글 요약 제목", "글 요약"]);
  assert.deepEqual(h.geminiPayloads.map((payload) => Boolean(payload.tools)), [true, false]);
  assert.ok(h.geminiPayloads[1].contents[0].parts[0].text.includes("공유한 글입니다."));
  assert.equal(credits(h), 1);
});

for (const [name, routes, env] of [
  ["robots.txt names our bot", { "https://shop.example.com/robots.txt": () => new Response("User-agent: OhMyScrapBot\nDisallow: /") }],
  ["a refusal carries an AI opt-out header", { [PAGE_URL]: blocked({ headers: { "X-Robots-Tag": "noai" } }) }],
  ["the page carries an AI opt-out header", { [PAGE_URL]: () => html("<title>T</title>", LONG_BODY, { headers: { "TDM-Reservation": "1" } }) }],
  ["a title-only page has an AI opt-out tag", { [PAGE_URL]: () => html('<title>T</title><meta name="robots" content="noai">') }],
  ["the domain is blocked", { [PAGE_URL]: blocked() }, { BLOCKED_DOMAINS: "example.com" }],
  ["the page needs a login", { [PAGE_URL]: blocked({ status: 401 }) }],
  ["the page does not exist", { [PAGE_URL]: blocked({ status: 404 }) }],
  ["the page is blocked for legal reasons", { [PAGE_URL]: blocked({ status: 451 }) }],
  ["the file is a PDF", { [PAGE_URL]: () => new Response("%PDF", { headers: { "Content-Type": "application/pdf" } }) }],
  ["the page moves to a login screen", {
    [PAGE_URL]: () => redirect("https://shop.example.com/member/login.php?next=1"),
    "https://shop.example.com/member/login.php?next=1": () => html("<title>로그인</title>", LONG_BODY),
  }],
  ["the login screen refuses us too", {
    [PAGE_URL]: () => redirect("https://shop.example.com/accounts/login/"),
    "https://shop.example.com/accounts/login/": blocked({ status: 429 }),
  }],
  ["the page redirects to a private address", { [PAGE_URL]: () => redirect("http://127.0.0.1/admin") }],
]) {
  workerTest(`url context: never used when ${name}`, env ?? {}, async (h) => {
    site(h, routes);
    google(h);
    const clock = createVirtualClock();
    const doc = await clock.run(save(h)).finally(clock.dispose);
    assert.deepEqual([doc.status, doc.fullSummary], ["ready", ""]);
    assert.ok(doc.errorMessage);
    assert.equal(h.geminiPayloads.length, 0);
    assert.equal(credits(h), 0);
  });
}

workerTest("url context: never used when AI is off", {}, async (h) => {
  site(h, { [PAGE_URL]: blocked() });
  const doc = await save(h, { useAi: false });
  assert.deepEqual([doc.status, doc.errorMessage, h.geminiPayloads.length], ["ready", null, 0]);
});

workerTest("url context: saved without a summary when credits run out", { FREE_DAILY_CREDITS: "0" }, async (h) => {
  site(h, { [PAGE_URL]: blocked() });
  const doc = await save(h);
  assert.deepEqual([doc.status, doc.fullSummary, h.geminiPayloads.length], ["ready", "", 0]);
  assert.match(doc.errorMessage, /크레딧이 부족/);
});

workerTest("url context: a Google outage is a failure to retry, not a restricted page", {}, async (h) => {
  site(h, { [PAGE_URL]: blocked() });
  h.gemini = () => json({ error: { message: "overloaded" } }, 503);
  const doc = await save(h);
  assert.equal(doc.status, "failed");
  assert.ok(!RESTRICTED.test(doc.errorMessage));
  assert.deepEqual([credits(h), refunds(h)], [0, 0]);
});

workerTest("url context: re-analysis fills in the summary and keeps the thumbnail", {}, async (h) => {
  site(h, { [PAGE_URL]: blocked() });
  google(h);
  const doc = await save(h, { mode: "reanalyze" });
  assert.deepEqual([doc.status, doc.title, doc.originalTitle, doc.fullSummary], ["ready", "AI 제목", "원래 상품명", "상품 요약"]);
  assert.equal("thumbnail" in doc, false);
});

workerTest("url context: re-analysis keeps the original title when the page has none", {}, async (h) => {
  site(h, { [PAGE_URL]: blocked() });
  google(h, { result: { title: "AI 제목", tags: ["상품"], contentType: "product", fullSummary: "상품 요약" } });
  const doc = await save(h, { mode: "reanalyze" });
  assert.deepEqual([doc.status, doc.title], ["ready", "AI 제목"]);
  assert.equal("originalTitle" in doc, false);
});

workerTest("url context: re-analysis keeps the saved summary when nobody can read the page", {}, async (h) => {
  site(h, { [PAGE_URL]: blocked() });
  google(h, { retrieved: "ERROR" });
  const doc = await save(h, { mode: "reanalyze" });
  assert.equal(doc.status, "failed");
  assert.match(doc.errorMessage, RESTRICTED);
  assert.equal("fullSummary" in doc || "title" in doc || "originalTitle" in doc, false);
});

workerTest("url context: a remembered refusal is still read by Google unless the site opted out", {}, async (h) => {
  const stored = new Map();
  globalThis.caches = {
    default: {
      match: async (key) => stored.get(key.url)?.clone(),
      put: async (key, response) => void stored.set(key.url, response),
    },
  };
  try {
    for (const [url, init, expected] of [
      ["https://a.example.com/1", {}, 2],
      ["https://b.example.com/1", { headers: { "X-Robots-Tag": "noai" } }, 0],
    ]) {
      site(h, { [url]: blocked(init) });
      google(h);
      h.geminiPayloads.length = 0;
      await save(h, { url });
      await save(h, { url });
      assert.deepEqual([h.pageRequests, urlContextCalls(h)], [[url], expected]);
    }
  } finally {
    delete globalThis.caches;
  }
});

// ---------- 로그인 화면으로 돌려보내는 요청 제한 (인스타그램)

const REEL_URL = "https://www.instagram.com/reels/abc123/";
const RATE_LIMIT_URL = "https://www.instagram.com/accounts/login/?is_from_rle";
/** 처음 `limitedCount`번은 요청 제한에 걸리고, 그 뒤에는 게시물을 돌려주는 사이트. */
const rateLimited = (h, limitedCount, headers = {}) => {
  let count = 0;
  site(h, {
    [REEL_URL]: () =>
      count++ < limitedCount
        ? redirect(RATE_LIMIT_URL)
        : html(`<meta property="og:title" content="유모차 비교"><meta property="og:description" content="${LONG_BODY}">`),
    [RATE_LIMIT_URL]: blocked({ status: 429, headers }),
  });
  google(h);
};
const reelRequests = (h) => h.pageRequests.filter((url) => url === REEL_URL).length;

for (const [name, limitedCount, headers, expectedRequests, saved] of [
  ["read on the second try", 1, {}, 2, true],
  ["read on the third try", 2, {}, 3, true],
  ["given up after three tries", 9, {}, 3, false],
  ["not retried when the site asks for a longer wait", 1, { "Retry-After": "60" }, 1, false],
]) {
  workerTest(`rate limit: a post is ${name}`, {}, async (h) => {
    const clock = createVirtualClock();
    try {
      rateLimited(h, limitedCount, headers);
      const doc = await clock.run(save(h, { url: REEL_URL, mode: "reanalyze" }));
      assert.equal(reelRequests(h), expectedRequests);
      assert.equal(doc.status, saved ? "ready" : "failed");
      assert.deepEqual([credits(h), urlContextCalls(h)], [saved ? 1 : 0, 0]);
    } finally {
      clock.dispose();
    }
  });
}

workerTest("rate limit: remembered for one minute, other refusals for ten", {}, async (h) => {
  const ttls = [];
  globalThis.caches = {
    default: {
      match: async () => undefined,
      put: async (_key, response) => {
        if (response.headers.get("X-Proxy-Negative")) ttls.push(response.headers.get("Cache-Control"));
      },
    },
  };
  try {
    for (const status of [429, 403]) {
      site(h, { [PAGE_URL]: blocked({ status }) });
      google(h);
      await save(h);
    }
    assert.deepEqual(ttls, ["public, max-age=60", "public, max-age=600"]);
  } finally {
    delete globalThis.caches;
  }
});

// ---------- 제목만 있는 페이지

workerTest("title-only page: keeps its title and thumbnail without a charge", {}, async (h) => {
  site(h, { [PAGE_URL]: () => html('<title>가을 신상 니트</title><meta property="og:image" content="https://img.example.com/a.jpg">') });
  google(h, { retrieved: "ERROR" });
  const doc = await save(h);
  assert.deepEqual(
    [doc.status, doc.title, doc.thumbnail, doc.fullSummary, credits(h)],
    ["ready", "가을 신상 니트", "https://img.example.com/a.jpg", "", 0]
  );
  assert.match(doc.errorMessage, RESTRICTED);
});

for (const [name, page] of [
  ["a place with only a description", () => html('<title>카페</title><meta property="og:description" content="서울 성동구 성수동의 작은 카페">')],
  ["a short post", () => html("<title>글</title>", `<p>${"짧은 글입니다. ".repeat(6)}</p>`)],
]) {
  workerTest(`title-only page: ${name} is summarized as before`, {}, async (h) => {
    site(h, { [PAGE_URL]: page });
    google(h);
    const doc = await save(h);
    assert.deepEqual([doc.status, doc.fullSummary, urlContextCalls(h)], ["ready", "글 요약", 0]);
  });
}

// ---------- 네이버 블로그

test("naver blog: PC addresses become the mobile address of the same post", () => {
  const mobile = "https://m.blog.naver.com/naver_diary/223000000001";
  for (const url of [
    "https://blog.naver.com/naver_diary/223000000001",
    "http://blog.naver.com/naver_diary/223000000001?trackingCode=rss",
    "https://blog.naver.com/PostView.naver?blogId=naver_diary&logNo=223000000001&redirect=Dlog",
    "https://blog.naver.com/naver_diary?Redirect=Log&logNo=223000000001",
  ]) {
    assert.equal(toReadablePageUrl(url), mobile);
  }
  for (const url of [
    mobile,
    "https://blog.naver.com/naver_diary",
    "https://blog.naver.com/PostList.naver?blogId=naver_diary",
    "https://blog.example.com/naver_diary/223000000001",
  ]) {
    assert.equal(toReadablePageUrl(url), url);
  }
});

test("instagram: posts are read from the reels address", () => {
  const readable = "https://www.instagram.com/reels/DeHB-hR_kCl/";
  for (const url of [
    readable,
    "https://www.instagram.com/reel/DeHB-hR_kCl/?igsh=MW5ieGh5MGVlaDJ3MQ==",
    "https://www.instagram.com/p/DeHB-hR_kCl",
    "https://instagram.com/tv/DeHB-hR_kCl/",
    "https://www.instagram.com/some.user_1/reel/DeHB-hR_kCl/",
  ]) {
    assert.equal(toReadablePageUrl(url), readable);
  }
  for (const url of [
    "https://www.instagram.com/some.user_1/",
    "https://www.instagram.com/share/reel/BAabc123/",
    "https://www.instagram.com/reels/audio/123456/",
    "https://www.instagram.com/stories/someone/123456/",
    "https://www.notinstagram.com/reel/DeHB-hR_kCl/",
  ]) {
    assert.equal(toReadablePageUrl(url), url);
  }
});

workerTest("instagram: a share link is read from the reels address and saved unchanged", {}, async (h) => {
  const share = "https://www.instagram.com/share/reel/BAabc123/";
  site(h, {
    [share]: () => redirect("https://www.instagram.com/reel/abc123/?igsh=x"),
    [REEL_URL]: () => html(`<meta property="og:title" content="글"><meta property="og:description" content="${LONG_BODY}">`),
  });
  google(h);
  const doc = await save(h, { url: share });
  assert.deepEqual(h.pageRequests, [share, REEL_URL]);
  assert.deepEqual([doc.status, doc.fullSummary], ["ready", "글 요약"]);
  assert.ok(h.patches.every(({ fields }) => !("url" in fields)));
});

test("instagram: the post address is the alternate of the reels address", () => {
  assert.deepEqual(getAlternatePageUrls("https://www.instagram.com/reels/DeHB-hR_kCl/"), [
    "https://www.instagram.com/p/DeHB-hR_kCl/",
  ]);
  assert.deepEqual(getAlternatePageUrls("https://www.instagram.com/some.user_1/"), []);
  assert.deepEqual(getAlternatePageUrls(PAGE_URL), []);
});

const POST_URL = "https://www.instagram.com/p/abc123/";
const LOGIN_URL = "https://www.instagram.com/accounts/login/?next=x";
const loginPage = () => html("<title>Instagram</title>");
const post = () => html(`<meta property="og:title" content="유모차 비교"><meta property="og:description" content="${LONG_BODY}">`);

for (const [name, reelsRoute, postRoute, expectedRequests, saved] of [
  ["read from the post address when the reels address goes to login", () => redirect(LOGIN_URL), post, [REEL_URL, LOGIN_URL, POST_URL], true],
  ["not read again when the reels address works", post, post, [REEL_URL], true],
  ["given up when both addresses go to login", () => redirect(LOGIN_URL), () => redirect(LOGIN_URL), [REEL_URL, LOGIN_URL, POST_URL, LOGIN_URL], false],
]) {
  workerTest(`instagram: a post is ${name}`, {}, async (h) => {
    site(h, { [REEL_URL]: reelsRoute, [POST_URL]: postRoute, [LOGIN_URL]: loginPage });
    google(h);
    const doc = await save(h, { url: "https://www.instagram.com/reel/abc123/" });
    assert.deepEqual(h.pageRequests, expectedRequests);
    assert.equal(doc.fullSummary, saved ? "글 요약" : "");
    assert.deepEqual([credits(h), urlContextCalls(h)], [saved ? 1 : 0, 0]);
  });
}

for (const [name, url] of [
  ["the PC address", "https://blog.naver.com/someone/223000000002"],
  ["a short link", "https://naver.me/abcd1234"],
]) {
  workerTest(`naver blog: ${name} is read from the mobile page and saved unchanged`, {}, async (h) => {
    const mobile = "https://m.blog.naver.com/someone/223000000002";
    site(h, {
      "https://naver.me/abcd1234": () => redirect("https://blog.naver.com/someone/223000000002"),
      [mobile]: () => html("<title>블로그 글</title>", `<p>${LONG_BODY}</p>`),
    });
    google(h);
    const doc = await save(h, { url });
    assert.equal(h.pageRequests.at(-1), mobile);
    assert.deepEqual([doc.status, doc.fullSummary, urlContextCalls(h)], ["ready", "글 요약", 0]);
    assert.ok(h.patches.every(({ fields }) => !("url" in fields)));
  });
}

workerTest("naver blog: blocking either address blocks the post", { BLOCKED_DOMAINS: "m.blog.naver.com" }, async (h) => {
  site(h, {});
  const doc = await save(h, { url: "https://blog.naver.com/someone/223000000003" });
  assert.deepEqual([h.pageRequests, h.geminiPayloads.length], [[], 0]);
  assert.match(doc.errorMessage, /수집이 차단된 도메인/);
});

// ---------- 비용

test("usage: pages read by Google count as input tokens", () => {
  const usage = readGeminiUsage({ promptTokenCount: 1000, toolUsePromptTokenCount: 9000, candidatesTokenCount: 100 });
  assert.deepEqual([usage.input_tokens, usage.output_tokens], [10000, 100]);
});

workerTest("usage: reads and failures are counted under summary_url", {}, async (h) => {
  site(h, { [PAGE_URL]: blocked() });
  google(h);
  await save(h);
  google(h, { retrieved: "ERROR" });
  await save(h);
  const rows = h.env.QUOTA_GUARD.rows("metrics:global", "SELECT task, calls, completed, input_tokens FROM ai_usage_daily");
  assert.deepEqual(rows, [{ task: "summary_url", calls: 2, completed: 1, input_tokens: 20000 }]);
});
