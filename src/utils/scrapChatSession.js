const MAX_CACHED_SCRAP_SESSIONS = 20;
const EMPTY_SESSION = { messages: [], nextBefore: null };
const sessionCache = new Map();

/**
 * 화면 전환 중에 쓰는 스크랩별 대화 사본(최근 20개 스크랩). 정본은 서버(`GET /scrap-chat/history`)입니다.
 * nextBefore: 이전 대화를 더 불러올 위치. 없으면 null입니다.
 */
export const getScrapChatSession = (scrapId) => {
  const session = sessionCache.get(scrapId);
  if (!session) return EMPTY_SESSION;
  sessionCache.delete(scrapId);
  sessionCache.set(scrapId, session);
  return session;
};

export const updateScrapChatSession = (scrapId, patch) => {
  if (!scrapId) return EMPTY_SESSION;
  const next = { ...getScrapChatSession(scrapId), ...patch };
  sessionCache.delete(scrapId);
  sessionCache.set(scrapId, next);
  while (sessionCache.size > MAX_CACHED_SCRAP_SESSIONS) {
    sessionCache.delete(sessionCache.keys().next().value);
  }
  return next;
};

/** 스크랩 삭제나 대화 초기화 시 사본을 비웁니다. */
export const clearScrapChatSession = (scrapId) => {
  sessionCache.delete(scrapId);
};

/** 로그아웃 또는 계정 삭제 시 모든 사본을 비웁니다. */
export const clearAllScrapChatSessions = () => {
  sessionCache.clear();
};

/** 서버에 저장된 질문·답변 한 쌍을 화면 메시지 두 개로 바꿉니다. */
export const turnsToMessages = (turns) =>
  turns.flatMap((turn) => [
    {
      id: `${turn.id}-q`,
      turnId: turn.id,
      role: "user",
      text: turn.question,
      createdAt: turn.createdAt,
      saved: true,
    },
    {
      id: `${turn.id}-a`,
      turnId: turn.id,
      role: "assistant",
      text: turn.answer,
      noteSnippet: turn.noteSnippet,
      followUps: turn.followUpSuggestions || [],
      basis: turn.basis,
      basisReason: turn.basisReason,
      usedGeneralKnowledge: turn.usedGeneralKnowledge === true,
      createdAt: turn.createdAt,
      saved: true,
    },
  ]);

/**
 * 서버의 최근 대화로 바꾸되, 아직 서버에 없는 메시지(답변 대기·실패·조회 중에 끝난 답변)는 뒤에 남깁니다.
 * requestedAt: 서버에 조회를 보낸 시각
 */
export const mergeLatestTurns = (messages, turns, requestedAt) => {
  const turnIds = new Set(turns.map((turn) => turn.id));
  return [
    ...turnsToMessages(turns),
    ...messages.filter(
      (msg) => !turnIds.has(msg.turnId) && (!msg.saved || msg.createdAt >= requestedAt)
    ),
  ];
};
