export const APP_CHECK_HEADER = "X-Firebase-AppCheck";

/**
 * 실패 원인을 안내와 문의 대응에 쓸 세 가지로 나눕니다.
 * `load`: 확인 프로그램을 불러오거나 실행하지 못함, `timeout`: 연결 문제, `rejected`: Google이 발급을 거절함
 */
export const classifyAppCheckError = (error) => {
  const code = String(error?.code || "");
  if (code.includes("recaptcha-error")) return "load";
  if (/fetch-network-error|exchange-timeout/.test(code)) return "timeout";
  if (/throttle|fetch-status-error/.test(code)) return "rejected";
  const message = String(error?.message || "");
  if (/dynamically imported module|importing a module/i.test(message)) return "load";
  return /network|timed? ?out|connect/i.test(message) ? "timeout" : "rejected";
};

/** 토큰을 기다리는 최대 시간. App Check가 느리거나 막혀도 요청은 토큰 없이 보냅니다. */
const DEFAULT_WAIT_MS = 2500;
/** 서버가 거절한 뒤에는 토큰 없이 보내도 다시 거절되므로 조금 더 기다립니다. */
const DEFAULT_RETRY_WAIT_MS = 5000;
/** 실패한 뒤 이 시간 동안은 기다리지 않고 보내, 모든 요청이 느려지는 것을 막습니다. */
const DEFAULT_COOLDOWN_MS = 60 * 1000;

/**
 * App Check 토큰을 제한 시간 안에 가져오는 함수를 만듭니다. 실패해도 예외 없이 `{ token: "", reason }`을 반환합니다.
 * 토큰 보관과 갱신은 `loadToken({ forceRefresh })`이 호출하는 Firebase SDK가 맡습니다.
 * `retry: true`는 서버가 거절한 뒤의 재시도로, 실패 후 대기 시간을 무시하고 바로 다시 받습니다.
 */
export const createAppCheckTokenSource = ({
  loadToken,
  waitMs = DEFAULT_WAIT_MS,
  retryWaitMs = DEFAULT_RETRY_WAIT_MS,
  cooldownMs = DEFAULT_COOLDOWN_MS,
  nowFn = Date.now,
}) => {
  const pending = new Map();
  let skipUntil = 0;
  let lastReason = "";

  const fail = (reason) => {
    skipUntil = nowFn() + cooldownMs;
    lastReason = reason;
    return { token: "", reason };
  };

  const startLoading = (forceRefresh) => {
    if (pending.has(forceRefresh)) return pending.get(forceRefresh);
    const load = Promise.resolve()
      .then(() => loadToken({ forceRefresh }))
      .then(
        (token) => {
          if (!token) return fail("rejected");
          // 늦게라도 성공했으면 다음 요청부터 바로 다시 사용합니다.
          skipUntil = 0;
          return { token, reason: "" };
        },
        (error) => fail(classifyAppCheckError(error))
      )
      .finally(() => {
        pending.delete(forceRefresh);
      });
    pending.set(forceRefresh, load);
    return load;
  };

  return async ({ retry = false, forceRefresh = false } = {}) => {
    if (!retry && nowFn() < skipUntil) return { token: "", reason: lastReason };
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve(fail("timeout")), retry ? retryWaitMs : waitMs);
    });
    try {
      return await Promise.race([startLoading(forceRefresh), timeout]);
    } finally {
      clearTimeout(timer);
    }
  };
};

/**
 * 요청을 보내고, 서버가 `APP_CHECK_REQUIRED`로 거절하면 토큰을 다시 받아 한 번만 재시도합니다.
 * 서버는 크레딧 차감이나 저장보다 먼저 거절하므로 다시 보내도 중복 처리되지 않습니다.
 */
export const sendWithAppCheckRetry = async ({ send, headers = {}, getAppCheckHeaders }) => {
  const response = await send(headers);
  if (response.status !== 403 || !headers.Authorization) return response;
  const body = await response.clone().json().catch(() => null);
  if (body?.code !== "APP_CHECK_REQUIRED") return response;

  // 보낸 토큰이 거절됐으면 새로 발급받고, 토큰 없이 보냈으면 그사이 받아 둔 토큰도 사용합니다.
  const appCheckHeaders = await getAppCheckHeaders({
    retry: true,
    forceRefresh: Boolean(headers[APP_CHECK_HEADER]),
  });
  if (!appCheckHeaders[APP_CHECK_HEADER]) return response;
  return send({ ...headers, ...appCheckHeaders });
};
