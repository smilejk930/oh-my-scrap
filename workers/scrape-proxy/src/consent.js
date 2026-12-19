/** 웹 앱 `src/services/consent.js`의 `TERMS_VERSION`, `firestore.rules`의 `requiredTermsVersion`과 같아야 합니다. */
export const REQUIRED_TERMS_VERSION = "2026-12-20";

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 500;
const acceptedUntil = new Map();

export const forgetConsent = (uid) => acceptedUntil.delete(uid);

/**
 * 현재 이용약관에 동의한 사용자인지 `users/{uid}`에서 확인합니다.
 * 동의한 결과만 잠시 기억하고, 확인하지 못하면 허용하지 않습니다.
 * @returns {Promise<"accepted" | "required" | "unknown">}
 */
export const checkTermsConsent = async ({ projectId, idToken, uid }) => {
  if ((acceptedUntil.get(uid) || 0) > Date.now()) return "accepted";
  acceptedUntil.delete(uid);
  try {
    const response = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/(default)/documents/users/${encodeURIComponent(uid)}?mask.fieldPaths=termsVersion`,
      { headers: { Authorization: `Bearer ${idToken}` }, signal: AbortSignal.timeout(5000) }
    );
    if (response.status === 404) return "required";
    if (!response.ok) return "unknown";
    const data = await response.json();
    if ((data?.fields?.termsVersion?.stringValue || "") < REQUIRED_TERMS_VERSION) return "required";
  } catch {
    return "unknown";
  }
  if (acceptedUntil.size >= CACHE_MAX) acceptedUntil.clear();
  acceptedUntil.set(uid, Date.now() + CACHE_TTL_MS);
  return "accepted";
};
