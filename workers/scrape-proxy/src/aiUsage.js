/**
 * 작업별 Gemini 토큰 사용량 집계. AI 크레딧 차감량과 가격을 정하기 위한 원가 자료입니다.
 * 사용자 식별자를 받지도 저장하지도 않으므로 관리자 사용분도 함께 셉니다.
 */

export const AI_USAGE_TASKS = [
  "summary_text",
  "summary_url",
  "summary_image",
  "video_short",
  "video_long",
  "ask",
  "chat",
  "space_classify",
  "space_synthesize",
];

/**
 * 유료 Standard 단가(USD, 100만 토큰당). 2026-12-19 https://aistudio.google.com/docs/pricing 기준입니다.
 * 저장된 토큰에 조회할 때 곱하므로, 값을 바꾸면 지난 기간의 예상 비용도 새 단가로 계산됩니다.
 */
const PRICES = {
  "gemini-helium": { input: 1.5, cached: 0.075, output: 7.5 },
  "gemini-3.5-flash-lite": { input: 0.3, cached: 0.03, output: 2.5 },
};

/** 캐시된 토큰은 입력에 포함되어 오므로 빼고 계산합니다. 단가를 모르는 모델은 null입니다. */
export const estimateCostUsd = (row) => {
  const price = PRICES[row.model];
  if (!price) return null;
  const cached = Math.min(row.cachedTokens, row.inputTokens);
  return (
    ((row.inputTokens - cached) * price.input +
      cached * price.cached +
      row.outputTokens * price.output) /
    1_000_000
  );
};

const MODEL_REGEX = /^[a-z0-9.-]{1,60}$/;
const COLUMNS = [
  "calls",
  "completed",
  "timeouts",
  "input_tokens",
  "audio_tokens",
  "cached_tokens",
  "output_tokens",
  "thinking_tokens",
];

const toCount = (value) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 10_000_000) : 0;
};

/**
 * 한 요청에서 쓴 실제 비용(100만분의 1달러). 시간 초과된 호출은 토큰 수를 알 수 없어 빠집니다.
 */
export const sumCostMicros = (calls) =>
  Math.round(
    calls.reduce(
      (sum, call) =>
        sum +
        (estimateCostUsd({
          model: call.model,
          inputTokens: call.input_tokens || 0,
          cachedTokens: call.cached_tokens || 0,
          outputTokens: call.output_tokens || 0,
        }) || 0),
      0
    ) * 1_000_000
  );

/**
 * Gemini `usageMetadata`를 저장할 토큰 수로 바꿉니다. 추론 토큰은 출력 단가로 청구되므로 출력에 포함합니다.
 * 구글이 대신 읽은 페이지 분량(`toolUsePromptTokenCount`)은 `promptTokenCount`에 들어 있지 않으므로 입력에 더합니다.
 */
export const readGeminiUsage = (usage) => {
  const thinking = toCount(usage?.thoughtsTokenCount);
  const details = Array.isArray(usage?.promptTokensDetails) ? usage.promptTokensDetails : [];
  return {
    input_tokens: toCount(usage?.promptTokenCount) + toCount(usage?.toolUsePromptTokenCount),
    audio_tokens: toCount(details.find((d) => d?.modality === "AUDIO")?.tokenCount),
    cached_tokens: toCount(usage?.cachedContentTokenCount),
    output_tokens: toCount(usage?.candidatesTokenCount) + thinking,
    thinking_tokens: thinking,
  };
};

export const ensureAiUsageSchema = (sql) => {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS ai_usage_daily (
      day_key TEXT NOT NULL,
      task TEXT NOT NULL,
      model TEXT NOT NULL,
      ${COLUMNS.map((column) => `${column} INTEGER NOT NULL DEFAULT 0`).join(",\n      ")},
      PRIMARY KEY (day_key, task, model)
    )`
  );
};

export const recordAiUsage = (sql, body, now = Date.now()) => {
  if (!AI_USAGE_TASKS.includes(body?.task) || !Array.isArray(body.calls)) return;
  const dayKey = new Date(now).toISOString().slice(0, 10);
  for (const call of body.calls.slice(0, 10)) {
    if (!MODEL_REGEX.test(call?.model || "")) continue;
    sql.exec(
      `INSERT INTO ai_usage_daily (day_key, task, model, ${COLUMNS.join(", ")})
       VALUES (?, ?, ?, ${COLUMNS.map(() => "?").join(", ")})
       ON CONFLICT(day_key, task, model) DO UPDATE SET
         ${COLUMNS.map((column) => `${column} = ${column} + excluded.${column}`).join(", ")}`,
      dayKey,
      body.task,
      call.model,
      1,
      ...COLUMNS.slice(1).map((column) => toCount(call[column]))
    );
  }
};

export const queryAiUsage = (sql, { sinceDayKey, untilDayKey }) =>
  sql
    .exec(
      `SELECT task, model, ${COLUMNS.map((column) => `SUM(${column}) AS ${column}`).join(", ")}
       FROM ai_usage_daily
       WHERE day_key >= ? AND day_key <= ?
       GROUP BY task, model`,
      sinceDayKey,
      untilDayKey
    )
    .toArray()
    .map((row) => ({
      task: row.task,
      model: row.model,
      calls: Number(row.calls),
      completed: Number(row.completed),
      timeouts: Number(row.timeouts),
      inputTokens: Number(row.input_tokens),
      audioTokens: Number(row.audio_tokens),
      cachedTokens: Number(row.cached_tokens),
      outputTokens: Number(row.output_tokens),
      thinkingTokens: Number(row.thinking_tokens),
    }))
    .map((row) => ({ ...row, costUsd: estimateCostUsd(row) }))
    .sort(
      (a, b) =>
        AI_USAGE_TASKS.indexOf(a.task) - AI_USAGE_TASKS.indexOf(b.task) ||
        a.model.localeCompare(b.model)
    );
