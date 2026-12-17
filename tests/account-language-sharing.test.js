import test from "node:test";
import assert from "node:assert/strict";

import {
  matchSupportedLanguage,
  normalizeLanguage,
  resolveInitialLanguage,
  TRANSLATIONS,
} from "../src/i18n/translations.js";
import {
  ACCOUNT_CLEANUP_INCOMPLETE,
  requestAccountCleanup,
  runAccountDeletion,
} from "../src/services/accountDeletion.js";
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
  assert.equal(decide(false, false, false), "create");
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
