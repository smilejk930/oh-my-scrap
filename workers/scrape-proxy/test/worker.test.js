import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createHarness,
  createVirtualClock,
  geminiJson,
  json,
  signAppCheckToken,
  youtubeItem,
} from "./helpers/workerHarness.js";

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
  { FREE_DAILY_CREDITS: "2" },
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

  assert.deepEqual(h.usage("u1"), [{ day: "2026-11-11", credits: 1, video: 0 }]);
  assert.equal((await h.request("u1", "GET", "/quota")).body.plan, "free");
});

workerTest("quota: cleanup alarm deletes only past days and reschedules while records remain", {}, async (h) => {
  const guard = h.env.QUOTA_GUARD;
  await analyze(h, "u1");
  await h.request("u1", "DELETE", "/account/quota");

  const firstAlarm = guard.record("user:u1").alarmAt;
  assert.equal(firstAlarm, Date.UTC(2026, 10, 10, 22, 0));

  // 초기화 직전에 쓴 지난 날짜 기록은 초기화 시각 정각에 지우고(24시간 이내),
  // 아직 1분이 지나지 않은 분당 기록은 만료되는 대로 한 번 더 정리합니다.
  mock.timers.setTime(firstAlarm - 1000);
  await analyze(h, "u1");
  mock.timers.setTime(firstAlarm);
  await guard.runAlarm("user:u1");
  assert.deepEqual(h.usage("u1"), []);
  assert.equal(guard.rows("user:u1", "SELECT * FROM rate_hits").length, 1);
  assert.equal(guard.record("user:u1").alarmAt, firstAlarm + 59_001);

  // 초기화 뒤에 생긴 새 날짜의 사용량은 다음 초기화 시각까지 남아야 합니다.
  mock.timers.setTime(firstAlarm + 30_000);
  await analyze(h, "u1");
  mock.timers.setTime(firstAlarm + 59_001);
  await guard.runAlarm("user:u1");
  assert.deepEqual(h.usage("u1"), [{ day: "2026-11-11", credits: 1, video: 0 }]);
  assert.equal(guard.record("user:u1").alarmAt, firstAlarm + 90_001);
  mock.timers.setTime(firstAlarm + 90_001);
  await guard.runAlarm("user:u1");
  assert.deepEqual(guard.rows("user:u1", "SELECT * FROM rate_hits"), []);
  assert.equal(guard.record("user:u1").alarmAt, firstAlarm + DAY);

  mock.timers.setTime(firstAlarm + DAY);
  await guard.runAlarm("user:u1");
  assert.deepEqual(h.usage("u1"), []);
  assert.deepEqual(guard.rows("user:u1", "SELECT * FROM rate_hits"), []);
  // 월 사용량이 남아 있는 동안은 매일 확인하고, 다음 달이 되면 지운 뒤 멈춥니다.
  assert.equal(guard.record("user:u1").alarmAt, firstAlarm + 2 * DAY);
  mock.timers.setTime(Date.UTC(2026, 10, 30, 22, 1));
  await guard.runAlarm("user:u1");
  assert.deepEqual(guard.rows("user:u1", "SELECT * FROM monthly_usage"), []);
  assert.equal(guard.record("user:u1").alarmAt, null);

  for (const [name, record] of guard.records) {
    if (name !== "user:u1" && name !== "withdrawn:global") assert.equal(record.alarmAt, null, `${name} must not use alarms`);
  }
});

// ---------- 1.5. 탈퇴 후 재가입

/** 모든 UID를 같은 Google 계정으로 만듭니다. 실제로도 재가입하면 UID만 바뀝니다. */
const shareGoogleAccount = (h) => {
  h.claims = () => ({ firebase: { identities: { "google.com": ["1234567890"] } } });
};
const remaining = async (h, uid) => (await h.request(uid, "GET", "/quota")).body.remaining.credits;

workerTest(
  "rejoin: same Google account keeps daily and monthly usage until each period ends",
  { FREE_DAILY_CREDITS: "2", FREE_MONTHLY_CREDITS: "3" },
  async (h) => {
    shareGoogleAccount(h);
    await analyze(h, "rejoin1a");
    await analyze(h, "rejoin1a");
    assert.equal((await h.request("rejoin1a", "DELETE", "/account/quota")).status, 200);

    assert.equal(await remaining(h, "rejoin1b"), 0);
    assert.equal((await analyze(h, "rejoin1b")).body.quotaType, "credits");
    // 한 번도 쓰지 않고 다시 탈퇴해도 기록이 초기화되지 않습니다.
    await h.request("rejoin1b", "DELETE", "/account/quota");
    await h.request("rejoin1c", "DELETE", "/account/quota");

    mock.timers.setTime(NOON + DAY);
    assert.equal((await analyze(h, "rejoin1d")).status, 200);
    assert.equal((await analyze(h, "rejoin1d")).body.quotaType, "monthly_credits");

    mock.timers.setTime(Date.UTC(2026, 10, 30, 22, 1));
    assert.equal(await remaining(h, "rejoin1d"), 2);
  }
);

workerTest("rejoin: the monthly cost cap carries over", { FREE_MONTHLY_COST_CENTS: "15" }, async (h) => {
  shareGoogleAccount(h);
  h.gemini = () =>
    geminiJson(
      { title: "t", tags: ["a"], fullSummary: "s" },
      { usageMetadata: { promptTokenCount: 100_000, candidatesTokenCount: 0 } }
    );
  await analyze(h, "rejoin2a");
  await h.request("rejoin2a", "DELETE", "/account/quota");
  assert.equal((await analyze(h, "rejoin2b")).body.quotaType, "monthly_cost");
});

workerTest("rejoin: another Google account starts fresh, and usage is restored only once", { ADMIN_EMAILS: "rejoinboss@example.com" }, async (h) => {
  await analyze(h, "rejoin3a");
  await h.request("rejoin3a", "DELETE", "/account/quota");
  assert.equal(await remaining(h, "rejoin3other"), 30);

  h.claims = (uid) =>
    uid === "rejoin3b" ? { firebase: { identities: { "google.com": ["google-rejoin3a"] } } } : {};
  assert.equal(await remaining(h, "rejoin3b"), 29);
  // 관리자가 초기화한 사용량은 다시 채워지지 않습니다.
  await h.request("rejoinboss", "POST", "/admin/users/rejoin3b/reset-usage");
  await h.env.QUOTA_GUARD.get("user:rejoin3b").fetch("https://quota-guard.internal/restore-usage", {
    method: "POST",
    body: JSON.stringify({ accountHash: "0".repeat(32) }),
  });
  assert.equal(await remaining(h, "rejoin3b"), 30);
});

workerTest("rejoin: kept usage has no raw IDs and is deleted by alarm", {}, async (h) => {
  const guard = h.env.QUOTA_GUARD;
  const rows = () => guard.rows("withdrawn:global", "SELECT * FROM withdrawn_usage ORDER BY period_key");
  await h.request("rejoin4unused", "DELETE", "/account/quota");
  assert.deepEqual(rows(), []);

  await analyze(h, "rejoin4");
  await h.request("rejoin4", "DELETE", "/account/quota");
  assert.deepEqual(rows().map((r) => r.period_key), ["2026-11", "2026-11-10"]);
  assert.ok(rows().every((r) => /^[0-9a-f]{32}$/.test(r.account_hash)));

  mock.timers.setTime(guard.record("withdrawn:global").alarmAt);
  await guard.runAlarm("withdrawn:global");
  assert.deepEqual(rows().map((r) => r.period_key), ["2026-11"]);

  mock.timers.setTime(Date.UTC(2026, 10, 30, 22, 1));
  await guard.runAlarm("withdrawn:global");
  assert.deepEqual(rows(), []);
  assert.equal(guard.record("withdrawn:global").alarmAt, null);
});

workerTest("rejoin: storage failure stops withdrawal but not other requests, then retries", {}, async (h) => {
  shareGoogleAccount(h);
  await analyze(h, "rejoin5a");
  const fail = (name) => {
    if (name === "withdrawn:global") throw new Error("down");
  };
  h.env.QUOTA_GUARD.intercept = fail;
  assert.equal((await h.request("rejoin5a", "DELETE", "/account/quota")).status, 503);
  h.env.QUOTA_GUARD.intercept = null;
  assert.equal((await h.request("rejoin5a", "DELETE", "/account/quota")).status, 200);

  h.env.QUOTA_GUARD.intercept = fail;
  assert.equal(await remaining(h, "rejoin5b"), 30);
  h.env.QUOTA_GUARD.intercept = null;
  assert.equal(await remaining(h, "rejoin5b"), 29);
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
      const credits = !video ? 1 : resolution ? 10 : 5;
      for (const payload of h.geminiPayloads) {
        assert.equal(usesVideo(payload), mode === "video");
        assert.equal(payload.generationConfig.mediaResolution, resolution);
        if (mode === "text") {
          assert.match(payload.contents[0].parts[0].text, /Official description\./);
        }
      }
      assert.deepEqual(h.usage("direct"), [{ day: "2026-11-10", credits, video }]);
      assert.deepEqual(h.usage("queued"), [{ day: "2026-11-10", credits, video }]);
    }
    assert.equal(h.docs.get("s1").status, "ready");
  });
}

const apiVideo = (duration, description = "") => {
  const item = youtubeItem(duration, description);
  Object.assign(item.items[0].snippet, {
    title: "API title",
    channelTitle: "API channel",
    thumbnails: { high: { url: "https://i.ytimg.com/api.jpg" } },
  });
  return item;
};

workerTest("video: YouTube Data API titles and thumbnails are never stored", {}, async (h) => {
  h.oembed = () => json({}, 401);
  // YouTube 작업은 사용자별로 간격을 두므로 저장마다 다른 사용자를 씁니다.
  const save = async (uid, item, body) => {
    h.youtube = () => item;
    h.patches.length = 0;
    const job = { sourceType: "url", url: VIDEO_URL, image: undefined, ...body };
    assert.equal((await h.enqueue(uid, "s1", job)).status, 202);
    await h.runIngest(uid);
    assert.doesNotMatch(JSON.stringify(h.patches), /API title|API channel|api\.jpg/);
    return Object.assign({}, ...h.patches.map((patch) => patch.fields));
  };

  const analyzed = await save("u1", apiVideo("PT10M"));
  assert.equal(analyzed.title, "AI title");
  assert.equal(analyzed.originalTitle, "AI title");
  assert.equal(analyzed.thumbnail, "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg");
  assert.match(JSON.stringify(h.geminiPayloads.at(-1)), /API title/);

  const skipped = await save("u2", apiVideo("PT30M"), { shareContext: { title: "Shared title" } });
  assert.equal(skipped.title, "Shared title");

  // 재분석에서 제목을 가져오지 못하면 기존 원제목을 남기고, AI를 껐으면 제목도 남깁니다.
  const reanalyzed = await save("u3", apiVideo("PT10M"), { mode: "reanalyze" });
  assert.equal(reanalyzed.title, "AI title");
  assert.equal("originalTitle" in reanalyzed, false);
  const basicOnly = await save("u4", apiVideo("PT10M"), { mode: "reanalyze", useAi: false });
  assert.equal(basicOnly.status, "ready");
  assert.equal("title" in basicOnly || "originalTitle" in basicOnly, false);
});

workerTest("video: /youtube-duration is retired without a YouTube lookup", {}, async (h) => {
  const res = await h.request("u1", "GET", "/youtube-duration?videoId=abcdefghijk");
  assert.equal(res.status, 410);
  assert.equal(res.body.code, "ENDPOINT_RETIRED");
  assert.deepEqual(h.youtubeLookups, []);
});

workerTest("ingest: only robots.txt rules naming the bot stop a save, and the reason is not a summary", {}, async (h) => {
  const save = async (uid, url, robots) => {
    h.page = pageWith(() => htmlPage("Body text. ".repeat(90)), robots);
    await h.enqueue(uid, uid, { sourceType: "url", url, image: undefined });
    await h.runIngest(uid);
    return h.docs.get(uid);
  };
  const open = await save("u1", "https://open.example.com/x", "User-agent: *\nDisallow: /");
  assert.deepEqual([open.status, open.errorMessage], ["ready", null]);
  assert.ok(open.fullSummary);

  const named = await save("u2", "https://named.example.com/x", "User-agent: OhMyScrapBot\nDisallow: /");
  assert.deepEqual([named.status, named.fullSummary], ["ready", ""]);
  assert.match(named.errorMessage, /robots\.txt/);
  assert.deepEqual(h.usage("u2"), []);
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
  assert.equal(h.usage("u1")[0].credits, 1);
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
    assert.deepEqual(h.usage("u1"), [{ day: "2026-11-10", credits: 0, video: 0 }]);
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
    assert.equal(h.usage("u1")[0].credits, 1);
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
  assert.equal(h.usage("u1")[0].credits, 0);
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
  assert.equal(h.usage("u1")[0].credits, 1);
  h.env.SCRAP_INGEST.restart("ingest:u1");

  // 중단 직후 플랫폼이 알람을 재시도해도 queued가 없는 상태에서 다음 알람이 남아야 합니다.
  await h.runIngest("u1");
  assert.equal(refundCount(h), 0);
  assert.equal(h.ingestAlarmAt("u1"), NOON + 3 * MINUTE);

  mock.timers.setTime(NOON + 3 * MINUTE);
  await h.runIngest("u1");
  assert.equal(refundCount(h), 1);
  assert.equal(h.usage("u1")[0].credits, 0);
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
  assert.equal(h.usage("u1")[0].credits, 1);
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
  assert.deepEqual(h.usage("u1"), [{ day: "2026-11-10", credits: 1, video: 0 }]);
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

// ---------- 5. Gemini 호출 수·환불 한도

const PRIMARY = "gemini-helium";
const geminiError = (status, message = "upstream error") => json({ error: { message } }, status);
const dailyRow = (h, uid) =>
  h.env.QUOTA_GUARD.rows(`user:${uid}`, "SELECT * FROM daily_usage ORDER BY day_key").at(-1);

const AI_ENDPOINTS = {
  analyze: { path: "/analyze", body: { content: "Some text" }, clientTimeoutMs: 80000 },
  "analyze image": {
    path: "/analyze",
    body: { content: "", image: { mimeType: "image/png", data: "A".repeat(32) } },
    clientTimeoutMs: 85000,
  },
  "analyze video": {
    path: "/analyze",
    body: { videoUrl: VIDEO_URL },
    clientTimeoutMs: 90000,
    credits: 10,
  },
  ask: {
    path: "/ask",
    body: { question: "What?", scraps: [{ id: "a", title: "A", summary: "S" }] },
    clientTimeoutMs: 75000,
  },
  "scrap-chat": {
    path: "/scrap-chat",
    body: { message: "Hi", scrap: { id: "a", title: "A", fullSummary: "S" } },
    clientTimeoutMs: 75000,
  },
  classify: {
    path: "/spaces/classify",
    body: { spaces: [{ id: "sp", name: "Space" }], scraps: [{ id: "a", title: "A", fullSummary: "S" }] },
    reply: { assignments: [{ scrapId: "a", spaceId: "sp", confidence: 0.9 }] },
    clientTimeoutMs: 75000,
  },
  synthesize: {
    credits: 3,
    path: "/spaces/synthesize",
    body: {
      presetType: "comparison_table",
      space: { id: "sp", name: "Space" },
      scraps: [
        { id: "a", title: "A", fullSummary: "Summary A", status: "ready" },
        { id: "b", title: "B", fullSummary: "Summary B", status: "ready" },
      ],
    },
    clientTimeoutMs: 90000,
  },
};
const callAi = (h, uid, name) => {
  const { path, body } = AI_ENDPOINTS[name];
  return h.request(uid, "POST", path, { language: "en", ...body });
};

for (const name of Object.keys(AI_ENDPOINTS)) {
  workerTest(`gemini: ${name} succeeds with one call and one charge`, {}, async (h) => {
    h.youtube = () => youtubeItem("PT10M");
    const { reply } = AI_ENDPOINTS[name];
    if (reply) h.gemini = () => geminiJson(reply);
    const res = await callAi(h, "u1", name);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(h.geminiModels.length, 1);
    const row = dailyRow(h, "u1");
    assert.equal(row.credits_used, AI_ENDPOINTS[name].credits ?? 1);
  });
}

// ---------- 스크랩 대화의 근거

workerTest("scrap chat: an older app that promises 20 minutes is not charged for a longer video", {}, async (h) => {
  h.youtube = () => youtubeItem("PT30M");
  const res = await chat(h, { url: VIDEO_URL }, { watchVideo: true });
  assert.deepEqual([res.status, res.body.basis], [200, "summary"]);
  assert.equal(dailyRow(h, "u1").credits_used, 1);
});

const chat = (h, scrap, body = {}) =>
  h.request("u1", "POST", "/scrap-chat", {
    message: "Hi",
    language: "en",
    scrap: { id: "a", title: "A", fullSummary: "SUMMARY", userNote: "MEMO", ...scrap },
    ...body,
  });
const chatParts = (h) => h.geminiPayloads.at(-1).contents[0].parts;
const htmlPage = (body, headers = {}) =>
  new Response(`<title>T</title><body><p>${body}</p></body>`, {
    headers: { "Content-Type": "text/html; charset=utf-8", ...headers },
  });
const pageWith = (response, robots = "") => (url) =>
  url.pathname === "/robots.txt" ? new Response(robots) : response();

workerTest("scrap chat: answers from the original page, never from the note or summary", {}, async (h) => {
  h.page = pageWith(() => htmlPage(`${"Body text. ".repeat(2000)}TAIL ${"More. ".repeat(6000)}`));
  const res = await chat(h, { url: "https://example.com/long" });
  assert.deepEqual([res.status, res.body.basis], [200, "source"]);
  const { text } = chatParts(h)[0];
  assert.ok(text.includes("TAIL") && text.includes("the rest was cut off") && text.length < 31000);
  assert.ok(!text.includes("SUMMARY") && !text.includes("MEMO"));
});

for (const [name, scrap, page] of [
  ["robots.txt", { url: "https://a.example.com/x" }, pageWith(() => htmlPage("B".repeat(900)), "User-agent: OhMyScrapBot\nDisallow: /")],
  ["AI opt-out", { url: "https://b.example.com/x" }, pageWith(() => htmlPage("B".repeat(900), { "X-Robots-Tag": "noai" }))],
  ["thin page", { url: "https://c.example.com/x" }, pageWith(() => htmlPage("Sign in"))],
  ["private host", { url: "http://127.0.0.1/x" }],
  ["screenshot", { url: "https://d.example.com/x", sourceType: "image" }],
  ["old app video", { url: VIDEO_URL }],
]) {
  workerTest(`scrap chat: ${name} falls back to the summary`, {}, async (h) => {
    if (page) h.page = page;
    const res = await chat(h, scrap);
    assert.deepEqual([res.status, res.body.basis], [200, "summary"]);
    const { text } = chatParts(h)[0];
    assert.ok(text.includes("SUMMARY") && !text.includes("MEMO") && !text.includes("BBBB"));
    assert.equal(dailyRow(h, "u1").credits_used, 1);
  });
}

workerTest("scrap chat: nothing to answer from is rejected without a charge", {}, async (h) => {
  h.page = pageWith(() => htmlPage("Sign in"));
  const res = await chat(h, { url: "https://e.example.com/x", fullSummary: "" });
  assert.deepEqual([res.status, res.body.code], [400, "SCRAP_CONTEXT_EMPTY"]);
  assert.equal(h.geminiPayloads.length, 0);
});

workerTest("scrap chat: the note value is the whole answer, not a shortened one", {}, async (h) => {
  const answer = "- A long point.\n".repeat(200).trim();
  h.gemini = () => geminiJson({ answer, noteSnippet: "Short" });
  const { body } = await chat(h, {}, { turnId: turnId(1) });
  assert.deepEqual([body.answer, body.noteSnippet], [answer, answer]);
  assert.equal((await history(h, "u1")).turns[0].noteSnippet, answer);
});

workerTest("scrap chat: general knowledge is flagged in the answer and the history", {}, async (h) => {
  for (const [n, flag, expected] of [[1, true, true], [2, false, false], [3, undefined, false], [4, "false", false]]) {
    h.gemini = () => geminiJson({ answer: "Use vinegar.", usedGeneralKnowledge: flag });
    const { body } = await chat(h, {}, { turnId: turnId(n) });
    assert.equal(body.usedGeneralKnowledge, expected);
    assert.equal((await history(h, "u1")).turns.at(-1).usedGeneralKnowledge, expected);
  }
});

workerTest("chat history: turns saved before the general knowledge column still load", {}, async (h) => {
  await chat(h, {}, { turnId: turnId(1) });
  h.env.CHAT_HISTORY.record("chat:u1").db.exec("ALTER TABLE chat_turns DROP COLUMN general_knowledge");
  h.env.CHAT_HISTORY.restart("chat:u1");
  h.gemini = () => geminiJson({ answer: "Use vinegar.", usedGeneralKnowledge: true });
  assert.equal((await chat(h, {}, { turnId: turnId(2) })).body.saved, true);
  assert.deepEqual((await history(h, "u1")).turns.map((turn) => turn.usedGeneralKnowledge), [false, true]);
});

workerTest("scrap chat: robots.txt rules for * do not block a user-requested page", {}, async (h) => {
  h.page = pageWith(() => htmlPage("Body text. ".repeat(90)), "User-agent: Googlebot\nAllow: /\n\nUser-agent: *\nDisallow: /");
  const res = await chat(h, { url: "https://f.example.com/x" });
  assert.deepEqual([res.status, res.body.basis], [200, "source"]);
});

for (const notice of [
  "이 사이트의 robots.txt 정책에 따라 자동 본문 수집을 건너뛰었습니다. 원문 링크를 직접 열거나 메모를 입력해 보세요.",
  "요약에 활용할 공식 영상 설명이 없는 장시간 영상(61분 5초)이라 기본 정보만 저장했습니다.",
]) {
  workerTest(`scrap chat: a saved notice is not a summary (${notice.slice(0, 12)})`, {}, async (h) => {
    h.page = pageWith(() => htmlPage("Sign in"));
    const res = await chat(h, { url: "https://g.example.com/x", fullSummary: notice });
    assert.deepEqual([res.status, res.body.code], [400, "SCRAP_CONTEXT_EMPTY"]);
    assert.equal(h.geminiPayloads.length, 0);
  });
}

for (const [duration, env, basis, credits, reason] of [
  ["PT2M", {}, "video", 5],
  ["PT10M", {}, "video", 10],
  ["PT50M", {}, "video", 10],
  ["PT50M1S", {}, "summary", 1, "video_unavailable"],
  ["P0D", {}, "summary", 1, "video_unavailable"],
  ["PT10M", { FREE_DAILY_CREDITS: "9" }, "summary", 1, "video_limit"],
  ["PT2M", { FREE_DAILY_VIDEO_MULTIMODAL_LIMIT: "0" }, "summary", 1, "video_limit"],
]) {
  workerTest(`scrap chat: ${duration} video ${JSON.stringify(env)} uses ${basis}`, env, async (h) => {
    h.youtube = () => youtubeItem(duration);
    const res = await chat(h, { url: VIDEO_URL }, { watchVideo: true, longVideo: true });
    assert.deepEqual([res.status, res.body.basis, res.body.basisReason], [200, basis, reason]);
    assert.equal(chatParts(h)[0].videoMetadata?.fps, duration === "PT50M" ? 0.1 : undefined);
    assert.equal(chatParts(h)[0].fileData?.fileUri, basis === "video" ? VIDEO_URL : undefined);
    assert.equal(dailyRow(h, "u1").credits_used, credits);
  });
}

// ---------- 스크랩 대화 기록

const turnId = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const history = async (h, uid, query = "scrapId=a") =>
  (await h.request(uid, "GET", `/scrap-chat/history?${query}`)).body;

workerTest("chat history: answers are saved per user, paged, and deleted one by one or by scrap", { FREE_DAILY_CREDITS: "100" }, async (h) => {
  for (let n = 1; n <= 23; n += 1) {
    const res = await chat(h, {}, { turnId: turnId(n), message: `Q${n}` });
    assert.equal(res.body.saved, true, JSON.stringify(res.body));
  }
  await chat(h, {}, { message: "older app" });
  await chat(h, { id: "b" }, { turnId: turnId(99) });

  const first = await history(h, "u1");
  assert.deepEqual([first.turns.length, first.turns[0].question, first.turns.at(-1).question], [20, "Q4", "Q23"]);
  assert.deepEqual([first.turns[0].answer, first.turns[0].basis], ["AI answer", "summary"]);
  const rest = await history(h, "u1", `scrapId=a&before=${first.nextBefore}`);
  assert.deepEqual([rest.turns.map((turn) => turn.question), rest.nextBefore], [["Q1", "Q2", "Q3"], null]);
  assert.deepEqual((await history(h, "u2")).turns, []);

  await h.request("u2", "DELETE", "/scrap-chat/history?scrapId=a");
  await h.request("u1", "DELETE", `/scrap-chat/history?scrapId=a&id=${turnId(23)}`);
  assert.equal((await history(h, "u1")).turns.at(-1).question, "Q22");
  await h.request("u1", "DELETE", "/scrap-chat/history?scrapId=a");
  assert.deepEqual((await history(h, "u1")).turns, []);
  assert.equal((await history(h, "u1", "scrapId=b")).turns.length, 1);
  assert.equal((await h.request("u1", "GET", "/scrap-chat/history")).status, 400);
});

workerTest("chat history: an answer that finishes after the scrap or account is deleted is not saved", {}, async (h) => {
  await h.request("u1", "DELETE", "/scrap-chat/history?scrapId=a&scrapDeleted=1");
  assert.equal((await chat(h, {}, { turnId: turnId(1) })).body.saved, false);

  assert.equal((await chat(h, { id: "b" }, { turnId: turnId(2) })).body.saved, true);
  assert.equal((await h.request("u1", "DELETE", "/account/quota")).status, 200);
  assert.equal((await chat(h, { id: "b" }, { turnId: turnId(3) })).body.saved, false);
  assert.deepEqual((await history(h, "u1", "scrapId=b")).turns, []);
});

workerTest("chat history: a storage failure still returns the answer and blocks account deletion", {}, async (h) => {
  h.env.CHAT_HISTORY.intercept = () => new Response("{}", { status: 500 });
  const res = await chat(h, {}, { turnId: turnId(1) });
  assert.deepEqual([res.status, res.body.answer, res.body.saved], [200, "AI answer", false]);
  assert.equal((await h.request("u1", "DELETE", "/account/quota")).status, 503);
});

for (const [name, response] of [
  ["blocked prompt", () => json({ promptFeedback: { blockReason: "OTHER" } })],
  ["SAFETY finish", () => json({ candidates: [{ finishReason: "SAFETY" }] })],
  ["PROHIBITED_CONTENT finish", () => json({ candidates: [{ finishReason: "PROHIBITED_CONTENT" }] })],
]) {
  workerTest(`gemini: ${name} stops after one call and is refunded`, {}, async (h) => {
    h.gemini = response;
    assert.equal((await analyze(h, "u1")).status, 502);
    assert.equal(h.geminiModels.length, 1);
    assert.equal(dailyRow(h, "u1").credits_used, 0);
  });
}

for (const [name, response] of [
  ["malformed JSON", () => json({ candidates: [{ content: { parts: [{ text: "{oops}" }] } }] })],
  ["missing fields", () => geminiJson({ title: "only" })],
  ["an empty response", () => json({ candidates: [{ finishReason: "RECITATION" }] })],
]) {
  workerTest(`gemini: ${name} is tried once per model`, {}, async (h) => {
    h.gemini = response;
    assert.equal((await analyze(h, "u1")).status, 502);
    assert.equal(h.geminiModels.length, 2);
    assert.equal(new Set(h.geminiModels).size, 2);
    assert.equal(dailyRow(h, "u1").credits_used, 0);
  });
}

workerTest("gemini: repeated 500s retry each model once and reach every model", {}, async (h) => {
  h.gemini = () => geminiError(500);
  assert.equal((await analyze(h, "u1")).status, 502);
  assert.equal(h.geminiModels.length, 4);
  assert.equal(new Set(h.geminiModels).size, 2);

  h.geminiModels.length = 0;
  await h.enqueue("u2", "s1");
  await h.runIngest("u2");
  assert.equal(h.geminiModels.length, 4);
  assert.equal(h.docs.get("s1").status, "failed");
});

workerTest("gemini: fallback success returns normally and charges once", {}, async (h) => {
  const succeed = h.gemini;
  h.gemini = (payload, info) => (info.model === PRIMARY ? geminiError(503) : succeed());
  const res = await analyze(h, "u1");
  assert.equal(res.status, 200);
  assert.equal(res.body.title, "AI title");
  assert.equal(h.geminiModels.length, 2);
  assert.equal(dailyRow(h, "u1").credits_used, 1);
  assert.equal(refundCount(h), 0);
});

workerTest(
  "gemini: region failover plus both config removals still succeeds within 5 calls",
  { GEMINI_RELAY: true },
  async (h) => {
    h.youtube = () => youtubeItem("PT10M");
    const succeed = h.gemini;
    h.gemini = ({ generationConfig }) => {
      if (h.geminiModels.length <= 2) return geminiError(400, "User location is not supported");
      if (generationConfig.mediaResolution) return geminiError(400, "mediaResolution unsupported");
      if (generationConfig.thinkingConfig) return geminiError(400, "thinkingConfig unsupported");
      return succeed();
    };
    assert.equal((await callAi(h, "u1", "analyze video")).status, 200);
    assert.deepEqual(h.geminiModels, Array(5).fill(PRIMARY));
  }
);

for (const [level, expected] of [
  ["minimal", ["minimal", "minimal"]],
  ["low", ["low", "low"]],
  ["xhigh", ["xhigh", "high"]],
]) {
  workerTest(`gemini: thinking level ${level} reaches both models`, { AI_THINKING_LEVEL: level }, async (h) => {
    h.gemini = () => geminiError(503);
    await analyze(h, "u1");
    assert.deepEqual(h.geminiModels, [PRIMARY, "gemini-3.5-flash-lite"]);
    assert.deepEqual(
      h.geminiPayloads.map((p) => p.generationConfig.thinkingConfig?.thinkingLevel),
      expected
    );
  });
}

const HIGH_LIMITS = { FREE_MONTHLY_CREDITS: "1000", FREE_DAILY_CREDITS: "1000" };

workerTest("refund: capped at 10 per day across analyze, ask and ingest", HIGH_LIMITS, async (h) => {
  h.gemini = () => json({ promptFeedback: { blockReason: "SAFETY" } });
  for (let i = 0; i < 4; i += 1) {
    await analyze(h, "u1");
    await callAi(h, "u1", "ask");
  }
  for (const id of ["s1", "s2"]) {
    await h.enqueue("u1", id);
    await h.runIngest("u1");
  }
  let row = dailyRow(h, "u1");
  assert.deepEqual([row.credits_used, row.refund_count], [0, 10]);

  await analyze(h, "u1");
  await callAi(h, "u1", "ask");
  await h.enqueue("u1", "s3");
  await h.runIngest("u1");
  row = dailyRow(h, "u1");
  assert.deepEqual([row.credits_used, row.refund_count], [3, 10]);
});

workerTest("refund: concurrent failures are refunded exactly 10 times", HIGH_LIMITS, async (h) => {
  h.gemini = () => json({ promptFeedback: { blockReason: "SAFETY" } });
  await Promise.all(
    Array.from({ length: 25 }, (_, i) => callAi(h, "u1", i % 2 ? "ask" : "analyze"))
  );
  const row = dailyRow(h, "u1");
  assert.equal(row.credits_used, 15);
  assert.equal(row.refund_count, 10);
});

workerTest("refund: the count survives /account/quota and restarts the next day", HIGH_LIMITS, async (h) => {
  h.gemini = () => json({ promptFeedback: { blockReason: "SAFETY" } });
  for (let i = 0; i < 10; i += 1) await analyze(h, "u1");
  assert.equal((await h.request("u1", "DELETE", "/account/quota")).status, 200);
  await analyze(h, "u1");
  assert.equal(dailyRow(h, "u1").credits_used, 1);

  mock.timers.setTime(Date.UTC(2026, 10, 10, 22, 1));
  await h.env.QUOTA_GUARD.runAlarm("user:u1");
  assert.deepEqual(h.usage("u1"), []);
  await analyze(h, "u1");
  const row = dailyRow(h, "u1");
  assert.deepEqual([row.day_key, row.credits_used, row.refund_count], ["2026-11-11", 0, 1]);
});

workerTest("refund: an existing daily_usage table keeps its usage and gains the counter", {}, async (h) => {
  h.env.QUOTA_GUARD.record("user:u1").db.exec(`
    CREATE TABLE daily_usage (
      day_key TEXT PRIMARY KEY,
      analyze_count INTEGER NOT NULL DEFAULT 0,
      ask_count INTEGER NOT NULL DEFAULT 0,
      video_multimodal_count INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO daily_usage (day_key, analyze_count) VALUES ('2026-11-10', 3);
  `);
  h.gemini = () => json({ promptFeedback: { blockReason: "SAFETY" } });
  await analyze(h, "u1");
  h.env.QUOTA_GUARD.restart("user:u1");
  await analyze(h, "u1");
  const row = dailyRow(h, "u1");
  assert.deepEqual([row.analyze_count, row.credits_used, row.refund_count], [3, 0, 2]);
});

workerTest(
  "refund: admins share the limit, and an admin usage reset also clears the count",
  { ...HIGH_LIMITS, ADMIN_EMAILS: "boss@example.com" },
  async (h) => {
    h.gemini = () => json({ promptFeedback: { blockReason: "SAFETY" } });
    for (let i = 0; i < 11; i += 1) await analyze(h, "boss");
    assert.equal(dailyRow(h, "boss").credits_used, 1);

    assert.equal((await h.request("boss", "POST", "/admin/users/boss/reset-usage")).status, 200);
    await analyze(h, "boss");
    const row = dailyRow(h, "boss");
    assert.deepEqual([row.credits_used, row.refund_count], [0, 1]);
  }
);

// ---------- 6. 화면보다 먼저 끝나는 서버 마감

const clockTest = (name, envOverrides, fn) =>
  workerTest(name, envOverrides, async (h) => {
    const clock = createVirtualClock();
    try {
      await fn(h, clock);
    } finally {
      clock.dispose();
    }
  });

for (const thinking of ["low", "xhigh"]) {
  for (const [name, { clientTimeoutMs }] of Object.entries(AI_ENDPOINTS)) {
    for (const relay of [false, true]) {
      clockTest(
        `deadline: ${name} (${thinking}${relay ? ", relay" : ""}) ends 10s before the client and is refunded`,
        { AI_THINKING_LEVEL: thinking, ...(relay ? { GEMINI_RELAY: true } : {}) },
        async (h, clock) => {
          h.youtube = () => youtubeItem("PT10M");
          let first = true;
          h.gemini = (_payload, { signal }) => {
            if (relay && first) {
              first = false;
              return geminiError(400, "User location is not supported");
            }
            return clock.hang(signal);
          };
          const res = await clock.run(callAi(h, "u1", name));
          const elapsed = Date.now() - NOON;
          assert.equal(res.status, 502);
          assert.equal(typeof res.body.error, "string");
          assert.ok(elapsed <= clientTimeoutMs - 10000, `took ${elapsed}ms`);
          const row = dailyRow(h, "u1");
          assert.deepEqual([row.credits_used, row.refund_count], [0, 1]);
        }
      );
    }
  }
}

clockTest("deadline: a slow first model still leaves time for the next one", {}, async (h, clock) => {
  const succeed = h.gemini;
  h.gemini = (_payload, { model, signal }) => (model === PRIMARY ? clock.hang(signal) : succeed());
  const res = await clock.run(callAi(h, "u1", "ask"));
  assert.equal(res.status, 200);
  assert.equal(Date.now() - NOON, 25000);
  assert.equal(dailyRow(h, "u1").credits_used, 1);
});

clockTest("deadline: no retry or 429 wait starts when too little time is left", {}, async (h, clock) => {
  const deadline = NOON + 63000;
  h.gemini = () => {
    mock.timers.setTime(deadline - 5500);
    return geminiError(429);
  };
  const res = await clock.run(callAi(h, "u1", "ask"));
  assert.equal(res.status, 502);
  // 5.5초가 남으면 1초 대기 후 재시도는 못 하지만 다음 모델은 바로 시도할 수 있습니다.
  assert.equal(h.geminiModels.length, 2);
  assert.equal(new Set(h.geminiModels).size, 2);
  assert.ok(Date.now() <= deadline);

  h.geminiModels.length = 0;
  mock.timers.setTime(NOON + DAY);
  h.gemini = () => {
    mock.timers.setTime(NOON + DAY + 63000 - 4000);
    return geminiError(500);
  };
  await clock.run(callAi(h, "u1", "ask"));
  assert.equal(h.geminiModels.length, 1);
});

clockTest("deadline: an unresponsive refund still ends 10s before the client", {}, async (h, clock) => {
  h.env.QUOTA_GUARD.intercept = (_name, pathname) =>
    pathname === "/refund" ? clock.hang(new AbortController().signal) : undefined;
  h.gemini = (_payload, { signal }) => clock.hang(signal);
  const res = await clock.run(callAi(h, "u1", "ask"));
  assert.equal(res.status, 502);
  assert.ok(Date.now() - NOON <= 65000);
});

clockTest("deadline: background ingest has no deadline but keeps the call limit", {}, async (h, clock) => {
  h.gemini = (_payload, { signal }) => clock.hang(signal);
  await h.enqueue("u1", "s1");
  await clock.run(h.runIngest("u1"));
  assert.equal(Date.now() - NOON, 2 * 35000);
  assert.equal(h.geminiModels.length, 2);
  assert.equal(h.docs.get("s1").status, "failed");
  assert.equal(dailyRow(h, "u1").credits_used, 0);
});

// ---------- 공간 자동 정리

workerTest("classify: an empty result is refunded until the daily refund limit", HIGH_LIMITS, async (h) => {
  h.gemini = () => geminiJson({ assignments: [], newSpaceSuggestions: [] });
  for (let i = 0; i < 10; i += 1) {
    const { status, body } = await callAi(h, "u1", "classify");
    assert.deepEqual([status, body.refunded, body.quota.usage.credits], [200, true, 0]);
  }
  const { body } = await callAi(h, "u1", "classify");
  assert.deepEqual([body.refunded, body.quota.usage.credits], [false, 1]);
  assert.equal(dailyRow(h, "u1").credits_used, 1);
});

workerTest("classify: a new space may hold a single scrap and keeps the charge", {}, async (h) => {
  h.gemini = () =>
    geminiJson({
      newSpaceSuggestions: [
        { name: "Shopping", scrapIds: ["a"] },
        { name: "Empty", scrapIds: ["unknown"] },
      ],
    });
  const { body } = await callAi(h, "u1", "classify");
  assert.deepEqual(
    body.newSpaceSuggestions.map(({ name, scrapIds }) => [name, scrapIds]),
    [["Shopping", ["a"]]]
  );
  assert.deepEqual([body.refunded, body.quota.usage.credits], [false, 1]);
});

// ---------- 7. Gemini 장애로 인한 실패는 환불 한도에서 제외

const runIngestOnce = async (h, uid, id) => {
  await h.enqueue(uid, id);
  await h.runIngest(uid);
};

// 분당 요청 제한에 걸리지 않도록 요청마다 시계를 1분씩 옮깁니다.
for (const status of [503, 429, 500]) {
  clockTest(`refund: 15 requests failing only with ${status} are all refunded uncounted`, {}, async (h, clock) => {
    const succeed = h.gemini;
    h.gemini = () => geminiError(status);
    for (let i = 0; i < 15; i += 1) {
      mock.timers.setTime(NOON + i * MINUTE);
      if (i % 3 === 2) await clock.run(runIngestOnce(h, "u1", `s${i}`));
      else assert.equal((await clock.run(callAi(h, "u1", i % 3 ? "ask" : "analyze"))).status, 502);
    }
    assert.equal(refundCount(h), 15);
    let row = dailyRow(h, "u1");
    assert.deepEqual([row.credits_used, row.refund_count], [0, 0]);

    h.gemini = succeed;
    mock.timers.setTime(NOON + 15 * MINUTE);
    assert.equal((await analyze(h, "u1")).status, 200);
    row = dailyRow(h, "u1");
    assert.deepEqual([row.credits_used, row.refund_count], [1, 0]);
  });
}

workerTest("refund: every AI endpoint refunds an outage without counting it", HIGH_LIMITS, async (h) => {
  h.youtube = () => youtubeItem("PT10M");
  h.gemini = () => geminiError(503);
  for (const name of Object.keys(AI_ENDPOINTS)) {
    assert.equal((await callAi(h, name.replace(/\W/g, "_"), name)).status, 502, name);
    const row = dailyRow(h, name.replace(/\W/g, "_"));
    assert.deepEqual(
      [row.credits_used, row.video_multimodal_count, row.refund_count],
      [0, 0, 0],
      name
    );
  }
});

workerTest("refund: an outage is still refunded after the daily limit is used up", HIGH_LIMITS, async (h) => {
  h.gemini = () => json({ promptFeedback: { blockReason: "SAFETY" } });
  for (let i = 0; i < 10; i += 1) await callAi(h, `u1`, i % 2 ? "ask" : "analyze");
  h.gemini = () => geminiError(503);
  await callAi(h, "u1", "ask");
  const row = dailyRow(h, "u1");
  assert.deepEqual([row.credits_used, row.refund_count], [0, 10]);
});

const LOCATION_ERROR = () => geminiError(400, "User location is not supported");
const MALFORMED = () => json({ candidates: [{ content: { parts: [{ text: "not json" }] } }] });
const FAILURE_MIXES = {
  // 이름: [첫 호출, 이후 호출, 한도에 포함되는지, env]
  "malformed then 503": [MALFORMED, () => geminiError(503), 1],
  "timeout then 503": [(clock, signal) => clock.hang(signal), () => geminiError(503), 1],
  "503 then malformed": [() => geminiError(503), MALFORMED, 1],
  "400 then 503": [() => geminiError(400), () => geminiError(503), 1],
  "404 then 503": [() => geminiError(404), () => geminiError(503), 1],
  "429 then 503": [() => geminiError(429), () => geminiError(503), 0],
  "location then relay 503": [LOCATION_ERROR, () => geminiError(503), 0, { GEMINI_RELAY: true }],
  "location everywhere": [LOCATION_ERROR, LOCATION_ERROR, 0, { GEMINI_RELAY: true }],
  "location then relay connection failure": [
    LOCATION_ERROR,
    () => {
      throw new TypeError("connection lost");
    },
    1,
    { GEMINI_RELAY: true },
  ],
};
for (const [name, [first, rest, counted, envOverrides = {}]] of Object.entries(FAILURE_MIXES)) {
  clockTest(`refund: ${name} ${counted ? "counts" : "does not count"} toward the limit`, envOverrides, async (h, clock) => {
    let calls = 0;
    h.gemini = (_payload, { signal }) => {
      calls += 1;
      return (calls === 1 ? first : rest)(clock, signal);
    };
    assert.equal((await clock.run(callAi(h, "u1", "ask"))).status, 502);
    assert.ok(calls > 1);
    assert.deepEqual([dailyRow(h, "u1").credits_used, dailyRow(h, "u1").refund_count], [0, counted]);

    calls = 0;
    await clock.run(runIngestOnce(h, "u2", "s1"));
    assert.deepEqual([dailyRow(h, "u2").credits_used, dailyRow(h, "u2").refund_count], [0, counted]);
  });
}

workerTest("refund: clients cannot mark a failure as uncounted", HIGH_LIMITS, async (h) => {
  h.gemini = () => json({ promptFeedback: { blockReason: "SAFETY" } });
  for (let i = 0; i < 11; i += 1) await analyze(h, "u1", { uncounted: true, geminiOutage: true });
  const row = dailyRow(h, "u1");
  assert.deepEqual([row.credits_used, row.refund_count], [1, 10]);
});

// ---------- 탈퇴 익명 집계

workerTest("account deletion is counted once, anonymously, without recreating user records", { ADMIN_EMAILS: "boss@example.com" }, async (h) => {
  await h.request("gone", "DELETE", "/account/quota");
  const report = { tenure: "d1_7", plan: "pro", reason: "hard_to_use" };
  assert.equal((await h.request("gone", "POST", "/account/deleted", report)).status, 202);
  assert.equal((await h.request("gone", "POST", "/account/deleted", report)).status, 202);
  // 허용 목록에 없는 값은 저장하지 않습니다.
  await h.request("gone2", "POST", "/account/deleted", { tenure: "x@y.z", plan: "?", reason: "free text" });

  const { body } = await h.request("boss", "GET", "/admin/metrics?days=7");
  assert.equal(body.accountDeletions.total, 2);
  assert.equal(body.accountDeletions.byTenure.d1_7, 1);
  assert.equal(body.accountDeletions.byTenure.unknown, 1);
  assert.deepEqual(body.accountDeletions.byPlan, { free: 1, pro: 1 });
  assert.equal(body.accountDeletions.byReason.hard_to_use, 1);
  assert.equal(Object.values(body.accountDeletions.byReason).reduce((a, b) => a + b), 1);
  assert.equal(body.overview.activeUsers, 0);
  assert.equal((await h.request("gone", "GET", "/account/deleted")).status, 405);
});

// ---------- AI 크레딧

workerTest("credits: features share one balance, and a too-expensive task is refused without a charge", { FREE_DAILY_CREDITS: "12" }, async (h) => {
  h.youtube = () => youtubeItem("PT10M");
  const first = await analyze(h, "u1", { videoUrl: VIDEO_URL });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.quota.remaining, {
    credits: 2,
    monthlyCredits: 90,
    videoMultimodal: 4,
  });

  const refused = await analyze(h, "u1", { videoUrl: VIDEO_URL });
  assert.equal(refused.status, 429);
  const { code, quotaType, limit, used, cost } = refused.body;
  assert.deepEqual(
    { code, quotaType, limit, used, cost },
    { code: "DAILY_LIMIT_EXCEEDED", quotaType: "credits", limit: 12, used: 10, cost: 10 }
  );

  assert.equal((await callAi(h, "u1", "ask")).status, 200);
  assert.equal((await analyze(h, "u1")).status, 200);
  assert.equal((await callAi(h, "u1", "ask")).body.quotaType, "credits");
  assert.equal(h.usage("u1")[0].credits, 12);
});

workerTest("credits: the daily video cap still applies", { FREE_MONTHLY_CREDITS: "1000", FREE_DAILY_CREDITS: "1000", FREE_DAILY_VIDEO_MULTIMODAL_LIMIT: "1" }, async (h) => {
  h.youtube = () => youtubeItem("PT2M");
  assert.equal((await analyze(h, "u1", { videoUrl: VIDEO_URL })).status, 200);
  assert.equal((await analyze(h, "u1", { videoUrl: VIDEO_URL })).body.quotaType, "video_multimodal");
  assert.equal((await analyze(h, "u1")).status, 200);
});

workerTest("credits: admins can change costs, and a refund returns what was charged", { ADMIN_EMAILS: "boss@example.com" }, async (h) => {
  const { body } = await h.request("boss", "GET", "/admin/policy");
  const policy = body.effectivePolicy;
  const bad = { ...policy, creditCosts: { ...policy.creditCosts, ask: 0 } };
  assert.equal((await h.request("boss", "PUT", "/admin/policy", bad)).status, 400);

  const setAskCost = (ask) =>
    h.request("boss", "PUT", "/admin/policy", { ...policy, creditCosts: { ...policy.creditCosts, ask } });
  assert.equal((await setAskCost(4)).status, 200);
  assert.equal((await callAi(h, "u1", "ask")).body.quota.usage.credits, 4);

  // 처리 중에 차감량이 바뀌어도 차감한 4만 돌려줍니다.
  h.gemini = async () => {
    await setAskCost(2);
    return geminiError(503);
  };
  await callAi(h, "u1", "ask");
  assert.equal(h.usage("u1")[0].credits, 4);
});

for (const source of ["url", "image"]) {
  workerTest(`credits: a new ${source} scrap is saved without AI when credits run out`, { FREE_DAILY_CREDITS: "0" }, async (h) => {
    h.youtube = () => youtubeItem("PT2M");
    await h.enqueue("u1", "s1", source === "url" ? { sourceType: "url", url: VIDEO_URL, image: undefined } : {});
    await h.runIngest("u1");
    const doc = h.docs.get("s1");
    assert.equal(doc.status, "ready");
    assert.equal(doc.fullSummary, "");
    assert.match(doc.errorMessage, /AI credits/);
    if (source === "url") assert.equal(doc.title, "Video title");
    assert.equal(h.geminiPayloads.length, 0);
  });
}

workerTest("credits: re-analysis without credits keeps the existing summary", { FREE_DAILY_CREDITS: "0" }, async (h) => {
  h.youtube = () => youtubeItem("PT2M");
  await h.enqueue("u1", "s1", { sourceType: "url", url: VIDEO_URL, image: undefined, mode: "reanalyze" });
  await h.runIngest("u1");
  const doc = h.docs.get("s1");
  assert.equal(doc.status, "failed");
  assert.equal(doc.fullSummary, undefined);
  assert.match(doc.errorMessage, /needs 5, 0 left/);
});

workerTest("image re-analysis without credits keeps the existing summary and thumbnail", { FREE_DAILY_CREDITS: "0" }, async (h) => {
  await h.enqueue("u1", "s1", { mode: "reanalyze", thumbnail: "data:image/webp;base64,AAAA" });
  await h.runIngest("u1");
  const doc = h.docs.get("s1");
  assert.equal(doc.status, "failed");
  assert.equal("fullSummary" in doc || "thumbnail" in doc, false);
});

workerTest("image re-analysis updates the summary but keeps the original title", {}, async (h) => {
  const thumbnail = "data:image/webp;base64,AAAA";
  await h.enqueue("u1", "s1", { mode: "reanalyze", url: VIDEO_URL, thumbnail });
  await h.runIngest("u1");
  const doc = h.docs.get("s1");
  assert.equal(doc.status, "ready");
  assert.equal(doc.title, "AI title");
  assert.equal(doc.fullSummary, "AI summary");
  assert.equal(doc.thumbnail, thumbnail);
  assert.equal("originalTitle" in doc, false);
  assert.ok(h.geminiPayloads[0].contents[0].parts.some((part) => part.inlineData));
});

workerTest("image re-analysis requires an image and AI", {}, async (h) => {
  assert.equal((await h.enqueue("u1", "s1", { mode: "reanalyze", image: undefined })).status, 400);
  assert.equal((await h.enqueue("u1", "s1", { mode: "reanalyze", useAi: false })).status, 400);
});

workerTest("pro notify: request, cancel, admin view and account cleanup", { ADMIN_EMAILS: "boss@example.com", FREE_DAILY_CREDITS: "0" }, async (h) => {
  const set = (enabled) => h.request("u1", "PUT", "/pro-notify", { enabled });
  const adminUsers = async () => (await h.request("boss", "GET", "/admin/users")).body;
  await callAi(h, "u1", "ask");
  await callAi(h, "u2", "ask");

  assert.equal((await set("yes")).status, 400);
  assert.equal((await set(true)).body.quota.proNotify, true);
  assert.equal((await set(true)).status, 200);
  assert.equal((await h.request("u1", "GET", "/quota")).body.proNotify, true);
  let list = await adminUsers();
  assert.equal(list.proNotifyUsers, 1);
  assert.equal(list.users.find((user) => user.uid === "u1").proNotify, true);
  const { body } = await h.request("boss", "GET", "/admin/metrics?days=7");
  assert.deepEqual(body.proInterest, { reachedUsers: 2, requestedUsers: 1, ratePct: 50 });
  assert.equal(body.quotaExceededByType.credits, 2);

  assert.equal((await set(false)).body.quota.proNotify, false);
  assert.equal((await adminUsers()).proNotifyUsers, 0);

  await set(true);
  await h.request("u1", "DELETE", "/account/quota");
  assert.equal((await adminUsers()).proNotifyUsers, 0);
  assert.equal((await h.request("u1", "GET", "/quota")).body.proNotify, false);
});

// Helium 입력 10만 토큰 = $0.15, Flash-Lite 입력 10만 토큰 = $0.03
const COSTLY = { usageMetadata: { promptTokenCount: 100_000, candidatesTokenCount: 0 } };

workerTest("cost cap: switches to the cheap model at half, then stops AI until next month", { FREE_MONTHLY_COST_CENTS: "36" }, async (h) => {
  h.gemini = () => geminiJson({ title: "t", tags: ["a"], fullSummary: "s" }, COSTLY);
  for (let i = 0; i < 4; i += 1) assert.equal((await analyze(h, "u1")).status, 200);
  assert.deepEqual(h.geminiModels, [
    "gemini-helium",
    "gemini-helium",
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash-lite",
  ]);

  const capped = await analyze(h, "u1");
  assert.deepEqual(
    [capped.status, capped.body.quotaType, capped.body.resetAt],
    [429, "monthly_cost", "2026-11-30T22:00:00.000Z"]
  );
  const { body: quota } = await h.request("u1", "GET", "/quota");
  assert.deepEqual([quota.remaining.credits, quota.creditsResetAt], [0, "2026-11-30T22:00:00.000Z"]);

  // 탈퇴 API로 월 한도를 초기화할 수 없고, 링크는 계속 저장됩니다.
  await h.request("u1", "DELETE", "/account/quota");
  mock.timers.setTime(Date.UTC(2026, 10, 10, 22, 1));
  await h.env.QUOTA_GUARD.runAlarm("user:u1");
  assert.equal((await analyze(h, "u1")).body.quotaType, "monthly_cost");
  await runIngestOnce(h, "u1", "s1");
  assert.equal(h.docs.get("s1").status, "ready");

  mock.timers.setTime(Date.UTC(2026, 10, 30, 22, 1));
  assert.equal((await analyze(h, "u1")).status, 200);
  assert.equal(h.geminiModels.at(-1), "gemini-helium");
});

workerTest("free budget: stops AI for every Free user but not Pro, keeps saving links, and resumes", { ADMIN_EMAILS: "boss@example.com", FREE_TOTAL_MONTHLY_COST_CENTS: "30" }, async (h) => {
  h.gemini = () => geminiJson({ title: "t", tags: ["a"], fullSummary: "s" }, COSTLY);
  assert.equal((await h.request("u2", "GET", "/quota")).body.aiPaused, false);
  // Pro 비용은 합산하지 않습니다.
  await h.request("boss", "PUT", "/admin/users/pro1/plan", { plan: "pro" });
  for (let i = 0; i < 3; i += 1) assert.equal((await analyze(h, "pro1")).status, 200);
  assert.equal((await h.request("boss", "GET", "/admin/policy")).body.freeTotalCostMicros, 0);
  await analyze(h, "u1");
  await analyze(h, "u2");
  const calls = h.geminiModels.length;

  // 한 번도 쓰지 않은 사용자도 멈추며, 크레딧은 차감되지 않습니다.
  const refused = await analyze(h, "u3");
  assert.deepEqual(
    [refused.status, refused.body.quotaType, refused.body.resetAt],
    [429, "free_budget", "2026-11-30T22:00:00.000Z"]
  );
  const { body: quota } = await h.request("u3", "GET", "/quota");
  assert.deepEqual(
    [quota.aiPaused, quota.remaining.credits, quota.usage.credits, quota.creditsResetAt],
    [true, 0, 0, "2026-11-30T22:00:00.000Z"]
  );
  assert.equal((await h.request("pro1", "GET", "/quota")).body.aiPaused, false);
  assert.equal((await analyze(h, "pro1")).status, 200);
  await runIngestOnce(h, "u3", "s1");
  assert.equal(h.docs.get("s1").status, "ready");
  assert.equal(h.docs.get("s1").fullSummary, "");
  assert.match(h.docs.get("s1").errorMessage, /paused on the Free plan/);
  assert.equal(h.geminiModels.length, calls + 1); // Pro 요청 1건

  const { body: state } = await h.request("boss", "GET", "/admin/policy");
  assert.deepEqual([state.freeTotalCostMicros, state.effectivePolicy.isFreePaused], [300_000, true]);
  const { body: metrics } = await h.request("boss", "GET", "/admin/metrics?days=7");
  assert.equal(metrics.quotaExceededByType.free_budget, 2);

  // 상한을 올리면 바로 재개되고, 기본값으로 되돌리면 다시 멈춥니다.
  const save = (freeTotalMonthlyCostCents) =>
    h.request("boss", "PUT", "/admin/policy", { ...state.effectivePolicy, freeTotalMonthlyCostCents });
  assert.equal((await save(-1)).body.field, "freeTotalMonthlyCostCents");
  const raised = (await save(46)).body;
  assert.deepEqual(
    [raised.effectivePolicy.isFreePaused, raised.override.isFreePaused],
    [undefined, undefined]
  );
  assert.equal((await analyze(h, "u3")).status, 200);
  const reset = (await h.request("boss", "DELETE", "/admin/policy")).body;
  assert.deepEqual([reset.freeTotalCostMicros, reset.effectivePolicy.isFreePaused], [450_000, true]);
  assert.equal((await analyze(h, "u3")).body.quotaType, "free_budget");

  mock.timers.setTime(Date.UTC(2026, 10, 30, 22, 1));
  assert.equal((await analyze(h, "u3")).status, 200);
});

workerTest("cost cap: failed calls still count, and economy mode never falls back to the costly model", { FREE_MONTHLY_COST_CENTS: "36" }, async (h) => {
  h.gemini = () => json({ candidates: [{ content: { parts: [{ text: "not json" }] } }], ...COSTLY });
  await analyze(h, "u1"); // Helium $0.15 + Flash-Lite $0.03
  assert.equal(h.usage("u1")[0].credits, 0);
  h.geminiModels.length = 0;
  await analyze(h, "u1");
  assert.deepEqual(h.geminiModels, ["gemini-3.5-flash-lite"]);
});

workerTest("credits: the monthly limit spans days, is refunded on failure and resets next month", { FREE_DAILY_CREDITS: "3", FREE_MONTHLY_CREDITS: "4" }, async (h) => {
  const ok = h.gemini;
  h.gemini = () => geminiError(503);
  await analyze(h, "u1");
  h.gemini = ok;
  for (let i = 0; i < 3; i += 1) assert.equal((await analyze(h, "u1")).status, 200);
  assert.equal((await analyze(h, "u1")).body.quotaType, "credits");

  mock.timers.setTime(NOON + DAY);
  assert.equal((await analyze(h, "u1")).status, 200);
  const refused = await analyze(h, "u1");
  assert.deepEqual(
    [refused.body.quotaType, refused.body.limit, refused.body.used, refused.body.resetAt],
    ["monthly_credits", 4, 4, "2026-11-30T22:00:00.000Z"]
  );
  mock.timers.setTime(Date.UTC(2026, 11, 1, 12));
  assert.equal((await analyze(h, "u1")).status, 200);
});

// ---------- 작업별 AI 토큰 사용량

const USAGE = {
  usageMetadata: {
    promptTokenCount: 1000,
    candidatesTokenCount: 50,
    thoughtsTokenCount: 10,
    cachedContentTokenCount: 200,
    promptTokensDetails: [
      { modality: "TEXT", tokenCount: 700 },
      { modality: "AUDIO", tokenCount: 300 },
    ],
  },
};
const SUMMARY = { title: "t", tags: ["a"], fullSummary: "s", answer: "a", content: "c" };
const usageRows = async (h) =>
  (await h.request("boss", "GET", "/admin/metrics?days=7")).body.aiUsage;

workerTest("ai usage: billed failures are counted per model, admins included, without user ids", { ADMIN_EMAILS: "boss@example.com" }, async (h) => {
  // 첫 모델은 형식 오류(토큰은 청구됨), 다음 모델에서 성공
  let calls = 0;
  h.gemini = () => {
    calls += 1;
    return calls === 1
      ? json({ candidates: [{ content: { parts: [{ text: "not json" }] } }], ...USAGE })
      : geminiJson(SUMMARY, USAGE);
  };
  assert.equal((await analyze(h, "boss")).status, 200);
  assert.equal((await analyze(h, "u1")).status, 200);

  const tokens = { inputTokens: 1000, audioTokens: 300, cachedTokens: 200, outputTokens: 60, thinkingTokens: 10 };
  // 캐시되지 않은 입력 800 + 캐시 200 + 출력 60
  const liteCost = (800 * 0.3 + 200 * 0.03 + 60 * 2.5) / 1e6;
  const heliumCost = (1600 * 1.5 + 400 * 0.075 + 120 * 7.5) / 1e6;
  const doubled = Object.fromEntries(Object.entries(tokens).map(([key, n]) => [key, n * 2]));
  assert.deepEqual(await usageRows(h), [
    { task: "summary_text", model: "gemini-3.5-flash-lite", calls: 1, completed: 1, timeouts: 0, ...tokens, costUsd: liteCost },
    { task: "summary_text", model: "gemini-helium", calls: 2, completed: 1, timeouts: 0, ...doubled, costUsd: heliumCost },
  ]);
  const columns = h.env.QUOTA_GUARD.rows("metrics:global", "PRAGMA table_info(ai_usage_daily)");
  assert.ok(!columns.some((column) => /uid|email/.test(column.name)));
});

workerTest("ai usage: each feature is recorded under its own task", { ADMIN_EMAILS: "boss@example.com" }, async (h) => {
  h.gemini = () => geminiJson(SUMMARY, USAGE);
  await analyze(h, "u1", { image: { mimeType: "image/png", data: "A".repeat(32) } });
  h.youtube = () => youtubeItem("PT2M");
  await analyze(h, "u1", { videoUrl: VIDEO_URL });
  h.youtube = () => youtubeItem("PT10M");
  await analyze(h, "u1", { videoUrl: VIDEO_URL });
  assert.equal((await callAi(h, "u1", "ask")).status, 200);
  await runIngestOnce(h, "u1", "s1");
  const rows = await usageRows(h);
  assert.deepEqual(
    rows.map((row) => [row.task, row.completed]),
    [["summary_image", 2], ["video_short", 1], ["video_long", 1], ["ask", 1]]
  );
});

workerTest("ai usage: a failed usage write does not affect the answer", {}, async (h) => {
  h.env.QUOTA_GUARD.intercept = (_name, pathname) => {
    if (pathname === "/metrics/ai-usage") throw new Error("down");
  };
  assert.equal((await analyze(h, "u1")).status, 200);
  assert.ok(h.logs.some((line) => line.includes("ai_usage_write_error")));
});

clockTest("ai usage: timed-out calls are counted without tokens", { ADMIN_EMAILS: "boss@example.com" }, async (h, clock) => {
  h.gemini = (_payload, { signal }) => clock.hang(signal);
  assert.equal((await clock.run(callAi(h, "u1", "ask"))).status, 502);
  const rows = await clock.run(usageRows(h));
  assert.ok(rows.length > 0);
  assert.ok(rows.every((row) => row.timeouts === row.calls && row.completed === 0 && row.inputTokens === 0));
});

// ---------- 약관 동의 강제

workerTest("consent: every feature is blocked until the current terms are accepted", {}, async (h) => {
  const features = [
    ["GET", "/quota"],
    ["POST", "/scraps/ingest"],
    ["POST", "/analyze"],
    ["POST", "/ask"],
    ["POST", "/scrap-chat"],
    ["POST", "/spaces/classify"],
    ["POST", "/spaces/synthesize"],
    ["POST", "/telemetry/events"],
    ["POST", "/ai-reports"],
    ["PUT", "/pro-notify"],
  ];
  // 문서 없음(신규), 동의 기록 없음(기존), 이전 버전 동의
  for (const version of [null, "", "2026-01-01"]) {
    h.termsVersion = () => version;
    for (const [method, path] of features) {
      const res = await h.request("u1", method, path, method === "POST" ? { content: "x" } : undefined);
      assert.equal(res.status, 403, `${path} ${version}`);
      assert.equal(res.body.code, "TERMS_REQUIRED");
    }
  }
  assert.equal(h.geminiPayloads.length, 0);
  assert.deepEqual(h.env.QUOTA_GUARD.rows("policy:global", "SELECT uid FROM user_directory"), []);
  // 동의하지 않아도 탈퇴는 할 수 있습니다.
  assert.equal((await h.request("u1", "DELETE", "/account/quota")).status, 200);
  assert.equal((await h.request("u1", "POST", "/account/deleted", {})).status, 202);
});

workerTest("consent: a failed check blocks, an accepted one is remembered until deletion", {}, async (h) => {
  h.termsVersion = () => json({}, 500);
  const failed = await h.request("u1", "GET", "/quota");
  assert.deepEqual([failed.status, failed.body.code], [503, "CONSENT_CHECK_FAILED"]);

  h.termsVersion = () => "2026-12-20";
  h.consentLookups = 0;
  assert.equal((await h.request("u1", "GET", "/quota")).status, 200);
  assert.equal((await h.request("u1", "GET", "/quota")).status, 200);
  assert.equal(h.consentLookups, 1);

  h.termsVersion = () => null;
  await h.request("u1", "DELETE", "/account/quota");
  assert.equal((await h.request("u1", "GET", "/quota")).status, 403);
});

// ---------- AI 결과 신고

workerTest("AI reports: saved for admins only, handled, limited and wiped with the account", { ADMIN_EMAILS: "boss@example.com" }, async (h) => {
  const report = { surface: "chat", reason: "offensive", content: " bad answer ", note: "why" };
  const send = (uid, body) => h.request(uid, "POST", "/ai-reports", body);

  assert.equal((await send("u1", report)).status, 201);
  assert.equal((await send("u2", { ...report, content: "x".repeat(5000), note: 1 })).status, 201);
  for (const bad of [{ surface: "x" }, { reason: "x" }, { content: " " }, { content: {} }]) {
    assert.equal((await send("u1", { ...report, ...bad })).status, 400);
  }
  assert.equal((await h.request("u1", "GET", "/ai-reports")).status, 405);
  assert.equal((await h.request("u1", "GET", "/admin/ai-reports")).status, 403);
  assert.equal((await h.request("u1", "DELETE", "/admin/ai-reports?id=x")).status, 403);

  const { body } = await h.request("boss", "GET", "/admin/ai-reports");
  assert.equal(body.total, 2);
  const mine = body.reports.find((item) => item.content === "bad answer");
  assert.equal(mine.note, "why");
  // 신고자를 알 수 있는 값은 내보내지 않습니다.
  assert.deepEqual(Object.keys(mine).sort(), ["content", "createdAt", "id", "note", "reason", "shareId", "surface"]);
  assert.equal(body.reports.find((item) => item.id !== mine.id).content.length, 4000);

  const handled = await h.request("boss", "DELETE", `/admin/ai-reports?id=${mine.id}`);
  assert.equal(handled.body.total, 1);

  await h.request("u2", "DELETE", "/account/quota");
  assert.equal((await h.request("boss", "GET", "/admin/ai-reports")).body.total, 0);

  for (let i = 0; i < 20; i += 1) assert.equal((await send("u3", report)).status, 201);
  const limited = await send("u3", report);
  assert.deepEqual([limited.status, limited.body.code], [429, "REPORT_LIMIT"]);

  h.env.QUOTA_GUARD.record("metrics:global").db.exec("UPDATE ai_reports SET created_at = created_at - 91 * 86400000");
  assert.equal((await h.request("boss", "GET", "/admin/ai-reports")).body.total, 0);
});

workerTest("share reports: accepted without sign-in, checked against the shared document and limited", { ADMIN_EMAILS: "boss@example.com" }, async (h) => {
  const shareId = "AbCdEfGhIjKlMnOpQrStUv";
  h.sharedSpaces.set(shareId, "공유 제목");
  const send = (body, ip = "198.51.100.1") =>
    h.request("anyone", "POST", "/share-reports", body, { Authorization: "", "CF-Connecting-IP": ip });
  const report = { shareId, reason: "illegal", note: " why ", title: "forged", content: "forged" };

  assert.equal((await send(report)).status, 201);
  for (const bad of [{ shareId: "x" }, { shareId: "../users/abcdefghijkl" }, { reason: "inaccurate" }]) {
    assert.equal((await send({ ...report, ...bad })).status, 400);
  }
  assert.equal((await send({ ...report, shareId: "Z".repeat(22) })).status, 404);
  assert.equal((await h.request("u1", "GET", "/share-reports")).status, 405);
  assert.equal((await h.request("u1", "POST", "/share-reports", report, { Origin: "https://evil.example" })).status, 403);

  const list = async () => (await h.request("boss", "GET", "/admin/ai-reports")).body;
  const { total, reports } = await list();
  assert.equal(total, 1);
  const { surface, reason, note, content } = reports[0];
  assert.deepEqual(
    { surface, reason, note, content, shareId: reports[0].shareId },
    { surface: "share", reason: "illegal", note: "why", content: "공유 제목", shareId }
  );
  assert.equal("uid_hash" in reports[0], false);

  // 같은 IP는 분당 5건까지입니다.
  const statuses = [];
  for (let i = 0; i < 6; i += 1) statuses.push((await send(report, "198.51.100.2")).status);
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
  // 공간별 하루 한도를 넘으면 저장하지 않지만 신고자에게는 접수된 것으로 답합니다.
  for (let i = 0; i < 20; i += 1) assert.equal((await send(report, `203.0.113.${i}`)).status, 201);
  assert.equal((await list()).total, 20);

  h.sharedSpaces.set(shareId, new Response("{}", { status: 500 }));
  assert.equal((await send(report, "198.51.100.3")).status, 503);

  assert.equal((await h.request("boss", "DELETE", `/admin/ai-reports?id=${reports[0].id}`)).body.total, 19);
});

workerTest("client errors: counted by type and location for admins", { ADMIN_EMAILS: "boss@example.com" }, async (h) => {
  const events = [
    { name: "client_error", subKey: "r-typeerror-index-1-2" },
    { name: "client_error", subKey: "r-typeerror-index-1-2" },
    { name: "client_error", subKey: "e-error-index-3-4" },
  ];
  assert.equal((await h.request("u1", "POST", "/telemetry/events", { events })).status, 202);
  const { body } = await h.request("boss", "GET", "/admin/metrics?days=7");
  assert.deepEqual(body.clientErrors, [
    { subKey: "r-typeerror-index-1-2", count: 2 },
    { subKey: "e-error-index-3-4", count: 1 },
  ]);
  // 오류는 이용한 것이 아니므로 재방문 집계에 넣지 않습니다.
  assert.deepEqual(h.env.QUOTA_GUARD.rows("metrics:global", "SELECT * FROM metric_user_cohort"), []);
});

// ---------- 앱 최소 버전

workerTest("health: minimum app version is off by default", {}, async (h) => {
  const { status, body } = await h.request("u1", "GET", "/health");
  assert.equal(status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.app.android.minVersionCode, 0);
  assert.match(body.app.android.updateUrl, /^https:\/\/play\.google\.com\//);
});

workerTest(
  "health: minimum app version comes from the environment",
  { MIN_ANDROID_VERSION_CODE: "8", ANDROID_UPDATE_URL: "https://example.com/app" },
  async (h) => {
    const { body } = await h.request("u1", "GET", "/health");
    assert.deepEqual(body.app.android, {
      minVersionCode: 8,
      updateUrl: "https://example.com/app",
    });
  }
);

// ---------- App Check

const APP_ORIGIN = "https://app.ohmyscrap.app";
const IOS_APP_ORIGIN = "capacitor://app.ohmyscrap.app";
const withAppCheck = (token) => ({ "X-Firebase-AppCheck": token });
const askQuota = (h, headers) => h.request("u1", "GET", "/quota", undefined, headers);
const analyzeWith = (h, headers, uid = "u1") =>
  h.request(uid, "POST", "/analyze", { content: "text", language: "en" }, headers);

// 공개 키 캐시가 비어 있어야 하므로 다른 App Check 테스트보다 먼저 실행합니다.
workerTest("app check: enforce lets requests through when Google keys are unavailable", { APP_CHECK_MODE: "enforce" }, async (h) => {
  h.appCheckJwks = () => json({}, 500);
  assert.equal((await analyzeWith(h, withAppCheck(await signAppCheckToken()))).status, 200);
  assert.ok(h.logs.some((line) => line.includes("app_check_unavailable")));
  assert.equal((await analyzeWith(h)).status, 403);
});

workerTest(
  "app check: monitor never blocks and counts results by client",
  { APP_CHECK_MODE: "monitor", ADMIN_EMAILS: "boss@example.com", ALLOWED_ORIGINS: `https://ohmyscrap.app,${APP_ORIGIN}` },
  async (h) => {
    assert.equal((await askQuota(h, withAppCheck(await signAppCheckToken()))).status, 200);
    assert.equal((await askQuota(h)).status, 200);
    assert.equal((await askQuota(h, withAppCheck("broken"))).status, 200);
    assert.equal((await askQuota(h, { Origin: APP_ORIGIN })).status, 200);

    const { body } = await h.request("boss", "GET", "/admin/metrics?days=7");
    assert.deepEqual(body.appCheck, {
      web: { valid: 1, missing: 1, invalid: 1, unavailable: 0 },
      app: { valid: 0, missing: 1, invalid: 0, unavailable: 0 },
    });
    assert.equal(body.overview.activeUsers, 0);
  }
);

workerTest(
  "origin: the Android and iOS apps are allowed and counted as the app, other hosts are not",
  { APP_CHECK_MODE: "monitor", ADMIN_EMAILS: "boss@example.com", ALLOWED_ORIGINS: undefined },
  async (h) => {
    for (const Origin of [APP_ORIGIN, IOS_APP_ORIGIN]) {
      assert.equal((await askQuota(h, { Origin })).status, 200);
    }
    for (const Origin of ["capacitor://localhost", "capacitor://app.ohmyscrap.app.evil.com", "http://app.ohmyscrap.app"]) {
      assert.equal((await askQuota(h, { Origin })).status, 403);
    }
    const { body } = await h.request("boss", "GET", "/admin/metrics?days=7", undefined, { Origin: "https://ohmyscrap.app" });
    assert.equal(body.appCheck.app.missing, 2);

    // 운영 설정(wrangler.toml)에도 두 앱의 주소가 있어야 합니다.
    const toml = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
    const origins = toml.match(/^ALLOWED_ORIGINS = "([^"]+)"/m)[1].split(",");
    assert.ok(origins.includes(APP_ORIGIN) && origins.includes(IOS_APP_ORIGIN));
  }
);

workerTest("app check: enforce rejects missing, forged and expired tokens before using credits", { APP_CHECK_MODE: "enforce" }, async (h) => {
  const nowSec = Math.floor(Date.now() / 1000);
  const valid = await signAppCheckToken();
  const [head, , signature] = valid.split(".");
  const [, otherPayload] = (await signAppCheckToken({ sub: "other" })).split(".");
  const bad = [
    undefined,
    "broken",
    `${head}.${otherPayload}.${signature}`,
    await signAppCheckToken({ exp: nowSec - 1 }),
    await signAppCheckToken({ aud: ["projects/1"] }),
    await signAppCheckToken({ iss: "https://firebaseappcheck.googleapis.com/1" }),
    await signAppCheckToken({}, { typ: "other" }),
  ];
  for (const token of bad) {
    const res = await h.request("u1", "POST", "/analyze", { content: "text", language: "en" }, token ? withAppCheck(token) : {});
    assert.deepEqual([res.status, res.body.code], [403, "APP_CHECK_REQUIRED"]);
  }
  assert.deepEqual(h.usage("u1"), []);
  assert.equal(h.geminiPayloads.length, 0);

  const ok = await h.request("u1", "POST", "/analyze", { content: "text", language: "en" }, withAppCheck(valid));
  assert.equal(ok.status, 200);
});

workerTest("app check: enforce keeps account deletion available", { APP_CHECK_MODE: "enforce" }, async (h) => {
  assert.equal((await h.request("u1", "DELETE", "/account/quota")).status, 200);
});

workerTest(
  "app check: admins see the last failure and can allow the user for 7 days",
  { APP_CHECK_MODE: "enforce", ADMIN_EMAILS: "boss@example.com", ALLOWED_ORIGINS: `https://ohmyscrap.app,${APP_ORIGIN}` },
  async (h) => {
    const uid = "blocked-user";
    const detail = async () => (await h.request("boss", "GET", `/admin/users/${uid}`)).body.appCheck;
    const allow = (exempt, as = "boss") => h.request(as, "PUT", `/admin/users/${uid}/app-check`, { exempt });
    const fromApp = { Origin: APP_ORIGIN, "X-App-Check-Status": "timeout;10" };
    assert.deepEqual(await detail(), { lastFailure: null, exemptUntil: null });

    const rejected = await analyzeWith(h, fromApp, uid);
    assert.deepEqual(
      [rejected.status, rejected.body.reason, rejected.body.supportCode],
      [403, "timeout", "AC-2"]
    );
    assert.deepEqual((await detail()).lastFailure, {
      reason: "timeout",
      supportCode: "AC-2",
      client: "app",
      appBuild: 10,
      at: new Date(NOON).toISOString(),
    });

    // 막힌 사용자도 크레딧을 조회할 수 있고, 그래서 관리자 목록에서 찾을 수 있습니다.
    assert.equal((await h.request(uid, "GET", "/quota", undefined, fromApp)).status, 200);
    const { body } = await h.request("boss", "GET", `/admin/users?q=${uid}`);
    assert.equal(body.users[0].uid, uid);

    // 상태 헤더가 없는 구버전과 허용 목록에 없는 값은 같은 원인으로 봅니다.
    assert.equal((await analyzeWith(h, {}, uid)).body.supportCode, "AC-4");
    assert.equal((await analyzeWith(h, { "X-App-Check-Status": "<b>;1" }, uid)).body.supportCode, "AC-4");
    assert.equal((await analyzeWith(h, withAppCheck("broken"), uid)).body.supportCode, "AC-5");

    assert.equal((await allow(true, uid)).status, 403);
    assert.equal((await allow("yes")).status, 400);
    assert.equal((await allow(true)).body.appCheck.exemptUntil, new Date(NOON + 7 * DAY).toISOString());
    assert.equal((await analyzeWith(h, {}, uid)).status, 200);
    assert.equal((await allow(false)).body.appCheck.exemptUntil, null);
    assert.equal((await analyzeWith(h, {}, uid)).status, 403);

    await allow(true);
    mock.timers.setTime(NOON + 7 * DAY);
    assert.equal((await analyzeWith(h, {}, uid)).status, 403);

    // 다른 종류에서 성공하면 남고, 같은 종류에서 성공하면 지웁니다.
    const valid = withAppCheck(await signAppCheckToken());
    assert.equal((await analyzeWith(h, { ...valid, Origin: APP_ORIGIN }, uid)).status, 200);
    assert.equal((await detail()).lastFailure.client, "web");
    assert.equal((await analyzeWith(h, valid, uid)).status, 200);
    assert.equal((await detail()).lastFailure, null);

    await analyzeWith(h, {}, uid);
    await allow(true);
    await h.request(uid, "DELETE", "/account/quota");
    assert.deepEqual(await detail(), { lastFailure: null, exemptUntil: null });
  }
);

workerTest("app check: nothing is recorded before the user agrees to the terms", { APP_CHECK_MODE: "enforce", ADMIN_EMAILS: "boss@example.com" }, async (h) => {
  h.termsVersion = () => null;
  assert.equal((await analyzeWith(h, {}, "new-user")).body.code, "TERMS_REQUIRED");
  const { body } = await h.request("boss", "GET", "/admin/users/new-user");
  assert.equal(body.appCheck.lastFailure, null);
});

workerTest("app check: enforce never blocks admins but still records the failure", { APP_CHECK_MODE: "enforce", ADMIN_EMAILS: "boss@example.com" }, async (h) => {
  assert.equal((await analyzeWith(h, {}, "boss")).status, 200);
  assert.equal((await analyzeWith(h, {}, "not-boss")).status, 403);
  const { body } = await h.request("boss", "GET", "/admin/users/boss");
  assert.equal(body.appCheck.lastFailure.supportCode, "AC-4");
});
