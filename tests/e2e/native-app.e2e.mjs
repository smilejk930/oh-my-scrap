// 앱 전용 분기(네이티브 로그인, 공유 수신, 뒤로가기, 업데이트 안내)를 가짜 Capacitor 브리지로 점검합니다.
// Java·Swift 코드와 실제 Google 로그인은 실기기에서 확인해야 합니다. 실행: npm run e2e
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
        idToken: JSON.stringify({
          sub: window.__e2eAccount || "native-1",
          email: `${window.__e2eAccount || "native"}@example.com`,
          email_verified: true,
        }),
      },
    }),
    "ShareIntent.consumePending": () => {
      const share = state.share;
      state.share = null;
      return share ? { received: true, ...share } : { received: false };
    },
    "App.getInfo": () => ({ name: "OhMyScrap", id: "app.ohmyscrap", build: "7", version: "1.0.6" }),
    // 2 = UPDATE_AVAILABLE, 1 = UPDATE_NOT_AVAILABLE
    "AppUpdate.getAppUpdateInfo": () => ({ updateAvailability: window.__e2eUpdateAvailability || 1 }),
    "App.minimizeApp": () => {
      state.minimized += 1;
    },
  };
  const promise = (...names) => names.map((name) => ({ name, rtype: "promise" }));
  const events = [{ name: "addListener", rtype: "callback" }, ...promise("removeListener")];
  // Capacitor는 이 객체로 플랫폼을 구분합니다.
  if (window.__e2eIos) window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  else window.androidBridge = { postMessage() {} };
  window.Capacitor = {
    // 실제 native-bridge.js도 페이지 스크립트보다 먼저 이 함수를 넣어 줍니다.
    isNativePlatform: () => true,
    PluginHeaders: [
      { name: "App", methods: [...events, ...promise("minimizeApp", "getInfo")] },
      { name: "AppUpdate", methods: promise("getAppUpdateInfo", "openAppStore") },
      { name: "Browser", methods: [...events, ...promise("open")] },
      { name: "ShareIntent", methods: [...events, ...promise("consumePending")] },
      { name: "FirebaseAuthentication", methods: [...events, ...promise("signInWithGoogle", "signOut")] },
    ],
    nativePromise: async (plugin, method, options) => {
      state.calls.push({ name: `${plugin}.${method}`, options });
      return responses[`${plugin}.${method}`]?.() ?? {};
    },
    nativeCallback: (plugin, method, options, callback) => {
      if (method === "addListener") (listeners[`${plugin}.${options.eventName}`] ??= []).push(callback);
      return Promise.resolve("callback-id");
    },
  };
  window.__native = {
    state,
    emit: (event, data = {}) => listeners[event]?.forEach((listener) => listener(data)),
    ready: (event) => Boolean(listeners[event]),
  };
};

test("앱: 심사용 로그인", { timeout: 60_000 }, async (t) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "ko-KR",
  });
  t.after(() => context.close());
  context.setDefaultTimeout(20_000);
  await context.route(`${WORKER_URL}/**`, (route) => {
    if (!route.request().url().endsWith("/review-login")) {
      return route.fulfill({ status: 503, json: { error: "e2e" } });
    }
    return route.request().postDataJSON().password === "right"
      ? route.fulfill({
          json: {
            idToken: JSON.stringify({ sub: "review-1", email: "review@example.com", email_verified: true }),
          },
        })
      : route.fulfill({ status: 401, json: { code: "INVALID_CREDENTIALS" } });
  });
  await context.addInitScript(installFakeBridge);
  const page = await context.newPage();
  await page.goto(APP_URL);
  await page.locator(".review-login-toggle").click();
  const form = page.locator(".review-login-form");
  await form.locator('input[type="text"]').fill("play-reviewer");
  await form.locator('input[type="password"]').fill("wrong");
  await form.locator('button[type="submit"]').click();
  await form.getByRole("alert").waitFor();
  await page.screenshot({ path: `${SHOT_DIR}/native-review-login.png` });
  await form.locator('input[type="password"]').fill("right");
  await form.locator('button[type="submit"]').click();
  await page.locator(".consent-card").waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("oms_review_login")), "1");
});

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

    // 공유를 마치면 첫 사용 튜토리얼이 실제 화면 위에 나옵니다. 뒤로가기는 이전 단계로 갑니다.
    await back();
    const tour = page.locator(".app-tour");
    const next = tour.locator(".app-tour-next");
    // 말풍선이 비춘 영역을 가리거나 화면 밖으로 나가지 않는지도 확인합니다.
    const tourStep = async (name, target) => {
      await tour.getByRole("heading", { name, exact: true }).waitFor();
      const boxes = await page.evaluate((selector) => {
        const box = (el) => el?.getBoundingClientRect().toJSON();
        return {
          hole: box(document.querySelector(".app-tour-hole")),
          bubble: box(document.querySelector(".app-tour-bubble")),
          target: box([...document.querySelectorAll(selector)].find((el) => el.offsetHeight > 0)),
          vw: window.innerWidth,
          vh: window.innerHeight,
        };
      }, target);
      const { hole, bubble, target: el, vw, vh } = boxes;
      assert.ok(el, `${name}: 대상이 화면에 없음`);
      assert.ok(hole.top <= el.top && hole.left <= el.left && hole.right >= Math.min(el.right, vw - 4), `${name}: 대상을 비추지 않음 ${JSON.stringify(boxes)}`);
      if (target.includes(".ask-")) {
        const messages = await page.locator(".ask-messages").boundingBox();
        assert.ok(hole.top >= messages.y - 7, `${name}: 답변 밖까지 비춤`);
      }
      assert.ok(bubble.top >= hole.bottom || bubble.bottom <= hole.top, `${name}: 말풍선이 대상을 가림`);
      assert.ok(bubble.top >= 0 && bubble.bottom <= vh && bubble.left >= 0 && bubble.right <= vw, `${name}: 말풍선이 화면 밖`);
    };
    const steps = [
      ["저장은 여기서", ".mobile-add-btn"],
      ["링크만 붙여넣으세요", ".add-scrap-dialog-box .dialog-url-row"],
      ["저장한 링크는 여기에 모여요", "#scrap-item-tour-sample"],
      ["카드를 누르면 요약이 열려요", "#scrap-item-tour-sample .smart-summary-root"],
      ["내 생각도 남겨 두세요", "#scrap-item-tour-sample .user-note-box"],
      ["이 글이 더 궁금하면 물어보세요", "#scrap-item-tour-sample .scrap-chat-panel"],
      ["주제별로 나눠 보세요", ".mobile-space-drawer.is-open .mobile-drawer-section-head"],
      ["모은 글을 하나로 정리해요", ".synthesize-modal-box .synthesize-preset-grid"],
      ["필요할 때 바로 찾아보세요", ".mobile-find-options"],
      ["답과 출처를 함께 보여줘요", ".ask-bubble.assistant .ask-sources-block"],
    ];
    for (const [index, [name, target]] of steps.entries()) {
      await tourStep(name, target);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SHOT_DIR}/native-3-tutorial-${index + 1}.png` });
      if (index === 1) {
        await back();
        await tourStep(...steps[0]);
        await dialog.waitFor({ state: "detached" });
        // 비춘 버튼을 직접 눌러도 다음으로 넘어갑니다.
        const box = await page.locator(".mobile-add-btn").boundingBox();
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await tourStep(...steps[1]);
      }
      await next.click();
    }
    await tour.waitFor({ state: "detached" });
    await dialog.waitFor({ state: "detached" });
    assert.equal(await page.locator("#scrap-item-tour-sample").count(), 0, "예시 카드가 남음");
    assert.equal(await minimized(), 0);

    // 도구 메뉴의 사용법에서 다시 볼 수 있습니다.
    await page.locator(".mobile-drawer-trigger-btn").first().click();
    await page.getByRole("button", { name: /도구/ }).filter({ visible: true }).first().click();
    await dialog.getByRole("button", { name: "보기", exact: true }).click();
    await tourStep(...steps[0]);
    await tour.getByRole("button", { name: "건너뛰기" }).click();
    await tour.waitFor({ state: "detached" });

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

    // 펼친 찾기 메뉴도 뒤로가기로 닫힙니다.
    await page.locator(".mobile-find-btn").click();
    await page.locator(".mobile-find-options").waitFor();
    await back();
    await page.locator(".mobile-find-options").waitFor({ state: "detached" });
    assert.equal(await minimized(), 0);

    // 닫을 것이 없으면 앱을 백그라운드로 보냅니다.
    await back();
    assert.equal(await minimized(), 1);

    // 새로고침해도 로그인이 유지되고 서비스 워커는 등록되지 않습니다.
    await page.reload();
    await page.locator(".mobile-profile-btn").waitFor();
    await page.waitForTimeout(500);
    assert.equal(await tour.count(), 0, "이미 본 튜토리얼이 다시 나옴");
    const workers = await page.evaluate(async () =>
      (await navigator.serviceWorker.getRegistrations()).length
    );
    assert.equal(workers, 0);

    // 작은 휴대폰과 태블릿의 넓은 화면에서도 모든 단계가 실제 요소를 비춥니다.
    const wideSteps = [
      [steps[0][0], ".desktop-add-btn"],
      steps[1],
      steps[2],
      [steps[3][0], ".detail-pane-card .smart-summary-root"],
      [steps[4][0], ".detail-pane-card .user-note-box"],
      [steps[5][0], ".detail-pane-card .scrap-chat-panel"],
      [steps[6][0], '[data-tour="spaces"]'],
      steps[7],
      [steps[8][0], ".desktop-ask-ai-btn"],
      steps[9],
    ];
    for (const [width, height, sizeSteps] of [
      [320, 568, steps],
      [800, 1200, wideSteps],
      [1280, 800, wideSteps],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => localStorage.removeItem("oms_app_tutorial_seen"));
      await page.reload();
      for (const [index, [name, target]] of sizeSteps.entries()) {
        await tourStep(name, target);
        await page.waitForTimeout(250);
        await page.screenshot({ path: `${SHOT_DIR}/native-4-tutorial-${width}-${index + 1}.png` });
        await next.click();
      }
      await tour.waitFor({ state: "detached" });
    }
  } catch (error) {
    await page.screenshot({ path: `${SHOT_DIR}/native-failure.png` }).catch(() => {});
    throw error;
  }
});

test("앱: 이미 쓰던 휴대폰에서 새로 가입해도 튜토리얼 표시", { timeout: 60_000 }, async (t) => {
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
  await context.addInitScript(() => {
    window.__e2eAccount = "native-rejoin";
    // 이전 계정이 이 휴대폰에서 튜토리얼을 본 상태로 시작합니다.
    if (!localStorage.getItem("e2e_started")) {
      localStorage.setItem("e2e_started", "1");
      localStorage.setItem("oms_app_tutorial_seen", "1");
    }
  });
  const page = await context.newPage();
  const tour = page.locator(".app-tour");

  try {
    await page.goto(APP_URL);
    await page.locator(".login-google-btn").click();
    const gate = page.locator(".consent-card");
    await gate.waitFor();
    for (const box of await gate.locator('input[type="checkbox"]').all()) await box.check();
    await gate.locator(".consent-submit").click();
    await tour.waitFor();

    // 끝내기 전에 앱이 다시 시작되어도 이어서 안내하고, 닫은 뒤에는 다시 나오지 않습니다.
    await page.waitForFunction(() => localStorage.getItem("oms_app_tutorial_seen") === null);
    await page.reload();
    await tour.getByRole("button", { name: "건너뛰기" }).click();
    await tour.waitFor({ state: "detached" });
    await page.reload();
    await page.locator(".mobile-profile-btn").waitFor();
    await page.waitForTimeout(500);
    assert.equal(await tour.count(), 0, "닫은 튜토리얼이 다시 나옴");
  } catch (error) {
    await page.screenshot({ path: `${SHOT_DIR}/native-rejoin-failure.png` }).catch(() => {});
    throw error;
  }
});

test("앱: 지원이 끝난 버전에는 업데이트 안내만 표시", { timeout: 60_000 }, async (t) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "ko-KR",
  });
  t.after(() => context.close());
  context.setDefaultTimeout(20_000);
  const updateUrl = "https://play.google.com/store/apps/details?id=app.ohmyscrap";
  let minVersionCode = 7;
  let offline = false;
  await context.route(`${WORKER_URL}/**`, (route) =>
    offline
      ? route.abort()
      : route.fulfill({
          headers: { "Access-Control-Allow-Origin": "*" },
          json: { status: "ok", app: { android: { minVersionCode, updateUrl } } },
        })
  );
  await context.route("https://play.google.com/**", (route) => route.abort());
  await context.addInitScript(installFakeBridge);
  const page = await context.newPage();
  const gate = page.locator(".update-card");
  const login = page.locator(".login-google-btn");
  const resume = async () => {
    const done = page.waitForEvent(offline ? "requestfailed" : "requestfinished", (request) =>
      request.url().endsWith("/health")
    );
    await page.evaluate(() => window.__native.emit("App.resume"));
    await done;
    await page.waitForTimeout(300);
  };

  // 최소 버전과 같으면 그대로 쓸 수 있습니다.
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__native.ready("App.resume"));
  await login.waitFor();
  await resume();
  assert.equal(await gate.count(), 0);

  // 앱을 켜 둔 사이 최소 버전이 올라가면 돌아왔을 때 안내합니다.
  minVersionCode = 8;
  await resume();
  await gate.waitFor();
  assert.equal(await login.count(), 0);
  await page.screenshot({ path: `${SHOT_DIR}/native-2-update.png` });

  // 확인에 실패해도 이미 표시한 안내는 유지됩니다.
  offline = true;
  await resume();
  assert.equal(await gate.count(), 1);

  const opened = page.waitForRequest(updateUrl);
  await gate.getByRole("button", { name: "업데이트" }).click();
  await opened;

  // 처음부터 확인할 수 없으면 앱을 막지 않습니다.
  await page.goto(APP_URL);
  await login.waitFor();
  await page.waitForTimeout(500);
  assert.equal(await gate.count(), 0);
});

test("앱: 새 버전이 나오면 Play 스토어로 안내", { timeout: 90_000 }, async (t) => {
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
  await context.addInitScript(() => {
    window.__e2eAccount = "native-update";
    window.__e2eUpdateAvailability = 2;
  });
  const page = await context.newPage();
  const prompt = page.getByRole("alertdialog", { name: "새 버전이 나왔습니다" });
  const checks = () =>
    page.evaluate(
      () => window.__native.state.calls.filter((call) => call.name === "AppUpdate.getAppUpdateInfo").length
    );
  const storeOpened = () =>
    page.evaluate(() => window.__native.state.calls.some((call) => call.name === "AppUpdate.openAppStore"));
  const resume = async () => {
    const before = await checks();
    await page.evaluate(() => window.__native.emit("App.resume"));
    await page.waitForFunction(
      (count) =>
        window.__native.state.calls.filter((call) => call.name === "AppUpdate.getAppUpdateInfo").length > count,
      before
    );
  };
  const assertNoPrompt = async (message) => {
    await page.waitForTimeout(1200);
    assert.equal(await prompt.count(), 0, message);
  };
  const answeredDaysAgo = (days) =>
    page.evaluate(
      (ms) => localStorage.setItem("oms_update_prompted_at", String(Date.now() - ms)),
      days * 24 * 60 * 60 * 1000
    );

  try {
    // 로그인·동의·튜토리얼 중에는 나오지 않고, 끝나면 나옵니다.
    await page.goto(APP_URL);
    await page.locator(".login-google-btn").waitFor();
    await assertNoPrompt("로그인 화면에 안내가 나옴");
    await page.locator(".login-google-btn").click();
    const gate = page.locator(".consent-card");
    await gate.waitFor();
    for (const box of await gate.locator('input[type="checkbox"]').all()) await box.check();
    await gate.locator(".consent-submit").click();
    const tour = page.locator(".app-tour");
    await tour.waitFor();
    await assertNoPrompt("튜토리얼 위에 안내가 나옴");
    await tour.getByRole("button", { name: "건너뛰기" }).click();
    await prompt.waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOT_DIR}/native-5-update-prompt.png` });

    // 뒤로가기는 "나중에"와 같고, 바로 다시 묻지 않습니다.
    await page.evaluate(() => window.__native.emit("App.backButton"));
    await prompt.waitFor({ state: "detached" });
    assert.equal(await storeOpened(), false);
    await resume();
    await assertNoPrompt("답한 직후 다시 물음");
    await answeredDaysAgo(2);
    await resume();
    await assertNoPrompt("3일이 되기 전에 다시 물음");

    // 다른 창이 열려 있으면 기다렸다가 닫힌 뒤에 묻습니다.
    await answeredDaysAgo(4);
    await page.locator(".mobile-profile-btn").click();
    await page.locator(".dialog-overlay").waitFor();
    await resume();
    await assertNoPrompt("다른 창 위에 안내가 나옴");
    await page.evaluate(() => window.__native.emit("App.backButton"));
    await prompt.waitFor();
    await prompt.getByRole("button", { name: "업데이트" }).click();
    await prompt.waitFor({ state: "detached" });
    await page.waitForFunction(() =>
      window.__native.state.calls.some((call) => call.name === "AppUpdate.openAppStore")
    );
    await resume();
    await assertNoPrompt("Play 스토어에서 돌아오자 다시 물음");

    // 받을 수 있는 새 버전이 없으면 나오지 않습니다.
    await answeredDaysAgo(4);
    await page.evaluate(() => {
      window.__e2eUpdateAvailability = 1;
    });
    await resume();
    await assertNoPrompt("새 버전이 없는데 안내가 나옴");
  } catch (error) {
    await page.screenshot({ path: `${SHOT_DIR}/native-update-failure.png` }).catch(() => {});
    throw error;
  }
});

test("iOS 앱: 공유 수신, App Store 업데이트 안내", { timeout: 90_000 }, async (t) => {
  const openApp = async (storeId) => {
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
    await context.route("**/src/native/appStore.js*", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `export const IOS_APP_STORE_ID = "${storeId}";`,
      })
    );
    await context.addInitScript(() => {
      window.__e2eIos = true;
      window.__e2eAccount = "native-ios";
      window.__e2eUpdateAvailability = 2;
    });
    await context.addInitScript(installFakeBridge);
    const page = await context.newPage();
    await page.goto(APP_URL);
    await page.waitForFunction(() => window.__native.ready("ShareIntent.shareReceived"));
    return page;
  };
  const callsTo = (page, name) =>
    page.evaluate((target) => window.__native.state.calls.filter((call) => call.name === target), name);

  // 출시 전(스토어 ID 없음)에는 새 버전을 확인하지 않습니다.
  const unreleased = await openApp("");
  await unreleased.locator(".login-google-btn").waitFor();
  await unreleased.waitForFunction(() =>
    window.__native.state.calls.some((call) => call.name === "App.getInfo")
  );
  assert.equal((await callsTo(unreleased, "AppUpdate.getAppUpdateInfo")).length, 0);

  const page = await openApp("1234567890");
  try {
    await page.evaluate(() => {
      window.__native.state.share = { title: "", text: "https://example.com/ios\n공유한 글" };
      window.__native.emit("ShareIntent.shareReceived");
    });
    await page.locator(".login-share-notice").waitFor();
    await page.locator(".login-google-btn").click();
    const gate = page.locator(".consent-card");
    await gate.waitFor();
    for (const box of await gate.locator('input[type="checkbox"]').all()) await box.check();
    await gate.locator(".consent-submit").click();
    const dialog = page.locator(".dialog-overlay");
    await dialog.waitFor();
    assert.equal(await dialog.locator('input[type="url"], input[type="text"]').first().inputValue(), "https://example.com/ios");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    const skipTour = page.locator(".app-tour").getByRole("button", { name: "건너뛰기" });
    const prompt = page.getByRole("alertdialog", { name: "새 버전이 나왔습니다" });
    await skipTour.or(prompt).first().waitFor();
    if (await skipTour.isVisible()) await skipTour.click();

    await prompt.waitFor();
    assert.match(await prompt.innerText(), /App Store에서 업데이트/);
    await prompt.getByRole("button", { name: "업데이트" }).click();
    await page.waitForFunction(() =>
      window.__native.state.calls.some((call) => call.name === "AppUpdate.openAppStore")
    );
    const [opened] = await callsTo(page, "AppUpdate.openAppStore");
    assert.deepEqual(opened.options, { appId: "1234567890" });
  } catch (error) {
    await page.screenshot({ path: `${SHOT_DIR}/native-ios-failure.png` }).catch(() => {});
    throw error;
  }
});
