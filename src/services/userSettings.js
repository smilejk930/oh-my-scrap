/**
 * `users/{uid}` 스냅샷을 어떻게 처리할지 결정합니다.
 * - apply: 문서가 있으므로 설정을 반영
 * - wait: 캐시에만 없으므로 서버 응답을 기다림
 * - ignore: 존재했던 문서가 사라졌으므로(다른 탭·기기에서 탈퇴) 다시 만들지 않음
 * - new: 서버에 문서가 없는 신규 계정. 약관에 동의할 때 문서가 만들어짐
 */
export const decideUserSettingsAction = ({ exists, fromCache, seenBefore }) => {
  if (exists) return "apply";
  if (seenBefore) return "ignore";
  return fromCache ? "wait" : "new";
};
