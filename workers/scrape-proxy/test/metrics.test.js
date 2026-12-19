import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  DAY_MS,
  getUtcDateOffsetKey,
  getUtcWeekStartKey,
  getCohortOffsets,
  parseMetricsDaysParam,
  isAdminUser,
  redactLogText,
  logWorkerEvent,
  evaluateTelemetryEventsGate,
  hashMetricUid,
  dispatchMetricEvents,
  ensureMetricsSchema,
  applyCohortActivity,
  runCohortsBackfillTx,
  pruneExpiredMetrics,
  recordMetricsBatch,
  wipeUserMetrics,
  lookupDirectoryUidsByEmails,
  buildMetricsSummary,
} from "../src/metrics.js";

const createSqliteTestHarness = () => {
  const db = new DatabaseSync(":memory:");
  const executedQueries = [];

  const sql = {
    exec(query, ...params) {
      executedQueries.push(query);
      if (params.length === 0 && /;\s*\S/.test(query.trim())) {
        db.exec(query);
        return { toArray: () => [] };
      }
      const stmt = db.prepare(query);
      const isReader = /^\s*(SELECT|PRAGMA|WITH|EXPLAIN)\b/i.test(query);
      if (isReader) {
        const rows = stmt.all(...params).map((r) => ({ ...r }));
        return { toArray: () => rows };
      }
      stmt.run(...params);
      return { toArray: () => [] };
    },
  };

  const transactionSync = (fn) => {
    db.exec("BEGIN");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  };

  return { db, sql, transactionSync, executedQueries };
};

const makeHash = (seed) => seed.padEnd(32, "0").slice(0, 32);

test("1. ISO week boundaries, leap years, and cross-year month offsets", () => {
  assert.equal(getUtcWeekStartKey("2026-12-31"), "2026-12-28");
  assert.equal(getUtcWeekStartKey("2027-01-01"), "2026-12-28");
  assert.equal(getUtcWeekStartKey("2027-01-03"), "2026-12-28");
  assert.equal(getUtcWeekStartKey("2027-01-04"), "2027-01-04");
  assert.equal(getUtcWeekStartKey("2028-02-29"), "2028-02-28");

  assert.deepEqual(getCohortOffsets("2026-12-31", "2027-01-01"), {
    weekOffset: 0,
    monthOffset: 1,
  });
  assert.deepEqual(getCohortOffsets("2026-12-31", "2027-01-04"), {
    weekOffset: 1,
    monthOffset: 1,
  });
  assert.deepEqual(getCohortOffsets("2028-02-29", "2028-03-06"), {
    weekOffset: 1,
    monthOffset: 1,
  });
});

test("2. applyCohortActivity tracks any/core independently, guards negative offsets, and skips no-op UPDATE", () => {
  const { sql, transactionSync, executedQueries } = createSqliteTestHarness();
  ensureMetricsSchema({ sql, transactionSync });
  const u1 = makeHash("aaaa1111");

  applyCohortActivity(sql, u1, "2026-11-02", { includeAny: true, includeCore: false });
  applyCohortActivity(sql, u1, "2026-11-04", { includeAny: true, includeCore: true });

  const beforeSameDayWrites = executedQueries.length;
  applyCohortActivity(sql, u1, "2026-11-04", { includeAny: true, includeCore: true });
  const queriesDuringNoOp = executedQueries.slice(beforeSameDayWrites);
  assert.equal(
    queriesDuringNoOp.some((q) => /^\s*UPDATE\s+metric_user_cohort/i.test(q)),
    false,
    "expected no-op UPDATE on metric_user_cohort to be skipped"
  );

  // Clock skew / negative offset must be ignored
  applyCohortActivity(sql, u1, "2026-10-20", { includeAny: true, includeCore: true });

  // Return in Week 2 (2026-11-16) and Month 1 (2026-12-01)
  applyCohortActivity(sql, u1, "2026-11-16", { includeAny: true, includeCore: true });
  applyCohortActivity(sql, u1, "2026-12-01", { includeAny: true, includeCore: true });

  const retRows = sql
    .exec(
      "SELECT segment, period, cohort_key, period_offset, active_users FROM metric_cohort_retention ORDER BY segment, period, period_offset"
    )
    .toArray();

  assert.deepEqual(retRows, [
    { segment: "any", period: "month", cohort_key: "2026-11", period_offset: 0, active_users: 1 },
    { segment: "any", period: "month", cohort_key: "2026-11", period_offset: 1, active_users: 1 },
    { segment: "any", period: "week", cohort_key: "2026-11-02", period_offset: 0, active_users: 1 },
    { segment: "any", period: "week", cohort_key: "2026-11-02", period_offset: 2, active_users: 1 },
    { segment: "any", period: "week", cohort_key: "2026-11-02", period_offset: 4, active_users: 1 },
    { segment: "core", period: "month", cohort_key: "2026-11", period_offset: 0, active_users: 1 },
    { segment: "core", period: "month", cohort_key: "2026-11", period_offset: 1, active_users: 1 },
    { segment: "core", period: "week", cohort_key: "2026-11-02", period_offset: 0, active_users: 1 },
    { segment: "core", period: "week", cohort_key: "2026-11-02", period_offset: 2, active_users: 1 },
    { segment: "core", period: "week", cohort_key: "2026-11-02", period_offset: 4, active_users: 1 },
  ]);

  // Verify independent core cohort day anchor when core occurs in a later week
  const u2 = makeHash("bbbb2222");
  applyCohortActivity(sql, u2, "2026-11-02", { includeAny: true, includeCore: false });
  applyCohortActivity(sql, u2, "2026-11-16", { includeAny: true, includeCore: true });
  const u2Row = sql
    .exec("SELECT cohort_day, core_cohort_day FROM metric_user_cohort WHERE uid_hash = ?", u2)
    .toArray()[0];
  assert.equal(u2Row.cohort_day, "2026-11-02");
  assert.equal(u2Row.core_cohort_day, "2026-11-16");
});

test("3. recordMetricsBatch deduplicates per (uidHash, segment) after filtering error/blocked/quota_exceeded", () => {
  const { sql, transactionSync } = createSqliteTestHarness();
  ensureMetricsSchema({ sql, transactionSync });
  const now = Date.UTC(2026, 11, 7, 12, 0, 0);
  const u1 = makeHash("1111aaaa");
  const u2 = makeHash("2222bbbb");
  const u3 = makeHash("3333cccc");

  // Mixed batch for u1: [app_opened (any), space_created (core)] -> both any=1 and core=1
  // Mixed batch for u2: [scrap_ingest error, archive_ask ok] -> ok passes after error
  // u3: quota_exceeded only -> totals + user_daily recorded, cohort NOT touched
  recordMetricsBatch({
    sql,
    now,
    rawEvents: [
      { eventName: "app_opened", subKey: "", outcome: "ok", latencyMs: 0, uidHash: u1, plan: "free" },
      { eventName: "space_created", subKey: "teal", outcome: "ok", latencyMs: 0, uidHash: u1, plan: "free" },
      { eventName: "scrap_ingest", subKey: "url", outcome: "error", latencyMs: 500, uidHash: u2, plan: "free" },
      { eventName: "archive_ask", subKey: "all", outcome: "ok", latencyMs: 300, uidHash: u2, plan: "free" },
      { eventName: "quota_exceeded", subKey: "ask", outcome: "blocked", latencyMs: 0, uidHash: u3, plan: "free" },
    ],
  });

  const weekCounts = sql
    .exec(
      "SELECT segment, active_users FROM metric_cohort_retention WHERE period = 'week' ORDER BY segment"
    )
    .toArray();
  assert.deepEqual(weekCounts, [
    { segment: "any", active_users: 2 },
    { segment: "core", active_users: 2 },
  ]);

  const u3Cohort = sql
    .exec("SELECT * FROM metric_user_cohort WHERE uid_hash = ?", u3)
    .toArray();
  assert.equal(u3Cohort.length, 0);
});

test("4. Backfill idempotency, v1->v2 migration, empty user_daily, SPEC-1 admin filter, Branch B retry recovery, and concurrency coalescing", async () => {
  // 4a. v1 schema migration + Branch B retry recovery (D-0 core pre-written before lookup succeeds)
  {
    const { db, sql, transactionSync } = createSqliteTestHarness();
    db.exec(`
      CREATE TABLE policy_config (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE metric_daily_totals (day_key TEXT NOT NULL, event_name TEXT NOT NULL, sub_key TEXT NOT NULL DEFAULT '', outcome TEXT NOT NULL DEFAULT 'ok', count INTEGER NOT NULL DEFAULT 0, total_latency_ms INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day_key, event_name, sub_key, outcome));
      CREATE TABLE metric_user_daily (day_key TEXT NOT NULL, uid_hash TEXT NOT NULL, event_name TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free', count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day_key, uid_hash, event_name));
      CREATE TABLE metric_user_cohort (uid_hash TEXT PRIMARY KEY, cohort_day TEXT NOT NULL, last_seen_day TEXT NOT NULL, last_week_offset INTEGER NOT NULL DEFAULT -1, last_month_offset INTEGER NOT NULL DEFAULT -1);
      CREATE TABLE metric_cohort_retention (period TEXT NOT NULL, cohort_key TEXT NOT NULL, period_offset INTEGER NOT NULL, active_users INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (period, cohort_key, period_offset));
    `);

    const userHash = makeHash("aaaa5555");
    const adminHash = makeHash("aaaa9999");

    // Pre-existing v1 cohort row older than oldestUserDailyDay (triggers Branch B)
    db.prepare(
      "INSERT INTO metric_user_cohort (uid_hash, cohort_day, last_seen_day, last_week_offset, last_month_offset) VALUES (?, '2026-09-01', '2026-10-15', 6, 1)"
    ).run(userHash);
    db.prepare(
      "INSERT INTO metric_cohort_retention (period, cohort_key, period_offset, active_users) VALUES ('week', '2026-08-31', 0, 1), ('week', '2026-08-31', 6, 1)"
    ).run();

    // Recent metric_user_daily rows: D-50 core event + admin historical event + quota_exceeded
    db.prepare(
      "INSERT INTO metric_user_daily (day_key, uid_hash, event_name, plan, count) VALUES ('2026-10-20', ?, 'scrap_ingest', 'free', 1), ('2026-10-20', ?, 'scrap_ingest', 'free', 1), ('2026-10-20', ?, 'quota_exceeded', 'free', 1)"
    ).run(userHash, adminHash, userHash);

    ensureMetricsSchema({ sql, transactionSync });

    // Simulate failed policy:global lookup -> request proceeds to recordMetricsBatch for D-0 core event!
    const nowD0 = Date.UTC(2026, 11, 15, 12, 0, 0);
    recordMetricsBatch({
      sql,
      now: nowD0,
      rawEvents: [
        { eventName: "space_created", subKey: "teal", outcome: "ok", latencyMs: 0, uidHash: userHash, plan: "free" },
      ],
    });
    const corruptedBeforeRetry = sql
      .exec("SELECT core_cohort_day FROM metric_user_cohort WHERE uid_hash = ?", userHash)
      .toArray()[0];
    assert.equal(corruptedBeforeRetry.core_cohort_day, "2026-12-15");

    // Now policy:global lookup succeeds and Branch B backfill runs
    const res1 = runCohortsBackfillTx({
      sql,
      transactionSync,
      adminUidHashes: new Set([adminHash]),
      now: nowD0,
    });
    assert.equal(res1.ran, true);
    assert.equal(res1.branch, "branch_b");

    // Verify D-50 restored as core_cohort_day and D-50 -> D-0 retention preserved!
    const fixedRow = sql
      .exec("SELECT core_cohort_day, last_core_week_offset FROM metric_user_cohort WHERE uid_hash = ?", userHash)
      .toArray()[0];
    assert.equal(fixedRow.core_cohort_day, "2026-10-20");
    assert.equal(fixedRow.last_core_week_offset, 8);

    // Admin must NOT appear in core retention
    const adminRow = sql
      .exec("SELECT * FROM metric_user_cohort WHERE uid_hash = ?", adminHash)
      .toArray();
    assert.equal(adminRow.length, 0);

    // Clear user tables (e.g. 400d pruning or wipe) -> backfill MUST NOT re-run
    sql.exec("DELETE FROM metric_user_cohort");
    const res2 = runCohortsBackfillTx({ sql, transactionSync, adminUidHashes: new Set(), now: nowD0 });
    assert.equal(res2.ran, false);
    assert.equal(res2.alreadyDone, true);
  }

  // 4b. Empty metric_user_daily preserves existing cohort tables
  {
    const { sql, transactionSync } = createSqliteTestHarness();
    ensureMetricsSchema({ sql, transactionSync });
    applyCohortActivity(sql, makeHash("keep1111"), "2026-08-01", { includeAny: true, includeCore: true });
    const res = runCohortsBackfillTx({ sql, transactionSync, adminUidHashes: new Set() });
    assert.equal(res.branch, "empty_user_daily");
    const cnt = sql.exec("SELECT COUNT(*) AS cnt FROM metric_user_cohort").toArray()[0].cnt;
    assert.equal(cnt, 1);
  }

  // 4c. Branch B missing row core-only insert does NOT bump 'any'
  {
    const { sql, transactionSync } = createSqliteTestHarness();
    ensureMetricsSchema({ sql, transactionSync });
    const oldUser = makeHash("a1d00001");
    const missingCoreUser = makeHash("b1550002");
    sql.exec(
      "INSERT INTO metric_user_cohort (uid_hash, cohort_day, last_seen_day, last_week_offset, last_month_offset) VALUES (?, '2026-08-01', '2026-08-01', 0, 0)",
      oldUser
    );
    sql.exec(
      "INSERT INTO metric_cohort_retention (segment, period, cohort_key, period_offset, active_users) VALUES ('any', 'week', '2026-07-27', 0, 1)"
    );
    sql.exec(
      "INSERT INTO metric_user_daily (day_key, uid_hash, event_name, plan, count) VALUES ('2026-11-10', ?, 'space_created', 'free', 1)",
      missingCoreUser
    );
    const res = runCohortsBackfillTx({ sql, transactionSync });
    assert.equal(res.branch, "branch_b");
    const anyForMissing = sql
      .exec("SELECT * FROM metric_cohort_retention WHERE segment = 'any' AND cohort_key = '2026-11-09'")
      .toArray();
    const coreForMissing = sql
      .exec("SELECT active_users FROM metric_cohort_retention WHERE segment = 'core' AND period = 'week' AND cohort_key = '2026-11-09'")
      .toArray();
    assert.equal(anyForMissing.length, 0);
    assert.equal(coreForMissing[0]?.active_users, 1);
  }

  // 4d. Concurrent caller coalescing simulation (1 policy lookup, 1 backfill)
  {
    let lookupCalls = 0;
    let promise = null;
    let done = false;
    const ensureCoalesced = async () => {
      if (done) return;
      if (promise) return promise;
      promise = (async () => {
        lookupCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        done = true;
      })().finally(() => {
        promise = null;
      });
      return promise;
    };
    await Promise.all([ensureCoalesced(), ensureCoalesced(), ensureCoalesced()]);
    assert.equal(lookupCalls, 1);
  }

  // 4e. lookupDirectoryUidsByEmails case-insensitive lookup & empty array early return
  {
    const { db, sql } = createSqliteTestHarness();
    db.exec(
      "CREATE TABLE user_directory (uid TEXT PRIMARY KEY, email TEXT NOT NULL DEFAULT '', plan TEXT NOT NULL DEFAULT 'free', last_seen_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0);"
    );
    db.prepare("INSERT INTO user_directory (uid, email) VALUES (?, ?), (?, ?)").run(
      "uid-admin-1",
      "Founder@Example.com",
      "uid-user-2",
      "other@example.com"
    );
    assert.deepEqual(lookupDirectoryUidsByEmails(sql, []), []);
    assert.deepEqual(lookupDirectoryUidsByEmails(sql, ["  founder@example.com "]), ["uid-admin-1"]);
  }
});

test("5. 90d/400d pruning deletes old per-user rows while keeping totals and cohort retention forever", () => {
  const { sql, transactionSync } = createSqliteTestHarness();
  ensureMetricsSchema({ sql, transactionSync });
  const now = Date.UTC(2027, 6, 1, 0, 0, 0); // 2027-07-01
  const oldUser = makeHash("01d99999");
  const recentUser = makeHash("00e11111");

  const day405Ago = getUtcDateOffsetKey(now, 405);
  const day95Ago = getUtcDateOffsetKey(now, 95);
  const day10Ago = getUtcDateOffsetKey(now, 10);

  sql.exec(
    "INSERT INTO metric_daily_totals (day_key, event_name, sub_key, outcome, count, total_latency_ms, updated_at) VALUES (?, 'scrap_ingest', 'url', 'ok', 5, 1000, ?)",
    day405Ago,
    now - 405 * DAY_MS
  );
  sql.exec(
    "INSERT INTO metric_user_daily (day_key, uid_hash, event_name, plan, count) VALUES (?, ?, 'scrap_ingest', 'free', 1), (?, ?, 'scrap_ingest', 'free', 1)",
    day95Ago,
    oldUser,
    day10Ago,
    recentUser
  );
  applyCohortActivity(sql, oldUser, day405Ago, { includeAny: true, includeCore: true });
  applyCohortActivity(sql, recentUser, day10Ago, { includeAny: true, includeCore: true });

  pruneExpiredMetrics(sql, now);

  assert.equal(sql.exec("SELECT COUNT(*) AS c FROM metric_daily_totals").toArray()[0].c, 1);
  assert.equal(sql.exec("SELECT COUNT(*) AS c FROM metric_cohort_retention").toArray()[0].c > 0, true);
  assert.equal(
    sql.exec("SELECT uid_hash FROM metric_user_daily").toArray().map((r) => r.uid_hash).join(","),
    recentUser
  );
  assert.equal(
    sql.exec("SELECT uid_hash FROM metric_user_cohort").toArray().map((r) => r.uid_hash).join(","),
    recentUser
  );
});

test("6. wipeUserMetrics deletes user rows from both tables while preserving anonymous aggregates", () => {
  const { sql, transactionSync } = createSqliteTestHarness();
  ensureMetricsSchema({ sql, transactionSync });
  const now = Date.UTC(2026, 11, 15, 0, 0, 0);
  const u1 = makeHash("cafe1111");

  recordMetricsBatch({
    sql,
    now,
    rawEvents: [{ eventName: "space_created", subKey: "", outcome: "ok", latencyMs: 0, uidHash: u1, plan: "free" }],
  });

  assert.equal(wipeUserMetrics(sql, u1), true);
  assert.equal(sql.exec("SELECT COUNT(*) AS c FROM metric_user_daily WHERE uid_hash = ?", u1).toArray()[0].c, 0);
  assert.equal(sql.exec("SELECT COUNT(*) AS c FROM metric_user_cohort WHERE uid_hash = ?", u1).toArray()[0].c, 0);
  assert.equal(sql.exec("SELECT COUNT(*) AS c FROM metric_daily_totals").toArray()[0].c, 1);
  assert.equal(sql.exec("SELECT COUNT(*) AS c FROM metric_cohort_retention").toArray()[0].c, 4);
});

test("7. Admin exclusion gate, dispatchMetricEvents, and PII log redaction", async () => {
  const env = { ADMIN_EMAILS: "Founder@Example.com, ops@example.com", METRICS_HASH_SALT: "test-salt" };
  assert.equal(isAdminUser({ ok: true, emailVerified: true, email: "founder@example.com" }, env), true);
  assert.equal(isAdminUser({ ok: true, emailVerified: false, email: "founder@example.com" }, env), false);
  assert.equal(isAdminUser({ ok: true, emailVerified: true, email: "user@example.com" }, env), false);

  // Invalid payload must return 400 EVEN for admin
  const invalidAdminGate = await evaluateTelemetryEventsGate({
    body: { events: [{ name: "not_allowed_event" }] },
    authResult: { ok: true, emailVerified: true, email: "founder@example.com", uid: "admin-1" },
    env,
    checkIpRate: async () => ({ allowed: true }),
  });
  assert.equal(invalidAdminGate.status, 400);

  // Rate limit must run BEFORE ignoredAdmin short-circuit
  const rateLimitedAdminGate = await evaluateTelemetryEventsGate({
    body: { events: [{ name: "app_opened" }] },
    authResult: { ok: true, emailVerified: true, email: "founder@example.com", uid: "admin-1" },
    env,
    checkIpRate: async () => ({ allowed: false, retryAfterSeconds: 42 }),
  });
  assert.equal(rateLimitedAdminGate.status, 429);

  // Valid admin event short-circuits with ignoredAdmin: true
  const validAdminGate = await evaluateTelemetryEventsGate({
    body: { events: [{ name: "app_opened" }] },
    authResult: { ok: true, emailVerified: true, email: "founder@example.com", uid: "admin-1" },
    env,
    checkIpRate: async () => ({ allowed: true }),
  });
  assert.equal(validAdminGate.status, 202);
  assert.equal(validAdminGate.ignoredAdmin, true);

  // dispatchMetricEvents skips DO fetch when isAdmin=true, logs error on DO 500 when not admin
  let fetchCount = 0;
  const capturedErrors = [];
  const fakeEnv = {
    METRICS_HASH_SALT: "test-salt",
    QUOTA_GUARD: {},
  };
  const getQuotaStub = () => ({
    fetch: async () => {
      fetchCount += 1;
      return new Response("err", { status: 503 });
    },
  });
  const fakeLogger = {
    log: () => {},
    warn: () => {},
    error: (msg) => capturedErrors.push(JSON.parse(msg)),
  };

  await dispatchMetricEvents(
    fakeEnv,
    null,
    [{ eventName: "scrap_ingest", subKey: "url", outcome: "ok", latencyMs: 100, uid: "admin-1", plan: "free" }],
    { isAdmin: true, getQuotaStub, logger: fakeLogger }
  );
  assert.equal(fetchCount, 0);

  await dispatchMetricEvents(
    fakeEnv,
    null,
    [{ eventName: "scrap_ingest", subKey: "url", outcome: "ok", latencyMs: 100, uid: "user-1", plan: "free" }],
    { isAdmin: false, getQuotaStub, logger: fakeLogger }
  );
  assert.equal(fetchCount, 1);
  assert.equal(capturedErrors.length, 1);
  assert.equal(capturedErrors[0].type, "metric_write_error");
  assert.equal(capturedErrors[0].status, 503);

  // redactLogText strips URLs, emails, and caps at 200 chars
  const redacted = redactLogText(
    "Failed fetching https://secret.example.com/path?token=abc for user alice@example.com " + "x".repeat(250),
    200
  );
  assert.equal(redacted.includes("https://"), false);
  assert.equal(redacted.includes("alice@example.com"), false);
  assert.equal(redacted.includes("[URL]"), true);
  assert.equal(redacted.includes("[EMAIL]"), true);
  assert.equal(redacted.length <= 200, true);

  const logs = [];
  logWorkerEvent(
    "error",
    "ingest_error",
    { url: "https://do-not-log.example.com", email: "a@b.com", message: "failed https://x.test/1" },
    { error: (s) => logs.push(JSON.parse(s)) }
  );
  assert.equal(logs[0].url, undefined);
  assert.equal(logs[0].email, undefined);
  assert.equal(logs[0].message, "failed [URL]");

  const h1 = await hashMetricUid("uid-123", env);
  assert.equal(h1.length, 32);
});

test("8. buildMetricsSummary handles 6 ranges, empty DB, weekly rollup, full-scan WAU, weighted avgs, and 3 alerts", () => {
  assert.equal(parseMetricsDaysParam("all"), "all");
  assert.equal(parseMetricsDaysParam("90"), 90);
  assert.equal(parseMetricsDaysParam("365"), 365);
  assert.equal(parseMetricsDaysParam("999"), 14);

  // 8a. Empty DB with days=all & no salt -> only SALT_FALLBACK, no NO_RECENT_EVENTS false alarm
  {
    const { sql, transactionSync } = createSqliteTestHarness();
    ensureMetricsSchema({ sql, transactionSync });
    const now = Date.UTC(2026, 11, 15, 12, 0, 0);
    const emptySummary = buildMetricsSummary({ sql, daysParam: "all", now, saltConfigured: false });
    assert.equal(emptySummary.days, "all");
    assert.equal(emptySummary.perUserWindowLimited, false);
    assert.equal(emptySummary.seriesGranularity, "day");
    assert.deepEqual(emptySummary.dailySeries, []);
    assert.equal(emptySummary.health.lastEventAt, null);
    assert.deepEqual(
      emptySummary.health.alerts.map((a) => a.code),
      ["SALT_FALLBACK"]
    );
  }

  // 8b. Populated DB: >90d weekly rollup, 20-week-old cohort WAU inclusion, weighted avg, HIGH_ERROR_RATE & NO_RECENT_EVENTS
  {
    const { sql, transactionSync } = createSqliteTestHarness();
    ensureMetricsSchema({ sql, transactionSync });
    const now = Date.UTC(2026, 11, 15, 12, 0, 0); // Tue 2026-12-15 (week 2026-12-14)
    const oldDay = getUtcDateOffsetKey(now, 140); // 20 weeks ago (2026-07-28, week 2026-07-27)
    const w2Ago = getUtcDateOffsetKey(now, 14); // 2026-12-01 (week 2026-11-30)
    const w1Ago = getUtcDateOffsetKey(now, 7); // 2026-12-08 (week 2026-12-07)
    const uOld = makeHash("01d20001");
    const uRecent1 = makeHash("aec00001");
    const uRecent2 = makeHash("aec00002");

    // 20-week-old cohort user returns in current week -> WAU must count them even though cohort > 16w old
    applyCohortActivity(sql, uOld, oldDay, { includeAny: true, includeCore: true });
    applyCohortActivity(sql, uOld, "2026-12-15", { includeAny: true, includeCore: true });

    // Recent completed cohort (w2Ago: 2 users, 1 returns in w1Ago)
    applyCohortActivity(sql, uRecent1, w2Ago, { includeAny: true, includeCore: true });
    applyCohortActivity(sql, uRecent2, w2Ago, { includeAny: true, includeCore: false });
    applyCohortActivity(sql, uRecent1, w1Ago, { includeAny: true, includeCore: true });

    // Daily totals: oldDay + 3 days ago with errors (10 ok, 2 error, 5 skip_ai -> errorRate = 2/12 = 16.7%, skip_ai excluded!)
    const day3Ago = getUtcDateOffsetKey(now, 3);
    sql.exec(
      `INSERT INTO metric_daily_totals (day_key, event_name, sub_key, outcome, count, total_latency_ms, updated_at) VALUES
       (?, 'scrap_ingest', 'url', 'ok', 2, 400, ?),
       (?, 'scrap_ingest', 'url', 'ok', 10, 2000, ?),
       (?, 'scrap_ingest', 'url', 'error', 2, 100, ?),
       (?, 'scrap_ingest', 'url', 'skip_ai', 5, 100, ?)`,
      oldDay,
      now - 140 * DAY_MS,
      day3Ago,
      now - 3 * DAY_MS,
      day3Ago,
      now - 3 * DAY_MS,
      day3Ago,
      now - 3 * DAY_MS
    );

    // No events in last 2 UTC days -> triggers NO_RECENT_EVENTS
    const summaryAll = buildMetricsSummary({ sql, daysParam: "all", now, saltConfigured: true });
    assert.equal(summaryAll.days, "all");
    assert.equal(summaryAll.perUserWindowLimited, true);
    assert.equal(summaryAll.seriesGranularity, "week");
    assert.equal(summaryAll.overview.aiAttemptCalls, 14);
    assert.equal(summaryAll.overview.aiErrorCalls, 2);
    assert.equal(summaryAll.overview.errorRatePct, 14.3);
    assert.equal(summaryAll.dailySeries[0].activeUsers, null);
    assert.equal(summaryAll.dailySeries.length >= 20, true);

    const currentWauEntry = summaryAll.cohorts.periodActiveSeries.weekly.at(-1);
    assert.equal(currentWauEntry.periodKey, "2026-12-14");
    assert.equal(currentWauEntry.isIncomplete, true);
    assert.equal(currentWauEntry.anyActive, 1, "20-week-old retained user must be counted in WAU");
    assert.equal(currentWauEntry.coreActive, 1);

    // Weighted W1 avg across both returned cohorts: (0/1 + 1/2) = 1/3 = 33.3%; uOld (20w old) completed W4/W12 with 0 -> 0
    assert.equal(summaryAll.cohorts.summary.any.w1Avg, 33.3);
    assert.equal(summaryAll.cohorts.summary.any.w4Avg, 0);
    assert.equal(summaryAll.cohorts.summary.any.w12Avg, 0);

    // Alerts: NO_RECENT_EVENTS present, HIGH_ERROR_RATE absent because recent 2-day attempt calls = 0 (< 10)
    assert.deepEqual(
      summaryAll.health.alerts.map((a) => a.code),
      ["NO_RECENT_EVENTS"]
    );
    assert.equal(summaryAll.health.lastEventAt, new Date(now - 3 * DAY_MS).toISOString());

    const retStat = summaryAll.storageStats.find((s) => s.table === "metric_cohort_retention");
    assert.equal(retStat.oldestKey, "2026-07-27");
    assert.equal(retStat.oldestMonthKey, "2026-07");

    // Add 10 ok + 2 error TODAY -> HIGH_ERROR_RATE triggers (2/12 = 16.7% > 5%, >= 10 attempts)
    const todayKey = getUtcDateOffsetKey(now, 0);
    sql.exec(
      `INSERT INTO metric_daily_totals (day_key, event_name, sub_key, outcome, count, total_latency_ms, updated_at) VALUES
       (?, 'archive_ask', 'all', 'ok', 10, 5000, ?),
       (?, 'archive_ask', 'all', 'error', 2, 1000, ?)`,
      todayKey,
      now,
      todayKey,
      now
    );
    const summary30 = buildMetricsSummary({ sql, daysParam: 30, now, saltConfigured: true });
    assert.equal(summary30.perUserWindowLimited, false);
    assert.equal(summary30.seriesGranularity, "day");
    assert.deepEqual(
      summary30.health.alerts.map((a) => a.code),
      ["HIGH_ERROR_RATE"]
    );
  }

  // 8c. Incomplete cohort offsets return null for w4Avg/w12Avg
  {
    const { sql, transactionSync } = createSqliteTestHarness();
    ensureMetricsSchema({ sql, transactionSync });
    const now = Date.UTC(2026, 11, 15, 12, 0, 0);
    applyCohortActivity(sql, makeHash("11112222"), getUtcDateOffsetKey(now, 7), {
      includeAny: true,
      includeCore: true,
    });
    const recentOnly = buildMetricsSummary({ sql, daysParam: 14, now, saltConfigured: true });
    assert.equal(recentOnly.cohorts.summary.any.w1Avg, null);
    assert.equal(recentOnly.cohorts.summary.any.w4Avg, null);
    assert.equal(recentOnly.cohorts.summary.any.w12Avg, null);
  }
});

test("9. signup -> first save is counted once per user on the signup day, in any arrival order", () => {
  const { sql, transactionSync } = createSqliteTestHarness();
  ensureMetricsSchema({ sql, transactionSync });
  const signupTime = Date.UTC(2026, 11, 7, 12, 0, 0);
  const record = (hash, eventName, offsetMs, outcome = "ok") =>
    recordMetricsBatch({
      sql,
      now: signupTime + offsetMs,
      rawEvents: [{ eventName, outcome, uidHash: makeHash(hash) }],
    });
  const HOUR = 60 * 60 * 1000;

  // 첫날 저장. 재시도로 온 중복 가입, 실패한 저장, 두 번째 저장은 세지 않습니다.
  record("a1", "signup_completed", 0);
  record("a1", "signup_completed", 1000);
  record("a1", "scrap_ingest", HOUR, "error");
  record("a1", "scrap_ingest", 23 * HOUR, "skip_ai");
  record("a1", "scrap_ingest", 3 * DAY_MS);
  // 저장 기록이 가입 기록보다 먼저 도착
  record("b2", "scrap_added_manual", 0);
  record("b2", "signup_completed", 1000);
  // 3일 뒤, 8일 뒤, 저장 없음
  record("c3", "signup_completed", 0);
  record("c3", "scrap_ingest", 3 * DAY_MS);
  record("d4", "signup_completed", 0);
  record("d4", "scrap_ingest", 8 * DAY_MS);
  record("e5", "signup_completed", 0);
  // 지표 도입 전 가입자는 가입 기록이 없으므로 제외
  record("f6", "scrap_ingest", 0);

  const now = signupTime + 8 * DAY_MS;
  const expected = { signups: 5, firstSaves: { d0: 2, d1_6: 1, d7_plus: 1 }, firstDayRatePct: 40 };
  assert.deepEqual(buildMetricsSummary({ sql, daysParam: 14, now }).activation, expected);
  // 첫 저장은 가입한 날에 더하므로, 가입일이 빠진 기간에는 나타나지 않습니다.
  assert.deepEqual(buildMetricsSummary({ sql, daysParam: 7, now }).activation, {
    signups: 0,
    firstSaves: { d0: 0, d1_6: 0, d7_plus: 0 },
    firstDayRatePct: null,
  });

  wipeUserMetrics(sql, makeHash("a1"));
  assert.deepEqual(buildMetricsSummary({ sql, daysParam: 14, now }).activation, expected);
});

test("10. activation columns are added to an existing cohort table without losing rows", () => {
  const { sql, transactionSync } = createSqliteTestHarness();
  ensureMetricsSchema({ sql, transactionSync });
  sql.exec("ALTER TABLE metric_user_cohort DROP COLUMN signup_at");
  sql.exec("ALTER TABLE metric_user_cohort DROP COLUMN first_save_at");
  applyCohortActivity(sql, makeHash("a1"), "2026-12-07");
  ensureMetricsSchema({ sql, transactionSync });
  assert.deepEqual(sql.exec("SELECT signup_at, first_save_at FROM metric_user_cohort").toArray(), [
    { signup_at: 0, first_save_at: 0 },
  ]);
});
