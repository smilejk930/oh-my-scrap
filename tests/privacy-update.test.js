import test from "node:test";
import assert from "node:assert/strict";
import { PRIVACY_UPDATE, shouldShowPrivacyUpdate } from "../src/services/consent.js";

const agreed = (ms) => ({ termsAgreedAt: { toMillis: () => ms } });

test("처리방침 변경 공지는 바뀌기 전에 동의하고 닫지 않은 사용자에게만 보인다", () => {
  const before = agreed(PRIVACY_UPDATE.publishedAt - 1);
  assert.ok(Number.isFinite(PRIVACY_UPDATE.publishedAt));
  assert.equal(shouldShowPrivacyUpdate({ settings: before, dismissedId: null }), true);
  assert.equal(shouldShowPrivacyUpdate({ settings: before, dismissedId: "older" }), true);
  assert.equal(shouldShowPrivacyUpdate({ settings: before, dismissedId: PRIVACY_UPDATE.id }), false);
  assert.equal(
    shouldShowPrivacyUpdate({ settings: agreed(PRIVACY_UPDATE.publishedAt), dismissedId: null }),
    false
  );
  assert.equal(shouldShowPrivacyUpdate({ settings: { termsAgreedAt: null }, dismissedId: null }), false);
  assert.equal(shouldShowPrivacyUpdate({ settings: undefined, dismissedId: null }), false);
});
