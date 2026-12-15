# Cloudflare Workers Scrape & AI Proxy (`workers/scrape-proxy`)

## Overview
`oh-my-scrap` 프론트엔드의 URL 스크래핑, YouTube 영상 길이 조회 및 자막 추출, Gemini AI 콘텐츠 분석, 보관함 질의응답(Ask AI)을 안전하게 대행하는 전용 Cloudflare Workers 엣지 백엔드 프록시 서버입니다. 유료 API 키(`GEMINI_API_KEY`, `YOUTUBE_API_KEY`)를 클라이언트 번들에서 완전히 분리하여 Worker Secrets로 보관하며, 엄격한 Origin 화이트리스트, Firebase Auth ID 토큰 검증, SSRF 방어 및 안전한 응답 헤더를 적용합니다.

## 주요 기능
1. **보안 (엄격한 Origin 검증 · Firebase Auth JWT 검증 · SSRF 방어)**
   - `[src/index.js:getAllowedOrigin]` / `[src/index.js:verifyFirebaseIdToken]` / `[src/index.js:isAdminUser]` — `GET /health` 및 `OPTIONS`를 제외한 모든 요청은 `[wrangler.toml:ALLOWED_ORIGINS]`에 등록된 `Origin` 헤더가 있어야 하며(`403`), `Authorization: Bearer <Firebase ID Token>` 헤더의 RS256 서명 및 클레임(`aud`, `iss`, `sub`, `exp`, `iat`)을 `[wrangler.toml:FIREBASE_PROJECT_ID]`(기본 `"oh-my-scrap"`)와 Google 공개 JWK(`[src/index.js:getGoogleSecureTokenJwks]`, 1시간 캐시·미등록 `kid` 1분 쿨다운 갱신)로 검증합니다(`401`). 선택적 시크릿 `ALLOWED_EMAILS`(쉼표 구분)가 설정된 경우 `email_verified === true` 및 허용 이메일(또는 `ADMIN_EMAILS`) 일치 여부를 추가 검사해 미허용 계정에 `403`을 반환합니다. 관리자 전용 `/admin/*` 엔드포인트는 `ADMIN_EMAILS` 시크릿 및 `email_verified === true`를 엄격히 검증(미설정 시 fail-closed `403 ADMIN_REQUIRED`)합니다.
   - `[src/index.js:buildCorsHeaders]` — `GET, POST, PUT, DELETE, OPTIONS` 메서드를 허용합니다.
   - `[src/index.js:isBlockedHostname]` / `[src/index.js:validateTargetUrl]` / `[src/index.js:fetchWithSafeRedirects]` — `localhost`·`.localhost`·`.local`·`.internal`, 루프백(`127.0.0.0/8`, `::1`), `0.0.0.0/8`·`::`, 사설 IP 대역(`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), CGNAT(`100.64.0.0/10`), 링크 로컬/클라우드 메타데이터(`169.254.0.0/16`, `metadata.google.internal`), 멀티캐스트·예약 대역(`>= 224.0.0.0`), IPv6 ULA·링크로컬·IPv4-mapped(`fc00::/7`, `fe80::/10`, `::ffff:*`), DNS 리바인딩 도메인(`.nip.io`, `.sslip.io`, `.xip.io`), 정수/8진수/16진수 IP 우회 표기를 차단하며 리다이렉트(최대 5홉) 시 매 홉마다 대상 호스트를 재검증합니다.
   - `[src/index.js:default.fetch]` — 스크래핑 응답은 `[wrangler.toml:MAX_RESPONSE_BYTES]`(기본 2MB / `2097152` 바이트)로 절단하고 `Content-Type: text/plain; charset=utf-8`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` 헤더로 반환해 프록시 도메인 내 XSS 실행을 차단합니다.
2. **브라우저 헤더 스푸핑 & 레거시 인코딩 변환**
   - `[src/index.js:BROWSER_USER_AGENT]` / `[src/index.js:fetchWithSafeRedirects]` — 최신 데스크톱 Chrome 브라우저 `User-Agent`, `Accept-Language: ko-KR` 등의 헤더를 주입해 단순 봇 차단을 우회합니다.
   - `[src/index.js:decodeHtmlBuffer]` — `Content-Type` 헤더나 `<meta charset>`에 `euc-kr`/`ks_c_5601-1987`/`cp949`, `gbk`/`gb2312`/`gb18030`, `shift_jis`/`shift-jis`/`sjis`/`x-sjis`/`windows-31j` 또는 `euc-jp`가 지정된 구형 한국어·중국어·일본어 웹페이지를 자동으로 감지해 UTF-8로 변환합니다.
3. **사이트별 맞춤 추출**
   - **Notion 공개 페이지 (`*.notion.site`, `[src/index.js:trySynthesizeNotionHtml]`)**: `loadPageChunk` API를 호출해 실제 페이지 제목·커버 이미지·본문 텍스트 블록을 추출하고 정적 HTML을 합성해 반환합니다.
   - **Reddit (`reddit.com` / `*.reddit.com`, `[src/index.js:trySynthesizeRedditHtml]`, `[src/index.js:default.fetch]`)**: `/comments/` 경로는 `www.reddit.com/...json?raw_json=1` 엔드포인트에서 본문과 상위 댓글 최대 5개를 추출해 정적 HTML로 합성합니다. JSON 합성이 실패하거나 게시글 외 Reddit URL인 경우 `old.reddit.com`으로 호스트를 전환해 일반 HTTP fetch를 시도하고, 실패 시 원본 `targetUrl`로 재시도합니다.
4. **비동기 스크랩 접수 & 백그라운드 파이프라인 (`POST /scraps/ingest`, `ScrapIngest` SQLite DO, `src/scraper.js`, `src/firestore.js`)**
   - **`POST /scraps/ingest` (`[src/index.js:handleScrapIngest]`)**: URL 또는 스크린샷(base64) 페이로드와 호출자 ID 토큰을 검증한 뒤(미리 생성된 `scrapId`가 없으면 `[src/firestore.js:createFirestoreScrapDoc]`로 `status: "pending"` 문서를 먼저 생성), 사용자별 `ScrapIngest` Durable Object(`ingest:${uid}`)에 작업을 큐잉하고 `202 Accepted`를 즉시 반환합니다.
   - **`ScrapIngest` Durable Object (`[src/index.js:ScrapIngest]`, 마이그레이션 `v3`)**: SQLite 큐(`ingest_jobs`·동시 대기 최대 15건, 페이싱 상태 `ingest_meta`)에 작업을 넣고 `alarm()`을 예약해 백그라운드에서 최대 3건씩 병렬 처리하되, YouTube AI 작업(`isYoutubeAiIngestJob`)은 동시 실행 1건 및 작업 완료 후 최소 1,500ms 간격(`INGEST_YOUTUBE_SPACING_MS`)으로 페이싱합니다. 각 작업은 `[src/firestore.js:patchFirestoreScrapDoc]`(`currentDocument.exists=true`로 삭제된 카드 부활 차단)로 `processing` 전환 후, `[src/scraper.js:scrapeUrlOnServer]`(`HTMLRewriter` 본문/메타 파싱, YouTube oEmbed·길이·자막, GitHub API/Raw, 커머스/차단 폴백 + 구조화된 `skipCode`)와 Gemini AI 요약(`runGeminiAnalyzeInternal`)을 수행합니다. 재분석(`mode: "reanalyze"`) 중 `skipAi` 또는 AI 분석 실패 시에는 기존 제목·썸네일·태그·`contentType`·`fullSummary`를 보존한 채 `status: "failed"`·`errorMessage`만 기록하며, 신규 저장 중 서킷브레이커 오픈(`YOUTUBE_CIRCUIT_OPEN`)으로 건너뛴 경우에도 기본 메타데이터와 함께 `status: "failed"`·`errorMessage`를 기록해 재시도할 수 있게 합니다. 작업 완료/실패와 무관하게 `finally`에서 `ingest_jobs` 행을 즉시 삭제해 ID 토큰 및 이미지 base64가 디스크에 남지 않도록 보장하며, `DELETE /account/quota` 시 함께 정리됩니다.
5. **API 키 격리, AI·YouTube 엔드포인트 및 일일 쿼터·서킷브레이커 (`GEMINI_API_KEY`, `YOUTUBE_API_KEY`, `QuotaGuard`)**
   - **`GET /youtube-duration?videoId=<id>` (`[src/index.js:handleYoutubeDuration]`)**: 서버 시크릿 `YOUTUBE_API_KEY`로 YouTube Data API v3 영상 길이를 조회해 `{ seconds }`를 반환합니다.
   - **`GET /youtube-transcript?videoId=<id>&lang=<en|ja|ko|zh>` (`[src/index.js:handleYoutubeTranscript]`, `[src/index.js:INNERTUBE_TRANSCRIPT_CLIENTS]`, `[src/index.js:rankCaptionTracks]`, `[src/index.js:parseCaptionEntries]`, `[src/index.js:formatTranscriptBlocks]`)**: 3분 초과 YouTube 영상 요약용으로 Edge Cache(3,600초, `X-Proxy-Cache: HIT | MISS`)를 먼저 확인하고, 캐시 미스 시 `QuotaGuard`(`policy:global`)의 서킷브레이커 상태를 조회해 이미 오픈 상태면 YouTube InnerTube 호출과 실패 이벤트 기록 없이 즉시 `reason: "circuit_open"`, `multimodalFallbackAllowed: false`를 반환합니다. 서킷이 닫혀 있으면 `ANDROID`·`IOS` 다중 InnerTube 클라이언트로 자막 트랙을 순차 조회하고(상위 3개 트랙 시도, HTTP `429` 감지 시 즉시 중단, `YT_ALLOWED_TRANSCRIPT_HOSTS` HTTPS 호스트 SSRF 검증, JSON3/XML 이중 파싱), 약 35초 단위 `[MM:SS]`/`[H:MM:SS]` 블록 포맷(최소 30자 유효성, 11,000자 초과 시 전체 구간 균등 샘플링)으로 가공해 캐시 및 반환합니다. 실패 응답은 캐시하지 않으며, 자막 추출 결과(`success`/`bot_blocked`/`error`)를 `QuotaGuard`에 기록해 최근 실패 비율(직전 쿨다운 종료 이후 샘플 기준)이 임계치를 넘으면 서킷을 열어 저해상도 멀티모달 폴백 폭주를 차단합니다(이미 열린 서킷의 쿨다운 시각은 연장하지 않음).
   - **`POST /analyze` (`[src/index.js:handleAnalyze]`, `[src/index.js:callGeminiWithFallback]`)**: 서버 시크릿 `GEMINI_API_KEY`와 `systemInstruction` + `<document>` 경계 분리(입력 본문 12,000자 절단 및 `</?document>` 제거)를 통해 간접 프롬프트 인젝션을 방어하며, `videoUrl`은 `YT_ID_REGEX`로 정규화해 임의 `fileUri` 주입을 차단합니다. 선택적 `image: { mimeType, data }` 멀티모달 입력(`image/jpeg`·`image/png`·`image/webp`, base64 최대 2,000,000자, `videoUrl`과 동시 사용 시 `400` 반환)은 쿼터 차감 전에 검증한 뒤 Gemini `inlineData`로 전달해 스크린샷 기반 상품·장소·레시피·기술 요약을 생성합니다. 호출 전 IP 분당 제한(`checkIpRateLimit`), YouTube 서킷브레이커(`YOUTUBE_MULTIMODAL_CIRCUIT_OPEN`), 사용자별 `QuotaGuard` 일일 한도(`analyze` / `videoMultimodal`) 및 분당 Rate Limit(`consumeUserQuota`)을 검증·차감하며, Gemini 호출 실패(502) 시 일일 횟수를 환불(`refundUserQuota`)합니다. 도메인별 스마트 템플릿(`ALLOWED_CONTENT_TYPES`: `general`, `recipe`, `tech`, `video`, `place`, `product`) 분석과 `tags` 최대 3개 제한을 적용합니다. 모델 체인(`TEXT_GEMINI_MODELS`/`VIDEO_GEMINI_MODELS`)은 `gemini-4-hydrogen`(`thinkingLevel: "low"`) → `gemini-3.8-flash` → `gemini-flash-latest`이며, 일반 텍스트 요청은 25초, 이미지 멀티모달 요청은 35초, `lowResVideo: true` YouTube 요청은 `MEDIA_RESOLUTION_LOW`·40초 타임아웃으로 동작합니다.
   - **리전 우회 릴레이 (`[src/index.js:GeminiRelay]`, `[wrangler.toml:durable_objects]`, `[[migrations]] new_sqlite_classes`)**: Wi-Fi 등 ISP 라우팅으로 `request.cf?.colo`가 Gemini API 미지원 엣지 PoP(`GEMINI_UNSUPPORTED_COLOS`: `HKG`, `MFM` 등)에 착지하거나 직접 호출이 `HTTP 400: User location is not supported`를 반환하면, SQLite 기반 Durable Object(`GeminiRelay`)를 통해 미국 리전(`wnam` → `enam`)으로 선제 라우팅 또는 즉시 페일오버합니다. `GeminiRelay`는 `POST` 요청과 `ALLOWED_GEMINI_MODELS` 화이트리스트만 허용하고 엔드포인트를 Google Gemini API로 고정하며, 성공 응답에는 실제 사용 경로를 나타내는 `X-Gemini-Route`(`direct` | `wnam` | `enam`) 헤더를 포함합니다.
   - **`POST /ask` (`[src/index.js:handleAsk]`)**: 사용자의 저장된 스크랩 컨텍스트(`<archive>`)와 질문(`<question>`)을 분리해 `TEXT_GEMINI_MODELS` 전체 폴백 체인 및 `GeminiRelay` 리전 페일오버(25초 타임아웃, 모델당 최대 3회 재시도, `thinkingLevel: "low"`)로 답변·근거 스크랩 ID(`matchedIds` 유효 ID 필터링·중복 제거 최대 6건)·후속 질문 추천(`followUpSuggestions` 최대 3건)을 반환합니다. `scraps`가 비어 있지 않은 경우에만 IP/사용자 Rate Limit 및 일일 `ask` 한도를 차감하며(Gemini 실패 시 환불), 질문에 한글(`[가-힣]`), 일본어 가나(`[\u3040-\u309f\u30a0-\u30ff]`), 또는 중국어 한자(`[\u4e00-\u9fff]`)가 포함되면 해당 언어로 우선 응답하고(한자만 포함된 경우 요청 `language`가 `"ja"`이면 일본어 유지), 입력은 질문 500자·스크랩 120건·아카이브 38,000자로 제한합니다.
   - **사용자 쿼터 & 관리자 정책·플랜 제어 (`[src/index.js:QuotaGuard]`, `[src/index.js:getEffectivePolicy]`, `[src/index.js:handleAdminRequest]`, `GET /quota`, `DELETE /account/quota`, `/admin/*`)**: SQLite 기반 Durable Object(`QuotaGuard`, 마이그레이션 `v2`)로 사용자별(`user:${uid}`) 일일 사용량(`analyze`, `ask`, `videoMultimodal`)·플랜(`free`/`pro`)·분당 호출 기록, 클라이언트 IP 해시별 분당 제한(`ip:${ipHash}`), 전역 정책 오버라이드·메타데이터(`policy_config`: `ai_policy`, `ai_policy_meta`)·YouTube 자막 서킷브레이커 상태(`yt_circuit_state`)·활성 사용자 디렉터리(`user_directory`)를 영속 관리합니다(`policy:global`). `/quota`, `/analyze`, `/ask`는 매 요청 시 `policy:global` DO에서 최신 정책을 직접 조회하므로 관리자 정책 변경(`serviceMode`: `free_open` | `freemium` | `paid_only`, 티어별 일일 한도, 분당 RPM, YouTube 서킷브레이커 임계치)과 사용자 플랜 변경이 코드 재배포 없이 모든 워커 아이솔레이트에 즉시 반영됩니다(`paid_only` 시 Free 사용자는 `/quota` 한도 `0` 및 AI 호출 `403 PLAN_REQUIRED`). 관리자 API(`GET/PUT/DELETE /admin/policy`, `POST /admin/youtube-circuit/reset`, `GET /admin/users`, `GET /admin/users/:uid`, `PUT /admin/users/:uid/plan`, `POST /admin/users/:uid/reset-usage`)는 `ADMIN_EMAILS` 검증 통과 계정에만 허용됩니다.
6. **Anti-bot 인터스티셜 감지 & 엣지 포지티브/네거티브 캐싱 (`[src/index.js:isAntiBotInterstitial]`, `[wrangler.toml:CACHE_TTL_SECONDS]`, `[wrangler.toml:NEGATIVE_CACHE_TTL_SECONDS]`)**
   - Cloudflare 챌린지(`Just a moment...`)·봇 차단 페이지·`403`/`418`/`429`/`451` 업스트림 차단 응답이 감지되면 `502 Bad Gateway`를 반환하고, 동일 URL의 반복 봇 차단이 IP 평판을 악화시키지 않도록 `NEGATIVE_CACHE_TTL_SECONDS`(기본 600초, `60..3600`초 범위) 동안 별도 센티널 엔트리(`X-Proxy-Negative: 1`)로 네거티브 캐싱합니다(캐시 히트 시 `X-Proxy-Cache: NEGATIVE-HIT`과 `502` JSON 반환).
   - 성공한 스크래핑 응답은 Cloudflare Edge Cache에 기본 300초(`CACHE_TTL_SECONDS`) 동안 캐싱되며 `X-Proxy-Cache: HIT | MISS` 헤더를 포함합니다.

## 엔드포인트 (`[src/index.js:default.fetch]`)
- `GET /health`: 공개 상태 확인 (`{"status":"ok","service":"oh-my-scrap-proxy"}`)
- `GET /?url=<encoded_target_url>`: (인증 필요, `quest` 쿼리 파라미터 별칭 허용; `/health`·`/youtube-duration`·`/youtube-transcript` 외 모든 `GET` 경로가 HTML 프록시로 라우팅됨) 대상 URL의 HTML 텍스트 반환 (`text/plain; charset=utf-8`, `X-Proxy-Cache: HIT | MISS`)
- `GET /youtube-duration?videoId=<id>`: (인증 필요) YouTube 영상 길이(초) 반환 (`{ "seconds": number | null }`)
- `GET /youtube-transcript?videoId=<id>&lang=<en|ja|ko|zh>`: (인증 필요) 자막 조회 결과 반환 (`{ transcript, language, isAutoGenerated, durationSeconds, reason?, multimodalFallbackAllowed?, circuitOpenUntil? }`; 내부 예외 `catch` 시 HTTP `200`으로 `{ transcript: null, language: null, isAutoGenerated: false, detail, multimodalFallbackAllowed, circuitOpenUntil }` 반환)
- `GET /quota`: (인증 필요) 현재 사용자의 AI 플랜·일일 한도·사용량·잔여 횟수·초기화 시각·관리자 여부(`{ serviceMode, plan, dayKey, resetAt, limits, usage, remaining, isAdmin }`) 반환
- `DELETE /account/quota`: (인증 필요) 계정 탈퇴 시 해당 사용자의 Durable Object 쿼터/사용 이력, 비동기 인제스트 큐(`ScrapIngest`) 및 관리자 디렉터리 엔트리 삭제 (`{ ok: true }`)
- `POST /scraps/ingest`: (인증 필요) `{ scrapId?, sourceType, url, shareContext?, titleHint?, note?, language, useAi, mode?, image?, thumbnail? }` 비동기 스크랩 수집·AI 요약 작업 접수 (`202 Accepted { scrapId, status: "pending", queued: true }`)
- `GET /admin/policy` / `PUT /admin/policy` / `DELETE /admin/policy`: (관리자 인증 필요) 전역 AI 정책(`defaultPolicy`, `effectivePolicy`, `override`, `hasOverride`, `updatedAt`, `updatedBy`, `youtubeCircuit`) 조회, 엄격 검증 기반 수정·즉시 적용, `wrangler.toml` 기본값 복원
- `POST /admin/youtube-circuit/reset`: (관리자 인증 필요) 열린 YouTube 자막 서킷브레이커 상태 및 실패 샘플 창 즉시 초기화
- `GET /admin/users?q=<query>&limit=<1..100>`: (관리자 인증 필요) `user_directory` 검색 및 전체/Pro 사용자 수 조회
- `GET /admin/users/:uid` / `PUT /admin/users/:uid/plan` / `POST /admin/users/:uid/reset-usage`: (관리자 인증 필요) 특정 Firebase UID의 플랜·금일 사용량 상세 조회, `free`/`pro` 플랜 변경, 금일 AI 사용량·분당 제한 초기화
- `POST /analyze`: (인증 필요) `{ content, language, videoUrl, contentTypeHint, lowResVideo, image? }` 분석 결과 및 최신 쿼터 반환 (`{ title, tags, contentType, fullSummary, quota? }`, `X-Gemini-Route`, `X-Quota-*`; 한도/속도 초과 시 `429`/`403`/`503`)
- `POST /ask`: (인증 필요) `{ question, language, scraps }` 기반 보관함 질의응답 및 최신 쿼터 반환 (`{ answer, matchedIds, followUpSuggestions, quota? }`, `X-Gemini-Route`, `X-Quota-*`)
- 허용되지 않은 HTTP 메서드는 `405 Method Not Allowed`를 반환합니다.

## 환경 변수 및 시크릿 (`[wrangler.toml:vars]`)
- `ALLOWED_ORIGINS`: 쉼표(`,`)로 구분된 허용 Origin 화이트리스트
- `FIREBASE_PROJECT_ID`: Firebase Auth ID 토큰의 `aud`/`iss` 검증에 사용하는 프로젝트 ID (기본 `"oh-my-scrap"`)
- `CACHE_TTL_SECONDS`: HTML 프록시 Edge Cache 유지 시간(초, 기본 `300`)
- `NEGATIVE_CACHE_TTL_SECONDS`: 봇 차단(`403`/`418`/`429`/`451`·인터스티셜) 단기 네거티브 캐시 유지 시간(초, 기본 `600`)
- `MAX_RESPONSE_BYTES`: 업스트림 HTML 최대 응답 크기(바이트, 기본 `2097152` = 2MB)
- `AI_SERVICE_MODE` / `FREE_DAILY_*` / `PRO_DAILY_*` / `AI_RATE_LIMIT_PER_MIN` / `IP_RATE_LIMIT_PER_MIN` / `YT_CIRCUIT_*`: 일일 AI 사용 한도, 분당 Rate Limit, YouTube 멀티모달 서킷브레이커 기본 정책 변수 (`QuotaGuard` `policy:global` 오버라이드 기본값)
- Secrets (Worker Secrets 전용): `GEMINI_API_KEY`, `YOUTUBE_API_KEY`, `ALLOWED_EMAILS`(선택, 쉼표 구분 허용 이메일 화이트리스트; 미설정 시 모든 인증 사용자 허용), `ADMIN_EMAILS`(선택, 쉼표 구분 관리자 이메일; 미설정 시 `/admin/*` 차단)

## 로컬 실행 및 배포 방법

### 1. 로컬 시크릿 파일(`.dev.vars`) 및 의존성 준비
`workers/scrape-proxy/.dev.vars`(Git 무시 대상)에 개발용 시크릿을 작성합니다:
```env
GEMINI_API_KEY=...
YOUTUBE_API_KEY=...
```
```powershell
cd workers/scrape-proxy ; npm install ; npm run dev
```

### 2. 프로덕션 Worker Secrets 등록 및 배포
```powershell
cd workers/scrape-proxy ; npx wrangler secret put GEMINI_API_KEY ; npx wrangler secret put YOUTUBE_API_KEY ; npm run deploy
```
- 배포 URL: `https://api.ohmyscrap.app`

### 3. 프론트엔드 환경 변수(`.env`) 연결
프로젝트 루트의 `.env` 파일에는 공개 Worker URL만 지정하며, `VITE_GEMINI_API_KEY`나 `VITE_YOUTUBE_API_KEY`는 포함하지 않습니다:
```env
VITE_SCRAPE_PROXY_URL=https://api.ohmyscrap.app
```
