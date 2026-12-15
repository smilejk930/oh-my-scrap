import { getProxyBaseUrl, getAuthHeaders, fetchWithTimeout } from "./scraper";

export const ALLOWED_TELEMETRY_EVENTS = new Set([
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
]);

const SUBKEY_REGEX = /^[a-z0-9_-]{0,40}$/;
const ALLOWED_OUTCOMES = new Set(["ok", "error", "blocked"]);
const MAX_QUEUE_LENGTH = 40;
const MAX_BATCH_SIZE = 20;
const FLUSH_THRESHOLD = 10;
const DEBOUNCE_MS = 15000;
const TELEMETRY_TIMEOUT_MS = 5000;

let queue = [];
let flushTimer = null;
let listenersBound = false;

const clearFlushTimer = () => {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
};

/**
 * 대기 중인 활성화 행동 비콘을 Worker(POST /telemetry/events)로 일괄 전송합니다(best-effort).
 */
export const flushTelemetry = async ({ keepalive = false } = {}) => {
  clearFlushTimer();
  if (queue.length === 0) return;

  const batch = queue.splice(0, MAX_BATCH_SIZE);
  if (queue.length > 0 && !keepalive) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flushTelemetry();
    }, DEBOUNCE_MS);
  }

  try {
    const authHeaders = await getAuthHeaders();
    if (!authHeaders.Authorization) {
      return;
    }

    const baseUrl = getProxyBaseUrl();
    const requestInit = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify({ events: batch }),
      ...(keepalive ? { keepalive: true } : {}),
    };

    if (keepalive) {
      await fetch(`${baseUrl}/telemetry/events`, requestInit);
    } else {
      await fetchWithTimeout(`${baseUrl}/telemetry/events`, requestInit, TELEMETRY_TIMEOUT_MS);
    }
  } catch {
    // best-effort telemetry: drop silently on transient network error
  }
};

const ensureLifecycleListeners = () => {
  if (listenersBound || typeof window === "undefined" || typeof document === "undefined") {
    return;
  }
  listenersBound = true;

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && queue.length > 0) {
      void flushTelemetry({ keepalive: true });
    }
  });

  window.addEventListener("pagehide", () => {
    if (queue.length > 0) {
      void flushTelemetry({ keepalive: true });
    }
  });
};

/**
 * 화이트리스트된 클라이언트 전환·재사용 이벤트를 큐에 적재하고 디바운스 배치 전송합니다.
 */
export const trackEvent = (name, { subKey = "", outcome = "ok" } = {}) => {
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (!ALLOWED_TELEMETRY_EVENTS.has(cleanName)) {
    return;
  }

  ensureLifecycleListeners();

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

  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flushTelemetry();
    }, DEBOUNCE_MS);
  }
};

/**
 * 로그아웃·계정 탈퇴 시 메모리 내 미전송 텔레메트리 큐를 즉시 비웁니다.
 */
export const clearTelemetryQueue = () => {
  clearFlushTimer();
  queue = [];
};

const PUBLIC_SHARE_ID_REGEX = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * 비인증 공개 공유 페이지(/s/:shareId) 열람 이벤트를 POST /telemetry/public으로 전송합니다(best-effort).
 */
export const trackPublicShareView = async (shareId) => {
  const cleanId = typeof shareId === "string" ? shareId.trim() : "";
  if (!PUBLIC_SHARE_ID_REGEX.test(cleanId)) return;

  try {
    const baseUrl = getProxyBaseUrl();
    await fetch(`${baseUrl}/telemetry/public`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event: "public_share_viewed",
        shareId: cleanId,
      }),
      keepalive: true,
    });
  } catch {
    // best-effort telemetry: ignore network failure on public viewer
  }
};
