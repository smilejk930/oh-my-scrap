import { requestChatHistory } from "./gemini";
import { canPersistUserData, CHAT_DELETE_STORAGE_PREFIX } from "./localUserData";

/** 저장된 대화를 최근 20개 단위로 조회합니다. before가 있으면 그보다 이전 대화입니다. */
export const fetchScrapChatTurns = (scrapId, before = null) =>
  requestChatHistory("GET", { scrapId, ...(before ? { before } : {}) });

export const deleteScrapChatTurn = (scrapId, turnId) =>
  requestChatHistory("DELETE", { scrapId, id: turnId });

export const clearScrapChatHistory = (scrapId) => requestChatHistory("DELETE", { scrapId });

const readQueue = (uid) => {
  try {
    const ids = JSON.parse(localStorage.getItem(`${CHAT_DELETE_STORAGE_PREFIX}${uid}`) || "[]");
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
};

const writeQueue = (uid, ids) => {
  if (!canPersistUserData()) return;
  try {
    const key = `${CHAT_DELETE_STORAGE_PREFIX}${uid}`;
    if (ids.length > 0) localStorage.setItem(key, JSON.stringify(ids));
    else localStorage.removeItem(key);
  } catch {
    // storage unavailable
  }
};

/**
 * 스크랩을 지우기 전에 대화 삭제를 예약합니다. 오프라인이거나 앱이 종료돼도 다음 실행에서 마저 지웁니다.
 */
export const queueScrapChatDeletion = (uid, scrapId) =>
  writeQueue(uid, [...new Set([...readQueue(uid), scrapId])]);

export const cancelScrapChatDeletion = (uid, scrapId) =>
  writeQueue(uid, readQueue(uid).filter((id) => id !== scrapId));

/** 예약된 대화 삭제를 실행합니다. 실패한 것은 남겨 두고 다음에 다시 시도합니다. */
export const flushScrapChatDeletions = async (uid) => {
  for (const scrapId of readQueue(uid)) {
    try {
      await requestChatHistory("DELETE", { scrapId, scrapDeleted: "1" });
      cancelScrapChatDeletion(uid, scrapId);
    } catch {
      return;
    }
  }
};
