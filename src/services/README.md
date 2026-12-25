# Services (`src/services`)

## Overview
클라이언트 URL 정규화·임시 `pending` 문서 생성·공유 페이로드 분리 유틸리티를 제공하는 `scraper.js`, Cloudflare Worker(`/scraps/ingest`, `/analyze`, `/ask`, `/quota`)를 통해 비동기 스크랩 접수·Gemini AI 요약·보관함 질의응답을 수행하는 `gemini.js`, 그리고 관리자(`/admin/*`) 정책·도메인 차단 목록·사용자 플랜 제어 API 클라이언트 `admin.js` 서비스를 제공합니다.

## Interface
- `[admin.js:ADMIN_SERVICE_MODES]` / `[admin.js:ADMIN_THINKING_LEVELS]` / `[admin.js:ADMIN_PLANS]` / `[admin.js:ADMIN_POLICY_BOUNDS]` / `[admin.js:parseBlockedDomainsText]` / `[admin.js:fetchAdminPolicy]` / `[admin.js:updateAdminPolicy]` / `[admin.js:resetAdminPolicy]` / `[admin.js:fetchAdminUsers]` / `[admin.js:fetchAdminUserDetail]` / `[admin.js:updateAdminUserPlan]` / `[admin.js:resetAdminUserUsage]` — 관리자 전용 Cloudflare Worker 엔드포인트(`/admin/policy`, `/admin/users*`) 호출 및 입력/도메인 목록 검증 유틸리티를 제공합니다.
- `[gemini.js:ingestScrap]` — `async (payload = {}) => Promise<{ scrapId, status, queued }>`: Worker `POST /scraps/ingest`에 비동기 수집·AI 요약 작업을 접수합니다(`image` 미포함 & 60,000바이트 미만 요청 시 `keepalive: true`).
- `[gemini.js:analyzeContent]` — `async (content, language = "en", videoUrl = null, options = {}) => Promise<{title, tags, contentType, fullSummary, quota?}>`: Worker `POST /analyze`로 도메인별 스마트 템플릿 요약과 `contentType`·최신 `quota`를 생성합니다.
- `[gemini.js:askMyScraps]` — `async (question, scraps = [], language = "en") => Promise<{answer, matchedIds, followUpSuggestions, quota?}>`: 질문 토큰 매칭 및 최신순으로 최대 120건의 스크랩을 선별해 Worker `POST /ask`에 전달하고 답변·출처 ID·후속 질문·최신 `quota`를 반환합니다.
- `[gemini.js:fetchAiQuota]` / `[gemini.js:deleteAccountQuota]` — Worker `GET /quota` 조회 및 `DELETE /account/quota` 계정 데이터 정리 헬퍼입니다. `deleteAccountQuota`는 15초 안에 `200`을 받지 못하면 `ACCOUNT_CLEANUP_INCOMPLETE` 오류를 던집니다.
- `[gemini.js:setProNotify]` — Pro 출시 알림을 신청·취소하고 갱신된 쿼터를 반환합니다(`PUT /pro-notify`).
- `[gemini.js:QUOTA_ERROR_CODES]` / `[gemini.js:isAiQuotaError]` / `[gemini.js:formatAiQuotaErrorMessage]` / `[gemini.js:formatResetTimeLocal]` — 일일 한도·Rate Limit·플랜 오류 판별 및 다국어 안내 포맷터입니다.
- `[scraper.js:buildPendingScrapPayload]` — `({ userId, sourceType, url, shareContext, titleHint, note, thumbnail, language }) => object`: 비동기 즉시 저장(`status: "pending"`)용 초기 Firestore 문서 페이로드를 생성합니다.
- `[scraper.js:extractSharePayload]` / `[scraper.js:getSiteMetadata]` — 공유 인텐트·북마클릿·클립보드 텍스트에서 URL과 동반 `title`/`text`를 분리·보존하고, 커머스·지도·SNS·개발 도메인의 표시명·태그·`contentTypeHint`를 매핑합니다.
- `[scraper.js:extractYoutubeVideoId]` — URL에서 11자리 YouTube 영상 ID를 추출합니다.
- `[scraper.js:extractFirstUrl]` — 임의의 텍스트(공유/클립보드 문자열)에서 첫 번째 유효 `http(s):` URL을 추출합니다.
- `[scraper.js:normalizeUrlForDedup]` — YouTube ID 정규화, `www.` 제거, UTM/추적 파라미터 제거를 적용해 중복 판별용 정규 URL을 반환합니다.
- `[scraper.js:applyRequiredTags]` — 강제 사이트 태그(`FORCED_SITE_TAGS`) 및 `"YouTube"` 태그를 중복 없이 맨 앞에 보장하고 최대 3개로 제한합니다.
- `[chatHistory.js]` — 스크랩 대화 기록 조회·삭제와, 스크랩 삭제 시 대화 삭제 예약(`oms_chat_delete_pending:<uid>`, 실패하면 다음 실행에서 재시도)을 제공합니다.
- `[gemini.js:chatWithScrap]` / `[gemini.js:classifyUnassignedScraps]` / `[gemini.js:synthesizeSpace]` — Worker `POST /scrap-chat`, `POST /spaces/classify`(`signal` 취소 지원, 제안이 없어 환불되면 `refunded: true`), `POST /spaces/synthesize`(`signal` 취소 지원) 호출 헬퍼이며, `askMyScraps`는 `[ragRetriever.js:selectAdaptiveAskContext]`로 Stage 3A 하이브리드 어휘 검색·공간 범위 필터링·3단계 적응형 패킹을 적용합니다.
- `[admin.js:fetchAdminMetrics]` — `GET /admin/metrics?days=7|14|30|90|365|all` 활성화 지표·차트 시계열·2축 코호트·건강 경보·스토리지 현황 집계를 조회합니다.
- `[telemetry.js]` / `[telemetryCore.js]` — 순수 상태 머신 `createTelemetryClient` (`sessionEpoch` 격리, 만료 60초 초과 메모리 토큰 캐시 기반 동기 `pagehide` `keepalive`, 5xx/429/네트워크 1회 재시도 + `MAX_QUEUE_LENGTH = 40` 최신 보존, `_retried` 제거 직렬화 `serializeEvents`, 4xx 폐기, `clearTelemetryQueue`)를 래핑해 19종 클라이언트 이벤트(`app_opened`, `client_error`, `signup_completed`, `scrap_added_manual`, `archive_searched` 포함, `POST /telemetry/events`, 15초 디바운스·10건 배치) 및 비인증 공개 페이지 전용 `trackPublicShareView`(`POST /telemetry/public`)를 제공합니다.
- `[aiReports.js:sendAiReport]` — 신고한 AI 결과(최대 4,000자), 사유(`AI_REPORT_REASONS`), 메모(최대 500자)를 `POST /ai-reports`로 보냅니다. 관리자 조회·처리는 `[admin.js:fetchAdminAiReports]` / `[admin.js:resolveAdminAiReport]`가 맡습니다.
- `[aiReports.js:sendShareReport]` — 공유 공간을 사유(`SHARE_REPORT_REASONS`)와 메모로 신고합니다(`POST /share-reports`). 로그인하지 않은 사람도 쓰므로 인증 헤더를 보내지 않습니다.
- `[reviewLogin.js]` — 스토어 심사 전용 로그인의 토큰 요청(`POST /review-login`)과 심사용 로그인 표시(`oms_review_login`)를 제공합니다. 아이디·비밀번호는 저장하지 않습니다.
- `[pendingWrite.js:confirmOrQueue]` — Firestore 쓰기의 서버 확인을 제한 시간까지만 기다립니다. 확인되면 `true`, 대기열에 남으면 `false`, 거절되면 오류입니다.
- `[errorReport.js]` / `[errorReportCore.js]` — 화면 오류를 `client_error` 이벤트로 보냅니다. 오류 문구에는 저장한 내용이 섞일 수 있으므로 종류와 코드 위치(`r-typeerror-index-1-2345`)만 보내며, 페이지마다 5건까지입니다. 로그인 전 오류, 연결 실패, 확장 프로그램 오류, 관리자 계정의 오류는 집계하지 않습니다. 원본 위치는 배포한 커밋에서 `npx vite build --sourcemap --outDir <임시 폴더>`로 빌드하면 같은 줄·열의 소스맵으로 찾을 수 있습니다(소스맵은 배포하지 않음).
- `[gemini.js:formatRequestErrorMessage]` — 저장·AI 요청 오류를 번역된 문구로 바꿉니다. 화면에 `error.message`를 직접 쓰지 않습니다(서버와 브라우저의 원문은 영어).
- `[spaceArtifacts.js]` — 공간별 `spaceArtifacts` 실시간 구독·목록·저장(공간당 최대 10개 가드)·삭제·일괄 정리를 제공합니다.
- `[sharedSpaces.js]` — 공개 스냅샷 `sharedSpaces/{shareId}` 단건 조회 헬퍼를 제공합니다.
- `[sharedSpaceStore.js]` — `db`를 인자로 받는 공유 쓰기 모듈입니다. 공개 문서와 `sharedSpaceOwners/{shareId}`를 한 배치로 게시·중지하고(`publishSharedSpace`, `revokeSharedSpace`), 최신화(`refreshSharedSpace`), 구형 문서 이전(`migrateLegacySharedSpaces`), 탈퇴 시 5건 단위 전체 삭제(`deleteAllSharedSpaces`)를 제공합니다.
- `[accountDeletion.js]` — 탈퇴 단계 실행(`runAccountDeletion`), 서버 기준 소유 문서 삭제(`deleteOwnedDocuments`), Worker 정리 결과 확인(`requestAccountCleanup`)을 제공합니다.
- `[consent.js]` — 동의가 필요한 이용약관·개인정보처리방침 버전(`TERMS_VERSION`)과 동의 상태 판단(`getConsentStatus`)을 제공합니다. 버전은 `firestore.rules`, Worker `src/consent.js`와 같아야 하며, 올리면 모든 사용자에게 동의 화면이 다시 표시됩니다. 이전 버전이 포함된 Android 앱에서는 동의를 저장할 수 없으므로 앱도 함께 배포해야 합니다. 문구만 고칠 때는 `LEGAL_EFFECTIVE_DATE`만 바꿉니다. 재동의가 필요 없는 처리방침 변경은 `PRIVACY_UPDATE`(공지 ID·게시 시각)와 `shouldShowPrivacyUpdate`로 홈에 공지만 합니다.
- `[accountDeletion.js:ACCOUNT_DELETION_REASONS]` / `[accountDeletion.js:getAccountTenureBucket]` — 탈퇴 사유 목록과 가입 기간 구간입니다. 값을 바꾸면 Worker `metrics.js`의 허용 목록과 4개 언어 문구도 함께 바꿔야 합니다.
- `[localUserData.js]` — 로그아웃·탈퇴 뒤 브라우저에 남는 사용자 데이터를 지웁니다. 로그아웃된 탭의 정리와 새로고침(`leaveSession`), Firestore를 열기 전 남은 삭제 처리(`prepareLocalCache`), 다른 탭의 로그아웃 감지(`watchSessionEnd`), 늦은 쓰기 차단(`canPersistUserData`), 정리 시작 여부(`isLeavingSession`), 사용자 존재 기록(`markUserPresent`), 제한 시간 대기(`settleWithin`)를 제공합니다.
- `[scrapRemovals.js:applyRemovedScraps]` — `async (refs, getItems, isCancelled) => Promise<boolean>`: 증분 구독의 `removed` 문서를 `getDocFromCache`로 확인해, 삭제된 항목만 목록 `Map`에서 제거하고 서버 확인을 기다리는 수정은 최신 내용으로 유지합니다. 확인하는 사이 바뀐 항목은 덮어쓰지 않습니다.
- `[userSettings.js]` — `users/{uid}` 스냅샷 처리 결정(`decideUserSettingsAction`)을 제공합니다. 문서 생성은 `[AuthContext.jsx:acceptTerms]`가 담당합니다.
- `[scraper.js:getProxyBaseUrl]`, `[scraper.js:getAuthHeaders]`, `[scraper.js:fetchWithTimeout]`, `[scraper.js:sanitizeHttpUrl]`, `[scraper.js:openSafeUrl]`, `[scraper.js:FORCED_SITE_TAGS]`, `[scraper.js:getForcedSiteTag]`, `[scraper.js:generateBasicTags]`
- `[appCheckCore.js:createAppCheckTokenSource]` — App Check 토큰을 제한 시간 안에 가져오고 실패 후 잠시 건너뛰는 로직입니다(`node:test` 대상).
- `[appCheckCore.js:classifyAppCheckError]` — 토큰 발급 실패를 `load`·`timeout`·`rejected`로 나눕니다. 화면 문구는 `[gemini.js:formatAiQuotaErrorMessage]`가 원인별로 고르고 문의 코드를 붙입니다.
- `[appCheckCore.js:sendWithAppCheckRetry]` — Worker가 `APP_CHECK_REQUIRED`로 거절하면 토큰을 다시 받아 한 번만 재전송합니다. `fetchWithTimeout`을 쓰는 모든 인증 요청에 적용되며, 서버가 크레딧 차감·저장 전에 거절하는 것을 전제로 합니다. `getAuthHeaders()`는 ID 토큰과 함께 App Check 헤더를 반환합니다.

## Invariants
- `[gemini.js:analyzeContent]` — 입력 `content`는 비어 있으면 텍스트 모드에서는 `"No content found on this page."`, 이미지 멀티모달 모드(`options.image`)에서는 빈 문자열로 전달되고 최대 12,000자로 잘리며, 일반 요청은 `80,000`ms, 이미지 요청은 `85,000`ms, 영상 멀티모달 요청(`videoUrl`)은 `90,000`ms 타임아웃으로 Worker `POST /analyze`를 호출합니다. 응답에 `contentType`이 없으면 `videoUrl ? "video" : "general"`로 폴백하며, `isAiQuotaError(error)` 또는 `options.throwOnError`가 `true`이면 예외를 그대로 상위로 throw하고 그 외 일반 실패 시에만 `[translations.js:translate]` 기반 다국어 폴백 객체(`en`/`ja`/`ko`/`zh`)를 반환합니다.
- `[gemini.js:askMyScraps]` — 빈 질문이면 지역화된 예외를 발생시키며, `[scrapSearch.js]`(`normalizeSearchText`, `toCompactText`, `getSearchableUrlText`)로 질문과 스크랩(`title`, `originalTitle`, `tags`, `fullSummary`, `userNote`, `url`)을 정규화·공백 제거 비교하고 인접 2어절 결합 토큰 및 CJK 2-gram의 일치 횟수(동률 시 원래 순서 유지)로 정렬해 최대 120건(태그 5개·요약 350자·메모 150자 제한, 제목 누락 시 `"Untitled"`)으로 축약한 뒤 `75,000`ms 타임아웃으로 Worker `POST /ask`를 호출합니다. 응답의 `answer`가 문자열이 아니면 예외를 던집니다.
- `[scraper.js:extractNotionPageTitle]` / `[scraper.js:buildFallbackScrap]` — `buildPendingScrapPayload`의 초기 `pending` 제목 계산 시 순수 숫자 ID(`/^\d+$/`)·해시·일반 라우팅 세그먼트(`product`, `goods` 등)는 제목으로 사용하지 않으며, 공유 `title` → Notion slug → GitHub `owner/repo` → URL 검색 쿼리(`query`/`q` 등) → 유효 slug → `"{{site}} 링크"` 순으로 제목을 복원합니다.
- `[scraper.js:generateBasicTags]` — YouTube는 `["YouTube", "Video"]`, 그 외에는 `FORCED_SITE_TAGS` → `KNOWN_SITE_RULES`(커머스·SNS·지도·개발 도메인 포함) → 무의미 접두어(`blog`, `www`, `app`, `m`, `news`, `shop`)를 제외한 호스트명 세그먼트(첫 글자 대문자) 순으로 태그를 생성하며, URL 파싱 실패 시 `["Web"]`으로 폴백합니다.
- `[scraper.js:getProxyBaseUrl]` / `[scraper.js:fetchWithTimeout]` / `[scraper.js:sanitizeHttpUrl]` / `[scraper.js:openSafeUrl]` / `[scraper.js:normalizeUrlForDedup]` — `getProxyBaseUrl`은 `VITE_SCRAPE_PROXY_URL` 미설정 시 `https://api.ohmyscrap.app`을 기본값으로 사용하고, `fetchWithTimeout`은 기본 타임아웃 `5,000`ms를 적용하며 호출자 `options.signal`과 타임아웃 신호를 결합해 외부 취소를 지원합니다. `sanitizeHttpUrl`과 `openSafeUrl`은 `[externalLink.js]`(`sanitizeHttpUrl`, `openExternalUrl`)에 위임하여 검증된 `http:`/`https:` URL만 네이티브 브라우저 또는 새 탭(`noopener,noreferrer`)으로 엽니다. `normalizeUrlForDedup`은 유효하지 않거나 비-`http(s):` URL에 `null`을 반환합니다.

- `[localUserData.js]` — 삭제 대상은 Firestore IndexedDB, `localStorage`의 `oms_scrap_sync_v1:*`·`oms_last_app_opened_day:*`·`oms_chat_delete_pending:*`·`firestore_*`, `sessionStorage`의 `oms_pending_share_*`·`oms_pending_clone_share_id`, Cache Storage `oms-share-target-v1`입니다. 언어·목록 폭·레일 접힘 같은 화면 설정은 남깁니다. 사용자별 키를 새로 추가하면 이 목록에도 추가해야 합니다.
- `[localUserData.js]` — 삭제 예약(`oms_cache_purge_required`)은 IndexedDB 삭제가 성공한 뒤에만 지워지므로, 실패하거나 도중에 탭이 닫히면 다음 실행에서 다시 지웁니다. 삭제가 끝날 때마다 `oms_cache_epoch`가 올라가며, 그 전에 열린 페이지는 사용자별 값을 다시 쓸 수 없습니다. 로그인 전에 보관한 공유 링크는 지우지 않습니다.
- `[localUserData.js:leaveSession]` — DB 닫기나 삭제가 실패해도 예외를 던지지 않고 새로고침까지 진행합니다. 오프라인이면 연결된 뒤 새로고침합니다.

## Side Effects
- `[localUserData.js]` — `localStorage`(`oms_cache_purge_required`, `oms_cache_epoch`, `oms_cache_has_user`)와 `sessionStorage`(`oms_tab_has_user`)를 읽고 쓰며, `indexedDB.deleteDatabase`, `caches.delete`, Web Locks(`oms_cache_purge`), `storage`·`online` 리스너, `location.reload()`를 사용합니다.
- `[gemini.js]` — `getAuthHeaders()`로 Firebase ID 토큰을 획득해 Cloudflare Worker `POST /scraps/ingest`, `POST /analyze`, `POST /ask`, `GET /quota`, `DELETE /account/quota` 엔드포인트로 요청을 보냅니다.
- `[admin.js]` — `getAuthHeaders()`로 Firebase ID 토큰을 획득해 Cloudflare Worker `GET/PUT/DELETE /admin/policy`, `GET /admin/users`, `GET /admin/users/:uid`, `PUT /admin/users/:uid/plan`, `POST /admin/users/:uid/reset-usage` 엔드포인트로 요청을 보냅니다.
- `[scraper.js]` — 썸네일이 없으면 `null`을 반환하고(Google 파비콘 서비스는 사이트 도메인과 IP가 전송되므로 사용하지 않음) `[externalLink.js:openExternalUrl]`로 외부 링크를 엽니다(외부 웹 스크래핑 요청은 수행하지 않으며 Worker `POST /scraps/ingest`가 전담).

## Verification
- Run: `npm run lint`
- Unit test: `npm test` (`tests/telemetry-export.test.js` #9 `telemetryCore.js` 회귀 테스트, `tests/account-language-sharing.test.js` 탈퇴·언어·공유 테스트, `tests/local-user-data.test.js` 브라우저 데이터 삭제 테스트 포함)
- Firestore 규칙·공유 저장소 테스트(에뮬레이터 필요): 실행 방법은 `tests/firestore-rules.emulator.mjs` 머리말 참고
