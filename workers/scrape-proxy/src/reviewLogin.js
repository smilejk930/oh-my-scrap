/**
 * 스토어 심사 전용 로그인 (POST /review-login)
 *
 * Google이 심사자의 낯선 기기 로그인을 막아도 앱을 심사할 수 있게, 정해진 아이디·비밀번호를 확인한 뒤
 * 심사용 Google 계정 하나의 ID 토큰만 발급합니다. 앱은 이 토큰으로 일반 Google 로그인과 같이 로그인합니다.
 * 설정은 Worker Secret `REVIEW_LOGIN`(JSON)에 있으며, 시크릿을 지우면 기능이 꺼집니다.
 */
import { decodeJwt } from "./jwt.js";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const TOKEN_TIMEOUT_MS = 8000;
const MIN_PASSWORD_LENGTH = 16;
const MAX_INPUT_LENGTH = 200;
const CONFIG_KEYS = ["id", "password", "clientId", "clientSecret", "refreshToken"];

/** 값이 빠졌거나 비밀번호가 짧으면 꺼진 것으로 봅니다. */
export const readReviewLoginConfig = (env) => {
  try {
    const config = JSON.parse(env?.REVIEW_LOGIN || "null");
    const complete = CONFIG_KEYS.every((key) => typeof config?.[key] === "string" && config[key]);
    return complete && config.password.length >= MIN_PASSWORD_LENGTH ? config : null;
  } catch {
    return null;
  }
};

const digest = async (value) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));

// 응답 시간으로 값을 추측하지 못하게, 길이가 같은 해시를 끝까지 비교합니다.
const isSame = async (left, right) => {
  const [a, b] = await Promise.all([digest(left), digest(right)]);
  return a.reduce((diff, byte, index) => diff | (byte ^ b[index]), 0) === 0;
};

export const matchesReviewCredentials = async (body, config) => {
  const { id, password } = body || {};
  if (typeof id !== "string" || typeof password !== "string") return false;
  if (id.length > MAX_INPUT_LENGTH || password.length > MAX_INPUT_LENGTH) return false;
  const [idMatches, passwordMatches] = await Promise.all([
    isSame(id.trim(), config.id),
    isSame(password.trim(), config.password),
  ]);
  return idMatches && passwordMatches;
};

/** 심사용 계정의 새 ID 토큰을 받습니다. 관리자 계정이 잘못 연결됐으면 예외를 던집니다. */
export const issueReviewIdToken = async (config, { adminEmails }) => {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
    }).toString(),
    signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Google token HTTP ${response.status} ${data?.error || ""}`.trim());

  const jwt = typeof data?.id_token === "string" ? decodeJwt(data.id_token) : { ok: false };
  const email = String(jwt.payload?.email || "").toLowerCase();
  if (!jwt.ok || !email) throw new Error("Google returned no usable ID token");
  if (adminEmails.has(email)) throw new Error("Review account must not be an admin");
  return data.id_token;
};
