import test from "node:test";
import assert from "node:assert/strict";

import { TRANSLATIONS } from "../src/i18n/translations.js";

const UID = "uid-secret-1";
const DB_NAME = "firestore/[DEFAULT]/demo/main";

const createStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    dump: () => Object.fromEntries(map),
  };
};

let moduleSeq = 0;

// 모듈을 새로 불러와 새 탭(페이지 로드)을 흉내 냅니다. localStorage와 DB 목록은 탭끼리 공유합니다.
const openTab = async ({
  local = createStorage(),
  session = createStorage(),
  databases = new Set(),
  deleteMode = "ok",
  search = "",
  onLine = true,
} = {}) => {
  const calls = { reloads: 0, deletedDatabases: [], deletedCaches: [], listeners: {} };
  const globals = {
    localStorage: local,
    sessionStorage: session,
    location: {
      search,
      reload: () => {
        calls.reloads += 1;
      },
    },
    navigator: { onLine, locks: { request: (_name, task) => task() } },
    caches: {
      delete: async (name) => {
        calls.deletedCaches.push(name);
        return true;
      },
    },
    indexedDB: {
      databases: async () => [...databases].map((name) => ({ name })),
      deleteDatabase: (name) => {
        const request = {};
        setTimeout(() => {
          if (deleteMode === "ok") {
            databases.delete(name);
            calls.deletedDatabases.push(name);
            request.onsuccess?.();
          } else if (deleteMode === "error") {
            request.error = new Error("delete failed");
            request.onerror?.();
          }
        }, 0);
        return request;
      },
    },
    addEventListener: (type, listener) => {
      calls.listeners[type] = listener;
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  moduleSeq += 1;
  const api = await import(`../src/services/localUserData.js?tab=${moduleSeq}`);
  const prepare = (signedIn = false) => {
    let asked = 0;
    return api
      .prepareLocalCache({
        name: DB_NAME,
        hasSignedInUser: async () => {
          asked += 1;
          return signedIn;
        },
      })
      .then((persistent) => ({ persistent, asked }));
  };
  return { api, calls, local, session, databases, prepare };
};

const userStorage = () =>
  createStorage({
    oms_language: "ko",
    oms_desktop_list_width: "400",
    oms_space_rail_collapsed: "1",
    oms_cache_epoch: "0",
    oms_cache_has_user: "1",
    [`oms_scrap_sync_v1:${UID}`]: "{}",
    "oms_scrap_sync_v1:older-user": "{}",
    [`oms_last_app_opened_day:${UID}`]: "2026-01-01",
    [`firestore_mutations_x_1_${UID}`]: "{}",
  });

const assertNoUserData = (tab) => {
  assert.doesNotMatch(
    JSON.stringify([tab.local.dump(), tab.session.dump()]),
    /uid-secret|older-user|firestore_|oms_pending|purge_required|has_user/
  );
  assert.equal(tab.databases.size, 0);
};

test("first visit neither deletes nor reloads, and does not wait for auth", async () => {
  const tab = await openTab();
  const { persistent, asked } = await tab.prepare();
  assert.equal(persistent, true);
  assert.equal(asked, 0);
  assert.equal(tab.calls.reloads, 0);
  assert.deepEqual(tab.calls.deletedDatabases, []);
});

test("leaving removes user data, keeps screen preferences, and reloads once", async () => {
  const tab = await openTab({
    local: userStorage(),
    session: createStorage({ oms_pending_share_url: "https://x", oms_pending_clone_share_id: "c" }),
    databases: new Set([DB_NAME]),
  });
  await tab.prepare(true);
  tab.api.markUserPresent();
  let closed = 0;
  tab.api.watchSessionEnd(async () => {
    closed += 1;
  });
  await Promise.all([tab.api.leaveSession(), tab.api.leaveSession()]);

  assertNoUserData(tab);
  assert.equal(closed, 1);
  assert.equal(tab.calls.reloads, 1);
  assert.deepEqual(tab.calls.deletedCaches, ["oms-share-target-v1"]);
  assert.equal(tab.local.getItem("oms_language"), "ko");
  assert.equal(tab.local.getItem("oms_desktop_list_width"), "400");
  assert.equal(tab.local.getItem("oms_space_rail_collapsed"), "1");

  const next = await openTab({ local: tab.local, databases: tab.databases });
  assert.equal((await next.prepare()).persistent, true);
  assert.equal(next.calls.reloads, 0);
});

test("signing out finishes even when closing or deleting the cache fails", async () => {
  const tab = await openTab({
    local: userStorage(),
    databases: new Set([DB_NAME]),
    deleteMode: "error",
  });
  await tab.prepare(true);
  tab.api.watchSessionEnd(() => Promise.reject(new Error("close failed")));
  await tab.api.leaveSession();
  assert.equal(tab.calls.reloads, 1);

  // 실패한 동안에는 메모리 캐시를 쓰고, 다음 실행에서 다시 지웁니다.
  const failing = await openTab({
    local: tab.local,
    databases: tab.databases,
    deleteMode: "error",
  });
  assert.equal((await failing.prepare()).persistent, false);
  assert.equal(failing.calls.reloads, 0);
  assert.equal(failing.api.canPersistUserData(), false);

  const next = await openTab({ local: tab.local, databases: tab.databases });
  assert.equal((await next.prepare()).persistent, true);
  assertNoUserData(next);
});

test("a closed tab's leftovers are removed when no user is signed in", async () => {
  const tab = await openTab({ local: userStorage(), databases: new Set([DB_NAME]) });
  assert.equal((await tab.prepare(false)).persistent, true);
  assertNoUserData(tab);
  assert.equal(tab.calls.reloads, 0);
});

test("a signed-in user's cache survives a normal restart", async () => {
  const tab = await openTab({ local: userStorage(), databases: new Set([DB_NAME]) });
  assert.equal((await tab.prepare(true)).persistent, true);
  assert.equal(tab.databases.size, 1);
  assert.ok(tab.local.getItem(`oms_scrap_sync_v1:${UID}`));
  assert.equal(tab.api.canPersistUserData(), true);
});

test("a cache left by a version without this cleanup is removed once", async () => {
  const tab = await openTab({ databases: new Set([DB_NAME]) });
  await tab.prepare(false);
  assert.deepEqual(tab.calls.deletedDatabases, [DB_NAME]);

  // 이후 비로그인 공유 페이지가 만든 캐시는 매번 지우지 않습니다.
  tab.databases.add(DB_NAME);
  const next = await openTab({ local: tab.local, databases: tab.databases });
  assert.equal((await next.prepare(false)).asked, 0);
  assert.deepEqual(next.calls.deletedDatabases, []);
});

test("another tab joins on the storage event and cannot write user data back", async () => {
  const local = userStorage();
  const databases = new Set([DB_NAME]);
  const other = await openTab({ local, databases });
  await other.prepare(true);
  other.api.watchSessionEnd(async () => {});
  assert.equal(other.api.canPersistUserData(), true);

  other.calls.listeners.storage({ key: "oms_language", newValue: "en" });
  other.calls.listeners.storage({ key: "oms_cache_purge_required", newValue: null });
  assert.equal(other.api.isLeavingSession(), false);

  local.setItem("oms_cache_purge_required", "1");
  assert.equal(other.api.canPersistUserData(), false);
  other.calls.listeners.storage({ key: "oms_cache_purge_required", newValue: "1" });
  await other.api.leaveSession();
  assert.equal(other.calls.reloads, 1);
  assertNoUserData(other);
});

test("a late tab does not schedule a second cleanup after one already finished", async () => {
  const local = userStorage();
  const late = await openTab({ local });
  await late.prepare(true);
  local.setItem("oms_cache_epoch", "1");
  local.removeItem("oms_cache_has_user");
  assert.equal(late.api.canPersistUserData(), false);
  await late.api.leaveSession();
  assert.equal(late.calls.reloads, 1);
  assert.deepEqual(late.calls.deletedDatabases, []);
  assert.equal(local.getItem("oms_cache_epoch"), "1");
});

test("a share saved before signing in is kept", async () => {
  const session = createStorage({ oms_pending_share_url: "https://keep.example" });
  const tab = await openTab({ local: userStorage(), session, search: "?sharedImage=1" });
  await tab.prepare(false);
  assert.equal(session.getItem("oms_pending_share_url"), "https://keep.example");
  assert.deepEqual(tab.calls.deletedCaches, []);
});

test("offline sign-out waits for a connection before reloading", async () => {
  const tab = await openTab({ local: userStorage(), databases: new Set([DB_NAME]), onLine: false });
  await tab.prepare(true);
  await tab.api.leaveSession();
  assertNoUserData(tab);
  assert.equal(tab.calls.reloads, 0);
  tab.calls.listeners.online();
  assert.equal(tab.calls.reloads, 1);
});

test("settleWithin reports false on timeout and failure", async () => {
  const { api } = await openTab();
  assert.equal(await api.settleWithin(Promise.resolve(true), 50), true);
  assert.equal(await api.settleWithin(Promise.reject(new Error("x")), 50), false);
  assert.equal(await api.settleWithin(new Promise(() => {}), 5), false);
});

test("unsynced sign-out messages exist in all four languages", () => {
  for (const lang of ["en", "ja", "ko", "zh"]) {
    for (const key of ["Title", "Message", "SignOutBtn", "StayBtn"]) {
      assert.ok(TRANSLATIONS[lang][`auth.unsynced${key}`], `${lang} ${key}`);
    }
  }
});
