# Cloudflare Workers Scrape & AI Proxy (`workers/scrape-proxy`)

## Overview
`oh-my-scrap` 프론트엔드의 URL 비동기 수집·스크래핑, 공식 YouTube 메타데이터 조회, Gemini AI 콘텐츠 분석, 보관함 질의응답(Ask AI)을 안전하게 대행하는 전용 Cloudflare Workers 엣지 백엔드 프록시 서버입니다. 유료 API 키(`GEMINI_API_KEY`, `YOUTUBE_API_KEY`)를 클라이언트 번들에서 완전히 분리하여 Worker Secrets로 보관하며, 엄격한 Origin 화이트리스트, Firebase Auth ID 토큰 검증, SSRF 방어, 공식 봇 식별(`OhMyScrapBot/1.0`) 및 `robots.txt`·AI 거부 신호·도메인 옵트아웃 준수, 그리고 원문 HTML 미보관 원칙을 적용합니다.

## 주요 기능
1. **보안 (엄격한 Origin 검증 · Firebase Auth JWT 검증 · SSRF 방어)**
   - `[src/index.js:getAllowedOrigin]` / `[src/index.js:verifyFirebaseIdToken]` / `[src/index.js:isAdminUser]` — `GET /health` 및 `OPTIONS`를 제외한 모든 요청은 `[wrangler.toml:ALLOWED_ORIGINS]`에 등록된 `Origin` 헤더가 있어야 하며(`403`), `Authorization: Bearer <Firebase ID Token>` 헤더의 RS256 서명 및 클레임(`aud`, `iss`, `sub`, `exp`, `iat`)을 `[wrangler.toml:FIREBASE_PROJECT_ID]`(기본 `"oh-my-scrap"`)와 Google 공개 JWK(`[src/index.js:getGoogleSecureTokenJwks]`, 1시간 캐시·미등록 `kid` 1분 쿨다운 갱신)로 검증합니다(`401`). 선택적 시크릿 `ALLOWED_EMAILS`(쉼표 구분)가 설정된 경우 `email_verified === true` 및 허용 이메일(또는 `ADMIN_EMAILS`) 일치 여부를 추가 검사해 미허용 계정에 `403`을 반환합니다. 관리자 전용 `/admin/*` 엔드포인트는 `ADMIN_EMAILS` 시크릿 및 `email_verified === true`를 엄격히 검증(미설정 시 fail-closed `403 ADMIN_REQUIRED`)합니다.
   - `[src/index.js:buildCorsHeaders]` — `GET, POST, PUT, DELETE, OPTIONS` 메서드를 허용합니다.
   - `[src/index.js:isBlockedHostname]` / `[src/index.js:validateTargetUrl]` / `[src/index.js:fetchWithSafeRedirects]` — `localhost`·`.localhost`·`.local`·`.internal`, 루프백(`127.0.0.0/8`, `::1`), `0.0.0.0/8`·`::`, 사설 IP 대역(`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), CGNAT(`100.64.0.0/10`), 링크 로컬/클라우드 메타데이터(`169.254.0.0/16`, `metadata.google.internal`), 멀티캐스트·예약 대역(`>= 224.0.0.0`), IPv6 ULA·링크로컬·IPv4-mapped(`fc00::/7`, `fe80::/10`, `::ffff:*`), DNS 리바인딩 도메인(`.nip.io`, `.sslip.io`, `.xip.io`), 정수/8진수/16진수 IP 우회 표기를 차단하며 리다이렉트(최대 5홉) 시 매 홉마다 대상 호스트·도메인 차단·`robots.txt`를 재검증합니다.
2. **수집 컴플라이언스, 봇 식별 & 레거시 인코딩 변환 (`src/compliance.js`)**
   - `[src/compliance.js:BOT_USER_AGENT]` (`OhMyScrapBot/1.0 (+https://ohmyscrap.app/bot)`) — 브라우저 `User-Agent`·`Sec-Fetch-*` 위장 및 `Cache-Control: no-cache`/`Pragma: no-cache`를 제거하고 공식 봇 신원으로 요청합니다(업스트림 8초 타임아웃, `AbortSignal.timeout(8000)`).
   - `[src/index.js:fetchRobotsTxtPolicy]` / `[src/compliance.js:parseRobotsTxt]` / `[src/compliance.js:isPathAllowedByRobots]` — 대상 출처의 `robots.txt`를 Edge Cache(`ROBOTS_CACHE_TTL_SECONDS`, 기본 3,600초)로 조회해 `User-agent: OhMyScrapBot`과 `User-agent: *`의 `Allow`/`Disallow` 규칙을 모두 준수합니다(ReDoS 안전 선형 시간 `*`/`$` 매칭, 최장 일치 및 동률 시 `Allow` 우선).
   - `[src/compliance.js:isAllowedScrapeContentType]` / `[src/index.js:readResponseBufferWithLimit]` — `text/html`, `application/xhtml+xml`, `text/plain` 응답만 허용하고 `MAX_RESPONSE_BYTES`(기본 2MB) 도달 시 즉시 스트림을 취소합니다.
   - `[src/compliance.js:hasAiOptOutHeaders]` / `[src/compliance.js:hasAiOptOutMeta]` / `[src/compliance.js:isDomainBlocked]` — HTTP `TDM-Reservation: 1`·`X-Robots-Tag`(`noai`, `noimageai`, `nosnippet`, `none`, `max-snippet:0`), HTML `<meta name="robots|ohmyscrapbot|ai" ...>`·`<meta name="tdm-reservation" content="1">`, 및 관리자 도메인 차단 목록(`blockedDomains`, 서브도메인 포함, 외부 요청 전 즉시 차단)이 감지되면 AI 요약을 건너뛰고 기본 북마크로만 저장합니다.
   - `[src/index.js:decodeHtmlBuffer]` — `Content-Type` 헤더나 `<meta charset>`에 `euc-kr`/`ks_c_5601-1987`/`cp949`, `gbk`/`gb2312`/`gb18030`, `shift_jis`/`shift-jis`/`sjis`/`x-sjis`/`windows-31j` 또는 `euc-jp`가 지정된 구형 한국어·중국어·일본어 웹페이지를 자동으로 감지해 UTF-8로 변환합니다.
3. **비공식 우회 경로 제거 및 공식 추출 (`src/scraper.js`)**
   - Notion `loadPageChunk`, Reddit `.json`·`old.reddit.com`, YouTube InnerTube 비공식 자막 호출 및 원문 HTML/자막 반환 공개 엔드포인트(`GET /?url=...`, `GET /youtube-transcript`, `GET /youtube-duration`)를 제거했습니다(호출 시 `410 Gone`).
   - YouTube는 공식 oEmbed와 공식 YouTube Data API v3(`part=snippet,contentDetails`) 메타데이터만 사용하며(Data API 응답은 30일 보관 제한 때문에 길이 판정과 AI 입력에만 쓰고 제목·썸네일은 저장하지 않음), `<= 180초`는 기본 멀티모달, `181~1,200초`는 저해상도 멀티모달(`lowResVideo: true`), `> 1,200초`는 공식 영상 설명(`snippet.description` 80자 이상) 기반 텍스트 요약 또는 기본 링크 저장으로 처리합니다. 길이를 모르거나(조회 실패) 0초(라이브 등)이면 영상 자체는 분석하지 않고 `> 1,200초`와 같은 규칙을 적용합니다. 이 판정은 `[src/scraper.js:resolveYoutubeAnalysisPlan]` 한 곳에 있으며 `/analyze`와 `/scraps/ingest`가 함께 사용합니다.
4. **비동기 스크랩 접수 & 백그라운드 파이프라인 (`POST /scraps/ingest`, `ScrapIngest` SQLite DO, `src/scraper.js`, `src/firestore.js`)**
   - **`POST /scraps/ingest` (`[src/index.js:handleScrapIngest]`)**: URL 또는 스크린샷(base64) 페이로드와 호출자 ID 토큰을 검증한 뒤(미리 생성된 `scrapId`가 없으면 `[src/firestore.js:createFirestoreScrapDoc]`로 `status: "pending"` 문서를 먼저 생성), 사용자별 `ScrapIngest` Durable Object(`ingest:${uid}`)에 작업을 큐잉하고 `202 Accepted`를 즉시 반환합니다.
   - **`ScrapIngest` Durable Object (`[src/index.js:ScrapIngest]`, 마이그레이션 `v3`)**: SQLite 큐(`ingest_jobs`·동시 대기 최대 15건, 페이싱 상태 `ingest_meta`)에 작업을 넣고 `alarm()`을 예약해 백그라운드에서 최대 3건씩 병렬 처리하되, YouTube AI 작업(`isYoutubeAiIngestJob`)은 동시 실행 1건 및 작업 완료 후 최소 1,500ms 간격(`INGEST_YOUTUBE_SPACING_MS`)으로 페이싱합니다. 각 작업은 `[src/firestore.js:patchFirestoreScrapDoc]`(`currentDocument.exists=true`로 삭제된 카드 부활 차단)로 `processing` 전환 후, `[src/scraper.js:scrapeUrlOnServer]`(`HTMLRewriter` 본문/메타·AI 거부 신호 파싱, YouTube 공식 메타데이터, GitHub API/Raw, 커머스/차단/옵트아웃 폴백 + 구조화된 `skipCode`)와 Gemini AI 요약(`runGeminiAnalyzeInternal`)을 수행합니다. 재분석(`mode: "reanalyze"`) 중 `skipAi` 또는 AI 분석 실패 시에는 기존 제목·썸네일·태그·`contentType`·`fullSummary`를 보존한 채 `status: "failed"`·`errorMessage`만 기록합니다. AI 결과 저장은 실패 시 1회 재시도하고, 그래도 저장되지 않으면 차감 횟수를 환불하고 `status: "failed"`로 바꿉니다(`[src/index.js:saveChargedScrapResult]`; 사용자가 처리 중 삭제한 문서는 환불하지 않음). 작업 완료/실패와 무관하게 `finally`에서 `ingest_jobs` 행을 즉시 삭제해 ID 토큰 및 이미지 base64가 디스크에 남지 않도록 보장하며, `DELETE /account/quota` 시 함께 정리됩니다.
   - **차감 기록과 중단된 작업 정리 (`[src/index.js:ScrapIngest.createChargeLedger]`, `[src/index.js:ScrapIngest.abandonJob]`)**: 차감 날짜·종류와 결과 저장 시작 시각을 작업 행(`charge_day_key`, `charge_is_video`, `saving_at`)에 기록합니다. 차감 내역은 꺼내는 즉시 지워지므로 환불은 작업당 최대 1회입니다. 현재 인스턴스가 실행하고 있지 않은 `running` 행은 시작 3분 뒤 중단된 것으로 보고, 결과가 저장되지 않았으면 환불한 뒤 문서를 `failed`로 바꿉니다. 실행 중인 작업은 3분이 넘어도 정리하지 않습니다. 5분 넘게 대기한 `queued`는 환불 없이 문서를 `failed`로 바꿉니다. 행이 하나라도 남아 있으면 항상 다음 알람을 예약합니다.
5. **API 키 격리, AI·YouTube 엔드포인트 및 일일 쿼터 (`GEMINI_API_KEY`, `YOUTUBE_API_KEY`, `QuotaGuard`)**
   - **`POST /analyze` (`[src/index.js:handleAnalyze]`, `[src/index.js:callGeminiWithFallback]`)**: 서버 시크릿 `GEMINI_API_KEY`와 `systemInstruction` + `<document>` 경계 분리(입력 본문 12,000자 절단 및 `</?document>` 제거, 원문 장문 직복사 금지 및 간결 재구성 원칙 포함)를 통해 간접 프롬프트 인젝션을 방어하며, `videoUrl`은 `YT_ID_REGEX`로 정규화해 임의 `fileUri` 주입을 차단합니다. 영상 길이와 해상도는 서버가 공식 메타데이터로 판정하며 클라이언트가 보낸 `lowResVideo`는 무시합니다. 영상 분석과 설명 요약이 모두 불가능하면 쿼터 차감 없이 `422 VIDEO_NOT_ANALYZABLE`을 반환합니다. 선택적 `image: { mimeType, data }` 멀티모달 입력(`image/jpeg`·`image/png`·`image/webp`, base64 최대 2,000,000자, `videoUrl`과 동시 사용 시 `400` 반환)은 쿼터 차감 전에 검증한 뒤 Gemini `inlineData`로 전달해 스크린샷 기반 상품·장소·레시피·기술 요약을 생성합니다. 호출 전 IP 분당 제한(`checkIpRateLimit`), 사용자별 `QuotaGuard` 일일 한도(`analyze` / `videoMultimodal`) 및 분당 Rate Limit(`consumeUserQuota`)을 검증·차감하며, Gemini 호출 실패(502) 시 일일 횟수를 환불(`refundUserQuota`, Gemini 장애만으로 실패한 경우가 아니면 하루 10회까지)합니다. 도메인별 스마트 템플릿(`ALLOWED_CONTENT_TYPES`: `general`, `recipe`, `tech`, `video`, `place`, `product`) 분석과 `tags` 최대 3개 제한을 적용합니다. 모델 체인(`TEXT_GEMINI_MODELS`/`VIDEO_GEMINI_MODELS`)은 `gemini-helium` → `gemini-3.5-flash-lite`이며, 추론 깊이(`thinkingLevel`, 기본 `"low"`)는 관리자 런타임 정책(`policy:global`)에서 제어됩니다(`gemini-helium`은 `minimal`/`low`/`medium`/`high`/`xhigh` 직접 전달, `gemini-3.5-flash-lite` 폴백 시 `xhigh`는 `high`로 자동 보정, `thinkingConfig` 관련 `400` 반환 시 제거 후 재시도). 기본 타임아웃은 일반 텍스트 25초, 이미지 멀티모달 35초, 181~1,200초 YouTube 영상 40초(`MEDIA_RESOLUTION_LOW`)이며, `thinkingLevel`이 `medium`/`high`/`xhigh`일 때 각각 +10초/+25초/+35초가 가산(최대 85초)됩니다.
   - **Gemini 호출 한도와 마감 (`[src/index.js:callGeminiWithFallback]`, `[src/index.js:getGeminiDeadline]`)**: 모든 AI 기능에 공통으로 적용됩니다.
     - 호출 수: 한 요청은 Gemini를 최대 5회(`GEMINI_MAX_CALLS_PER_REQUEST`) 호출합니다. 재시도, 모델 교체, 리전 변경, 미지원 설정(`thinkingConfig`·`mediaResolution`)을 뺀 재호출을 모두 셉니다.
     - 콘텐츠 차단: `promptFeedback.blockReason`이 있거나 `finishReason`이 `GEMINI_BLOCKED_FINISH_REASONS`(`SAFETY`, `BLOCKLIST`, `PROHIBITED_CONTENT`, `SPII` 등)이면 다른 모델로 넘어가지 않고 즉시 중단합니다.
     - 실패별 처리: 빈 응답·형식 오류·타임아웃·`400`/`404`/`503`은 바로 다음 모델로 넘어갑니다. `429`(1초 대기)와 그 밖의 오류는 같은 모델에서 한 번만 다시 시도하되, 남은 모델마다 1회씩 시도할 호출 수를 남겨 둡니다.
     - 마감: 요청 수신 시점부터 계산해 화면 제한 시간보다 12초 먼저 Gemini 호출을 끝냅니다(`/ask`·`/scrap-chat`·`/spaces/classify` 63초, `/spaces/synthesize` 78초, `/analyze` 텍스트 68초·이미지 73초·영상 78초). 호출별 제한 시간은 남은 시간으로 줄어들고, 5초 미만이 남으면 새로 호출하지 않습니다. `CLIENT_TIMEOUT_MS`는 프론트엔드 `src/services/gemini.js`의 제한 시간과 같게 유지해야 합니다. 기다리는 화면이 없는 `/scraps/ingest`에는 마감이 없습니다.
   - **리전 우회 릴레이 (`[src/index.js:GeminiRelay]`, `[wrangler.toml:durable_objects]`, `[[migrations]] new_sqlite_classes`)**: Wi-Fi 등 ISP 라우팅으로 `request.cf?.colo`가 Gemini API 미지원 엣지 PoP(`GEMINI_UNSUPPORTED_COLOS`: `HKG`, `MFM` 등)에 착지하거나 직접 호출이 `HTTP 400: User location is not supported`를 반환하면, SQLite 기반 Durable Object(`GeminiRelay`)를 통해 미국 리전(`wnam` → `enam`)으로 선제 라우팅 또는 즉시 페일오버합니다. `GeminiRelay`는 `POST` 요청과 `ALLOWED_GEMINI_MODELS` 화이트리스트만 허용하고 엔드포인트를 Google Gemini API로 고정하며, 성공 응답에는 실제 사용 경로를 나타내는 `X-Gemini-Route`(`direct` | `wnam` | `enam`) 헤더를 포함합니다.
   - **`POST /ask` (`[src/index.js:handleAsk]`)**: 사용자의 저장된 스크랩 컨텍스트(`<archive>`)와 질문(`<question>`)을 분리해 `TEXT_GEMINI_MODELS` 전체 폴백 체인 및 `GeminiRelay` 리전 페일오버(기본 25초 + `thinkingLevel` 가산 최대 85초 타임아웃, 아래 공통 호출 한도·마감 적용, 정책 기반 `thinkingLevel` 적용)로 답변·근거 스크랩 ID(`matchedIds` 유효 ID 필터링·중복 제거 최대 6건)·후속 질문 추천(`followUpSuggestions` 최대 3건)을 반환합니다. `scraps`가 비어 있지 않은 경우에만 IP/사용자 Rate Limit 및 일일 `ask` 한도를 차감하며(Gemini 실패 시 환불), 질문에 한글(`[가-힣]`), 일본어 가나(`[\u3040-\u309f\u30a0-\u30ff]`), 또는 중국어 한자(`[\u4e00-\u9fff]`)가 포함되면 해당 언어로 우선 응답하고(한자만 포함된 경우 요청 `language`가 `"ja"`이면 일본어 유지), 입력은 질문 500자·스크랩 120건·아카이브 38,000자로 제한합니다.
   - **사용자 쿼터 & 관리자 정책·플랜 제어 (`[src/index.js:QuotaGuard]`, `[src/index.js:getEffectivePolicy]`, `[src/index.js:handleAdminRequest]`, `GET /quota`, `DELETE /account/quota`, `/admin/*`)**: SQLite 기반 Durable Object(`QuotaGuard`, 마이그레이션 `v2`)로 사용자별(`user:${uid}`) 일일 사용량(`analyze`, `ask`, `videoMultimodal`)·플랜(`free`/`pro`)·분당 호출 기록, 클라이언트 IP 해시별 분당 제한(`ip:${ipHash}`), 전역 정책 오버라이드·메타데이터(`policy_config`: `ai_policy`, `ai_policy_meta`)·활성 사용자 디렉터리(`user_directory`)를 영속 관리합니다(`policy:global`). `/quota`, `/analyze`, `/ask`, `/scraps/ingest`는 매 요청 시 `policy:global` DO에서 최신 정책을 직접 조회하므로 관리자 정책 변경(`serviceMode`: `free_open` | `freemium` | `paid_only`, `thinkingLevel`: `minimal` | `low` | `medium` | `high` | `xhigh`, 티어별 일일 한도, 분당 RPM, 도메인 차단 목록 `blockedDomains`)과 사용자 플랜 변경이 코드 재배포 없이 모든 워커 아이솔레이트에 즉시 반영됩니다(`paid_only` 시 Free 사용자는 `/quota` 한도 `0` 및 AI 호출 `403 PLAN_REQUIRED`). 실패 환불은 `analyze`·`ask`·비동기 수집을 합쳐 사용자당 하루(UTC) 10회(`DAILY_REFUND_LIMIT`)까지이며, 넘으면 실패해도 차감이 유지됩니다. 단, 한 요청의 Gemini 호출이 모두 요금이 없고 사용자 입력으로 유도하기 어려운 Google 쪽 오류(`429`·`5xx`·지역 제한)로 끝났으면 횟수에 넣지 않고 항상 환불합니다(`geminiOutage`, 서버가 판정). 안전 차단·빈 응답·형식 오류·타임아웃·`400`·`404`·relay 연결 실패가 하나라도 있거나, 비동기 수집의 결과 저장 실패·중단된 작업이면 횟수에 넣습니다. 횟수는 `daily_usage.refund_count`에 저장되어 당일 사용량과 함께 유지·삭제됩니다. `/wipe`(계정 정리)는 플랜과 지난 날짜의 사용량만 지우고 당일(UTC) 사용량과 최근 1분 호출 기록은 남겨 한도 초기화에 쓰일 수 없게 합니다. 남은 기록은 다음 UTC 자정 1분 뒤 DO 알람이 지우며, 그 사이 새로 생긴 당일 기록이 있으면 다음 날로 다시 예약합니다. 관리자 API(`GET/PUT/DELETE /admin/policy`, `GET /admin/users`, `GET /admin/users/:uid`, `PUT /admin/users/:uid/plan`, `POST /admin/users/:uid/reset-usage`)는 `ADMIN_EMAILS` 검증 통과 계정에만 허용됩니다.
6. **Anti-bot 인터스티셜 감지 & 원문 미캐싱 / 네거티브 캐싱 (`[src/index.js:isAntiBotInterstitial]`, `[wrangler.toml:NEGATIVE_CACHE_TTL_SECONDS]`)**
   - 수집된 원문 HTML은 서버 메모리에서 요약 추출 후 즉시 파기하며 공용 Edge Cache에 저장하지 않습니다.
   - Cloudflare 챌린지(`Just a moment...`)·봇 차단 페이지·`403`/`418`/`429`/`451` 업스트림 차단 응답이 감지되면 `502 Bad Gateway`를 반환하고, 동일 URL의 반복 봇 차단이 IP 평판을 악화시키지 않도록 `NEGATIVE_CACHE_TTL_SECONDS`(기본 600초, `60..3600`초 범위) 동안 원문 없는 센티널 엔트리(`X-Proxy-Negative: 1`)로 네거티브 캐싱합니다(캐시 히트 시 `X-Proxy-Cache: NEGATIVE-HIT`과 `502` JSON 반환).

## 엔드포인트 (`[src/index.js:default.fetch]`)
- `GET /health`: 공개 상태 확인 (`{"status":"ok","service":"oh-my-scrap-proxy"}`)
- `GET /?url=<encoded_target_url>` / `GET /youtube-transcript` / `GET /youtube-duration`: (인증 필요) 폐기된 엔드포인트로 `410 Gone` (`ENDPOINT_RETIRED`) 반환
- `GET /quota`: (인증 필요) 현재 사용자의 AI 플랜·일일 한도·사용량·잔여 횟수·초기화 시각·관리자 여부(`{ serviceMode, plan, dayKey, resetAt, limits, usage, remaining, isAdmin }`) 반환
- `DELETE /account/quota`: (인증 필요) 계정 탈퇴 시 해당 사용자의 쿼터 데이터(당일 사용량은 다음 UTC 자정 직후 삭제), 관리자 디렉터리 엔트리, 사용자별 지표, 비동기 인제스트 큐(`ScrapIngest`)를 병렬로 정리합니다. 모두 성공하면 `200 { ok: true }`, 하나라도 실패하면 나머지를 모두 시도한 뒤 `503 { error, code: "ACCOUNT_CLEANUP_INCOMPLETE" }`를 반환하며 반복 호출해도 안전합니다(단계별 제한 3초).
- `POST /account/deleted`: (인증 필요) 탈퇴를 마친 클라이언트가 삭제 전에 받은 ID 토큰으로 보내는 익명 집계입니다. `{ tenure, plan, reason? }`을 받아 `metric_daily_totals`에 총계·가입 기간 구간·플랜·사유를 서로 연결되지 않게 따로 더합니다(`[src/metrics.js:buildAccountDeletionEvents]`). 허용 목록에 없는 값은 저장하지 않고, 사용자 식별자도 남기지 않습니다. 같은 계정은 하루 한 번만 집계하며(`daily_usage.deletion_counted`), 관리자 계정은 제외합니다. 항상 `202 { ok: true }`를 반환합니다. 결과는 `GET /admin/metrics`의 `accountDeletions`에 포함됩니다.
- **약관 동의 확인 (`[src/consent.js:checkTermsConsent]`)**: `/account/quota`, `/account/deleted`, `/admin/*`를 제외한 모든 인증 엔드포인트는 사용자의 ID 토큰으로 `users/{uid}`의 `termsVersion`을 읽어 현재 약관(`REQUIRED_TERMS_VERSION`) 이상인지 확인합니다. 동의하지 않았으면 `403 { code: "TERMS_REQUIRED" }`, 확인하지 못하면 `503 { code: "CONSENT_CHECK_FAILED" }`를 반환합니다. 동의한 결과만 10분간 메모리에 보관하고 탈퇴 시 지웁니다.
- `POST /scraps/ingest`: (인증 필요) `{ scrapId?, sourceType, url, shareContext?, titleHint?, note?, language, useAi, mode?, image?, thumbnail? }` 비동기 스크랩 수집·AI 요약 작업 접수 (`202 Accepted { scrapId, status: "pending", queued: true }`)
- `GET /admin/policy` / `PUT /admin/policy` / `DELETE /admin/policy`: (관리자 인증 필요) 전역 AI 정책(`defaultPolicy`, `effectivePolicy` — `thinkingLevel`·`blockedDomains` 포함, `override`, `hasOverride`, `updatedAt`, `updatedBy`) 조회, 엄격 검증 기반 수정·즉시 적용, `wrangler.toml` 기본값 복원
- `POST /admin/youtube-circuit/reset`: (관리자 인증 필요) 하위 호환용 폐기 엔드포인트 (`{ ok: true, deprecated: true }`)
- `GET /admin/users?q=<query>&limit=<1..100>`: (관리자 인증 필요) `user_directory` 검색 및 전체/Pro 사용자 수 조회
- `GET /admin/users/:uid` / `PUT /admin/users/:uid/plan` / `POST /admin/users/:uid/reset-usage`: (관리자 인증 필요) 특정 Firebase UID의 플랜·금일 사용량 상세 조회, `free`/`pro` 플랜 변경, 금일 AI 사용량·분당 제한 초기화
- `POST /analyze`: (인증 필요) `{ content, language, videoUrl, contentTypeHint, image? }` 분석 결과 및 최신 쿼터 반환 (`{ title, tags, contentType, fullSummary, quota? }`, `X-Gemini-Route`, `X-Quota-*`; 한도/속도 초과 시 `429`/`403`, 분석할 수 없는 영상은 `422 VIDEO_NOT_ANALYZABLE`)
- `POST /ask`: (인증 필요) `{ question, language, scraps, scope?, spaceName? }` 기반 보관함/공간 질의응답(항목별 요약 1,000자·메모 300자·총 38,000자 예산, `<space_scope>` 분리) 및 최신 쿼터 반환 (`{ answer, matchedIds, followUpSuggestions, quota? }`, `X-Gemini-Route`, `X-Quota-*`)
- `POST /scrap-chat`: (인증 필요) `{ scrap, message, actionChipId?, history?, language }` 기반 단일 스크랩 상세 심층 대화 및 노트 삽입 스니펫(`noteSnippet`: 서두 인사를 제외한 GFM 마크다운 표·체크리스트·목록 보존, 최대 1,500자 줄 경계·표 안전 절단 및 표 누락 시 `answer` 폴백) 반환 (`{ answer, noteSnippet, followUpSuggestions, quota? }`, `ask` 쿼터 사용 및 `scrap_chat` 메트릭 기록)
- `POST /spaces/classify`: (인증 필요) `{ spaces, scraps, language }` 기반 미분류 스크랩(최대 40건) 기존 공간 배정 및 새 공간(최대 3개) 제안 반환 (`{ assignments, newSpaceSuggestions, quota? }`)
- `POST /spaces/synthesize`: (인증 필요) `{ space, presetType, customInstruction?, scraps, language }` 기반 5종 프리셋 2차 가공 인사이트 생성(최대 30건·45,000자 비례 패킹, `ask` 쿼터 사용·실패 시 환불 및 `space_synthesize` 메트릭 기록)
- `POST /telemetry/events`: (인증 필요 + 격리 `ip-tel:` 60 RPM IP 제한) `{ events }` 화이트리스트(`ALLOWED_CLIENT_METRIC_EVENTS`, 1~20건) 클라이언트 전환/재사용 비콘 수신 (`202 Accepted`)
- `POST /telemetry/public`: (Strict Origin + 격리 `ip-pub:` 20 RPM IP 제한, 비인증 허용) `/s/:shareId` 열람 비콘(`event: "public_share_viewed"`, 유효 `shareId`) 수신 (`202 Accepted`)
- `GET /admin/metrics?days=7|14|30|90|365|all`: (관리자 인증 필요, DO 타임아웃 `7000ms`) `QuotaGuard` `metrics:global` SQLite 테이블에서 기간별 KPI(`errorRatePct` 포함), 일/주 롤업 시계열(`>90d` 시 ISO 주별 롤업 + `perUserWindowLimited`), 기능별 호출·에러율·지연·재사용률, `space_synthesize` 분포, 전환 퍼널, 가입 → 첫 저장(`activation`: `signups`, `firstSaves`, `firstDayRatePct`), 작업·모델별 AI 토큰 사용량(`aiUsage`), 주별(`week`)·월별(`month`) 2축(`any`/`core`) 코호트 리텐션 + 주별 `w1Avg`/`w4Avg`/`w12Avg` 가중 평균 + 전체 스캔 `periodActiveSeries`, 최근 2 UTC일 고정 창 기반 3종 건강 경보(`SALT_FALLBACK`, `HIGH_ERROR_RATE`, `NO_RECENT_EVENTS`), 4개 테이블 `storageStats` 반환
- `POST /ai-reports`: 신고한 AI 결과(`surface`: `summary`|`chat`|`ask`|`insight`, `reason`: `offensive`|`dangerous`|`inaccurate`|`other`, `content`, `note`) 저장(`201`). 사용자당 24시간에 20건을 넘으면 `429 REPORT_LIMIT`
- `GET /admin/ai-reports` / `DELETE /admin/ai-reports?id=`: (관리자 인증 필요) 최근 신고 100건과 전체 건수 조회 / 처리한 신고 삭제 후 남은 목록 반환
- 지표 수집·보관·관리자 격리 정책(`[src/metrics.js]`, `QuotaGuard` `metrics:global`):
  - `metric_daily_totals`(uid 없는 일별 이벤트 합계): 무기한 보관
  - `metric_cohort_retention`(주별 `week`·월별 `month` × `any`/`core` 2축 코호트 활성 사용자 수, uid 없음): 무기한 보관. 에러/`blocked`/`quota_exceeded` 이벤트는 코호트에서 제외하며, `metrics_cohort_backfill_v2` 마커로 v1→v2 1회 전환 백필(직전 `policy:global` 내부 `POST /directory/uids-by-emails` 최대 100명 상한 조회로 `ADMIN_EMAILS` UID 해시 제외, 실패 시 마커 미기록으로 재시도)을 수행합니다.
  - `metric_user_daily`(`uid_hash`별 일별 이벤트 횟수): 90일 후 삭제 (`90d`)
  - `metric_user_cohort`(`uid_hash`별 `(uid_hash, segment)` 첫 활동일·마지막 집계 오프셋): 마지막 활동 후 400일 지나면 삭제 (`400d_inactive`). 삭제 후 다시 활동하면 새 코호트로 집계됩니다.
  - `ai_reports`([src/aiReports.js](./src/aiReports.js), `metrics:global`): 신고한 AI 결과와 메모를 `uid_hash`와 함께 90일 보관하며, 관리자가 처리하거나 계정을 탈퇴하면 먼저 삭제합니다. `uid_hash`는 관리자 응답에 포함하지 않습니다.
  - 가입 → 첫 저장: `signup_completed`(사용자당 1회)와 첫 저장 시각을 `metric_user_cohort`의 `signup_at`·`first_save_at`에 두고, 첫 저장은 `signup_first_save`(`d0`/`d1_6`/`d7_plus`)로 **가입한 날**에 집계합니다. 가입 기록이 없는 기존 사용자와 공간 복제는 제외합니다. 최근 가입자는 아직 저장할 시간이 남아 있어 비율이 나중에 오를 수 있습니다.
  - `ai_usage_daily`([src/aiUsage.js](./src/aiUsage.js), uid 없는 일별 작업·모델별 Gemini 토큰 합계): 무기한 보관. 크레딧 차감량과 가격을 정하기 위한 원가 자료입니다. `callGeminiWithFallback`이 재시도·실패·차단된 호출까지 기록하므로 `토큰 합계 ÷ completed`가 완료 1건당 사용량입니다. 추론 토큰은 출력에 포함하고, 시간 초과는 토큰 수를 알 수 없어 `timeouts`로 횟수만 셉니다. 예상 비용(`costUsd`)은 저장하지 않고 조회할 때 `PRICES`(유료 Standard 단가)로 계산하므로, 단가가 바뀌거나 모델을 추가하면 이 표를 고칩니다. 아래 지표 제외 규칙과 달리 관리자 사용분도 포함합니다. 새 AI 기능을 추가할 때는 `AI_USAGE_TASKS`에 작업 이름을 넣고 `usageTask`와 `ctx`를 넘겨야 합니다.
  - 관리자(`ADMIN_EMAILS`) 트래픽은 동기 AI, `runGeminiAnalyzeInternal`, `ScrapIngest` `payload_json.isAdmin`, `/telemetry/events`(입력 검증 및 `ip-tel:` 60 RPM 제한 후 `ignoredAdmin: true` 단락) 전 경로에서 지표 집계를 제외합니다.
  - 계정 탈퇴 시 `/metrics/wipe-user`가 해당 `uid_hash`의 `metric_user_daily`·`metric_user_cohort` 행을 삭제하며, 익명 집계는 유지됩니다.
  - `[wrangler.toml]` `[observability]`(`enabled = true`, `head_sampling_rate = 1`)가 활성화되어 있으며, `redactLogText`·`logWorkerEvent`로 URL/이메일을 마스킹한 구조화 JSON 로그(`metric_write_error`, `ai_usage_write_error`, `ai_fallback`, `ingest_error`, `telemetry_rejected`, `ingest_abandoned`, `wipe_cleanup_error`, `cohort_backfill_admin_lookup_error`)를 기록합니다.
- 회귀 테스트: `cd workers/scrape-proxy ; npm test` (Node 24 `node:test` + `node:sqlite`; `test/metrics.test.js`는 지표, `test/worker.test.js`는 `test/helpers/workerHarness.js`의 모의 환경에서 실제 라우팅·Durable Object의 쿼터·탈퇴 정리·영상 판정·환불·Gemini 호출 한도·마감을 검증) 및 `npx wrangler deploy --dry-run --outdir .wrangler/dry`로 검증합니다.
- 허용되지 않은 HTTP 메서드는 `405 Method Not Allowed`를 반환합니다.

## 환경 변수 및 시크릿 (`[wrangler.toml:vars]`)
- `ALLOWED_ORIGINS`: 쉼표(`,`)로 구분된 허용 Origin 화이트리스트
- `FIREBASE_PROJECT_ID`: Firebase Auth ID 토큰의 `aud`/`iss` 검증에 사용하는 프로젝트 ID (기본 `"oh-my-scrap"`)
- `ROBOTS_CACHE_TTL_SECONDS`: `robots.txt` 정책 Edge Cache 유지 시간(초, 기본 `3600`, `300..21600`)
- `BLOCKED_DOMAINS`: 쉼표(`,`)로 구분된 기본 수집 차단(Opt-Out) 도메인 목록 (`QuotaGuard` `policy:global` 오버라이드 기본값)
- `NEGATIVE_CACHE_TTL_SECONDS`: 봇 차단(`403`/`418`/`429`/`451`·인터스티셜) 단기 네거티브 캐시 유지 시간(초, 기본 `600`)
- `MAX_RESPONSE_BYTES`: 업스트림 HTML 최대 응답 크기(바이트, 기본 `2097152` = 2MB)
- `AI_SERVICE_MODE` / `AI_THINKING_LEVEL` / `FREE_DAILY_*` / `PRO_DAILY_*` / `AI_RATE_LIMIT_PER_MIN` / `IP_RATE_LIMIT_PER_MIN`: 서비스 모드, 기본 추론 깊이(`low` 기본), 일일 AI 사용 한도 및 분당 Rate Limit 기본 정책 변수 (`QuotaGuard` `policy:global` 오버라이드 기본값)
- Secrets (Worker Secrets 전용): `GEMINI_API_KEY`, `YOUTUBE_API_KEY`, `METRICS_HASH_SALT`(선택, `metrics:global` `uid_hash` 단방향 SHA-256 솔트), `ALLOWED_EMAILS`(선택, 쉼표 구분 허용 이메일 화이트리스트; 미설정 시 모든 인증 사용자 허용), `ADMIN_EMAILS`(선택, 쉼표 구분 관리자 이메일; 미설정 시 `/admin/*` 차단)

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
- 배포 URL: `https://api.ohmyscrap.app` (`workers_dev = false`이므로 `*.workers.dev` 주소는 제공하지 않음)

### 3. 프론트엔드 환경 변수(`.env`) 연결
프로젝트 루트의 `.env` 파일에는 공개 Worker URL만 지정하며, `VITE_GEMINI_API_KEY`나 `VITE_YOUTUBE_API_KEY`는 포함하지 않습니다:
```env
VITE_SCRAPE_PROXY_URL=https://api.ohmyscrap.app
```
