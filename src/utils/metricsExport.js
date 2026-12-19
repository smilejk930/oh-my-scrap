/**
 * 관리자 지표 대시보드 내보내기 유틸리티 (CSV RFC 4180 + JSON)
 * 순수 빌더 함수는 브라우저 전역에 의존하지 않아 Node 24 node:test에서도 직접 검증할 수 있습니다.
 */

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
const CSV_QUOTE_NEEDED_REGEX = /[,"\r\n]/;

/**
 * CSV 단일 셀 값을 RFC 4180 및 스프레드시트 수식 주입 방어 규칙에 따라 이스케이프합니다.
 */
export const escapeCsvCell = (value) => {
  if (value === null || value === undefined) return "";
  let str = String(value);
  if (typeof value === "string" && FORMULA_PREFIX_REGEX.test(str)) {
    str = `'${str}`;
  }
  if (CSV_QUOTE_NEEDED_REGEX.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const toCsvRow = (cells) => cells.map((cell) => escapeCsvCell(cell)).join(",");

export const getMetricsExportFilename = (metricsData, ext) => {
  const days = metricsData?.days ?? 14;
  const untilDayKey = metricsData?.untilDayKey || "latest";
  return `oh-my-scrap-metrics-${days}-${untilDayKey}.${ext}`;
};

export const buildMetricsJson = (metricsData) => JSON.stringify(metricsData ?? {}, null, 2);

/**
 * 지표 요약을 UTF-8 BOM + CRLF 다중 섹션 CSV로 직렬화합니다.
 */
export const buildMetricsCsv = (
  metricsData,
  { cohortPeriod = "week", cohortSegment = "any" } = {}
) => {
  const safePeriod = cohortPeriod === "month" ? "month" : "week";
  const safeSegment = cohortSegment === "core" ? "core" : "any";
  const overview = metricsData?.overview || {};
  const lines = [];

  // 1. [Overview]
  lines.push("[Overview]");
  lines.push(toCsvRow(["Metric", "Value"]));
  const overviewPairs = [
    ["days", metricsData?.days ?? null],
    ["sinceDayKey", metricsData?.sinceDayKey ?? null],
    ["untilDayKey", metricsData?.untilDayKey ?? null],
    ["seriesGranularity", metricsData?.seriesGranularity ?? null],
    ["perUserWindowLimited", metricsData?.perUserWindowLimited ?? null],
    ["totalAiCalls", overview.totalAiCalls ?? null],
    ["aiAttemptCalls", overview.aiAttemptCalls ?? null],
    ["aiErrorCalls", overview.aiErrorCalls ?? null],
    ["errorRatePct", overview.errorRatePct ?? null],
    ["activeUsers", overview.activeUsers ?? null],
    ["synthesizeRepeatRate14d", overview.synthesizeRepeatRate14d ?? null],
    ["synthesizeUsers14d", overview.synthesizeUsers14d ?? null],
    ["quotaExceededCount", overview.quotaExceededCount ?? null],
    ["limitReachedUsers", metricsData?.proInterest?.reachedUsers ?? null],
    ["proNotifyUsers", metricsData?.proInterest?.requestedUsers ?? null],
    ["generatedAt", metricsData?.generatedAt ?? null],
  ];
  for (const [metric, val] of overviewPairs) {
    lines.push(toCsvRow([metric, val]));
  }

  // 2. [Series]
  lines.push("");
  lines.push("[Series]");
  lines.push(
    toCsvRow([
      "dayKey",
      "totalAiCalls",
      "scrapIngest",
      "archiveAsk",
      "scrapChat",
      "spaceSynthesize",
      "errorCalls",
      "activeUsers",
    ])
  );
  for (const row of metricsData?.dailySeries || []) {
    lines.push(
      toCsvRow([
        row?.dayKey ?? null,
        row?.totalAiCalls ?? 0,
        row?.scrapIngest ?? 0,
        row?.archiveAsk ?? 0,
        row?.scrapChat ?? 0,
        row?.spaceSynthesize ?? 0,
        row?.errorCalls ?? 0,
        row?.activeUsers ?? null,
      ])
    );
  }

  // 3. [Features]
  lines.push("");
  lines.push("[Features]");
  lines.push(
    toCsvRow([
      "eventName",
      "totalCalls",
      "okCalls",
      "errorCalls",
      "errorRatePct",
      "avgLatencyMs",
      "uniqueUsers",
      "repeatUsers",
      "sameDayMultiUsers",
      "repeatRate",
      "sameDayMultiRate",
    ])
  );
  for (const row of metricsData?.features || []) {
    lines.push(
      toCsvRow([
        row?.eventName ?? null,
        row?.totalCalls ?? 0,
        row?.okCalls ?? 0,
        row?.errorCalls ?? 0,
        row?.errorRatePct ?? 0,
        row?.avgLatencyMs ?? 0,
        row?.uniqueUsers ?? 0,
        row?.repeatUsers ?? 0,
        row?.sameDayMultiUsers ?? 0,
        row?.repeatRate ?? 0,
        row?.sameDayMultiRate ?? 0,
      ])
    );
  }

  // 4. [AccountDeletions]
  const deletions = metricsData?.accountDeletions || {};
  lines.push("");
  lines.push("[AccountDeletions]");
  lines.push(toCsvRow(["dimension", "key", "count"]));
  lines.push(toCsvRow(["total", "", deletions.total ?? 0]));
  for (const [dimension, counts] of [
    ["tenure", deletions.byTenure],
    ["plan", deletions.byPlan],
    ["reason", deletions.byReason],
  ]) {
    for (const [key, count] of Object.entries(counts || {})) {
      lines.push(toCsvRow([dimension, key, count]));
    }
  }

  // 5. [Activation]
  const activation = metricsData?.activation || {};
  lines.push("");
  lines.push("[Activation]");
  lines.push(toCsvRow(["key", "count"]));
  lines.push(toCsvRow(["signups", activation.signups ?? 0]));
  for (const [key, count] of Object.entries(activation.firstSaves || {})) {
    lines.push(toCsvRow([`first_save_${key}`, count]));
  }

  // 6. [AiUsage]
  const usageColumns = [
    "task",
    "model",
    "calls",
    "completed",
    "timeouts",
    "inputTokens",
    "audioTokens",
    "cachedTokens",
    "outputTokens",
    "thinkingTokens",
    "costUsd",
  ];
  lines.push("");
  lines.push("[AiUsage]");
  lines.push(toCsvRow(usageColumns));
  for (const row of metricsData?.aiUsage || []) {
    lines.push(toCsvRow(usageColumns.map((column) => row[column] ?? (column === "costUsd" ? null : 0))));
  }

  // 7. [Cohorts - ${safePeriod}/${safeSegment}]
  const maxOffset = safePeriod === "month" ? 11 : 12;
  const prefix = safePeriod === "month" ? "M" : "W";
  const cohortRows =
    safePeriod === "month"
      ? metricsData?.cohorts?.monthly?.[safeSegment] || []
      : metricsData?.cohorts?.weekly?.[safeSegment] || [];
  const offsetHeaders = [];
  for (let i = 0; i <= maxOffset; i += 1) {
    offsetHeaders.push(`${prefix}${i}`);
  }
  lines.push("");
  lines.push(`[Cohorts - ${safePeriod}/${safeSegment}]`);
  lines.push(toCsvRow(["cohortKey", "cohortSize", "isIncomplete", ...offsetHeaders]));
  for (const row of cohortRows) {
    const cellByOffset = new Map();
    for (const cell of row?.cells || []) {
      cellByOffset.set(cell.offset, cell);
    }
    const rates = [];
    for (let i = 0; i <= maxOffset; i += 1) {
      const cell = cellByOffset.get(i);
      rates.push(cell ? cell.ratePct ?? null : null);
    }
    lines.push(
      toCsvRow([row?.cohortKey ?? null, row?.cohortSize ?? 0, Boolean(row?.isIncomplete), ...rates])
    );
  }

  // 8. [PeriodActive - ${safePeriod}]
  const periodActiveRows =
    safePeriod === "month"
      ? metricsData?.cohorts?.periodActiveSeries?.monthly || []
      : metricsData?.cohorts?.periodActiveSeries?.weekly || [];
  lines.push("");
  lines.push(`[PeriodActive - ${safePeriod}]`);
  lines.push(toCsvRow(["periodKey", "anyActive", "coreActive", "isIncomplete"]));
  for (const row of periodActiveRows) {
    lines.push(
      toCsvRow([
        row?.periodKey ?? null,
        row?.anyActive ?? 0,
        row?.coreActive ?? 0,
        Boolean(row?.isIncomplete),
      ])
    );
  }

  return `\uFEFF${lines.join("\r\n")}`;
};

/**
 * 브라우저 환경에서 텍스트 콘텐츠를 파일로 다운로드합니다.
 */
export const triggerTextDownload = (content, filename, mimeType = "text/plain;charset=utf-8") => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};
