import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, json, signIdToken } from "./helpers/workerHarness.js";

const CONFIG = {
  id: "play-reviewer",
  password: "abcdefgh23456789",
  clientId: "client",
  clientSecret: "secret",
  refreshToken: "refresh",
};
const LOGIN = { id: CONFIG.id, password: CONFIG.password };
// 로그인 전 요청이므로 인증 헤더가 유효하지 않아도 동작해야 합니다.
const login = (h, body = LOGIN, headers = {}) =>
  h.request("none", "POST", "/review-login", body, { Authorization: "", ...headers });

const reviewTest = (name, envOverrides, fn) =>
  test(name, async () => {
    const h = createHarness({ REVIEW_LOGIN: JSON.stringify(CONFIG), ...envOverrides });
    h.tokenCalls = 0;
    h.token = async () => json({ id_token: await signIdToken("reviewer"), access_token: "hidden" });
    h.page = (url) => {
      assert.equal(url.href, "https://oauth2.googleapis.com/token");
      h.tokenCalls += 1;
      return h.token();
    };
    try {
      await fn(h);
    } finally {
      h.dispose();
    }
  });

reviewTest("review login: returns only the review account's ID token", {}, async (h) => {
  const { status, body } = await login(h);
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body), ["idToken"]);
});

reviewTest("review login: rejects wrong or malformed credentials without calling Google", {}, async (h) => {
  for (const body of [{ ...LOGIN, password: "wrong" }, { ...LOGIN, id: "other" }, { id: 1 }, null]) {
    const res = await login(h, body);
    assert.equal(res.status, 401);
    assert.equal(res.body.code, "INVALID_CREDENTIALS");
  }
  assert.equal(h.tokenCalls, 0);
});

reviewTest("review login: limits attempts per IP", {}, async (h) => {
  for (let i = 0; i < 5; i++) await login(h, { ...LOGIN, password: "wrong" });
  assert.equal((await login(h)).status, 429);
  assert.equal((await login(h, LOGIN, { "CF-Connecting-IP": "203.0.113.8" })).status, 200);
});

reviewTest("review login: rejects other origins", {}, async (h) => {
  assert.equal((await login(h, LOGIN, { Origin: "https://evil.example" })).status, 403);
});

reviewTest("review login: never signs in an admin account", { ADMIN_EMAILS: "reviewer@example.com" }, async (h) => {
  const { status, body } = await login(h);
  assert.equal(status, 503);
  assert.equal(body.idToken, undefined);
});

reviewTest("review login: hides Google failures", {}, async (h) => {
  h.token = () => json({ error: "invalid_grant" }, 400);
  const { status, body } = await login(h);
  assert.equal(status, 503);
  assert.equal(body.code, "REVIEW_LOGIN_UNAVAILABLE");
  assert.ok(!JSON.stringify(body).includes("invalid_grant"));
});

for (const [name, value] of [
  ["missing", undefined],
  ["malformed", "{"],
  ["a short password", JSON.stringify({ ...CONFIG, password: "short" })],
]) {
  reviewTest(`review login: is off with ${name} config`, { REVIEW_LOGIN: value }, async (h) => {
    assert.equal((await login(h)).status, 404);
  });
}
