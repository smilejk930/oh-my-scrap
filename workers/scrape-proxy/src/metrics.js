/**
 * 순수 텔레메트리·코호트 리텐션·운영 로깅·지표 집계 모듈
 * (Cloudflare Workers 런타임 비의존 — Worker 및 Node 24 node:test 공용)
 */

import { ensureAiUsageSchema, queryAiUsage } from "./aiUsage.js";

export const METRIC_USER_DAILY_RETENTION_DAYS = 90;
export const METRIC_COHORT_USER_INACTIVE_DAYS = 400;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const ALLOWED_PLANS = new Set(["free", "pro"]);
export const ALLOWED_METRIC_OUTCOMES = new Set(["ok", "error", "blocked", "skip_ai"]);
export const METRIC_SUBKEY_REGEX = /^[a-z0-9_-]{0,40}$/;
export const SHARE_ID_REGEX = /^[A-Za-z0-9_-]{16,64}$/;
export const UID_HASH_REGEX = /^[a-f0-9]{16,64}$/;

export const ALLOWED_SERVER_METRIC_EVENTS = new Set([
  "scrap_ingest",
  "space_auto_match",
  "archive_ask",
  "scrap_chat",
  "space_classify",
  "space_synthesize",
  "quota_exceeded",
  "pro_notify_requested",
]);

export const ALLOWED_CLIENT_METRIC_EVENTS = new Set([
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

export const ALLOWED_PUBLIC_METRIC_EVENTS = new Set(["public_share_viewed"]);

/** 탈퇴 집계. 조합으로 개인이 드러나지 않도록 항목별로 따로 세며, 사용자 식별자를 붙이지 않습니다. */
export const ACCOUNT_DELETION_EVENTS = {
  total: "account_deleted",
  tenure: "account_deleted_tenure",
  plan: "account_deleted_plan",
  reason: "account_deleted_reason",
};

/** App Check 결과 집계(`web_valid`, `app_missing` 등). 사용자 식별자를 붙이지 않습니다. */
export const APP_CHECK_EVENT = "app_check";
const APP_CHECK_CLIENTS = ["web", "app"];
const APP_CHECK_RESULTS = ["valid", "missing", "invalid", "unavailable"];

const ACCOUNT_DELETION_TENURES = ["d0", "d1_7", "d8_30", "d31_90", "d91_plus", "unknown"];
const ACCOUNT_DELETION_REASONS = [
  "not_needed",
  "hard_to_use",
  "missing_feature",
  "ai_quality",
  "privacy",
  "other",
];

export const buildAccountDeletionEvents = (body) => {
  const tenure = ACCOUNT_DELETION_TENURES.includes(body?.tenure) ? body.tenure : "unknown";
  const plan = ALLOWED_PLANS.has(body?.plan) ? body.plan : "free";
  return [
    { eventName: ACCOUNT_DELETION_EVENTS.total },
    { eventName: ACCOUNT_DELETION_EVENTS.tenure, subKey: tenure },
    { eventName: ACCOUNT_DELETION_EVENTS.plan, subKey: plan },
    ...(ACCOUNT_DELETION_REASONS.includes(body?.reason)
      ? [{ eventName: ACCOUNT_DELETION_EVENTS.reason, subKey: body.reason }]
      : []),
  ];
};

/**
 * 가입 → 첫 저장 전환 집계용 내부 이벤트. 저장한 날이 아니라 **가입한 날**에 더해 가입자 수와 바로 나눌 수 있습니다.
 * 클라이언트가 보낼 수 없도록 허용 목록에는 넣지 않습니다.
 */
const FIRST_SAVE_EVENT = "signup_first_save";
const FIRST_SAVE_BUCKETS = ["d0", "d1_6", "d7_plus"];

export const getFirstSaveBucket = (elapsedMs) => {
  if (elapsedMs < DAY_MS) return "d0";
  return elapsedMs < 7 * DAY_MS ? "d1_6" : "d7_plus";
};

const isSaveEvent = (eventName, outcome) =>
  (eventName === "scrap_ingest" || eventName === "scrap_added_manual") &&
  (outcome === "ok" || outcome === "skip_ai");

export const ALLOWED_METRIC_EVENTS = new Set([
  ...Object.values(ACCOUNT_DELETION_EVENTS),
  APP_CHECK_EVENT,
  ...ALLOWED_SERVER_METRIC_EVENTS,
  ...ALLOWED_CLIENT_METRIC_EVENTS,
  ...ALLOWED_PUBLIC_METRIC_EVENTS,
]);

export const CORE_METRIC_EVENTS = new Set([
  "scrap_ingest",
  "scrap_added_manual",
  "archive_ask",
  "scrap_chat",
  "space_created",
  "space_classify",
  "space_synthesize",
  "artifact_saved",
  "artifact_reopened",
  "share_published",
  "public_share_cloned",
  "chat_saved_to_note",
  "space_suggestion_accepted",
  "space_batch_applied",
]);

export const AI_ATTEMPT_EVENTS = new Set([
  "scrap_ingest",
  "archive_ask",
  "scrap_chat",
  "space_classify",
  "space_synthesize",
]);

export const SUMMARY_FEATURE_EVENTS = [
  "scrap_ingest",
  "scrap_added_manual",
  "archive_ask",
  "scrap_chat",
  "archive_searched",
  "space_auto_match",
  "space_classify",
  "space_synthesize",
  "app_opened",
  "scrap_detail_opened",
  "chat_saved_to_note",
  "chat_copied",
  "space_suggestion_accepted",
  "space_suggestion_dismissed",
  "artifact_saved",
  "artifact_reopened",
  "public_share_viewed",
  "public_share_cloned",
];

const FORBIDDEN_LOG_KEYS = new Set([
  "url",
  "email",
  "uid",
  "token",
  "idtoken",
  "content",
  "prompt",
  "query",
  "searchterm",
  "password",
  "secret",
  "apikey",
]);

const ALLOWED_DAYS_NUMERIC = new Set([7, 14, 30, 90, 365]);

export const parseUtcDayKeyMs = (dayKey) => {
  const [y, m, d] = String(dayKey).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

export const getUtcDateOffsetKey = (nowMs = Date.now(), offsetDays = 0) => {
  const date = new Date(nowMs - offsetDays * DAY_MS);
  return date.toISOString().slice(0, 10);
};

export const addUtcDaysKey = (dayKey, deltaDays) =>
  new Date(parseUtcDayKeyMs(dayKey) + deltaDays * DAY_MS).toISOString().slice(0, 10);

export const diffUtcDays = (startDayKey, endDayKey) =>
  Math.round((parseUtcDayKeyMs(endDayKey) - parseUtcDayKeyMs(startDayKey)) / DAY_MS);

/** UTC 날짜 키(YYYY-MM-DD)가 속한 ISO 주의 월요일 날짜 키를 반환합니다. */
export const getUtcWeekStartKey = (dayKey) => {
  const ms = parseUtcDayKeyMs(dayKey);
  const daysSinceMonday = (new Date(ms).getUTCDay() + 6) % 7;
  return new Date(ms - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
};

export const addUtcMonthsKey = (monthKey, deltaMonths) => {
  const [y, m] = String(monthKey).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return date.toISOString().slice(0, 7);
};

export const getMonthBounds = (monthKey) => {
  const [y, m] = String(monthKey).split("-").map(Number);
  const start = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { periodStart: start, periodEnd: lastDay };
};

export const getCohortOffsets = (cohortDayKey, dayKey) => {
  const weekOffset = Math.round(
    (parseUtcDayKeyMs(getUtcWeekStartKey(dayKey)) -
      parseUtcDayKeyMs(getUtcWeekStartKey(cohortDayKey))) /
      (7 * DAY_MS)
  );
  const [cy, cm] = cohortDayKey.split("-").map(Number);
  const [y, m] = dayKey.split("-").map(Number);
  return { weekOffset, monthOffset: (y - cy) * 12 + (m - cm) };
};

export const parseMetricsDaysParam = (rawValue) => {
  if (typeof rawValue === "string" && rawValue.trim().toLowerCase() === "all") {
    return "all";
  }
  const n = Number(rawValue);
  return Number.isInteger(n) && ALLOWED_DAYS_NUMERIC.has(n) ? n : 14;
};

export const parseEmailList = (rawValue) => {
  if (typeof rawValue !== "string" || !rawValue.trim()) return new Set();
  return new Set(
    rawValue
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
};

export const isAdminUser = (authResult, env) => {
  if (!authResult?.ok || authResult.emailVerified !== true || !authResult.email) {
    return false;
  }
  const adminEmails = parseEmailList(env?.ADMIN_EMAILS);
  if (adminEmails.size === 0) return false;
  return adminEmails.has(authResult.email.trim().toLowerCase());
};

/**
 * 로그 문자열에서 URL과 이메일을 마스킹하고 길이를 제한합니다.
 */
export const redactLogText = (value, maxLen = 200) => {
  const str = typeof value === "string" ? value : value == null ? "" : String(value);
  if (!str) return "";
  const scrubbed = str
    .replace(/https?:\/\/\S+/gi, "[URL]")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[EMAIL]")
    .replace(/[\r\n\t]+/g, " ")
    .trim();
  if (scrubbed.length <= maxLen) return scrubbed;
  return maxLen > 3 ? `${scrubbed.slice(0, maxLen - 3)}...` : scrubbed.slice(0, maxLen);
};

/**
 * PII 금지 및 중앙 마스킹 규칙이 적용된 단일 줄 구조화 JSON 로그를 기록합니다.
 */
export const logWorkerEvent = (level, type, fields = {}, logger = console) => {
  const safeFields = {};
  if (fields && typeof fields === "object") {
    for (const [key, val] of Object.entries(fields)) {
      if (FORBIDDEN_LOG_KEYS.has(String(key).toLowerCase())) continue;
      if (val === undefined) continue;
      if (typeof val === "string") {
        safeFields[key] = redactLogText(val, 200);
      } else if (typeof val === "number" || typeof val === "boolean" || val === null) {
        safeFields[key] = val;
      } else {
        safeFields[key] = redactLogText(String(val), 200);
      }
    }
  }
  const payload = JSON.stringify({
    type: redactLogText(type, 64),
    ts: new Date().toISOString(),
    ...safeFields,
  });
  const fn =
    level === "error" && typeof logger?.error === "function"
      ? logger.error
      : level === "warn" && typeof logger?.warn === "function"
        ? logger.warn
        : logger?.log;
  if (typeof fn === "function") {
    fn.call(logger, payload);
  }
};

export const validateTelemetryEventsPayload = (body, uid = "") => {
  const rawEvents = Array.isArray(body?.events) ? body.events : null;
  if (!rawEvents || rawEvents.length === 0 || rawEvents.length > 20) {
    return {
      ok: false,
      error: "events must be an array of 1 to 20 items",
      code: "INVALID_METRIC_PAYLOAD",
    };
  }

  const validated = [];
  for (const item of rawEvents) {
    if (!item || typeof item !== "object") {
      return {
        ok: false,
        error: "Invalid telemetry event item",
        code: "INVALID_METRIC_EVENT",
      };
    }
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!ALLOWED_CLIENT_METRIC_EVENTS.has(name)) {
      return {
        ok: false,
        error: "Invalid telemetry event",
        code: "INVALID_METRIC_EVENT",
      };
    }
    const rawSubKey = typeof item.subKey === "string" ? item.subKey.trim().toLowerCase() : "";
    const subKey = METRIC_SUBKEY_REGEX.test(rawSubKey) ? rawSubKey : "";
    const outcome =
      item.outcome === "error" || item.outcome === "blocked" ? item.outcome : "ok";
    validated.push({
      eventName: name,
      subKey,
      outcome,
      latencyMs: 0,
      uid: uid || "",
      plan: "free",
    });
  }

  return { ok: true, events: validated };
};

/**
 * POST /telemetry/events 게이트 평가: 페이로드 검증 -> IP 레이트리밋 -> 관리자 제외 순으로 평가합니다.
 */
export const evaluateTelemetryEventsGate = async ({
  body,
  authResult,
  env,
  checkIpRate,
}) => {
  const validation = validateTelemetryEventsPayload(body, authResult?.uid || "");
  if (!validation.ok) {
    return {
      status: 400,
      ignoredAdmin: false,
      error: validation.error,
      code: validation.code,
    };
  }

  const ipRate = typeof checkIpRate === "function" ? await checkIpRate() : { allowed: true };
  if (!ipRate?.allowed) {
    return {
      status: 429,
      ignoredAdmin: false,
      code: "RATE_LIMITED",
      retryAfterSeconds: ipRate?.retryAfterSeconds || 60,
      error: "Too many requests. Please wait a moment.",
    };
  }

  if (isAdminUser(authResult, env)) {
    return {
      status: 202,
      ignoredAdmin: true,
      events: [],
    };
  }

  return {
    status: 202,
    ignoredAdmin: false,
    events: validation.events,
  };
};

export const hashMetricUid = async (uid, env) => {
  const cleanUid = typeof uid === "string" ? uid.trim() : "";
  if (!cleanUid) return "";
  const salt = String(env?.METRICS_HASH_SALT || env?.FIREBASE_PROJECT_ID || "oh-my-scrap").trim();
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${cleanUid}:${salt}`)
  );
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 16; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
};

export const prepareMetricEvents = async (
  events = [],
  env = {},
  { isAdmin = false, hashFn = hashMetricUid, logger = console } = {}
) => {
  if (isAdmin || !Array.isArray(events) || events.length === 0) return [];

  const uidHashCache = new Map();
  const prepared = [];

  for (const raw of events.slice(0, 50)) {
    if (raw?.isAdmin === true) continue;
    const eventName = typeof raw?.eventName === "string" ? raw.eventName.trim() : "";
    if (!ALLOWED_METRIC_EVENTS.has(eventName)) continue;
    const rawSubKey = typeof raw?.subKey === "string" ? raw.subKey.trim().toLowerCase() : "";
    const subKey = METRIC_SUBKEY_REGEX.test(rawSubKey) ? rawSubKey : "";
    const outcome = ALLOWED_METRIC_OUTCOMES.has(raw?.outcome) ? raw.outcome : "ok";
    const rawLatency = Number(raw?.latencyMs);
    const latencyMs =
      Number.isFinite(rawLatency) && rawLatency > 0 ? Math.min(300000, Math.round(rawLatency)) : 0;
    const plan = ALLOWED_PLANS.has(raw?.plan) ? raw.plan : "free";
    const rawUid = typeof raw?.uid === "string" ? raw.uid.trim() : "";

    let uidHash = "";
    if (rawUid) {
      if (uidHashCache.has(rawUid)) {
        uidHash = uidHashCache.get(rawUid);
      } else {
        uidHash = await hashFn(rawUid, env);
        uidHashCache.set(rawUid, uidHash);
      }
    }

    if (ALLOWED_SERVER_METRIC_EVENTS.has(eventName) && typeof logger?.log === "function") {
      logger.log(
        JSON.stringify({
          type: "ai_metric",
          event: eventName,
          subKey,
          outcome,
          latencyMs,
          plan,
        })
      );
    }

    prepared.push({ eventName, subKey, outcome, latencyMs, uidHash, plan });
  }

  return prepared;
};

export const dispatchMetricEvents = (
  env,
  ctx,
  events = [],
  { isAdmin = false, getQuotaStub, hashFn = hashMetricUid, logger = console } = {}
) => {
  if (isAdmin || !Array.isArray(events) || events.length === 0) {
    return Promise.resolve();
  }

  const workPromise = (async () => {
    const prepared = await prepareMetricEvents(events, env, { isAdmin, hashFn, logger });
    if (prepared.length === 0 || !env?.QUOTA_GUARD || typeof getQuotaStub !== "function") {
      return;
    }

    try {
      const stub = getQuotaStub(env, "metrics:global");
      const res = await stub.fetch("https://quota-guard.internal/metrics/record", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ events: prepared }),
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) {
        logWorkerEvent(
          "error",
          "metric_write_error",
          {
            batchSize: prepared.length,
            status: res.status,
            message: `HTTP ${res.status}`,
          },
          logger
        );
      }
    } catch (err) {
      logWorkerEvent(
        "error",
        "metric_write_error",
        {
          batchSize: prepared.length,
          status: err?.status || 0,
          message: err?.message || String(err),
        },
        logger
      );
    }
  })();

  if (typeof ctx?.waitUntil === "function") {
    ctx.waitUntil(workPromise);
    return Promise.resolve();
  }
  return workPromise;
};

export const isCohortEligibleEvent = (eventName, outcome = "ok") =>
  eventName !== "quota_exceeded" && eventName !== "client_error" && outcome !== "error" && outcome !== "blocked";

export const isCoreValueEvent = (eventName, outcome = "ok") => {
  if (!isCohortEligibleEvent(eventName, outcome)) return false;
  if (!CORE_METRIC_EVENTS.has(eventName)) return false;
  if (eventName === "scrap_ingest") {
    return outcome === "ok" || outcome === "skip_ai";
  }
  return true;
};

/**
 * metrics:global DO 및 독립 SQLite 테스트용 테이블 스키마 초기화·v1->v2 마이그레이션을 수행합니다.
 */
export const ensureMetricsSchema = ({ sql, transactionSync }) => {
  ensureAiUsageSchema(sql);
  sql.exec(`
    CREATE TABLE IF NOT EXISTS policy_config (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS metric_daily_totals (
      day_key TEXT NOT NULL,
      event_name TEXT NOT NULL,
      sub_key TEXT NOT NULL DEFAULT '',
      outcome TEXT NOT NULL DEFAULT 'ok',
      count INTEGER NOT NULL DEFAULT 0,
      total_latency_ms INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day_key, event_name, sub_key, outcome)
    );
    CREATE TABLE IF NOT EXISTS metric_user_daily (
      day_key TEXT NOT NULL,
      uid_hash TEXT NOT NULL,
      event_name TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'free',
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day_key, uid_hash, event_name)
    );
    CREATE INDEX IF NOT EXISTS idx_metric_user_daily_uid ON metric_user_daily (uid_hash, day_key);
    CREATE INDEX IF NOT EXISTS idx_metric_user_daily_event ON metric_user_daily (event_name, day_key);
    CREATE TABLE IF NOT EXISTS metric_user_cohort (
      uid_hash TEXT PRIMARY KEY,
      cohort_day TEXT NOT NULL,
      last_seen_day TEXT NOT NULL,
      last_week_offset INTEGER NOT NULL DEFAULT -1,
      last_month_offset INTEGER NOT NULL DEFAULT -1,
      core_cohort_day TEXT NOT NULL DEFAULT '',
      last_core_week_offset INTEGER NOT NULL DEFAULT -1,
      last_core_month_offset INTEGER NOT NULL DEFAULT -1,
      signup_at INTEGER NOT NULL DEFAULT 0,
      first_save_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_metric_user_cohort_seen ON metric_user_cohort (last_seen_day);
  `);

  const userCohortCols = new Set(
    sql.exec("PRAGMA table_info(metric_user_cohort)").toArray().map((c) => c.name)
  );
  if (!userCohortCols.has("core_cohort_day")) {
    sql.exec("ALTER TABLE metric_user_cohort ADD COLUMN core_cohort_day TEXT NOT NULL DEFAULT ''");
  }
  if (!userCohortCols.has("last_core_week_offset")) {
    sql.exec("ALTER TABLE metric_user_cohort ADD COLUMN last_core_week_offset INTEGER NOT NULL DEFAULT -1");
  }
  if (!userCohortCols.has("last_core_month_offset")) {
    sql.exec("ALTER TABLE metric_user_cohort ADD COLUMN last_core_month_offset INTEGER NOT NULL DEFAULT -1");
  }
  for (const column of ["signup_at", "first_save_at"]) {
    if (!userCohortCols.has(column)) {
      sql.exec(`ALTER TABLE metric_user_cohort ADD COLUMN ${column} INTEGER NOT NULL DEFAULT 0`);
    }
  }

  const retentionCols = sql.exec("PRAGMA table_info(metric_cohort_retention)").toArray();
  if (retentionCols.length === 0) {
    sql.exec(`
      CREATE TABLE IF NOT EXISTS metric_cohort_retention (
        segment TEXT NOT NULL DEFAULT 'any',
        period TEXT NOT NULL,
        cohort_key TEXT NOT NULL,
        period_offset INTEGER NOT NULL,
        active_users INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (segment, period, cohort_key, period_offset)
      );
    `);
  } else if (!retentionCols.some((c) => c.name === "segment")) {
    transactionSync(() => {
      sql.exec("DROP TABLE IF EXISTS metric_cohort_retention_v1");
      sql.exec("ALTER TABLE metric_cohort_retention RENAME TO metric_cohort_retention_v1");
      sql.exec(`
        CREATE TABLE metric_cohort_retention (
          segment TEXT NOT NULL DEFAULT 'any',
          period TEXT NOT NULL,
          cohort_key TEXT NOT NULL,
          period_offset INTEGER NOT NULL,
          active_users INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (segment, period, cohort_key, period_offset)
        );
      `);
      sql.exec(`
        INSERT INTO metric_cohort_retention (segment, period, cohort_key, period_offset, active_users)
        SELECT 'any', period, cohort_key, period_offset, active_users FROM metric_cohort_retention_v1
      `);
      sql.exec("DROP TABLE metric_cohort_retention_v1");
    });
  }
};

const bumpCohortRetention = (sql, segment, period, cohortKey, offset) => {
  sql.exec(
    `INSERT INTO metric_cohort_retention (segment, period, cohort_key, period_offset, active_users)
     VALUES (?, ?, ?, ?, 1)
     ON CONFLICT(segment, period, cohort_key, period_offset) DO UPDATE SET
       active_users = metric_cohort_retention.active_users + 1`,
    segment,
    period,
    cohortKey,
    offset
  );
};

/**
 * 사용자의 활동일을 any/core 2축 코호트 리텐션 테이블에 반영하고 불변 시 불필요한 UPDATE를 생략합니다.
 */
export const applyCohortActivity = (
  sql,
  uidHash,
  dayKey,
  { includeAny = true, includeCore = false } = {}
) => {
  if (!includeAny && !includeCore) return;

  const row = sql
    .exec(
      `SELECT cohort_day, last_seen_day, last_week_offset, last_month_offset,
              core_cohort_day, last_core_week_offset, last_core_month_offset
       FROM metric_user_cohort
       WHERE uid_hash = ?`,
      uidHash
    )
    .toArray()[0];

  const cohortDay = row ? row.cohort_day : dayKey;
  const prevLastSeen = row ? row.last_seen_day : dayKey;
  const nextLastSeen = dayKey > prevLastSeen ? dayKey : prevLastSeen;

  let nextLastWeek = row ? Number(row.last_week_offset) : -1;
  let nextLastMonth = row ? Number(row.last_month_offset) : -1;
  let nextCoreCohortDay = row ? row.core_cohort_day || "" : "";
  let nextLastCoreWeek = row ? Number(row.last_core_week_offset) : -1;
  let nextLastCoreMonth = row ? Number(row.last_core_month_offset) : -1;

  if (includeAny) {
    const { weekOffset, monthOffset } = getCohortOffsets(cohortDay, dayKey);
    if (weekOffset >= 0 && weekOffset > nextLastWeek) {
      bumpCohortRetention(sql, "any", "week", getUtcWeekStartKey(cohortDay), weekOffset);
      nextLastWeek = weekOffset;
    }
    if (monthOffset >= 0 && monthOffset > nextLastMonth) {
      bumpCohortRetention(sql, "any", "month", cohortDay.slice(0, 7), monthOffset);
      nextLastMonth = monthOffset;
    }
  }

  if (includeCore) {
    if (!nextCoreCohortDay) {
      nextCoreCohortDay = dayKey;
    }
    const { weekOffset: coreWeekOffset, monthOffset: coreMonthOffset } = getCohortOffsets(
      nextCoreCohortDay,
      dayKey
    );
    if (coreWeekOffset >= 0 && coreWeekOffset > nextLastCoreWeek) {
      bumpCohortRetention(sql, "core", "week", getUtcWeekStartKey(nextCoreCohortDay), coreWeekOffset);
      nextLastCoreWeek = coreWeekOffset;
    }
    if (coreMonthOffset >= 0 && coreMonthOffset > nextLastCoreMonth) {
      bumpCohortRetention(sql, "core", "month", nextCoreCohortDay.slice(0, 7), coreMonthOffset);
      nextLastCoreMonth = coreMonthOffset;
    }
  }

  if (!row) {
    sql.exec(
      `INSERT INTO metric_user_cohort (
         uid_hash, cohort_day, last_seen_day, last_week_offset, last_month_offset,
         core_cohort_day, last_core_week_offset, last_core_month_offset
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      uidHash,
      cohortDay,
      nextLastSeen,
      nextLastWeek,
      nextLastMonth,
      nextCoreCohortDay,
      nextLastCoreWeek,
      nextLastCoreMonth
    );
    return;
  }

  const unchanged =
    nextLastSeen === row.last_seen_day &&
    nextLastWeek === Number(row.last_week_offset) &&
    nextLastMonth === Number(row.last_month_offset) &&
    nextCoreCohortDay === (row.core_cohort_day || "") &&
    nextLastCoreWeek === Number(row.last_core_week_offset) &&
    nextLastCoreMonth === Number(row.last_core_month_offset);

  if (!unchanged) {
    sql.exec(
      `UPDATE metric_user_cohort
       SET last_seen_day = ?, last_week_offset = ?, last_month_offset = ?,
           core_cohort_day = ?, last_core_week_offset = ?, last_core_month_offset = ?
       WHERE uid_hash = ?`,
      nextLastSeen,
      nextLastWeek,
      nextLastMonth,
      nextCoreCohortDay,
      nextLastCoreWeek,
      nextLastCoreMonth,
      uidHash
    );
  }
};

/**
 * policy_config 마커를 사용해 코호트 v2 백필을 트랜잭션 내에서 정확히 1회만 수행합니다.
 */
export const runCohortsBackfillTx = ({
  sql,
  transactionSync,
  adminUidHashes = new Set(),
  now = Date.now(),
}) =>
  transactionSync(() => {
    const marker = sql
      .exec("SELECT 1 FROM policy_config WHERE key = 'metrics_cohort_backfill_v2' LIMIT 1")
      .toArray();
    if (marker.length > 0) {
      return { ran: false, alreadyDone: true, branch: "already_done" };
    }

    const oldestUserDailyDay =
      sql.exec("SELECT MIN(day_key) AS min_day FROM metric_user_daily").toArray()[0]?.min_day ||
      null;
    const cohortStats = sql
      .exec("SELECT COUNT(*) AS cnt, MIN(cohort_day) AS min_day FROM metric_user_cohort")
      .toArray()[0] || { cnt: 0, min_day: null };

    if (!oldestUserDailyDay) {
      sql.exec(
        "INSERT OR REPLACE INTO policy_config (key, value_json, updated_at) VALUES ('metrics_cohort_backfill_v2', '{\"v\":2}', ?)",
        now
      );
      return { ran: true, alreadyDone: false, branch: "empty_user_daily" };
    }

    const rawRows = sql
      .exec(
        `SELECT uid_hash, day_key, event_name
         FROM metric_user_daily
         WHERE event_name != 'quota_exceeded'
         ORDER BY uid_hash, day_key`
      )
      .toArray();

    const groupedDays = [];
    for (const r of rawRows) {
      if (!UID_HASH_REGEX.test(r.uid_hash) || adminUidHashes.has(r.uid_hash)) continue;
      const isCore = isCoreValueEvent(r.event_name, "ok");
      const prev = groupedDays[groupedDays.length - 1];
      if (prev && prev.uidHash === r.uid_hash && prev.dayKey === r.day_key) {
        if (isCore) prev.includeCore = true;
      } else {
        groupedDays.push({
          uidHash: r.uid_hash,
          dayKey: r.day_key,
          includeCore: isCore,
        });
      }
    }

    const useBranchA =
      Number(cohortStats.cnt) === 0 || String(cohortStats.min_day || "") >= oldestUserDailyDay;

    if (useBranchA) {
      sql.exec("DELETE FROM metric_user_cohort");
      sql.exec("DELETE FROM metric_cohort_retention");
      for (const item of groupedDays) {
        applyCohortActivity(sql, item.uidHash, item.dayKey, {
          includeAny: true,
          includeCore: item.includeCore,
        });
      }
    } else {
      sql.exec("DELETE FROM metric_cohort_retention WHERE segment = 'core'");
      sql.exec(
        "UPDATE metric_user_cohort SET core_cohort_day = '', last_core_week_offset = -1, last_core_month_offset = -1"
      );
      for (const item of groupedDays) {
        if (!item.includeCore) continue;
        applyCohortActivity(sql, item.uidHash, item.dayKey, {
          includeAny: false,
          includeCore: true,
        });
      }
    }

    sql.exec(
      "INSERT OR REPLACE INTO policy_config (key, value_json, updated_at) VALUES ('metrics_cohort_backfill_v2', '{\"v\":2}', ?)",
      now
    );
    return { ran: true, alreadyDone: false, branch: useBranchA ? "branch_a" : "branch_b" };
  });

export const pruneExpiredMetrics = (sql, now = Date.now()) => {
  const userDailyCutoff = getUtcDateOffsetKey(now, METRIC_USER_DAILY_RETENTION_DAYS);
  const cohortUserCutoff = getUtcDateOffsetKey(now, METRIC_COHORT_USER_INACTIVE_DAYS);
  sql.exec("DELETE FROM metric_user_daily WHERE day_key < ?", userDailyCutoff);
  sql.exec("DELETE FROM metric_user_cohort WHERE last_seen_day < ?", cohortUserCutoff);
};

const readActivationTimes = (sql, uidHash) => {
  const row = sql
    .exec("SELECT signup_at, first_save_at FROM metric_user_cohort WHERE uid_hash = ?", uidHash)
    .toArray()[0];
  return { signupAt: Number(row?.signup_at) || 0, firstSaveAt: Number(row?.first_save_at) || 0 };
};

/**
 * 가입 시각과 첫 저장 시각을 남기고, 둘이 처음 갖춰진 순간 한 번만 집계합니다.
 * 저장 기록이 가입 기록보다 먼저 도착해도 결과가 같습니다.
 */
const applyActivation = (sql, uidHash, now, { isSignup, isSave }) => {
  const prev = readActivationTimes(sql, uidHash);
  const signupAt = prev.signupAt || (isSignup ? now : 0);
  const firstSaveAt = prev.firstSaveAt || (isSave ? now : 0);
  if (signupAt === prev.signupAt && firstSaveAt === prev.firstSaveAt) return;

  sql.exec(
    "UPDATE metric_user_cohort SET signup_at = ?, first_save_at = ? WHERE uid_hash = ?",
    signupAt,
    firstSaveAt,
    uidHash
  );
  if (!signupAt || !firstSaveAt) return;
  sql.exec(
    `INSERT INTO metric_daily_totals (day_key, event_name, sub_key, outcome, count, total_latency_ms, updated_at)
     VALUES (?, ?, ?, 'ok', 1, 0, ?)
     ON CONFLICT(day_key, event_name, sub_key, outcome) DO UPDATE SET
       count = metric_daily_totals.count + 1,
       updated_at = excluded.updated_at`,
    getUtcDateOffsetKey(signupAt, 0),
    FIRST_SAVE_EVENT,
    getFirstSaveBucket(firstSaveAt - signupAt),
    now
  );
};

export const recordMetricsBatch = ({ sql, rawEvents = [], now = Date.now() }) => {
  const dayKey = getUtcDateOffsetKey(now, 0);
  const cohortTouched = new Map();
  let recorded = 0;

  for (const ev of rawEvents.slice(0, 50)) {
    const eventName = typeof ev?.eventName === "string" ? ev.eventName.trim() : "";
    if (!ALLOWED_METRIC_EVENTS.has(eventName)) continue;
    const rawSubKey = typeof ev?.subKey === "string" ? ev.subKey.trim().toLowerCase() : "";
    const subKey = METRIC_SUBKEY_REGEX.test(rawSubKey) ? rawSubKey : "";
    const outcome = ALLOWED_METRIC_OUTCOMES.has(ev?.outcome) ? ev.outcome : "ok";
    const rawLatency = Number(ev?.latencyMs);
    const latencyMs =
      Number.isFinite(rawLatency) && rawLatency > 0 ? Math.min(300000, Math.round(rawLatency)) : 0;
    const uidHash = typeof ev?.uidHash === "string" ? ev.uidHash.trim() : "";
    const plan = ALLOWED_PLANS.has(ev?.plan) ? ev.plan : "free";
    const isSignup = eventName === "signup_completed" && outcome === "ok";

    // 전송 재시도로 같은 가입이 두 번 와도 한 번만 셉니다.
    if (
      eventName === "signup_completed" &&
      (!isSignup || !UID_HASH_REGEX.test(uidHash) || readActivationTimes(sql, uidHash).signupAt)
    ) {
      continue;
    }

    sql.exec(
      `INSERT INTO metric_daily_totals (day_key, event_name, sub_key, outcome, count, total_latency_ms, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(day_key, event_name, sub_key, outcome) DO UPDATE SET
         count = metric_daily_totals.count + 1,
         total_latency_ms = metric_daily_totals.total_latency_ms + excluded.total_latency_ms,
         updated_at = excluded.updated_at`,
      dayKey,
      eventName,
      subKey,
      outcome,
      latencyMs,
      now
    );

    if (UID_HASH_REGEX.test(uidHash)) {
      sql.exec(
        `INSERT INTO metric_user_daily (day_key, uid_hash, event_name, plan, count)
         VALUES (?, ?, ?, ?, 1)
         ON CONFLICT(day_key, uid_hash, event_name) DO UPDATE SET
           count = metric_user_daily.count + 1,
           plan = CASE WHEN excluded.plan IN ('free', 'pro') THEN excluded.plan ELSE metric_user_daily.plan END`,
        dayKey,
        uidHash,
        eventName,
        plan
      );

      if (isCohortEligibleEvent(eventName, outcome)) {
        const state = cohortTouched.get(uidHash) || { any: false, core: false };
        const needAny = !state.any;
        const isCore = isCoreValueEvent(eventName, outcome);
        const needCore = isCore && !state.core;
        if (needAny || needCore) {
          applyCohortActivity(sql, uidHash, dayKey, {
            includeAny: needAny,
            includeCore: needCore,
          });
          if (needAny) state.any = true;
          if (needCore) state.core = true;
          cohortTouched.set(uidHash, state);
        }
      }

      const isSave = isSaveEvent(eventName, outcome);
      if (isSignup || isSave) applyActivation(sql, uidHash, now, { isSignup, isSave });
    }

    recorded += 1;
  }

  return recorded;
};

export const wipeUserMetrics = (sql, uidHash) => {
  if (!UID_HASH_REGEX.test(uidHash)) return false;
  sql.exec("DELETE FROM metric_user_daily WHERE uid_hash = ?", uidHash);
  sql.exec("DELETE FROM metric_user_cohort WHERE uid_hash = ?", uidHash);
  return true;
};

/**
 * user_directory에서 이메일 목록(대소문자 무관, 최대 100개)에 해당하는 UID를 조회합니다.
 */
export const lookupDirectoryUidsByEmails = (sql, emails = []) => {
  const rawEmails = Array.isArray(emails) ? emails : [];
  const normalizedEmails = Array.from(
    new Set(
      rawEmails
        .map((e) => (typeof e === "string" ? e.trim().toLowerCase() : ""))
        .filter(Boolean)
    )
  ).slice(0, 100);
  if (normalizedEmails.length === 0) {
    return [];
  }
  const placeholders = normalizedEmails.map(() => "?").join(", ");
  const rows = sql
    .exec(
      `SELECT DISTINCT uid FROM user_directory WHERE LOWER(email) IN (${placeholders})`,
      ...normalizedEmails
    )
    .toArray();
  return rows.map((r) => r.uid).filter(Boolean);
};

const round1 = (value) => Math.round(value * 10) / 10;

const resolveSummaryWindow = (sql, daysParam, now) => {
  const days = parseMetricsDaysParam(daysParam);
  const untilDayKey = getUtcDateOffsetKey(now, 0);
  const since14dKey = getUtcDateOffsetKey(now, 13);
  const userDailyCutoff = getUtcDateOffsetKey(now, METRIC_USER_DAILY_RETENTION_DAYS - 1);

  let sinceDayKey;
  let isEmptyAll = false;
  if (days === "all") {
    const oldestDay =
      sql.exec("SELECT MIN(day_key) AS min_day FROM metric_daily_totals").toArray()[0]?.min_day ||
      null;
    if (!oldestDay) {
      sinceDayKey = untilDayKey;
      isEmptyAll = true;
    } else {
      sinceDayKey = oldestDay > untilDayKey ? untilDayKey : oldestDay;
    }
  } else {
    sinceDayKey = getUtcDateOffsetKey(now, days - 1);
  }

  const effectiveSpanDays = isEmptyAll ? 0 : Math.max(1, diffUtcDays(sinceDayKey, untilDayKey) + 1);
  const perUserWindowLimited = !isEmptyAll && sinceDayKey < userDailyCutoff;
  const seriesGranularity = effectiveSpanDays > 90 ? "week" : "day";

  return {
    days,
    sinceDayKey,
    untilDayKey,
    since14dKey,
    effectiveSpanDays,
    isEmptyAll,
    perUserWindowLimited,
    seriesGranularity,
  };
};

const queryOverviewAndFeatures = (sql, { sinceDayKey, untilDayKey, since14dKey }) => {
  const totalsRows = sql
    .exec(
      `SELECT
         event_name,
         COALESCE(SUM(count), 0) AS total_calls,
         COALESCE(SUM(CASE WHEN outcome = 'ok' THEN count ELSE 0 END), 0) AS ok_calls,
         COALESCE(SUM(CASE WHEN outcome = 'error' THEN count ELSE 0 END), 0) AS error_calls,
         COALESCE(SUM(CASE WHEN outcome = 'ok' THEN total_latency_ms ELSE 0 END), 0) AS ok_latency_ms
       FROM metric_daily_totals
       WHERE day_key >= ? AND day_key <= ?
       GROUP BY event_name`,
      sinceDayKey,
      untilDayKey
    )
    .toArray();

  const totalsByEvent = new Map();
  for (const r of totalsRows) {
    totalsByEvent.set(r.event_name, {
      totalCalls: Number(r.total_calls) || 0,
      okCalls: Number(r.ok_calls) || 0,
      errorCalls: Number(r.error_calls) || 0,
      okLatencyMs: Number(r.ok_latency_ms) || 0,
    });
  }

  const userStatsRows = sql
    .exec(
      `SELECT
         event_name,
         COUNT(*) AS unique_users,
         COALESCE(SUM(CASE WHEN active_days >= 2 THEN 1 ELSE 0 END), 0) AS repeat_users,
         COALESCE(SUM(CASE WHEN max_daily_count >= 2 THEN 1 ELSE 0 END), 0) AS same_day_multi_users
       FROM (
         SELECT
           event_name,
           uid_hash,
           COUNT(DISTINCT day_key) AS active_days,
           MAX(count) AS max_daily_count
         FROM metric_user_daily
         WHERE day_key >= ? AND day_key <= ?
         GROUP BY event_name, uid_hash
       )
       GROUP BY event_name`,
      sinceDayKey,
      untilDayKey
    )
    .toArray();

  const userStatsByEvent = new Map();
  for (const r of userStatsRows) {
    userStatsByEvent.set(r.event_name, {
      uniqueUsers: Number(r.unique_users) || 0,
      repeatUsers: Number(r.repeat_users) || 0,
      sameDayMultiUsers: Number(r.same_day_multi_users) || 0,
    });
  }

  const activeUsers =
    Number(
      sql
        .exec(
          "SELECT COUNT(DISTINCT uid_hash) AS cnt FROM metric_user_daily WHERE day_key >= ? AND day_key <= ?",
          sinceDayKey,
          untilDayKey
        )
        .toArray()[0]?.cnt
    ) || 0;

  const synth14dRow =
    sql
      .exec(
        `SELECT
           COUNT(*) AS total_users,
           COALESCE(SUM(CASE WHEN active_days >= 2 THEN 1 ELSE 0 END), 0) AS repeat_users
         FROM (
           SELECT uid_hash, COUNT(DISTINCT day_key) AS active_days
           FROM metric_user_daily
           WHERE day_key >= ? AND day_key <= ? AND event_name = 'space_synthesize'
           GROUP BY uid_hash
         )`,
        since14dKey,
        untilDayKey
      )
      .toArray()[0] || {};
  const synth14dUsers = Number(synth14dRow.total_users) || 0;
  const synth14dRepeatUsers = Number(synth14dRow.repeat_users) || 0;
  const synthesizeRepeatRate14d =
    synth14dUsers > 0 ? round1((synth14dRepeatUsers / synth14dUsers) * 100) : 0;

  const getTotals = (name) =>
    totalsByEvent.get(name) || { totalCalls: 0, okCalls: 0, errorCalls: 0, okLatencyMs: 0 };

  const totalAiCalls =
    getTotals("scrap_ingest").okCalls +
    getTotals("archive_ask").totalCalls +
    getTotals("scrap_chat").totalCalls +
    getTotals("space_classify").totalCalls +
    getTotals("space_synthesize").totalCalls;

  let aiAttemptCalls = 0;
  let aiErrorCalls = 0;
  for (const name of AI_ATTEMPT_EVENTS) {
    const t = getTotals(name);
    aiAttemptCalls += t.okCalls + t.errorCalls;
    aiErrorCalls += t.errorCalls;
  }
  const errorRatePct = aiAttemptCalls > 0 ? round1((aiErrorCalls / aiAttemptCalls) * 100) : 0;
  const quotaExceededCount = getTotals("quota_exceeded").totalCalls;

  const features = SUMMARY_FEATURE_EVENTS.map((eventName) => {
    const tot = getTotals(eventName);
    const usr = userStatsByEvent.get(eventName) || {
      uniqueUsers: 0,
      repeatUsers: 0,
      sameDayMultiUsers: 0,
    };
    const denom = tot.okCalls + tot.errorCalls;
    return {
      eventName,
      totalCalls: tot.totalCalls,
      okCalls: tot.okCalls,
      errorCalls: tot.errorCalls,
      errorRatePct: denom > 0 ? round1((tot.errorCalls / denom) * 100) : 0,
      avgLatencyMs: tot.okCalls > 0 ? Math.round(tot.okLatencyMs / tot.okCalls) : 0,
      uniqueUsers: usr.uniqueUsers,
      repeatUsers: usr.repeatUsers,
      sameDayMultiUsers: usr.sameDayMultiUsers,
      repeatRate: usr.uniqueUsers > 0 ? round1((usr.repeatUsers / usr.uniqueUsers) * 100) : 0,
      sameDayMultiRate:
        usr.uniqueUsers > 0 ? round1((usr.sameDayMultiUsers / usr.uniqueUsers) * 100) : 0,
    };
  });

  const calcPct = (num, den) => (den > 0 ? round1((num / den) * 100) : null);
  const funnels = {
    phase1NoteSaveRate: calcPct(getTotals("chat_saved_to_note").okCalls, getTotals("scrap_chat").okCalls),
    phase2SpaceAcceptRate: calcPct(
      getTotals("space_suggestion_accepted").okCalls,
      getTotals("space_suggestion_accepted").okCalls + getTotals("space_suggestion_dismissed").okCalls
    ),
    phase3ArtifactSaveRate: calcPct(getTotals("artifact_saved").okCalls, getTotals("space_synthesize").okCalls),
    phase3ArtifactReopenRate: calcPct(getTotals("artifact_reopened").okCalls, getTotals("artifact_saved").okCalls),
    phase4CloneRate: calcPct(getTotals("public_share_cloned").okCalls, getTotals("public_share_viewed").okCalls),
  };

  const topScrapChips = sql
    .exec(
      `SELECT sub_key, COALESCE(SUM(count), 0) AS cnt
       FROM metric_daily_totals
       WHERE day_key >= ? AND day_key <= ?
         AND event_name = 'scrap_chat'
         AND outcome = 'ok'
         AND sub_key != ''
       GROUP BY sub_key
       ORDER BY cnt DESC, sub_key ASC
       LIMIT 10`,
      sinceDayKey,
      untilDayKey
    )
    .toArray()
    .map((r) => ({ subKey: r.sub_key, count: Number(r.cnt) || 0 }));

  const topSynthesizePresets = sql
    .exec(
      `SELECT sub_key, COALESCE(SUM(count), 0) AS cnt
       FROM metric_daily_totals
       WHERE day_key >= ? AND day_key <= ?
         AND event_name = 'space_synthesize'
         AND outcome = 'ok'
         AND sub_key != ''
       GROUP BY sub_key
       ORDER BY cnt DESC, sub_key ASC
       LIMIT 10`,
      sinceDayKey,
      untilDayKey
    )
    .toArray()
    .map((r) => ({ subKey: r.sub_key, count: Number(r.cnt) || 0 }));

  const synthDistRow =
    sql
      .exec(
        `SELECT
           COALESCE(SUM(CASE WHEN count = 1 THEN 1 ELSE 0 END), 0) AS d1,
           COALESCE(SUM(CASE WHEN count BETWEEN 2 AND 4 THEN 1 ELSE 0 END), 0) AS d2_4,
           COALESCE(SUM(CASE WHEN count BETWEEN 5 AND 9 THEN 1 ELSE 0 END), 0) AS d5_9,
           COALESCE(SUM(CASE WHEN count >= 10 THEN 1 ELSE 0 END), 0) AS d10_plus,
           COUNT(*) AS total_user_days
         FROM metric_user_daily
         WHERE day_key >= ? AND day_key <= ? AND event_name = 'space_synthesize'`,
        sinceDayKey,
        untilDayKey
      )
      .toArray()[0] || {};
  const synthPowerRow =
    sql
      .exec(
        `SELECT
           COUNT(*) AS unique_users,
           COALESCE(SUM(CASE WHEN max_count >= 5 THEN 1 ELSE 0 END), 0) AS power_users
         FROM (
           SELECT uid_hash, MAX(count) AS max_count
           FROM metric_user_daily
           WHERE day_key >= ? AND day_key <= ? AND event_name = 'space_synthesize'
           GROUP BY uid_hash
         )`,
        sinceDayKey,
        untilDayKey
      )
      .toArray()[0] || {};
  const quotaExceededUsers =
    Number(
      sql
        .exec(
          `SELECT COUNT(DISTINCT uid_hash) AS cnt
           FROM metric_user_daily
           WHERE day_key >= ? AND day_key <= ? AND event_name = 'quota_exceeded'`,
          sinceDayKey,
          untilDayKey
        )
        .toArray()[0]?.cnt
    ) || 0;

  const synthUniqueUsers = Number(synthPowerRow.unique_users) || 0;
  const synthPowerUsers = Number(synthPowerRow.power_users) || 0;
  const powerUserSharePct =
    synthUniqueUsers > 0 ? round1((synthPowerUsers / synthUniqueUsers) * 100) : 0;
  const quotaExceededUserSharePct =
    activeUsers > 0 ? round1((quotaExceededUsers / activeUsers) * 100) : 0;

  const synthesizeDistribution = {
    d1: Number(synthDistRow.d1) || 0,
    d2_4: Number(synthDistRow.d2_4) || 0,
    d5_9: Number(synthDistRow.d5_9) || 0,
    d10_plus: Number(synthDistRow.d10_plus) || 0,
    totalUserDays: Number(synthDistRow.total_user_days) || 0,
    uniqueUsers: synthUniqueUsers,
    powerUsers: synthPowerUsers,
    powerUserSharePct,
    quotaExceededUsers,
    quotaExceededUserSharePct,
    shouldConsiderPlanB:
      synthesizeRepeatRate14d >= 35 &&
      (powerUserSharePct >= 10 || quotaExceededUserSharePct >= 5),
  };

  const quotaExceededByType = {
    credits: 0,
    monthly_credits: 0,
    monthly_cost: 0,
    free_budget: 0,
    video_multimodal: 0,
  };
  const quotaRows = sql
    .exec(
      `SELECT sub_key, COALESCE(SUM(count), 0) AS cnt
       FROM metric_daily_totals
       WHERE day_key >= ? AND day_key <= ? AND event_name = 'quota_exceeded'
       GROUP BY sub_key`,
      sinceDayKey,
      untilDayKey
    )
    .toArray();
  for (const r of quotaRows) {
    if (r.sub_key in quotaExceededByType) {
      quotaExceededByType[r.sub_key] = Number(r.cnt) || 0;
    }
  }

  return {
    overview: {
      totalAiCalls,
      aiAttemptCalls,
      aiErrorCalls,
      errorRatePct,
      activeUsers,
      synthesizeRepeatRate14d,
      synthesizeUsers14d: synth14dUsers,
      quotaExceededCount,
    },
    features,
    funnels,
    topSubKeys: {
      scrapChatChips: topScrapChips,
      synthesizePresets: topSynthesizePresets,
    },
    synthesizeDistribution,
    quotaExceededByType,
  };
};

const countBySubKey = (sql, { sinceDayKey, untilDayKey }, eventName, keys) => {
  const counts = Object.fromEntries(keys.map((key) => [key, 0]));
  const rows = sql
    .exec(
      `SELECT sub_key, SUM(count) AS cnt
       FROM metric_daily_totals
       WHERE day_key >= ? AND day_key <= ? AND event_name = ?
       GROUP BY sub_key`,
      sinceDayKey,
      untilDayKey,
      eventName
    )
    .toArray();
  for (const row of rows) counts[row.sub_key] = Number(row.cnt) || 0;
  return counts;
};

/** 공식 웹·앱 확인 결과를 `{ web: { valid, ... }, app: { ... } }`로 반환합니다. */
const queryAppCheck = (sql, win) => {
  const counts = countBySubKey(sql, win, APP_CHECK_EVENT, []);
  return Object.fromEntries(
    APP_CHECK_CLIENTS.map((client) => [
      client,
      Object.fromEntries(
        APP_CHECK_RESULTS.map((result) => [result, counts[`${client}_${result}`] || 0])
      ),
    ])
  );
};

/** 앱 화면 오류의 종류·코드 위치별 횟수를 많은 순서로 반환합니다. */
const queryClientErrors = (sql, win) =>
  Object.entries(countBySubKey(sql, win, "client_error", []))
    .map(([subKey, count]) => ({ subKey, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

const queryAccountDeletions = (sql, win) => {
  return {
    total: countBySubKey(sql, win, ACCOUNT_DELETION_EVENTS.total, [""])[""],
    byTenure: countBySubKey(sql, win, ACCOUNT_DELETION_EVENTS.tenure, ACCOUNT_DELETION_TENURES),
    byPlan: countBySubKey(sql, win, ACCOUNT_DELETION_EVENTS.plan, [...ALLOWED_PLANS]),
    byReason: countBySubKey(sql, win, ACCOUNT_DELETION_EVENTS.reason, ACCOUNT_DELETION_REASONS),
  };
};

/**
 * 구매 의향: 한도에 도달한 사용자 중 Pro 출시 알림을 신청한 비율.
 * 버튼은 남은 크레딧이 부족할 때 보이므로, 서버에서 거절되기 전에 신청한 사용자도 도달한 것으로 셉니다.
 */
const queryProInterest = (sql, { sinceDayKey, untilDayKey }) => {
  const row = sql
    .exec(
      `SELECT COUNT(DISTINCT uid_hash) AS reached,
              COUNT(DISTINCT CASE WHEN event_name = 'pro_notify_requested' THEN uid_hash END) AS requested
       FROM metric_user_daily
       WHERE day_key >= ? AND day_key <= ?
         AND event_name IN ('quota_exceeded', 'pro_notify_requested')`,
      sinceDayKey,
      untilDayKey
    )
    .toArray()[0];
  const reachedUsers = Number(row?.reached) || 0;
  const requestedUsers = Number(row?.requested) || 0;
  return {
    reachedUsers,
    requestedUsers,
    ratePct: reachedUsers > 0 ? round1((requestedUsers / reachedUsers) * 100) : null,
  };
};

const queryActivation = (sql, { sinceDayKey, untilDayKey }) => {
  const rows = sql
    .exec(
      `SELECT event_name, sub_key, SUM(count) AS cnt
       FROM metric_daily_totals
       WHERE day_key >= ? AND day_key <= ? AND event_name IN ('signup_completed', ?)
       GROUP BY event_name, sub_key`,
      sinceDayKey,
      untilDayKey,
      FIRST_SAVE_EVENT
    )
    .toArray();
  let signups = 0;
  const firstSaves = Object.fromEntries(FIRST_SAVE_BUCKETS.map((key) => [key, 0]));
  for (const row of rows) {
    if (row.event_name === FIRST_SAVE_EVENT) firstSaves[row.sub_key] = Number(row.cnt) || 0;
    else signups += Number(row.cnt) || 0;
  }
  return {
    signups,
    firstSaves,
    firstDayRatePct: signups > 0 ? round1((firstSaves.d0 / signups) * 100) : null,
  };
};

const queryActivitySeries = (sql, { sinceDayKey, untilDayKey, granularity, isEmptyAll }) => {
  if (isEmptyAll) return [];

  const rawRows = sql
    .exec(
      `SELECT
         day_key,
         COALESCE(SUM(CASE WHEN event_name = 'scrap_ingest' AND outcome = 'ok' THEN count ELSE 0 END), 0) AS scrap_ingest,
         COALESCE(SUM(CASE WHEN event_name = 'archive_ask' THEN count ELSE 0 END), 0) AS archive_ask,
         COALESCE(SUM(CASE WHEN event_name = 'scrap_chat' THEN count ELSE 0 END), 0) AS scrap_chat,
         COALESCE(SUM(CASE WHEN event_name = 'space_classify' THEN count ELSE 0 END), 0) AS space_classify,
         COALESCE(SUM(CASE WHEN event_name = 'space_synthesize' THEN count ELSE 0 END), 0) AS space_synthesize,
         COALESCE(SUM(CASE WHEN event_name IN ('scrap_ingest','archive_ask','scrap_chat','space_classify','space_synthesize') AND outcome = 'error' THEN count ELSE 0 END), 0) AS error_calls
       FROM metric_daily_totals
       WHERE day_key >= ? AND day_key <= ?
       GROUP BY day_key`,
      sinceDayKey,
      untilDayKey
    )
    .toArray();

  if (granularity === "week") {
    const weeklyBuckets = new Map();
    for (const r of rawRows) {
      const weekKey = getUtcWeekStartKey(r.day_key);
      const bucket = weeklyBuckets.get(weekKey) || {
        scrapIngest: 0,
        archiveAsk: 0,
        scrapChat: 0,
        spaceClassify: 0,
        spaceSynthesize: 0,
        errorCalls: 0,
      };
      bucket.scrapIngest += Number(r.scrap_ingest) || 0;
      bucket.archiveAsk += Number(r.archive_ask) || 0;
      bucket.scrapChat += Number(r.scrap_chat) || 0;
      bucket.spaceClassify += Number(r.space_classify) || 0;
      bucket.spaceSynthesize += Number(r.space_synthesize) || 0;
      bucket.errorCalls += Number(r.error_calls) || 0;
      weeklyBuckets.set(weekKey, bucket);
    }

    const startWeek = getUtcWeekStartKey(sinceDayKey);
    const endWeek = getUtcWeekStartKey(untilDayKey);
    const series = [];
    for (let w = startWeek; w <= endWeek; w = addUtcDaysKey(w, 7)) {
      const b = weeklyBuckets.get(w) || {
        scrapIngest: 0,
        archiveAsk: 0,
        scrapChat: 0,
        spaceClassify: 0,
        spaceSynthesize: 0,
        errorCalls: 0,
      };
      series.push({
        dayKey: w,
        totalAiCalls:
          b.scrapIngest + b.archiveAsk + b.scrapChat + b.spaceClassify + b.spaceSynthesize,
        scrapIngest: b.scrapIngest,
        archiveAsk: b.archiveAsk,
        scrapChat: b.scrapChat,
        spaceSynthesize: b.spaceSynthesize,
        errorCalls: b.errorCalls,
        activeUsers: null,
      });
    }
    return series;
  }

  const dailyTotalsMap = new Map(rawRows.map((r) => [r.day_key, r]));
  const dailyActiveRows = sql
    .exec(
      `SELECT day_key, COUNT(DISTINCT uid_hash) AS active_users
       FROM metric_user_daily
       WHERE day_key >= ? AND day_key <= ?
       GROUP BY day_key`,
      sinceDayKey,
      untilDayKey
    )
    .toArray();
  const dailyActiveMap = new Map(
    dailyActiveRows.map((r) => [r.day_key, Number(r.active_users) || 0])
  );

  const series = [];
  for (let d = sinceDayKey; d <= untilDayKey; d = addUtcDaysKey(d, 1)) {
    const row = dailyTotalsMap.get(d);
    const scrapIngest = Number(row?.scrap_ingest) || 0;
    const archiveAsk = Number(row?.archive_ask) || 0;
    const scrapChat = Number(row?.scrap_chat) || 0;
    const spaceClassify = Number(row?.space_classify) || 0;
    const spaceSynthesize = Number(row?.space_synthesize) || 0;
    series.push({
      dayKey: d,
      totalAiCalls: scrapIngest + archiveAsk + scrapChat + spaceClassify + spaceSynthesize,
      scrapIngest,
      archiveAsk,
      scrapChat,
      spaceSynthesize,
      errorCalls: Number(row?.error_calls) || 0,
      activeUsers: dailyActiveMap.get(d) || 0,
    });
  }
  return series;
};

const buildCohortRowsForSegment = ({
  rows,
  period,
  currentPeriodKey,
  maxCohorts,
  maxOffset,
}) => {
  const byCohort = new Map();
  for (const r of rows) {
    const map = byCohort.get(r.cohort_key) || new Map();
    map.set(Number(r.period_offset), Number(r.active_users) || 0);
    byCohort.set(r.cohort_key, map);
  }

  const recentKeys = Array.from(byCohort.keys()).sort().slice(-maxCohorts);
  return recentKeys.map((cohortKey) => {
    const offsetMap = byCohort.get(cohortKey);
    const cohortSize = Number(offsetMap.get(0)) || 0;
    const elapsedOffset =
      period === "week"
        ? Math.max(
            0,
            Math.round((parseUtcDayKeyMs(currentPeriodKey) - parseUtcDayKeyMs(cohortKey)) / (7 * DAY_MS))
          )
        : Math.max(
            0,
            (() => {
              const [cy, cm] = cohortKey.split("-").map(Number);
              const [ny, nm] = currentPeriodKey.split("-").map(Number);
              return (ny - cy) * 12 + (nm - cm);
            })()
          );
    const upperOffset = Math.min(maxOffset, elapsedOffset);
    const cells = [];

    for (let offset = 0; offset <= upperOffset; offset += 1) {
      const targetPeriodKey =
        period === "week" ? addUtcDaysKey(cohortKey, offset * 7) : addUtcMonthsKey(cohortKey, offset);
      const { periodStart, periodEnd } =
        period === "week"
          ? { periodStart: targetPeriodKey, periodEnd: addUtcDaysKey(targetPeriodKey, 6) }
          : getMonthBounds(targetPeriodKey);
      const activeUsers = Number(offsetMap.get(offset)) || 0;
      const ratePct = cohortSize > 0 ? round1((activeUsers / cohortSize) * 100) : 0;
      cells.push({
        offset,
        activeUsers,
        ratePct,
        isIncomplete: targetPeriodKey >= currentPeriodKey,
        periodStart,
        periodEnd,
      });
    }

    return {
      cohortKey,
      cohortSize,
      isIncomplete: cohortKey >= currentPeriodKey,
      cells,
    };
  });
};

const computeWeightedCohortAvg = (cohortRows, targetOffset) => {
  let sumActive = 0;
  let sumSize = 0;
  for (const row of cohortRows) {
    if (row.cohortSize <= 0) continue;
    const cell = row.cells.find((c) => c.offset === targetOffset);
    if (!cell || cell.isIncomplete) continue;
    sumActive += cell.activeUsers;
    sumSize += row.cohortSize;
  }
  return sumSize > 0 ? round1((sumActive / sumSize) * 100) : null;
};

const buildPeriodActiveSeries = ({ allRows, period, currentPeriodKey, bucketCount }) => {
  const orderedKeys = [];
  for (let i = bucketCount - 1; i >= 0; i -= 1) {
    orderedKeys.push(
      period === "week"
        ? addUtcDaysKey(currentPeriodKey, -i * 7)
        : addUtcMonthsKey(currentPeriodKey, -i)
    );
  }
  const bucketMap = new Map(
    orderedKeys.map((periodKey) => [
      periodKey,
      {
        periodKey,
        anyActive: 0,
        coreActive: 0,
        isIncomplete: periodKey >= currentPeriodKey,
      },
    ])
  );

  for (const r of allRows) {
    const offset = Number(r.period_offset);
    if (!Number.isInteger(offset) || offset < 0) continue;
    const targetPeriodKey =
      period === "week"
        ? addUtcDaysKey(r.cohort_key, offset * 7)
        : addUtcMonthsKey(r.cohort_key, offset);
    const bucket = bucketMap.get(targetPeriodKey);
    if (!bucket) continue;
    const count = Number(r.active_users) || 0;
    if (r.segment === "core") {
      bucket.coreActive += count;
    } else if (r.segment === "any") {
      bucket.anyActive += count;
    }
  }

  return orderedKeys.map((k) => bucketMap.get(k));
};

const queryCohortMetrics = (sql, now) => {
  const untilDayKey = getUtcDateOffsetKey(now, 0);
  const currentWeekKey = getUtcWeekStartKey(untilDayKey);
  const currentMonthKey = untilDayKey.slice(0, 7);

  const weekRows = sql
    .exec(
      `SELECT segment, cohort_key, period_offset, active_users
       FROM metric_cohort_retention
       WHERE period = 'week' AND cohort_key <= ?
       ORDER BY cohort_key ASC, period_offset ASC`,
      currentWeekKey
    )
    .toArray();

  const monthRows = sql
    .exec(
      `SELECT segment, cohort_key, period_offset, active_users
       FROM metric_cohort_retention
       WHERE period = 'month' AND cohort_key <= ?
       ORDER BY cohort_key ASC, period_offset ASC`,
      currentMonthKey
    )
    .toArray();

  const weeklyAnyRows = weekRows.filter((r) => r.segment === "any");
  const weeklyCoreRows = weekRows.filter((r) => r.segment === "core");
  const monthlyAnyRows = monthRows.filter((r) => r.segment === "any");
  const monthlyCoreRows = monthRows.filter((r) => r.segment === "core");

  const weekly = {
    any: buildCohortRowsForSegment({
      rows: weeklyAnyRows,
      period: "week",
      currentPeriodKey: currentWeekKey,
      maxCohorts: 16,
      maxOffset: 12,
    }),
    core: buildCohortRowsForSegment({
      rows: weeklyCoreRows,
      period: "week",
      currentPeriodKey: currentWeekKey,
      maxCohorts: 16,
      maxOffset: 12,
    }),
  };

  const monthly = {
    any: buildCohortRowsForSegment({
      rows: monthlyAnyRows,
      period: "month",
      currentPeriodKey: currentMonthKey,
      maxCohorts: 12,
      maxOffset: 11,
    }),
    core: buildCohortRowsForSegment({
      rows: monthlyCoreRows,
      period: "month",
      currentPeriodKey: currentMonthKey,
      maxCohorts: 12,
      maxOffset: 11,
    }),
  };

  const summary = {
    any: {
      w1Avg: computeWeightedCohortAvg(weekly.any, 1),
      w4Avg: computeWeightedCohortAvg(weekly.any, 4),
      w12Avg: computeWeightedCohortAvg(weekly.any, 12),
    },
    core: {
      w1Avg: computeWeightedCohortAvg(weekly.core, 1),
      w4Avg: computeWeightedCohortAvg(weekly.core, 4),
      w12Avg: computeWeightedCohortAvg(weekly.core, 12),
    },
  };

  const periodActiveSeries = {
    weekly: buildPeriodActiveSeries({
      allRows: weekRows,
      period: "week",
      currentPeriodKey: currentWeekKey,
      bucketCount: 16,
    }),
    monthly: buildPeriodActiveSeries({
      allRows: monthRows,
      period: "month",
      currentPeriodKey: currentMonthKey,
      bucketCount: 12,
    }),
  };

  return {
    weekly,
    monthly,
    summary,
    periodActiveSeries,
  };
};

const queryHealthAndStorage = (sql, now, saltConfigured) => {
  const maxTs = Number(
    sql
      .exec(
        `SELECT MAX(updated_at) AS max_ts
         FROM metric_daily_totals
         WHERE day_key = (SELECT MAX(day_key) FROM metric_daily_totals)`
      )
      .toArray()[0]?.max_ts
  );
  const lastEventAt = Number.isFinite(maxTs) && maxTs > 0 ? new Date(maxTs).toISOString() : null;

  const todayKey = getUtcDateOffsetKey(now, 0);
  const yesterdayKey = getUtcDateOffsetKey(now, 1);
  const recentRow =
    sql
      .exec(
        `SELECT
           COALESCE(SUM(count), 0) AS total_events,
           COALESCE(SUM(CASE WHEN event_name IN ('scrap_ingest','archive_ask','scrap_chat','space_classify','space_synthesize') AND outcome IN ('ok','error') THEN count ELSE 0 END), 0) AS attempt_calls,
           COALESCE(SUM(CASE WHEN event_name IN ('scrap_ingest','archive_ask','scrap_chat','space_classify','space_synthesize') AND outcome = 'error' THEN count ELSE 0 END), 0) AS error_calls
         FROM metric_daily_totals
         WHERE day_key >= ? AND day_key <= ?`,
        yesterdayKey,
        todayKey
      )
      .toArray()[0] || {};

  const eventsLast2UtcDays = Number(recentRow.total_events) || 0;
  const recentAiAttemptCalls = Number(recentRow.attempt_calls) || 0;
  const recentAiErrorCalls = Number(recentRow.error_calls) || 0;
  const recentErrorRatePct =
    recentAiAttemptCalls > 0 ? round1((recentAiErrorCalls / recentAiAttemptCalls) * 100) : 0;

  const alerts = [];
  if (!saltConfigured) {
    alerts.push({ code: "SALT_FALLBACK", severity: "warn" });
  }
  if (recentAiAttemptCalls >= 10 && recentErrorRatePct > 5) {
    alerts.push({ code: "HIGH_ERROR_RATE", severity: "error", value: recentErrorRatePct });
  }
  if (lastEventAt !== null && eventsLast2UtcDays === 0) {
    alerts.push({ code: "NO_RECENT_EVENTS", severity: "warn", value: 0 });
  }

  const dailyTotalsStat =
    sql
      .exec("SELECT COUNT(*) AS row_count, MIN(day_key) AS oldest_key FROM metric_daily_totals")
      .toArray()[0] || {};
  const cohortWeekStat =
    sql
      .exec(
        "SELECT COUNT(*) AS row_count, MIN(cohort_key) AS oldest_key FROM metric_cohort_retention WHERE period = 'week'"
      )
      .toArray()[0] || {};
  const cohortMonthStat =
    sql
      .exec(
        "SELECT MIN(cohort_key) AS oldest_key FROM metric_cohort_retention WHERE period = 'month'"
      )
      .toArray()[0] || {};
  const cohortTotalRows =
    Number(sql.exec("SELECT COUNT(*) AS row_count FROM metric_cohort_retention").toArray()[0]?.row_count) ||
    0;
  const userDailyStat =
    sql
      .exec("SELECT COUNT(*) AS row_count, MIN(day_key) AS oldest_key FROM metric_user_daily")
      .toArray()[0] || {};
  const userCohortStat =
    sql
      .exec(
        "SELECT COUNT(*) AS row_count, MIN(last_seen_day) AS oldest_key, MIN(cohort_day) AS oldest_cohort_day FROM metric_user_cohort"
      )
      .toArray()[0] || {};

  return {
    health: {
      saltConfigured: Boolean(saltConfigured),
      adminExcluded: true,
      lastEventAt,
      eventsLast2UtcDays,
      recentAiAttemptCalls,
      recentAiErrorCalls,
      recentErrorRatePct,
      alerts,
    },
    storageStats: [
      {
        table: "metric_daily_totals",
        rowCount: Number(dailyTotalsStat.row_count) || 0,
        oldestKey: dailyTotalsStat.oldest_key || null,
        retentionPolicy: "indefinite",
      },
      {
        table: "metric_cohort_retention",
        rowCount: cohortTotalRows,
        oldestKey: cohortWeekStat.oldest_key || null,
        oldestMonthKey: cohortMonthStat.oldest_key || null,
        retentionPolicy: "indefinite",
      },
      {
        table: "metric_user_daily",
        rowCount: Number(userDailyStat.row_count) || 0,
        oldestKey: userDailyStat.oldest_key || null,
        retentionPolicy: "90d",
      },
      {
        table: "metric_user_cohort",
        rowCount: Number(userCohortStat.row_count) || 0,
        oldestKey: userCohortStat.oldest_key || null,
        oldestCohortDay: userCohortStat.oldest_cohort_day || null,
        retentionPolicy: "400d_inactive",
      },
    ],
  };
};

export const buildMetricsSummary = ({
  sql,
  daysParam = 14,
  now = Date.now(),
  saltConfigured = false,
}) => {
  const win = resolveSummaryWindow(sql, daysParam, now);
  const core = queryOverviewAndFeatures(sql, win);
  const dailySeries = queryActivitySeries(sql, {
    sinceDayKey: win.sinceDayKey,
    untilDayKey: win.untilDayKey,
    granularity: win.seriesGranularity,
    isEmptyAll: win.isEmptyAll,
  });
  const cohorts = queryCohortMetrics(sql, now);
  const { health, storageStats } = queryHealthAndStorage(sql, now, saltConfigured);

  return {
    days: win.days,
    sinceDayKey: win.sinceDayKey,
    untilDayKey: win.untilDayKey,
    generatedAt: new Date(now).toISOString(),
    perUserWindowLimited: win.perUserWindowLimited,
    seriesGranularity: win.seriesGranularity,
    overview: core.overview,
    features: core.features,
    funnels: core.funnels,
    topSubKeys: core.topSubKeys,
    synthesizeDistribution: core.synthesizeDistribution,
    quotaExceededByType: core.quotaExceededByType,
    activation: queryActivation(sql, win),
    proInterest: queryProInterest(sql, win),
    accountDeletions: queryAccountDeletions(sql, win),
    appCheck: queryAppCheck(sql, win),
    clientErrors: queryClientErrors(sql, win),
    aiUsage: queryAiUsage(sql, win),
    dailySeries,
    cohorts,
    health,
    storageStats,
  };
};
