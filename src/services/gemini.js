import { getProxyBaseUrl, getAuthHeaders, fetchWithTimeout } from "./scraper";
import { normalizeLanguage, translate } from "../i18n/translations";
import { selectAdaptiveAskContext } from "../utils/ragRetriever";
import { requestAccountCleanup } from "./accountDeletion";
import { getRequestErrorKey } from "../utils/requestError";

const ANALYZE_TIMEOUT_MS = 80000;
const IMAGE_ANALYZE_TIMEOUT_MS = 85000;
const VIDEO_ANALYZE_TIMEOUT_MS = 90000;
const INGEST_TIMEOUT_MS = 15000;
const ASK_TIMEOUT_MS = 75000;
const SYNTHESIZE_TIMEOUT_MS = 90000;
const QUOTA_TIMEOUT_MS = 5000;
const ACCOUNT_CLEANUP_TIMEOUT_MS = 15000;

export const QUOTA_ERROR_CODES = new Set([
  "DAILY_LIMIT_EXCEEDED",
  "RATE_LIMITED",
  "PLAN_REQUIRED",
  "YOUTUBE_MULTIMODAL_CIRCUIT_OPEN",
  // 한도 오류는 아니지만 같은 방식으로 번역된 안내를 보여줍니다.
  "APP_CHECK_REQUIRED",
]);

/** Worker `src/appCheck.js`의 `APP_CHECK_SUPPORT_CODES`와 같은 원인 목록입니다. */
const APP_CHECK_REASONS = new Set(["load", "timeout", "rejected", "no_info", "invalid"]);

export const isAiQuotaError = (error) => Boolean(error && QUOTA_ERROR_CODES.has(error.code));

export const formatResetTimeLocal = (resetAtIso, language = "en") => {
  if (!resetAtIso) return "";
  try {
    const date = new Date(resetAtIso);
    if (Number.isNaN(date.getTime())) return "";
    const normalizedLang = normalizeLanguage(language);
    const localeMap = { en: "en-US", ko: "ko-KR", ja: "ja-JP", zh: "zh-CN" };
    const isLaterThanDay = date.getTime() - Date.now() > 24 * 60 * 60 * 1000;
    return new Intl.DateTimeFormat(localeMap[normalizedLang] || "en-US", {
      ...(isLaterThanDay ? { month: "short", day: "numeric" } : {}),
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return "";
  }
};

export const formatAiQuotaErrorMessage = (error, language = "en") => {
  const normalizedLang = normalizeLanguage(language);
  if (!error) return translate(normalizedLang, "detail.analyzeError");
  const resetTime = formatResetTimeLocal(error.resetAt, normalizedLang) || "22:00 UTC";

  switch (error.code) {
    case "DAILY_LIMIT_EXCEEDED": {
      if (error.quotaType === "free_budget") {
        return translate(normalizedLang, "aiPaused.body", { time: resetTime });
      }
      if (error.quotaType === "video_multimodal") {
        return translate(normalizedLang, "quota.dailyVideoExceeded", {
          limit: error.limit ?? 0,
          resetTime,
        });
      }
      return translate(normalizedLang, "quota.creditsExceeded", {
        cost: error.cost ?? 0,
        remaining: error.quota?.remaining?.credits ?? 0,
        resetTime,
      });
    }
    case "RATE_LIMITED":
      return translate(normalizedLang, "quota.rateLimited", {
        seconds: error.retryAfterSeconds || 60,
      });
    case "PLAN_REQUIRED":
      return translate(normalizedLang, "quota.planRequired");
    case "YOUTUBE_MULTIMODAL_CIRCUIT_OPEN":
      return translate(normalizedLang, "quota.youtubeCircuitOpen");
    case "APP_CHECK_REQUIRED": {
      const cause = APP_CHECK_REASONS.has(error.reason) ? error.reason : "no_info";
      const guide = translate(normalizedLang, `quota.appCheck_${cause}`);
      if (!error.supportCode) return guide;
      return `${guide} ${translate(normalizedLang, "quota.appCheckSupportCode", { code: error.supportCode })}`;
    }
    default:
      return error.message || translate(normalizedLang, "detail.analyzeError");
  }
};

/** 저장·AI 요청 오류를 화면에 보여줄 번역된 문구로 바꿉니다. 원문은 호출한 곳에서 콘솔에 남깁니다. */
export const formatRequestErrorMessage = (error, language, fallbackKey = "detail.analyzeError") =>
  isAiQuotaError(error)
    ? formatAiQuotaErrorMessage(error, language)
    : translate(normalizeLanguage(language), getRequestErrorKey(error, fallbackKey));

const createWorkerError = (status, errBody, fallbackReason) => {
  const err = new Error(errBody?.error || fallbackReason);
  err.status = status;
  if (errBody?.code) err.code = errBody.code;
  if (errBody?.quotaType) err.quotaType = errBody.quotaType;
  if (errBody?.reason) err.reason = errBody.reason;
  if (errBody?.supportCode) err.supportCode = errBody.supportCode;
  if (typeof errBody?.limit === "number") err.limit = errBody.limit;
  if (typeof errBody?.used === "number") err.used = errBody.used;
  if (typeof errBody?.cost === "number") err.cost = errBody.cost;
  if (errBody?.resetAt) err.resetAt = errBody.resetAt;
  if (typeof errBody?.retryAfterSeconds === "number") {
    err.retryAfterSeconds = errBody.retryAfterSeconds;
  }
  if (errBody?.circuitOpenUntil) err.circuitOpenUntil = errBody.circuitOpenUntil;
  if (errBody?.quota && typeof errBody.quota === "object") err.quota = errBody.quota;
  return err;
};

/**
 * 비동기 스크랩 수집 및 AI 분석 작업을 Worker(POST /scraps/ingest)에 접수합니다.
 * 이미지가 없는 경량 요청(< 60KB)은 백그라운드/모바일 전환 시에도 유실되지 않도록 keepalive를 활성화합니다.
 */
export const ingestScrap = async (payload = {}) => {
  const baseUrl = getProxyBaseUrl();
  const authHeaders = await getAuthHeaders();
  const serializedBody = JSON.stringify(payload);
  const canUseKeepalive = !payload?.image && serializedBody.length < 60000;

  const response = await fetchWithTimeout(
    `${baseUrl}/scraps/ingest`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: serializedBody,
      ...(canUseKeepalive ? { keepalive: true } : {}),
    },
    INGEST_TIMEOUT_MS
  );

  if (!response.ok) {
    let errBody = null;
    try {
      errBody = await response.json();
    } catch {
      // ignore JSON parse errors
    }
    throw createWorkerError(response.status, errBody, `HTTP ${response.status}`);
  }

  return response.json();
};

/**
 * URL의 본문 내용 또는 스크린샷 이미지를 Cloudflare Worker(/analyze)를 통해 분석하여 요약본과 태그를 생성합니다.
 * @param {string} content - URL에서 추출된 텍스트 내용 또는 보조 컨텍스트
 * @param {string} language - 분석 결과 언어 ('en', 'ja', 'ko', or 'zh')
 * @param {string|null} videoUrl - YouTube 영상 URL. 지정 시 Gemini의 비디오 이해 기능으로 영상 자체를 분석.
 * @param {{ contentTypeHint?: string | null, lowResVideo?: boolean, image?: { mimeType: string, data: string } | null, throwOnError?: boolean }} [options]
 * @returns {Promise<{title: string, tags: string[], contentType: string, fullSummary: string, quota?: object | null}>}
 */
export const analyzeContent = async (content, language = "en", videoUrl = null, options = {}) => {
  const normalizedLang = normalizeLanguage(language);
  const imagePayload =
    options?.image && typeof options.image.mimeType === "string" && typeof options.image.data === "string"
      ? { mimeType: options.image.mimeType, data: options.image.data }
      : null;
  const safeContent =
    content && content.trim()
      ? content.substring(0, 12000)
      : imagePayload
        ? ""
        : "No content found on this page.";

  try {
    const baseUrl = getProxyBaseUrl();
    const authHeaders = await getAuthHeaders();

    const response = await fetchWithTimeout(
      `${baseUrl}/analyze`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          content: safeContent,
          language: normalizedLang,
          videoUrl,
          contentTypeHint: options?.contentTypeHint || null,
          lowResVideo: Boolean(options?.lowResVideo),
          ...(imagePayload ? { image: imagePayload } : {}),
        }),
      },
      videoUrl ? VIDEO_ANALYZE_TIMEOUT_MS : imagePayload ? IMAGE_ANALYZE_TIMEOUT_MS : ANALYZE_TIMEOUT_MS
    );

    if (!response.ok) {
      let errBody = null;
      try {
        errBody = await response.json();
      } catch {
        // ignore JSON parse errors
      }
      throw createWorkerError(response.status, errBody, `HTTP ${response.status}`);
    }

    const parsed = await response.json();
    if (parsed?.title && Array.isArray(parsed?.tags) && parsed?.fullSummary) {
      return {
        title: parsed.title,
        tags: parsed.tags,
        contentType: parsed.contentType || (videoUrl ? "video" : "general"),
        fullSummary: parsed.fullSummary,
        suggestedPrompts: Array.isArray(parsed.suggestedPrompts)
          ? parsed.suggestedPrompts
              .filter((p) => typeof p === "string" && p.trim())
              .map((p) => p.replace(/\s+/g, " ").trim().slice(0, 60))
              .slice(0, 3)
          : [],
        quota: parsed.quota || null,
      };
    }

    throw new Error("Invalid format returned by AI");
  } catch (error) {
    if (isAiQuotaError(error) || options?.throwOnError) {
      throw error;
    }
    console.error("Gemini Analysis completely failed:", error);
    return {
      title: translate(normalizedLang, "service.analysisFailedTitle"),
      tags: [translate(normalizedLang, "service.analysisFailedTag")],
      contentType: "general",
      fullSummary: translate(normalizedLang, "service.analysisFailedSummary", {
        reason: error.message?.substring(0, 100) || translate(normalizedLang, "service.checkConnection"),
      }),
    };
  }
};

/**
 * 저장된 내 보관함 스크랩들을 컨텍스트로 Cloudflare Worker(/ask)에 자연어 질문을 보냅니다.
 * @param {string} question
 * @param {Array} scraps
 * @param {string} language
 * @returns {Promise<{answer: string, matchedIds: string[], followUpSuggestions: string[]}>}
 */
export const askMyScraps = async (question, scraps = [], language = "en", options = {}) => {
  const normalizedLang = normalizeLanguage(language);
  const cleanQuestion = typeof question === "string" ? question.trim() : "";
  if (!cleanQuestion) {
    throw new Error(translate(normalizedLang, "service.enterQuestion"));
  }

  const spaceId = typeof options?.spaceId === "string" ? options.spaceId : null;
  const spaceName =
    typeof options?.spaceName === "string" ? options.spaceName.trim().slice(0, 60) : "";

  const { selected } = selectAdaptiveAskContext(cleanQuestion, scraps, { spaceId });

  const baseUrl = getProxyBaseUrl();
  const authHeaders = await getAuthHeaders();

  const response = await fetchWithTimeout(
    `${baseUrl}/ask`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify({
        question: cleanQuestion,
        language: normalizedLang,
        scraps: selected,
        scope: spaceId && spaceId !== "all" ? "space" : "all",
        ...(spaceName ? { spaceName } : {}),
      }),
    },
    ASK_TIMEOUT_MS
  );

  if (!response.ok) {
    let errBody = null;
    try {
      errBody = await response.json();
    } catch {
      // ignore JSON parse errors
    }
    throw createWorkerError(response.status, errBody, `HTTP ${response.status}`);
  }

  const data = await response.json();
  if (typeof data?.answer !== "string") {
    throw new Error(translate(normalizedLang, "service.invalidAskResponse"));
  }

  return {
    answer: data.answer,
    matchedIds: Array.isArray(data.matchedIds) ? data.matchedIds : [],
    followUpSuggestions: Array.isArray(data.followUpSuggestions) ? data.followUpSuggestions : [],
    quota: data.quota || null,
  };
};

/**
 * 개별 스크랩에 대한 AI 대화를 Cloudflare Worker(/scrap-chat)에 요청합니다.
 * Worker가 원문(또는 watchVideo일 때 YouTube 영상)을 보고 답하며, 요약은 볼 수 없을 때만 씁니다. 개인 메모는 보내지 않습니다.
 */
export const chatWithScrap = async ({
  scrap,
  message,
  actionChipId = null,
  history = [],
  watchVideo = false,
  turnId,
  language = "en",
} = {}) => {
  const normalizedLang = normalizeLanguage(language);
  const cleanMessage = typeof message === "string" ? message.trim().slice(0, 500) : "";
  if (!cleanMessage) {
    throw new Error(translate(normalizedLang, "chat.emptyMessageError"));
  }

  const scrapPayload = {
    id: typeof scrap?.id === "string" ? scrap.id : "",
    title: typeof scrap?.title === "string" ? scrap.title.slice(0, 300) : "",
    url: typeof scrap?.url === "string" ? scrap.url : "",
    sourceType: scrap?.sourceType === "image" ? "image" : "url",
    contentType: typeof scrap?.contentType === "string" ? scrap.contentType : "general",
    fullSummary: typeof scrap?.fullSummary === "string" ? scrap.fullSummary.slice(0, 10000) : "",
  };

  const sanitizedHistory = Array.isArray(history)
    ? history
        .filter(
          (m) =>
            m &&
            (m.role === "user" || m.role === "assistant") &&
            typeof m.text === "string" &&
            m.text.trim() &&
            !m.error
        )
        .slice(-8)
        .map((m) => ({
          role: m.role,
          text: m.text.trim().slice(0, 1000),
        }))
    : [];

  const baseUrl = getProxyBaseUrl();
  const authHeaders = await getAuthHeaders();

  const response = await fetchWithTimeout(
    `${baseUrl}/scrap-chat`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify({
        scrap: scrapPayload,
        message: cleanMessage,
        ...(actionChipId ? { actionChipId } : {}),
        history: sanitizedHistory,
        ...(watchVideo ? { watchVideo, longVideo: true } : {}),
        turnId,
        language: normalizedLang,
      }),
    },
    watchVideo ? VIDEO_ANALYZE_TIMEOUT_MS : ASK_TIMEOUT_MS
  );

  if (!response.ok) {
    let errBody = null;
    try {
      errBody = await response.json();
    } catch {
      // ignore JSON parse errors
    }
    if (errBody?.code === "SCRAP_CONTEXT_EMPTY") {
      errBody.error = translate(normalizedLang, "chat.sourceUnavailable");
    }
    throw createWorkerError(response.status, errBody, `HTTP ${response.status}`);
  }

  const data = await response.json();
  if (typeof data?.answer !== "string") {
    throw new Error(translate(normalizedLang, "chat.invalidResponse"));
  }

  return {
    answer: data.answer,
    followUpSuggestions: Array.isArray(data.followUpSuggestions)
      ? data.followUpSuggestions
      : [],
    basis: ["source", "video", "summary"].includes(data.basis) ? data.basis : null,
    usedGeneralKnowledge: data.usedGeneralKnowledge === true,
    saved: data.saved === true,
    basisReason: typeof data.basisReason === "string" ? data.basisReason : null,
    quota: data.quota || null,
  };
};

/** 저장된 스크랩 대화를 조회하거나 삭제합니다 (GET·DELETE /scrap-chat/history). */
export const requestChatHistory = async (method, params) => {
  const response = await fetchWithTimeout(
    `${getProxyBaseUrl()}/scrap-chat/history?${new URLSearchParams(params)}`,
    { method, headers: await getAuthHeaders() },
    INGEST_TIMEOUT_MS
  );
  if (!response.ok) throw createWorkerError(response.status, null, `HTTP ${response.status}`);
  return response.json();
};

/**
 * 현재 로그인 사용자의 하루 AI 크레딧과 작업별 차감량을 Worker(GET /quota)에서 조회합니다.
 */
export const fetchAiQuota = async () => {
  try {
    const baseUrl = getProxyBaseUrl();
    const authHeaders = await getAuthHeaders();
    if (!authHeaders.Authorization) return null;
    const response = await fetchWithTimeout(
      `${baseUrl}/quota`,
      {
        method: "GET",
        headers: authHeaders,
      },
      QUOTA_TIMEOUT_MS
    );
    if (!response.ok) return null;
    const data = await response.json();
    if (data && typeof data === "object" && data.limits && data.usage) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
};

/**
 * Pro 출시 알림을 신청하거나 취소하고, 갱신된 쿼터를 반환합니다.
 */
export const setProNotify = async (enabled) => {
  const response = await fetchWithTimeout(
    `${getProxyBaseUrl()}/pro-notify`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...(await getAuthHeaders()) },
      body: JSON.stringify({ enabled }),
    },
    INGEST_TIMEOUT_MS
  );
  if (!response.ok) throw createWorkerError(response.status, null, `HTTP ${response.status}`);
  return (await response.json()).quota;
};

/**
 * 계정 탈퇴 시 Worker에 남은 사용자 데이터를 정리합니다.
 * 완료를 확인하지 못하면 `ACCOUNT_CLEANUP_INCOMPLETE` 오류를 던지며, 여러 번 호출해도 안전합니다.
 */
export const deleteAccountQuota = () =>
  requestAccountCleanup({
    getAuthHeaders,
    sendDelete: (authHeaders) =>
      fetchWithTimeout(
        `${getProxyBaseUrl()}/account/quota`,
        { method: "DELETE", headers: authHeaders },
        ACCOUNT_CLEANUP_TIMEOUT_MS
      ),
  });

/**
 * 탈퇴가 모두 끝난 뒤 익명 탈퇴 집계를 1건 남깁니다. 실패해도 탈퇴 결과에는 영향을 주지 않습니다.
 * Auth 계정이 이미 없으므로 삭제 전에 받아 둔 ID 토큰을 사용하고, 직후의 새로고침에도 전송되도록 keepalive를 씁니다.
 */
export const reportAccountDeleted = async (idToken, { tenure, plan, reason }) => {
  if (!idToken) return;
  try {
    await fetch(`${getProxyBaseUrl()}/account/deleted`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ tenure, plan, ...(reason ? { reason } : {}) }),
      keepalive: true,
    });
  } catch {
    // best-effort
  }
};

/**
 * 미분류(Inbox) 스크랩 목록을 기존 공간 및 새 공간 제안으로 일괄 AI 분류합니다 (POST /spaces/classify).
 */
export const classifyUnassignedScraps = async ({
  spaces = [],
  scraps = [],
  language = "en",
  signal,
} = {}) => {
  const normalizedLang = normalizeLanguage(language);
  const spacePayload = (Array.isArray(spaces) ? spaces : []).slice(0, 30).map((sp) => ({
    id: sp.id,
    name: String(sp.name || "").trim().slice(0, 60),
    description: String(sp.description || "").trim().slice(0, 120),
  }));

  const scrapPayload = (Array.isArray(scraps) ? scraps : []).slice(0, 40).map((sc) => ({
    id: sc.id,
    title: String(sc.title || "").trim().slice(0, 120),
    tags: Array.isArray(sc.tags) ? sc.tags.slice(0, 5) : [],
    contentType: sc.contentType || "general",
    summary: String(sc.fullSummary || "").trim().slice(0, 250),
    userNote: String(sc.userNote || "").trim().slice(0, 100),
  }));

  const baseUrl = getProxyBaseUrl();
  const authHeaders = await getAuthHeaders();

  const response = await fetchWithTimeout(
    `${baseUrl}/spaces/classify`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify({
        spaces: spacePayload,
        scraps: scrapPayload,
        language: normalizedLang,
      }),
      ...(signal ? { signal } : {}),
    },
    ASK_TIMEOUT_MS
  );

  if (!response.ok) {
    let errBody = null;
    try {
      errBody = await response.json();
    } catch {
      // ignore JSON parse errors
    }
    throw createWorkerError(response.status, errBody, `HTTP ${response.status}`);
  }

  const data = await response.json();
  return {
    assignments: Array.isArray(data?.assignments) ? data.assignments : [],
    newSpaceSuggestions: Array.isArray(data?.newSpaceSuggestions) ? data.newSpaceSuggestions : [],
    refunded: data?.refunded === true,
    quota: data?.quota || null,
  };
};

/**
 * 공간 내 다수 스크랩을 프리셋/커스텀 지시에 따라 2차 가공 인사이트로 종합합니다 (POST /spaces/synthesize).
 */
export const synthesizeSpace = async ({
  space,
  presetType = "executive_briefing",
  customInstruction = "",
  scraps = [],
  language = "en",
  signal,
} = {}) => {
  const normalizedLang = normalizeLanguage(language);
  const scrapPayload = (Array.isArray(scraps) ? scraps : []).slice(0, 30).map((sc) => {
    const createdAt = sc?.createdAt?.toDate ? sc.createdAt.toDate() : null;
    return {
      id: sc.id,
      title: String(sc.title || "").trim().slice(0, 120),
      url: String(sc.url || "").trim().slice(0, 250),
      contentType: sc.contentType || "general",
      tags: Array.isArray(sc.tags) ? sc.tags.slice(0, 5) : [],
      fullSummary: String(sc.fullSummary || "").trim().slice(0, 1200),
      userNote: String(sc.userNote || "").trim().slice(0, 300),
      date: createdAt ? createdAt.toISOString().slice(0, 10) : "",
    };
  });

  const baseUrl = getProxyBaseUrl();
  const authHeaders = await getAuthHeaders();

  const response = await fetchWithTimeout(
    `${baseUrl}/spaces/synthesize`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify({
        space: {
          id: typeof space?.id === "string" ? space.id : "",
          name: String(space?.name || "").trim().slice(0, 60),
          description: String(space?.description || "").trim().slice(0, 300),
        },
        presetType,
        ...(customInstruction ? { customInstruction: String(customInstruction).trim().slice(0, 300) } : {}),
        language: normalizedLang,
        scraps: scrapPayload,
      }),
      ...(signal ? { signal } : {}),
    },
    SYNTHESIZE_TIMEOUT_MS
  );

  if (!response.ok) {
    let errBody = null;
    try {
      errBody = await response.json();
    } catch {
      // ignore JSON parse errors
    }
    throw createWorkerError(response.status, errBody, `HTTP ${response.status}`);
  }

  const data = await response.json();
  if (typeof data?.title !== "string" || typeof data?.content !== "string") {
    throw new Error(translate(normalizedLang, "synthesize.failed"));
  }

  return {
    title: data.title,
    content: data.content,
    citedScrapIds: Array.isArray(data.citedScrapIds) ? data.citedScrapIds : [],
    suggestedFollowUps: Array.isArray(data.suggestedFollowUps) ? data.suggestedFollowUps : [],
    quota: data?.quota || null,
  };
};
