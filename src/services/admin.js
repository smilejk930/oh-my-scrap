import { getProxyBaseUrl, getAuthHeaders, fetchWithTimeout } from "./scraper";

export const ADMIN_SERVICE_MODES = ["free_open", "freemium", "paid_only"];
export const ADMIN_THINKING_LEVELS = ["minimal", "low", "medium", "high", "xhigh"];
export const ADMIN_PLANS = ["free", "pro"];

export const ADMIN_CREDIT_TASKS = [
  "summary",
  "ask",
  "organize",
  "insight",
  "videoShort",
  "videoLong",
];

export const ADMIN_POLICY_BOUNDS = {
  dailyLimit: { min: 0, max: 10000 },
  freeBudget: { min: 0, max: 1000000 },
  creditCost: { min: 1, max: 1000 },
  rpm: { min: 1, max: 1000 },
  ipRpm: { min: 1, max: 1000 },
  blockedDomainsMax: 200,
};

const HOSTNAME_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * 관리자 입력 도메인 목록 텍스트(줄바꿈·쉼표 구분)를 정규화하고 오류 항목을 검사합니다.
 */
export const parseBlockedDomainsText = (rawText = "") => {
  const entries = String(rawText || "")
    .split(/[\r\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const validSet = new Set();
  const invalidEntries = [];

  for (const entry of entries) {
    const cleaned = entry
      .toLowerCase()
      .replace(/^https?:\/\//i, "")
      .replace(/[/?#].*$/, "")
      .replace(/:\d+$/, "")
      .replace(/^\*\./, "")
      .replace(/^www\./, "")
      .replace(/\.+$/, "");

    if (!cleaned || cleaned.length > 253 || !HOSTNAME_REGEX.test(cleaned)) {
      invalidEntries.push(entry);
    } else {
      validSet.add(cleaned);
    }
  }

  const domains = Array.from(validSet).sort();
  return {
    domains,
    invalidEntries,
    tooMany: domains.length > ADMIN_POLICY_BOUNDS.blockedDomainsMax,
  };
};

const ADMIN_TIMEOUT_MS = 8000;

const adminRequest = async (path, { method = "GET", body = undefined } = {}) => {
  const baseUrl = getProxyBaseUrl();
  const authHeaders = await getAuthHeaders();
  if (!authHeaders.Authorization) {
    const authErr = new Error("Authentication required");
    authErr.status = 401;
    throw authErr;
  }

  const headers = { ...authHeaders };
  const fetchOptions = { method, headers };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    fetchOptions.body = JSON.stringify(body);
  }

  const response = await fetchWithTimeout(`${baseUrl}${path}`, fetchOptions, ADMIN_TIMEOUT_MS);

  if (!response.ok) {
    let errBody = null;
    try {
      errBody = await response.json();
    } catch {
      // ignore non-JSON error responses
    }
    const err = new Error(errBody?.error || `HTTP ${response.status}`);
    err.status = response.status;
    if (errBody?.code) err.code = errBody.code;
    if (errBody?.field) err.field = errBody.field;
    throw err;
  }

  return response.json();
};

/**
 * 관리자 전역 정책, 기본값 및 YouTube 서킷브레이커 상태를 조회합니다.
 */
export const fetchAdminPolicy = () => adminRequest("/admin/policy");

/**
 * 관리자 전역 AI 정책 및 제한 설정을 저장하고 즉시 적용합니다.
 */
export const updateAdminPolicy = (policy) =>
  adminRequest("/admin/policy", {
    method: "PUT",
    body: policy,
  });

/**
 * 관리자 전역 정책 오버라이드를 초기화하여 wrangler.toml 기본값으로 복원합니다.
 */
export const resetAdminPolicy = () =>
  adminRequest("/admin/policy", {
    method: "DELETE",
  });

/**
 * 관리자 사용자 디렉터리 목록을 검색·조회합니다.
 */
export const fetchAdminUsers = (query = "", limit = 50) => {
  const params = new URLSearchParams();
  const cleanQuery = typeof query === "string" ? query.trim() : "";
  if (cleanQuery) {
    params.set("q", cleanQuery);
  }
  params.set("limit", String(limit));
  return adminRequest(`/admin/users?${params.toString()}`);
};

/**
 * 특정 UID 사용자의 현재 플랜·일일 AI 사용량 스냅샷을 조회합니다.
 */
export const fetchAdminUserDetail = (uid) => {
  const cleanUid = typeof uid === "string" ? uid.trim() : "";
  return adminRequest(`/admin/users/${encodeURIComponent(cleanUid)}`);
};

/**
 * 특정 UID 사용자의 요금제 플랜('free' | 'pro')을 변경합니다.
 */
export const updateAdminUserPlan = (uid, plan, email = "") => {
  const cleanUid = typeof uid === "string" ? uid.trim() : "";
  const cleanEmail = typeof email === "string" ? email.trim() : "";
  return adminRequest(`/admin/users/${encodeURIComponent(cleanUid)}/plan`, {
    method: "PUT",
    body: {
      plan,
      ...(cleanEmail ? { email: cleanEmail } : {}),
    },
  });
};

/**
 * 특정 UID 사용자의 금일 AI 사용량 및 분당 속도 제한 기록을 초기화합니다.
 */
export const resetAdminUserUsage = (uid) => {
  const cleanUid = typeof uid === "string" ? uid.trim() : "";
  return adminRequest(`/admin/users/${encodeURIComponent(cleanUid)}/reset-usage`, {
    method: "POST",
  });
};

/** 공식 앱 확인에 실패하는 사용자를 7일 동안 예외로 허용하거나 해제합니다. */
export const setAdminUserAppCheckExemption = (uid, exempt) =>
  adminRequest(`/admin/users/${encodeURIComponent(uid)}/app-check`, {
    method: "PUT",
    body: { exempt },
  });

/**
 * 활성화 지표 및 기능별 호출·재사용률 요약 데이터를 조회합니다.
 */
export const fetchAdminMetrics = (days = 14) => {
  const allowed =
    days === "all" || days === 7 || days === 14 || days === 30 || days === 90 || days === 365
      ? days
      : 14;
  return adminRequest(`/admin/metrics?days=${allowed}`);
};

/** 사용자가 신고한 AI 결과를 최신순으로 최대 100건 조회합니다. */
export const fetchAdminAiReports = () => adminRequest("/admin/ai-reports");

/** 확인을 마친 신고를 삭제하고 남은 목록을 반환합니다. */
export const resolveAdminAiReport = (id) =>
  adminRequest(`/admin/ai-reports?id=${encodeURIComponent(id)}`, { method: "DELETE" });
