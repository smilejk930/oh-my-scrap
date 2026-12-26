# Source (`src`)

## Overview
React 애플리케이션 진입점(`main.jsx`), 최상위 인증·보관함 셸 및 PWA 공유 라우팅(`App.jsx`), 전역 스타일시트(`index.css`), 그리고 UI 컴포넌트·인증/스크랩 컨텍스트·Firebase 초기화·다국어(i18n)·스크래핑 및 AI 분석 서비스를 포함하는 루트 프론트엔드 소스 패키지입니다. (`App.css` 및 `assets/`의 `hero.png`·`react.svg`·`vite.svg`는 미사용 Vite 스캐폴드 파일입니다.)

## Interface
- `[App.jsx:App]` — `AuthProvider`, `FeedbackProvider`, `ScrapProvider`, `SpaceProvider` 내부에 `MainApp`을 감싸는 기본 내보내기(default export) 루트 React 컴포넌트입니다.
- `[App.jsx:MainApp]` — 공개 약관·봇 정책 경로(`/terms`, `/privacy`, `/bot`), 공개 공유 공간 경로(`/s/:shareId`, `<PublicSpacePage />` + `oms_pending_share_*` / `oms_pending_clone_share_id` 복제 핸드오프 및 `<CloneSpaceModal />`), 인증 게이트(로그인 카드 + `<LoginOnboardingPreview />`), 관리자 콘솔 경로(`/admin`, `<AdminPage />`), 공유 URL 주입, `viewMode`/`selectedScrapId`/`isDialogOpen`/`isToolsOpen`/`isProfileOpen` 상태와 데스크톱 헤더 액션·모바일 셸 콜백(`profile`, `onOpenTools`, `onOpenProfile`, `onScrollToTop`)을 `<ScrapList />`로 전달해 조율합니다.
- `[index.css]` — 글자 크기는 `--fs-*`(이름은 PC 기준 px), 글자가 들어가는 고정 높이 버튼·행은 `calc(Npx * var(--control-scale))`로 지정합니다. `:root`의 PC 값을 `768px` 이하에서 약 1.15배로 키웁니다. 관리자 화면(`.admin-*`)은 고정 px를 유지합니다. Android 앱은 시스템 글꼴 크기가 여기에 다시 곱해지므로 글자가 있는 요소의 높이는 여유 있게 잡습니다. 제목 글꼴 `--font-serif`는 중국어·일본어 화면에서 각각 별도 목록을 씁니다(번들된 `Noto Serif KR`에 간체자와 일본어 한자 일부가 없어 글꼴이 섞이는 것을 막음).
- `[main.jsx:createRoot]` — 번들된 로컬 폰트(`@fontsource/inter`, `@fontsource/newsreader`, `@fontsource/jetbrains-mono`, `@fontsource-variable/noto-serif-kr`)와 `./index.css`를 로드하고 네이티브 Capacitor 환경이 아닌 경우에만 `/sw.js` Service Worker를 등록한 뒤 `#root` DOM 노드에 `<StrictMode>`와 `<ErrorBoundary>`로 감싼 `<App />`을 마운트하는 애플리케이션 부트스트랩 진입점입니다.
- [components](./components/README.md) — 스크랩 추가·재분석·비동기 상태 표시/재시도·Ask AI·퀵 도구·프로필·이용약관/개인정보처리방침·관리자 콘솔(`/admin`), 로그인 온보딩 프리뷰, 리스트/카드 뷰, 스마트 요약, 상세 편집 패널, 타임캡슐 배너를 제공합니다.
- [context](./context/README.md) — 인증 상태·사용자 설정·AI 쿼터·인앱 계정 탈퇴 프로바이더(`AuthProvider`, `useAuth`), 커스텀 토스트·확인 모달 프로바이더(`FeedbackProvider`, `useFeedback`), 그리고 캐시·증분 동기화·낙관적 변이 프로바이더(`ScrapProvider`, `useScraps`)입니다.
- [firebase](./firebase/README.md) — Firebase Auth, Google OAuth 프로바이더, 영속 로컬 캐시 기반 Firestore 싱글턴 내보내기(`auth`, `googleProvider`, `db`)입니다.
- [i18n](./i18n/README.md) — `[i18n/translations.js]`(`SUPPORTED_LANGUAGES`, `LANGUAGE_OPTIONS`, `TRANSLATIONS`, `translate`, `normalizeLanguage`, `getOrderedLanguageOptions`), `[i18n/onboardingSamples.js]`(`ONBOARDING_DOMAIN_ORDER`, `getOnboardingSamples`, `getOnboardingAskSample`), `[i18n/legalContent.js]`(`LEGAL_EFFECTIVE_DATE`, `getLegalDocument`), `[i18n/useTranslation.js]`(`useTranslation` → `{ language, setLanguage, t }`)를 제공합니다.
- [native](./native/README.md) — Capacitor 앱에서만 쓰는 로그인·공유 수신·뒤로가기 연결 코드입니다.
- [services](./services/README.md) — 클라이언트 측 URL 정규화·`pending` 문서 생성·스크래핑(`scraper.js`), Worker 비동기 접수(`ingestScrap`)·Gemini AI 분석·질의응답 서비스(`gemini.js`), 그리고 관리자 정책·사용자 플랜 API 클라이언트(`admin.js`)입니다.
- [utils](./utils/README.md) — 프로필 이미지 압축(`profileImage.js`), 스크린샷 압축(`scrapImage.js`), 다국어 검색·점수화·하이라이트(`scrapSearch.js`), 외부 링크 오픈 추상화(`externalLink.js`), 비동기 상태 판별(`scrapStatus.js`) 유틸리티입니다.

## Invariants
- `[App.jsx:MainApp]` — `/terms`, `/privacy`, `/bot` 경로일 때는 비로그인 상태에서도 `<LegalPage />`를 우선 렌더링하며, 그 외 `!user` 상태일 때는 Google 로그인 카드와 저장 → 정리 → 질문 세 장면의 온보딩 프리뷰(`<LoginOnboardingPreview />`)만 렌더링되어(로그인 전 언어 전환기, 약관/개인정보/봇 정책 링크, 대기 중인 공유 링크/스크린샷 안내 배지 노출) 로그인 전까지 보관함·관리자 콘솔(`/admin`) 및 모달에 접근할 수 없습니다. 로그인 후 `/admin` 경로일 때는 `<AdminPage />`를 렌더링하고, 뒤로 돌아갈 때 `refreshAiQuota()`로 최신 정책·플랜 상태를 동기화합니다.
- `[App.jsx:MainApp]` — 화면(약관·공유·로그인·동의·관리자·앱)이 바뀌면 `useScrollTopOnChange`로 페이지를 맨 위로 되돌립니다.
- `[App.jsx:MainApp]` — 방금 새로 가입했으면(`isNewAccount`, 웹·앱 공통) 또는 앱에서 `localStorage`의 `oms_app_tutorial_seen`이 없으면 `<AppTour />`를 자동으로 표시합니다. 웹은 기록이 없는 기존 사용자에게 나오지 않도록 가입 직후에만 자동으로 보여주며, 가입 직후 새로고침하면 자동으로 다시 나오지 않습니다. 도구 메뉴의 "사용법"과 첫 화면의 "사용법 보기"는 웹·앱 모두 이 튜토리얼을 엽니다. `tourStep`에 맞춰 실제 화면(추가 창, `ScrapList`의 `tour` — 메뉴·찾기 메뉴·상세·인사이트·질문 창)을 열고, 예시는 저장하지 않습니다. 공유·복제 작업이 있으면 그 창이 닫힌 뒤에 나오며, 건너뛰거나 끝내면 기록해 다시 자동으로 나오지 않습니다(기기마다 한 번, 새로 가입할 때마다 한 번).
- `[App.jsx:MainApp]` — 앱 버전이 서버의 최소 버전보다 낮으면 로그인 여부와 관계없이 모든 화면 대신 `<UpdateGate />`를 렌더링합니다(웹은 해당 없음). 지원은 되지만 스토어(Google Play, App Store)에 새 버전이 있으면 보관함 화면에서 "나중에"를 고를 수 있는 확인 창으로 안내하며, 다른 창·튜토리얼·입력 중에는 띄우지 않고 답한 뒤 3일 동안 다시 묻지 않습니다.
- `[App.jsx:MainApp]` — 로그인 후 `consentStatus`가 `accepted`가 아니면 보관함·관리자 콘솔 대신 `<ConsentChecking />` 또는 `<ConsentGate />`를 렌더링합니다. 공개 약관·공유 경로는 막지 않으며, 대기 중인 공유·복제 작업은 동의 후 이어집니다.
- `[App.jsx:getInitialPendingShare]` — `/share-target` 또는 `?addUrl=`/`?url=`/`?text=`/`?title=`/`?sharedImage=1` 파라미터에서 `[scraper.js:extractSharePayload]`로 URL과 동반 제목·설명 텍스트를 추출해 `sessionStorage`(`oms_pending_share_url`, `oms_pending_share_meta`, `oms_pending_share_image`)에 보관하고, `sharedImage=1`일 때는 Cache Storage(`oms-share-target-v1`)의 공유 이미지를 비동기 복원해 로그인 직후 `AddScrapDialog`에 자동 주입합니다(`/share-target` 또는 공유 파라미터 유입 시 `cameFromUrlParams: true`).
- `[App.jsx:MainApp]` — `viewMode` 상태는 `"list"`로 초기화되며 `"list"`와 `"card"` 사이에서 전환됩니다.
- `[App.jsx:handleScrollToTop]` — `prefers-reduced-motion` 미디어 쿼리를 확인해 `window`와 `mainContentRef.current` 스크롤을 최상단으로 이동합니다.

## Side Effects
- `[main.jsx:createRoot]` — 웹 브라우저 환경(`!window.Capacitor?.isNativePlatform?.()`)의 `load` 이벤트에서 `navigator.serviceWorker.register('/sw.js')`를 호출하고 `document.getElementById('root')`에 React 트리를 마운트합니다.
- `[App.jsx:getInitialPendingShare]` / `[App.jsx:clearPendingShare]` — `sessionStorage`(`oms_pending_share_url`, `oms_pending_share_meta`, `oms_pending_share_image`) 및 Cache Storage(`oms-share-target-v1`)를 읽고 쓰거나 제거합니다.
- `[App.jsx:MainApp]` — `window.history.replaceState`로 공유 쿼리 파라미터를 정리하고, `beforeinstallprompt`/`appinstalled` 이벤트를 수신하며(`[App.jsx:handleInstallPwa]`에서 `deferredPrompt.prompt()` 및 `userChoice` 실행), `[AuthContext.jsx:useAuth]`의 `login()` 및 로그인 전 언어 전환기 `setLanguage()`를 호출합니다(로그인 실패 시 `FeedbackContext` 커스텀 토스트 `toast.error` 표시. 사용자가 계정 선택 창·팝업을 닫은 `auth/popup-closed-by-user`·`auth/cancelled-popup-request`는 오류로 알리지 않음). 또한 비로그인 랜딩 화면에서 로컬 브랜드 로고(`/icon-oh-my-scrap.png`)를 렌더링하고, 모바일 상단 이동 시 `window.scrollTo`/`mainContentRef.current.scrollTo`를 호출합니다.

## Verification
- Run: `npm run lint`
