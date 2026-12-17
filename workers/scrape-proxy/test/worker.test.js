import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createHarness, json, youtubeItem } from "./helpers/workerHarness.js";

const NOON = Date.UTC(2026, 10, 10, 12);
const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const VIDEO_URL = "https://www.youtube.com/watch?v=abcdefghijk";
const LONG_DESCRIPTION = "Official description. ".repeat(10);

const workerTest = (name, envOverrides, fn) =>
  test(name, async () => {
    mock.timers.enable({ apis: ["Date"], now: NOON });
    const h = createHarness(envOverrides);
    try {
      await fn(h);
    } finally {
      h.dispose();
      mock.timers.reset();
    }
  });

const analyze = (h, uid, body = {}) =>
  h.request(uid, "POST", "/analyze", { content: "Some text", language: "en", ...body });

// ---------- 1. 쿼터 자가 초기화 차단

workerTest(
  "quota: DELETE /account/quota does not restore an exhausted daily limit",
  { FREE_DAILY_ANALYZE_LIMIT: "2" },
  async (h) => {
    assert.equal((await analyze(h, "u1")).status, 200);
    assert.equal((await analyze(h, "u1")).status, 200);
    assert.equal((await analyze(h, "u1")).body.code, "DAILY_LIMIT_EXCEEDED");

    assert.deepEqual(await h.request("u1", "DELETE", "/account/quota"), {
      status: 200,
      body: { ok: true },
    });

    const after = await analyze(h, "u1");
    assert.equal(after.status, 429);
    assert.equal(after.body.code, "DAILY_LIMIT_EXCEEDED");
  }
);

workerTest(
  "quota: DELETE /account/quota does not restore the per-minute limit",
  { AI_RATE_LIMIT_PER_MIN: "1" },
  async (h) => {
    assert.equal((await analyze(h, "u1")).status, 200);
    await h.request("u1", "DELETE", "/account/quota");
    assert.equal((await analyze(h, "u1")).body.code, "RATE_LIMITED");
  }
);

workerTest("quota: wipe removes past days and the plan, which falls back to free", {}, async (h) => {
  await analyze(h, "u1");
  mock.timers.setTime(NOON + DAY);
  await analyze(h, "u1");
  h.env.QUOTA_GUARD.record("user:u1").db.exec("INSERT INTO user_meta (id, plan) VALUES (1, 'pro')");

  await h.request("u1", "DELETE", "/account/quota");

  assert.deepEqual(h.usage("u1"), [{ day: "2026-11-11", analyze: 1, video: 0 }]);
  assert.equal((await h.request("u1", "GET", "/quota")).body.plan, "free");
});

workerTest("quota: cleanup alarm deletes only past days and reschedules while records remain", {}, async (h) => {
  const guard = h.env.QUOTA_GUARD;
  await analyze(h, "u1");
  await h.request("u1", "DELETE", "/account/quota");

  const firstAlarm = guard.record("user:u1").alarmAt;
  assert.equal(firstAlarm, Date.UTC(2026, 10, 11, 0, 1));

  // 알람 직전에 생긴 새 날짜의 사용량은 알람으로 지워지지 않아야 합니다.
  mock.timers.setTime(firstAlarm - 1000);
  await analyze(h, "u1");
  mock.timers.setTime(firstAlarm);
  await guard.runAlarm("user:u1");
  assert.deepEqual(h.usage("u1"), [{ day: "2026-11-11", analyze: 1, video: 0 }]);
  assert.equal(guard.record("user:u1").alarmAt, firstAlarm + DAY);

  mock.timers.setTime(firstAlarm + DAY);
  await guard.runAlarm("user:u1");
  assert.deepEqual(h.usage("u1"), []);
  assert.deepEqual(guard.rows("user:u1", "SELECT * FROM rate_hits"), []);
  assert.equal(guard.record("user:u1").alarmAt, null);

  for (const [name, record] of guard.records) {
    if (name !== "user:u1") assert.equal(record.alarmAt, null, `${name} must not use alarms`);
  }
});

// ---------- 2. 탈퇴 정리 실패 노출

const CLEANUP_STEPS = {
  quota: "/wipe",
  directory: "/directory/user",
  metrics: "/metrics/wipe-user",
  scrap_ingest: "/wipe",
};

for (const failing of Object.keys(CLEANUP_STEPS)) {
  workerTest(`cleanup: ${failing} failure returns 503 after trying every step`, {}, async (h) => {
    const namespaceOf = (step) => (step === "scrap_ingest" ? h.env.SCRAP_INGEST : h.env.QUOTA_GUARD);
    namespaceOf(failing).intercept = (_name, pathname) => {
      if (pathname === CLEANUP_STEPS[failing]) throw new Error("failed for secret-uid");
    };

    const failed = await h.request("secret-uid", "DELETE", "/account/quota");
    assert.equal(failed.status, 503);
    assert.equal(failed.body.code, "ACCOUNT_CLEANUP_INCOMPLETE");
    assert.equal(typeof failed.body.error, "string");

    for (const [step, pathname] of Object.entries(CLEANUP_STEPS)) {
      assert.ok(
        namespaceOf(step).requests.some((r) => r.pathname === pathname && r.method === "DELETE"),
        `${step} must be attempted`
      );
    }
    const log = h.logs.find((line) => line.includes("wipe_cleanup_error"));
    assert.equal(JSON.parse(log).target, failing);
    assert.ok(!h.logs.some((line) => line.includes("secret-uid")));

    namespaceOf(failing).intercept = null;
    assert.equal((await h.request("secret-uid", "DELETE", "/account/quota")).status, 200);
  });
}

workerTest("cleanup: unresponsive steps still answer within the client timeout", {}, async (h) => {
  const hang = (_name, pathname, request) =>
    request.method === "DELETE" ? new Promise(() => {}) : undefined;
  h.env.QUOTA_GUARD.intercept = hang;
  h.env.SCRAP_INGEST.intercept = hang;
  const startedAt = performance.now();
  // AbortSignal.timeout 타이머는 이벤트 루프를 붙잡지 않으므로 테스트가 먼저 끝나지 않게 합니다.
  const keepAlive = setInterval(() => {}, 1000);
  const res = await h.request("u1", "DELETE", "/account/quota");
  clearInterval(keepAlive);
  assert.equal(res.status, 503);
  assert.ok(performance.now() - startedAt < 6000);
});

// ---------- 3. 영상 길이·해상도 서버 강제

const usesVideo = (payload) => payload.contents[0].parts.some((part) => part.fileData);

const VIDEO_CASES = [
  { name: "180s", item: youtubeItem("PT3M"), mode: "video", resolution: undefined },
  { name: "181s", item: youtubeItem("PT3M1S"), mode: "video", resolution: "MEDIA_RESOLUTION_LOW" },
  { name: "1200s", item: youtubeItem("PT20M"), mode: "video", resolution: "MEDIA_RESOLUTION_LOW" },
  { name: "1201s with description", item: youtubeItem("PT20M1S", LONG_DESCRIPTION), mode: "text" },
  { name: "1201s without description", item: youtubeItem("PT20M1S", "short"), mode: "skip" },
  { name: "P1DT2H with description", item: youtubeItem("P1DT2H", LONG_DESCRIPTION), mode: "text" },
  { name: "P1DT2H without description", item: youtubeItem("P1DT2H"), mode: "skip" },
  { name: "live (P0D)", item: youtubeItem("P0D"), mode: "skip" },
  { name: "live (PT0S) with description", item: youtubeItem("PT0S", LONG_DESCRIPTION), mode: "text" },
  { name: "unknown video", item: { items: [] }, mode: "skip" },
  { name: "lookup failure", item: () => json({}, 500), mode: "skip" },
];

for (const { name, item, mode, resolution } of VIDEO_CASES) {
  workerTest(`video: /analyze and /scraps/ingest agree on ${name} -> ${mode}`, {}, async (h) => {
    h.youtube = () => (typeof item === "function" ? item() : item);

    // 클라이언트가 보낸 lowResVideo는 판정에 영향을 주지 않아야 합니다.
    const direct = await analyze(h, "direct", {
      videoUrl: VIDEO_URL,
      lowResVideo: resolution === undefined,
    });
    await h.enqueue("queued", "s1", { sourceType: "url", url: VIDEO_URL, image: undefined });
    await h.runIngest("queued");

    if (mode === "skip") {
      assert.equal(direct.status, 422);
      assert.equal(direct.body.code, "VIDEO_NOT_ANALYZABLE");
      assert.equal(h.geminiPayloads.length, 0);
      assert.deepEqual(h.usage("direct"), []);
      assert.deepEqual(h.usage("queued"), []);
    } else {
      assert.equal(direct.status, 200);
      assert.equal(h.geminiPayloads.length, 2);
      const video = mode === "video" ? 1 : 0;
      for (const payload of h.geminiPayloads) {
        assert.equal(usesVideo(payload), mode === "video");
        assert.equal(payload.generationConfig.mediaResolution, resolution);
        if (mode === "text") {
          assert.match(payload.contents[0].parts[0].text, /Official description\./);
        }
      }
      assert.deepEqual(h.usage("direct"), [{ day: "2026-11-10", analyze: 1, video }]);
      assert.deepEqual(h.usage("queued"), [{ day: "2026-11-10", analyze: 1, video }]);
    }
    assert.equal(h.docs.get("s1").status, "ready");
  });
}

workerTest("video: /youtube-duration is retired without a YouTube lookup", {}, async (h) => {
  const res = await h.request("u1", "GET", "/youtube-duration?videoId=abcdefghijk");
  assert.equal(res.status, 410);
  assert.equal(res.body.code, "ENDPOINT_RETIRED");
  assert.deepEqual(h.youtubeLookups, []);
});

// ---------- 4. 비동기 수집 환불

const refundCount = (h) =>
  h.env.QUOTA_GUARD.requests.filter((r) => r.pathname === "/refund").length;

workerTest("ingest: final save is retried once and keeps the charge when it succeeds", {}, async (h) => {
  let failures = 0;
  h.onPatch = (fields) => {
    if (fields.status === "ready" && failures++ === 0) return json({}, 503);
  };
  await h.enqueue("u1", "s1");
  await h.runIngest("u1");
  assert.equal(h.docs.get("s1").status, "ready");
  assert.equal(refundCount(h), 0);
  assert.equal(h.usage("u1")[0].analyze, 1);
});

for (const [kind, body] of [
  ["image", {}],
  ["url", { sourceType: "url", url: VIDEO_URL, image: undefined }],
]) {
  workerTest(`ingest: ${kind} result that cannot be saved is refunded once and marked failed`, {}, async (h) => {
    h.youtube = () => youtubeItem("PT1M");
    h.onPatch = (fields) => {
      if (fields.status !== "ready") return undefined;
      if (kind === "url") throw new Error("network");
      return json({}, 500);
    };
    await h.enqueue("u1", "s1", body);
    await h.runIngest("u1");

    assert.equal(h.patches.filter((p) => p.fields.status === "ready").length, 2);
    assert.equal(refundCount(h), 1);
    assert.deepEqual(h.usage("u1"), [{ day: "2026-11-10", analyze: 0, video: 0 }]);
    assert.equal(h.docs.get("s1").status, "failed");
    assert.deepEqual(h.jobs("u1"), []);
  });
}

workerTest("ingest: a save whose response was lost is not refunded", {}, async (h) => {
  h.onPatch = (fields, scrapId) => {
    if (fields.status !== "ready") return undefined;
    Object.assign(h.docs.get(scrapId), fields);
    throw new Error("response lost");
  };
  await h.enqueue("u1", "s1");
  await h.runIngest("u1");
  assert.equal(refundCount(h), 0);
  assert.equal(h.docs.get("s1").status, "ready");
});

for (const status of [404, 403]) {
  workerTest(`ingest: a document deleted during processing (${status}) is not refunded`, {}, async (h) => {
    h.onPatch = (fields, scrapId) => {
      if (fields.status !== "ready") return undefined;
      h.docs.delete(scrapId);
      return json({}, status);
    };
    await h.enqueue("u1", "s1");
    await h.runIngest("u1");
    assert.equal(refundCount(h), 0);
    assert.equal(h.usage("u1")[0].analyze, 1);
    assert.ok(!h.patches.some((p) => p.fields.status === "failed"));
  });
}

workerTest("ingest: a failed analysis is refunded once even if the failure cannot be saved", {}, async (h) => {
  h.gemini = () => json({ error: { message: "bad request" } }, 400);
  h.onPatch = (fields) => {
    if (fields.status === "failed") throw new Error("network");
  };
  await h.enqueue("u1", "s1");
  await h.runIngest("u1");
  assert.equal(refundCount(h), 1);
  assert.equal(h.usage("u1")[0].analyze, 0);
});

/** Gemini 응답 대기 중에 DO가 중단된 상태를 만들고, 이전 실행을 이어서 진행시키는 함수를 반환합니다. */
const interruptDuringGemini = async (h, uid) => {
  const originalGemini = h.gemini;
  let resume;
  const reached = new Promise((resolveReached) => {
    h.gemini = () =>
      new Promise((resolve) => {
        resume = () => resolve(originalGemini());
        resolveReached();
      });
  });
  const previousRun = h.runIngest(uid);
  await reached;
  h.gemini = originalGemini;
  return async () => {
    resume();
    await previousRun;
  };
};

workerTest("ingest: an interrupted running job reschedules the alarm, then is refunded once", {}, async (h) => {
  await h.enqueue("u1", "s1");
  await interruptDuringGemini(h, "u1");
  assert.equal(h.usage("u1")[0].analyze, 1);
  h.env.SCRAP_INGEST.restart("ingest:u1");

  // 중단 직후 플랫폼이 알람을 재시도해도 queued가 없는 상태에서 다음 알람이 남아야 합니다.
  await h.runIngest("u1");
  assert.equal(refundCount(h), 0);
  assert.equal(h.ingestAlarmAt("u1"), NOON + 3 * MINUTE);

  mock.timers.setTime(NOON + 3 * MINUTE);
  await h.runIngest("u1");
  assert.equal(refundCount(h), 1);
  assert.equal(h.usage("u1")[0].analyze, 0);
  assert.equal(h.docs.get("s1").status, "failed");
  assert.deepEqual(h.jobs("u1"), []);
  assert.equal(h.ingestAlarmAt("u1"), null);

  await h.runIngest("u1");
  assert.equal(refundCount(h), 1);
});

workerTest("ingest: an interrupted job whose result was already saved is left alone", {}, async (h) => {
  await h.enqueue("u1", "s1");
  await interruptDuringGemini(h, "u1");
  h.env.SCRAP_INGEST.restart("ingest:u1");
  h.env.SCRAP_INGEST.record("ingest:u1").db.exec(`UPDATE ingest_jobs SET saving_at = ${NOON + 1000}`);
  h.docs.set("s1", { status: "ready", updatedAt: new Date(NOON + 1000).toISOString() });

  mock.timers.setTime(NOON + 3 * MINUTE);
  await h.runIngest("u1");
  assert.equal(refundCount(h), 0);
  assert.equal(h.docs.get("s1").status, "ready");
  assert.deepEqual(h.jobs("u1"), []);
});

workerTest("ingest: a slow job that is still alive is never treated as interrupted", {}, async (h) => {
  await h.enqueue("u1", "s1");
  const resume = await interruptDuringGemini(h, "u1");

  mock.timers.setTime(NOON + 6 * MINUTE);
  await h.runIngest("u1");
  await h.enqueue("u1", "s2", { useAi: false });
  assert.equal(h.jobs("u1").filter((job) => job.scrap_id === "s1").length, 1);
  assert.equal(refundCount(h), 0);

  await resume();
  assert.equal(h.docs.get("s1").status, "ready");
  assert.equal(refundCount(h), 0);
  assert.equal(h.usage("u1")[0].analyze, 1);
});

workerTest("ingest: a queued job that waited too long is marked failed without a refund", {}, async (h) => {
  await h.enqueue("u1", "old");
  mock.timers.setTime(NOON + 5 * MINUTE + 1);
  await h.enqueue("u1", "new");
  await h.runIngest("u1");
  assert.equal(h.docs.get("old").status, "failed");
  assert.ok(h.docs.get("old").errorMessage);
  assert.equal(h.docs.get("new").status, "ready");
  assert.equal(refundCount(h), 0);
  assert.deepEqual(h.usage("u1"), [{ day: "2026-11-10", analyze: 1, video: 0 }]);
  assert.deepEqual(h.jobs("u1"), []);
});

workerTest("ingest: existing tables gain the charge columns and legacy running rows are closed", {}, async (h) => {
  const record = h.env.SCRAP_INGEST.record("ingest:u1");
  record.db.exec(`
    CREATE TABLE ingest_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scrap_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'queued',
      created_at INTEGER NOT NULL,
      started_at INTEGER NOT NULL DEFAULT 0
    );
  `);
  const insert = record.db.prepare(
    "INSERT INTO ingest_jobs (scrap_id, payload_json, state, created_at, started_at) VALUES (?, ?, 'running', ?, ?)"
  );
  for (const scrapId of ["stuck", "done"]) {
    const payload = JSON.stringify({ scrapId, uid: "u1", idToken: "t", sourceType: "image" });
    insert.run(scrapId, payload, NOON - 4 * MINUTE, NOON - 4 * MINUTE);
  }
  h.docs.set("stuck", { status: "processing" });
  h.docs.set("done", { status: "ready" });

  await h.runIngest("u1");
  assert.equal(h.docs.get("stuck").status, "failed");
  assert.equal(h.docs.get("done").status, "ready");
  assert.equal(refundCount(h), 0);
  assert.deepEqual(h.jobs("u1"), []);

  h.env.SCRAP_INGEST.restart("ingest:u1");
  await h.enqueue("u1", "s1");
  await h.runIngest("u1");
  assert.equal(h.docs.get("s1").status, "ready");
});
