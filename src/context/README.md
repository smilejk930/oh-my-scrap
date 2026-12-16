# Context (`src/context`)

## Overview
Firebase Authentication과 Firestore `users/{uid}` 문서 간 사용자 설정(`AuthContext`), 앱 전역 커스텀 토스트 및 확인 모달(`FeedbackContext`), 그리고 영속 캐시 + `updatedAt` 증분 구독 기반 `scraps` 목록·중복 감지·낙관적 문서 변이 헬퍼(`ScrapContext`)를 제공합니다.

## Interface
- `[AuthContext.jsx:AuthProvider]` — Firebase Authentication 상태를 관리하고 Firestore `users/{uid}` 설정·Worker 일일 AI 쿼터(`aiQuota`)를 동기화하며 인앱 계정 탈퇴(`deleteAccount`)를 제공하는 컨텍스트 프로바이더입니다.
- `[AuthContext.jsx:useAuth]` — `{ user, profile, isAdmin, login, logout, updateLanguage, updateUseAi, updateUserProfile, deleteAccount, aiQuota, refreshAiQuota, updateAiQuota, preferredLanguage, useAi, loading }`을 반환하는 훅입니다.
- `[FeedbackContext.jsx:FeedbackProvider]` / `[FeedbackContext.jsx:useFeedback]` — `{ toast: { show, info, success, error, dismiss }, confirm }`을 제공하며 `window.alert`/`confirm` 없이 상단 토스트 뷰포트와 `alertdialog` 확인 모달을 렌더링합니다.
- `[ScrapContext.jsx:ScrapProvider]` — IndexedDB 영속 로컬 캐시(`getDocsFromCache`), `updatedAt` 증분 실시간 구독(`onSnapshot`), 백그라운드 건수 대조(`getCountFromServer`), 중복 감지 및 낙관적 변이 함수를 제공하는 컨텍스트 프로바이더입니다.
- `[ScrapContext.jsx:useScraps]` — `{ scraps, loading, findDuplicateScrap, createScrap, batchCreateScraps, updateScrap, batchUpdateScraps, togglePin, toggleRead, markRead, saveUserNote, toggleCheckedItem, resetCheckedItems, deleteScrap }`을 반환하는 훅입니다(`batchCreateScraps`/`batchUpdateScraps`는 400건 청크 `writeBatch`와 실패 시 낙관적 롤백을 지원합니다).
- `[SpaceContext.jsx:SpaceProvider]` / `[SpaceContext.jsx:useSpaces]` — `spaces` 실시간 구독(인덱스 미준비 시 단순 쿼리 폴백), 공간 생성/수정/삭제(스크랩은 삭제하지 않고 Inbox로 분리하고 `spaceArtifacts`·공개 `sharedSpaces` 정리), AI 제안 수락/거절·일괄 배치, `sharedSpaces` 공개 스냅샷 생성/수동 최신화/중지, 무과금 공간 복제(`cloneSharedSpace`, 0 AI 호출)를 제공합니다.
- `[AuthContext.jsx:deleteAccount]` — 영구 탈퇴 시 `scraps`·`spaces`·`spaceArtifacts`·`sharedSpaces`를 모두 배치 삭제하고 세션 캐시/텔레메트리 큐/복제 대기 키를 정리합니다.

## Invariants
- `[AuthContext.jsx:AuthProvider]` — `users/{uid}` 문서가 없을 때 초기 설정은 `{ language: readCachedLanguage(), useAi: false }`(캐시 미존재 시 `"en"`)로 생성되며, `loading`이 `false`일 때만 하위 트리를 렌더링합니다.
- `[AuthContext.jsx:AuthProvider]` — `preferredLanguage`는 `"en"`, `"ja"`, `"ko"`, `"zh"`로 정규화되며, `localStorage`(`oms_language`) 캐시 및 `document.documentElement.lang`(`"zh"`는 `"zh-CN"`)과 동기화됩니다.
- `[AuthContext.jsx:AuthProvider]` — `profile.displayName`은 `user.settings.displayName`(trim) → `user.displayName`(trim) → `user.email` 순으로 파생되며, `profile.photoDataUrl`은 `isValidProfilePhotoDataUrl`을 통과한 값만 노출합니다. `[AuthContext.jsx:updateUserProfile]`은 변경된 필드(`displayName` 1~50자, `photoDataUrl` `null` 또는 유효한 래스터 Data URL)만 Firestore `users/{uid}`에 `setDoc(..., { merge: true })`로 병합 저장하고, `displayName` 변경 시 Firebase Auth `updateProfile`을 best-effort로 동기화합니다.
- `[AuthContext.jsx:AuthProvider]` — `onIdTokenChanged` 구독 시 `!authUser`이면 즉시 `setTelemetryAuthToken(null, 0)`을 호출하고, 활성 사용자 토큰 발급 후에는 `cancelled` 및 `auth.currentUser?.uid === authUser.uid` 가드를 통과한 경우에만 메모리 텔레메트리 토큰 캐시를 갱신합니다. 또한 `oms_last_app_opened_day:${uid}` 및 `lastAppOpenedDayRef` 폴백으로 하루 1회 `app_opened` 비콘을 전송하며, `logout` 및 `deleteAccount` 시 해당 키를 정리합니다.
- `[AuthContext.jsx:deleteAccount]` / `[AuthContext.jsx:logout]` — 로그아웃 및 영구 탈퇴 시 `localStorage`의 증분 동기화 메타(`oms_scrap_sync_v1:<uid>`) 및 일일 방문 기록(`oms_last_app_opened_day:<uid>`)을 함께 정리합니다. `deleteAccount`는 `{ onProgress, signal }`를 받아 먼저 `reauthenticateWithPopup`으로 Google 재인증을 완료한 뒤 `isDeletingAccountRef`를 설정하고 `users/{uid}` `onSnapshot` 구독을 해제해 문서 재생성 경합을 차단합니다. 전달된 `AbortSignal`(`signal`)이 재인증 대기 중 중단되면 즉시 `auth/reauth-cancelled` 오류를 던지고, `reauthenticateWithPopup` 완료 직후에도 `signal.aborted`를 재확인해 취소 이후 뒤늦은 팝업 완료로 계정이 삭제되지 않도록 가드합니다. 이후 400건 청크 배치(`writeBatch`)로 소유 `scraps`를 모두 삭제하고, **`deleteAccountQuota()`(`DELETE /account/quota`) 직전에 `clearTelemetryQueue()`를 선행 호출**해 대기 비콘이 탈퇴 처리 직후 `metric_user_cohort` 행을 재생성하는 경합을 차단하며, `users/{uid}` 삭제, 사용자별 스토리지 키 정리(`oms_pending_share_url`, `oms_rediscover_dismissed`, `oms_scrap_sync_v1:<uid>`), `deleteUser` 순으로 영구 탈퇴를 수행합니다.
- `[AuthContext.jsx:refreshAiQuota]` / `[AuthContext.jsx:updateAiQuota]` — 로그인 시 및 요청 시 Worker `GET /quota` 또는 AI 응답에 포함된 최신 `quota` 스냅샷으로 `aiQuota` 상태를 동기화합니다. `updateAiQuota`는 `/analyze`·`/ask` 응답처럼 `isAdmin`이 생략된 스냅샷을 반영할 때도 기존 `isAdmin` 플래그를 유지합니다.
- `[AuthContext.jsx:updateLanguage]` / `[AuthContext.jsx:updateUseAi]` — `updateLanguage`는 비로그인(`!user`) 상태에서도 `localStorage`(`oms_language`)와 로컬 캐시 상태를 갱신하고, 로그인 시 낙관적 상태 업데이트 후 `setDoc(..., { merge: true })`로 병합 저장합니다. 반면 `updateUseAi`는 `!user`일 때 조기 반환하고 낙관적 업데이트 없이 `setDoc(..., { merge: true })`만 호출합니다.
- `[FeedbackContext.jsx:FeedbackProvider]` — 동시 토스트를 최대 3개까지 표시하고(`info`/`success` 3.5초, `error` 5초 자동 닫힘) 언마운트 시 타이머를 모두 정리하며, `confirm()` 중복 호출 시 직전 미결 프로미스를 `false`로 안전하게 해제합니다.
- `[ScrapContext.jsx:ScrapProvider]` — 웜 캐시(`getDocsFromCache` + `oms_scrap_sync_v1:<uid>`)가 존재하면 즉시 목록을 렌더링하고 `where("updatedAt", ">=", since)` 증분 `onSnapshot`만 구독하며, 세션당 1회 `getCountFromServer` 대조(불일치 또는 24시간 경과 시 `getDocsFromServer`)로 삭제·레거시 문서를 보정합니다. `(userId, updatedAt)` 인덱스가 미배포된 환경 등에서 증분 구독이 오류(`failed-precondition` 등)를 반환하면 전체 `orderBy("createdAt", "desc")` `onSnapshot`으로 자동 폴백합니다. `pending`/`processing` → `ready`/`failed` 전이 감지 시 디바운스된 `refreshAiQuota()`를 호출합니다.
- `[ScrapContext.jsx:createScrap]` / `[ScrapContext.jsx:applyOptimisticUpdate]` / `[ScrapContext.jsx:deleteScrap]` — 모든 생성·수정·삭제는 로컬 `itemsMapRef`와 상태를 즉시 낙관적 반영한 뒤 Firestore에 `updatedAt: serverTimestamp()`를 포함해 기록하며, 쓰기 실패 시 로컬 상태를 원복하고 오류를 상위로 전달합니다.
- `[ScrapContext.jsx:findDuplicateScrap]` — `[scraper.js:normalizeUrlForDedup]`로 정규화된 URL `Map`을 메모이즈하여 O(1)로 중복 스크랩을 조회합니다.
- `[ScrapContext.jsx:saveUserNote]` / `[ScrapContext.jsx:toggleCheckedItem]` / `[ScrapContext.jsx:markRead]` — `saveUserNote`는 비문자열 입력을 `""`로 정규화하고 최대 5,000자(`slice(0, 5000)`)로 절단하며, `toggleCheckedItem`은 체크 항목 배열을 최대 100개(`slice(0, 100)`)로 제한합니다. `markRead`는 이미 `isRead === true`이면 조기 반환하고 업데이트 실패 시 예외를 던지지 않고 `console.warn`만 기록합니다.

## Side Effects
- `[AuthContext.jsx:AuthProvider]` — `onAuthStateChanged`, `onIdTokenChanged`, `users/{uid}` `onSnapshot`(오류 시 `loading` 해제 폴백 포함), `setDoc`, `deleteDoc`, `writeBatch`, `updateProfile`, `signInWithPopup`, `reauthenticateWithPopup`, `deleteUser`, `signOut`, Worker `/quota`·`/account/quota` 호출, `[telemetry.js]`(`setTelemetryAuthToken`, `trackEvent`, `clearTelemetryQueue`), `localStorage`(`oms_language`, `oms_rediscover_dismissed`, `oms_scrap_sync_v1:<uid>`, `oms_last_app_opened_day:<uid>`), `sessionStorage`(`oms_pending_share_url`), `document.documentElement.lang`을 갱신합니다.
- `[FeedbackContext.jsx:FeedbackProvider]` — 토스트 자동 소멸 `setTimeout`/`clearTimeout`, 확인 모달 `keydown`(`Escape`) 이벤트 리스너를 관리합니다.
- `[ScrapContext.jsx:ScrapProvider]` — `getDocsFromCache`, `getDocsFromServer`, `getCountFromServer`, `onSnapshot`, `setDoc`, `updateDoc`, `deleteDoc`, `localStorage`(`oms_scrap_sync_v1:<uid>`), `refreshAiQuota`를 호출합니다.

## Verification
- Run: `npm run lint`
