import { getProxyBaseUrl, getAuthHeaders, fetchWithTimeout } from "./scraper";
import { normalizeLanguage, translate } from "../i18n/translations";
import {
  normalizeSearchText,
  toCompactText,
  getSearchableUrlText,
} from "../utils/scrapSearch";

const ANALYZE_TIMEOUT_MS = 60000;
const IMAGE_ANALYZE_TIMEOUT_MS = 65000;
const VIDEO_ANALYZE_TIMEOUT_MS = 90000;
const INGEST_TIMEOUT_MS = 15000;
const ASK_TIMEOUT_MS = 35000;
const QUOTA_TIMEOUT_MS = 5000;

export const QUOTA_ERROR_CODES = new Set([
  "DAILY_LIMIT_EXCEEDED",
  "RATE_LIMITED",
  "PLAN_REQUIRED",
  "YOUTUBE_MULTIMODAL_CIRCUIT_OPEN",
]);

export const isAiQuotaError = (error) => Boolean(error && QUOTA_ERROR_CODES.has(error.code));

export const formatResetTimeLocal = (resetAtIso, language = "en") => {
  if (!resetAtIso) return "";
  try {
    const date = new Date(resetAtIso);
    if (Number.isNaN(date.getTime())) return "";
    const normalizedLang = normalizeLanguage(language);
    const localeMap = { en: "en-US", ko: "ko-KR", ja: "ja-JP", zh: "zh-CN" };
    return new Intl.DateTimeFormat(localeMap[normalizedLang] || "en-US", {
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
  const resetTime = formatResetTimeLocal(error.resetAt, normalizedLang) || "00:00 UTC";

  switch (error.code) {
    case "DAILY_LIMIT_EXCEEDED": {
      const limit = error.limit ?? 0;
      if (error.quotaType === "ask") {
        return translate(normalizedLang, "quota.dailyAskExceeded", { limit, resetTime });
      }
      if (error.quotaType === "video_multimodal") {
        return translate(normalizedLang, "quota.dailyVideoExceeded", { limit, resetTime });
      }
      return translate(normalizedLang, "quota.dailyAnalyzeExceeded", { limit, resetTime });
    }
    case "RATE_LIMITED":
      return translate(normalizedLang, "quota.rateLimited", {
        seconds: error.retryAfterSeconds || 60,
      });
    case "PLAN_REQUIRED":
      return translate(normalizedLang, "quota.planRequired");
    case "YOUTUBE_MULTIMODAL_CIRCUIT_OPEN":
      return translate(normalizedLang, "quota.youtubeCircuitOpen");
    default:
      return error.message || translate(normalizedLang, "detail.analyzeError");
  }
};

const createWorkerError = (status, errBody, fallbackReason) => {
  const err = new Error(errBody?.error || fallbackReason);
  err.status = status;
  if (errBody?.code) err.code = errBody.code;
  if (errBody?.quotaType) err.quotaType = errBody.quotaType;
  if (typeof errBody?.limit === "number") err.limit = errBody.limit;
  if (typeof errBody?.used === "number") err.used = errBody.used;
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
export const askMyScraps = async (question, scraps = [], language = "en") => {
  const normalizedLang = normalizeLanguage(language);
  const cleanQuestion = typeof question === "string" ? question.trim() : "";
  if (!cleanQuestion) {
    throw new Error(translate(normalizedLang, "service.enterQuestion"));
  }

  // 질문 토큰과 일치하는 스크랩에 가중치를 부여하고 최신 항목을 함께 포함해 최대 120개 선별
  const normalizedQuestion = normalizeSearchText(cleanQuestion);
  const splitTokens = normalizedQuestion
    .split(/[\s,?.!，。？！、；：""''（）()【】「」『』・[\]]+/)
    .filter(Boolean);

  const tokenSet = new Set(splitTokens.filter((t) => t.length >= 2));

  // 인접 2어절 결합 토큰 및 1글자 한글/CJK 인접 토큰 추가 (예: "로렌 탄" → "로렌탄")
  const singleCjkOrHangulRe = /^[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7a3]$/;
  for (let i = 0; i < splitTokens.length; i += 1) {
    const curr = splitTokens[i];
    if (singleCjkOrHangulRe.test(curr) && splitTokens.length > 1) {
      tokenSet.add(curr);
    }
    if (i + 1 < splitTokens.length) {
      const pair = toCompactText(curr + splitTokens[i + 1]);
      if (pair.length >= 2) {
        tokenSet.add(pair);
      }
    }
  }

  for (const seg of splitTokens) {
    const cjkMatches = seg.match(/[\u3040-\u30ff\u4e00-\u9fff]{2,}/g);
    if (!cjkMatches) continue;
    for (const chunk of cjkMatches) {
      for (let i = 0; i < chunk.length - 1; i++) {
        tokenSet.add(chunk.slice(i, i + 2));
      }
    }
  }
  const tokens = [...tokenSet].map((t) => ({ raw: t, compact: toCompactText(t) }));

  const scored = scraps.map((scrap, idx) => {
    const haystack = normalizeSearchText(
      [
        scrap.title,
        scrap.originalTitle,
        ...(Array.isArray(scrap.tags) ? scrap.tags : []),
        scrap.fullSummary,
        scrap.userNote,
        getSearchableUrlText(scrap.url),
      ]
        .filter(Boolean)
        .join(" ")
    );
    const compactHaystack = toCompactText(haystack);

    let hits = 0;
    for (const token of tokens) {
      if (
        haystack.includes(token.raw) ||
        (token.compact && compactHaystack.includes(token.compact))
      ) {
        hits++;
      }
    }
    return { scrap, hits, idx };
  });

  scored.sort((a, b) => b.hits - a.hits || a.idx - b.idx);
  const selected = scored.slice(0, 120).map(({ scrap }) => {
    const createdAt = scrap.createdAt?.toDate ? scrap.createdAt.toDate() : null;
    return {
      id: scrap.id,
      title: scrap.title || "Untitled",
      tags: Array.isArray(scrap.tags) ? scrap.tags.slice(0, 5) : [],
      summary: (scrap.fullSummary || "").slice(0, 350),
      userNote: (scrap.userNote || "").slice(0, 150),
      contentType: scrap.contentType || "general",
      date: createdAt ? createdAt.toISOString().slice(0, 10) : "",
    };
  });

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
 * 현재 로그인 사용자의 일일 AI 쿼터·잔여 횟수를 Worker(GET /quota)에서 조회합니다.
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
 * 계정 탈퇴 시 Worker Durable Object 내 AI 쿼터/사용 이력을 정리합니다(best-effort).
 */
export const deleteAccountQuota = async () => {
  try {
    const baseUrl = getProxyBaseUrl();
    const authHeaders = await getAuthHeaders();
    if (!authHeaders.Authorization) return;
    await fetchWithTimeout(
      `${baseUrl}/account/quota`,
      {
        method: "DELETE",
        headers: authHeaders,
      },
      QUOTA_TIMEOUT_MS
    );
  } catch {
    // best-effort cleanup
  }
};
