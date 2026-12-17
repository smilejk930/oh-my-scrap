import { getDocFromCache } from "firebase/firestore";

const lookupRemovedDoc = async (ref) => {
  try {
    const snap = await getDocFromCache(ref);
    return snap.exists()
      ? { state: "exists", data: snap.data({ serverTimestamps: "estimate" }) }
      : { state: "deleted" };
  } catch (error) {
    // 캐시에 없으면 삭제된 것으로 봅니다. 그 밖의 오류는 판단할 수 없으므로 목록을 건드리지 않습니다.
    return { state: error?.code === "unavailable" ? "deleted" : "unknown" };
  }
};

/**
 * `updatedAt` 증분 구독의 `removed` 이벤트를 목록에 반영합니다.
 * 서버 확인 전의 `serverTimestamp()`는 `updatedAt >=` 조건에 맞지 않아, 수정만 해도 `removed`가 옵니다.
 * 그래서 로컬 캐시를 확인해 실제로 삭제된 문서만 제거합니다. 목록이 바뀌었으면 `true`를 반환합니다.
 */
export const applyRemovedScraps = async (refs, getItems, isCancelled = () => false) => {
  const targets = refs
    .map((ref) => ({ ref, entry: getItems().get(ref.id) }))
    .filter(({ entry }) => entry);
  const results = await Promise.all(targets.map(({ ref }) => lookupRemovedDoc(ref)));
  if (isCancelled()) return false;

  const items = getItems();
  let changed = false;
  targets.forEach(({ ref, entry }, i) => {
    const { state, data } = results[i];
    if (state === "deleted") {
      changed = items.delete(ref.id) || changed;
    } else if (state === "exists" && items.get(ref.id) === entry) {
      // 확인하는 사이 항목이 바뀌었으면 그쪽이 더 최신이므로 덮어쓰지 않습니다.
      items.set(ref.id, { id: ref.id, ...data });
      changed = true;
    }
  });
  return changed;
};
