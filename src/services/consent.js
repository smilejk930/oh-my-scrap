/**
 * 사용자가 동의해야 하는 이용약관·개인정보처리방침 버전. 내용이 사용자에게 불리하거나 중요하게 바뀔 때만 올립니다.
 * `firestore.rules`의 `requiredTermsVersion`, Worker `src/consent.js`의 `REQUIRED_TERMS_VERSION`과 항상 같아야 합니다.
 * 앱에 포함된 버전이 낮으면 동의를 저장할 수 없으므로, 올릴 때는 Android 앱도 새로 배포해야 합니다.
 * 올리면 기존 사용자 모두에게 동의 화면이 다시 표시됩니다. (문구 정정은 LEGAL_EFFECTIVE_DATE만 변경)
 */
export const TERMS_VERSION = "2026-12-20";

/**
 * 동의 상태를 판단합니다. `accepted`일 때만 앱을 엽니다.
 * - accepted: 현재 약관에 동의한 기록이 서버에 저장됨 (저장 중이면 termsAgreedAt이 아직 null)
 * - required: 동의 기록이 없음을 서버가 확인함
 * - checking: 아직 서버 응답이 없어 알 수 없음
 */
export const getConsentStatus = ({ settings, confirmed }) => {
  if (settings?.termsVersion === TERMS_VERSION && settings.termsAgreedAt) return "accepted";
  return settings && confirmed ? "required" : "checking";
};
