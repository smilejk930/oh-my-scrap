/**
 * AI 결과 신고. 운영자가 확인할 수 있도록 신고한 답변을 `metrics:global` DO에 90일간 보관합니다.
 * 신고자는 `uid_hash`로만 구분하며(하루 한도·탈퇴 시 삭제용) 관리자에게도 보여주지 않습니다.
 */
import { UID_HASH_REGEX } from "./metrics.js";

const SURFACES = new Set(["summary", "chat", "ask", "insight"]);
const REASONS = new Set(["offensive", "dangerous", "inaccurate", "other"]);
const MAX_CONTENT_LENGTH = 4000;
const MAX_NOTE_LENGTH = 500;
const MAX_REPORTS_PER_DAY = 20;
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

export const listAiReports = (sql) => ({
  total: countReports(sql),
  reports: sql
    .exec(
      "SELECT id, created_at AS createdAt, surface, reason, content, note FROM ai_reports ORDER BY created_at DESC LIMIT ?",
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
