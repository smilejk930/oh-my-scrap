const CONNECTION_ERROR_CODES = new Set(["unavailable", "auth/network-request-failed"]);

const ERROR_KEYS_BY_CODE = {
  SCRAP_CONTEXT_EMPTY: "service.contentUnavailable",
  PAGE_UNREADABLE: "service.contentUnavailable",
  VIDEO_NOT_ANALYZABLE: "service.contentUnavailable",
};

/**
 * 오류를 사용자에게 보여줄 번역 키로 바꿉니다. 서버와 브라우저의 원문은 영어이므로 화면에 쓰지 않습니다.
 * 서버가 응답한 오류에는 `status`가 있고, 연결하지 못했으면 fetch가 `status` 없는 TypeError를 던집니다.
 */
export const getRequestErrorKey = (error, fallbackKey) => {
  if (ERROR_KEYS_BY_CODE[error?.code]) return ERROR_KEYS_BY_CODE[error.code];
  if (error?.status) return fallbackKey;
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "service.timeout";
  const isFetchFailure =
    error?.name === "TypeError" && /fetch|network|load failed/i.test(error.message || "");
  return isFetchFailure || CONNECTION_ERROR_CODES.has(error?.code)
    ? "service.connectionFailed"
    : fallbackKey;
};
