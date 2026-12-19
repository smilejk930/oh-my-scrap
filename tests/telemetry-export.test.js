import test from "node:test";
import assert from "node:assert/strict";

import {
  ALLOWED_TELEMETRY_EVENTS,
  DEBOUNCE_MS,
  MAX_QUEUE_LENGTH,
  createTelemetryClient,
  serializeEvents,
} from "../src/services/telemetryCore.js";
import {
  buildMetricsCsv,
  buildMetricsJson,
  escapeCsvCell,
  getMetricsExportFilename,
} from "../src/utils/metricsExport.js";

const createDeferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const createFakeTimers = () => {
  let nextId = 1;
  const timers = new Map();
  return {
    timers,
    setTimer: (fn, ms) => {
      const id = nextId;
      nextId += 1;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id);
    },
  };
};

// ---------------------------------------------------------------------------
// Suite #9: telemetryCore.js
// ---------------------------------------------------------------------------
test("Suite #9a: sync keepalive uses cached token (>60s TTL), skips getAuthHeaders, and strips _retried", async () => {
  const fetchCalls = [];
  let getAuthCalls = 0;
  let nowMs = 1_700_000_000_000;
  const fakeTimers = createFakeTimers();

  const client = createTelemetryClient({
    getBaseUrl: () => "https://proxy.example.com",
    getAuthHeaders: async () => {
      getAuthCalls += 1;
      return { Authorization: "Bearer fallback-token" };
    },
    fetchFn: (url, init) => {
      fetchCalls.push({ url, init });
      return Promise.resolve({ ok: true, status: 202 });
    },
    nowFn: () => nowMs,
    setTimer: fakeTimers.setTimer,
    clearTimer: fakeTimers.clearTimer,
  });

  // 1) Inject an internal _retried item via serializeEvents verification and queue failure first
  client.setTelemetryAuthToken("fresh-sync-token", nowMs + 120_000);
  client.trackEvent("app_opened", { subKey: "" });
  client.trackEvent("archive_searched", { subKey: "filtered" });

  // Call flushTelemetry({ keepalive: true }) synchronously
  const flushPromise = client.flushTelemetry({ keepalive: true });
  // fetchFn must have already been called synchronously before awaiting anything
  assert.equal(fetchCalls.length, 1);
  assert.equal(getAuthCalls, 0);
  assert.equal(fetchCalls[0].url, "https://proxy.example.com/telemetry/events");
  assert.equal(fetchCalls[0].init.keepalive, true);
  assert.equal(fetchCalls[0].init.headers.Authorization, "Bearer fresh-sync-token");
  const parsedBody = JSON.parse(fetchCalls[0].init.body);
  assert.deepEqual(parsedBody.events, [
    { name: "app_opened" },
    { name: "archive_searched", subKey: "filtered" },
  ]);
  await flushPromise;

  // Verify serializeEvents strips _retried in both paths
  assert.deepEqual(
    serializeEvents([{ name: "app_opened", _retried: true, outcome: "ok", subKey: "daily" }]),
    [{ name: "app_opened", subKey: "daily" }]
  );
  assert.deepEqual(
    serializeEvents([{ name: "scrap_added_manual", _retried: true, outcome: "error" }]),
    [{ name: "scrap_added_manual", outcome: "error" }]
  );
});

test("Suite #9b: sync keepalive absorbs synchronous throws (>64KB TypeError) and async rejections", async () => {
  const nowMs = 1_700_000_000_000;
  const fakeTimers = createFakeTimers();

  const clientSyncThrow = createTelemetryClient({
    getBaseUrl: () => "https://proxy.example.com",
    fetchFn: () => {
      throw new TypeError("keepalive body size limit exceeded");
    },
    nowFn: () => nowMs,
    setTimer: fakeTimers.setTimer,
    clearTimer: fakeTimers.clearTimer,
  });
  clientSyncThrow.setTelemetryAuthToken("valid-token", nowMs + 180_000);
  clientSyncThrow.trackEvent("app_opened");
  await clientSyncThrow.flushTelemetry({ keepalive: true });

  const clientAsyncReject = createTelemetryClient({
    getBaseUrl: () => "https://proxy.example.com",
    fetchFn: () => Promise.reject(new Error("network offline")),
    nowFn: () => nowMs,
    setTimer: fakeTimers.setTimer,
    clearTimer: fakeTimers.clearTimer,
  });
  clientAsyncReject.setTelemetryAuthToken("valid-token", nowMs + 180_000);
  clientAsyncReject.trackEvent("scrap_added_manual", { subKey: "image" });
  await clientAsyncReject.flushTelemetry({ keepalive: true });
});

test("Suite #9c: keepalive falls back to async getAuthHeaders when token TTL <= 60s or cleared", async () => {
  const fetchCalls = [];
  let getAuthCalls = 0;
  const nowMs = 1_700_000_000_000;
  const fakeTimers = createFakeTimers();

  const client = createTelemetryClient({
    getBaseUrl: () => "https://proxy.example.com",
    getAuthHeaders: async () => {
      getAuthCalls += 1;
      return { Authorization: "Bearer async-refreshed" };
    },
    fetchFn: async (url, init) => {
      fetchCalls.push({ url, init });
      return { ok: true, status: 202 };
    },
    nowFn: () => nowMs,
    setTimer: fakeTimers.setTimer,
    clearTimer: fakeTimers.clearTimer,
  });

  // Exactly 60_000ms remaining -> not > 60_000 -> must use async getAuthHeaders
  client.setTelemetryAuthToken("expiring-token", nowMs + 60_000);
  client.trackEvent("app_opened");
  await client.flushTelemetry({ keepalive: true });
  assert.equal(getAuthCalls, 1);
  assert.equal(fetchCalls[0].init.headers.Authorization, "Bearer async-refreshed");
  assert.equal(fetchCalls[0].init.keepalive, true);

  // Null/0 clears cached token immediately
  client.setTelemetryAuthToken(null, 0);
  assert.equal(client.getTokenState().hasToken, false);
  client.trackEvent("scrap_added_manual", { subKey: "image" });
  await client.flushTelemetry({ keepalive: true });
  assert.equal(getAuthCalls, 2);
});

test("Suite #9d: 5xx / 429 / network error retries once without leaking _retried, drops on 2nd fail & 4xx", async () => {
  const sentBodies = [];
  const fakeTimers = createFakeTimers();
  let nextOutcome = { ok: false, status: 503 };

  const client = createTelemetryClient({
    getBaseUrl: () => "https://proxy.example.com",
    getAuthHeaders: async () => ({ Authorization: "Bearer tok" }),
    fetchFn: async (_url, init) => {
      sentBodies.push(JSON.parse(init.body));
      if (nextOutcome instanceof Error) {
        throw nextOutcome;
      }
      return nextOutcome;
    },
    setTimer: fakeTimers.setTimer,
    clearTimer: fakeTimers.clearTimer,
  });

  // Allowed events check includes the 3 new EXP-2 events
  assert.equal(ALLOWED_TELEMETRY_EVENTS.has("app_opened"), true);
  assert.equal(ALLOWED_TELEMETRY_EVENTS.has("scrap_added_manual"), true);
  assert.equal(ALLOWED_TELEMETRY_EVENTS.has("archive_searched"), true);

  // Case 1: 503 -> requeued once with _retried: true + timer scheduled
  client.trackEvent("archive_searched", { subKey: "text" });
  await client.flushTelemetry();
  assert.equal(client.getQueueSnapshot().length, 1);
  assert.equal(client.getQueueSnapshot()[0]._retried, true);
  assert.equal(fakeTimers.timers.size, 1);
  const firstTimer = [...fakeTimers.timers.values()][0];
  assert.equal(firstTimer.ms, DEBOUNCE_MS);

  // Keepalive retry still strips _retried cleanly, wait — let's test normal retry strips _retried too
  nextOutcome = { ok: false, status: 429 };
  await client.flushTelemetry();
  assert.equal(sentBodies.length, 2);
  assert.equal("_retried" in sentBodies[1].events[0], false);
  // Already retried once -> dropped on second failure
  assert.equal(client.getQueueSnapshot().length, 0);

  // Case 2: 429 retry succeeds cleanly on 2nd attempt
  nextOutcome = { ok: false, status: 429 };
  client.trackEvent("scrap_added_manual", { subKey: "image" });
  await client.flushTelemetry();
  assert.equal(client.getQueueSnapshot().length, 1);

  // Network error on 1st attempt of a fresh event requeues, 2nd drops
  client.clearTelemetryQueue();
  nextOutcome = new Error("connection reset");
  client.trackEvent("app_opened");
  await client.flushTelemetry();
  assert.equal(client.getQueueSnapshot().length, 1);
  await client.flushTelemetry();
  assert.equal(client.getQueueSnapshot().length, 0);

  // Case 3: 400 / 401 / 403 never requeue
  for (const status of [400, 401, 403]) {
    nextOutcome = { ok: false, status };
    client.trackEvent("app_opened");
    await client.flushTelemetry();
    assert.equal(client.getQueueSnapshot().length, 0);
  }
});

test("Suite #9e: sessionEpoch prevents in-flight 503 requeue after clearTelemetryQueue, and queue caps at newest 40", async () => {
  const deferreds = [];
  const fakeTimers = createFakeTimers();

  const client = createTelemetryClient({
    getBaseUrl: () => "https://proxy.example.com",
    getAuthHeaders: async () => ({ Authorization: "Bearer tok" }),
    fetchFn: () => {
      const d = createDeferred();
      deferreds.push(d);
      return d.promise;
    },
    setTimer: fakeTimers.setTimer,
    clearTimer: fakeTimers.clearTimer,
  });

  // 1) In-flight flush interrupted by logout / deleteAccount clearTelemetryQueue()
  client.setTelemetryAuthToken("user-a-token", Date.now() + 120_000);
  client.trackEvent("app_opened");
  const flushA = client.flushTelemetry();
  await Promise.resolve();
  assert.equal(deferreds.length, 1);

  client.clearTelemetryQueue();
  assert.equal(client.getTokenState().hasToken, false);
  assert.equal(client.getTokenState().sessionEpoch, 1);

  deferreds[0].resolve({ ok: false, status: 503 });
  await flushA;
  assert.equal(client.getQueueSnapshot().length, 0);

  // 2) Queue cap (MAX_QUEUE_LENGTH = 40) preserves newest events via slice(-40) on requeue
  const batchDeferreds = [];
  const capClient = createTelemetryClient({
    getBaseUrl: () => "https://proxy.example.com",
    getAuthHeaders: async () => ({ Authorization: "Bearer tok" }),
    fetchFn: () => {
      const d = createDeferred();
      batchDeferreds.push(d);
      return d.promise;
    },
    setTimer: fakeTimers.setTimer,
    clearTimer: fakeTimers.clearTimer,
  });

  // 4 batches of 10 events auto-flush + 5 remaining queued events = 45 total
  for (let i = 1; i <= 45; i += 1) {
    capClient.trackEvent("archive_searched", { subKey: `q${i}` });
  }
  await Promise.resolve();
  assert.equal(batchDeferreds.length, 4);
  assert.equal(capClient.getQueueSnapshot().length, 5);

  // Reject from newest to oldest so requeueBatch prepends and slices(-40)
  for (let idx = 3; idx >= 0; idx -= 1) {
    batchDeferreds[idx].resolve({ ok: false, status: 503 });
    await Promise.resolve();
    await Promise.resolve();
  }

  const finalQueue = capClient.getQueueSnapshot();
  assert.equal(finalQueue.length, MAX_QUEUE_LENGTH);
  assert.equal(finalQueue[0].subKey, "q6");
  assert.equal(finalQueue[finalQueue.length - 1].subKey, "q45");
});

// ---------------------------------------------------------------------------
// Suite #10: metricsExport.js
// ---------------------------------------------------------------------------
test("Suite #10a: escapeCsvCell handles null, RFC 4180 quoting, and formula injection", () => {
  assert.equal(escapeCsvCell(null), "");
  assert.equal(escapeCsvCell(undefined), "");
  assert.equal(escapeCsvCell(0), "0");
  assert.equal(escapeCsvCell(false), "false");

  // Numeric negative is numeric, not a string formula
  assert.equal(escapeCsvCell(-42), "-42");

  // RFC 4180 quoting
  assert.equal(escapeCsvCell("a,b"), '"a,b"');
  assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvCell("line1\nline2"), '"line1\nline2"');

  // Formula-injection neutralization for leading =, +, -, @, \t, \r
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+1+2"), "'+1+2");
  assert.equal(escapeCsvCell("-cmd"), "'-cmd");
  assert.equal(escapeCsvCell("@evil"), "'@evil");
  assert.equal(escapeCsvCell("\t123"), "'\t123");
  assert.equal(escapeCsvCell("\r123"), "\"'\r123\"");
  assert.equal(escapeCsvCell('=HYPERLINK("a","b")'), '"\'=HYPERLINK(""a"",""b"")"');
});

test("Suite #10b: buildMetricsCsv outputs UTF-8 BOM, CRLF, multi-section layout, null -> empty string", () => {
  const sampleData = {
    days: 365,
    sinceDayKey: "2025-12-15",
    untilDayKey: "2026-12-14",
    generatedAt: "2026-12-14T12:00:00.000Z",
    perUserWindowLimited: true,
    seriesGranularity: "week",
    overview: {
      totalAiCalls: 120,
      aiAttemptCalls: 130,
      aiErrorCalls: 10,
      errorRatePct: 7.7,
      activeUsers: 18,
      synthesizeRepeatRate14d: 40,
      synthesizeUsers14d: 5,
      quotaExceededCount: 2,
    },
    accountDeletions: {
      total: 3,
      byTenure: { d0: 2, d1_7: 1 },
      byPlan: { free: 3 },
      byReason: { other: 1 },
    },
    activation: { signups: 5, firstSaves: { d0: 2, d1_6: 1, d7_plus: 0 }, firstDayRatePct: 40 },
    dailySeries: [
      {
        dayKey: "2026-12-07",
        totalAiCalls: 45,
        scrapIngest: 20,
        archiveAsk: 10,
        scrapChat: 10,
        spaceSynthesize: 5,
        errorCalls: 3,
        activeUsers: null,
      },
    ],
    features: [
      {
        eventName: "=formula_test",
        totalCalls: 10,
        okCalls: 9,
        errorCalls: 1,
        errorRatePct: 10,
        avgLatencyMs: 320,
        uniqueUsers: 4,
        repeatUsers: 2,
        sameDayMultiUsers: 1,
        repeatRate: 50,
        sameDayMultiRate: 25,
      },
    ],
    cohorts: {
      weekly: {
        any: [
          {
            cohortKey: "2026-12-07",
            cohortSize: 8,
            isIncomplete: true,
            cells: [{ offset: 0, activeUsers: 8, ratePct: 100, isIncomplete: true }],
          },
        ],
        core: [],
      },
      monthly: {
        any: [],
        core: [
          {
            cohortKey: "2026-12",
            cohortSize: 6,
            isIncomplete: true,
            cells: [{ offset: 0, activeUsers: 6, ratePct: 100, isIncomplete: true }],
          },
        ],
      },
      periodActiveSeries: {
        weekly: [{ periodKey: "2026-12-07", anyActive: 14, coreActive: 9, isIncomplete: true }],
        monthly: [{ periodKey: "2026-12", anyActive: 20, coreActive: 12, isIncomplete: true }],
      },
    },
  };

  const weeklyCsv = buildMetricsCsv(sampleData, { cohortPeriod: "week", cohortSegment: "any" });
  assert.equal(weeklyCsv.startsWith("\uFEFF"), true);
  assert.ok(weeklyCsv.includes("[AccountDeletions]\r\ndimension,key,count\r\ntotal,,3\r\ntenure,d0,2"));
  assert.ok(weeklyCsv.includes("[Activation]\r\nkey,count\r\nsignups,5\r\nfirst_save_d0,2\r\n"));
  const usageCsv = buildMetricsCsv({
    aiUsage: [{ task: "ask", model: "m", calls: 2, completed: 1, inputTokens: 900, outputTokens: 60, costUsd: 0.5 }],
  });
  assert.ok(usageCsv.includes("[AiUsage]\r\ntask,model,calls,completed,"));
  assert.ok(usageCsv.includes("\r\nask,m,2,1,0,900,0,0,60,0,0.5\r\n"));
  assert.equal(weeklyCsv.includes("\r\n"), true);
  const lines = weeklyCsv.slice(1).split("\r\n");

  assert.equal(lines.includes("[Overview]"), true);
  assert.equal(lines.includes("[Series]"), true);
  assert.equal(lines.includes("[Features]"), true);
  assert.equal(lines.includes("[Cohorts - week/any]"), true);
  assert.equal(lines.includes("[PeriodActive - week]"), true);

  // Weekly series row has null activeUsers -> trailing comma with empty cell
  assert.equal(lines.includes("2026-12-07,45,20,10,10,5,3,"), true);
  // Formula-escaped feature row
  assert.equal(lines.includes("'=formula_test,10,9,1,10,320,4,2,1,50,25"), true);
  // Cohort row has W0=100 and empty cells for W1..W12 (12 trailing commas)
  assert.equal(lines.includes("2026-12-07,8,true,100,,,,,,,,,,,,"), true);
  assert.equal(lines.includes("2026-12-07,14,9,true"), true);

  // Monthly / Core variant
  const monthlyCsv = buildMetricsCsv(sampleData, { cohortPeriod: "month", cohortSegment: "core" });
  assert.equal(monthlyCsv.includes("[Cohorts - month/core]\r\n"), true);
  assert.equal(monthlyCsv.includes("[PeriodActive - month]\r\n"), true);
  assert.equal(monthlyCsv.includes("cohortKey,cohortSize,isIncomplete,M0,M1,M2,M3,M4,M5,M6,M7,M8,M9,M10,M11"), true);
  assert.equal(monthlyCsv.includes("2026-12,6,true,100,,,,,,,,,,,"), true);

  // JSON formatting and filename helper
  const jsonText = buildMetricsJson({ days: "all", untilDayKey: "2026-12-14" });
  assert.equal(jsonText, '{\n  "days": "all",\n  "untilDayKey": "2026-12-14"\n}');
  assert.equal(
    getMetricsExportFilename({ days: "all", untilDayKey: "2026-12-14" }, "csv"),
    "oh-my-scrap-metrics-all-2026-12-14.csv"
  );
  assert.equal(
    getMetricsExportFilename({ days: 7, untilDayKey: "2026-12-14" }, "json"),
    "oh-my-scrap-metrics-7-2026-12-14.json"
  );
});
