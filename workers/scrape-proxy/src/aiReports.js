/**
 * AI 결과와 공유 공간 신고. 운영자가 확인할 수 있도록 신고한 내용을 `metrics:global` DO에 90일간 보관합니다.
 * AI 결과 신고자는 `uid_hash`로만 구분하며(하루 한도·탈퇴 시 삭제용) 관리자에게도 보여주지 않습니다.
 * 공유 공간은 로그인 없이 신고할 수 있으므로 신고자를 남기지 않고, 공간별 하루 한도로 남용을 막습니다.
 */
import { SHARE_ID_REGEX, UID_HASH_REGEX } from "./metrics.js";

const SURFACES = new Set(["summary", "chat", "ask", "insight"]);
const REASONS = new Set(["offensive", "dangerous", "inaccurate", "other"]);
const SHARE_REASONS = new Set(["illegal", "offensive", "rights", "spam", "other"]);
const MAX_CONTENT_LENGTH = 4000;
const MAX_NOTE_LENGTH = 500;
const MAX_REPORTS_PER_DAY = 20;
const MAX_SHARE_REPORTS_PER_DAY = 20;
const MAX_LISTED_REPORTS = 100;
const DAY_MS = 86400000;
const RETENTION_MS = 90 * DAY_MS;

const cleanText = (value, maxLength) =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

/** 요청 본문을 검증합니다. 잘못된 값이면 null을 반환합니다. */
export const normalizeAiReport = (body) => {
  const content = cleanText(body?.content, MAX_CONTENT_LENGTH);
  if (!SURFACES.has(body?.surface) || !REASONS.has(body?.reason) || !content) return null;
  return {
    surface: body.surface,
    reason: body.reason,
    content,
    note: cleanText(body.note, MAX_NOTE_LENGTH),
  };
};

export const normalizeShareReport = (body) => {
  const shareId = cleanText(body?.shareId, 64);
  if (!SHARE_ID_REGEX.test(shareId) || !SHARE_REASONS.has(body?.reason)) return null;
  return { shareId, reason: body.reason, note: cleanText(body.note, MAX_NOTE_LENGTH) };
};

export const ensureAiReportsSchema = (sql) => {
  sql.exec(`
    CREATE TABLE IF NOT EXISTS ai_reports (
      id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      uid_hash TEXT NOT NULL,
      surface TEXT NOT NULL,
      reason TEXT NOT NULL,
      content TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_ai_reports_created ON ai_reports (created_at);
  `);
  // 공유 공간 신고에만 채웁니다. 운영 중인 DO의 기존 테이블에도 추가합니다.
  const hasShareId = sql
    .exec("PRAGMA table_info(ai_reports)")
    .toArray()
    .some((col) => col.name === "share_id");
  if (!hasShareId) sql.exec("ALTER TABLE ai_reports ADD COLUMN share_id TEXT NOT NULL DEFAULT ''");
};

export const pruneAiReports = (sql, now) => {
  sql.exec("DELETE FROM ai_reports WHERE created_at < ?", now - RETENTION_MS);
};

const countReports = (sql, where = "", ...params) =>
  Number(sql.exec(`SELECT COUNT(*) AS count FROM ai_reports ${where}`, ...params).toArray()[0].count);

/** @returns {"saved" | "invalid" | "limited"} */
export const addAiReport = (sql, { uidHash, report }, now) => {
  const clean = normalizeAiReport(report);
  if (!clean || !UID_HASH_REGEX.test(uidHash || "")) return "invalid";
  const recent = countReports(sql, "WHERE uid_hash = ? AND created_at > ?", uidHash, now - DAY_MS);
  if (recent >= MAX_REPORTS_PER_DAY) return "limited";
  sql.exec(
    "INSERT INTO ai_reports (id, created_at, uid_hash, surface, reason, content, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
    crypto.randomUUID(),
    now,
    uidHash,
    clean.surface,
    clean.reason,
    clean.content,
    clean.note
  );
  return "saved";
};

/**
 * 공유 공간 신고를 저장합니다. `title`은 신고자가 아니라 Worker가 공유 문서에서 읽은 값입니다.
 * @returns {"saved" | "invalid" | "limited"}
 */
export const addShareReport = (sql, { title, ...report }, now) => {
  const clean = normalizeShareReport(report);
  if (!clean) return "invalid";
  const recent = countReports(sql, "WHERE share_id = ? AND created_at > ?", clean.shareId, now - DAY_MS);
  if (recent >= MAX_SHARE_REPORTS_PER_DAY) return "limited";
  sql.exec(
    "INSERT INTO ai_reports (id, created_at, uid_hash, surface, reason, content, note, share_id) VALUES (?, ?, '', 'share', ?, ?, ?, ?)",
    crypto.randomUUID(),
    now,
    clean.reason,
    cleanText(title, MAX_CONTENT_LENGTH),
    clean.note,
    clean.shareId
  );
  return "saved";
};

export const listAiReports = (sql) => ({
  total: countReports(sql),
  reports: sql
    .exec(
      "SELECT id, created_at AS createdAt, surface, reason, content, note, share_id AS shareId FROM ai_reports ORDER BY created_at DESC LIMIT ?",
      MAX_LISTED_REPORTS
    )
    .toArray(),
});

export const deleteAiReport = (sql, id) => {
  sql.exec("DELETE FROM ai_reports WHERE id = ?", id);
};

export const wipeUserAiReports = (sql, uidHash) => {
  if (UID_HASH_REGEX.test(uidHash)) sql.exec("DELETE FROM ai_reports WHERE uid_hash = ?", uidHash);
};
