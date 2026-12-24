import { fetchWithTimeout, getProxyBaseUrl } from "./scraper";

const REVIEW_SESSION_KEY = "oms_review_login";
const REVIEW_LOGIN_TIMEOUT_MS = 15000;
// Firebase는 로그인 후 5분까지만 계정 삭제를 허용하므로, 데이터를 지우는 시간을 남겨 둡니다.
const RECENT_SIGN_IN_MS = 4 * 60 * 1000;

/** 스토어 심사용 아이디·비밀번호를 Worker에서 확인하고 심사용 계정의 Google ID 토큰을 받습니다. */
export const requestReviewIdToken = async ({ id, password }) => {
  const response = await fetchWithTimeout(
    `${getProxyBaseUrl()}/review-login`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, password }),
    },
    REVIEW_LOGIN_TIMEOUT_MS
  );
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.idToken) {
    const error = new Error(data?.error || `HTTP ${response.status}`);
    error.code = data?.code;
    throw error;
  }
  return data.idToken;
};

/** 앱을 다시 켜도 심사용 로그인인지 알 수 있게 표시만 남깁니다. 아이디·비밀번호는 저장하지 않습니다. */
export const setReviewSession = (active) => {
  try {
    if (active) window.localStorage.setItem(REVIEW_SESSION_KEY, "1");
    else window.localStorage.removeItem(REVIEW_SESSION_KEY);
  } catch {
    // ignore storage failures
  }
};

export const isReviewSession = () => {
  try {
    return window.localStorage.getItem(REVIEW_SESSION_KEY) !== null;
  } catch {
    return false;
  }
};

export const isRecentSignIn = (lastSignInTime, now = Date.now()) =>
  now - Date.parse(lastSignInTime || "") < RECENT_SIGN_IN_MS;
