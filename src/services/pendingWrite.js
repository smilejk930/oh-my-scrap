/**
 * Firestore 쓰기는 기기에 바로 저장되지만 Promise는 서버가 확인해야 끝납니다.
 * 오프라인에서 화면이 끝없이 기다리지 않도록 정해진 시간까지만 기다립니다.
 */
export const CONFIRM_TIMEOUT_MS = 8000;
export const OFFLINE_CONFIRM_TIMEOUT_MS = 500;

const isOffline = () => globalThis.navigator?.onLine === false;

/**
 * 서버가 확인하면 true, 시간 안에 확인하지 못해 대기열에 남았으면 false를 반환합니다.
 * 시간 안에 거절되면 오류를 던집니다. 그 뒤의 거절은 여기서 알리지 않으므로 되돌리기는 `write` 안에서 처리해야 합니다.
 */
export const confirmOrQueue = (
  write,
  timeoutMs = isOffline() ? OFFLINE_CONFIRM_TIMEOUT_MS : CONFIRM_TIMEOUT_MS
) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    write.then(
      () => {
        clearTimeout(timer);
        resolve(true);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
