# Services (`src/services`)

## Overview
다단계 클라이언트 URL 추출 파이프라인(도메인 전용 공식 API → 인증된 자체 Cloudflare Workers 프록시 서버 → YouTube 자막 폴백 → 최소 정보 그레이스풀 폴백), URL 중복 정규화·추출 유틸리티를 제공하는 `scraper.js`, Cloudflare Worker(`/analyze`, `/ask`)를 통해 Gemini AI 요약 및 보관함 질의응답을 수행하는 `gemini.js`, 그리고 관리자(`/admin/*`) 정책·플랜 제어 API 클라이언트 `admin.js` 서비스를 제공합니다.

## Interface
- `[admin.js:ADMIN_SERVICE_MODES]` / `[admin.js:ADMIN_PLANS]` / `[admin.js:ADMIN_POLICY_BOUNDS]` / `[admin.js:fetchAdminPolicy]` / `[admin.js:updateAdminPolicy]` / `[admin.js:resetAdminPolicy]` / `[admin.js:resetYoutubeCircuit]` / `[admin.js:fetchAdminUsers]` / `[admin.js:fetchAdminUserDetail]` / `[admin.js:updateAdminUserPlan]` / `[admin.js:resetAdminUserUsage]` — 관리자 전용 Cloudflare Worker 엔드포인트(`/admin/policy`, `/admin/youtube-circuit/reset`, `/admin/users*`) 호출 및 입력 범위 상수를 제공합니다.
- `[gemini.js:ingestScrap]` — `async (payload = {}) => Promise<{ scrapId, status, queued }>`: Worker `POST /scraps/ingest`에 비동기 수집·AI 요약 작업을 접수합니다(`image` 미포함 & 60,000바이트 미만 요청 시 `keepalive: true`).
- `[gemini.js:analyzeContent]` — `async (content, language = "en", videoUrl = null, options = {}) => Promise<{title, tags, contentType, fullSummary, quota?}>`: Worker `POST /analyze`로 도메인별 스마트 템플릿 요약과 `contentType`·최신 `quota`를 생성합니다.
- `[gemini.js:askMyScraps]` — `async (question, scraps = [], language = "en") => Promise<{answer, matchedIds, followUpSuggestions, quota?}>`: 질문 토큰 매칭 및 최신순으로 최대 120건의 스크랩을 선별해 Worker `POST /ask`에 전달하고 답변·출처 ID·후속 질문·최신 `quota`를 반환합니다.
- `[gemini.js:fetchAiQuota]` / `[gemini.js:deleteAccountQuota]` — Worker `GET /quota` 조회 및 `DELETE /account/quota` 계정 쿼터 정리 헬퍼입니다.
- `[gemini.js:QUOTA_ERROR_CODES]` / `[gemini.js:isAiQuotaError]` / `[gemini.js:formatAiQuotaErrorMessage]` / `[gemini.js:formatResetTimeLocal]` — 일일 한도·Rate Limit·플랜·YouTube 서킷브레이커 오류 판별 및 다국어 안내 포맷터입니다.
- `[scraper.js:buildPendingScrapPayload]` — `({ userId, sourceType, url, shareContext, titleHint, note, thumbnail, language }) => object`: 비동기 즉시 저장(`status: "pending"`)용 초기 Firestore 문서 페이로드를 생성합니다.
- `[scraper.js:scrapeUrl]` — `async (url, { checkDuration = true, language = "en", shareContext = null } = {}) => Promise<{title, thumbnail, content, description, skipAi, skipReason, contentRestricted?, usedShareText?, fallbackSiteLabel?, hasMeaningfulTitle?, isYoutubeVideo, useVideoMultimodal, lowResVideo, contentTypeHint}>`: 일반 웹, GitHub, YouTube(3분 초과 시 자막 기반 분석 전환, 자막 실패 시 20분 이하 저해상도 멀티모달 폴백) 콘텐츠를 추출하며 실패 시 공유 텍스트·쿼리 힌트·사이트 메타 기반 폴백을 반환합니다.
- `[scraper.js:extractSharePayload]` / `[scraper.js:getSiteMetadata]` — 공유 인텐트·북마클릿·클립보드 텍스트에서 URL과 동반 `title`/`text`를 분리·보존하고, 커머스·지도·SNS·개발 도메인의 표시명·태그·`contentTypeHint`를 매핑합니다.
- `[scraper.js:fetchYoutubeTranscript]` — `async (videoId, language = "en")`: Worker `GET /youtube-transcript`를 호출해 자막 텍스트를 조회합니다.
- `[scraper.js:extractYoutubeVideoId]` — URL에서 11자리 YouTube 영상 ID를 추출합니다.
- `[scraper.js:extractFirstUrl]` — 임의의 텍스트(공유/클립보드 문자열)에서 첫 번째 유효 `http(s):` URL을 추출합니다.
- `[scraper.js:normalizeUrlForDedup]` — YouTube ID 정규화, `www.` 제거, UTM/추적 파라미터 제거를 적용해 중복 판별용 정규 URL을 반환합니다.
- `[scraper.js:applyRequiredTags]` — 강제 사이트 태그(`FORCED_SITE_TAGS`) 및 `"YouTube"` 태그를 중복 없이 맨 앞에 보장하고 최대 3개로 제한합니다.
- `[scraper.js:getProxyBaseUrl]`, `[scraper.js:getAuthHeaders]`, `[scraper.js:fetchWithTimeout]`, `[scraper.js:sanitizeHttpUrl]`, `[scraper.js:openSafeUrl]`, `[scraper.js:FORCED_SITE_TAGS]`, `[scraper.js:getForcedSiteTag]`, `[scraper.js:generateBasicTags]`

## Invariants
- `[gemini.js:analyzeContent]` — 입력 `content`는 비어 있으면 텍스트 모드에서는 `"No content found on this page."`, 이미지 멀티모달 모드(`options.image`)에서는 빈 문자열로 전달되고 최대 12,000자로 잘리며, 일반 요청은 `60,000`ms, 이미지 요청은 `65,000`ms, 영상 멀티모달 요청(`videoUrl`)은 `90,000`ms 타임아웃으로 Worker `POST /analyze`를 호출합니다. 응답에 `contentType`이 없으면 `videoUrl ? "video" : "general"`로 폴백하며, `isAiQuotaError(error)` 또는 `options.throwOnError`가 `true`이면 예외를 그대로 상위로 throw하고 그 외 일반 실패 시에만 `[translations.js:translate]` 기반 다국어 폴백 객체(`en`/`ja`/`ko`/`zh`)를 반환합니다.
- `[gemini.js:askMyScraps]` — 빈 질문이면 지역화된 예외를 발생시키며, `[scrapSearch.js]`(`normalizeSearchText`, `toCompactText`, `getSearchableUrlText`)로 질문과 스크랩(`title`, `originalTitle`, `tags`, `fullSummary`, `userNote`, `url`)을 정규화·공백 제거 비교하고 인접 2어절 결합 토큰 및 CJK 2-gram의 일치 횟수(동률 시 원래 순서 유지)로 정렬해 최대 120건(태그 5개·요약 350자·메모 150자 제한, 제목 누락 시 `"Untitled"`)으로 축약한 뒤 `35,000`ms 타임아웃으로 Worker `POST /ask`를 호출합니다. 응답의 `answer`가 문자열이 아니면 예외를 던집니다.
- `[scraper.js:scrapeUrl]` — 유효하지 않은 URL 형식이거나 `http:`/`https:` 외 프로토콜일 때는 폴백하지 않고 지역화된 예외를 발생시킵니다.
- `[scraper.js:YOUTUBE_AI_MAX_SECONDS]` / `[scraper.js:YOUTUBE_MULTIMODAL_FALLBACK_MAX_SECONDS]` — `checkDuration`이 `true`이고 영상 길이가 180초를 초과하면 `fetchYoutubeTranscript`(`TRANSCRIPT_TIMEOUT_MS = 18,000`ms)로 자막을 조회합니다. 자막이 30자 이상이면 `useVideoMultimodal: false`, `skipAi: false`로 텍스트 기반 AI 요약으로 전환하며, 자막 조회 실패 시 `transcriptResult.multimodalFallbackAllowed === false`(Worker 서킷브레이커 오픈)이면 `skipAi: true`로 즉시 건너뛰고, 서킷이 닫혀 있고 1,200초(20분) 이하 영상일 때만 `useVideoMultimodal: true`, `lowResVideo: true`로 저해상도 멀티모달 폴백을 수행합니다.
- `[scraper.js:parseGithubRepoUrl]` / `[scraper.js:scrapeGithubUrl]` — GitHub 저장소 루트(`/{owner}/{repo}`)와 브랜치 루트 트리(`/{owner}/{repo}/tree/{branch}`)에 적용되며(`GITHUB_RESERVED_SEGMENTS` 및 `/issues/*`·`/pull/*`·`/blob/*`·`/releases/*` 하위 경로는 2단계 프록시로 위임), `README.md` 최대 10,000자를 읽고 `contentTypeHint: "tech"`를 설정합니다. REST API와 Raw README가 모두 실패하면 `buildFallbackScrap`으로 폴백(`skipAi: true`, `contentTypeHint: null`)합니다.
- `[scraper.js:extractNotionPageTitle]` / `[scraper.js:isAntiBotInterstitial]` / `[scraper.js:buildFallbackScrap]` — 프록시 응답이 차단/실패하거나 빈 페이지·복원 불가 Notion 마케팅 셸(`"Notion | ..."`)이면 `buildFallbackScrap`으로 전환합니다. 순수 숫자 ID(`/^\d+$/`)·해시·일반 라우팅 세그먼트(`product`, `goods` 등)는 폴백 제목으로 사용하지 않으며, 공유 `title` → Notion slug → GitHub `owner/repo` → URL 검색 쿼리(`query`/`q` 등) → 유효 slug → `"{{site}} 링크"` 순으로 제목을 복원합니다. 공유 텍스트가 40자 이상인 경우 `skipAi: false`, `usedShareText: true`로 AI 요약을 허용합니다.
- `[scraper.js:generateBasicTags]` — YouTube는 `["YouTube", "Video"]`, 그 외에는 `FORCED_SITE_TAGS` → `KNOWN_SITE_RULES`(커머스·SNS·지도·개발 도메인 포함) → 무의미 접두어(`blog`, `www`, `app`, `m`, `news`, `shop`)를 제외한 호스트명 세그먼트(첫 글자 대문자) 순으로 태그를 생성하며, URL 파싱 실패 시 `["Web"]`으로 폴백합니다.
- `[scraper.js:getProxyBaseUrl]` / `[scraper.js:fetchWithTimeout]` / `[scraper.js:sanitizeHttpUrl]` / `[scraper.js:openSafeUrl]` / `[scraper.js:normalizeUrlForDedup]` — `getProxyBaseUrl`은 `VITE_SCRAPE_PROXY_URL` 미설정 시 `https://api.ohmyscrap.app`을 기본값으로 사용하고, `fetchWithTimeout`은 기본 타임아웃 `5,000`ms를 적용합니다. `sanitizeHttpUrl`과 `openSafeUrl`은 `[externalLink.js]`(`sanitizeHttpUrl`, `openExternalUrl`)에 위임하여 검증된 `http:`/`https:` URL만 네이티브 브라우저 또는 새 탭(`noopener,noreferrer`)으로 엽니다. `normalizeUrlForDedup`은 유효하지 않거나 비-`http(s):` URL에 `null`을 반환합니다.

## Side Effects
- `[gemini.js]` — `getAuthHeaders()`로 Firebase ID 토큰을 획득해 Cloudflare Worker `POST /scraps/ingest`, `POST /analyze`, `POST /ask`, `GET /quota`, `DELETE /account/quota` 엔드포인트로 요청을 보냅니다.
- `[admin.js]` — `getAuthHeaders()`로 Firebase ID 토큰을 획득해 Cloudflare Worker `GET/PUT/DELETE /admin/policy`, `POST /admin/youtube-circuit/reset`, `GET /admin/users`, `GET /admin/users/:uid`, `PUT /admin/users/:uid/plan`, `POST /admin/users/:uid/reset-usage` 엔드포인트로 요청을 보냅니다.
- `[scraper.js]` — GitHub API/Raw, YouTube oEmbed, 자체 Worker(`/?url=...`, `/youtube-duration`, `/youtube-transcript`)에 HTTP `fetch` 요청을 수행하고, `DOMParser`로 프록시 HTML을 파싱하며, 폴백 썸네일로 Google Favicon URL(`https://www.google.com/s2/favicons`)을 생성하고 `[externalLink.js:openExternalUrl]`로 외부 링크를 엽니다.

## Verification
- Run: `npm run lint`
