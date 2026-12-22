import { getProxyBaseUrl, getAuthHeaders, fetchWithTimeout } from "./scraper";

// Worker의 src/aiReports.js와 같아야 합니다.
export const AI_REPORT_REASONS = ["offensive", "dangerous", "inaccurate", "other"];
export const SHARE_REPORT_REASONS = ["illegal", "offensive", "rights", "spam", "other"];
export const REPORT_NOTE_MAX_LENGTH = 500;

const postReport = async (path, body, headers = {}) => {
  const response = await fetchWithTimeout(
    `${getProxyBaseUrl()}${path}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    },
    10000
  );
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const error = new Error(data?.error || `HTTP ${response.status}`);
    error.code = data?.code;
    throw error;
  }
};

/**
 * AI 결과를 운영자에게 신고합니다 (POST /ai-reports).
 * @param {{ surface: "summary" | "chat" | "ask" | "insight", reason: string, content: string, note?: string }} report
 */
export const sendAiReport = async ({ surface, reason, content, note = "" }) =>
  postReport(
    "/ai-reports",
    { surface, reason, content: content.slice(0, 4000), note },
    await getAuthHeaders()
  );

/**
 * 공유 공간을 신고합니다 (POST /share-reports). 링크를 받은 사람은 로그인하지 않았을 수 있어 인증 없이 보냅니다.
 * @param {{ shareId: string, reason: string, note?: string }} report
 */
export const sendShareReport = ({ shareId, reason, note = "" }) =>
  postReport("/share-reports", { shareId, reason, note });
