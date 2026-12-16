import { getProxyBaseUrl, getAuthHeaders, fetchWithTimeout } from "./scraper";
import { ALLOWED_TELEMETRY_EVENTS, createTelemetryClient } from "./telemetryCore";

export { ALLOWED_TELEMETRY_EVENTS };

let listenersBound = false;

const client = createTelemetryClient({
  fetchFn: (...args) => fetch(...args),
  fetchWithTimeoutFn: fetchWithTimeout,
  getBaseUrl: getProxyBaseUrl,
  getAuthHeaders,
  onBeforeQueue: () => {
    if (listenersBound || typeof window === "undefined" || typeof document === "undefined") {
      return;
    }
    listenersBound = true;

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && client.getQueueSnapshot().length > 0) {
        void client.flushTelemetry({ keepalive: true });
      }
    });

    window.addEventListener("pagehide", () => {
      if (client.getQueueSnapshot().length > 0) {
        void client.flushTelemetry({ keepalive: true });
      }
    });
  },
});

/**
 * 대기 중인 활성화 행동 비콘을 Worker(POST /telemetry/events)로 일괄 전송합니다(best-effort).
 */
export const flushTelemetry = (options) => client.flushTelemetry(options);

/**
 * 화이트리스트된 클라이언트 전환·재사용 이벤트를 큐에 적재하고 디바운스 배치 전송합니다.
 */
export const trackEvent = (name, options) => client.trackEvent(name, options);

/**
 * pagehide 동기 keepalive 전송에 사용할 ID 토큰을 메모리에만 보관합니다.
 */
export const setTelemetryAuthToken = (token, expiresAtMs) =>
  client.setTelemetryAuthToken(token, expiresAtMs);

/**
 * 로그아웃·계정 탈퇴 시 메모리 내 미전송 텔레메트리 큐와 토큰 캐시를 즉시 비웁니다.
 */
export const clearTelemetryQueue = () => client.clearTelemetryQueue();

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
