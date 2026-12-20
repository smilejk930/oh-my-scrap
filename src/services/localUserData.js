/**
 * 로그아웃·탈퇴 뒤 이 브라우저에 남는 개인 데이터를 지웁니다.
 *
 * Firestore IndexedDB는 다른 탭이 열고 있으면 지울 수 없으므로 두 단계로 처리합니다.
 * 1. `leaveSession`: 삭제 예약을 기록해 모든 탭에 알리고, 각 탭이 DB를 닫고 새로고침합니다.
 * 2. `prepareLocalCache`: 페이지가 Firestore를 열기 전에 예약되었거나 누락된 삭제를 끝냅니다.
 */

const PURGE_KEY = "oms_cache_purge_required";
const EPOCH_KEY = "oms_cache_epoch";
// uid를 남기지 않도록 "사용자 데이터가 있을 수 있음"만 표시합니다.
const HAS_USER_KEY = "oms_cache_has_user";
const TAB_HAS_USER_KEY = "oms_tab_has_user";

export const SCRAP_SYNC_STORAGE_PREFIX = "oms_scrap_sync_v1:";
export const APP_OPENED_STORAGE_PREFIX = "oms_last_app_opened_day:";

export const CHAT_DELETE_STORAGE_PREFIX = "oms_chat_delete_pending:";

const USER_LOCAL_PREFIXES = [
  SCRAP_SYNC_STORAGE_PREFIX,
  APP_OPENED_STORAGE_PREFIX,
  CHAT_DELETE_STORAGE_PREFIX,
];
// Firestore SDK는 탭 간 동기화에 `firestore_mutations_*_<uid>` 같은 키를 씁니다.
const SDK_LOCAL_PREFIX = "firestore_";
const USER_SESSION_KEYS = [
  "oms_pending_share_url",
  "oms_pending_share_meta",
  "oms_pending_share_image",
  "oms_pending_clone_share_id",
];
const SHARE_CACHE_NAME = "oms-share-target-v1";

const CLOSE_TIMEOUT_MS = 1500;
const LEAVE_PURGE_TIMEOUT_MS = 2000;
const STARTUP_PURGE_TIMEOUT_MS = 4000;

let databaseName = "";
let closeDatabase = async () => {};
let pageEpoch = null;
let leavingPromise = null;

const readKey = (storageName, key) => {
  try {
    return globalThis[storageName].getItem(key);
  } catch {
    return null;
  }
};

const writeKey = (storageName, key, value) => {
  try {
    globalThis[storageName].setItem(key, value);
  } catch {
    // storage unavailable
  }
};

const removeKey = (storageName, key) => {
  try {
    globalThis[storageName].removeItem(key);
  } catch {
    // storage unavailable
  }
};

const removeLocalKeysByPrefix = (prefixes) => {
  try {
    const storage = globalThis.localStorage;
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
    for (const key of keys) {
      if (key && prefixes.some((prefix) => key.startsWith(prefix))) storage.removeItem(key);
    }
  } catch {
    // storage unavailable
  }
};

const isPurgeRequired = () => readKey("localStorage", PURGE_KEY) !== null;
const readEpoch = () => readKey("localStorage", EPOCH_KEY);

/** 주어진 시간 안에 끝나면 결과를, 아니면 false를 반환합니다. 작업 자체는 계속 진행됩니다. */
export const settleWithin = (promise, timeoutMs) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    Promise.resolve(promise)
      .catch(() => false)
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      });
  });

/**
 * 이 페이지가 사용자별 값을 localStorage에 써도 되는지 확인합니다.
 * 삭제가 예약됐거나 페이지를 연 뒤 삭제가 끝났다면, 늦게 실행된 콜백이 데이터를 되살리지 못하게 막습니다.
 */
export const canPersistUserData = () =>
  !leavingPromise && !isPurgeRequired() && readEpoch() === pageEpoch;

/** 로그인된 사용자가 이 브라우저와 탭을 쓰기 시작했음을 기록합니다. */
export const markUserPresent = () => {
  if (leavingPromise) return;
  writeKey("localStorage", HAS_USER_KEY, "1");
  writeKey("sessionStorage", TAB_HAS_USER_KEY, "1");
};

// 로그인 전에 보관한 공유 링크를 지우지 않도록, 사용자가 있던 탭에서만 실행합니다.
const clearTabUserData = () => {
  if (readKey("sessionStorage", TAB_HAS_USER_KEY) === null) return;
  USER_SESSION_KEYS.forEach((key) => removeKey("sessionStorage", key));
  removeKey("sessionStorage", TAB_HAS_USER_KEY);
};

const clearSharedImageCache = async () => {
  // 삭제를 기다리던 앱이 OS 이미지 공유로 열렸다면, 방금 받은 새 이미지를 보존합니다.
  const isReceivingImage =
    new URLSearchParams(globalThis.location?.search || "").get("sharedImage") === "1";
  if (isReceivingImage || typeof globalThis.caches === "undefined") return;
  await globalThis.caches.delete(SHARE_CACHE_NAME).catch(() => false);
};

const deleteDatabase = (name) =>
  new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      resolve();
      return;
    }
    // 다른 탭이 DB를 열고 있으면 blocked 상태로 기다리다가, 그 탭이 닫으면 완료됩니다.
    const request = globalThis.indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });

const runExclusive = async (task) =>
  globalThis.navigator?.locks
    ? globalThis.navigator.locks.request("oms_cache_purge", task)
    : task();

/** 예약된 삭제를 실행합니다. 여러 탭이 동시에 호출해도 한 탭만 실행하고 나머지는 결과를 이어받습니다. */
const purge = () =>
  runExclusive(async () => {
    if (!isPurgeRequired()) return true;
    removeLocalKeysByPrefix(USER_LOCAL_PREFIXES);
    if (readKey("localStorage", HAS_USER_KEY) !== null) {
      await clearSharedImageCache();
      removeKey("localStorage", HAS_USER_KEY);
    }
    await deleteDatabase(databaseName);
    removeLocalKeysByPrefix([...USER_LOCAL_PREFIXES, SDK_LOCAL_PREFIX]);
    writeKey("localStorage", EPOCH_KEY, String(Number(readEpoch() || 0) + 1));
    removeKey("localStorage", PURGE_KEY);
    return true;
  });

const databaseExists = async () => {
  try {
    const databases = await globalThis.indexedDB.databases();
    return databases.some(({ name }) => name === databaseName);
  } catch {
    return false;
  }
};

const reloadPage = () => {
  // 오프라인에서 새로고침하면 브라우저 오류 화면이 나오므로 연결될 때까지 로그인 화면을 유지합니다.
  if (globalThis.navigator?.onLine === false) {
    globalThis.addEventListener("online", () => globalThis.location.reload(), { once: true });
    return;
  }
  globalThis.location.reload();
};

export const isLeavingSession = () => Boolean(leavingPromise);

/**
 * 로그아웃된 탭을 정리하고 새로고침합니다. 삭제가 끝나지 않아도 예약이 남으므로 다음 실행에서 마칩니다.
 */
export const leaveSession = () => {
  leavingPromise ||= (async () => {
    // 이 페이지를 연 뒤 다른 탭이 이미 삭제를 마쳤다면 다시 예약하지 않습니다(연쇄 새로고침 방지).
    const alreadyPurged = !isPurgeRequired() && readEpoch() !== pageEpoch;
    if (!alreadyPurged) {
      writeKey("localStorage", PURGE_KEY, "1");
    }
    clearTabUserData();
    await settleWithin(closeDatabase(), CLOSE_TIMEOUT_MS);
    await settleWithin(purge(), LEAVE_PURGE_TIMEOUT_MS);
    reloadPage();
  })();
  return leavingPromise;
};

/**
 * Firestore를 열기 전에 호출합니다. 예약된 삭제나, 로그인 정보는 없는데 남아 있는 데이터를 지웁니다.
 * 다른 탭 때문에 제때 지우지 못하면 false를 반환하며, 이때는 메모리 캐시를 써야 합니다.
 */
export const prepareLocalCache = async ({ name, hasSignedInUser }) => {
  databaseName = name;
  try {
    if (!isPurgeRequired()) {
      // epoch가 없으면 이 기능 이전에 쓰던 브라우저일 수 있어, 캐시가 있는지 한 번 확인합니다.
      const mayHoldUserData =
        readKey("localStorage", HAS_USER_KEY) !== null ||
        (readEpoch() === null && (await databaseExists()));
      if (mayHoldUserData && !(await hasSignedInUser())) {
        writeKey("localStorage", PURGE_KEY, "1");
      }
    }
    if (isPurgeRequired()) {
      clearTabUserData();
      return await settleWithin(purge(), STARTUP_PURGE_TIMEOUT_MS);
    }
    return true;
  } catch (error) {
    console.warn("Failed to check leftover local data:", error);
    return true;
  } finally {
    if (readEpoch() === null) writeKey("localStorage", EPOCH_KEY, "0");
    pageEpoch = readEpoch();
  }
};

/** 다른 탭의 로그아웃을 감지해 이 탭도 DB를 닫고 정리에 참여하게 합니다. */
export const watchSessionEnd = (close) => {
  closeDatabase = close;
  globalThis.addEventListener?.("storage", (event) => {
    if (event.key === PURGE_KEY && event.newValue !== null) void leaveSession();
  });
};
