/**
 * 스크랩별 AI 대화 기록. 사용자마다 전용 DO(`chat:{uid}`)에 두며, 크레딧을 쓴 답변만 남도록 Worker만 저장합니다.
 * 개수 제한 없이 사용자가 지울 때까지 보관하고, 화면에는 최근 것부터 나눠 보냅니다.
 */
import { DurableObject } from "cloudflare:workers";

const TURN_ID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SCRAP_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
const PAGE_SIZE = 20;
const MAX_ANSWER_LENGTH = 30000;
/** 탈퇴 정리 직후 끝난 답변이 다시 저장되지 않게 막는 시간. 답변 생성 제한 시간보다 깁니다. */
const WIPE_GUARD_MS = 5 * 60 * 1000;
const HISTORY_TIMEOUT_MS = 3000;

export const isChatTurnId = (value) => typeof value === "string" && TURN_ID_REGEX.test(value);
export const isChatScrapId = (value) => typeof value === "string" && SCRAP_ID_REGEX.test(value);

const jsonReply = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const parseFollowUps = (raw) => {
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

export class ChatHistory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS chat_turns (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        scrap_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        note_snippet TEXT NOT NULL DEFAULT '',
        follow_ups TEXT NOT NULL DEFAULT '[]',
        basis TEXT NOT NULL DEFAULT '',
        basis_reason TEXT NOT NULL DEFAULT '',
        general_knowledge INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_chat_turns_scrap ON chat_turns (scrap_id, seq);
      CREATE TABLE IF NOT EXISTS deleted_scraps (scrap_id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS chat_meta (key TEXT PRIMARY KEY, value_int INTEGER NOT NULL);
    `);
    const columns = this.sql.exec("PRAGMA table_info(chat_turns)").toArray();
    if (!columns.some((column) => column.name === "general_knowledge")) {
      this.sql.exec("ALTER TABLE chat_turns ADD COLUMN general_knowledge INTEGER NOT NULL DEFAULT 0");
    }
  }

  /** 스크랩 삭제나 탈퇴 뒤에 끝난 답변은 저장하지 않습니다. */
  isSaveBlocked(scrapId, now) {
    const wiped = this.sql.exec("SELECT value_int FROM chat_meta WHERE key = 'wiped_at'").toArray()[0];
    if (wiped && now - Number(wiped.value_int) < WIPE_GUARD_MS) return true;
    return (
      this.sql.exec("SELECT 1 AS hit FROM deleted_scraps WHERE scrap_id = ?", scrapId).toArray().length > 0
    );
  }

  save(turn) {
    const now = Date.now();
    if (!isChatTurnId(turn?.id) || !isChatScrapId(turn.scrapId) || !turn.question || !turn.answer) {
      return jsonReply({ error: "Invalid turn" }, 400);
    }
    if (this.isSaveBlocked(turn.scrapId, now)) return jsonReply({ saved: false });
    this.sql.exec(
      `INSERT INTO chat_turns
         (id, scrap_id, created_at, question, answer, note_snippet, follow_ups, basis, basis_reason, general_knowledge)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
      turn.id,
      turn.scrapId,
      now,
      turn.question,
      turn.answer.slice(0, MAX_ANSWER_LENGTH),
      turn.noteSnippet === turn.answer ? "" : turn.noteSnippet || "",
      JSON.stringify(turn.followUpSuggestions || []),
      turn.basis || "",
      turn.basisReason || "",
      turn.usedGeneralKnowledge ? 1 : 0
    );
    return jsonReply({ saved: true });
  }

  list(scrapId, before) {
    const rows = this.sql
      .exec(
        `SELECT * FROM chat_turns WHERE scrap_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?`,
        scrapId,
        before,
        PAGE_SIZE + 1
      )
      .toArray();
    const page = rows.slice(0, PAGE_SIZE);
    return jsonReply({
      turns: page.reverse().map((row) => ({
        id: row.id,
        createdAt: Number(row.created_at),
        question: row.question,
        answer: row.answer,
        noteSnippet: row.note_snippet || row.answer,
        followUpSuggestions: parseFollowUps(row.follow_ups),
        basis: row.basis || null,
        basisReason: row.basis_reason || null,
        usedGeneralKnowledge: row.general_knowledge === 1,
      })),
      nextBefore: rows.length > PAGE_SIZE ? Number(page[0].seq) : null,
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/wipe" && request.method === "DELETE") {
      this.storage.transactionSync(() => {
        this.sql.exec("DELETE FROM chat_turns");
        this.sql.exec("DELETE FROM deleted_scraps");
        this.sql.exec(
          `INSERT INTO chat_meta (key, value_int) VALUES ('wiped_at', ?)
           ON CONFLICT(key) DO UPDATE SET value_int = excluded.value_int`,
          Date.now()
        );
      });
      return jsonReply({ ok: true });
    }
    if (url.pathname !== "/turns") return jsonReply({ error: "Not Found" }, 404);
    if (request.method === "POST") return this.save(await request.json());

    const scrapId = url.searchParams.get("scrapId");
    if (!isChatScrapId(scrapId)) return jsonReply({ error: "Invalid scrapId" }, 400);

    if (request.method === "GET") {
      const before = Number(url.searchParams.get("before"));
      return this.list(scrapId, Number.isSafeInteger(before) && before > 0 ? before : Number.MAX_SAFE_INTEGER);
    }
    if (request.method === "DELETE") {
      const id = url.searchParams.get("id");
      if (id !== null) {
        this.sql.exec("DELETE FROM chat_turns WHERE scrap_id = ? AND id = ?", scrapId, id);
      } else {
        this.sql.exec("DELETE FROM chat_turns WHERE scrap_id = ?", scrapId);
      }
      if (url.searchParams.get("scrapDeleted") === "1") {
        this.sql.exec("INSERT INTO deleted_scraps (scrap_id) VALUES (?) ON CONFLICT DO NOTHING", scrapId);
      }
      return jsonReply({ ok: true });
    }
    return jsonReply({ error: "Method Not Allowed" }, 405);
  }
}

export const getChatHistoryStub = (env, uid) =>
  env.CHAT_HISTORY.get(env.CHAT_HISTORY.idFromName(`chat:${uid}`));

/** 답변은 이미 만들어졌으므로 저장에 실패해도 예외를 던지지 않고 false를 반환합니다. */
export const saveChatTurn = async (env, uid, turn) => {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await getChatHistoryStub(env, uid).fetch("https://chat-history.internal/turns", {
        method: "POST",
        body: JSON.stringify(turn),
        signal: AbortSignal.timeout(HISTORY_TIMEOUT_MS),
      });
      if (res.ok) return (await res.json()).saved === true;
    } catch {
      // 한 번 더 시도합니다. 같은 id는 한 번만 저장됩니다.
    }
  }
  return false;
};

/** GET·DELETE /scrap-chat/history. 본인의 DO만 열 수 있도록 uid는 검증된 토큰에서만 받습니다. */
export const requestChatHistory = async (env, uid, method, params) => {
  const query = new URLSearchParams();
  for (const key of ["scrapId", "before", "id", "scrapDeleted"]) {
    if (params.has(key)) query.set(key, params.get(key));
  }
  const res = await getChatHistoryStub(env, uid).fetch(`https://chat-history.internal/turns?${query}`, {
    method,
    signal: AbortSignal.timeout(HISTORY_TIMEOUT_MS),
  });
  return { status: res.status, body: await res.json() };
};
