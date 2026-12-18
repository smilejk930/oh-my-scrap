import {
  collection,
  getDocsFromServer,
  limit,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import { deleteAllSharedSpaces } from "./sharedSpaceStore.js";

export const ACCOUNT_CLEANUP_INCOMPLETE = "ACCOUNT_CLEANUP_INCOMPLETE";

export const ACCOUNT_DELETION_REASONS = [
  "not_needed",
  "hard_to_use",
  "missing_feature",
  "ai_quality",
  "privacy",
  "other",
];

const DELETE_BATCH_LIMIT = 400;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 가입 시각을 탈퇴 집계용 기간 구간으로 바꿉니다. 정확한 가입일은 서버로 보내지 않습니다.
 */
export const getAccountTenureBucket = (creationTime, now = Date.now()) => {
  const createdMs = Date.parse(creationTime || "");
  if (!Number.isFinite(createdMs)) return "unknown";
  const days = Math.floor(Math.max(0, now - createdMs) / DAY_MS);
  if (days < 1) return "d0";
  if (days <= 7) return "d1_7";
  if (days <= 30) return "d8_30";
  if (days <= 90) return "d31_90";
  return "d91_plus";
};

const createCleanupError = (reason, cause) => {
  const err = new Error(`Account cleanup incomplete: ${reason}`, cause ? { cause } : undefined);
  err.code = ACCOUNT_CLEANUP_INCOMPLETE;
  return err;
};

/**
 * Worker `DELETE /account/quota`를 호출합니다. 200 이외의 모든 결과는 ACCOUNT_CLEANUP_INCOMPLETE 오류입니다.
 */
export const requestAccountCleanup = async ({ getAuthHeaders, sendDelete }) => {
  let response;
  try {
    const authHeaders = await getAuthHeaders();
    if (!authHeaders?.Authorization) {
      throw new Error("Missing authorization header");
    }
    response = await sendDelete(authHeaders);
  } catch (error) {
    throw createCleanupError(error?.message || "request failed", error);
  }
  if (response?.status !== 200) {
    throw createCleanupError(`HTTP ${response?.status}`);
  }
};

/**
 * 사용자가 소유한 Firestore 문서를 모두 삭제합니다.
 * 오프라인 캐시의 빈 결과를 "삭제할 것 없음"으로 오인하지 않도록 서버에서만 조회합니다.
 */
export const deleteOwnedDocuments = async (db, uid) => {
  for (const collectionName of ["scraps", "spaces", "spaceArtifacts"]) {
    while (true) {
      const snap = await getDocsFromServer(
        query(collection(db, collectionName), where("userId", "==", uid), limit(DELETE_BATCH_LIMIT))
      );
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await deleteAllSharedSpaces(db, uid);
};

/**
 * 탈퇴 단계를 순서대로 실행합니다. 앞 단계가 실패하면 프로필 문서와 Auth 계정은 남으므로 다시 시도할 수 있습니다.
 */
export const runAccountDeletion = async ({
  deleteDocuments,
  cleanupServer,
  deleteProfile,
  deleteAuthUser,
}) => {
  await deleteDocuments();
  await cleanupServer();
  await deleteProfile();
  await deleteAuthUser();
};
