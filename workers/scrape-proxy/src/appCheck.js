/**
 * Firebase App Check: 요청이 공식 웹·앱에서 왔는지 확인합니다.
 * 로그인 확인과 사용 한도를 대신하지 않으며, 그 위에 더하는 확인입니다.
 */
import { createSignatureVerifier, decodeJwt } from "./jwt.js";
import { logWorkerEvent } from "./metrics.js";

export const APP_CHECK_HEADER = "X-Firebase-AppCheck";

const verifySignature = createSignatureVerifier(
  "https://firebaseappcheck.googleapis.com/v1/jwks",
  "App Check"
);

/**
 * `off`: 확인 안 함, `monitor`: 결과만 집계하고 통과, `enforce`: 확인되지 않은 요청 거절.
 * 오타로 사용자가 막히지 않도록 알 수 없는 값은 `monitor`로 봅니다.
 */
export const getAppCheckMode = (env) => {
  const mode = String(env?.APP_CHECK_MODE || "off").trim().toLowerCase();
  return mode === "off" || mode === "enforce" ? mode : "monitor";
};

/**
 * 토큰 상태를 반환합니다.
 * `unavailable`은 토큰이 아니라 우리 쪽(공개 키 조회·설정) 문제이므로 차단 근거로 쓰지 않습니다.
 * @returns {Promise<"valid" | "missing" | "invalid" | "unavailable">}
 */
export const verifyAppCheckToken = async (token, env) => {
  if (!token) return "missing";
  const projectNumber = String(env?.FIREBASE_PROJECT_NUMBER || "").trim();
  if (!projectNumber) return "unavailable";

  const jwt = decodeJwt(token);
  if (!jwt.ok || jwt.header.typ !== "JWT") return "invalid";

  const { payload } = jwt;
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload?.iss !== `https://firebaseappcheck.googleapis.com/${projectNumber}` ||
    !Array.isArray(payload?.aud) ||
    !payload.aud.includes(`projects/${projectNumber}`) ||
    typeof payload?.sub !== "string" ||
    !payload.sub ||
    typeof payload?.exp !== "number" ||
    payload.exp <= nowSec
  ) {
    return "invalid";
  }

  try {
    return (await verifySignature(jwt)).ok ? "valid" : "invalid";
  } catch (error) {
    logWorkerEvent("warn", "app_check_unavailable", { message: error?.message || "Error" });
    return "unavailable";
  }
};
