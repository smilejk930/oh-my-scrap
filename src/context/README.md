# Context (`src/context`)

## Overview
Firebase Authentication과 Firestore `users/{uid}` 문서 간 사용자 설정(`AuthContext`) 및 `scraps` 컬렉션의 실시간 목록, URL 정규화 기반 중복 감지, 문서 변이 헬퍼(`ScrapContext`)를 제공합니다.

## Interface
- `[AuthContext.jsx:AuthProvider]` — Firebase Authentication 상태를 관리하고 Firestore `users/{uid}` 설정·Worker 일일 AI 쿼터(`aiQuota`)를 동기화하며 인앱 계정 탈퇴(`deleteAccount`)를 제공하는 컨텍스트 프로바이더입니다.
- `[AuthContext.jsx:useAuth]` — `{ user, profile, isAdmin, login, logout, updateLanguage, updateUseAi, updateUserProfile, deleteAccount, aiQuota, refreshAiQuota, updateAiQuota, preferredLanguage, useAi, loading }`을 반환하는 훅입니다.
- `[ScrapContext.jsx:ScrapProvider]` — 로그인 사용자의 Firestore `scraps` 문서를 실시간 구독하고 중복 감지·편집·핀·읽음·메모·체크리스트 변이 함수를 제공하는 컨텍스트 프로바이더입니다.
- `[ScrapContext.jsx:useScraps]` — `{ scraps, loading, findDuplicateScrap, updateScrap, togglePin, toggleRead, markRead, saveUserNote, toggleCheckedItem, resetCheckedItems, deleteScrap }`을 반환하는 훅입니다(`toggleRead`·`markRead`는 컨텍스트에서 제공되지만 현재 UI 컴포넌트에서는 호출되지 않습니다).

## Invariants
- `[AuthContext.jsx:AuthProvider]` — `users/{uid}` 문서가 없을 때 초기 설정은 `{ language: readCachedLanguage(), useAi: false }`(캐시 미존재 시 `"en"`)로 생성되며, `loading`이 `false`일 때만 하위 트리를 렌더링합니다.
- `[AuthContext.jsx:AuthProvider]` — `preferredLanguage`는 `"en"`, `"ja"`, `"ko"`, `"zh"`로 정규화되며, `localStorage`(`oms_language`) 캐시 및 `document.documentElement.lang`(`"zh"`는 `"zh-CN"`)과 동기화됩니다.
- `[AuthContext.jsx:AuthProvider]` — `profile.displayName`은 `user.settings.displayName`(trim) → `user.displayName`(trim) → `user.email` 순으로 파생되며, `profile.photoDataUrl`은 `isValidProfilePhotoDataUrl`을 통과한 값만 노출합니다. `[AuthContext.jsx:updateUserProfile]`은 변경된 필드(`displayName` 1~50자, `photoDataUrl` `null` 또는 유효한 래스터 Data URL)만 Firestore `users/{uid}`에 `setDoc(..., { merge: true })`로 병합 저장하고, `displayName` 변경 시 Firebase Auth `updateProfile`을 best-effort로 동기화합니다.
- `[AuthContext.jsx:deleteAccount]` — `{ onProgress, signal }`를 받아 먼저 `reauthenticateWithPopup`으로 Google 재인증을 완료한 뒤 `isDeletingAccountRef`를 설정하고 `users/{uid}` `onSnapshot` 구독을 해제해 문서 재생성 경합을 차단합니다. 전달된 `AbortSignal`(`signal`)이 재인증 대기 중 중단되면 즉시 `auth/reauth-cancelled` 오류를 던지고, `reauthenticateWithPopup` 완료 직후에도 `signal.aborted`를 재확인해 취소 이후 뒤늦은 팝업 완료로 계정이 삭제되지 않도록 가드합니다. 이후 400건 청크 배치(`writeBatch`)로 소유 `scraps`를 모두 삭제하고 Worker `DELETE /account/quota` 호출(best-effort), `users/{uid}` 삭제, 사용자별 스토리지 키 정리(`oms_pending_share_url`, `oms_rediscover_dismissed`), `deleteUser` 순으로 영구 탈퇴를 수행합니다.
- `[AuthContext.jsx:refreshAiQuota]` / `[AuthContext.jsx:updateAiQuota]` — 로그인 시 및 요청 시 Worker `GET /quota` 또는 AI 응답에 포함된 최신 `quota` 스냅샷으로 `aiQuota` 상태를 동기화합니다. `updateAiQuota`는 `/analyze`·`/ask` 응답처럼 `isAdmin`이 생략된 스냅샷을 반영할 때도 기존 `isAdmin` 플래그를 유지합니다.
- `[AuthContext.jsx:updateLanguage]` / `[AuthContext.jsx:updateUseAi]` — `updateLanguage`는 비로그인(`!user`) 상태에서도 `localStorage`(`oms_language`)와 로컬 캐시 상태를 갱신하고, 로그인 시 낙관적 상태 업데이트 후 `setDoc(..., { merge: true })`로 병합 저장합니다. 반면 `updateUseAi`는 `!user`일 때 조기 반환하고 낙관적 업데이트 없이 `setDoc(..., { merge: true })`만 호출합니다.
- `[ScrapContext.jsx:ScrapProvider]` — `snapshotState.uid`와 현재 로그인 `uid`를 비교해 사용자 전환 시 이전 사용자 데이터가 노출되지 않고 `loading` 상태가 일관되게 파생되며, `onSnapshot` 오류 발생 시 `{ uid, items: [] }`로 폴백해 무한 로딩을 방지합니다.
- `[ScrapContext.jsx:findDuplicateScrap]` — `[scraper.js:normalizeUrlForDedup]`로 정규화된 URL `Map`을 메모이즈하여 O(1)로 중복 스크랩을 조회합니다.
- `[ScrapContext.jsx:saveUserNote]` / `[ScrapContext.jsx:toggleCheckedItem]` / `[ScrapContext.jsx:markRead]` — `saveUserNote`는 비문자열 입력을 `""`로 정규화하고 최대 5,000자(`slice(0, 5000)`)로 절단하며, `toggleCheckedItem`은 체크 항목 배열을 최대 100개(`slice(0, 100)`)로 제한합니다. `markRead`는 이미 `isRead === true`이면 조기 반환하고 업데이트 실패 시 예외를 던지지 않고 `console.warn`만 기록합니다.

## Side Effects
- `[AuthContext.jsx:AuthProvider]` — `onAuthStateChanged`, `users/{uid}` `onSnapshot`(오류 시 `loading` 해제 폴백 포함), `setDoc`, `deleteDoc`, `writeBatch`, `updateProfile`, `signInWithPopup`, `reauthenticateWithPopup`, `deleteUser`, `signOut`, Worker `/quota`·`/account/quota` 호출, `localStorage`(`oms_language`, `oms_rediscover_dismissed`), `sessionStorage`(`oms_pending_share_url`), `document.documentElement.lang`을 갱신합니다.
- `[ScrapContext.jsx:ScrapProvider]` — `scraps` 컬렉션(`where("userId", "==", uid)`, `orderBy("createdAt", "desc")`)을 `onSnapshot`으로 구독하며 `updateDoc`/`deleteDoc`을 통해 `scraps/{id}` 문서를 수정·삭제합니다.

## Verification
- Run: `npm run lint`
