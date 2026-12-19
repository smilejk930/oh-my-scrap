// 에뮬레이터와 헤드리스 Chromium으로 실제 화면을 점검합니다. 실행: npm run e2e
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { createServer } from "vite";

const PROJECT = "demo-oh-my-scrap";
const PORT = 5199;
// Auth 에뮬레이터와 호스트가 다르면 로그인 팝업의 결과가 앱에 전달되지 않습니다.
const HOST = "127.0.0.1";
const APP_URL = `http://${HOST}:${PORT}`;
const WORKER_URL = "http://worker.e2e.test";
const DOCS_URL = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const ACCOUNTS_URL = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`;
const SHOT_DIR = ".playwright/e2e";

// .env의 운영 설정보다 process.env가 우선하므로, 점검은 항상 데모 프로젝트로만 연결됩니다.
Object.assign(process.env, {
  VITE_USE_FIREBASE_EMULATORS: "true",
  VITE_FIREBASE_API_KEY: "demo",
  VITE_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  VITE_FIREBASE_PROJECT_ID: PROJECT,
  VITE_FIREBASE_STORAGE_BUCKET: "",
  VITE_FIREBASE_MESSAGING_SENDER_ID: "0",
  VITE_FIREBASE_APP_ID: "demo",
  VITE_SCRAPE_PROXY_URL: WORKER_URL,
});

let vite;
let browser;

before(async () => {
  mkdirSync(SHOT_DIR, { recursive: true });
  // 오프라인에서 돌아올 때 Vite가 페이지를 새로고침하지 않도록 HMR을 끕니다.
  vite = await createServer({
    logLevel: "error",
    server: { host: HOST, port: PORT, strictPort: true, hmr: false, ws: false },
  });
  await vite.listen();
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await vite?.close();
});

const admin = async (url, options = {}) => {
  const res = await fetch(url, {
    ...options,
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
  });
  assert.ok(res.ok, `${options.method || "GET"} ${url}: ${res.status}`);
  return res.json();
};

const findUid = async (email) => {
  const { userInfo = [] } = await admin(ACCOUNTS_URL, { method: "POST", body: "{}" });
  return userInfo.find((user) => user.email === email)?.localId;
};

const createScrap = (id, uid) => {
  const now = { timestampValue: new Date().toISOString() };
  return admin(`${DOCS_URL}/scraps?documentId=${id}`, {
    method: "POST",
    body: JSON.stringify({
      fields: {
        userId: { stringValue: uid },
        url: { stringValue: "https://example.com/article" },
        title: { stringValue: "자동 점검용 스크랩" },
        fullSummary: { stringValue: "서버 확인 전에도 목록에 남아 있어야 합니다." },
        contentType: { stringValue: "general" },
        status: { stringValue: "ready" },
        isPinned: { booleanValue: false },
        createdAt: now,
        updatedAt: now,
      },
    }),
  });
};

const signIn = async (page, email) => {
  await page.goto(APP_URL);
  const popupPromise = page.waitForEvent("popup");
  await page.locator(".login-google-btn").click();
  const popup = await popupPromise;
  // 창의 스크립트가 준비되기 전에 누른 클릭은 무시됩니다.
  await popup.waitForLoadState("load");
  await popup.locator("#add-account-button").click();
  await popup.locator("#email-input").fill(email);
  await popup.locator("#display-name-input").fill("점검 계정");
  const closed = popup.waitForEvent("close");
  await popup.locator("#sign-in").click();
  await closed;
  await page.locator(".login-google-btn").waitFor({ state: "detached" });
};

const acceptTerms = async (page) => {
  const gate = page.locator(".consent-card");
  await gate.waitFor();
  for (const box of await gate.locator('input[type="checkbox"]').all()) await box.check();
  await gate.locator(".consent-submit").click();
  await gate.waitFor({ state: "detached" });
};

const viewports = [
  { name: "desktop", options: { viewport: { width: 1280, height: 800 } } },
  {
    name: "mobile",
    options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  },
];

for (const { name, options } of viewports) {
  test(`${name}: 오프라인에서 수정한 스크랩이 목록에 남는다`, { timeout: 90_000 }, async (t) => {
    const context = await browser.newContext({
      ...options,
      locale: "ko-KR",
      serviceWorkers: "block",
    });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    // 운영 Worker는 호출하지 않습니다.
    await context.route(`${WORKER_URL}/**`, (route) =>
      route.fulfill({ status: 503, json: { error: "e2e" } })
    );
    const page = await context.newPage();
    const shot = (step) => page.screenshot({ path: `${SHOT_DIR}/${name}-${step}.png` });

    try {
      const email = `${name}@example.com`;
      const scrapId = `e2e-${name}`;
      await signIn(page, email);
      await acceptTerms(page);
      await createScrap(scrapId, await findUid(email));

      const item = page.locator(`#scrap-item-${scrapId}`);
      await item.waitFor();
      if (name === "mobile") await item.locator(".scrap-item-row").click();
      const pinButton = item
        .locator(name === "mobile" ? ".mobile-action-square" : ".list-action-btn")
        .filter({ has: page.locator(".lucide-pin") });
      await pinButton.waitFor();
      await shot("1-before");

      await context.setOffline(true);
      await pinButton.click();
      await item.locator(".pin-badge").waitFor();
      for (let i = 0; i < 15; i += 1) {
        assert.equal(await item.count(), 1, "서버 확인 전에 스크랩이 목록에서 사라짐");
        await page.waitForTimeout(100);
      }
      await shot("2-offline-pinned");

      await context.setOffline(false);
      const deadline = Date.now() + 30_000;
      let saved = false;
      while (!saved && Date.now() < deadline) {
        const { fields } = await admin(`${DOCS_URL}/scraps/${scrapId}`);
        saved = fields.isPinned.booleanValue;
        if (!saved) await page.waitForTimeout(250);
      }
      assert.ok(saved, "재연결 후 수정 내용이 서버에 저장되지 않음");
      await item.locator(".pin-badge").waitFor();
      await shot("3-synced");

      await admin(`${DOCS_URL}/scraps/${scrapId}`, { method: "DELETE" });
      await item.waitFor({ state: "detached" });
      await shot("4-deleted-elsewhere");
    } catch (error) {
      await shot("failure").catch(() => {});
      throw error;
    }
  });
}

test("로그아웃하면 로그인 화면으로 돌아가고 브라우저 사본이 지워진다", { timeout: 60_000 }, async (t) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: "ko-KR",
    serviceWorkers: "block",
  });
  t.after(() => context.close());
  context.setDefaultTimeout(20_000);
  await context.route(`${WORKER_URL}/**`, (route) =>
    route.fulfill({ status: 503, json: { error: "e2e" } })
  );
  const page = await context.newPage();
  try {
    const email = "signout@example.com";
    await signIn(page, email);
    await acceptTerms(page);
    await createScrap("e2e-signout", await findUid(email));
    await page.locator("#scrap-item-e2e-signout").waitFor();

    // 새로고침해도 로그인과 목록이 유지되어야 합니다.
    await page.reload();
    await page.locator("#scrap-item-e2e-signout").waitFor();

    await page.locator(".desktop-profile-btn").click();
    await page.locator(".profile-dialog-box, .dialog-box").getByTitle("로그아웃").click();
    await page.locator(".login-google-btn").waitFor();
    await page.waitForFunction(
      () =>
        localStorage.getItem("oms_cache_epoch") === "1" &&
        localStorage.getItem("oms_cache_purge_required") === null
    );
    await page.reload();
    await page.locator(".login-google-btn").waitFor();
    const leftovers = await page.evaluate(() =>
      Object.keys(localStorage).filter(
        (key) => key.startsWith("oms_scrap_sync_v1:") || key === "oms_cache_has_user"
      )
    );
    assert.deepEqual(leftovers, []);
  } catch (error) {
    await page.screenshot({ path: `${SHOT_DIR}/signout-failure.png` }).catch(() => {});
    throw error;
  }
});

for (const { name, options } of viewports) {
  test(`${name}: 약관에 동의해야 앱이 열리고, 동의하지 않고도 탈퇴할 수 있다`, { timeout: 90_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    const reports = [];
    const workerCalls = [];
    await context.route(`${WORKER_URL}/**`, (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      const headers = {
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "*, Authorization, Content-Type",
        "Access-Control-Allow-Methods": "*, DELETE",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      workerCalls.push(pathname);
      if (pathname === "/account/deleted") {
        reports.push({ body: request.postDataJSON(), auth: request.headers().authorization });
        return route.fulfill({ status: 202, headers, json: { ok: true } });
      }
      if (pathname === "/account/quota") return route.fulfill({ headers, json: { ok: true } });
      return route.fulfill({ status: 503, headers, json: { error: "e2e" } });
    });
    const page = await context.newPage();
    const shot = (step) => page.screenshot({ path: `${SHOT_DIR}/${name}-consent-${step}.png` });
    const profileButton = page.locator(".desktop-profile-btn, .mobile-profile-btn").filter({ visible: true });

    try {
      const email = `consent-${name}@example.com`;
      await page.goto(APP_URL);
      await page.locator(".login-google-btn").waitFor();
      await shot("0-login");
      await signIn(page, email);
      const gate = page.locator(".consent-card");
      await gate.waitFor();
      assert.equal(await profileButton.count(), 0);

      // 동의 전에는 아무것도 저장하지 않고 Worker도 호출하지 않습니다.
      const userDoc = async (id) =>
        (await fetch(`${DOCS_URL}/users/${id}`, { headers: { Authorization: "Bearer owner" } })).status;
      const declinedUid = await findUid(email);
      await page.getByRole("button", { name: "English" }).click();
      await gate.getByRole("button", { name: "Cancel sign-up" }).waitFor();
      await page.getByRole("button", { name: "한국어" }).click();
      assert.equal(await userDoc(declinedUid), 404);
      assert.deepEqual(workerCalls, []);

      // 가입을 취소하면 로그인 계정도 남지 않습니다.
      const reloaded = page.waitForEvent("load"); // 브라우저 데이터를 지운 뒤 한 번 새로고침합니다.
      await gate.getByRole("button", { name: "가입 취소" }).click();
      await reloaded;
      await page.locator(".login-google-btn").waitFor();
      assert.equal(await findUid(email), undefined);

      await signIn(page, email);
      await gate.waitFor();
      const submit = gate.locator(".consent-submit");
      const boxes = gate.locator('input[type="checkbox"]');
      assert.equal(await submit.isDisabled(), true);
      await boxes.nth(0).check();
      assert.equal(await submit.isDisabled(), true);
      await boxes.nth(1).check();
      assert.equal(await submit.isDisabled(), true);
      await boxes.nth(2).check();
      await shot("1-gate");
      await submit.click();
      await profileButton.waitFor();

      const uid = await findUid(email);
      const { fields } = await admin(`${DOCS_URL}/users/${uid}`);
      assert.match(fields.termsVersion.stringValue, /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(fields.ageConfirmed.booleanValue, true);
      assert.ok(fields.termsAgreedAt.timestampValue);

      await page.reload();
      await profileButton.waitFor();
      assert.equal(await gate.count(), 0, "동의한 뒤 새로고침하면 다시 묻지 않아야 함");

      // 동의한 사용자는 연결이 끊겨도 앱을 쓸 수 있습니다.
      await context.setOffline(true);
      await page.waitForTimeout(500);
      assert.equal(await profileButton.count(), 1);
      await context.setOffline(false);

      // 약관이 바뀐 상황: 이전 버전에 동의한 사용자는 다시 확인합니다.
      await admin(`${DOCS_URL}/users/${uid}?updateMask.fieldPaths=termsVersion`, {
        method: "PATCH",
        body: JSON.stringify({ fields: { termsVersion: { stringValue: "2000-01-01" } } }),
      });
      await gate.waitFor();

      await gate.getByRole("button", { name: "계정 삭제" }).click();
      const dialog = page.locator(".profile-dialog-box");
      await dialog.locator(".profile-danger-reason select").selectOption("hard_to_use");
      await dialog.locator(".profile-danger-check input").check();
      await page.waitForTimeout(600);
      await shot("2-delete");
      const popupPromise = page.waitForEvent("popup");
      await dialog.locator(".profile-danger-btn").click();
      const popup = await popupPromise;
      await popup.waitForLoadState("load");
      await popup.getByText(email).first().click();
      await page.locator(".login-google-btn").waitFor();
      assert.equal(await findUid(email), undefined);
      assert.equal(reports.length, 1);
      assert.deepEqual(reports[0].body, { tenure: "d0", plan: "free", reason: "hard_to_use" });
      assert.match(reports[0].auth, /^Bearer .+/);
    } catch (error) {
      await shot("failure").catch(() => {});
      throw error;
    }
  });
}

test("계정 확인이 늦어지면 앱을 열지 않고 안내한다", { timeout: 60_000 }, async (t) => {
  const context = await browser.newContext({ locale: "ko-KR", serviceWorkers: "block" });
  t.after(() => context.close());
  context.setDefaultTimeout(20_000);
  await context.route(`${WORKER_URL}/**`, (route) => route.fulfill({ status: 503, json: {} }));
  await context.route("http://127.0.0.1:8080/**", (route) => route.abort());
  const page = await context.newPage();
  await signIn(page, "slow@example.com");
  await page.locator(".consent-checking").getByRole("button", { name: "다시 시도" }).waitFor();
  assert.equal(await page.locator(".desktop-profile-btn, .consent-card").count(), 0);
  await page.screenshot({ path: `${SHOT_DIR}/consent-slow.png` });
});
