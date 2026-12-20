/**
 * Google이 서명한 RS256 JWT(Firebase ID 토큰, App Check 토큰)의 공용 해석·서명 확인 모듈
 */

const JWKS_CACHE_TTL_MS = 60 * 60 * 1000;
const JWKS_MIN_REFRESH_INTERVAL_MS = 60 * 1000;

const base64UrlToUint8Array = (str) => {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const decodeJwtJsonPart = (part) =>
  JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(part)));

/** 서명은 확인하지 않고 해석만 합니다. 실패하면 `{ ok: false, reason }`을 반환합니다. */
export const decodeJwt = (token) => {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "Malformed JWT" };
  let header;
  let payload;
  try {
    header = decodeJwtJsonPart(parts[0]);
    payload = decodeJwtJsonPart(parts[1]);
  } catch {
    return { ok: false, reason: "Invalid JWT encoding" };
  }
  if (header?.alg !== "RS256" || typeof header?.kid !== "string" || !header.kid) {
    return { ok: false, reason: "Unsupported JWT header" };
  }
  return { ok: true, header, payload, parts };
};

/**
 * 공개 키 목록(JWKS)을 캐시하며 서명을 확인하는 함수를 만듭니다.
 * 서명이 틀리면 `{ ok: false, reason }`을 반환하고, 공개 키를 받지 못하면 예외를 던집니다.
 */
export const createSignatureVerifier = (jwksUrl, label) => {
  let cache = { keysByKid: null, fetchedAt: 0 };

  const loadKeys = async (forceRefresh = false) => {
    const now = Date.now();
    const maxAge = forceRefresh ? JWKS_MIN_REFRESH_INTERVAL_MS : JWKS_CACHE_TTL_MS;
    if (cache.keysByKid && now - cache.fetchedAt < maxAge) return cache.keysByKid;

    const res = await fetch(jwksUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Failed to fetch ${label} JWKS: HTTP ${res.status}`);
    const data = await res.json();
    const keysByKid = {};
    for (const jwk of Array.isArray(data?.keys) ? data.keys : []) {
      if (jwk?.kid) keysByKid[jwk.kid] = jwk;
    }
    cache = { keysByKid, fetchedAt: now };
    return keysByKid;
  };

  return async ({ header, parts }) => {
    const jwk = (await loadKeys())[header.kid] || (await loadKeys(true))[header.kid];
    if (!jwk) return { ok: false, reason: "Unknown signing key" };

    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    let signature;
    try {
      signature = base64UrlToUint8Array(parts[2]);
    } catch {
      return { ok: false, reason: "Invalid JWT encoding" };
    }
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      signature,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    return valid ? { ok: true } : { ok: false, reason: "Invalid token signature" };
  };
};
