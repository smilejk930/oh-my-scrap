/**
 * 실제 `src/index.js`의 라우팅과 Durable Object 클래스를 외부 호출 없이 Node에서 실행하는 테스트 환경입니다.
 * `cloudflare:workers`, DO 스토리지(`node:sqlite`), Firestore·YouTube·Gemini·JWKS 응답을 모의합니다.
 */
import { Buffer } from "node:buffer";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";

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

export const signIdToken = async (uid, claims = {}) => {
  const nowSec = Math.floor(Date.now() / 1000);
  const input = `${encodePart({ alg: "RS256", kid: KEY_ID })}.${encodePart({
    aud: PROJECT_ID,
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    sub: uid,
    iat: nowSec,
    exp: nowSec + 3600,
    email: `${uid}@example.com`,
    email_verified: true,
    ...claims,
  })}`;
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(input)
  );
  return `${input}.${Buffer.from(signature).toString("base64url")}`;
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

export const createHarness = (envOverrides = {}) => {
  const env = {
    ALLOWED_ORIGINS: ORIGIN,
    FIREBASE_PROJECT_ID: PROJECT_ID,
    GEMINI_API_KEY: "test-gemini",
    YOUTUBE_API_KEY: "test-youtube",
    AI_RATE_LIMIT_PER_MIN: "1000",
    IP_RATE_LIMIT_PER_MIN: "1000",
    ...envOverrides,
  };
  env.QUOTA_GUARD = new FakeNamespace(workerModule.QuotaGuard, () => env);
  env.SCRAP_INGEST = new FakeNamespace(workerModule.ScrapIngest, () => env);

  const harness = {
    env,
    docs: new Map(),
    /** (fields, scrapId) => Response | undefined. throw하면 네트워크 오류로 처리됩니다. */
    onPatch: null,
    /** videoId => YouTube Data API 응답 본문 또는 Response */
    youtube: () => ({ items: [] }),
    /** (payload) => Response */
    gemini: () =>
      json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    title: "AI title",
                    tags: ["tag"],
                    contentType: "video",
                    fullSummary: "AI summary",
                  }),
                },
              ],
            },
          },
        ],
      }),
    geminiPayloads: [],
    youtubeLookups: [],
    patches: [],
    logs: [],
  };

  const handleFirestore = async (url, init) => {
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
      harness.geminiPayloads.push(payload);
      return harness.gemini(payload);
    }
    if (url.pathname.startsWith("/service_accounts/")) return json({ keys: [publicJwk] });
    if (url.pathname === "/youtube/v3/videos") {
      const videoId = url.searchParams.get("id");
      harness.youtubeLookups.push(videoId);
      const result = harness.youtube(videoId);
      return result instanceof Response ? result : json(result);
    }
    if (url.pathname === "/oembed") return json({ title: "Video title", author_name: "Channel" });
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

  harness.request = async (uid, method, path, body) => {
    const pending = [];
    const response = await workerModule.default.fetch(
      new Request(`https://api.ohmyscrap.app${path}`, {
        method,
        headers: {
          Origin: ORIGIN,
          Authorization: `Bearer ${await signIdToken(uid)}`,
          "CF-Connecting-IP": "203.0.113.7",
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
      `SELECT day_key AS day, analyze_count AS analyze, video_multimodal_count AS video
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
