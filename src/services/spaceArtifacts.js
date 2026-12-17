import { db } from "../firebase/firebase";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from "firebase/firestore";
import { isLeavingSession } from "./localUserData";
import { trackEvent } from "./telemetry";

export const MAX_ARTIFACTS_PER_SPACE = 10;

const ALLOWED_PRESET_TYPES = new Set([
  "comparison_table",
  "action_itinerary",
  "executive_briefing",
  "draft_outline",
  "custom_prompt",
]);

const ALLOWED_LANGUAGES = new Set(["en", "ja", "ko", "zh"]);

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

const sortArtifactsDesc = (items) =>
  [...items].sort((a, b) => {
    const diff = toMillis(b?.createdAt) - toMillis(a?.createdAt);
    if (diff !== 0) return diff;
    return String(b?.id || "").localeCompare(String(a?.id || ""));
  });

/**
 * 특정 공간의 저장된 AI 아티팩트 목록을 실시간 구독합니다 (복합 인덱스 미준비 시 단순 쿼리 폴백).
 */
export const subscribeSpaceArtifacts = (uid, spaceId, onUpdate, onError) => {
  if (!uid || !spaceId) {
    return () => {};
  }

  let cancelled = false;
  let activeUnsub = null;

  const orderedQuery = query(
    collection(db, "spaceArtifacts"),
    where("userId", "==", uid),
    where("spaceId", "==", spaceId),
    orderBy("createdAt", "desc")
  );
  const simpleQuery = query(
    collection(db, "spaceArtifacts"),
    where("userId", "==", uid),
    where("spaceId", "==", spaceId)
  );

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
        onUpdate?.(sortArtifactsDesc(list));
      },
      (error) => {
        // 로그아웃 정리로 DB가 닫히면 구독이 끊깁니다. 닫힌 DB를 다시 구독하지 않습니다.
        if (cancelled || isLeavingSession()) return;
        if (allowFallback) {
          console.warn("Indexed spaceArtifacts query unavailable, falling back to simple query:", error?.code || error);
          subscribe(simpleQuery, false);
        } else {
          console.error("Failed to subscribe spaceArtifacts:", error);
          onError?.(error);
        }
      }
    );
  };

  subscribe(orderedQuery, true);

  return () => {
    cancelled = true;
    activeUnsub?.();
  };
};

/**
 * 특정 공간의 저장된 AI 아티팩트 목록을 단건 조회합니다.
 */
export const listSpaceArtifacts = async (uid, spaceId) => {
  if (!uid || !spaceId) return [];

  const orderedQuery = query(
    collection(db, "spaceArtifacts"),
    where("userId", "==", uid),
    where("spaceId", "==", spaceId),
    orderBy("createdAt", "desc")
  );
  const simpleQuery = query(
    collection(db, "spaceArtifacts"),
    where("userId", "==", uid),
    where("spaceId", "==", spaceId)
  );

  let snap;
  try {
    snap = await getDocs(orderedQuery);
  } catch {
    snap = await getDocs(simpleQuery);
  }

  const list = snap.docs.map((d) => ({
    id: d.id,
    ...d.data(),
  }));
  return sortArtifactsDesc(list);
};

/**
 * 2차 가공 인사이트 아티팩트를 Firestore `spaceArtifacts` 컬렉션에 저장합니다 (공간당 최대 10개).
 */
export const saveSpaceArtifact = async ({
  uid,
  spaceId,
  presetType,
  title,
  content,
  sourceScrapIds = [],
  language = "en",
}) => {
  if (!uid || !spaceId) {
    throw new Error("User ID and Space ID are required");
  }

  const safePresetType = ALLOWED_PRESET_TYPES.has(presetType)
    ? presetType
    : "executive_briefing";

  const existingSnap = await getDocs(
    query(
      collection(db, "spaceArtifacts"),
      where("userId", "==", uid),
      where("spaceId", "==", spaceId)
    )
  );
  if (existingSnap.size >= MAX_ARTIFACTS_PER_SPACE) {
    const err = new Error("Space artifact limit reached");
    err.code = "ARTIFACT_LIMIT_REACHED";
    throw err;
  }

  const cleanTitle = typeof title === "string" ? title.trim().slice(0, 200) : "";
  const cleanContent = typeof content === "string" ? content.trim().slice(0, 20000) : "";
  if (!cleanTitle || !cleanContent) {
    throw new Error("Artifact title and content are required");
  }

  const dedupedIds = [];
  const seen = new Set();
  for (const id of Array.isArray(sourceScrapIds) ? sourceScrapIds : []) {
    if (typeof id !== "string") continue;
    const trimmed = id.trim();
    if (!trimmed || trimmed.length > 128 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    dedupedIds.push(trimmed);
    if (dedupedIds.length >= 50) break;
  }

  const safeLanguage = ALLOWED_LANGUAGES.has(language) ? language : "en";

  const docRef = await addDoc(collection(db, "spaceArtifacts"), {
    userId: uid,
    spaceId,
    presetType: safePresetType,
    title: cleanTitle,
    content: cleanContent,
    sourceScrapIds: dedupedIds,
    language: safeLanguage,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  trackEvent("artifact_saved", { subKey: safePresetType });

  return {
    id: docRef.id,
    userId: uid,
    spaceId,
    presetType: safePresetType,
    title: cleanTitle,
    content: cleanContent,
    sourceScrapIds: dedupedIds,
    language: safeLanguage,
  };
};

/**
 * 저장된 AI 아티팩트를 단건 삭제합니다.
 */
export const deleteSpaceArtifact = async (artifactId) => {
  if (!artifactId) return;
  await deleteDoc(doc(db, "spaceArtifacts", artifactId));
};

/**
 * 특정 공간 삭제 시 속해 있던 아티팩트들을 함께 정리합니다.
 */
export const deleteArtifactsForSpace = async (uid, spaceId) => {
  if (!uid || !spaceId) return;
  const snap = await getDocs(
    query(
      collection(db, "spaceArtifacts"),
      where("userId", "==", uid),
      where("spaceId", "==", spaceId)
    )
  );
  if (snap.empty) return;

  const CHUNK_SIZE = 400;
  for (let i = 0; i < snap.docs.length; i += CHUNK_SIZE) {
    const chunk = snap.docs.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const d of chunk) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
};
