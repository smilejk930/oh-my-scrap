import { getProxyBaseUrl, getAuthHeaders, fetchWithTimeout } from "./scraper";

export const ADMIN_SERVICE_MODES = ["free_open", "freemium", "paid_only"];
export const ADMIN_PLANS = ["free", "pro"];

export const ADMIN_POLICY_BOUNDS = {
  dailyLimit: { min: 0, max: 10000 },
  rpm: { min: 1, max: 1000 },
  ipRpm: { min: 1, max: 1000 },
  ytWindowSeconds: { min: 30, max: 3600 },
  ytMinSamples: { min: 1, max: 1000 },
  ytBlockRatePercent: { min: 1, max: 100 },
  ytCooldownMinutes: { min: 1, max: 1440 },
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
 * 열려 있는 YouTube 자막 서킷브레이커 상태를 즉시 초기화합니다.
 */
export const resetYoutubeCircuit = () =>
  adminRequest("/admin/youtube-circuit/reset", {
    method: "POST",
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
