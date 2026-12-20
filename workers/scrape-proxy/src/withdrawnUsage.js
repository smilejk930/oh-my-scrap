/**
 * 탈퇴한 계정의 당일·당월 AI 사용량. 같은 Google 계정으로 다시 가입하면 UID가 바뀌므로,
 * Google 계정 ID의 해시로 찾아 이어받게 합니다. 전용 DO(`withdrawn:global`)에 두며 기간이 끝나면 알람이 지웁니다.
 */
import { hashMetricUid, UID_HASH_REGEX } from "./metrics.js";

export const WITHDRAWN_USAGE_INSTANCE = "withdrawn:global";

/** 토큰에 Google 계정 ID가 없으면 빈 문자열이며, 이때는 이어받기를 하지 않습니다. */
export const hashGoogleAccount = async (googleId, env) =>
  googleId ? hashMetricUid(`google:${googleId}`, env) : "";

/** period_key는 일(YYYY-MM-DD) 또는 월(YYYY-MM)입니다. */
export const ensureWithdrawnUsageSchema = (sql) => {
  sql.exec(`
    CREATE TABLE IF NOT EXISTS withdrawn_usage (
      account_hash TEXT NOT NULL,
      period_key TEXT NOT NULL,
      credits INTEGER NOT NULL DEFAULT 0,
      videos INTEGER NOT NULL DEFAULT 0,
      refunds INTEGER NOT NULL DEFAULT 0,
      cost_micros INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (account_hash, period_key)
    );
  `);
};

export const pruneWithdrawnUsage = (sql, { dayKey, monthKey }) => {
  sql.exec("DELETE FROM withdrawn_usage WHERE period_key NOT IN (?, ?)", dayKey, monthKey);
};

const toCount = (value) => Math.max(0, Math.trunc(Number(value)) || 0);

/** 탈퇴 요청이 반복되거나 순서가 바뀌어도 사용량이 줄지 않도록 큰 값을 남깁니다. */
export const saveWithdrawnUsage = (sql, { accountHash, periods }, dayInfo) => {
  if (!UID_HASH_REGEX.test(accountHash || "")) return false;
  for (const key of [dayInfo.dayKey, dayInfo.monthKey]) {
    const period = periods?.[key];
    if (!period) continue;
    sql.exec(
      `INSERT INTO withdrawn_usage (account_hash, period_key, credits, videos, refunds, cost_micros)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_hash, period_key) DO UPDATE SET
         credits = MAX(credits, excluded.credits),
         videos = MAX(videos, excluded.videos),
         refunds = MAX(refunds, excluded.refunds),
         cost_micros = MAX(cost_micros, excluded.cost_micros)`,
      accountHash,
      key,
      toCount(period.credits),
      toCount(period.videos),
      toCount(period.refunds),
      toCount(period.costMicros)
    );
  }
  return true;
};

export const readWithdrawnUsage = (sql, accountHash, { dayKey, monthKey }) =>
  Object.fromEntries(
    sql
      .exec(
        `SELECT period_key, credits, videos, refunds, cost_micros AS costMicros
         FROM withdrawn_usage WHERE account_hash = ? AND period_key IN (?, ?)`,
        accountHash,
        dayKey,
        monthKey
      )
      .toArray()
      .map(({ period_key: key, ...period }) => [key, period])
  );
