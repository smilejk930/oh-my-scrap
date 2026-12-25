/**
 * 실제 `src/index.js`의 라우팅과 Durable Object 클래스를 외부 호출 없이 Node에서 실행하는 테스트 환경입니다.
 * `cloudflare:workers`, DO 스토리지(`node:sqlite`), Firestore·YouTube·Gemini·JWKS 응답을 모의합니다.
 */
import { Buffer } from "node:buffer";
import { setImmediate } from "node:timers";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

const CLOUDFLARE_STUB_URL = `data:text/javascript,${encodeURIComponent(
  "export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"
)}`;

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === "cloudflare:workers"
      ? { url: CLOUDFLARE_STUB_URL, shortCircuit: true }
      : nextResolve(specifier, context),
});

const workerModule = await import("../../src/index.js");
const { forgetConsent, REQUIRED_TERMS_VERSION } = await import("../../src/consent.js");

const PROJECT_ID = "oh-my-scrap";
const ORIGIN = "https://ohmyscrap.app";
const KEY_ID = "test-key";

const { publicKey, privateKey } = await crypto.subtle.generateKey(
  {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  },
  true,
  ["sign", "verify"]
);
const publicJwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: KEY_ID };

const encodePart = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

const signJwt = async (header, payload) => {
  const input = `${encodePart(header)}.${encodePart(payload)}`;
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(input)
  );
  return `${input}.${Buffer.from(signature).toString("base64url")}`;
};

export const signIdToken = async (uid, claims = {}) => {
  const nowSec = Math.floor(Date.now() / 1000);
  return signJwt(
    { alg: "RS256", kid: KEY_ID },
    {
      aud: PROJECT_ID,
      iss: `https://securetoken.google.com/${PROJECT_ID}`,
      sub: uid,
      iat: nowSec,
      exp: nowSec + 3600,
      email: `${uid}@example.com`,
      email_verified: true,
      firebase: { identities: { "google.com": [`google-${uid}`] } },
      ...claims,
    }
  );
};

const PROJECT_NUMBER = "157819867710";

export const signAppCheckToken = async (claims = {}, { typ = "JWT" } = {}) => {
  const nowSec = Math.floor(Date.now() / 1000);
  return signJwt(
    { alg: "RS256", typ, kid: KEY_ID },
    {
      iss: `https://firebaseappcheck.googleapis.com/${PROJECT_NUMBER}`,
      aud: [`projects/${PROJECT_NUMBER}`, `projects/${PROJECT_ID}`],
      sub: "1:157819867710:web:test",
      iat: nowSec,
      exp: nowSec + 3600,
      ...claims,
    }
  );
};

const createStorage = (record) => {
  const { db } = record;
  return {
    sql: {
      exec(query, ...params) {
        if (params.length === 0 && /;\s*\S/.test(query.trim())) {
          db.exec(query);
          return { toArray: () => [] };
        }
        const stmt = db.prepare(query);
        if (/^\s*(SELECT|PRAGMA|WITH)\b/i.test(query)) {
          const rows = stmt.all(...params).map((row) => ({ ...row }));
          return { toArray: () => rows };
        }
        stmt.run(...params);
        return { toArray: () => [] };
      },
    },
    transactionSync(fn) {
      db.exec("BEGIN");
      try {
        const result = fn();
        db.exec("COMMIT");
        return result;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    getAlarm: async () => record.alarmAt,
    setAlarm: async (at) => {
      record.alarmAt = Number(at);
    },
    deleteAlarm: async () => {
      record.alarmAt = null;
    },
  };
};

/** 이름별로 인스턴스와 SQLite DB를 유지하는 Durable Object 네임스페이스 모의 객체 */
class FakeNamespace {
  constructor(DurableClass, getEnv) {
    this.DurableClass = DurableClass;
    this.getEnv = getEnv;
    this.records = new Map();
    /** (name, pathname, request) => Response | undefined. 실패 주입용 */
    this.intercept = null;
    this.requests = [];
  }

  record(name) {
    if (!this.records.has(name)) {
      this.records.set(name, { db: new DatabaseSync(":memory:"), alarmAt: null, instance: null });
    }
    return this.records.get(name);
  }

  instance(name) {
    const record = this.record(name);
    if (!record.instance) {
      record.instance = new this.DurableClass(
        { storage: createStorage(record), waitUntil: (p) => p?.catch?.(() => {}) },
        this.getEnv()
      );
    }
    return record.instance;
  }

  /** DO가 메모리만 잃고 다시 시작된 상황(크래시·배포)을 만듭니다. */
  restart(name) {
    this.record(name).instance = null;
  }

  rows(name, query, ...params) {
    this.instance(name);
    return this.record(name)
      .db.prepare(query)
      .all(...params)
      .map((row) => ({ ...row }));
  }

  async runAlarm(name) {
    this.record(name).alarmAt = null;
    await this.instance(name).alarm();
  }

  idFromName(name) {
    return name;
  }

  get(name) {
    return {
      fetch: async (url, init = {}) => {
        const request = new Request(url, init);
        const { pathname } = new URL(url);
        this.requests.push({ name, pathname, method: request.method });
        const work = (async () =>
          (await this.intercept?.(name, pathname, request)) ||
          this.instance(name).fetch(request))();
        if (!init.signal) return work;
        return Promise.race([
          work,
          new Promise((_, reject) => {
            init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
          }),
        ]);
      },
    };
  }
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const decodeFields = (fields = {}) =>
  Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [
      key,
      value.timestampValue ?? value.stringValue ?? value.integerValue ?? null,
    ])
  );

/** 모든 AI 엔드포인트의 응답 검증을 통과하는 결과 */
const AI_RESULT = {
  title: "AI title",
  tags: ["tag"],
  contentType: "video",
  fullSummary: "AI summary",
  answer: "AI answer",
  content: "AI content",
  assignments: [],
  newSpaceSuggestions: [],
};

export const geminiJson = (result, extra = {}) =>
  json({
    candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] }, finishReason: "STOP" }],
    ...extra,
  });

/**
 * `AbortSignal.timeout`과 `setTimeout`을 가짜 시계로 바꿉니다. `mock.timers`의 Date가 켜져 있어야 합니다.
 * hang()으로 멈춘 호출이나 대기가 있을 때만 다음 타이머 시각으로 시계를 넘기므로, 실제로 진행 중인 작업을 앞지르지 않습니다.
 */
export const createVirtualClock = () => {
  const original = { timeout: AbortSignal.timeout, setTimeout: globalThis.setTimeout };
  const timers = [];
  let waiting = 0;
  const addTimer = (delayMs, fire) => timers.push({ at: Date.now() + delayMs, fire });

  AbortSignal.timeout = (delayMs) => {
    const controller = new AbortController();
    addTimer(delayMs, () =>
      controller.abort(new DOMException("The operation timed out", "TimeoutError"))
    );
    return controller.signal;
  };
  globalThis.setTimeout = (fn, delayMs = 0) => {
    waiting += 1;
    addTimer(delayMs, () => {
      waiting -= 1;
      fn();
    });
  };

  return {
    hang: (signal) => {
      waiting += 1;
      return new Promise((_, reject) => {
        signal.addEventListener(
          "abort",
          () => {
            waiting -= 1;
            reject(signal.reason);
          },
          { once: true }
        );
      });
    },
    async run(promise) {
      let done = false;
      const settled = promise.finally(() => {
        done = true;
      });
      settled.catch(() => {});
      while (!done) {
        await new Promise((resolve) => setImmediate(resolve));
        // 남은 타이머가 없으면 실제로 진행 중인 작업이 끝나기를 기다립니다.
        if (done || waiting === 0 || timers.length === 0) continue;
        timers.sort((a, b) => a.at - b.at);
        const next = timers.shift();
        if (next.at > Date.now()) mock.timers.setTime(next.at);
        next.fire();
      }
      return settled;
    },
    dispose() {
      AbortSignal.timeout = original.timeout;
      globalThis.setTimeout = original.setTimeout;
    },
  };
};

export const createHarness = (envOverrides = {}) => {
  const env = {
    ALLOWED_ORIGINS: ORIGIN,
    FIREBASE_PROJECT_ID: PROJECT_ID,
    FIREBASE_PROJECT_NUMBER: PROJECT_NUMBER,
    GEMINI_API_KEY: "test-gemini",
    YOUTUBE_API_KEY: "test-youtube",
    AI_RATE_LIMIT_PER_MIN: "1000",
    IP_RATE_LIMIT_PER_MIN: "1000",
    ...envOverrides,
  };
  env.QUOTA_GUARD = new FakeNamespace(workerModule.QuotaGuard, () => env);
  env.SCRAP_INGEST = new FakeNamespace(workerModule.ScrapIngest, () => env);
  env.CHAT_HISTORY = new FakeNamespace(workerModule.ChatHistory, () => env);
  if (env.GEMINI_RELAY) env.GEMINI_RELAY = new FakeNamespace(workerModule.GeminiRelay, () => env);

  const harness = {
    env,
    docs: new Map(),
    /** shareId => 공유 공간 제목 또는 Response */
    sharedSpaces: new Map(),
    /** uid => ID 토큰에 덧씌울 클레임 */
    claims: () => ({}),
    /** uid => users 문서의 termsVersion. null이면 문서 없음, Response면 그대로 반환 */
    termsVersion: () => REQUIRED_TERMS_VERSION,
    consentLookups: 0,
    appCheckJwks: () => json({ keys: [publicJwk] }),
    /** (fields, scrapId) => Response | undefined. throw하면 네트워크 오류로 처리됩니다. */
    onPatch: null,
    /** videoId => YouTube Data API 응답 본문 또는 Response */
    youtube: () => ({ items: [] }),
    oembed: () => json({ title: "Video title", author_name: "Channel" }),
    /** (payload, { model, signal }) => Response */
    gemini: () => geminiJson(AI_RESULT),
    geminiPayloads: [],
    geminiModels: [],
    youtubeLookups: [],
    patches: [],
    logs: [],
  };

  const handleFirestore = async (url, init) => {
    if (url.pathname.includes("/documents/users/")) {
      harness.consentLookups += 1;
      const version = harness.termsVersion(decodeURIComponent(url.pathname.split("/").pop()));
      if (version instanceof Response) return version;
      if (version === null) return json({ error: { message: "not found" } }, 404);
      return json({ fields: version ? { termsVersion: { stringValue: version } } : {} });
    }
    if (url.pathname.includes("/documents/sharedSpaces/")) {
      const title = harness.sharedSpaces.get(url.pathname.split("/").pop());
      if (title instanceof Response) return title;
      if (title === undefined) return json({ error: { message: "not found" } }, 404);
      return json({ fields: { title: { stringValue: title } } });
    }
    const scrapId = url.pathname.split("/").pop();
    const doc = harness.docs.get(scrapId);
    if ((init.method || "GET") === "GET") {
      if (!doc) return json({ error: { message: "denied" } }, 403);
      return json({
        fields: {
          status: { stringValue: doc.status },
          ...(doc.updatedAt ? { updatedAt: { timestampValue: doc.updatedAt } } : {}),
        },
      });
    }
    const fields = decodeFields(JSON.parse(init.body).fields);
    harness.patches.push({ scrapId, fields });
    const injected = await harness.onPatch?.(fields, scrapId);
    if (injected) return injected;
    if (!doc) return json({ error: { message: "not found" } }, 404);
    Object.assign(doc, fields);
    return json({});
  };

  const fakeFetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "firestore.googleapis.com") return handleFirestore(url, init);
    if (url.hostname === "generativelanguage.googleapis.com") {
      const payload = JSON.parse(init.body);
      const model = url.pathname.match(/models\/(.+):generateContent$/)[1];
      harness.geminiPayloads.push(payload);
      harness.geminiModels.push(model);
      return harness.gemini(payload, { model, signal: init.signal });
    }
    if (url.hostname === "firebaseappcheck.googleapis.com") return harness.appCheckJwks();
    if (url.pathname.startsWith("/service_accounts/")) return json({ keys: [publicJwk] });
    if (url.pathname === "/youtube/v3/videos") {
      const videoId = url.searchParams.get("id");
      harness.youtubeLookups.push(videoId);
      const result = harness.youtube(videoId);
      return result instanceof Response ? result : json(result);
    }
    if (url.pathname === "/oembed") return harness.oembed();
    if (harness.page) return harness.page(url);
    throw new Error(`Unexpected external request: ${url.hostname}${url.pathname}`);
  };

  const originalFetch = globalThis.fetch;
  const originalConsole = { warn: console.warn, error: console.error };
  globalThis.fetch = fakeFetch;
  console.warn = (line) => harness.logs.push(String(line));
  console.error = (line) => harness.logs.push(String(line));
  harness.dispose = () => {
    globalThis.fetch = originalFetch;
    Object.assign(console, originalConsole);
  };

  const seenUids = new Set();
  harness.request = async (uid, method, path, body, headers = {}) => {
    // 동의 캐시는 모듈 전역이므로 하네스마다 처음 쓰는 사용자는 비우고 시작합니다.
    if (!seenUids.has(uid)) forgetConsent(uid);
    seenUids.add(uid);
    const pending = [];
    const response = await workerModule.default.fetch(
      new Request(`https://api.ohmyscrap.app${path}`, {
        method,
        headers: {
          Origin: ORIGIN,
          Authorization: `Bearer ${await signIdToken(uid, harness.claims(uid))}`,
          "CF-Connecting-IP": "203.0.113.7",
          ...headers,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      env,
      { waitUntil: (promise) => pending.push(promise) }
    );
    await Promise.allSettled(pending);
    return { status: response.status, body: await response.json() };
  };

  harness.usage = (uid) =>
    env.QUOTA_GUARD.rows(
      `user:${uid}`,
      `SELECT day_key AS day, credits_used AS credits, video_multimodal_count AS video
       FROM daily_usage ORDER BY day_key`
    );

  /** 문서를 만들고 /scraps/ingest로 작업을 접수합니다. 처리는 runIngest에서 실행됩니다. */
  harness.enqueue = async (uid, scrapId, body = {}) => {
    harness.docs.set(scrapId, { status: "pending" });
    return harness.request(uid, "POST", "/scraps/ingest", {
      scrapId,
      sourceType: "image",
      image: { mimeType: "image/png", data: "A".repeat(32) },
      ...body,
    });
  };
  harness.runIngest = (uid) => env.SCRAP_INGEST.runAlarm(`ingest:${uid}`);
  harness.jobs = (uid) =>
    env.SCRAP_INGEST.rows(`ingest:${uid}`, "SELECT * FROM ingest_jobs ORDER BY id");
  harness.ingestAlarmAt = (uid) => env.SCRAP_INGEST.record(`ingest:${uid}`).alarmAt;
  return harness;
};

export const youtubeItem = (duration, description = "") => ({
  items: [{ snippet: { title: "Video title", description }, contentDetails: { duration } }],
});

export { json };
