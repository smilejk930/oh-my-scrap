import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyAppCheckError,
  createAppCheckTokenSource as createSource,
  sendWithAppCheckRetry,
} from "../src/services/appCheckCore.js";

/** 토큰만 확인하는 테스트용 */
const createAppCheckTokenSource = (options) => {
  const getToken = createSource(options);
  return async (callOptions) => (await getToken(callOptions)).token;
};

const deferred = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

test("app check: returns the token and shares one load between concurrent requests", async () => {
  let loads = 0;
  const getToken = createAppCheckTokenSource({
    loadToken: async () => {
      loads += 1;
      return "token";
    },
  });
  assert.deepEqual(await Promise.all([getToken(), getToken()]), ["token", "token"]);
  assert.equal(loads, 1);
});

test("app check: failure never throws and is not retried during the cooldown", async () => {
  let now = 0;
  let loads = 0;
  const getToken = createAppCheckTokenSource({
    loadToken: async () => {
      loads += 1;
      if (loads === 1) throw new Error("blocked");
      return "token";
    },
    cooldownMs: 1000,
    nowFn: () => now,
  });
  assert.equal(await getToken(), "");
  assert.equal(await getToken(), "");
  assert.equal(loads, 1);
  now = 1000;
  assert.equal(await getToken(), "token");
});

test("app check: a slow load stops delaying requests, then works once it finishes", async () => {
  const slow = deferred();
  const getToken = createAppCheckTokenSource({
    loadToken: () => slow.promise,
    waitMs: 5,
    nowFn: () => 0,
  });
  assert.equal(await getToken(), "");
  assert.equal(await getToken(), "");
  slow.resolve("token");
  await slow.promise;
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(await getToken(), "token");
});

test("app check: a retry ignores the cooldown and passes forceRefresh through", async () => {
  const calls = [];
  const getToken = createAppCheckTokenSource({
    loadToken: async ({ forceRefresh }) => {
      calls.push(forceRefresh);
      return calls.length === 1 ? "" : "token";
    },
    nowFn: () => 0,
  });
  assert.equal(await getToken(), "");
  assert.equal(await getToken(), "");
  assert.equal(await getToken({ retry: true, forceRefresh: true }), "token");
  assert.equal(await getToken(), "token");
  assert.deepEqual(calls, [false, true, false]);
});

const AUTH = { Authorization: "Bearer id" };
const rejected = () => Response.json({ code: "APP_CHECK_REQUIRED" }, { status: 403 });

/** 응답을 차례로 돌려주며 보낸 헤더와 토큰 요청 옵션을 기록합니다. */
const runSend = async (responses, { headers = AUTH, token = "new" } = {}) => {
  const sent = [];
  const tokenOptions = [];
  const response = await sendWithAppCheckRetry({
    headers,
    send: async (value) => {
      sent.push(value);
      return responses.shift();
    },
    getAppCheckHeaders: async (options) => {
      tokenOptions.push(options);
      return token ? { "X-Firebase-AppCheck": token } : {};
    },
  });
  return { response, sent, tokenOptions };
};

test("app check: a rejected request is resent once with a new token", async () => {
  const { response, sent, tokenOptions } = await runSend([rejected(), Response.json({ ok: true })]);
  assert.equal(response.status, 200);
  assert.deepEqual(sent, [AUTH, { ...AUTH, "X-Firebase-AppCheck": "new" }]);
  assert.deepEqual(tokenOptions, [{ retry: true, forceRefresh: false }]);

  const stale = await runSend([rejected(), rejected()], {
    headers: { ...AUTH, "X-Firebase-AppCheck": "old" },
  });
  assert.equal(stale.sent.length, 2);
  assert.equal(stale.sent[1]["X-Firebase-AppCheck"], "new");
  assert.equal(stale.tokenOptions[0].forceRefresh, true);
  // 화면에서 안내 문구를 고를 수 있도록 마지막 응답 본문은 읽지 않은 상태로 돌려줍니다.
  assert.equal((await stale.response.json()).code, "APP_CHECK_REQUIRED");
});

test("app check: no resend without a token or for other responses", async () => {
  const noToken = await runSend([rejected()], { token: "" });
  assert.equal(noToken.sent.length, 1);
  assert.equal((await noToken.response.json()).code, "APP_CHECK_REQUIRED");

  for (const response of [
    Response.json({ code: "TERMS_REQUIRED" }, { status: 403 }),
    new Response("not json", { status: 403 }),
    Response.json({}, { status: 500 }),
  ]) {
    const result = await runSend([response]);
    assert.equal(result.sent.length, 1);
    assert.equal(result.tokenOptions.length, 0);
    assert.equal(result.response.bodyUsed, false);
  }
});

test("app check: failure reasons are classified and kept during the cooldown", async () => {
  for (const [error, reason] of [
    [{ code: "appCheck/recaptcha-error" }, "load"],
    [new TypeError("Failed to fetch dynamically imported module: x"), "load"],
    [{ code: "appCheck/fetch-network-error" }, "timeout"],
    [{ code: "appCheck/exchange-timeout" }, "timeout"],
    [new Error("A network error has occurred"), "timeout"],
    [{ code: "appCheck/initial-throttle" }, "rejected"],
    [new Error("App attestation failed."), "rejected"],
    [undefined, "rejected"],
  ]) {
    assert.equal(classifyAppCheckError(error), reason);
  }

  const getToken = createSource({
    loadToken: async () => {
      throw Object.assign(new Error("x"), { code: "appCheck/recaptcha-error" });
    },
    nowFn: () => 0,
  });
  assert.deepEqual(await getToken(), { token: "", reason: "load" });
  assert.deepEqual(await getToken(), { token: "", reason: "load" });

  const slow = createSource({ loadToken: () => new Promise(() => {}), waitMs: 5 });
  assert.deepEqual(await slow(), { token: "", reason: "timeout" });
});
