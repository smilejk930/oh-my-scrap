import { getProxyBaseUrl, getAuthHeaders, fetchWithTimeout } from "./scraper";

// Worker의 src/aiReports.js와 같아야 합니다.
export const AI_REPORT_REASONS = ["offensive", "dangerous", "inaccurate", "other"];
export const AI_REPORT_NOTE_MAX_LENGTH = 500;

/**
 * AI 결과를 운영자에게 신고합니다 (POST /ai-reports).
 * @param {{ surface: "summary" | "chat" | "ask" | "insight", reason: string, content: string, note?: string }} report
 */
export const sendAiReport = async ({ surface, reason, content, note = "" }) => {
  const response = await fetchWithTimeout(
    `${getProxyBaseUrl()}/ai-reports`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await getAuthHeaders()) },
      body: JSON.stringify({ surface, reason, content: content.slice(0, 4000), note }),
    },
    10000
  );
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const error = new Error(body?.error || `HTTP ${response.status}`);
    error.code = body?.code;
    throw error;
  }
};
