import {
  collection,
  deleteField,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { isEmailAsName } from "../utils/curatorName.js";
import { SHARE_ID_REGEX } from "../utils/sharedSpaceSnapshot.js";

/**
 * 공유 1건 삭제는 규칙에서 문서 조회를 최대 2회 쓰고, 배치당 한도는 20회입니다.
 */
export const SHARE_DELETE_CHUNK_SIZE = 5;

const publicRef = (db, shareId) => doc(db, "sharedSpaces", shareId);
const ownerRef = (db, shareId) => doc(db, "sharedSpaceOwners", shareId);

const addShareDeletes = (batch, db, shareId) => {
  batch.delete(publicRef(db, shareId));
  batch.delete(ownerRef(db, shareId));
};

/**
 * 공개 문서, 소유자 문서, 공간의 shareId를 한 배치로 기록합니다.
 */
export const publishSharedSpace = async (db, { uid, spaceId, shareId, snapshot }) => {
  const batch = writeBatch(db);
  batch.set(publicRef(db, shareId), {
    ...snapshot,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(ownerRef(db, shareId), {
    userId: uid,
    sourceSpaceId: spaceId,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, "spaces", spaceId), { shareId, updatedAt: serverTimestamp() });
  await batch.commit();
};

const migrateLegacyShare = async (db, { uid, email, shareSnap }) => {
  const data = shareSnap.data();
  const batch = writeBatch(db);
  batch.update(shareSnap.ref, {
    userId: deleteField(),
    sourceSpaceId: deleteField(),
    ...(isEmailAsName(data.curatorName, email) ? { curatorName: null } : {}),
  });
  batch.set(ownerRef(db, shareSnap.id), {
    userId: uid,
    sourceSpaceId: data.sourceSpaceId,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
};

/**
 * 공개 문서에 소유자 uid가 남아 있는 구형 공유를 새 구조로 옮깁니다.
 * 문서별로 독립 실행하므로 일부가 실패해도 나머지는 진행되고, 다음 실행에서 다시 시도합니다.
 */
export const migrateLegacySharedSpaces = async (db, { uid, email }) => {
  const legacySnap = await getDocsFromServer(
    query(collection(db, "sharedSpaces"), where("userId", "==", uid))
  );
  const result = { migrated: 0, failed: 0 };
  for (const shareSnap of legacySnap.docs) {
    try {
      await migrateLegacyShare(db, { uid, email, shareSnap });
      result.migrated += 1;
    } catch (error) {
      result.failed += 1;
      console.warn("Failed to migrate shared space:", error?.code || error);
    }
  }
  return result;
};

/**
 * 공개 스냅샷 내용을 최신화합니다. 구형 문서이면 먼저 새 구조로 옮기되, 실패해도 최신화는 진행합니다.
 */
export const refreshSharedSpace = async (db, { uid, email, shareId, snapshot }) => {
  const shareSnap = await getDocFromServer(publicRef(db, shareId));
  if (shareSnap.exists() && shareSnap.data().userId === uid) {
    await migrateLegacyShare(db, { uid, email, shareSnap }).catch((error) => {
      console.warn("Failed to migrate shared space:", error?.code || error);
    });
  }
  await updateDoc(publicRef(db, shareId), { ...snapshot, updatedAt: serverTimestamp() });
};

/**
 * 공유를 중지합니다. 공유 문서가 이미 없으면 규칙이 삭제를 허용하므로 정상 완료되고, 그 외 오류는 전달합니다.
 */
export const revokeSharedSpace = async (db, { spaceId, shareId }) => {
  const batch = writeBatch(db);
  if (SHARE_ID_REGEX.test(shareId || "")) {
    addShareDeletes(batch, db, shareId);
  }
  batch.update(doc(db, "spaces", spaceId), { shareId: null, updatedAt: serverTimestamp() });
  await batch.commit();
};

/**
 * 탈퇴 시 구형·신형 공유와 소유자 문서를 모두 삭제합니다.
 * 다른 탭의 이전 작업은 구형에서 신형으로만 옮기므로, 구형을 먼저 조회해야 누락이 없습니다.
 */
export const deleteAllSharedSpaces = async (db, uid) => {
  for (const collectionName of ["sharedSpaces", "sharedSpaceOwners"]) {
    while (true) {
      const snap = await getDocsFromServer(
        query(
          collection(db, collectionName),
          where("userId", "==", uid),
          limit(SHARE_DELETE_CHUNK_SIZE)
        )
      );
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => addShareDeletes(batch, db, d.id));
      await batch.commit();
    }
  }
};
