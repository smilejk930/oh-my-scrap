import { getRequestErrorKey } from "../utils/requestError";
import { createErrorReporter } from "./errorReportCore";
import { flushTelemetry, trackEvent } from "./telemetry";

/** 화면 오류의 종류와 코드 위치를 이용 기록으로 보냅니다. 로그인 전에는 보낼 수 없어 집계되지 않습니다. */
export const reportClientError = createErrorReporter({
  origin: typeof window === "undefined" ? "" : window.location.origin,
  send: (subKey) => {
    trackEvent("client_error", { subKey });
    void flushTelemetry();
  },
});

/** 화면은 그대로지만 처리되지 않은 오류도 집계합니다. 연결 실패는 코드 문제가 아니므로 제외합니다. */
export const watchUnhandledErrors = () => {
  window.addEventListener("error", (event) => reportClientError("error", event.error));
  window.addEventListener("unhandledrejection", ({ reason }) => {
    if (!getRequestErrorKey(reason, "")) reportClientError("promise", reason);
  });
};
