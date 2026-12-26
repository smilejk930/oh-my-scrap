# AGENTS.md

이 문서는 `oh-my-scrap` 저장소에서 작업하는 AI 코딩 에이전트를 위한 프로젝트 운영 지침입니다. 모듈별 상세 인터페이스·불변식·부수 효과는 각 디렉터리의 `README.md`를 정본(Source of Truth)으로 참고하세요.

> **응답 언어 규칙 (필수)**: 사용자에게 보내는 모든 답변·설명·질문·작업 보고는 반드시 **한국어**로 작성합니다. 코드·명령어·파일 경로·고유 명사만 원문 그대로 둡니다.

---

## 1. 프로젝트 개요 및 아키텍처

- **프론트엔드 (`src/`)**: React 19 + Vite 8 기반 SPA (JavaScript/JSX, TypeScript 미사용), Framer Motion, `lucide-react`, `date-fns`, 단일 전역 CSS(`src/index.css`)
- **인증·DB·호스팅**: Firebase Authentication(Google OAuth), Cloud Firestore(`asia-northeast3`), Firebase Hosting(`dist/`), PWA(`public/manifest.json` Web Share Target + `public/sw.js`)
- **백엔드 프록시 (`workers/scrape-proxy/`)**: Cloudflare Workers(`wrangler`) 기반 비동기 URL 수집·요약(`/scraps/ingest`), `robots.txt`·AI 거부 신호·도메인 옵트아웃 컴플라이언스, 공식 YouTube Data API v3 메타데이터 조회, Gemini AI 콘텐츠 분석(`/analyze`) 및 보관함 질의응답(`/ask`) 프록시 서버

---

## 2. 디렉터리 구조 및 문서 지도

변경 전 관련 디렉터리의 `README.md`를 먼저 확인하세요.

- [README.md](./README.md) — 영문 제품 소개 및 핵심 기능 (다국어 번역: [한국어](./docs/README.ko.md), [简体中文](./docs/README.zh-CN.md), [日本語](./docs/README.ja.md))
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — 기술 스택, 전역 아키텍처, Global Invariants / Side Effects
- [src/README.md](./src/README.md) — 앱 진입점(`main.jsx`), 인증 게이트·공유 URL 라우팅(`App.jsx`), 전역 스타일(`index.css`)
  - [src/components/README.md](./src/components/README.md) — 스크랩 추가·재분석·Ask AI·퀵 도구 모달, 리스트/카드·2단 분할 뷰(`ScrapList`, `ScrapDetailPane`, `ScrapItem`), 도메인별 스마트 요약(`SmartSummaryView`), 타임캡슐(`RediscoverBanner`)
  - [src/context/README.md](./src/context/README.md) — `AuthContext`(인증·사용자 설정) 및 `ScrapContext`(실시간 구독·중복 감지·문서 변이)
  - [src/firebase/README.md](./src/firebase/README.md) — Firebase 앱 초기화 싱글턴(`auth`, `googleProvider`, `db`)
  - [src/i18n/README.md](./src/i18n/README.md) — 영·일·한·중(`en`, `ja`, `ko`, `zh`) 번역 사전 및 `useTranslation` 훅
  - [src/services/README.md](./src/services/README.md) — 클라이언트 스크래퍼(`scraper.js`) 및 Worker AI 호출(`gemini.js`)
  - [src/native/README.md](./src/native/README.md) — 앱 전용 네이티브 로그인·공유 수신·뒤로가기 연결
- [android/README.md](./android/README.md) — Capacitor 9 Android 프로젝트 준비물·실행·불변식
- [ios/README.md](./ios/README.md) — Capacitor 9 iOS 프로젝트(시뮬레이터 확인 단계), GitHub Actions 빌드, 남은 작업
- [workers/scrape-proxy/README.md](./workers/scrape-proxy/README.md) — Cloudflare Workers 엔드포인트, 보안·SSRF·인코딩·AI 모델 폴백 정책
- `.agents/skills/deploy/SKILL.md` — 통합 운영 배포(`npm run deploy` / `scripts/deploy.mjs`) 사전 검증 및 승인 절차
- `.agents/skills/ship-deploy/SKILL.md` — 커밋(`git-commit`) → 브랜치 동기화(`sync-branches`) → 운영 배포(`deploy`) 3단계 원샷 파이프라인 절차(`-f` 자동 실행, `-p` push, `-a` 앱 테스터 전달, `-g` Google Play 내부 테스트 업로드와 비공개 테스트 교체, `-t` 할 일 문서 현행화·전파, `-fpat`처럼 묶어 쓰기 지원)
- `.agents/skills/sync-todo/SKILL.md` — `docs/private/todo-list`(Git 무시) 현행화 및 `main`·전체 워크트리 전파(`scripts/sync-todo.mjs`) 절차

### 주의할 파일/디렉터리
- `src/App.css`, `src/assets/*`(`hero.png`, `react.svg`, `vite.svg`)는 미사용 Vite 스캐폴드 파일입니다.
- `.env`, `workers/scrape-proxy/.dev.vars`, `DESIGN.md`, `dist/`, `docs/private/`, `.firebase/`, `.wrangler/`는 Git 무시 대상입니다.

---

## 3. 개발·검증·배포 명령어

> **Windows PowerShell 규칙**: 이 워크스페이스는 Windows PowerShell 환경이므로 여러 명령어를 한 줄로 연결할 때 `&&` 대신 반드시 세미콜론(`;`)을 사용합니다.

> **Node.js 버전**: 웹·Worker·앱 빌드 모두 Node 24(24.12 이상)를 사용합니다. 기준은 `.nvmrc`와 두 `package.json`의 `engines`이며, 버전을 올릴 때 함께 바꿉니다.

### 프론트엔드 (프로젝트 루트)
- 개발 서버: `npm run dev` (`scripts/dev.mjs` 실행 — 워크트리 `.env`·`node_modules` 자동 점검/복구 후 Vite 실행; 순수 Vite 직접 실행은 `npm run dev:vite`)
- 프론트 + 로컬 Worker 동시 실행: `npm run dev:all` (`node scripts/dev.mjs --with-worker`, 자세한 옵션은 [scripts/README.md](./scripts/README.md) 참고)
- 린트 검사: `npm run lint` (`eslint .`, `dist` 제외 `**/*.{js,jsx}` 대상)
- 프로덕션 빌드: `npm run build` (`dist/` 생성)
- 빌드 프리뷰: `npm run preview`

### Android 앱
- `npm run android:sync`: 웹 빌드 후 `android/`로 복사 (Node 24 이상 필요, 준비물은 [android/README.md](./android/README.md) 참고)
- `npm run android:open`: Android Studio에서 열기
- `npm run android:promote`: Play 내부 테스트에서 확인한 버전을 다시 빌드하지 않고 운영 트랙에 출시 (`--list`, `--rollout <퍼센트>`, `-n`, `-f`; 운영 출시는 `ship-deploy`에 포함하지 않고 직접 실행하며, 비공개 테스트 교체만 `ship-deploy -g`에 포함)
- `npm run android:bundle`: Google Play 업로드용 서명된 AAB 생성, `-- --upload`면 Play 내부 테스트 트랙에 업로드 (업로드 키·서비스 계정 키 `play-service-account.json`은 저장소 밖 `~/.config/oh-my-scrap/`)
- `npm run review-login:setup`: 스토어 심사 전용 로그인의 Worker Secret(`REVIEW_LOGIN`) 저장과 Play Console 입력 내용 출력 ([scripts/README.md](./scripts/README.md) 참고)
- `node scripts/deploy.mjs --bump-android` → 커밋 → `main`에서 `node scripts/deploy.mjs --android`: APK 빌드 후 앱 테스터에게 전달 (`.env`의 `ANDROID_TESTERS` 필요). 확인한 뒤 `node scripts/deploy.mjs --play`: AAB를 빌드해 Google Play 내부 테스트에 업로드 ([scripts/README.md](./scripts/README.md) 참고)

### iOS 앱
- `npm run ios:sync`: 웹 빌드 후 `ios/`로 복사 (macOS 없이도 가능)
- `gh workflow run ios-build.yml --ref <브랜치>`: GitHub Actions macOS 러너에서 시뮬레이터용으로 빌드하고 실행과 공유 수신 확인 ([ios/README.md](./ios/README.md) 참고)

### 통합 운영 배포 스크립트 (권장)
- `.agents/skills/deploy/SKILL.md` 절차를 따릅니다.
- `npm run deploy:dry`: 마지막 배포 이후 변경된 타겟(Workers / Hosting / Firestore Rules·Indexes) 분석 및 예정 명령 미리보기
- `npm run deploy`: 변경 타겟 자동 감지 후 사전 검증·확인 프롬프트를 거쳐 Workers → `/health` → Firebase 순으로 배포 (자세한 옵션 및 단축 명령은 [scripts/README.md](./scripts/README.md) 참고)
- `npm run deploy:all`: 전체 대상(Workers + Hosting + Firestore) 배포

### Cloudflare Workers (`workers/scrape-proxy`)
- 로컬 실행: `cd workers/scrape-proxy ; npm run dev` (로컬 시크릿은 `workers/scrape-proxy/.dev.vars` 사용)
- 배포: `cd workers/scrape-proxy ; npm run deploy`
- 실시간 로그: `cd workers/scrape-proxy ; npm run tail`
- 시크릿 등록: `cd workers/scrape-proxy ; npx wrangler secret put GEMINI_API_KEY` / `YOUTUBE_API_KEY`

### Firebase 배포
- 수동 배포보다 `.agents/skills/deploy/SKILL.md` (`npm run deploy`) 사용을 권장합니다.
- Hosting 변경이 포함된 경우 배포 전 반드시 `npm run lint ; npm run build` 통과를 확인합니다.
- 변경 범위에 맞는 타겟만 배포합니다:
  - 웹 앱 코드만 변경: `npx firebase-tools deploy --only hosting`
  - Firestore 규칙/인덱스만 변경: `npx firebase-tools deploy --only firestore:rules` 또는 `firestore:indexes`
  - 통합 배포: `npx firebase-tools deploy --only hosting,firestore`

### 검증 기준
- 코드 변경 후 기본 검증으로 `npm run lint`, `npm test`(`tests/*.test.js`), `npm run build`를 실행해 오류가 없음을 확인합니다. 번역·약관 문구만 바꿔도 구조를 검사하는 테스트가 있으므로 생략하지 않습니다.
- Worker를 변경하면 `cd workers/scrape-proxy ; npm test`도 실행합니다. `npm run deploy`도 두 테스트를 자동으로 실행하고 실패하면 배포를 멈추지만, 커밋 전에 먼저 확인합니다.
- 화면 동작이 바뀌면 `npm run e2e`로 에뮬레이터 + 헤드리스 Chromium 자동 점검을 실행합니다. 설치 방법은 [scripts/README.md](./scripts/README.md) 참고

---

## 4. 핵심 보안 경계 및 아키텍처 불변식

아래 규칙은 어떤 기능 추가·리팩터링에서도 깨뜨리면 안 됩니다.

### 4.1 시크릿 및 API 키 격리
- `GEMINI_API_KEY`, `YOUTUBE_API_KEY`는 절대 클라이언트(`.env`의 `VITE_*`, `src/`)나 `workers/scrape-proxy/wrangler.toml`에 포함하지 않습니다.
- 클라이언트 `.env`에는 Firebase 공개 설정(`VITE_FIREBASE_*`), 공개 프록시 URL(`VITE_SCRAPE_PROXY_URL`), reCAPTCHA 공개 사이트 키(`VITE_RECAPTCHA_SITE_KEY`)만 둡니다.

### 4.2 테넌트 격리 및 Firestore 스키마 동기화
- `scraps/{scrapId}`는 `userId == request.auth.uid`, `users/{userId}`는 `request.auth.uid == userId`로 클라이언트(`ScrapContext`, `AuthContext`)와 `firestore.rules`에서 이중 강제됩니다.
- `scraps` 또는 `users` 문서에 필드를 추가·변경·제한 완화할 때는 반드시 `firestore.rules`의 `isValidScrapFields`, `allow create` / `allow update`의 `hasOnly([...])` 화이트리스트와 `firestore.indexes.json`을 함께 수정하고 배포 범위에 포함하세요.
- `scraps` 수정 시 `userId`와 `url`은 불변입니다.
- 허용된 `contentType` 값: `general`, `recipe`, `tech`, `video`, `place`, `product`.
- 클라이언트 크기 제한(Firestore 규칙과 일치): `title`/`originalTitle` ≤ 500자, `url`/`thumbnail` ≤ 2,048자(`http(s)://`), `tags` ≤ 10개, `fullSummary` ≤ 15,000자, `userNote` ≤ 5,000자, `checkedItems` ≤ 100개.

### 4.3 Worker 보안·SSRF·프롬프트 인젝션 방어
- `GET /health`, `OPTIONS`와 비로그인 공유 페이지용 `POST /telemetry/public`·`POST /share-reports`(Origin 검증과 IP 제한만 적용), 스토어 심사 전용 `POST /review-login`(Origin 검증·IP 제한·아이디와 비밀번호 확인, 심사용 계정 하나의 토큰만 발급)을 제외한 모든 Worker 엔드포인트는 `ALLOWED_ORIGINS` 검증 + 유효한 Firebase Auth ID 토큰(`Authorization: Bearer <token>`, RS256 JWT) 검증을 통과해야 합니다.
- 외부 URL 요청은 `validateTargetUrl` 및 `fetchWithSafeRedirects`(최대 5홉, 매 홉 호스트 재검증, 사설 IP·루프백·메타데이터·DNS 리바인딩 차단)를 우회하지 않습니다.
- AI 프롬프트는 `systemInstruction`과 `<document>`(또는 `<archive>`/`<question>`) 경계 태그로 사용자 입력을 분리하며, `videoUrl`은 `YT_ID_REGEX`로 정규화해 임의 `fileUri` 주입을 차단합니다.
- 클라이언트에서 외부 링크를 열 때는 반드시 `src/services/scraper.js`의 `sanitizeHttpUrl` / `openSafeUrl`을 사용합니다(`javascript:` URL 금지; 북마클릿 `href`는 `QuickToolsModal`처럼 DOM ref를 통해 설정).

### 4.4 AI 쿼터 보호, YouTube 파이프라인 및 수집·캐싱 컴플라이언스
- `AddScrapDialog`의 전역 `useAi === false` 또는 `ReAnalyzeDialog`의 `localUseAi === false` 상태에서는 `analyzeContent` 호출 및 YouTube 메타데이터 조회(`checkDuration: false`)를 모두 건너뜁니다. (단, 미분석 항목의 `ScrapItem.handleDelayedAnalysis`는 항상 AI 분석 수행)
- YouTube 영상 분석 분기(`workers/scrape-proxy/src/scraper.js`, 비공식 InnerTube 미사용):
  1. `≤ 180초` (`YOUTUBE_AI_MAX_SECONDS`): 기본 멀티모달 분석
  2. `181 ~ 1,200초` (`YOUTUBE_MULTIMODAL_FALLBACK_MAX_SECONDS`, 20분): 저해상도 멀티모달 분석(`lowResVideo: true` → `MEDIA_RESOLUTION_LOW`)
  3. `> 1,200초`: 공식 YouTube Data API v3(`part=snippet,contentDetails`)의 영상 설명(`snippet.description` 80자 이상)이 있으면 텍스트 기반 요약, 없으면 `skipAi: true` 및 기본 태그 `["YouTube", "Video"]` 저장
  4. 길이를 모르거나(조회 실패) 0초(라이브 등): 영상 자체는 분석하지 않고 3번과 같은 규칙을 적용합니다. Data API가 준 제목·썸네일 주소는 30일 보관 제한이 있으므로 저장하지 않습니다(oEmbed·공유 제목·AI 제목·영상 ID로 만든 썸네일 사용). 판정은 `resolveYoutubeAnalysisPlan` 한 곳에서 하며 `/analyze`와 `/scraps/ingest`가 함께 사용하고, 클라이언트의 `lowResVideo`는 신뢰하지 않습니다.
- 수집·캐싱 컴플라이언스(`workers/scrape-proxy/src/compliance.js`):
  - 공식 `User-Agent` (`OhMyScrapBot/1.0 (+https://ohmyscrap.app/bot)`)를 사용하며, 관리자 도메인 차단(`blockedDomains`), `robots.txt`(`OhMyScrapBot`을 지정한 규칙만; 사용자가 요청한 URL만 가져오므로 `*` 규칙은 적용하지 않으며 `/bot` 정책 문구와 항상 일치해야 함), 허용 `Content-Type`(`text/html`·`application/xhtml+xml`·`text/plain`), AI 거부 신호(`X-Robots-Tag`, `TDM-Reservation: 1`, `<meta name="robots|ohmyscrapbot|ai">`)를 준수합니다.
  - 봇이 막히거나 본문을 받지 못한 페이지만 저장한 주소를 Gemini `url_context`로 보내 구글이 대신 읽습니다(`allowUrlContext`, `gemini-3.5-flash-lite` 전용, 1크레딧). `robots.txt`의 `OhMyScrapBot` 규칙, AI 거부 신호, `blockedDomains`, 로그인 화면, AI 끔에는 쓰지 않으며 `/bot`·개인정보처리방침 문구와 항상 일치해야 합니다. 구글이 읽어 온 기록이 없거나 제목뿐이면(`hasReadPage`) 요약을 저장하지 않고 환불합니다. 봇 신분 위장·프록시·헤드리스 브라우저·CAPTCHA 우회는 금지합니다.
  - 네이버 지도·카카오맵 링크는 AI에 보내지 않고 상호·길찾기 정보만 크레딧 없이 저장합니다(`workers/scrape-proxy/src/mapLinks.js`). 길찾기 출발지는 제목에 넣지 않습니다.
  - 제목 말고 읽을 내용이 없는 페이지(`hasReadableContent`)와 로그인 화면으로 옮겨진 페이지는 요약하거나 크레딧을 차감하지 않습니다.
  - 요약을 만들지 못한 이유(수집 거부·크레딧 부족 등)는 `fullSummary`가 아니라 `status: "ready"` + `errorMessage`에 저장합니다. 요약으로 저장하면 AI 질문이 안내 문구를 근거로 답하고 크레딧을 차감합니다.
  - 원문 HTML은 요약 생성 후 서버 메모리에서 즉시 폐기하며 공용 Edge Cache에 저장하지 않습니다(`/?url=`, `/youtube-transcript` 공개 반환 엔드포인트와 `/youtube-duration`은 `410 Gone`으로 차단).
- AI 입력 제한: `/analyze` 본문 최대 12,000자, `/ask` 질문 최대 500자·스크랩 최대 120건·컨텍스트 최대 38,000자, `/scrap-chat` 원문 최대 30,000자.
- `/scrap-chat`은 질문할 때마다 수집과 같은 안전 경로로 원문을 다시 읽어 원문을 우선 근거로 답하고, 원문은 저장하지 않습니다. 대체 재료·용어 설명처럼 일반 지식으로 도울 수 있는 질문은 원문에 없다고 밝힌 뒤 답하고 `usedGeneralKnowledge`로 화면에 표시합니다. 원문의 가격·일정·사양·글쓴이 의견은 추측하지 않습니다. YouTube는 `resolveYoutubeAnalysisPlan`이 영상 분석을 허용하거나(20분 이하) 길이가 50분 이하이면(`CHAT_LONG_VIDEO_MAX_SECONDS`, 0.1fps 저해상도) 영상을 직접 보고 답하며 영상 크레딧을 차감합니다. 볼 수 없거나 영상 크레딧이 부족하거나 스크린샷이면 요약으로 답하고 응답의 `basis`로 알립니다. 개인 메모는 보내지 않습니다.
- 스크랩 대화 기록은 사용자별 `ChatHistory` Durable Object(`chat:{uid}`)에 Worker만 저장합니다(`GET`·`DELETE /scrap-chat/history`). 사용자가 지울 때까지 보관하고, 스크랩·계정 삭제 시 함께 지우며, 공개 공유나 `/ask` 컨텍스트에 포함하지 않습니다.
- AI 모델 폴백 체인(`workers/scrape-proxy/src/index.js`): `gemini-helium`(`thinkingLevel: "low"`) → `gemini-3.5-flash-lite`. 사용자의 월 AI 비용이 상한(`monthlyCostCents`)의 절반을 넘으면 `gemini-3.5-flash-lite`만 사용하고, 상한에 닿으면 다음 달까지 AI를 멈춥니다(`src/credits.js`). Free 사용자 전체의 월 AI 비용이 `freeTotalMonthlyCostCents`에 닿으면 Free의 AI를 멈추고(Pro는 비용 합산·중단에서 제외) 앱에 이유를 공지합니다. 링크 저장은 계속되어야 합니다.

### 4.5 태그 및 중복 감지 규칙
- AI 저장·재분석 시 태그는 `applyRequiredTags`를 거쳐 최대 3개로 제한되며, `news.hada.io`에는 `"GeekNews"`, YouTube 영상에는 `"YouTube"` 태그가 항상 보장됩니다(인라인 편집 시 최대 10개).
- 중복 URL 판별은 `normalizeUrlForDedup`을 기준으로 수행합니다.

---

## 5. 코딩·다국어(i18n)·UI 컨벤션

- **ESLint 규칙 (`eslint.config.js`)**: `@eslint/js` recommended, `eslint-plugin-react-hooks`(flat recommended), `eslint-plugin-react-refresh`가 적용됩니다. `no-unused-vars`는 `^[A-Z_]|^motion$` 패턴만 예외이므로 미사용 변수·임포트를 남기지 마세요.
- **다국어(i18n) 동기화**: 지원 언어는 `en`, `ja`, `ko`, `zh`입니다(`src/i18n/translations.js`). UI 텍스트나 에러 메시지를 추가·변경할 때는 반드시 `en`, `ja`, `ko`, `zh` 4개 사전을 모두 업데이트하세요. 새 언어를 추가할 경우 `firestore.rules`의 `users/{userId}` `language` 허용 목록 및 Worker 프롬프트/자막 언어 처리도 함께 검토해야 합니다.
- **오류 문구**: 화면에 `error.message`를 직접 보여주지 않고 `formatRequestErrorMessage`(`gemini.js`) 또는 `getRequestErrorKey`(`requestError.js`)로 번역된 문구를 씁니다. 관리자 화면은 예외입니다.
- **개인정보처리방침 변경 안내**: 처리방침을 바꿀 때는 4개 언어 모두 다음을 지킵니다.
  - 홈 안내(`privacyUpdate.body`)는 사용자에게 영향이 큰 변경 1~2가지만 **두 문장 이내**의 쉬운 말로 씁니다. 이전 문구에 덧붙이지 말고 새로 쓰며, 나머지는 처리방침 링크로 넘깁니다.
  - 모든 변경은 처리방침 본문(`src/i18n/legalContent.js`) 맨 위 "변경 내역"에 최신 날짜부터 추가하고 `LEGAL_EFFECTIVE_DATE`를 맞춥니다.
  - 새로 알릴 내용이 있을 때만 `PRIVACY_UPDATE`(`src/services/consent.js`)의 `id`와 `publishedAt`을 함께 바꿉니다. 문구만 다듬을 때는 바꾸지 않습니다.
  - 사용자에게 불리하거나 중요한 변경(재동의 필요)은 안내 대신 `TERMS_VERSION`을 올리며, 이때 `firestore.rules`·Worker·Android 앱도 함께 배포해야 하므로 먼저 사용자에게 확인합니다.
- **스타일 및 반응형 UI**:
  - **디자인 가이드 우선 확인 (`DESIGN.md`)**: 로컬 워크스페이스 루트에 `DESIGN.md`(Git 추적 제외, `.worktreeinclude`로 워크트리 복사)가 존재하면, 신규 기능 구현이나 UI·레이아웃·스타일 변경 작업 전 반드시 먼저 읽고 정의된 디자인 토큰·타이포그래피·컴포넌트 규칙을 따릅니다.
  - Tailwind 등 유틸리티 프레임워크 없이 `src/index.css`와 CSS 변수로 스타일링합니다.
  - 글자 크기는 px 대신 `--fs-*` 토큰을, 글자가 들어가는 고정 높이는 `calc(Npx * var(--control-scale))`를 사용합니다(모바일에서만 커짐). 관리자 화면(`.admin-*`)은 예외입니다.
  - 데스크톱(`>= 769px`) 독립 스크롤 2단 분할(`ScrapList` + `ScrapDetailPane`, `localStorage` 키 `oms_desktop_list_width`)과 모바일 확장 카드·하단 내비게이션 동작을 모두 고려하세요.
  - `localStorage` / `sessionStorage` 키(`oms_language`, `oms_desktop_list_width`, `oms_rediscover_dismissed`, `oms_ai_paused_dismissed`, `oms_privacy_update_dismissed`, `oms_first_ask_dismissed`, `oms_review_login`, `oms_update_prompted_at`, `oms_app_tutorial_seen`, `oms_pending_share_url`, `oms_chat_delete_pending:<uid>`)의 하위 호환성을 유지하세요.

---

## 6. 문서 현행화 및 Git 컨벤션

- **모듈 문서 현행화**: 컴포넌트, 컨텍스트, 서비스, i18n, Worker 엔드포인트, Firestore 규칙 등 공개 인터페이스나 불변식·부수 효과가 변경되면 해당하는 디렉터리의 `README.md`와 [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)를 함께 업데이트합니다. 제품 기능 소개가 변경되면 루트 `README.md` 및 `docs/README.{ko,ja,zh-CN}.md`도 동기화합니다.
- **커밋 메시지**: 반드시 **한국어**로 작성하며, 저장소의 기존 접두사 컨벤션(`Feat:`, `Fix:`, `Chore:`, `Refactor:`, `Docs:`)을 따릅니다.
- **작업 범위 준수**: 기존 워킹 트리에 사용자의 미커밋 변경이 있을 수 있으므로 요청된 범위 외 파일은 임의로 되돌리거나 수정하지 않습니다.
