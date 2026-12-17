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
