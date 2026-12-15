import { db } from "../firebase/firebase";
import { deleteDoc, doc, getDoc } from "firebase/firestore";
import { SHARE_ID_REGEX } from "../utils/sharedSpaceSnapshot";

/**
 * 공개 스냅샷 문서(`sharedSpaces/{shareId}`)를 단건 조회합니다.
 */
export const getSharedSpace = async (shareId) => {
  const cleanId = typeof shareId === "string" ? shareId.trim() : "";
  if (!SHARE_ID_REGEX.test(cleanId)) {
    return null;
  }

  const snap = await getDoc(doc(db, "sharedSpaces", cleanId));
  if (!snap.exists()) {
    return null;
  }

  return {
    id: snap.id,
    ...snap.data(),
  };
};

/**
 * 공개 스냅샷 문서(`sharedSpaces/{shareId}`)를 삭제합니다.
 */
export const deleteSharedSpaceDoc = async (shareId) => {
  const cleanId = typeof shareId === "string" ? shareId.trim() : "";
  if (!SHARE_ID_REGEX.test(cleanId)) {
    return;
  }
  await deleteDoc(doc(db, "sharedSpaces", cleanId));
};
