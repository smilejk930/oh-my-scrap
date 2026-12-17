import { doc, runTransaction } from "firebase/firestore";

/**
 * `users/{uid}` 스냅샷을 어떻게 처리할지 결정합니다.
 * - apply: 문서가 있으므로 설정을 반영
 * - wait: 캐시에만 없으므로 서버 응답을 기다림
 * - ignore: 존재했던 문서가 사라졌으므로(다른 탭·기기에서 탈퇴) 다시 만들지 않음
 * - create: 서버에 문서가 없는 신규 계정
 */
export const decideUserSettingsAction = ({ exists, fromCache, seenBefore }) => {
  if (exists) return "apply";
  if (seenBefore) return "ignore";
  return fromCache ? "wait" : "create";
};

/**
 * 서버에 문서가 없을 때만 초기 설정을 생성합니다. 이미 있으면 덮어쓰지 않습니다.
 */
export const createUserSettingsIfMissing = async (db, uid, initialSettings) => {
  const userDocRef = doc(db, "users", uid);
  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(userDocRef);
    if (snap.exists()) return false;
    transaction.set(userDocRef, initialSettings);
    return true;
  });
};
