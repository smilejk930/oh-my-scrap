import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  matchSupportedLanguage,
  normalizeLanguage,
  resolveInitialLanguage,
  TRANSLATIONS,
} from "../src/i18n/translations.js";
import {
  ACCOUNT_DELETION_REASONS,
  getAccountTenureBucket,
  ACCOUNT_CLEANUP_INCOMPLETE,
  requestAccountCleanup,
  runAccountDeletion,
} from "../src/services/accountDeletion.js";
import { getScrapThumbnailSrc } from "../src/utils/scrapThumbnail.js";
import { getConsentStatus, TERMS_VERSION } from "../src/services/consent.js";
import { REQUIRED_TERMS_VERSION } from "../workers/scrape-proxy/src/consent.js";
import { getLegalDocument } from "../src/i18n/legalContent.js";
import { decideUserSettingsAction } from "../src/services/userSettings.js";
import { isEmailAsName, resolveCuratorName } from "../src/utils/curatorName.js";
import { buildSharedSpaceSnapshot } from "../src/utils/sharedSpaceSnapshot.js";

test("initial language: stored choice, then browser order, then English", () => {
  assert.equal(resolveInitialLanguage("en", ["ko-KR"]), "en");
  assert.equal(resolveInitialLanguage("ja", ["ko-KR"]), "ja");
  assert.equal(resolveInitialLanguage(null, ["ko-KR", "en-US"]), "ko");
  assert.equal(resolveInitialLanguage(null, ["ja-JP"]), "ja");
  assert.equal(resolveInitialLanguage(null, ["zh-TW"]), "zh");
  assert.equal(resolveInitialLanguage(null, ["zh-Hant-HK"]), "zh");
  assert.equal(resolveInitialLanguage(null, ["fr-FR", "ja", "ko"]), "ja");
  assert.equal(resolveInitialLanguage(null, ["fr-FR", "de"]), "en");
  assert.equal(resolveInitialLanguage("xx", ["ko"]), "ko");
  assert.equal(resolveInitialLanguage(null, [undefined]), "en");
  assert.equal(resolveInitialLanguage(null), "en");
});

test("language matching does not confuse other codes that share a prefix", () => {
  assert.equal(matchSupportedLanguage("kok-IN"), null);
  assert.equal(matchSupportedLanguage("KO-kr"), "ko");
  assert.equal(normalizeLanguage("fr"), "en");
  assert.equal(normalizeLanguage(null), "en");
});

test("new messages exist in all four languages", () => {
  for (const lang of ["en", "ja", "ko", "zh"]) {
    for (const key of [
      "account.deleteErrorCleanup",
      "account.deleteRetentionNotice",
      "share.curatorNoName",
      "consent.title",
      "consent.signupTitle",
      "consent.cancelSignup",
      "consent.checkingSlow",
      "consent.ageLabel",
      "consent.termsLabel",
      "consent.privacyLabel",
      "account.deleteReason_none",
      ...ACCOUNT_DELETION_REASONS.map((reason) => `account.deleteReason_${reason}`),
      "share.revokeError",
    ]) {
      assert.ok(TRANSLATIONS[lang][key], `${lang} ${key}`);
    }
  }
});

const createDeletionHarness = (cleanup) => {
  const calls = [];
  const step = (name) => async () => {
    calls.push(name);
  };
  return {
    calls,
    run: () =>
      runAccountDeletion({
        deleteDocuments: step("documents"),
        cleanupServer: () => requestAccountCleanup(cleanup),
        deleteProfile: step("profile"),
        deleteAuthUser: step("auth"),
      }),
  };
};

const authorized = async () => ({ Authorization: "Bearer token" });

test("account deletion stops before profile and auth when server cleanup is not confirmed", async () => {
  const failures = {
    "503": { getAuthHeaders: authorized, sendDelete: async () => ({ status: 503 }) },
    "500": { getAuthHeaders: authorized, sendDelete: async () => ({ status: 500 }) },
    "204": { getAuthHeaders: authorized, sendDelete: async () => ({ status: 204 }) },
    timeout: {
      getAuthHeaders: authorized,
      sendDelete: async () => {
        throw new DOMException("timed out", "TimeoutError");
      },
    },
    network: {
      getAuthHeaders: authorized,
      sendDelete: async () => {
        throw new TypeError("Failed to fetch");
      },
    },
    "token error": {
      getAuthHeaders: async () => {
        throw new Error("token refresh failed");
      },
      sendDelete: async () => ({ status: 200 }),
    },
    "missing auth header": {
      getAuthHeaders: async () => ({}),
      sendDelete: async () => ({ status: 200 }),
    },
  };
  for (const [name, cleanup] of Object.entries(failures)) {
    const { calls, run } = createDeletionHarness(cleanup);
    await assert.rejects(run(), { code: ACCOUNT_CLEANUP_INCOMPLETE }, name);
    assert.deepEqual(calls, ["documents"], name);
  }
});

test("account deletion completes when retried after a failed cleanup", async () => {
  const statuses = [503, 200];
  const { calls, run } = createDeletionHarness({
    getAuthHeaders: authorized,
    sendDelete: async () => ({ status: statuses.shift() }),
  });
  await assert.rejects(run(), { code: ACCOUNT_CLEANUP_INCOMPLETE });
  await run();
  assert.deepEqual(calls, ["documents", "documents", "profile", "auth"]);
});

test("profile is created only when the server confirms a never-seen document is missing", () => {
  const decide = (exists, fromCache, seenBefore) =>
    decideUserSettingsAction({ exists, fromCache, seenBefore });
  assert.equal(decide(false, false, false), "new");
  assert.equal(decide(false, true, false), "wait");
  assert.equal(decide(false, false, true), "ignore");
  assert.equal(decide(false, true, true), "ignore");
  assert.equal(decide(true, true, false), "apply");
  assert.equal(decide(true, false, true), "apply");
});

test("curator name never falls back to the email", () => {
  const email = "kim@example.com";
  assert.equal(resolveCuratorName({ settingsName: " Kim ", authName: "Auth", email }), "Kim");
  assert.equal(resolveCuratorName({ settingsName: "", authName: "Auth", email }), "Auth");
  assert.equal(resolveCuratorName({ authName: null, email }), "");
  assert.equal(resolveCuratorName({ settingsName: "KIM@example.com", email }), "");
  assert.equal(resolveCuratorName({ settingsName: email, authName: "Auth", email }), "Auth");
  assert.equal(resolveCuratorName(), "");
});

test("email curator names are recognized even after the 50-character cut", () => {
  const longEmail = `${"a".repeat(60)}@example.com`;
  assert.equal(isEmailAsName(longEmail.slice(0, 50), longEmail), true);
  assert.equal(isEmailAsName("Kim", "kim@example.com"), false);
  assert.equal(isEmailAsName(null, ""), false);
});

test("public snapshot carries no owner identifiers", () => {
  const snapshot = buildSharedSpaceSnapshot({
    userId: "uid-1",
    space: { id: "space-1", userId: "uid-1", name: "Trip" },
    scraps: [{ id: "s1", userId: "uid-1", spaceId: "space-1", url: "https://example.com", title: "A" }],
    artifacts: [{ userId: "uid-1", spaceId: "space-1", title: "T", content: "C" }],
    curatorName: null,
  });
  assert.equal("userId" in snapshot, false);
  assert.equal("sourceSpaceId" in snapshot, false);
  assert.equal(snapshot.curatorName, null);
  assert.doesNotMatch(JSON.stringify(snapshot), /uid-1|space-1/);
});

test("shared insights link sources by item position without exposing scrap IDs", () => {
  const scrap = (id, extra) => ({ id, url: `https://example.com/${id}`, title: id.toUpperCase(), ...extra });
  const { items, artifacts } = buildSharedSpaceSnapshot({
    space: { name: "Trip" },
    scraps: [
      scrap("id-a", { createdAt: 1 }),
      scrap("id-b", { createdAt: 2 }),
      scrap("id-img", { sourceType: "image" }),
    ],
    artifacts: [
      {
        title: "T",
        content: "x [Source 1, 3] y [ID:id-b] z [ID:id-gone]",
        sourceScrapIds: ["id-a", "id-img", "id-b"],
      },
    ],
  });
  assert.deepEqual(items.map((i) => i.title), ["ID-B", "ID-A"]);
  assert.deepEqual(artifacts[0].sourceRefs, [1, -1, 0]);
  assert.equal(artifacts[0].content, "x [Source 1][Source 3] y [Source 3] z");
});

test("the app opens only after the server has stored the current consent", () => {
  const agreed = { termsVersion: TERMS_VERSION, termsAgreedAt: {} };
  const status = (settings, confirmed) => getConsentStatus({ settings, confirmed });
  assert.equal(status(undefined, undefined), "checking");
  assert.equal(status({ language: "ko" }, false), "checking");
  assert.equal(status({}, true), "required");
  assert.equal(status({ ...agreed, termsVersion: "2000-01-01" }, true), "required");
  // 저장 중에는 서버 시각이 아직 null입니다.
  assert.equal(status({ ...agreed, termsAgreedAt: null }, true), "required");
  assert.equal(status(agreed, true), "accepted");
  // 이미 동의한 사용자는 오프라인에서도 열 수 있습니다.
  assert.equal(status(agreed, false), "accepted");
});

test("the required terms version is the same in the app, rules, and worker", () => {
  const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
  assert.equal(rules.match(/function requiredTermsVersion\(\) \{\s*return '([^']+)'/)[1], TERMS_VERSION);
  assert.equal(REQUIRED_TERMS_VERSION, TERMS_VERSION);
});

test("account age is reduced to a range before it is reported", () => {
  const now = Date.UTC(2026, 11, 19);
  const daysAgo = (days) => new Date(now - days * 24 * 60 * 60 * 1000).toUTCString();
  for (const [days, bucket] of [
    [0, "d0"], [1, "d1_7"], [7, "d1_7"], [8, "d8_30"], [30, "d8_30"], [31, "d31_90"], [90, "d31_90"], [91, "d91_plus"],
  ]) {
    assert.equal(getAccountTenureBucket(daysAgo(days), now), bucket, `${days} days`);
  }
  assert.equal(getAccountTenureBucket(undefined, now), "unknown");
});

test("legal documents have the same sections in every language", () => {
  for (const [type, count] of [["terms", 11], ["privacy", 10]]) {
    for (const lang of ["en", "ja", "ko", "zh"]) {
      const { sections } = getLegalDocument(type, lang);
      // 개인정보처리방침은 번호 없는 "변경 내역"이 맨 위에 옵니다.
      const numbered = type === "privacy" ? sections.slice(1) : sections;
      assert.deepEqual(
        numbered.map((section) => section.heading.split(".")[0]),
        Array.from({ length: count }, (_, i) => String(i + 1)),
        `${lang} ${type}`
      );
    }
  }
});

test("privacy change history comes first with the same dates, newest first, in every language", () => {
  const dates = (lang) =>
    getLegalDocument("privacy", lang).sections[0].paragraphs.map((p) => p.match(/^(\d{4}-\d{2}-\d{2})[:：]/)?.[1]);
  const expected = dates("en");
  assert.ok(expected.length > 0 && expected.every(Boolean));
  assert.deepEqual(expected, [...expected].sort().reverse());
  for (const lang of ["ja", "ko", "zh"]) assert.deepEqual(dates(lang), expected, lang);
});

test("thumbnails never load from the Google favicon service", () => {
  assert.equal(getScrapThumbnailSrc("https://www.google.com/s2/favicons?domain=a.com&sz=128"), "/placeholder.svg");
  assert.equal(getScrapThumbnailSrc(null), "/placeholder.svg");
  assert.equal(getScrapThumbnailSrc("https://a.com/og.png"), "https://a.com/og.png");
});

test("legal documents have the same structure in every language", () => {
  for (const doc of ["terms", "privacy"]) {
    const shape = (lang) => getLegalDocument(doc, lang).sections.map((s) => s.paragraphs.length);
    for (const lang of ["ja", "ko", "zh"]) assert.deepEqual(shape(lang), shape("en"), `${doc} ${lang}`);
  }
  for (const lang of ["en", "ja", "ko", "zh"]) {
    assert.match(JSON.stringify(getLegalDocument("terms", lang)), /youtube\.com\/t\/terms/);
    assert.match(JSON.stringify(getLegalDocument("privacy", lang)), /policies\.google\.com\/privacy/);
  }
});
