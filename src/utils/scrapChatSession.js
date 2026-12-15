const MAX_CACHED_SCRAP_SESSIONS = 20;
const sessionCache = new Map();

/**
 * 세션 메모리(LRU Map)에서 스크랩별 AI 대화 내역을 조회합니다.
 */
export const getScrapChatMessages = (scrapId) => {
  if (!scrapId || !sessionCache.has(scrapId)) return [];
  const messages = sessionCache.get(scrapId);
  sessionCache.delete(scrapId);
  sessionCache.set(scrapId, messages);
  return messages;
};

/**
 * 스크랩별 AI 대화 내역을 세션 메모리(최대 20개 스크랩 LRU)에 저장합니다.
 */
export const setScrapChatMessages = (scrapId, messages) => {
  if (!scrapId) return;
  const list = Array.isArray(messages) ? messages : [];
  if (sessionCache.has(scrapId)) {
    sessionCache.delete(scrapId);
  }
  if (list.length === 0) return;

  sessionCache.set(scrapId, list);
  while (sessionCache.size > MAX_CACHED_SCRAP_SESSIONS) {
    const oldestKey = sessionCache.keys().next().value;
    if (oldestKey === undefined) break;
    sessionCache.delete(oldestKey);
  }
};

/**
 * 스크랩 삭제 시 해당 스크랩의 세션 AI 대화 내역을 즉시 비웁니다.
 */
export const clearScrapChatSession = (scrapId) => {
  if (!scrapId) return;
  sessionCache.delete(scrapId);
};

/**
 * 로그아웃 또는 계정 삭제 시 모든 세션 AI 대화 내역을 즉시 비웁니다.
 */
export const clearAllScrapChatSessions = () => {
  sessionCache.clear();
};
