import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from "react";
import { db } from "../firebase/firebase";
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocsFromCache,
  getDocsFromServer,
  getCountFromServer,
  writeBatch,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { useAuth } from "./AuthContext";
import { normalizeUrlForDedup } from "../services/scraper";
import {
  canPersistUserData,
  isLeavingSession,
  SCRAP_SYNC_STORAGE_PREFIX,
} from "../services/localUserData";
import { confirmOrQueue } from "../services/pendingWrite";
import { applyRemovedScraps } from "../services/scrapRemovals";
import {
  cancelScrapChatDeletion,
  flushScrapChatDeletions,
  queueScrapChatDeletion,
} from "../services/chatHistory";
import { clearScrapChatSession } from "../utils/scrapChatSession";

const DELTA_OVERLAP_MS = 10_000;
const FULL_RECONCILE_INTERVAL_MS = 24 * 60 * 60 * 1000;

const toMillis = (val) => {
  if (!val) return 0;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val.toDate === "function") return val.toDate().getTime();
  if (val instanceof Date) return val.getTime();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "object" && typeof val.seconds === "number") {
    return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1e6);
  }
  return 0;
};

const getDocWatermarkMs = (data) =>
  Math.max(toMillis(data?.updatedAt), toMillis(data?.createdAt));

const sortScraps = (items) =>
  [...items].sort((a, b) => {
    const createdDiff = toMillis(b?.createdAt) - toMillis(a?.createdAt);
    if (createdDiff !== 0) return createdDiff;
    const updatedDiff = toMillis(b?.updatedAt) - toMillis(a?.updatedAt);
    if (updatedDiff !== 0) return updatedDiff;
    return String(a?.id || "").localeCompare(String(b?.id || ""));
  });

const readSyncMeta = (uid) => {
  if (typeof window === "undefined" || !uid) return null;
  try {
    const raw = window.localStorage.getItem(`${SCRAP_SYNC_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return {
      lastSyncMs: typeof parsed.lastSyncMs === "number" ? parsed.lastSyncMs : 0,
      lastFullSyncAt: typeof parsed.lastFullSyncAt === "number" ? parsed.lastFullSyncAt : 0,
    };
  } catch {
    return null;
  }
};

const writeSyncMeta = (uid, meta) => {
  if (typeof window === "undefined" || !uid || !canPersistUserData()) return;
  try {
    window.localStorage.setItem(`${SCRAP_SYNC_STORAGE_PREFIX}${uid}`, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
};

const ScrapContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components
export const useScraps = () => useContext(ScrapContext);

export const ScrapProvider = ({ children }) => {
  const { user, refreshAiQuota } = useAuth();
  const uid = user?.uid || null;
  const [snapshotState, setSnapshotState] = useState(null);

  const activeUidRef = useRef(null);
  const itemsMapRef = useRef(new Map());
  const prevStatusMapRef = useRef(new Map());

  const commitMapToState = useCallback((targetUid) => {
    if (!targetUid || activeUidRef.current !== targetUid) return;
    const sorted = sortScraps(Array.from(itemsMapRef.current.values()));
    setSnapshotState({ uid: targetUid, items: sorted });
  }, []);

  // 지난번에 끝내지 못한 대화 삭제를 마칩니다.
  useEffect(() => {
    if (uid) void flushScrapChatDeletions(uid);
  }, [uid]);

  useEffect(() => {
    activeUidRef.current = uid;
    itemsMapRef.current = new Map();
    prevStatusMapRef.current = new Map();

    if (!uid) {
      return undefined;
    }

    let cancelled = false;
    let activeUnsub = null;
    let quotaRefreshTimer = null;

    const scheduleQuotaRefresh = () => {
      if (quotaRefreshTimer) return;
      quotaRefreshTimer = setTimeout(() => {
        quotaRefreshTimer = null;
        if (!cancelled) {
          refreshAiQuota?.().catch(() => {});
        }
      }, 400);
    };

    const fullQuery = query(
      collection(db, "scraps"),
      where("userId", "==", uid),
      orderBy("createdAt", "desc")
    );

    const replaceFromDocs = (docs, { checkTransitions = false } = {}) => {
      const nextMap = new Map();
      const nextStatusMap = new Map();
      let maxTs = 0;
      let hasCompletedTransition = false;

      for (const d of docs) {
        const data = { id: d.id, ...d.data({ serverTimestamps: "estimate" }) };
        nextMap.set(d.id, data);
        const status = data.status || null;
        nextStatusMap.set(d.id, status);
        if (checkTransitions) {
          const prevStatus = prevStatusMapRef.current.get(d.id);
          if (
            (prevStatus === "pending" || prevStatus === "processing") &&
            (status === "ready" || status === "failed")
          ) {
            hasCompletedTransition = true;
          }
        }
        const docTs = getDocWatermarkMs(data);
        if (docTs > maxTs) maxTs = docTs;
      }

      itemsMapRef.current = nextMap;
      prevStatusMapRef.current = nextStatusMap;
      if (hasCompletedTransition) {
        scheduleQuotaRefresh();
      }
      return maxTs;
    };

    const attachFullFallbackSnapshot = () => {
      // 로그아웃 정리로 DB가 닫히면 구독이 끊깁니다. 닫힌 DB를 다시 구독하지 않습니다.
      if (cancelled || isLeavingSession()) return;
      activeUnsub?.();
      activeUnsub = onSnapshot(
        fullQuery,
        (snapshot) => {
          if (cancelled) return;
          const maxTs = replaceFromDocs(snapshot.docs, { checkTransitions: true });
          const nowMs = Date.now();
          writeSyncMeta(uid, {
            lastSyncMs: maxTs,
            lastFullSyncAt: nowMs,
          });
          commitMapToState(uid);
        },
        (error) => {
          console.error("Failed to subscribe scraps:", error);
          if (!cancelled) {
            setSnapshotState({ uid, items: [] });
          }
        }
      );
    };

    const attachDeltaSnapshot = (initialWatermarkMs, initialLastFullSyncAt) => {
      if (cancelled) return;
      activeUnsub?.();

      const sinceMs = Math.max(0, initialWatermarkMs - DELTA_OVERLAP_MS);
      const deltaQuery = query(
        collection(db, "scraps"),
        where("userId", "==", uid),
        where("updatedAt", ">=", Timestamp.fromMillis(sinceMs)),
        orderBy("updatedAt", "desc")
      );

      let reconciled = false;
      let latestSyncMs = initialWatermarkMs;
      let latestFullSyncAt = initialLastFullSyncAt || 0;

      const reconcileWithServer = async () => {
        try {
          const nowMs = Date.now();
          const needsPeriodicFullSync =
            !latestFullSyncAt || nowMs - latestFullSyncAt > FULL_RECONCILE_INTERVAL_MS;

          let needsFullPull = needsPeriodicFullSync;
          if (!needsFullPull) {
            const countSnap = await getCountFromServer(
              query(collection(db, "scraps"), where("userId", "==", uid))
            );
            if (cancelled) return;
            const serverCount = countSnap.data().count;
            if (serverCount !== itemsMapRef.current.size) {
              needsFullPull = true;
            }
          }

          if (!needsFullPull || cancelled) return;

          const serverSnap = await getDocsFromServer(fullQuery);
          if (cancelled) return;
          const maxTs = replaceFromDocs(serverSnap.docs, { checkTransitions: true });
          const syncNow = Date.now();
          latestSyncMs = Math.max(latestSyncMs, maxTs);
          latestFullSyncAt = syncNow;
          writeSyncMeta(uid, {
            lastSyncMs: latestSyncMs,
            lastFullSyncAt: latestFullSyncAt,
          });
          commitMapToState(uid);
        } catch (err) {
          console.warn("Background scrap reconciliation skipped:", err?.message || err);
        }
      };

      activeUnsub = onSnapshot(
        deltaQuery,
        (snapshot) => {
          if (cancelled) return;

          let changed = false;
          let hasCompletedTransition = false;
          const removedRefs = [];

          for (const change of snapshot.docChanges()) {
            const docId = change.doc.id;
            if (change.type === "removed") {
              // 서버 확인 전의 수정도 removed로 오므로, 실제 삭제인지 캐시로 확인한 뒤 반영합니다.
              removedRefs.push(change.doc.ref);
              continue;
            }

            const data = { id: docId, ...change.doc.data({ serverTimestamps: "estimate" }) };
            const prevStatus = prevStatusMapRef.current.get(docId);
            const nextStatus = data.status || null;
            if (
              (prevStatus === "pending" || prevStatus === "processing") &&
              (nextStatus === "ready" || nextStatus === "failed")
            ) {
              hasCompletedTransition = true;
            }
            prevStatusMapRef.current.set(docId, nextStatus);
            itemsMapRef.current.set(docId, data);

            if (!change.doc.metadata?.hasPendingWrites) {
              const docTs = getDocWatermarkMs(data);
              if (docTs > latestSyncMs) {
                latestSyncMs = docTs;
              }
            }
            changed = true;
          }

          if (changed) {
            writeSyncMeta(uid, {
              lastSyncMs: latestSyncMs,
              lastFullSyncAt: latestFullSyncAt,
            });
            commitMapToState(uid);
          }

          if (removedRefs.length > 0) {
            void applyRemovedScraps(
              removedRefs,
              () => itemsMapRef.current,
              () => cancelled
            ).then((removalChanged) => {
              if (removalChanged) commitMapToState(uid);
            });
          }

          if (hasCompletedTransition) {
            scheduleQuotaRefresh();
          }

          if (!reconciled) {
            reconciled = true;
            void reconcileWithServer();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn(
            "Delta scrap subscription failed, falling back to full snapshot:",
            error?.code || error?.message || error
          );
          attachFullFallbackSnapshot();
        }
      );
    };

    const startSubscription = async () => {
      const syncMeta = readSyncMeta(uid);
      let cachedSnap = null;
      try {
        cachedSnap = await getDocsFromCache(fullQuery);
      } catch {
        cachedSnap = null;
      }

      if (cancelled) return;

      if (cachedSnap && !cachedSnap.empty && syncMeta?.lastSyncMs > 0) {
        const cachedMaxTs = replaceFromDocs(cachedSnap.docs, { checkTransitions: false });
        commitMapToState(uid);
        const watermarkMs = Math.max(syncMeta.lastSyncMs, cachedMaxTs);
        attachDeltaSnapshot(watermarkMs, syncMeta.lastFullSyncAt);
        return;
      }

      try {
        const serverSnap = await getDocsFromServer(fullQuery);
        if (cancelled) return;
        const maxTs = replaceFromDocs(serverSnap.docs, { checkTransitions: false });
        const nowMs = Date.now();
        const watermarkMs = maxTs;
        writeSyncMeta(uid, {
          lastSyncMs: watermarkMs,
          lastFullSyncAt: nowMs,
        });
        commitMapToState(uid);
        attachDeltaSnapshot(watermarkMs, nowMs);
      } catch (err) {
        if (cancelled) return;
        console.warn("Initial server scrap fetch failed, falling back to snapshot:", err);
        attachFullFallbackSnapshot();
      }
    };

    void startSubscription();

    return () => {
      cancelled = true;
      if (quotaRefreshTimer) {
        clearTimeout(quotaRefreshTimer);
      }
      activeUnsub?.();
    };
  }, [uid, commitMapToState, refreshAiQuota]);

  const effectiveScraps = useMemo(
    () => (uid && snapshotState?.uid === uid ? snapshotState.items : []),
    [uid, snapshotState]
  );
  const effectiveLoading = Boolean(uid) && snapshotState?.uid !== uid;

  // 정규화된 URL -> 스크랩 매핑으로 O(1) 중복 감지 지원
  const normalizedUrlMap = useMemo(() => {
    const map = new Map();
    for (const scrap of effectiveScraps) {
      const norm = normalizeUrlForDedup(scrap.url);
      if (norm && !map.has(norm)) {
        map.set(norm, scrap);
      }
    }
    return map;
  }, [effectiveScraps]);

  const findDuplicateScrap = useCallback(
    (rawUrl) => {
      const norm = normalizeUrlForDedup(rawUrl);
      if (!norm) return null;
      return normalizedUrlMap.get(norm) || null;
    },
    [normalizedUrlMap]
  );

  /**
   * 기기에 저장한 뒤 `{ id, isSynced, synced }`를 반환합니다. 서버 확인이 늦어지면(오프라인) `isSynced`가 false이고,
   * `synced`는 서버가 저장을 확인하면 끝나고 거절하면 실패합니다. Worker 접수는 서버에 문서가 있어야 하므로 그 뒤에 합니다.
   */
  const createScrap = useCallback(
    async (fields) => {
      const targetUid = activeUidRef.current;
      if (!targetUid) {
        throw new Error("User must be signed in to create a scrap");
      }

      const docRef = doc(collection(db, "scraps"));
      const nowClientTs = Timestamp.now();
      const optimisticDoc = {
        id: docRef.id,
        ...fields,
        userId: fields.userId || targetUid,
        createdAt: nowClientTs,
        updatedAt: nowClientTs,
      };

      itemsMapRef.current.set(docRef.id, optimisticDoc);
      prevStatusMapRef.current.set(docRef.id, optimisticDoc.status || null);
      commitMapToState(targetUid);

      const synced = setDoc(docRef, {
        ...fields,
        userId: fields.userId || targetUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((error) => {
        itemsMapRef.current.delete(docRef.id);
        prevStatusMapRef.current.delete(docRef.id);
        commitMapToState(targetUid);
        throw error;
      });
      const isSynced = await confirmOrQueue(synced);
      return { id: docRef.id, isSynced, synced };
    },
    [commitMapToState]
  );

  const applyOptimisticUpdate = useCallback(
    async (id, fields) => {
      if (!id) return;
      const targetUid = activeUidRef.current;
      const prevEntry = itemsMapRef.current.get(id);
      if (prevEntry && targetUid) {
        const nextEntry = {
          ...prevEntry,
          ...fields,
          updatedAt: Timestamp.now(),
        };
        itemsMapRef.current.set(id, nextEntry);
        if ("status" in fields) {
          prevStatusMapRef.current.set(id, fields.status || null);
        }
        commitMapToState(targetUid);
      }

      await confirmOrQueue(
        updateDoc(doc(db, "scraps", id), {
          ...fields,
          updatedAt: serverTimestamp(),
        }).catch((error) => {
          if (prevEntry && targetUid) {
            itemsMapRef.current.set(id, prevEntry);
            prevStatusMapRef.current.set(id, prevEntry.status || null);
            commitMapToState(targetUid);
          }
          throw error;
        })
      );
    },
    [commitMapToState]
  );

  const updateScrap = useCallback(
    async (id, fields) => {
      await applyOptimisticUpdate(id, fields);
    },
    [applyOptimisticUpdate]
  );

  const batchUpdateScraps = useCallback(
    async (updates = []) => {
      const targetUid = activeUidRef.current;
      const validUpdates = (Array.isArray(updates) ? updates : []).filter(
        (u) => u && typeof u.id === "string" && u.id && u.fields && typeof u.fields === "object"
      );
      if (validUpdates.length === 0) return;

      const prevSnapshots = [];
      for (const item of validUpdates) {
        const prevEntry = itemsMapRef.current.get(item.id);
        if (prevEntry && targetUid) {
          prevSnapshots.push({ id: item.id, prevEntry });
          itemsMapRef.current.set(item.id, {
            ...prevEntry,
            ...item.fields,
            updatedAt: Timestamp.now(),
          });
        }
      }
      if (prevSnapshots.length > 0 && targetUid) {
        commitMapToState(targetUid);
      }

      try {
        const CHUNK_SIZE = 400;
        for (let i = 0; i < validUpdates.length; i += CHUNK_SIZE) {
          const chunk = validUpdates.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const item of chunk) {
            batch.update(doc(db, "scraps", item.id), {
              ...item.fields,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
      } catch (error) {
        if (prevSnapshots.length > 0 && targetUid) {
          for (const snap of prevSnapshots) {
            itemsMapRef.current.set(snap.id, snap.prevEntry);
          }
          commitMapToState(targetUid);
        }
        throw error;
      }
    },
    [commitMapToState]
  );

  const batchCreateScraps = useCallback(
    async (items = []) => {
      const targetUid = activeUidRef.current;
      if (!targetUid) {
        throw new Error("User must be signed in to create scraps");
      }

      const validItems = (Array.isArray(items) ? items : []).filter(
        (item) => item && typeof item === "object"
      );
      if (validItems.length === 0) return [];

      const nowClientTs = Timestamp.now();
      const pendingDocs = validItems.map((fields) => {
        const docRef = doc(collection(db, "scraps"));
        return { docRef, fields };
      });

      for (const { docRef, fields } of pendingDocs) {
        const optimisticDoc = {
          id: docRef.id,
          ...fields,
          userId: fields.userId || targetUid,
          createdAt: nowClientTs,
          updatedAt: nowClientTs,
        };
        itemsMapRef.current.set(docRef.id, optimisticDoc);
        prevStatusMapRef.current.set(docRef.id, optimisticDoc.status || null);
      }
      commitMapToState(targetUid);

      try {
        const CHUNK_SIZE = 400;
        for (let i = 0; i < pendingDocs.length; i += CHUNK_SIZE) {
          const chunk = pendingDocs.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const { docRef, fields } of chunk) {
            batch.set(docRef, {
              ...fields,
              userId: fields.userId || targetUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
        return pendingDocs.map(({ docRef }) => docRef.id);
      } catch (error) {
        for (const { docRef } of pendingDocs) {
          itemsMapRef.current.delete(docRef.id);
          prevStatusMapRef.current.delete(docRef.id);
        }
        commitMapToState(targetUid);
        throw error;
      }
    },
    [commitMapToState]
  );

  const togglePin = useCallback(
    async (scrap) => {
      if (!scrap?.id) return;
      await applyOptimisticUpdate(scrap.id, {
        isPinned: !scrap.isPinned,
      });
    },
    [applyOptimisticUpdate]
  );

  const toggleRead = useCallback(
    async (scrap) => {
      if (!scrap?.id) return;
      await applyOptimisticUpdate(scrap.id, {
        isRead: !scrap.isRead,
      });
    },
    [applyOptimisticUpdate]
  );

  const markRead = useCallback(
    async (scrap) => {
      if (!scrap?.id || scrap.isRead === true) return;
      try {
        await applyOptimisticUpdate(scrap.id, {
          isRead: true,
        });
      } catch (err) {
        console.warn("Failed to mark scrap as read:", err);
      }
    },
    [applyOptimisticUpdate]
  );

  const saveUserNote = useCallback(
    async (id, userNote) => {
      if (!id) return;
      const cleanNote = typeof userNote === "string" ? userNote.slice(0, 5000) : "";
      await applyOptimisticUpdate(id, {
        userNote: cleanNote,
      });
    },
    [applyOptimisticUpdate]
  );

  const toggleCheckedItem = useCallback(
    async (scrap, itemKey) => {
      if (!scrap?.id || !itemKey) return;
      const current = Array.isArray(scrap.checkedItems) ? scrap.checkedItems : [];
      const exists = current.includes(itemKey);
      const next = exists
        ? current.filter((k) => k !== itemKey)
        : [...current, itemKey].slice(0, 100);
      await applyOptimisticUpdate(scrap.id, {
        checkedItems: next,
      });
    },
    [applyOptimisticUpdate]
  );

  const resetCheckedItems = useCallback(
    async (id) => {
      if (!id) return;
      await applyOptimisticUpdate(id, {
        checkedItems: [],
      });
    },
    [applyOptimisticUpdate]
  );

  const deleteScrap = useCallback(
    async (id) => {
      if (!id) return;
      const targetUid = activeUidRef.current;
      const prevEntry = itemsMapRef.current.get(id);
      if (prevEntry && targetUid) {
        itemsMapRef.current.delete(id);
        prevStatusMapRef.current.delete(id);
        commitMapToState(targetUid);
      }
      if (targetUid) queueScrapChatDeletion(targetUid, id);
      const removeScrap = async () => {
        try {
          await deleteDoc(doc(db, "scraps", id));
          clearScrapChatSession(id);
          if (targetUid) void flushScrapChatDeletions(targetUid);
        } catch (error) {
          if (targetUid) cancelScrapChatDeletion(targetUid, id);
          if (prevEntry && targetUid) {
            itemsMapRef.current.set(id, prevEntry);
            prevStatusMapRef.current.set(id, prevEntry.status || null);
            commitMapToState(targetUid);
          }
          throw error;
        }
      };
      await confirmOrQueue(removeScrap());
    },
    [commitMapToState]
  );

  const value = useMemo(
    () => ({
      scraps: effectiveScraps,
      loading: effectiveLoading,
      findDuplicateScrap,
      createScrap,
      batchCreateScraps,
      updateScrap,
      batchUpdateScraps,
      togglePin,
      toggleRead,
      markRead,
      saveUserNote,
      toggleCheckedItem,
      resetCheckedItems,
      deleteScrap,
    }),
    [
      effectiveScraps,
      effectiveLoading,
      findDuplicateScrap,
      createScrap,
      batchCreateScraps,
      updateScrap,
      batchUpdateScraps,
      togglePin,
      toggleRead,
      markRead,
      saveUserNote,
      toggleCheckedItem,
      resetCheckedItems,
      deleteScrap,
    ]
  );

  return <ScrapContext.Provider value={value}>{children}</ScrapContext.Provider>;
};
