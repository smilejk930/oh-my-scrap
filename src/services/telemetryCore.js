/**
 * 클라이언트 활성화 텔레메트리 순수 상태 머신 (큐·에폭·토큰 캐시·재시도)
 * 테스트 용이성을 위해 브라우저 전역/Firebase 의존성 없이 의존성 주입 방식으로 동작합니다.
 */

export const ALLOWED_TELEMETRY_EVENTS = new Set([
  "app_opened",
  "scrap_added_manual",
  "archive_searched",
  "scrap_detail_opened",
  "chat_saved_to_note",
  "chat_copied",
  "space_created",
  "space_suggestion_accepted",
  "space_suggestion_dismissed",
  "space_batch_applied",
  "artifact_saved",
  "artifact_reopened",
  "artifact_copied",
  "share_published",
  "share_refreshed",
  "share_revoked",
  "public_share_cloned",
  "signup_completed",
  "client_error",
]);

const SUBKEY_REGEX = /^[a-z0-9_-]{0,40}$/;
const ALLOWED_OUTCOMES = new Set(["ok", "error", "blocked"]);
export const MAX_QUEUE_LENGTH = 40;
export const MAX_BATCH_SIZE = 20;
export const FLUSH_THRESHOLD = 10;
export const DEBOUNCE_MS = 15000;
export const TELEMETRY_TIMEOUT_MS = 5000;
export const KEEPALIVE_MIN_TOKEN_TTL_MS = 60000;

/**
 * 직렬화 전 _retried 등 내부 메타데이터 필드를 제거합니다 (keepalive·일반 경로 공용).
 */
export const serializeEvents = (batch = []) =>
  batch.map((item) => ({
    name: item.name,
    ...(item.subKey ? { subKey: item.subKey } : {}),
    ...(item.outcome && item.outcome !== "ok" ? { outcome: item.outcome } : {}),
  }));

export const createTelemetryClient = ({
  fetchFn = (...args) => globalThis.fetch(...args),
  fetchWithTimeoutFn = null,
  getBaseUrl = () => "",
  getAuthHeaders = async () => ({}),
  nowFn = () => Date.now(),
  setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimer = (id) => globalThis.clearTimeout(id),
  onBeforeQueue = null,
} = {}) => {
  let queue = [];
  let flushTimer = null;
  let sessionEpoch = 0;
  let cachedToken = null;
  let cachedTokenExpMs = 0;

  const clearFlushTimer = () => {
    if (flushTimer !== null) {
      clearTimer(flushTimer);
      flushTimer = null;
    }
  };

  const scheduleFlush = () => {
    if (flushTimer === null) {
      flushTimer = setTimer(() => {
        flushTimer = null;
        void flushTelemetry();
      }, DEBOUNCE_MS);
    }
  };

  const requeueBatch = (batch) => {
    const retryable = batch
      .filter((item) => item && item._retried !== true)
      .map((item) => ({ ...item, _retried: true }));
    if (retryable.length === 0) return;
    queue = [...retryable, ...queue].slice(-MAX_QUEUE_LENGTH);
    scheduleFlush();
  };

  const setTelemetryAuthToken = (token, expiresAtMs = 0) => {
    if (
      typeof token === "string" &&
      token.trim() &&
      Number.isFinite(expiresAtMs) &&
      expiresAtMs > 0
    ) {
      cachedToken = token.trim();
      cachedTokenExpMs = expiresAtMs;
    } else {
      cachedToken = null;
      cachedTokenExpMs = 0;
    }
  };

  const clearTelemetryQueue = () => {
    sessionEpoch += 1;
    clearFlushTimer();
    queue = [];
    cachedToken = null;
    cachedTokenExpMs = 0;
  };

  const flushTelemetry = async ({ keepalive = false } = {}) => {
    clearFlushTimer();
    if (queue.length === 0) return;

    const epoch = sessionEpoch;
    const batch = queue.splice(0, MAX_BATCH_SIZE);
    if (queue.length > 0 && !keepalive) {
      scheduleFlush();
    }

    const baseUrl = getBaseUrl();
    const body = JSON.stringify({ events: serializeEvents(batch) });

    if (keepalive && cachedToken && cachedTokenExpMs - nowFn() > KEEPALIVE_MIN_TOKEN_TTL_MS) {
      try {
        Promise.resolve(
          fetchFn(`${baseUrl}/telemetry/events`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${cachedToken}`,
            },
            body,
            keepalive: true,
          })
        ).catch(() => {});
      } catch {
        // best-effort sync keepalive: absorb synchronous errors (e.g. >64KB payload)
      }
      return;
    }

    try {
      const authHeaders = await getAuthHeaders();
      if (epoch !== sessionEpoch || !authHeaders?.Authorization) {
        return;
      }

      const requestInit = {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body,
        ...(keepalive ? { keepalive: true } : {}),
      };

      const res =
        !keepalive && typeof fetchWithTimeoutFn === "function"
          ? await fetchWithTimeoutFn(`${baseUrl}/telemetry/events`, requestInit, TELEMETRY_TIMEOUT_MS)
          : await fetchFn(`${baseUrl}/telemetry/events`, requestInit);

      if (!keepalive && res && !res.ok) {
        if ((res.status >= 500 || res.status === 429) && epoch === sessionEpoch) {
          requeueBatch(batch);
        }
      }
    } catch {
      if (!keepalive && epoch === sessionEpoch) {
        requeueBatch(batch);
      }
    }
  };

  const trackEvent = (name, { subKey = "", outcome = "ok" } = {}) => {
    const cleanName = typeof name === "string" ? name.trim() : "";
    if (!ALLOWED_TELEMETRY_EVENTS.has(cleanName)) {
      return;
    }

    if (typeof onBeforeQueue === "function") {
      onBeforeQueue();
    }

    const rawSubKey = typeof subKey === "string" ? subKey.trim().toLowerCase() : "";
    const safeSubKey = SUBKEY_REGEX.test(rawSubKey) ? rawSubKey : "";
    const safeOutcome = ALLOWED_OUTCOMES.has(outcome) ? outcome : "ok";

    queue.push({
      name: cleanName,
      ...(safeSubKey ? { subKey: safeSubKey } : {}),
      ...(safeOutcome !== "ok" ? { outcome: safeOutcome } : {}),
    });

    if (queue.length > MAX_QUEUE_LENGTH) {
      queue = queue.slice(-MAX_QUEUE_LENGTH);
    }

    if (queue.length >= FLUSH_THRESHOLD) {
      void flushTelemetry();
      return;
    }

    scheduleFlush();
  };

  const getQueueSnapshot = () => [...queue];
  const getTokenState = () => ({
    hasToken: Boolean(cachedToken),
    expiresAtMs: cachedTokenExpMs,
    sessionEpoch,
    hasPendingTimer: flushTimer !== null,
  });

  return {
    trackEvent,
    flushTelemetry,
    clearTelemetryQueue,
    setTelemetryAuthToken,
    getQueueSnapshot,
    getTokenState,
  };
};
