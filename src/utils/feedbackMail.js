export const SUPPORT_EMAIL = "support@ohmyscrap.app";

/** 의견 메일 주소를 만듭니다. `context`(앱 버전 등)는 본문 끝에 넣어 보내기 전에 사용자가 보고 지울 수 있게 합니다. */
export const buildFeedbackMailto = ({ subject, context = "" }) => {
  const body = context ? `\n\n---\n${context}` : "";
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
};
