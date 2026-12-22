import test from "node:test";
import assert from "node:assert/strict";
import { confirmOrQueue } from "../src/services/pendingWrite.js";
import { getRequestErrorKey } from "../src/utils/requestError.js";
import { createErrorReporter, describeError, MAX_REPORTS_PER_PAGE } from "../src/services/errorReportCore.js";
import { buildFeedbackMailto } from "../src/utils/feedbackMail.js";
import { ALLOWED_TELEMETRY_EVENTS } from "../src/services/telemetryCore.js";
import { ALLOWED_CLIENT_METRIC_EVENTS } from "../workers/scrape-proxy/src/metrics.js";

test("저장: 서버 확인, 대기열, 거절을 구분하고 늦은 거절로 멈추지 않는다", async () => {
  assert.equal(await confirmOrQueue(Promise.resolve(), 1000), true);
  assert.equal(await confirmOrQueue(new Promise(() => {}), 5), false);
  await assert.rejects(confirmOrQueue(Promise.reject(new Error("denied")), 1000), /denied/);

  let rejectLate;
  const late = new Promise((_, reject) => {
    rejectLate = reject;
  });
  assert.equal(await confirmOrQueue(late, 5), false);
  // 처리되지 않은 거절이면 node:test가 이 테스트를 실패로 표시합니다.
  rejectLate(new Error("late"));
  await new Promise((resolve) => setTimeout(resolve, 5));
});

test("오류 문구: 원문 대신 번역 키를 고른다", () => {
  const key = (error) => getRequestErrorKey(error, "fallback");
  for (const message of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."]) {
    assert.equal(key(new TypeError(message)), "service.connectionFailed");
  }
  assert.equal(key({ code: "unavailable" }), "service.connectionFailed");
  assert.equal(key(new DOMException("The operation timed out.", "TimeoutError")), "service.timeout");
  assert.equal(key({ status: 400, code: "SCRAP_CONTEXT_EMPTY" }), "service.contentUnavailable");
  assert.equal(key({ status: 500, message: "Failed to fetch" }), "fallback");
  assert.equal(key(new TypeError("x is not a function")), "fallback");
  assert.equal(key(undefined), "fallback");
});

test("오류 집계: 문구 없이 종류와 우리 코드의 위치만 남긴다", () => {
  const origin = "https://ohmyscrap.app";
  const error = new TypeError("secret note https://ohmyscrap.app/private.js:9:9");
  error.stack = `${error.name}: ${error.message}\n    at t (${origin}/assets/ScrapList-Ab3_x-9Z.js:1:23456)\n    at n (${origin}/assets/b.js:2:3)`;
  assert.equal(describeError("render", error, origin), "r-typeerror-scraplist-1-23456");
  error.stack = `t@${origin}/assets/index-AbCdEfGh.js:12:34`;
  assert.equal(describeError("error", error, origin), "e-typeerror-index-12-34");

  error.stack = "TypeError: x\n    at chrome-extension://abc/content.js:1:2";
  assert.equal(describeError("error", error, origin), "");
  assert.equal(describeError("render", error, origin), "r-typeerror");
  assert.equal(describeError("promise", undefined, origin), "");

  const sent = [];
  const report = createErrorReporter({ origin, send: (key) => sent.push(key) });
  for (let i = 0; i < 20; i += 1) {
    error.stack = `t@${origin}/assets/index-AbCdEfGh.js:1:${i}`;
    report("error", error);
    report("error", error);
  }
  assert.equal(sent.length, MAX_REPORTS_PER_PAGE);
  for (const key of sent) assert.match(key, /^[a-z0-9_-]{1,40}$/);
});

test("이용 기록 이름은 앱과 Worker가 같다", () => {
  assert.deepEqual([...ALLOWED_TELEMETRY_EVENTS].sort(), [...ALLOWED_CLIENT_METRIC_EVENTS].sort());
});

test("의견 메일: 제목과 앱 정보를 안전하게 넣는다", () => {
  const url = new URL(buildFeedbackMailto({ subject: "의견 & 제안", context: "Android 1.0 (2)" }));
  assert.equal(url.protocol, "mailto:");
  assert.equal(url.pathname, "support@ohmyscrap.app");
  assert.equal(url.searchParams.get("subject"), "의견 & 제안");
  assert.match(url.searchParams.get("body"), /Android 1\.0 \(2\)$/);
});
