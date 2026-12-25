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

const findScrapCount = async (email) => {
  const uid = await findUid(email);
  const { documents = [] } = await admin(`${DOCS_URL}/scraps?pageSize=300`);
  return documents.filter((doc) => doc.fields?.userId?.stringValue === uid).length;
};

const createScrap = (id, uid, fields = {}) => {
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
        ...fields,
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

const acceptTerms = async (page, { skipTour = true } = {}) => {
  const gate = page.locator(".consent-card");
  await gate.waitFor();
  for (const box of await gate.locator('input[type="checkbox"]').all()) await box.check();
  await gate.locator(".consent-submit").click();
  await gate.waitFor({ state: "detached" });
  // 새로 가입하면 웹에서도 튜토리얼이 나옵니다. 다른 점검을 가리지 않도록 건너뜁니다.
  if (skipTour) {
    const tour = page.locator(".app-tour");
    await tour.getByRole("button", { name: "건너뛰기" }).click();
    await tour.waitFor({ state: "detached" });
  }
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

      if (name === "mobile") {
        // 검색에서 연 상세 보기도 목록에서 펼친 카드와 같은 버튼을 보여줍니다.
        const labelsOf = (row) =>
          row.locator("button").evaluateAll((buttons) => buttons.map((b) => b.title || b.textContent.trim()));
        const listLabels = await labelsOf(item.locator(".mobile-action-row"));
        await page.locator(".mobile-find-btn").click();
        await page.locator(".mobile-find-option").last().click();
        await page.locator(".mobile-search-overlay input").fill("자동 점검용");
        const result = page.locator(".mobile-search-result-card").first();
        await result.locator(".pin-badge").waitFor();
        await shot("3-search");
        await result.click();
        const overlay = page.locator(".scrap-detail-overlay");
        const actions = overlay.locator(".mobile-action-row");
        await actions.waitFor();
        assert.deepEqual(await labelsOf(actions), listLabels);
        assert.equal(await overlay.locator(".detail-action-group").isVisible(), false);
        await page.waitForTimeout(400);
        await shot("3-search-detail");
        await page.setViewportSize({ width: 320, height: 640 });
        const lastButton = await actions.locator("button").last().boundingBox();
        assert.ok(lastButton.x + lastButton.width <= 320, "좁은 화면에서 버튼이 화면 밖으로 나감");
        await shot("3-search-detail-320");
        await page.setViewportSize(options.viewport);
        await actions.locator(".lucide-pencil").click();
        await actions.waitFor({ state: "detached" });
        await overlay.locator(".inline-edit-form").waitFor();
        await overlay.getByRole("button", { name: "닫기" }).click();
        await overlay.waitFor({ state: "detached" });
      }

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

for (const { name, options } of viewports) {
  test(`${name}: 새로 가입하면 튜토리얼을 보여주고, 첫 요약이 끝나면 질문을 제안한다`, { timeout: 90_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    const workerCalls = [];
    const reports = [];
    const events = [];
    await context.route(`${WORKER_URL}/**`, (route) => {
      const request = route.request();
      const headers = {
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "*, Authorization, Content-Type",
        "Access-Control-Allow-Methods": "*",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const { pathname } = new URL(request.url());
      if (pathname === "/telemetry/events") {
        events.push(...request.postDataJSON().events.map((event) => event.name));
        return route.fulfill({ status: 202, headers, json: { accepted: 1 } });
      }
      if (pathname === "/scrap-chat") {
        return route.fulfill({ status: 200, headers, json: { answer: "점검용 AI 답변", noteSnippet: "줄인 답변", basis: "source" } });
      }
      if (pathname === "/ai-reports") {
        reports.push(request.postDataJSON());
        return route.fulfill({ status: 201, headers, json: { ok: true } });
      }
      if (pathname !== "/quota") workerCalls.push(pathname);
      return route.fulfill({ status: 503, headers, json: { error: "e2e" } });
    });
    const page = await context.newPage();
    const shot = (step) => page.screenshot({ path: `${SHOT_DIR}/${name}-first-${step}.png` });

    try {
      await page.goto(APP_URL);
      await page.locator(".onboarding-scene").nth(2).waitFor();
      await page.screenshot({ path: `${SHOT_DIR}/${name}-first-0-login.png`, fullPage: true });

      const email = `first-${name}@example.com`;
      await signIn(page, email);
      await acceptTerms(page, { skipTour: false });
      assert.ok(events.includes("signup_completed"), "가입 이벤트가 바로 전송되어야 함");

      // 새로 가입하면 실제 화면 위 튜토리얼이 나오고, 예시는 저장하거나 서버로 보내지 않습니다.
      const tour = page.locator(".app-tour");
      const next = tour.locator(".app-tour-next");
      await tour.getByRole("heading", { name: "저장은 여기서" }).waitFor();
      await next.click();
      await tour.getByRole("heading", { name: "링크만 붙여넣으세요" }).waitFor();
      await tour.getByText("북마클릿").waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOT_DIR}/${name}-first-2-tour.png` });
      await tour.getByRole("button", { name: "건너뛰기" }).click();
      await tour.waitFor({ state: "detached" });
      assert.deepEqual(workerCalls, [], "튜토리얼 예시는 서버를 호출하지 않아야 함");
      assert.equal(await findScrapCount(email), 0, "튜토리얼 예시가 저장됨");

      // 첫 화면의 "사용법 보기"로 다시 볼 수 있습니다.
      const welcome = page.locator(".first-save-welcome");
      await welcome.waitFor();
      await shot("1-welcome");
      await welcome.getByRole("button", { name: "사용법 보기" }).click();
      await tour.getByRole("heading", { name: "저장은 여기서" }).waitFor();
      await tour.getByRole("button", { name: "건너뛰기" }).click();
      await tour.waitFor({ state: "detached" });

      // 튜토리얼은 새로고침하면 다시 나오지 않습니다(기존 웹 사용자에게는 자동으로 나오지 않음).
      await page.reload();
      await welcome.waitFor();
      await page.waitForTimeout(500);
      assert.equal(await tour.count(), 0, "닫은 튜토리얼이 다시 나옴");

      await welcome.getByRole("button", { name: "내 링크 붙여넣기" }).click();
      const aiHint = page.locator(".first-ai-hint");
      const dialog = page.locator(".dialog-box").last();
      await dialog.locator(".lang-btn.active", { hasText: "AI" }).waitFor();
      assert.equal(await aiHint.count(), 0, "신규 가입자는 AI 요약이 켜져 있어야 함");
      await dialog.locator(".lang-btn", { hasText: "OFF" }).click();
      await aiHint.waitFor();
      await page.waitForTimeout(500);
      await shot("3-dialog");
      await aiHint.getByRole("button", { name: "켜기" }).click();
      await aiHint.waitFor({ state: "detached" });
      await page.keyboard.press("Escape");

      const scrapId = `e2e-first-${name}`;
      await createScrap(scrapId, await findUid(email));
      const prompt = page.locator(".first-ask-prompt");
      await prompt.waitFor();
      assert.equal(await welcome.count(), 0);
      await shot("4-prompt");
      await prompt.getByRole("button", { name: "이 글에 질문해보기" }).click();
      const chat = page.locator(".scrap-right-pane-slot .scrap-chat-panel, .scrap-detail-overlay .scrap-chat-panel").first();
      await chat.waitFor();
      await page.waitForTimeout(500);
      await shot("5-chat");
      const box = await chat.boundingBox();
      assert.ok(box.y >= 0 && box.y < options.viewport.height - 100, `질문란이 화면 밖에 있음: ${box.y}`);
      assert.equal(await prompt.count(), 0);

      await chat.locator(".scrap-chat-input").fill("질문");
      await chat.locator(".scrap-chat-send-btn").click();
      await chat.getByText("원문을 읽고 답했어요").waitFor();
      await chat.getByRole("button", { name: "신고", exact: true }).click();
      const reportBox = page.locator(".ai-report-box");
      await reportBox.waitFor();
      // Escape는 신고 창만 닫고 아래 상세 화면은 남겨야 합니다.
      await page.keyboard.press("Escape");
      await reportBox.waitFor({ state: "detached" });
      assert.ok(await chat.isVisible());
      await chat.getByRole("button", { name: "신고", exact: true }).click();
      await reportBox.getByLabel("사실과 다름").check();
      await reportBox.locator("textarea").fill("점검");
      await page.waitForTimeout(500);
      await shot("5b-report");
      await reportBox.getByRole("button", { name: "신고하기" }).click();
      await chat.getByRole("button", { name: "신고됨" }).waitFor();
      assert.deepEqual(reports, [
        { surface: "chat", reason: "inaccurate", content: "점검용 AI 답변", note: "점검" },
      ]);
      await page.waitForTimeout(400);
      await shot("5c-reported");

      // 메모에는 줄인 문장이 아니라 화면에서 본 답변을 그대로 저장합니다.
      await chat.getByRole("button", { name: "내 메모에 추가" }).click();
      await chat.getByRole("button", { name: "메모에 저장됨" }).waitFor();
      // 화면에 먼저 반영된 뒤 서버에 저장되므로 잠시 기다립니다.
      let savedNote;
      for (let i = 0; i < 20 && !savedNote; i += 1) {
        await page.waitForTimeout(250);
        savedNote = (await admin(`${DOCS_URL}/scraps/${scrapId}`)).fields.userNote?.stringValue;
      }
      assert.equal(savedNote, "점검용 AI 답변");

      await page.reload();
      await page.locator(`#scrap-item-${scrapId}`).waitFor();
      assert.equal(await prompt.count(), 0, "한 번 쓰면 다시 나오지 않아야 함");

      if (name === "mobile") {
        await page.locator(".mobile-drawer-trigger-btn").first().click();
        await page.getByRole("button", { name: /도구/ }).filter({ visible: true }).first().click();
      } else {
        await page.locator(".desktop-top-action-btn").first().click();
      }
      await page.locator(".tools-dialog-box").getByRole("button", { name: "보기", exact: true }).click();
      // 도구 메뉴의 사용법도 웹에서 튜토리얼을 엽니다. 첫 단계에서 Escape를 누르면 닫힙니다.
      const guideTour = page.locator(".app-tour");
      await guideTour.getByRole("heading", { name: "저장은 여기서" }).waitFor();
      await page.waitForTimeout(600);
      await shot("6-guide");
      await page.keyboard.press("Escape");
      await guideTour.waitFor({ state: "detached" });
    } catch (error) {
      await shot("failure").catch(() => {});
      throw error;
    }
  });
}

for (const { name, options } of viewports) {
  test(`${name}: 요약하지 못한 이유는 AI 요약과 구분해 보여준다`, { timeout: 60_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR" });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    await context.route(`${WORKER_URL}/**`, (route) => route.fulfill({ status: 503, json: {} }));
    const page = await context.newPage();
    const email = `notice-${name}@example.com`;
    await signIn(page, email);
    await acceptTerms(page);
    const scrapId = `e2e-notice-${name}`;
    await createScrap(scrapId, await findUid(email), {
      fullSummary: { stringValue: "" },
      errorMessage: { stringValue: "본문을 읽지 않은 이유" },
      userNote: { stringValue: "- 신청 기간\n- 제출 서류:\n  - 신청서\n  - 확인서\n- 신청 방법" },
    });
    await page.locator(`#scrap-item-${scrapId}`).click();
    const notice = page.locator(".smart-summary-notice-box").filter({ visible: true });
    await notice.getByText("본문을 읽지 않은 이유").waitFor();
    // 메모의 들여쓴 항목은 하위 목록으로 보여야 합니다.
    const nested = page.locator(".md-list .md-list > li").filter({ visible: true });
    assert.deepEqual(await nested.allTextContents(), ["신청서", "확인서"]);
    assert.equal(await page.getByText("AI 자동 요약입니다").filter({ visible: true }).count(), 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOT_DIR}/${name}-notice.png` });
  });
}

for (const { name, options } of viewports) {
  test(`${name}: 약관 문서를 바꾸면 맨 위부터 보인다`, { timeout: 60_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    await context.route(`${WORKER_URL}/**`, (route) => route.fulfill({ status: 503, json: {} }));
    const page = await context.newPage();
    const pageY = () => page.evaluate(() => window.scrollY);

    // 공개 페이지: 로그인 화면 아래쪽 링크 → 이용약관 → 개인정보처리방침
    await page.goto(APP_URL);
    await page.locator(".login-legal-link").first().click();
    await page.locator(".legal-page-card").waitFor();
    assert.equal(await pageY(), 0);
    await page.evaluate(() => window.scrollTo(0, 900));
    assert.ok((await pageY()) > 500);
    await page.locator(".legal-doc-tab").nth(1).click();
    await page.waitForURL("**/privacy");
    assert.equal(await pageY(), 0);

    // 앱 안의 창
    await signIn(page, `legal-${name}@example.com`);
    await acceptTerms(page);
    await page.locator(".desktop-profile-btn, .mobile-profile-btn").filter({ visible: true }).click();
    await page.locator(".dialog-box").getByRole("button", { name: "이용약관" }).click();
    const body = page.locator(".legal-modal-scroll");
    await body.waitFor();
    await body.evaluate((el) => el.scrollTo(0, 900));
    assert.ok((await body.evaluate((el) => el.scrollTop)) > 500);
    await page.locator(".legal-modal-box .legal-doc-tab").nth(1).click();
    await page.locator(".legal-modal-box h2", { hasText: "개인정보" }).waitFor();
    assert.equal(await body.evaluate((el) => el.scrollTop), 0);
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

for (const { name, options } of viewports) {
  test(`${name}: 관리자가 신고를 확인하고 처리한다`, { timeout: 60_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    let reports = ["offensive", "inaccurate"].map((reason, i) => ({
      id: `r${i}`,
      createdAt: Date.now(),
      surface: i ? "summary" : "chat",
      reason,
      content: "신고된 AI 답변입니다.\n".repeat(i ? 30 : 2),
      note: i ? "" : "표현이 불쾌합니다.",
    }));
    await context.route(`${WORKER_URL}/**`, (route) => {
      const request = route.request();
      const headers = {
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "*, Authorization, Content-Type",
        "Access-Control-Allow-Methods": "*",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const { pathname, searchParams } = new URL(request.url());
      if (pathname === "/admin/ai-reports") {
        if (request.method() === "DELETE") {
          reports = reports.filter((report) => report.id !== searchParams.get("id"));
        }
        return route.fulfill({ status: 200, headers, json: { total: reports.length, reports } });
      }
      if (pathname.startsWith("/admin/")) return route.fulfill({ status: 200, headers, json: {} });
      return route.fulfill({ status: 503, headers, json: {} });
    });
    const page = await context.newPage();
    await signIn(page, `admin-${name}@example.com`);
    await acceptTerms(page);
    await page.locator(".first-save-welcome").waitFor();
    await page.goto(`${APP_URL}/admin`);
    await page.getByRole("tab", { name: "신고", exact: true }).click();
    const items = page.locator(".admin-report");
    await items.nth(1).waitFor();
    await page.screenshot({ path: `${SHOT_DIR}/${name}-admin-reports.png` });
    await items.first().getByRole("button", { name: "처리 완료" }).click();
    await page.getByRole("heading", { name: "신고 (1건)" }).waitFor();
    assert.equal(await items.count(), 1);
  });
}

for (const { name, options } of viewports) {
  test(`${name}: 차감량을 미리 보여주고, 크레딧이 부족하면 Pro 출시 알림을 신청할 수 있다`, { timeout: 90_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    const quota = {
      serviceMode: "free_open",
      plan: "free",
      resetAt: "2030-01-01T00:00:00.000Z",
      creditsResetAt: "2030-02-01T00:00:00.000Z",
      limits: { credits: 30, monthlyCredits: 100, videoMultimodal: 5, rpm: 10 },
      usage: { credits: 10, monthlyCredits: 40, videoMultimodal: 1 },
      remaining: { credits: 20, monthlyCredits: 60, videoMultimodal: 4 },
      creditCosts: { summary: 1, ask: 1, organize: 1, insight: 3, videoShort: 5, videoLong: 10 },
      proNotify: false,
    };
    await context.route(`${WORKER_URL}/**`, (route) => {
      const request = route.request();
      const headers = {
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "*, Authorization, Content-Type",
        "Access-Control-Allow-Methods": "*, PUT",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const { pathname } = new URL(request.url());
      if (pathname === "/quota") return route.fulfill({ headers, json: quota });
      if (pathname === "/pro-notify") {
        quota.proNotify = request.postDataJSON().enabled;
        return route.fulfill({ headers, json: { quota } });
      }
      return route.fulfill({ status: 503, headers, json: { error: "e2e" } });
    });
    const page = await context.newPage();
    const shot = (step) => page.screenshot({ path: `${SHOT_DIR}/${name}-credits-${step}.png` });

    try {
      await page.goto(APP_URL);
      await signIn(page, `credits-${name}@example.com`);
      await acceptTerms(page);
      const openDialog = () =>
        page.locator(".first-save-welcome").getByRole("button", { name: "내 링크 붙여넣기" }).click();
      const dialog = page.locator(".dialog-box").last();

      await openDialog();
      await dialog.getByText("크레딧 20/30").waitFor();
      await dialog.getByText("요약 1회에 1크레딧을 사용합니다.").waitFor();
      await dialog.locator('input:not([type="file"])').first().fill("https://youtu.be/abcdefghijk");
      await dialog.getByText("요약 1회에 1~10크레딧").waitFor();
      await page.waitForTimeout(500);
      await shot("1-video");

      // 배지를 누르면 자세한 규칙이 열리고, Esc나 바깥을 누르면 안내만 닫힙니다.
      const guide = page.locator(".credit-guide-panel");
      const pill = dialog.locator(".quota-pill");
      await pill.click();
      await guide.getByText("20분 이하 영상").waitFor();
      await shot("1-video-guide");
      await page.keyboard.press("Escape");
      await guide.waitFor({ state: "detached" });
      await pill.click();
      await guide.waitFor();
      await page.mouse.click(4, 4);
      await guide.waitFor({ state: "detached" });
      assert.ok(await dialog.isVisible(), "안내를 닫아도 링크 추가 창은 남아야 함");

      quota.usage = { credits: 30, monthlyCredits: 70, videoMultimodal: 1 };
      quota.remaining = { credits: 0, monthlyCredits: 30, videoMultimodal: 4 };
      await page.reload();
      await openDialog();
      await dialog.getByText("요약 없이 저장됩니다").waitFor();
      await page.waitForTimeout(500);
      await shot("2-empty");
      await dialog.getByRole("button", { name: "출시 알림 받기" }).click();
      await dialog.getByRole("button", { name: "신청 취소" }).waitFor();
      assert.equal(quota.proNotify, true);

      await page.keyboard.press("Escape");
      await page.locator(".dialog-box").waitFor({ state: "detached" });
      await page.locator(".desktop-profile-btn, .mobile-profile-btn").filter({ visible: true }).click();
      const card = page.locator(".profile-quota-card");
      await card.getByText("0/30").waitFor(); // 내 정보도 남은 크레딧 기준
      await card.scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await shot("3-profile");
      await card.getByRole("button", { name: "신청 취소" }).click();
      await card.getByRole("button", { name: "출시 알림 받기" }).waitFor();
      assert.equal(quota.proNotify, false);

      quota.aiPaused = true;
      await page.reload();
      const banner = page.locator(".ai-paused-banner:not(.privacy-update-banner)").filter({ visible: true });
      await banner.getByText("무료 AI 예산을 모두 사용해").waitFor();
      await page.waitForTimeout(500);
      await shot("4-paused-home");
      await openDialog();
      await dialog.getByText("AI 일시 중단").waitFor();
      await dialog.getByText("무료 AI 예산을 모두 사용해").waitFor();
      await dialog.getByRole("button", { name: "출시 알림 받기" }).waitFor();
      await page.waitForTimeout(500);
      await shot("5-paused-dialog");
      await page.keyboard.press("Escape");
      await page.locator(".dialog-box").waitFor({ state: "detached" });
      await banner.getByRole("button").click();
      await banner.waitFor({ state: "detached" });
      await page.reload();
      await page.locator(".first-save-welcome").waitFor();
      assert.equal(await page.locator(".ai-paused-banner:not(.privacy-update-banner)").count(), 0);
    } catch (error) {
      await shot("failure").catch(() => {});
      throw error;
    }
  });
}

for (const { name, options } of viewports) {
  test(`${name}: 영상에 질문하기 전에 차감량과 남은 횟수를 알려준다`, { timeout: 60_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    const quota = {
      serviceMode: "free_open",
      plan: "free",
      resetAt: "2030-01-01T00:00:00.000Z",
      creditsResetAt: "2030-01-01T00:00:00.000Z",
      limits: { credits: 30, monthlyCredits: 100, videoMultimodal: 5, rpm: 10 },
      usage: { credits: 10, monthlyCredits: 40, videoMultimodal: 1 },
      remaining: { credits: 20, monthlyCredits: 60, videoMultimodal: 4 },
      creditCosts: { summary: 1, ask: 1, organize: 1, insight: 3, videoShort: 5, videoLong: 10 },
      proNotify: false,
    };
    const asked = [];
    // 서버에 저장된 대화. 오래된 것부터 25쌍으로 시작합니다.
    let turns = Array.from({ length: 25 }, (_, index) => ({
      id: `old-${index + 1}`,
      createdAt: Date.UTC(2026, 10, 1 + index),
      question: `예전 질문 ${index + 1}번`,
      answer: `예전 답변 ${index + 1}번`,
      basis: "summary",
    }));
    let dropResponse = false;
    const deletions = [];
    await context.route(`${WORKER_URL}/**`, (route) => {
      const request = route.request();
      const headers = {
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "*, Authorization, Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const { pathname, searchParams } = new URL(request.url());
      if (pathname === "/quota") return route.fulfill({ headers, json: quota });
      if (pathname === "/scrap-chat/history") {
        if (request.method() === "DELETE") {
          deletions.push(Object.fromEntries(searchParams));
          const id = searchParams.get("id");
          turns = id ? turns.filter((turn) => turn.id !== id) : [];
          return route.fulfill({ headers, json: { ok: true } });
        }
        const end = Number(searchParams.get("before")) || turns.length;
        const start = Math.max(0, end - 20);
        return route.fulfill({
          headers,
          json: { turns: turns.slice(start, end), nextBefore: start > 0 ? start : null },
        });
      }
      if (pathname === "/scrap-chat") {
        const body = request.postDataJSON();
        asked.push(body);
        turns.push({
          id: body.turnId,
          createdAt: Date.now(),
          question: body.message,
          answer: dropResponse ? "끊긴 사이 저장된 답변" : "영상 답변",
          basis: "video",
          usedGeneralKnowledge: true,
        });
        if (dropResponse) return route.abort();
        const used = { ...quota, remaining: { ...quota.remaining, videoMultimodal: 0 } };
        return route.fulfill({ headers, json: { answer: "영상 답변", basis: "video", usedGeneralKnowledge: true, saved: true, quota: used } });
      }
      return route.fulfill({ status: 503, headers, json: { error: "e2e" } });
    });
    const page = await context.newPage();
    const shot = (step) => page.screenshot({ path: `${SHOT_DIR}/${name}-video-chat-${step}.png` });

    try {
      const email = `video-${name}@example.com`;
      await signIn(page, email);
      await acceptTerms(page);
      await createScrap(`e2e-video-${name}`, await findUid(email), {
        url: { stringValue: "https://www.youtube.com/watch?v=abcdefghijk" },
        contentType: { stringValue: "video" },
        userNote: { stringValue: "비밀 메모" },
      });
      await page.locator(".first-ask-prompt").getByRole("button", { name: "이 글에 질문해보기" }).click();
      const chat = page
        .locator(".scrap-right-pane-slot .scrap-chat-panel, .scrap-detail-overlay .scrap-chat-panel")
        .first();
      const notice = chat.getByText("질문 1회에 1~10크레딧");
      await notice.waitFor();
      const input = await chat.locator(".scrap-chat-input").boundingBox();
      assert.ok((await notice.boundingBox()).y > input.y, "안내는 다른 화면처럼 입력란 아래에 있어야 함");
      await page.waitForTimeout(500);
      await shot("1-notice");
      await chat.locator(".quota-pill").click();
      const guide = page.locator(".credit-guide-panel");
      await guide.getByText("오늘 4회 남았습니다").waitFor();
      const box = await guide.boundingBox();
      const { width, height } = options.viewport;
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, "안내 창이 화면 밖으로 나감");
      await shot("1-guide");
      await page.keyboard.press("Escape");
      await guide.waitFor({ state: "detached" });
      assert.ok(await chat.isVisible(), "안내를 닫아도 상세 화면은 남아야 함");

      await chat.locator(".scrap-chat-chip").first().click();
      await chat.getByText("영상을 보고 답했어요 · 원문에 없는 일반 지식도 담았어요").waitFor();
      await chat.getByText("횟수가 부족해 요약을 보고 답합니다").waitFor();
      assert.equal(asked[0].watchVideo, true);
      assert.ok(!JSON.stringify(asked[0]).includes("비밀 메모"), "메모를 보내지 않아야 함");
      await shot("2-limit");

      // 새로고침해도 대화가 남고, 이전 대화를 이어서 불러옵니다.
      const openChat = async () => {
        await page.reload();
        await page.locator(`#scrap-item-e2e-video-${name}`).click();
      };
      const anyChat = page.locator(".scrap-chat-panel").filter({ visible: true }).first();
      await openChat();
      await anyChat.getByText("영상 답변", { exact: true }).waitFor();
      await anyChat.getByText("원문에 없는 일반 지식도 담았어요").waitFor();
      assert.equal(await anyChat.getByText("예전 답변 1번", { exact: true }).count(), 0);
      await anyChat.scrollIntoViewIfNeeded();
      const title = await anyChat.locator(".scrap-chat-title").filter({ visible: true }).boundingBox();
      const pill = await anyChat.locator(".quota-pill").boundingBox();
      assert.ok(Math.abs(title.y + title.height / 2 - pill.y - pill.height / 2) <= 2, "제목과 크레딧 배지의 줄이 맞아야 함");
      await page.waitForTimeout(500);
      await shot("3-restored");
      await anyChat.screenshot({ path: `${SHOT_DIR}/${name}-video-chat-3-panel.png` });
      await anyChat.getByRole("button", { name: "이전 대화 더 보기" }).click();
      await anyChat.getByText("예전 답변 1번", { exact: true }).waitFor();

      // 응답이 끊겨도 서버에 저장된 답변을 찾아 보여줍니다.
      dropResponse = true;
      await anyChat.locator(".scrap-chat-input").fill("끊긴 질문");
      await anyChat.locator(".scrap-chat-send-btn").click();
      const recovered = anyChat.locator(".scrap-chat-bubble.assistant", { hasText: "끊긴 사이 저장된 답변" });
      await recovered.waitFor();
      assert.equal(await anyChat.locator(".is-error").count(), 0);

      await recovered.getByRole("button", { name: "삭제", exact: true }).click();
      const dialog = page.getByRole("alertdialog");
      await page.waitForTimeout(300);
      await shot("4-delete");
      await dialog.getByRole("button", { name: "삭제", exact: true }).click();
      await recovered.waitFor({ state: "detached" });
      assert.equal(deletions.at(-1).id, asked.at(-1).turnId);

      await anyChat.getByRole("button", { name: "대화 초기화" }).click();
      await dialog.getByRole("button", { name: "삭제", exact: true }).click();
      await anyChat.locator(".scrap-chat-messages").waitFor({ state: "detached" });
      assert.equal(deletions.at(-1).id, undefined);
    } catch (error) {
      await shot("failure").catch(() => {});
      throw error;
    }
  });
}

for (const { name, options } of viewports) {
  test(`${name}: 관리자가 작업별 차감량을 바꾸고 AI 비용을 확인한다`, { timeout: 60_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    const policy = {
      serviceMode: "free_open",
      thinkingLevel: "low",
      free: { credits: 30, monthlyCredits: 100, videoMultimodal: 5, monthlyCostCents: 60 },
      pro: { credits: 100, monthlyCredits: 300, videoMultimodal: 10, monthlyCostCents: 200 },
      freeTotalMonthlyCostCents: 3500,
      creditCosts: { summary: 1, ask: 1, organize: 1, insight: 3, videoShort: 5, videoLong: 10 },
      rpm: 10,
      ipRpm: 30,
      blockedDomains: [],
    };
    let saved = null;
    await context.route(`${WORKER_URL}/**`, (route) => {
      const request = route.request();
      const headers = {
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "*, Authorization, Content-Type",
        "Access-Control-Allow-Methods": "*, PUT",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const { pathname } = new URL(request.url());
      if (pathname === "/admin/policy") {
        if (request.method() === "PUT") saved = request.postDataJSON();
        return route.fulfill({
          headers,
          json: { defaultPolicy: policy, effectivePolicy: saved || policy, hasOverride: Boolean(saved), freeTotalCostMicros: 29_000_000 },
        });
      }
      if (pathname === "/admin/metrics") {
        return route.fulfill({
          headers,
          json: {
            proInterest: { reachedUsers: 4, requestedUsers: 1, ratePct: 25 },
            quotaExceededByType: { credits: 6, video_multimodal: 1 },
            aiUsage: [
              {
                task: "video_long",
                model: "gemini-helium",
                calls: 3,
                completed: 2,
                timeouts: 0,
                inputTokens: 110000,
                outputTokens: 940,
                costUsd: 0.172,
              },
            ],
          },
        });
      }
      if (pathname.startsWith("/admin/")) return route.fulfill({ status: 200, headers, json: {} });
      return route.fulfill({ status: 503, headers, json: {} });
    });
    const page = await context.newPage();
    try {
      await signIn(page, `policy-${name}@example.com`);
      await acceptTerms(page);
      await page.locator(".first-save-welcome").waitFor();
      await page.goto(`${APP_URL}/admin`);
      const longVideo = page.getByLabel("3~20분 영상");
      await longVideo.fill("0");
      assert.equal(await longVideo.evaluate((el) => el.classList.contains("is-invalid")), true);
      await longVideo.fill("12");
      await page.getByText("이번 달 사용: $29.00 / $35.00").waitFor();
      await page.getByText("상한의 80%를 넘었습니다").waitFor();
      await page.locator(".admin-card", { hasText: "Free 전체 월 AI 예산" }).getByRole("spinbutton").fill("5000");
      await page.screenshot({ path: `${SHOT_DIR}/${name}-admin-credits.png`, fullPage: true });
      await page.locator('.admin-page button[type="submit"], form button[type="submit"]').first().click();
      await page.waitForFunction(() => !document.querySelector("form .animate-spin"));
      await page.waitForTimeout(500);
      assert.deepEqual(saved?.creditCosts, { ...policy.creditCosts, videoLong: 12 });
      assert.deepEqual(saved.free, policy.free);
      assert.equal(saved.freeTotalMonthlyCostCents, 5000);

      await page.getByRole("tab", { name: "지표" }).click();
      const usage = page.locator(".admin-card", { hasText: "작업별 AI 토큰 사용량" });
      await usage.getByText("$0.0860").waitFor();
      await page.getByText("한도 도달 4명 중 1명 신청").waitFor();
      await page.screenshot({ path: `${SHOT_DIR}/${name}-admin-metrics.png` });
      await usage.screenshot({ path: `${SHOT_DIR}/${name}-admin-usage.png` });
    } catch (error) {
      await page.screenshot({ path: `${SHOT_DIR}/${name}-policy-failure.png`, fullPage: true }).catch(() => {});
      throw error;
    }
  });
}

for (const { name, options } of viewports) {
  test(`${name}: 스크린샷을 첨부해 다시 분석한다`, { timeout: 90_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    const ingests = [];
    await context.route(`${WORKER_URL}/**`, (route) => {
      const request = route.request();
      const headers = {
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "*, Authorization, Content-Type",
        "Access-Control-Allow-Methods": "*",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (new URL(request.url()).pathname === "/scraps/ingest") {
        ingests.push(request.postDataJSON());
        return route.fulfill({ status: 202, headers, json: { queued: true } });
      }
      return route.fulfill({ status: 503, headers, json: { error: "e2e" } });
    });
    const page = await context.newPage();
    const shot = (step) => page.screenshot({ path: `${SHOT_DIR}/${name}-reanalyze-${step}.png` });

    try {
      const email = `reanalyze-${name}@example.com`;
      await signIn(page, email);
      await acceptTerms(page);
      const uid = await findUid(email);
      await createScrap(`re-link-${name}`, uid, { title: { stringValue: "링크 스크랩" } });
      await createScrap(`re-image-${name}`, uid, {
        title: { stringValue: "이미지 스크랩" },
        sourceType: { stringValue: "image" },
        url: { stringValue: "" },
      });
      const dialog = page.locator(".dialog-box").last();
      const submit = dialog.locator("button.btn");
      const open = async (title) => {
        await page.getByText(title, { exact: true }).filter({ visible: true }).first().click();
        await page.locator(".detail-tool-btn, .mobile-action-square")
          .filter({ visible: true, has: page.locator(".lucide-refresh-cw") }).first().click();
        await dialog.waitFor();
      };
      const attach = async () => {
        await dialog.locator('input[type="file"]').setInputFiles("public/icon-oh-my-scrap-192.png");
        await dialog.locator(".screenshot-preview-img").waitFor();
      };

      await open("이미지 스크랩");
      await dialog.getByText("원본 이미지는 보관하지 않으므로").waitFor();
      assert.equal(await submit.isDisabled(), true);
      await page.waitForTimeout(500);
      await shot("1-image");
      await attach();
      await submit.click();
      await dialog.waitFor({ state: "detached" });
      assert.equal(ingests[0].sourceType, "image");
      assert.equal(ingests[0].mode, "reanalyze");
      assert.ok(ingests[0].image.data && ingests[0].thumbnail);

      await page.reload();
      await open("링크 스크랩");
      await attach();
      await page.waitForTimeout(500);
      await shot("2-link-attached");
      await dialog.getByRole("button", { name: "OFF" }).click();
      assert.equal(await dialog.locator(".screenshot-preview-img").count(), 0);
      await submit.click();
      await dialog.waitFor({ state: "detached" });
      assert.equal(ingests[1].sourceType, "url");
      assert.equal("image" in ingests[1], false);
    } catch (error) {
      await shot("failure").catch(() => {});
      throw error;
    }
  });
}

for (const { name, options } of viewports) {
  test(`${name}: 공식 앱 확인에 실패하면 문의 코드를 보여주고, 관리자가 원인을 보고 허용한다`, { timeout: 90_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", timezoneId: "Asia/Seoul" });
    t.after(() => context.close());
    const blocked = { uid: "blocked-1", email: "blocked@example.com", plan: "free", lastSeenAt: new Date().toISOString() };
    const quota = {
      plan: "free",
      resetAt: new Date(Date.now() + 3600000).toISOString(),
      usage: { credits: 2, monthlyCredits: 12, videoMultimodal: 1 },
      limits: { credits: 40, monthlyCredits: 100, videoMultimodal: 5 },
      remaining: { credits: 38, monthlyCredits: 88, videoMultimodal: 4 },
    };
    const appCheck = {
      lastFailure: {
        reason: "load",
        supportCode: "AC-1",
        client: "app",
        appBuild: 10,
        at: new Date().toISOString(),
      },
      exemptUntil: null,
    };
    await context.route(`${WORKER_URL}/**`, (route) => {
      const request = route.request();
      const headers = {
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "*, Authorization, Content-Type",
        "Access-Control-Allow-Methods": "*",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const { pathname } = new URL(request.url());
      const json = (body, status = 200) => route.fulfill({ status, headers, json: body });
      if (pathname === "/scraps/ingest") {
        return json({ error: "x", code: "APP_CHECK_REQUIRED", reason: "load", supportCode: "AC-1" }, 403);
      }
      if (pathname === "/admin/users") return json({ users: [blocked], totalUsers: 1, proUsers: 0 });
      if (pathname === `/admin/users/${blocked.uid}/app-check`) {
        const { exempt } = request.postDataJSON();
        appCheck.exemptUntil = exempt ? new Date(Date.now() + 7 * 86400000).toISOString() : null;
        return json({ uid: blocked.uid, appCheck });
      }
      if (pathname === `/admin/users/${blocked.uid}`) return json({ ...blocked, quota, appCheck });
      if (pathname.startsWith("/admin/")) return json({});
      return json({}, 503);
    });
    const page = await context.newPage();
    await signIn(page, `app-check-${name}@example.com`);
    await acceptTerms(page);

    await page.locator(".first-save-welcome").waitFor();
    await page.getByRole("button", { name: "내 링크 붙여넣기" }).click();
    const dialog = page.locator(".dialog-box").last();
    await dialog.locator('input:not([type="file"])').first().fill("https://example.com/article");
    await dialog.locator('button[type="submit"]').first().click();
    await page.getByText("문의 코드: AC-1").first().waitFor();
    await page.screenshot({ path: `${SHOT_DIR}/${name}-app-check-blocked.png` });

    await page.goto(`${APP_URL}/admin`);
    await page.getByRole("tab", { name: /사용자/ }).click();
    await page.getByText(blocked.email).first().click();
    await page.getByText("AC-1 · 확인을 실행하지 못함").waitFor();
    // 사용자의 크레딧 화면과 같은 "남은 양" 기준이어야 합니다.
    assert.deepEqual(await page.locator(".profile-quota-value").allTextContents(), ["38/40", "88/100", "4/5"]);
    await page.locator(".profile-quota-grid").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOT_DIR}/${name}-admin-user-quota.png` });
    await page.getByRole("button", { name: "7일 동안 허용" }).click();
    await page.getByRole("button", { name: "예외 해제" }).waitFor();
    await page.locator(".admin-app-check-failure").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOT_DIR}/${name}-app-check-admin.png` });
  });
}

for (const { name, options } of viewports) {
  test(`${name}: 처리방침이 바뀌기 전에 동의한 사용자에게만 변경 공지를 보여준다`, async () => {
    const context = await browser.newContext({ ...options, locale: "ko-KR" });
    try {
      const page = await context.newPage();
      const email = `privacy-${name}@example.com`;
      await signIn(page, email);
      await acceptTerms(page);
      const uid = await findUid(email);
      const setAgreedAt = (timestampValue) =>
        admin(`${DOCS_URL}/users/${uid}?updateMask.fieldPaths=termsAgreedAt`, {
          method: "PATCH",
          body: JSON.stringify({ fields: { termsAgreedAt: { timestampValue } } }),
        });
      const banner = page.locator(".privacy-update-banner");

      await setAgreedAt("2030-01-01T00:00:00Z");
      await banner.waitFor({ state: "detached" });
      await setAgreedAt("2026-12-20T01:00:00Z");
      await banner.waitFor();
      await page.screenshot({ path: `${SHOT_DIR}/privacy-update-${name}.png` });

      await banner.locator(".consent-link").click();
      const dialog = page.getByRole("dialog");
      await dialog.getByText("Firebase App Check").first().waitFor();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });

      await banner.locator(".rediscover-icon-btn").click();
      await banner.waitFor({ state: "detached" });
      await page.reload();
      await page.locator(".app-layout").waitFor();
      await page.waitForTimeout(1000);
      assert.equal(await banner.count(), 0, "닫은 공지는 다시 뜨지 않아야 함");
    } finally {
      await context.close();
    }
  });
}

for (const viewport of viewports) {
  test(`공유된 인사이트의 출처를 누르면 스크랩으로 이동하고 돌아올 수 있다 (${viewport.name})`, async () => {
    const shareId = `e2eShareSource_${viewport.name}`;
    const str = (stringValue) => ({ stringValue });
    const list = (values) => ({ arrayValue: { values } });
    const item = (n) => ({
      mapValue: {
        fields: {
          url: str(`https://example.com/${n}`),
          title: str(`공유 스크랩 ${n}`),
          contentType: str("general"),
          fullSummary: str(Array(12).fill(`내용 ${n}`).join("\n")),
        },
      },
    });
    await admin(`${DOCS_URL}/sharedSpaces?documentId=${shareId}`, {
      method: "POST",
      body: JSON.stringify({
        fields: {
          title: str("공유 점검"),
          items: list([item(1), item(2), item(3), item(4)]),
          artifacts: list([
            {
              mapValue: {
                fields: {
                  presetType: str("executive_briefing"),
                  title: str("인사이트"),
                  content: str(`당근라페 [Source 1], 에그슬럿 [Source 2]이 대표적입니다.\n\n${"긴 본문입니다.\n\n".repeat(20)}`),
                  sourceRefs: list([{ integerValue: "3" }, { integerValue: "-1" }]),
                },
              },
            },
          ]),
        },
      }),
    });

    const context = await browser.newContext({ ...viewport.options, locale: "ko-KR" });
    try {
      const page = await context.newPage();
      await page.goto(`${APP_URL}/s/${shareId}`);
      const chip = page.locator("button.artifact-cite-chip");
      await chip.waitFor();
      assert.equal(await chip.innerText(), "출처 1");
      assert.equal(await page.locator(".artifact-cite-chip.is-missing").innerText(), "출처 2");
      await page.screenshot({ path: `${SHOT_DIR}/share-source-${viewport.name}.png` });

      const inView = (selector) =>
        page.waitForFunction((sel) => {
          const rect = document.querySelector(sel)?.getBoundingClientRect();
          return rect && rect.top >= 0 && rect.bottom <= window.innerHeight;
        }, selector);
      await chip.click();
      await inView(".is-jump-target .public-space-card-title");
      assert.equal(await page.locator(".is-jump-target .public-space-card-title").innerText(), "공유 스크랩 4");
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOT_DIR}/share-source-jump-${viewport.name}.png` });

      await page.locator(".public-space-return-btn").click();
      await inView("button.artifact-cite-chip");
      assert.equal(await page.locator(".is-jump-target").count(), 0);
    } finally {
      await context.close();
    }
  });
}

/** 모의 Worker 응답. `handle`이 값을 반환하지 않으면 503으로 답합니다. */
const mockWorker = (context, handle) =>
  context.route(`${WORKER_URL}/**`, async (route) => {
    const request = route.request();
    const headers = {
      "Access-Control-Allow-Origin": APP_URL,
      "Access-Control-Allow-Headers": "*, Authorization, Content-Type",
      "Access-Control-Allow-Methods": "*",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const result = handle(new URL(request.url()).pathname, request);
    if (result === "disconnect") return route.abort("connectionfailed");
    return route.fulfill({ status: 503, json: { error: "e2e" }, ...result, headers });
  });

const findScrap = async (email) => {
  const uid = await findUid(email);
  const { documents = [] } = await admin(`${DOCS_URL}/scraps?pageSize=300`);
  return documents.find((doc) => doc.fields?.userId?.stringValue === uid)?.fields;
};

for (const { name, options } of viewports) {
  const addButton = name === "mobile" ? ".mobile-add-btn" : '[data-tour="add"]:visible';

  test(`${name}: 오프라인에서 저장하면 창이 닫히고, 연결되면 요약을 접수한다`, { timeout: 60_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(15_000);
    const ingested = [];
    await mockWorker(context, (path, request) => {
      if (path !== "/scraps/ingest") return undefined;
      ingested.push(request.postDataJSON());
      return { status: 202, json: { queued: true } };
    });
    const page = await context.newPage();
    const email = `offline-save-${name}@example.com`;
    await signIn(page, email);
    await acceptTerms(page);
    await page.locator(addButton).first().click();
    const dialog = page.locator(".add-scrap-dialog-box");
    await dialog.locator(".dialog-url-row input").fill("https://example.com/offline");
    await context.setOffline(true);
    await dialog.locator(".dialog-submit-btn").click();
    await page.getByText("연결되면 저장하고 요약합니다").waitFor();
    await dialog.waitFor({ state: "detached" });
    await page.locator('[id^="scrap-item-"]').first().waitFor();
    await page.screenshot({ path: `${SHOT_DIR}/${name}-offline-save.png` });
    assert.equal(ingested.length, 0, "서버에 저장되기 전에는 접수하지 않아야 함");

    await context.setOffline(false);
    for (let i = 0; i < 60 && ingested.length === 0; i += 1) await page.waitForTimeout(250);
    assert.equal(ingested.length, 1);
    assert.equal(ingested[0].url, "https://example.com/offline");
    assert.equal((await findScrap(email)).status.stringValue, "pending");
  });

  test(`${name}: 서버에 연결하지 못하면 번역된 문구를 보여주고 저장한다`, { timeout: 60_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(15_000);
    await mockWorker(context, (path) => (path === "/scraps/ingest" ? "disconnect" : undefined));
    const page = await context.newPage();
    const email = `disconnect-${name}@example.com`;
    await signIn(page, email);
    await acceptTerms(page);
    await page.locator(addButton).first().click();
    await page.locator(".dialog-url-row input").fill("https://example.com/down");
    await page.locator(".dialog-submit-btn").click();
    await page.getByText("연결하지 못했습니다").first().waitFor();
    await page.locator(".add-scrap-dialog-box").waitFor({ state: "detached" });
    let saved;
    for (let i = 0; i < 40 && saved?.status.stringValue !== "failed"; i += 1) {
      await page.waitForTimeout(250);
      saved = await findScrap(email);
    }
    assert.match(saved.errorMessage.stringValue, /^연결하지 못했습니다/);
    assert.equal(await page.getByText("Failed to fetch").count(), 0);
  });

  test(`${name}: 로그인하지 않아도 공유 공간을 신고할 수 있다`, { timeout: 60_000 }, async (t) => {
    const shareId = `e2eShareReport_${name}`;
    await admin(`${DOCS_URL}/sharedSpaces?documentId=${shareId}`, {
      method: "POST",
      body: JSON.stringify({ fields: { title: { stringValue: "신고 점검" }, items: { arrayValue: {} } } }),
    });
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(15_000);
    const reports = [];
    await mockWorker(context, (path, request) => {
      if (path !== "/share-reports") return undefined;
      reports.push(request.postDataJSON());
      return reports.length > 1 ? { status: 201, json: { ok: true } } : undefined;
    });
    const page = await context.newPage();
    await page.goto(`${APP_URL}/s/${shareId}`);
    await page.getByRole("button", { name: "이 공간 신고" }).click();
    const dialog = page.getByRole("dialog", { name: "공개 공유 페이지 신고" });
    await dialog.getByLabel("저작권·개인정보 침해").check();
    await dialog.locator("textarea").fill("내 글을 허락 없이 공유함");
    await page.screenshot({ path: `${SHOT_DIR}/${name}-share-report.png` });
    // 첫 시도는 서버 오류: 창을 닫지 않고 다시 보낼 수 있어야 합니다.
    await dialog.getByRole("button", { name: "신고하기" }).click();
    await dialog.getByRole("alert").waitFor();
    await dialog.getByRole("button", { name: "신고하기" }).click();
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(reports[1], { shareId, reason: "rights", note: "내 글을 허락 없이 공유함" });
    assert.ok(await page.getByRole("button", { name: "신고됨" }).isDisabled());
  });

  test(`${name}: 화면 오류가 나면 안내를 보여주고, 의견을 보낼 수 있다`, { timeout: 60_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(15_000);
    const events = [];
    await mockWorker(context, (path, request) => {
      if (path !== "/telemetry/events") return undefined;
      events.push(...request.postDataJSON().events);
      return { status: 202, json: { accepted: 1 } };
    });
    const page = await context.newPage();
    const email = `crash-${name}@example.com`;
    await signIn(page, email);
    await acceptTerms(page);

    if (name === "mobile") {
      const find = page.locator(".mobile-find-btn");
      const options = page.locator(".mobile-find-options");
      const search = page.locator(".mobile-search-overlay");
      await find.click();
      await page.screenshot({ path: `${SHOT_DIR}/mobile-find-menu.png` });
      await page.mouse.click(60, 300);
      await options.waitFor({ state: "detached" });
      await find.click();
      await page.keyboard.press("Escape");
      await options.waitFor({ state: "detached" });
      await find.click();
      await options.getByRole("button", { name: "검색" }).click();
      await search.waitFor();
      assert.equal(await options.count(), 0, "검색을 골라도 메뉴가 남음");
      await page.keyboard.press("Escape");
      await search.waitFor({ state: "detached" });
      await find.click();
      await options.getByRole("button", { name: "AI에게 묻기" }).click();
      const ask = page.locator(".ask-modal-box");
      await ask.waitFor();
      await page.keyboard.press("Escape");
      await ask.waitFor({ state: "detached" });
      await page.screenshot({ path: `${SHOT_DIR}/mobile-find-closed.png` });
      await page.locator(".mobile-drawer-trigger-btn").first().click();
      await page.locator(".mobile-space-drawer.is-open").getByRole("button", { name: /도구/ }).click();
    } else {
      await page.getByRole("button", { name: "언어 설정, 빠른 수집 및 PWA" }).click();
    }
    const mail = page.getByRole("link", { name: "메일 쓰기" });
    await mail.scrollIntoViewIfNeeded();
    assert.match(await mail.getAttribute("href"), /^mailto:support@ohmyscrap\.app\?subject=/);
    await page.screenshot({ path: `${SHOT_DIR}/${name}-feedback.png` });
    await page.keyboard.press("Escape");

    // 규칙으로는 만들 수 없는 잘못된 문서로 화면 오류를 일으킵니다.
    await createScrap(`e2e-crash-${name}`, await findUid(email), {
      errorMessage: { mapValue: { fields: { broken: { stringValue: "저장한 내용" } } } },
      status: { stringValue: "failed" },
      title: { mapValue: { fields: { broken: { stringValue: "저장한 내용" } } } },
    });
    await page.getByRole("heading", { name: "화면을 표시하지 못했습니다" }).waitFor();
    await page.screenshot({ path: `${SHOT_DIR}/${name}-crash.png` });
    let crash;
    for (let i = 0; i < 40 && !crash; i += 1) {
      await page.waitForTimeout(250);
      crash = events.find((event) => event.name === "client_error");
    }
    assert.match(crash.subKey, /^r-[a-z0-9]+/);
    assert.ok(!JSON.stringify(events).includes("저장한 내용"));
  });
}

for (const { name, options } of viewports) {
  test(`${name}: AI가 분류하지 못하면 크레딧 환불을 알리고 직접 공간을 고를 수 있다`, { timeout: 90_000 }, async (t) => {
    const context = await browser.newContext({ ...options, locale: "ko-KR", serviceWorkers: "block" });
    t.after(() => context.close());
    context.setDefaultTimeout(20_000);
    const quota = {
      serviceMode: "free_open",
      plan: "free",
      resetAt: "2030-01-01T00:00:00.000Z",
      creditsResetAt: "2030-01-01T00:00:00.000Z",
      limits: { credits: 40, monthlyCredits: 100, videoMultimodal: 5, rpm: 10 },
      usage: { credits: 10, monthlyCredits: 10, videoMultimodal: 0 },
      remaining: { credits: 30, monthlyCredits: 90, videoMultimodal: 5 },
      creditCosts: { summary: 1, ask: 1, organize: 1, insight: 3, videoShort: 5, videoLong: 10 },
      proNotify: false,
    };
    const ids = [1, 2, 3].map((n) => `e2e-organize-${name}-${n}`);
    let result = { assignments: [], newSpaceSuggestions: [], refunded: true };
    await context.route(`${WORKER_URL}/**`, async (route) => {
      const request = route.request();
      const headers = {
        "Access-Control-Allow-Origin": APP_URL,
        "Access-Control-Allow-Headers": "*, Authorization, Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const { pathname } = new URL(request.url());
      if (pathname === "/quota") return route.fulfill({ headers, json: quota });
      if (pathname === "/spaces/classify") {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return route.fulfill({ headers, json: { ...result, quota } });
      }
      return route.fulfill({ status: 503, headers, json: { error: "e2e" } });
    });
    const page = await context.newPage();
    const shot = (step) => page.screenshot({ path: `${SHOT_DIR}/${name}-organize-${step}.png` });
    const dialog = page.locator(".space-organize-modal-box");
    const isOneLine = (locator) =>
      locator.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size === 1;
      });

    try {
      if (name === "mobile") await page.setViewportSize({ width: 360, height: 780 });
      await page.goto(APP_URL);
      const email = `organize-${name}@example.com`;
      await signIn(page, email);
      await acceptTerms(page);
      const uid = await findUid(email);
      const now = { timestampValue: new Date().toISOString() };
      await admin(`${DOCS_URL}/spaces?documentId=e2e-space-${name}`, {
        method: "POST",
        body: JSON.stringify({
          fields: {
            userId: { stringValue: uid },
            name: { stringValue: "AI 및 소프트웨어 개발" },
            description: { stringValue: "" },
            icon: { stringValue: "code" },
            color: { stringValue: "indigo" },
            autoClassify: { booleanValue: true },
            sortOrder: { integerValue: "1" },
            createdAt: now,
            updatedAt: now,
          },
        }),
      });
      for (const [index, title] of ["조리원 퇴소 전날 아빠가 할 일 일곱 가지", "입체 카드 만들기", "고향사랑기부제"].entries()) {
        await createScrap(ids[index], uid, {
          title: { stringValue: title },
          url: { stringValue: `https://example.com/organize-${index}` },
        });
      }
      const openOrganize = async () => {
        if (name === "mobile") {
          await page.locator(".mobile-drawer-trigger-btn").first().click();
          await page.locator(".mobile-space-drawer.is-open").getByRole("button", { name: "AI 정리" }).click();
        } else {
          await page.getByRole("button", { name: /AI 정리|AI 자동 정리/ }).filter({ visible: true }).first().click();
        }
        await dialog.getByRole("button", { name: "AI 분류 분석 시작" }).click();
      };

      await page.getByText("입체 카드 만들기").first().waitFor();
      await openOrganize();
      const loading = dialog.locator(".space-organize-loading p");
      await loading.waitFor();
      await page.waitForTimeout(500);
      assert.ok(await isOneLine(dialog.locator("h2")), "제목은 한 줄이어야 함");
      assert.ok(await isOneLine(loading), "분석 중 문구는 한 줄이어야 함");
      await shot("1-analyzing");

      await dialog.getByText("사용한 크레딧은 돌려드렸습니다").waitFor();
      await dialog.getByText("AI가 분류하지 못한 스크랩 3건").waitFor();
      await shot("2-empty");
      await dialog.getByLabel("입체 카드 만들기").selectOption(`e2e-space-${name}`);
      await dialog.getByRole("button", { name: "선택 1건 적용" }).click();
      await dialog.waitFor({ state: "detached" });
      const moved = await admin(`${DOCS_URL}/scraps/${ids[1]}`);
      assert.equal(moved.fields.spaceId.stringValue, `e2e-space-${name}`);

      // 1건짜리 새 공간은 제안하되 미리 선택하지 않습니다.
      result = {
        assignments: [],
        newSpaceSuggestions: [
          { tempId: "new-1", name: "육아", description: "아기 돌봄", icon: "heart", color: "rose", scrapIds: [ids[0]] },
        ],
        refunded: false,
      };
      await openOrganize();
      const card = dialog.locator(".space-organize-card");
      await card.waitFor();
      assert.equal(await card.getByRole("checkbox").isChecked(), false);
      await dialog.getByText("AI가 분류하지 못한 스크랩 1건").waitFor();
      await card.getByRole("checkbox").check();
      await shot("3-single");
      await dialog.getByRole("button", { name: "선택 1건 적용" }).click();
      await dialog.waitFor({ state: "detached" });
      const placed = await admin(`${DOCS_URL}/scraps/${ids[0]}`);
      assert.ok(placed.fields.spaceId.stringValue);
    } catch (error) {
      await shot("failure").catch(() => {});
      throw error;
    }
  });
}
