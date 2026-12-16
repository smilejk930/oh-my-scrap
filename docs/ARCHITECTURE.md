<div align="center">
  <h1>Oh My Scrap — Architecture &amp; Tech Stack</h1>
  <p>
    <a href="../README.md">← Back to README</a> &nbsp;·&nbsp;
    <a href="./README.ko.md">한국어 README</a> &nbsp;·&nbsp;
    <a href="./README.zh-CN.md">简体中文 README</a> &nbsp;·&nbsp;
    <a href="./README.ja.md">日本語 README</a>
  </p>
</div>

---

## 🛠 Tech Stack
- **Frontend**: React 19, Vite, Framer Motion, `date-fns`
- **Backend/DB**: Firebase (Auth, Firestore), Cloudflare Workers (`workers/scrape-proxy`)
- **AI Service**: Google Gemini AI (Multimodal support)
- **Icons**: Lucide-react

---

## System Overview
Oh My Scrap은 Firebase Authentication(Google OAuth), Cloud Firestore(`asia-northeast3`, IndexedDB 영속 캐시 + `updatedAt` 증분 구독), PWA(Web Share Target + Service Worker), 그리고 전용 Cloudflare Workers 백엔드 프록시(`workers/scrape-proxy`)를 기반으로 동작하는 React 19 + Vite 단일 페이지 애플리케이션(SPA)입니다. 인증된 사용자가 모달(`AddScrapDialog`, `ReAnalyzeDialog`)이나 PWA 공유 시트(`/share-target`), 북마클릿(`/?addUrl=...`)을 통해 웹페이지·스크린샷·YouTube URL을 제출하면, 클라이언트가 즉시 `status: "pending"` 낙관적 문서를 저장하고 `POST /scraps/ingest`(SQLite Durable Object `ScrapIngest`)로 비동기 파이프라인을 호출해 1초 이내에 입력 모달을 닫습니다. 이후 Worker가 도메인 옵트아웃·`robots.txt`·AI 거부 신호(`X-Robots-Tag`/`TDM-Reservation`/메타) 검증을 거쳐 서버 측 스크래핑(`scraper.js`, `HTMLRewriter`)·공식 YouTube 메타데이터 조회·Gemini AI 도메인별 요약 분석을 수행하고 원문 HTML은 즉시 폐기한 채 Firestore REST API(`firestore.js`)로 `status: "ready"`/`"failed"`를 갱신합니다. `ScrapContext`가 캐시 선행 로드와 `updatedAt` 증분 구독으로 변경분을 즉시 반영하며, `FeedbackContext`(커스텀 토스트/확인 모달), `LoginOnboardingPreview`(로그인 전 도메인별 AI 요약 샘플), `AskArchiveModal`(`POST /ask`), `ScrapDetailPane`(인라인 편집·메모·핀·집중 읽기·체크리스트), `RediscoverBanner`(타임캡슐), 태그 클라우드 필터 및 중복 URL 감지를 제공합니다.

## Local Interface & Invariants
- `[vite.config.js:default]` — `defineConfig({ plugins: [react()] })`를 사용하는 Vite 번들러 설정입니다.
- `[eslint.config.js:default]` — `dist`를 제외하고 `**/*.{js,jsx}`를 대상으로 `@eslint/js` recommended, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh` 규칙을 적용하는 ESLint Flat Config입니다(`no-unused-vars`는 `^[A-Z_]|^motion$` 패턴을 제외한 미사용 변수를 에러로 처리).
- `[firestore.rules:cloud.firestore]` — `/databases/{database}/documents/scraps/{scrapId}`, `/databases/{database}/documents/spaces/{spaceId}`, `/databases/{database}/documents/spaceArtifacts/{artifactId}`, `/databases/{database}/documents/sharedSpaces/{shareId}`, `/databases/{database}/documents/users/{userId}`(및 `/private/{docId}`), `/databases/{database}/documents/systemConfig/{docId}`에 대한 Firestore v2 보안 규칙입니다:
  - `/scraps/{scrapId}` `read`/`delete`는 `request.auth != null && request.auth.uid == resource.data.userId`를 요구합니다. `create`는 `request.resource.data.userId == request.auth.uid`, 허용 필드 집합(`userId`, `sourceType`, `url`, `title`, `originalTitle`, `thumbnail`, `tags`, `suggestedPrompts`, `fullSummary`, `contentType`, `isPinned`, `isRead`, `userNote`, `checkedItems`, `createdAt`, `status`, `updatedAt`, `errorMessage`, `spaceId`, `suggestedSpaceId`, `spaceConfidence`), `http(s)://` URL(단 `sourceType == 'image'`인 경우 빈 문자열 `""` 허용), `thumbnail`(2,048자 이하 문자열 또는 `150,000`자 이하 `webp`/`jpeg`/`png` Data URL), `suggestedPrompts`(리스트 최대 3개), `spaceConfidence`(`0..1` 또는 `null`), 및 필드 타입·크기(`isValidScrapFields`)를 검증합니다. `update`는 `userId`·`url`·`sourceType` 불변성과 변경 가능 키 제한을 강제합니다.
  - `/spaces/{spaceId}` `read`/`delete`는 `userId == request.auth.uid`를 요구하며 `name`(`1..60`), `description`(`<= 300`), `icon`/`color` 화이트리스트, `autoClassify`, `shareId`(`16..64`자 또는 `null`), `sortOrder`를 검증합니다(`isValidSpaceFields`).
  - `/spaceArtifacts/{artifactId}`는 `userId == request.auth.uid` 격리 및 `spaceId` 불변, `presetType` 5종(`comparison_table`, `action_itinerary`, `executive_briefing`, `draft_outline`, `custom_prompt`), `title`(`1..200`), `content`(`1..20000`), `sourceScrapIds`(최대 50개)를 검증합니다(`isValidArtifactFields`).
  - `/sharedSpaces/{shareId}`는 `shareId.matches('^[A-Za-z0-9_-]{16,64}$')` 단건 `get`을 비인증 방문자에게 허용하되 `list`는 소유자(`userId == request.auth.uid`)로 제한하며, 스냅샷당 `items` 최대 50건·`artifacts` 최대 5건을 검증합니다(`isValidSharedSpaceFields`).
  - `/users/{userId}`는 `request.auth != null && request.auth.uid == userId`를 요구(`read`/`delete`)하며, 허용 키(`language` ∈ `['en', 'ja', 'ko', 'zh']`, `useAi` ∈ `bool`, `displayName` ∈ `null` 또는 1~50자 문자열, `photoDataUrl` ∈ `null` 또는 24~150,000자 `webp`/`jpeg`/`png` base64 Data URL)만 생성·수정할 수 있습니다(`isValidUserFields`). 하위 `private/{docId}`는 소유자 읽기 전용(`write: false`), `systemConfig/{docId}`는 인증 사용자 읽기 전용(`write: false`)입니다.
  - `[firestore.indexes.json]`은 `scraps` `(userId ASC, createdAt DESC)` / `(userId ASC, updatedAt DESC)`, `spaces` `(userId ASC, sortOrder ASC, createdAt DESC)`, `spaceArtifacts` `(userId ASC, spaceId ASC, createdAt DESC)` 복합 인덱스를 정의합니다.
- `[firebase.json:firestore]` — `asia-northeast3` 리전의 `(default)` Firestore 데이터베이스에 `firestore.rules`와 `firestore.indexes.json`을 연결하며, `sessionStorage`/`localStorage` 키(`oms_language`, `oms_desktop_list_width`, `oms_rediscover_dismissed`, `oms_space_rail_collapsed`, `oms_pending_share_*`, `oms_pending_clone_share_id`)로 클라이언트 UI 상태를 유지합니다.
- `[firebase.json:hosting]` — `dist` 정적 빌드 결과물을 서빙하며, SPA 리라이트(`** -> /index.html`), 전역 보안 헤더, `/index.html`·`/sw.js`·`/manifest.json`(`no-cache, no-store, must-revalidate`) 및 `/assets/**`(`public, max-age=31536000, immutable`) 캐시 헤더를 설정합니다.
- `[firebase.json:auth]` — Google OAuth 로그인 공급자(`providers.googleSignIn`)의 브랜드 표시 이름(`oAuthBrandDisplayName`)과 지원 이메일(`supportEmail`)을 정의합니다.
- `[public/manifest.json]` — PWA 메타데이터 및 `share_target`(`/share-target`, `POST`, `multipart/form-data`, `title`/`text`/`url`/`images`)을 정의하며, `[public/sw.js]`는 `POST /share-target` 공유 이미지를 Cache Storage(`oms-share-target-v1`)에 임시 저장 후 `/?...&sharedImage=1`로 303 리다이렉트하고 동일 출처 탐색 요청(`/__/` 제외)에 대한 네트워크 패스스루를 수행합니다.

## Subdirectories & System Boundaries
- `src`: [../src/README.md](../src/README.md) — 루트 React 애플리케이션 패키지(`main.jsx`, `App.jsx`)이자 모든 클라이언트 기능 모듈의 상위 경계입니다.
  - `src/components`: [../src/components/README.md](../src/components/README.md) — 스크랩 추가·재분석 다이얼로그, 비동기 상태 배지/재시도, 보관함 뷰, 도메인별 스마트 요약 및 상세 AI 챗(`ScrapChatPanel`), 주제별 공간 레일/모달/일괄 정리(`SpaceRail`, `SpaceModal`, `SpaceAutoOrganizeModal`, `SpaceAssignPopover`), 공간 2차 AI 가공·저장 아티팩트 뷰(`SpaceSynthesizeModal`, `SpaceArtifactView`), 공개 스냅샷 공유·열람·복제(`ShareSpaceModal`, `PublicSpacePage`, `CloneSpaceModal`), 로그인 온보딩 샘플 프리뷰, Ask AI 모달, 타임캡슐 배너, 퀵 도구 모달, 관리자 콘솔(`/admin`, 6기간·SVG 차트·2축 코호트 히트맵·3경보·스토리지 현황·CSV/JSON 내보내기 포함 Metrics 탭)을 제공합니다.
  - `src/context`: [../src/context/README.md](../src/context/README.md) — Firebase Auth 상태·사용자 설정(`AuthProvider`, `useAuth`), 커스텀 토스트·확인 모달(`FeedbackProvider`, `useFeedback`), 영속 캐시·`updatedAt` 증분 구독·낙관적 변이·배치 생성/갱신·중복 감지 컨텍스트(`ScrapProvider`, `useScraps`), 그리고 공간 관리·스냅샷 공유·무과금 복제 컨텍스트(`SpaceProvider`, `useSpaces`)를 제공합니다.
  - `src/firebase`: [../src/firebase/README.md](../src/firebase/README.md) — Firebase 앱 초기화, 오프라인 영속 캐시 Firestore 초기화(`persistentLocalCache`), 및 싱글턴 핸들(`auth`, `googleProvider`, `db`)을 내보냅니다.
  - `src/i18n`: [../src/i18n/README.md](../src/i18n/README.md) — 영·일·한·중 다국어 번역 사전(`TRANSLATIONS`, `translate`, `normalizeLanguage`), 온보딩 샘플 데이터(`onboardingSamples.js`), 약관/개인정보 문서(`legalContent.js`), React 번역 훅(`useTranslation`)을 제공합니다.
  - `src/services`: [../src/services/README.md](../src/services/README.md) — URL 정규화·임시 `pending` 문서 생성·공유 페이로드 파싱(`scraper.js`), Worker 비동기 접수(`ingestScrap`)·AI 분석·보관함 Q&A·스크랩 챗·공간 일괄 분류·공간 종합 가공 클라이언트(`gemini.js`), 저장 아티팩트·공개 스냅샷 CRUD(`spaceArtifacts.js`, `sharedSpaces.js`), 프라이버시 안전 행동 텔레메트리 비콘 및 `sessionEpoch`/동기 `keepalive` 토큰 캐시(`telemetry.js`, `telemetryCore.js`), 관리자 API·6기간 활성화 지표 클라이언트(`admin.js`)를 제공합니다.
  - `src/utils`: [../src/utils/README.md](../src/utils/README.md) — 프로필/스크린샷 이미지 압축(`profileImage.js`, `scrapImage.js`), 다국어 검색(`scrapSearch.js`), Stage 3A 하이브리드 어휘 RAG 검색(`ragRetriever.js`), 도메인 액션 칩 및 세션 LRU 캐시(`scrapChatPrompts.js`, `scrapChatSession.js`), 공간 메타/프리셋/스냅샷 정제(`spaceMeta.js`, `spaceSynthesizePresets.js`, `sharedSpaceSnapshot.js`), 순수 마크다운/GFM 표 파서(`markdown.js`), 관리자 지표 RFC 4180 CSV/JSON 내보내기(`metricsExport.js`), 외부 링크 오픈 추상화(`externalLink.js`), 비동기 상태 판별(`scrapStatus.js`) 유틸리티를 제공합니다.
- `workers/scrape-proxy`: [../workers/scrape-proxy/README.md](../workers/scrape-proxy/README.md) — Origin/Firebase Auth JWT 검증, `ADMIN_EMAILS` 기반 관리자 정책·도메인 차단·사용자 플랜·활성화 지표(`/admin/*`, `GET /admin/metrics?days=7|14|30|90|365|all`), SSRF 방어, `OhMyScrapBot/1.0` 공식 식별 및 `robots.txt`·AI 거부 신호 준수, 원문 HTML 미캐싱 및 봇 차단 네거티브 캐시, 공식 YouTube Data API v3 메타데이터 조회, 순수 지표·코호트·PII 마스킹 로깅(`src/metrics.js`), 일일 AI 쿼터·Rate Limit 및 `metrics:global` 지표 집계(`QuotaGuard`; 일별 합계·주별/월별 2축 `any`/`core` 코호트 리텐션 무기한, `uid_hash` 사용자별 일별 행 90일·코호트 추적 행 비활동 400일 보관, 전 경로 `ADMIN_EMAILS` 제외 및 `policy:global` 기반 1회 백필), 비동기 스크랩 수집·공간 자동 매칭(`ScrapIngest`), 도메인별 분석(`/analyze`), Stage 3A 어댑티브 RAG 질의응답(`/ask`), 상세 챗(`/scrap-chat`), 공간 일괄 분류(`/spaces/classify`), 공간 2차 종합(`/spaces/synthesize`), 행동/공개 열람 텔레메트리(`/telemetry/events`, `/telemetry/public`), 미국 리전 릴레이(`GeminiRelay`), `[observability]` 활성화 및 `GEMINI_API_KEY`/`YOUTUBE_API_KEY`/`METRICS_HASH_SALT` 시크릿 격리를 수행하는 Cloudflare Workers 프록시 서버입니다.

## Global Invariants
- **사용자 데이터 격리 (Tenant Isolation)**: Firestore `scraps`, `spaces`, `spaceArtifacts` 컬렉션은 `userId == request.auth.uid`로 소유자별 격리되며, `sharedSpaces`는 난수 22자 Base62 `shareId` 단건 `get`만 공개 허용(스크린샷·`data:image/*` 썸네일 제외, `includeNotes` 기본 `false`)하고 `list` 및 쓰기는 소유자로 제한됩니다.
- **API 키 격리 및 프록시 인증 경계**: `GEMINI_API_KEY`, `YOUTUBE_API_KEY`, `METRICS_HASH_SALT`는 Cloudflare Worker Secrets로만 관리되며, Worker의 모든 비공개 엔드포인트는 허용된 `Origin` 헤더와 유효한 Firebase Auth ID 토큰(RS256 JWT)을 요구합니다. 비인증 `POST /telemetry/public`은 엄격한 `Origin` 검증, AI 엔드포인트(`ip:`)와 격리된 `ip-pub:` 20 RPM IP 제한, `public_share_viewed` 단일 이벤트 화이트리스트만 허용하며, `POST /telemetry/events`는 격리된 `ip-tel:` 60 RPM IP 제한 아래 `ALLOWED_CLIENT_METRIC_EVENTS`만 수용합니다.
- **인증 기반 UI 게이트 및 공개 약관·봇·공유 경로**: `[App.jsx:MainApp]`은 `/terms`·`/privacy`·`/bot`(`<LegalPage />`)과 `/s/:shareId`(`<PublicSpacePage />`)에 대해 `!user` 상태에서도 공개 렌더링하며, 그 외 `!user` 상태에서는 로그인 카드 및 온보딩 프리뷰만 표시합니다. 인앱 계정 탈퇴(`[AuthContext.jsx:deleteAccount]`)는 재인증 후 400건 청크 배치로 `scraps`·`spaces`·`spaceArtifacts`·`sharedSpaces`·Worker 쿼터/메트릭/인제스트 큐·`users/{uid}`·Firebase Auth 계정을 순차 삭제합니다.
- **비동기 즉시 저장, AI 우회, 일일 쿼터 및 수집·캐싱 컴플라이언스 규칙**:
  - `[AddScrapDialog.jsx:handleSubmit]`·`[ReAnalyzeDialog.jsx:handleAnalyze]`는 즉시 `status: "pending"` / `"processing"` 상태를 Firestore에 기록한 뒤 Worker `POST /scraps/ingest`에 백그라운드 작업을 위임해 모달을 즉시 닫습니다. `ScrapIngest` 큐는 일반 작업을 최대 3건 병렬 처리하되 YouTube AI 작업은 동시 1건 및 완료 후 최소 1,500ms 간격으로 순차 페이싱합니다. 전역 `useAi`가 `false`이거나 모달 로컬 `localUseAi`가 `false`이면 Worker 백그라운드 잡(`ScrapIngest`)에서도 `analyzeContent` 호출과 YouTube 메타데이터 조회(`checkDuration: false`)를 모두 건너뛰고 기본 메타데이터·태그만 추출해 `ready` 상태로 갱신합니다. 반면 `title`이 비어 있는 미분석 스크랩을 수동 분석하는 `[ScrapItem.jsx:handleDelayedAnalysis]`는 전역 `useAi`와 무관하게 `useAi: true`로 비동기 재분석을 요청하며, 재분석(`mode: "reanalyze"`) 중 AI 건너뜀(`skipAi`)이나 분석 실패가 발생하면 기존 제목·요약·태그를 덮어쓰지 않고 `status: "failed"`·`errorMessage`만 갱신합니다.
  - 서버 HTML 수집 시 `OhMyScrapBot/1.0 (+https://ohmyscrap.app/bot)` 공식 `User-Agent`를 사용하며, 관리자 도메인 차단(`blockedDomains`), `robots.txt`(`User-agent: OhMyScrapBot` + `*`), 허용 `Content-Type`(`text/html`·`application/xhtml+xml`·`text/plain`), AI/발췌 거부 신호(`X-Robots-Tag`, `TDM-Reservation: 1`, `<meta name="robots|ohmyscrapbot|ai">`)를 준수합니다. 추출된 원문 HTML은 요약 생성 후 즉시 폐기하며 공용 Edge Cache에 저장하지 않습니다(`robots.txt` 및 원문 없는 봇 차단 네거티브 캐시만 유지).
  - YouTube는 비공식 InnerTube·자막 스크래핑 없이 공식 oEmbed 및 YouTube Data API v3(`part=snippet,contentDetails`)만 사용하며, `<= 180초`는 기본 멀티모달, `181~1,200초`는 저해상도 멀티모달(`lowResVideo: true` → `MEDIA_RESOLUTION_LOW`), `> 1,200초`는 공식 영상 설명(`snippet.description` 80자 이상) 기반 텍스트 요약 또는 기본 링크 저장(`skipAi: true`, `["YouTube", "Video"]`)으로 분기합니다.
  - Worker `QuotaGuard` Durable Object가 사용자별 일일 AI 횟수(`analyze`, `ask`, `videoMultimodal`)와 사용자/IP 분당 Rate Limit을 강제하며, 쿼터/제한 오류(`DAILY_LIMIT_EXCEEDED`, `RATE_LIMITED`, `PLAN_REQUIRED`)는 클라이언트에서 삼키지 않고 현지화된 안내 메시지로 노출됩니다.
  - `[gemini.js:analyzeContent]` 및 Worker `POST /analyze`에 전달되는 본문 텍스트는 최대 12,000자로 제한되며, `image`(`image/jpeg`·`image/png`·`image/webp`, base64 최대 2,000,000자, `videoUrl`과 동시 전송 불가) 멀티모달 요청을 지원하고 `systemInstruction`과 `<document>` 경계 태그로 프롬프트 인젝션을 분리합니다. `POST /ask`는 최대 120건·38,000자 컨텍스트와 `<archive>`/`<question>` 태그 분리를 적용하며, 반환된 `matchedIds`는 요청에 포함된 유효 ID 집합으로 필터링됩니다.
- **태그 개수 제한 및 도메인 강제 규칙**: AI 분석/저장 시 태그는 `applyRequiredTags`를 통해 최대 3개(`slice(0, 3)`)로 제한되며(인라인 편집 시에는 최대 10개), `news.hada.io` URL에는 `"GeekNews"` 태그(`FORCED_SITE_TAGS`)가, YouTube 영상에는 `"YouTube"` 태그가 항상 보장됩니다.

## Global Side Effects
- **Firebase Authentication & Cloud Firestore**: IndexedDB 영속 캐시(`persistentLocalCache`) 선행 로드 + `updatedAt` 증분 `onSnapshot` + 백그라운드 `getCountFromServer` 대조 및 `setDoc`/`updateDoc`/`deleteDoc`/`writeBatch`를 통해 `users/{uid}` 및 `scraps/{scrapId}` 문서를 읽고 쓰며, `signInWithPopup`으로 Google OAuth 팝업 로그인, `reauthenticateWithPopup`·`deleteUser`로 계정 재인증 및 영구 탈퇴를 수행합니다.
- **외부 네트워크 호출**:
  - 자체 Cloudflare Workers 프록시(`VITE_SCRAPE_PROXY_URL`)에 Firebase ID 토큰을 첨부하여 비동기 스크랩 접수(`POST /scraps/ingest`), 공식 YouTube 영상 길이 조회(`GET /youtube-duration`), 일일 AI 쿼터 조회(`GET /quota`), 계정 쿼터/큐 정리(`DELETE /account/quota`), Gemini AI 분석(`POST /analyze`), 보관함 질의응답(`POST /ask`), 관리자 정책·도메인 차단 목록·사용자 플랜 제어(`/admin/*`)를 요청합니다.
  - 서버 백그라운드(`workers/scrape-proxy`)에서 `OhMyScrapBot/1.0`으로 공개 웹페이지·`robots.txt`, 공식 YouTube oEmbed/Data API v3, GitHub 저장소 API/Raw README를 호출합니다.
- **브라우저 환경 상호작용**: 명시적 사용자 조작 시에만 `navigator.clipboard`로 클립보드 읽기·복사를 수행하고(모달 오픈 시 자동 읽기 제거), `[externalLink.js:openExternalUrl]`(`openSafeUrl`)로 검증된 `http(s):` 링크를 네이티브 브라우저 또는 새 탭(`noopener,noreferrer`)에서 열며, `sessionStorage`(`oms_pending_share_url`, `oms_pending_share_meta`, `oms_pending_share_image`), `localStorage`(`oms_language`, `oms_desktop_list_width`, `oms_rediscover_dismissed`, `oms_scrap_sync_v1:<uid>`) 및 Service Worker Cache Storage(`oms-share-target-v1`)에 상태를 저장합니다. 또한 `document.documentElement.lang`과 `window.history.replaceState`를 갱신하고, 웹 브라우저 환경에서만 Service Worker(`/sw.js`)를 등록하며 `beforeinstallprompt`/`appinstalled`/`keydown`/`paste`/`resize`/`wheel`/포인터 드래그(`pointermove`/`pointerup`/`pointercancel`/`blur`) 이벤트와 `ResizeObserver`를 처리합니다.

## System Verification
- Run: `npm run lint`
- Client unit tests: `npm test`
- Worker unit tests: `cd workers/scrape-proxy ; npm test`
- Worker bundle dry-run: `cd workers/scrape-proxy ; npx wrangler deploy --dry-run --outdir .wrangler/dry`
- Build check: `npm run build`
