// Android 앱 전용 분기(네이티브 로그인, 공유 수신, 뒤로가기)를 가짜 Capacitor 브리지로 점검합니다.
// Java 코드와 실제 Google 로그인은 실기기에서 확인해야 합니다. 실행: npm run e2e
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { createServer } from "vite";

const PROJECT = "demo-oh-my-scrap";
const PORT = 5198;
const APP_URL = `http://127.0.0.1:${PORT}`;
const WORKER_URL = "http://worker.e2e.test";
const SHOT_DIR = ".playwright/e2e";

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
  vite = await createServer({
    logLevel: "error",
    server: { host: "127.0.0.1", port: PORT, strictPort: true, hmr: false, ws: false },
  });
  await vite.listen();
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await vite?.close();
});

// 네이티브가 WebView에 넣어 주는 window.Capacitor를 흉내 냅니다.
const installFakeBridge = () => {
  const listeners = {};
  const state = { calls: [], share: null, minimized: 0 };
  const responses = {
    "FirebaseAuthentication.signInWithGoogle": () => ({
      // Auth 에뮬레이터는 서명 없는 JSON을 Google ID 토큰으로 받아들입니다.
      credential: {
        idToken: JSON.stringify({ sub: "native-1", email: "native@example.com", email_verified: true }),
      },
    }),
    "ShareIntent.consumePending": () => {
      const share = state.share;
      state.share = null;
      return share ? { received: true, ...share } : { received: false };
    },
    "App.minimizeApp": () => {
      state.minimized += 1;
    },
  };
  const promise = (...names) => names.map((name) => ({ name, rtype: "promise" }));
  const events = [{ name: "addListener", rtype: "callback" }, ...promise("removeListener")];
  window.androidBridge = { postMessage() {} };
  window.Capacitor = {
    // 실제 native-bridge.js도 페이지 스크립트보다 먼저 이 함수를 넣어 줍니다.
    isNativePlatform: () => true,
    PluginHeaders: [
      { name: "App", methods: [...events, ...promise("minimizeApp")] },
      { name: "Browser", methods: [...events, ...promise("open")] },
      { name: "ShareIntent", methods: [...events, ...promise("consumePending")] },
      { name: "FirebaseAuthentication", methods: [...events, ...promise("signInWithGoogle", "signOut")] },
    ],
    nativePromise: async (plugin, method, options) => {
      state.calls.push({ name: `${plugin}.${method}`, options });
      return responses[`${plugin}.${method}`]?.() ?? {};
    },
    nativeCallback: (plugin, method, options, callback) => {
      if (method === "addListener") listeners[`${plugin}.${options.eventName}`] = callback;
      return Promise.resolve("callback-id");
    },
  };
  window.__native = {
    state,
    emit: (event, data = {}) => listeners[event]?.(data),
    ready: (event) => Boolean(listeners[event]),
  };
};

test("앱: 로그인, 공유 수신, 뒤로가기", { timeout: 90_000 }, async (t) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "ko-KR",
  });
  t.after(() => context.close());
  context.setDefaultTimeout(20_000);
  await context.route(`${WORKER_URL}/**`, (route) =>
    route.fulfill({ status: 503, json: { error: "e2e" } })
  );
  await context.addInitScript(installFakeBridge);
  const page = await context.newPage();

  const back = () => page.evaluate(() => window.__native.emit("App.backButton"));
  const share = (payload) =>
    page.evaluate((data) => {
      window.__native.state.share = data;
      window.__native.emit("ShareIntent.shareReceived");
    }, payload);
  const minimized = () => page.evaluate(() => window.__native.state.minimized);

  try {
    await page.goto(APP_URL);
    await page.waitForFunction(
      () =>
        window.__native.ready("App.backButton") && window.__native.ready("ShareIntent.shareReceived")
    );

    // 로그인 전에 받은 공유는 로그인과 약관 동의 후 추가 창으로 이어집니다.
    await share({ title: "공유한 글", text: "읽어보세요 https://example.com/shared" });
    await page.locator(".login-share-notice").waitFor();
    await page.locator(".login-google-btn").click();
    const gate = page.locator(".consent-card");
    await gate.locator(".login-share-notice").waitFor();
    const dialog = page.locator(".dialog-overlay");
    assert.equal(await dialog.count(), 0, "동의 전에 추가 창이 열림");
    for (const box of await gate.locator('input[type="checkbox"]').all()) await box.check();
    await gate.locator(".consent-submit").click();
    await dialog.waitFor();
    assert.equal(
      await dialog.locator('input[type="url"], input[type="text"]').first().inputValue(),
      "https://example.com/shared"
    );
    await page.screenshot({ path: `${SHOT_DIR}/native-1-share.png` });
    const signIn = await page.evaluate(() =>
      window.__native.state.calls.find((call) => call.name.endsWith("signInWithGoogle"))
    );
    assert.equal(signIn.options.skipNativeAuth, true);

    await back();
    await dialog.waitFor({ state: "detached" });
    assert.equal(await minimized(), 0);

    // 겹친 모달은 위쪽부터 하나씩 닫힙니다.
    await page.locator(".mobile-profile-btn").click();
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "이용약관" }).first().click();
    await page.locator(".legal-modal-box").waitFor();
    assert.equal(await dialog.count(), 2);
    await back();
    await page.locator(".legal-modal-box").waitFor({ state: "detached" });
    assert.equal(await dialog.count(), 1, "뒤로가기 한 번에 아래 모달까지 닫힘");
    await back();
    await dialog.waitFor({ state: "detached" });
    assert.equal(await minimized(), 0);

    // 닫을 것이 없으면 앱을 백그라운드로 보냅니다.
    await back();
    assert.equal(await minimized(), 1);

    // 새로고침해도 로그인이 유지되고 서비스 워커는 등록되지 않습니다.
    await page.reload();
    await page.locator(".mobile-profile-btn").waitFor();
    const workers = await page.evaluate(async () =>
      (await navigator.serviceWorker.getRegistrations()).length
    );
    assert.equal(workers, 0);
  } catch (error) {
    await page.screenshot({ path: `${SHOT_DIR}/native-failure.png` }).catch(() => {});
    throw error;
  }
});
