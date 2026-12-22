import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { db } from "../firebase/firebase";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { useAuth } from "./AuthContext";
import { useScraps } from "./ScrapContext";
import { isLeavingSession } from "../services/localUserData";
import { confirmOrQueue } from "../services/pendingWrite";
import { trackEvent } from "../services/telemetry";
import { deleteArtifactsForSpace } from "../services/spaceArtifacts";
import {
  migrateLegacySharedSpaces,
  publishSharedSpace,
  refreshSharedSpace,
  revokeSharedSpace,
} from "../services/sharedSpaceStore";
import { normalizeUrlForDedup } from "../services/scraper";
import { MAX_SPACES, SPACE_COLOR_KEYS, SPACE_ICON_KEYS } from "../utils/spaceMeta";
import {
  MAX_ARTIFACT_SOURCES,
  MAX_SHARED_ARTIFACTS,
  SHARE_ID_REGEX,
  buildSharedSpaceSnapshot,
  generateShareId,
  sanitizeSnapshotHttpUrl,
} from "../utils/sharedSpaceSnapshot";

const ALLOWED_ICONS = new Set(SPACE_ICON_KEYS);
const ALLOWED_COLORS = new Set(SPACE_COLOR_KEYS);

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

const sortSpaces = (items) =>
  [...items].sort((a, b) => {
    const orderDiff = (Number(a?.sortOrder) || 0) - (Number(b?.sortOrder) || 0);
    if (orderDiff !== 0) return orderDiff;
    const createdDiff = toMillis(b?.createdAt) - toMillis(a?.createdAt);
    if (createdDiff !== 0) return createdDiff;
    return String(a?.name || "").localeCompare(String(b?.name || ""));
  });

const SpaceContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components
export const useSpaces = () => useContext(SpaceContext);

export const SpaceProvider = ({ children }) => {
  const { user, hasConsent, preferredLanguage } = useAuth();
  const {
    findDuplicateScrap,
    batchCreateScraps,
    updateScrap,
    batchUpdateScraps,
  } = useScraps();
  const uid = user?.uid || null;
  const email = user?.email || "";

  const [snapshotState, setSnapshotState] = useState(null);
  const [filterState, setFilterState] = useState({ uid: null, filter: "all" });

  useEffect(() => {
    if (!uid) return undefined;

    let cancelled = false;
    let activeUnsub = null;

    const orderedQuery = query(
      collection(db, "spaces"),
      where("userId", "==", uid),
      orderBy("sortOrder", "asc"),
      orderBy("createdAt", "desc")
    );
    const simpleQuery = query(collection(db, "spaces"), where("userId", "==", uid));

    const subscribe = (targetQuery, allowFallback) => {
      activeUnsub?.();
      activeUnsub = onSnapshot(
        targetQuery,
        (snapshot) => {
          if (cancelled) return;
          const list = snapshot.docs.map((d) => ({
            id: d.id,
            ...d.data({ serverTimestamps: "estimate" }),
          }));
          setSnapshotState({ uid, items: sortSpaces(list) });
        },
        (error) => {
          // 로그아웃 정리로 DB가 닫히면 구독이 끊깁니다. 닫힌 DB를 다시 구독하지 않습니다.
          if (cancelled || isLeavingSession()) return;
          if (allowFallback) {
            console.warn("Indexed spaces query unavailable, falling back to simple query:", error?.code || error);
            subscribe(simpleQuery, false);
          } else {
            console.error("Failed to subscribe spaces:", error);
            setSnapshotState({ uid, items: [] });
          }
        }
      );
    };

    subscribe(orderedQuery, true);

    return () => {
      cancelled = true;
      activeUnsub?.();
    };
  }, [uid]);

  // 공개 문서에 uid가 남은 구형 공유를 새 구조로 옮깁니다. 실패해도 다음 실행에서 다시 시도합니다.
  useEffect(() => {
    if (!uid || !hasConsent) return;
    migrateLegacySharedSpaces(db, { uid, email }).catch((error) => {
      console.warn("Failed to check legacy shared spaces:", error?.code || error);
    });
  }, [uid, email, hasConsent]);

  const spaces = useMemo(
    () => (uid && snapshotState?.uid === uid ? snapshotState.items : []),
    [uid, snapshotState]
  );
  const loading = Boolean(uid) && snapshotState?.uid !== uid;

  const spaceMap = useMemo(() => {
    const map = new Map();
    for (const sp of spaces) {
      map.set(sp.id, sp);
    }
    return map;
  }, [spaces]);

  const activeSpaceFilter = useMemo(() => {
    if (!uid || filterState.uid !== uid) return "all";
    const f = filterState.filter;
    if (f === "all" || f === "inbox") return f;
    if (loading || spaceMap.has(f)) return f;
    return "all";
  }, [uid, filterState, loading, spaceMap]);

  const setActiveSpaceFilter = useCallback(
    (nextFilter) => {
      if (!uid) return;
      setFilterState({ uid, filter: nextFilter || "all" });
    },
    [uid]
  );

  const createSpace = useCallback(
    async ({ name, description = "", icon = "folder", color = "teal", autoClassify = true, sortOrder = null }) => {
      if (!uid) {
        throw new Error("User must be signed in to create a space");
      }
      if (spaces.length >= MAX_SPACES) {
        const err = new Error("Space limit reached");
        err.code = "SPACE_LIMIT_REACHED";
        throw err;
      }

      const cleanName = typeof name === "string" ? name.trim().slice(0, 60) : "";
      if (!cleanName) {
        const err = new Error("Space name is required");
        err.code = "INVALID_SPACE_NAME";
        throw err;
      }

      const cleanDescription =
        typeof description === "string" ? description.trim().slice(0, 300) : "";
      const safeIcon = ALLOWED_ICONS.has(icon) ? icon : "folder";
      const safeColor = ALLOWED_COLORS.has(color) ? color : "teal";
      const computedSortOrder =
        Number.isFinite(Number(sortOrder)) && sortOrder !== null
          ? Math.max(0, Number(sortOrder))
          : spaces.reduce((max, s) => Math.max(max, Number(s?.sortOrder) || 0), 0) + 1;

      const docRef = doc(collection(db, "spaces"));
      await confirmOrQueue(
        setDoc(docRef, {
          userId: uid,
          name: cleanName,
          description: cleanDescription,
          icon: safeIcon,
          color: safeColor,
          autoClassify: Boolean(autoClassify),
          shareId: null,
          sortOrder: Math.min(1000000, computedSortOrder),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      trackEvent("space_created", { subKey: safeIcon });
      return { id: docRef.id };
    },
    [uid, spaces]
  );

  const updateSpace = useCallback(
    async (spaceId, patch = {}) => {
      if (!uid || !spaceId) return;
      const updates = {};

      if ("name" in patch) {
        const cleanName = typeof patch.name === "string" ? patch.name.trim().slice(0, 60) : "";
        if (!cleanName) {
          const err = new Error("Space name is required");
          err.code = "INVALID_SPACE_NAME";
          throw err;
        }
        updates.name = cleanName;
      }
      if ("description" in patch) {
        updates.description =
          typeof patch.description === "string" ? patch.description.trim().slice(0, 300) : "";
      }
      if ("icon" in patch) {
        updates.icon = ALLOWED_ICONS.has(patch.icon) ? patch.icon : "folder";
      }
      if ("color" in patch) {
        updates.color = ALLOWED_COLORS.has(patch.color) ? patch.color : "teal";
      }
      if ("autoClassify" in patch) {
        updates.autoClassify = Boolean(patch.autoClassify);
      }
      if ("shareId" in patch) {
        updates.shareId = patch.shareId || null;
      }
      if ("sortOrder" in patch && Number.isFinite(Number(patch.sortOrder))) {
        updates.sortOrder = Math.max(0, Math.min(1000000, Number(patch.sortOrder)));
      }

      if (Object.keys(updates).length === 0) return;

      await confirmOrQueue(
        updateDoc(doc(db, "spaces", spaceId), {
          ...updates,
          updatedAt: serverTimestamp(),
        })
      );
    },
    [uid]
  );

  const deleteSpace = useCallback(
    async (spaceId) => {
      if (!uid || !spaceId) return;

      // 1. Revoke the public snapshot first so a failure leaves the space untouched
      const existingShareId = spaceMap.get(spaceId)?.shareId;
      if (existingShareId) {
        await revokeSharedSpace(db, { spaceId, shareId: existingShareId });
      }

      // 2. Detach scraps referencing this space (scraps are never deleted)
      const scrapsSnap = await getDocs(
        query(collection(db, "scraps"), where("userId", "==", uid))
      );
      const detachUpdates = [];
      for (const d of scrapsSnap.docs) {
        const data = d.data();
        if (data.spaceId === spaceId || data.suggestedSpaceId === spaceId) {
          const fields = {};
          if (data.spaceId === spaceId) {
            fields.spaceId = null;
          }
          if (data.suggestedSpaceId === spaceId || data.spaceId === spaceId) {
            fields.suggestedSpaceId = null;
            fields.spaceConfidence = null;
          }
          detachUpdates.push({ id: d.id, fields });
        }
      }

      if (detachUpdates.length > 0) {
        await batchUpdateScraps(detachUpdates);
      }

      // 3. Delete saved artifacts owned by this space
      await deleteArtifactsForSpace(uid, spaceId);

      // 4. Delete space document
      await deleteDoc(doc(db, "spaces", spaceId));

      setFilterState((prev) =>
        prev.uid === uid && prev.filter === spaceId ? { uid, filter: "all" } : prev
      );
    },
    [uid, batchUpdateScraps, spaceMap]
  );

  const assignScrapToSpace = useCallback(
    async (scrapId, spaceId) => {
      if (!scrapId) return;
      await updateScrap(scrapId, {
        spaceId: spaceId || null,
        suggestedSpaceId: null,
        spaceConfidence: null,
      });
    },
    [updateScrap]
  );

  const acceptSuggestedSpace = useCallback(
    async (scrap) => {
      if (!scrap?.id || !scrap?.suggestedSpaceId) return;
      if (!spaceMap.has(scrap.suggestedSpaceId)) {
        await updateScrap(scrap.id, {
          suggestedSpaceId: null,
          spaceConfidence: null,
        });
        return;
      }
      await updateScrap(scrap.id, {
        spaceId: scrap.suggestedSpaceId,
        suggestedSpaceId: null,
      });
      trackEvent("space_suggestion_accepted", { subKey: scrap.contentType || "general" });
    },
    [spaceMap, updateScrap]
  );

  const dismissSuggestedSpace = useCallback(
    async (scrap) => {
      if (!scrap?.id) return;
      await updateScrap(scrap.id, {
        suggestedSpaceId: null,
        spaceConfidence: null,
      });
      trackEvent("space_suggestion_dismissed", { subKey: scrap.contentType || "general" });
    },
    [updateScrap]
  );

  const batchAssignSpaces = useCallback(
    async (assignments = []) => {
      const updates = (Array.isArray(assignments) ? assignments : [])
        .filter((a) => a && typeof a.scrapId === "string" && a.scrapId)
        .map((a) => ({
          id: a.scrapId,
          fields: {
            spaceId: a.spaceId || null,
            suggestedSpaceId: null,
            spaceConfidence:
              typeof a.confidence === "number" && Number.isFinite(a.confidence)
                ? Math.round(Math.min(1, Math.max(0, a.confidence)) * 100) / 100
                : null,
          },
        }));

      if (updates.length === 0) return;
      await batchUpdateScraps(updates);
      trackEvent("space_batch_applied");
    },
    [batchUpdateScraps]
  );

  const publishSpaceShare = useCallback(
    async ({
      space,
      scraps = [],
      artifacts = [],
      curatorName = null,
      includeNotes = false,
    } = {}) => {
      if (!uid || !space?.id) {
        throw new Error("Space and user are required");
      }

      const shareId = generateShareId(22);
      const snapshot = buildSharedSpaceSnapshot({
        space,
        scraps,
        artifacts,
        curatorName,
        includeNotes,
      });

      await publishSharedSpace(db, { uid, spaceId: space.id, shareId, snapshot });

      trackEvent("share_published");
      return { shareId, snapshot };
    },
    [uid]
  );

  const refreshSpaceShare = useCallback(
    async ({
      space,
      scraps = [],
      artifacts = [],
      curatorName = null,
      includeNotes = false,
    } = {}) => {
      if (!uid || !space?.id || !space?.shareId || !SHARE_ID_REGEX.test(space.shareId)) {
        throw new Error("Active shared space link is required");
      }

      const snapshot = buildSharedSpaceSnapshot({
        space,
        scraps,
        artifacts,
        curatorName,
        includeNotes,
      });

      await refreshSharedSpace(db, { uid, email, shareId: space.shareId, snapshot });

      trackEvent("share_refreshed");
      return { shareId: space.shareId, snapshot };
    },
    [uid, email]
  );

  const revokeSpaceShare = useCallback(
    async (space) => {
      if (!uid || !space?.id) return;
      await revokeSharedSpace(db, { spaceId: space.id, shareId: space.shareId });
      trackEvent("share_revoked");
    },
    [uid]
  );

  const cloneSharedSpace = useCallback(
    async (sharedSpace, { moveDuplicates = false, copySuffix = " (Copy)" } = {}) => {
      if (!uid || !sharedSpace) {
        throw new Error("Authenticated user and shared space are required");
      }
      if (spaces.length >= MAX_SPACES) {
        const err = new Error("Space limit reached");
        err.code = "SPACE_LIMIT_REACHED";
        throw err;
      }

      const existingNames = new Set(
        spaces.map((s) => String(s?.name || "").trim().toLowerCase()).filter(Boolean)
      );
      const rawTitle = String(sharedSpace.title || "Shared Space").trim().slice(0, 60);
      const baseTitle = rawTitle || "Shared Space";
      const safeSuffix = String(copySuffix || " (Copy)").slice(0, 20);

      let targetName = baseTitle;
      if (existingNames.has(targetName.toLowerCase())) {
        const head = baseTitle.slice(0, Math.max(1, 60 - safeSuffix.length)).trim();
        targetName = `${head}${safeSuffix}`;
        let counter = 2;
        while (existingNames.has(targetName.toLowerCase()) && counter < 50) {
          const numSuffix = `${safeSuffix} ${counter}`;
          const numHead = baseTitle.slice(0, Math.max(1, 60 - numSuffix.length)).trim();
          targetName = `${numHead}${numSuffix}`;
          counter += 1;
        }
      }

      const created = await createSpace({
        name: targetName,
        description: String(sharedSpace.description || "").trim().slice(0, 300),
        icon: ALLOWED_ICONS.has(sharedSpace.icon) ? sharedSpace.icon : "folder",
        color: ALLOWED_COLORS.has(sharedSpace.color) ? sharedSpace.color : "teal",
        autoClassify: true,
      });
      const newSpaceId = created.id;

      const items = Array.isArray(sharedSpace.items) ? sharedSpace.items.slice(0, 50) : [];
      const seenNormUrls = new Set();
      const normUrlByItemIdx = new Map();
      const scrapIdByNormUrl = new Map();
      const newScrapNormUrls = [];
      const newScraps = [];
      const moveUpdates = [];
      const movedIdSet = new Set();
      let skippedCount = 0;

      for (const [itemIdx, item] of items.entries()) {
        if (!item || typeof item !== "object") continue;
        const safeUrl = sanitizeSnapshotHttpUrl(item.url, 2048);
        if (!safeUrl) continue;

        const normUrl = normalizeUrlForDedup(safeUrl) || safeUrl;
        normUrlByItemIdx.set(itemIdx, normUrl);
        if (seenNormUrls.has(normUrl)) continue;
        seenNormUrls.add(normUrl);

        const existing = findDuplicateScrap?.(safeUrl);
        if (existing) {
          scrapIdByNormUrl.set(normUrl, existing.id);
          if (moveDuplicates && existing.id && !movedIdSet.has(existing.id)) {
            movedIdSet.add(existing.id);
            moveUpdates.push({
              id: existing.id,
              fields: {
                spaceId: newSpaceId,
                suggestedSpaceId: null,
                spaceConfidence: null,
              },
            });
          } else {
            skippedCount += 1;
          }
          continue;
        }

        const safeTitle = String(item.title || "Untitled").trim().slice(0, 500) || "Untitled";
        const safeThumb = sanitizeSnapshotHttpUrl(item.thumbnail, 500) || null;
        const safeTags = Array.isArray(item.tags)
          ? item.tags.map((t) => String(t || "").trim()).filter(Boolean).slice(0, 10)
          : [];
        const safeType =
          typeof item.contentType === "string" &&
          ["general", "recipe", "tech", "video", "place", "product"].includes(item.contentType)
            ? item.contentType
            : "general";
        const safeSummary =
          typeof item.fullSummary === "string" ? item.fullSummary.trim().slice(0, 15000) : "";
        const safeNote =
          typeof item.userNote === "string" ? item.userNote.trim().slice(0, 5000) : "";

        newScrapNormUrls.push(normUrl);
        newScraps.push({
          userId: uid,
          sourceType: "url",
          url: safeUrl,
          title: safeTitle,
          originalTitle: safeTitle,
          thumbnail: safeThumb,
          tags: safeTags,
          fullSummary: safeSummary,
          contentType: safeType,
          isPinned: false,
          isRead: false,
          userNote: safeNote,
          checkedItems: [],
          status: "ready",
          errorMessage: null,
          spaceId: newSpaceId,
          suggestedSpaceId: null,
          spaceConfidence: null,
        });
      }

      if (newScraps.length > 0) {
        const newIds = await batchCreateScraps(newScraps);
        newIds.forEach((id, idx) => scrapIdByNormUrl.set(newScrapNormUrls[idx], id));
      }
      if (moveUpdates.length > 0) {
        await batchUpdateScraps(moveUpdates);
      }

      const rawArtifacts = Array.isArray(sharedSpace.artifacts)
        ? sharedSpace.artifacts.slice(0, MAX_SHARED_ARTIFACTS)
        : [];
      const artifactDocs = [];
      const safeLang = ["en", "ja", "ko", "zh"].includes(preferredLanguage)
        ? preferredLanguage
        : "en";
      for (const art of rawArtifacts) {
        if (!art || typeof art !== "object") continue;
        const artTitle = typeof art.title === "string" ? art.title.trim().slice(0, 200) : "";
        const artContent = typeof art.content === "string" ? art.content.trim().slice(0, 20000) : "";
        if (!artTitle || !artContent) continue;
        const artPreset = [
          "comparison_table",
          "action_itinerary",
          "executive_briefing",
          "draft_outline",
          "custom_prompt",
        ].includes(art.presetType)
          ? art.presetType
          : "executive_briefing";
        artifactDocs.push({
          userId: uid,
          spaceId: newSpaceId,
          presetType: artPreset,
          title: artTitle,
          content: artContent,
          // 출처 번호는 배열 위치로 정해지므로, 연결할 수 없는 출처도 자리를 비우지 않습니다.
          sourceScrapIds: (Array.isArray(art.sourceRefs) ? art.sourceRefs : [])
            .slice(0, MAX_ARTIFACT_SOURCES)
            .map(
              (ref, idx) =>
                scrapIdByNormUrl.get(normUrlByItemIdx.get(ref)) || `unavailable-${idx + 1}`
            ),
          language: safeLang,
        });
      }

      if (artifactDocs.length > 0) {
        const batch = writeBatch(db);
        for (const payload of artifactDocs) {
          const ref = doc(collection(db, "spaceArtifacts"));
          batch.set(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }

      setActiveSpaceFilter(newSpaceId);
      trackEvent("public_share_cloned", {
        subKey: moveDuplicates ? "move_dups" : "skip_dups",
      });

      return {
        spaceId: newSpaceId,
        spaceName: targetName,
        createdCount: newScraps.length,
        movedCount: moveUpdates.length,
        skippedCount,
        artifactCount: artifactDocs.length,
      };
    },
    [
      uid,
      spaces,
      createSpace,
      findDuplicateScrap,
      batchCreateScraps,
      batchUpdateScraps,
      preferredLanguage,
      setActiveSpaceFilter,
    ]
  );

  const value = useMemo(
    () => ({
      spaces,
      loading,
      spaceMap,
      activeSpaceFilter,
      setActiveSpaceFilter,
      createSpace,
      updateSpace,
      deleteSpace,
      assignScrapToSpace,
      acceptSuggestedSpace,
      dismissSuggestedSpace,
      batchAssignSpaces,
      publishSpaceShare,
      refreshSpaceShare,
      revokeSpaceShare,
      cloneSharedSpace,
    }),
    [
      spaces,
      loading,
      spaceMap,
      activeSpaceFilter,
      setActiveSpaceFilter,
      createSpace,
      updateSpace,
      deleteSpace,
      assignScrapToSpace,
      acceptSuggestedSpace,
      dismissSuggestedSpace,
      batchAssignSpaces,
      publishSpaceShare,
      refreshSpaceShare,
      revokeSpaceShare,
      cloneSharedSpace,
    ]
  );

  return <SpaceContext.Provider value={value}>{children}</SpaceContext.Provider>;
};
