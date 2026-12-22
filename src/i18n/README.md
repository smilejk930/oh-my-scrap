# Internationalization (`src/i18n`)

## Overview
앱 UI와 클라이언트 서비스 메시지에서 사용하는 영어(`en`)·한국어(`ko`)·중국어 간체(`zh`)·일본어(`ja`) 다국어 번역 사전, 언어 선택 옵션(`LANGUAGE_OPTIONS`), 그리고 `AuthContext` 연동 React 번역 훅을 제공합니다.

## Interface
- `[translations.js:SUPPORTED_LANGUAGES]` — 지원하는 언어 코드 배열(`["en", "ko", "zh", "ja"]`)입니다.
- `[translations.js:LANGUAGE_OPTIONS]` — 언어 선택 토글 UI용 옵션 배열(`[{ code: "en", label: "English" }, { code: "ko", label: "한국어" }, { code: "zh", label: "中文" }, { code: "ja", label: "日本語" }]`)입니다.
- `[translations.js:normalizeLanguage]` — `(lang) => "ja" | "ko" | "zh" | "en"`: 입력 언어 코드를 지원 언어로 정규화합니다(`"ja"`/`"ja-*"` → `"ja"`, `"ko"`/`"ko-*"` → `"ko"`, `"zh"`/`"zh-*"` → `"zh"`, 그 외 → `"en"`).
- `[translations.js:matchSupportedLanguage]` — `(lang) => "ja" | "ko" | "zh" | "en" | null`: 지역 코드를 포함한 언어 태그를 지원 언어로 변환하고, 지원하지 않으면 `null`을 반환합니다.
- `[translations.js:resolveInitialLanguage]` — `(storedLanguage, browserLanguages) => string`: 저장된 선택 → 브라우저 선호 순서의 첫 지원 언어 → `"en"` 순으로 첫 화면 언어를 결정합니다.
- `[translations.js:getOrderedLanguageOptions]` — `(activeLang) => Array<{ code, label }>`: 현재 선택된 언어를 배열 첫 번째(인덱스 0)로 배치하고 나머지 언어를 기본 순서(`en`, `ko`, `zh`, `ja`)대로 정렬해 반환합니다.
- `[translations.js:TRANSLATIONS]` — `en`, `ja`, `ko`, `zh` 네임스페이스별(`common`, `auth`, `nav`, `tools`, `profile`, `dialog`, `list`, `detail`, `summary`, `rediscover`, `ask`, `service`, `quota`, `account`, `legal`, `admin`, `status`, `onboarding`) 번역 문자열 사전입니다. `admin.metrics*` 하위에는 6개 기간(`7/14/30/90/365/all`), 3종 건강 경보, 추이·WAU/MAU 차트, 주별/월별 `Any`/`Core` 코호트 히트맵, `storageStats`/보관 정책, 그리고 `SUMMARY_FEATURE_EVENTS` 18종 이벤트(`app_opened`, `scrap_added_manual`, `archive_searched` 포함)가 4개 언어에 동일 키로 동기화됩니다.
- `[translations.js:translate]` — `(lang, key, params) => string`: 정규화된 언어 사전에서 `key`를 조회하고 `{{param}}` 템플릿 변수를 치환해 반환합니다.
- `[onboardingSamples.js:ONBOARDING_DOMAIN_ORDER]` / `[onboardingSamples.js:getOnboardingSamples]` — 비로그인 온보딩 프리뷰에서 사용하는 5개 도메인(`recipe`, `tech`, `video`, `place`, `product`)의 4개 국어 AI 요약 샘플 데이터를 반환합니다.
- `[onboardingSamples.js:getOnboardingAskSample]` — 온보딩의 질문 예시(질문, 답변, 출처)를 4개 국어로 반환합니다.
- `[legalContent.js:LEGAL_EFFECTIVE_DATE]` / `[legalContent.js:getLegalDocument]` — 4개 국어(`en`, `ja`, `ko`, `zh`) 이용약관(`terms`), 개인정보처리방침(`privacy`, 맨 위에 날짜별 "변경 내역", Google Gemini API 데이터 처리 및 원문 HTML 비보관 고지 포함), 수집 봇 정책(`bot`, `OhMyScrapBot/1.0` 정체 및 `robots.txt`/옵트아웃 안내) 구조화 문서를 반환합니다.
- `[useTranslation.js:useTranslation]` — `[AuthContext.jsx:useAuth]`의 `preferredLanguage`와 `updateLanguage`를 연결해 `{ language, setLanguage, t }`를 반환하는 훅입니다.

## Invariants
- `[translations.js:normalizeLanguage]` — `"ja"`/`"ja-*"`, `"ko"`/`"ko-*"` 및 `"zh"`/`"zh-*"` 외의 모든 입력 값은 `"en"`으로 정규화됩니다.
- `[translations.js:translate]` — 요청 언어 사전에 키가 없으면 영어(`en`) 사전으로 폴백하며, 영어 사전에도 없으면 `key` 문자열 자체를 반환합니다. `params`가 전달되면 `{{paramKey}}` 플레이스홀더를 `String(paramValue ?? "")`로 치환합니다.

## Side Effects
- 없음 (`None`; 단, `[useTranslation.js:useTranslation]`이 반환하는 `setLanguage` 호출 시 `[AuthContext.jsx:updateLanguage]`를 통해 `localStorage` 및 Firestore `users/{uid}`를 갱신합니다.)

## Verification
- Run: `npm run lint`
