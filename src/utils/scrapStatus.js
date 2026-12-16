const STALE_PENDING_THRESHOLD_MS = 2 * 60 * 1000;

export const getScrapTimestampMs = (ts) => {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.toDate === "function") return ts.toDate().getTime();
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === "number" && Number.isFinite(ts)) return ts;
  if (typeof ts === "object" && typeof ts.seconds === "number") {
    return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1e6);
  }
  return 0;
};

export const getScrapStatusFlags = (scrap, nowMs = 0) => {
  const status = scrap?.status || "ready";
  const isReady = status === "ready";
  const isPending = status === "pending";
  const isProcessing = isPending || status === "processing";
  const isFailed = status === "failed";
  const tsMs = getScrapTimestampMs(scrap?.updatedAt) || getScrapTimestampMs(scrap?.createdAt);
  const isStalePending =
    isProcessing && nowMs > 0 && tsMs > 0 && nowMs - tsMs > STALE_PENDING_THRESHOLD_MS;

  return {
    status,
    isReady,
    isPending,
    isProcessing,
    isFailed,
    isStalePending,
  };
};
