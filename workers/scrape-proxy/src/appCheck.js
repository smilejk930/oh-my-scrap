/**
 * Firebase App Check: 요청이 공식 웹·앱에서 왔는지 확인합니다.
 * 로그인 확인과 사용 한도를 대신하지 않으며, 그 위에 더하는 확인입니다.
 */
import { createSignatureVerifier, decodeJwt } from "./jwt.js";
import { logWorkerEvent } from "./metrics.js";

export const APP_CHECK_HEADER = "X-Firebase-AppCheck";
/** 클라이언트가 알려주는 토큰 상태와 앱 빌드 번호(`timeout;10`). 안내와 문의 대응용이며 판정에는 쓰지 않습니다. */
export const APP_CHECK_STATUS_HEADER = "X-App-Check-Status";

/** 사용자에게 보여주는 문의 코드. 문의 기록과 맞아야 하므로 이미 쓴 번호의 뜻은 바꾸지 않습니다. */
export const APP_CHECK_SUPPORT_CODES = {
  load: "AC-1",
  timeout: "AC-2",
  rejected: "AC-3",
  no_info: "AC-4",
  invalid: "AC-5",
};
const CLIENT_REASONS = new Set(["load", "timeout", "rejected"]);

export const APP_CHECK_EXEMPTION_MS = 7 * 24 * 60 * 60 * 1000;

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

/** 실패 원인과 앱 빌드 번호를 읽습니다. 상태 헤더가 없는 구버전은 `no_info`입니다. */
export const readAppCheckFailure = (request, result) => {
  const [, reason = "", build = "0"] =
    (request.headers.get(APP_CHECK_STATUS_HEADER) || "").match(/^([a-z]{1,16})(?:;(\d{1,9}))?$/) || [];
  return {
    reason: result === "invalid" ? "invalid" : CLIENT_REASONS.has(reason) ? reason : "no_info",
    build: Number(build),
  };
};

// ---------- 사용자별 마지막 실패 1건과 임시 허용 (사용자 DO에 저장)

export const ensureAppCheckSchema = (sql) => {
  sql.exec(`CREATE TABLE IF NOT EXISTS app_check_status (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    reason TEXT NOT NULL DEFAULT '',
    client TEXT NOT NULL DEFAULT '',
    app_build INTEGER NOT NULL DEFAULT 0,
    failed_at INTEGER NOT NULL DEFAULT 0,
    exempt_until INTEGER NOT NULL DEFAULT 0
  )`);
};

const toIso = (ms) => (ms > 0 ? new Date(ms).toISOString() : null);

export const readAppCheckStatus = (sql, now) => {
  const row = sql.exec("SELECT * FROM app_check_status WHERE id = 1").toArray()[0];
  return {
    lastFailure:
      row?.failed_at > 0
        ? {
            reason: row.reason,
            supportCode: APP_CHECK_SUPPORT_CODES[row.reason] || "",
            client: row.client,
            appBuild: row.app_build || null,
            at: toIso(row.failed_at),
          }
        : null,
    exemptUntil: row?.exempt_until > now ? toIso(row.exempt_until) : null,
  };
};

/** 실패하면 마지막 1건을 덮어쓰고, 같은 종류(웹·앱)에서 정상 확인되면 지웁니다. */
export const recordAppCheckResult = (sql, { client, reason, build }, now) => {
  if (!reason) {
    sql.exec(
      "UPDATE app_check_status SET reason = '', client = '', app_build = 0, failed_at = 0 WHERE id = 1 AND client = ?",
      client
    );
    return;
  }
  sql.exec(
    `INSERT INTO app_check_status (id, reason, client, app_build, failed_at) VALUES (1, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET reason = excluded.reason, client = excluded.client,
       app_build = excluded.app_build, failed_at = excluded.failed_at`,
    reason,
    client,
    build,
    now
  );
};

export const setAppCheckExemption = (sql, exempt, now) => {
  sql.exec(
    `INSERT INTO app_check_status (id, exempt_until) VALUES (1, ?)
     ON CONFLICT(id) DO UPDATE SET exempt_until = excluded.exempt_until`,
    exempt ? now + APP_CHECK_EXEMPTION_MS : 0
  );
};

export const wipeAppCheckStatus = (sql) => sql.exec("DELETE FROM app_check_status");

// ---------- 같은 결과를 요청마다 다시 저장하지 않기 위한 메모리 캐시

const REPORT_INTERVAL_MS = 10 * 60 * 1000;
const REPORT_CACHE_MAX = 5000;
const reported = new Map();

export const shouldReportAppCheck = (uid, client, reason, now = Date.now()) => {
  const key = `${uid}|${client}`;
  const previous = reported.get(key);
  if (previous?.reason === reason && now - previous.at < REPORT_INTERVAL_MS) return false;
  if (reported.size >= REPORT_CACHE_MAX) reported.clear();
  reported.set(key, { reason, at: now });
  return true;
};

export const forgetAppCheckReports = (uid) => {
  reported.delete(`${uid}|web`);
  reported.delete(`${uid}|app`);
};
