# Components (`src/components`)

## Overview
URL 스크랩의 비동기 즉시 저장(중복 감지·공유 컨텍스트 보존), 백그라운드 재분석·재시도, 리스트/카드 조회, 비동기 상태 배지(`pending`/`processing`/`failed`), 도메인별 스마트 요약 렌더링, 로그인 화면 샘플 온보딩 프리뷰, 인라인 편집·개인 메모, Ask AI 보관함 질의응답, 타임캡슐 재발견 배너, PWA/북마클릿 퀵 도구 모달을 제공합니다.

## Interface
- `[AddScrapDialog.jsx:AddScrapDialog]` — 링크 모드(URL 검증, 실시간 중복 URL 감지, OS 공유 텍스트/제목 보존)와 스크린샷 멀티모달 모드(파일 업로드·드래그 앤 드롭·Ctrl+V·PWA 이미지 공유 수신, 선택적 원본 URL·메모), AI/비-AI 토글, 일일 AI 잔여 쿼터 배지·인라인 오류 배너·Gemini 데이터 전송 고지를 제공합니다. 제출 시 `[scraper.js:buildPendingScrapPayload]`와 `[ScrapContext.jsx:createScrap]`으로 즉시 `status: "pending"` 문서를 저장하고 `[gemini.js:ingestScrap]`(`POST /scraps/ingest`)에 백그라운드 처리를 위임한 뒤 토스트 안내와 함께 즉시 닫힙니다(단, 이미지+AI OFF 모드는 즉시 `status: "ready"` 저장; 모달 오픈 시 자동 클립보드 읽기는 수행하지 않으며 붙여넣기 버튼 클릭 시에만 읽음).
- `[ReAnalyzeDialog.jsx:ReAnalyzeDialog]` — 기존 URL 스크랩 항목을 서버 비동기 파이프라인(`POST /scraps/ingest`, `mode: "reanalyze"`)으로 재스크래핑·재분석하는 모달 컴포넌트(`{ scrap, onClose, onSuccess }`)입니다(유효 `http(s)` URL이 없는 항목은 방어 가드 적용). `localUseAi`는 기본값 `true`, `localLang`은 `preferredLanguage`로 초기화된 모달 로컬 상태로 동작하며 `updateScrap`으로 `status: "processing"` 기록 후 백그라운드 작업을 접수하고 즉시 닫힙니다.
- `[ScrapItem.jsx:ScrapItem]` — 개별 스크랩 행/카드를 렌더링하고 핀 상태 배지, 비동기 상태 배지(`status-pill`: `pending`/`processing`/`failed`), 실패 또는 2분 이상 지연 시 재시도 버튼(`handleRetryIngest`), 클릭형 태그(카드 뷰 최대 3개·분할 슬림 행 최대 2개, 검색 시 일치 태그 우선 배치), 검색어 일치 구간 하이라이트(`<mark>`) 및 비제목 일치 스니펫(`.scrap-match-snippet`), 데스크톱 분할 시 슬림 행(`isCompactSplit`), 모바일 확장 상세(스마트 요약·개인 메모·인라인 편집), `<ReAnalyzeDialog />` 모달(`isReAnalyzeOpen`), 그리고 `!scrap.title` 미분석 URL 항목의 비동기 지연 AI 분석(`[ScrapItem.jsx:handleDelayedAnalysis]`)을 제공하는 컴포넌트입니다.
- `[ScrapList.jsx:ScrapList]` — `ScrapContext` 데이터를 기반으로 통합 데스크톱 상단 바·검색(`scrapSearch.js` 기반 공백/구분자/대소문자/한글 초성 무시 검색, `Ctrl/Cmd+K`·`/`·`Esc`·`↓` 단축키, 결과 건수·일괄 초기화 바, Ask AI 폴백 포함 빈 상태 안내)·필터·태그 클라우드, 독립 스크롤 2단 분할 레이아웃, 드래그·키보드(`←`/`→`/`Home`)·더블클릭 초기화 지원 너비 조절 스플리터(`oms_desktop_list_width`), 키보드 탐색(`↑`/`↓`/`Esc`), 타임캡슐 배너(`isDefaultView` 조건부 노출), Ask AI 모달, 모바일 펼침 스크롤 보정을 조율합니다.
- `[ScrapDetailPane.jsx:ScrapDetailPane]` — 데스크톱 우측 상세 패널로 이전/다음 이동, 툴바 미니 제목, 집중 읽기(`isExpanded`) 토글, 컴팩트 16:9 가로형 헤더(비동기 상태 배지·재시도 버튼 포함, URL 없는 `image` 스크랩은 정적 썸네일 및 `스크린샷` 출처 배지 표시, 재분석·원문 열기 숨김)와 통합 스크롤 본문(`SmartSummaryView`·개인 메모·인라인 편집), 재분석·원문 보기·삭제를 제공합니다.
- `[SmartSummaryView.jsx:SmartSummaryView]` — `contentType`(`recipe`, `tech`, `video`, `place`, `product`, `general`) 및 `[섹션]` 구조를 파싱해 레시피 체크리스트와 `[MM:SS]`/`[H:MM:SS]` YouTube 타임스탬프 필을 렌더링하며, `pending`/`processing` 상태에서 요약이 비어 있으면 대기/분석 중 안내 박스(`.smart-summary-pending-box`)를, `failed` + `errorMessage`가 있으면 오류 안내 박스(`.smart-summary-error-box`)를 표시합니다.
- `[LoginOnboardingPreview.jsx:LoginOnboardingPreview]` — 비로그인 첫 화면에서 5개 도메인(`recipe`, `tech`, `video`, `place`, `product`) AI 요약 샘플을 탭 전환 및 인터랙티브 레시피 체크리스트 체험과 함께 미리 보여주는 온보딩 컴포넌트입니다.
- `[AskArchiveModal.jsx:AskArchiveModal]` — 보관함 전체에 자연어 질문을 던지고 답변·출처 스크랩 카드·후속 질문·일일 잔여 쿼터 배지·AI 면책 문구를 표시하는 AI Q&A 모달(`{ onClose, onSelectScrap, initialQuestion }`)입니다.
- `[RediscoverBanner.jsx:RediscoverBanner]` — 1주(6~8일)/1개월(28~32일)/3개월(85~95일)/1년(360~370일) 전 타임캡슐 또는 날짜 해시 기반 결정적 추천 스크랩을 표시하고 순차 셔플(`offset`) 및 일일 닫기를 지원하는 배너(`{ scraps, onSelectScrap }`)입니다.
- `[QuickToolsModal.jsx:QuickToolsModal]` — 언어 설정(English/한국어/中文/日本語, `getOrderedLanguageOptions`로 선택 언어 최우선 배치·앱 UI 및 AI 기본 언어 연동), PWA 설치/모바일 Share Sheet 안내, 드래그·복사용 데스크톱 북마클릿, 이용약관·개인정보처리방침·수집 봇 정책 진입 링크를 제공하는 모달(`{ onClose, deferredPrompt, onInstallPwa, onOpenLegal }`)입니다.
- `[UserAvatar.jsx:UserAvatar]` — 사용자 프로필 사진(`photoDataUrl`) 또는 이니셜 SVG 아바타를 렌더링하는 공용 컴포넌트(`{ displayName, email, photoDataUrl, size, className }`)입니다.
- `[ProfileModal.jsx:ProfileModal]` — 프로필 사진 업로드(클릭·드래그 앤 드롭, 256×256 압축 미리보기)·제거 및 표시 이름(최대 50자) 수정, 연동된 Google 계정 표시·로그아웃, 일일 AI 사용량 현황 카드(`paid_only` 차단 안내 포함), `isAdmin` 계정에 한한 `/admin` 관리자 정책 콘솔 진입 버튼, 이용약관·개인정보처리방침·수집 봇 정책 링크, 인앱 계정 영구 탈퇴(재인증·스토어 구독 해지 안내·체크박스 확인)를 제공하는 모달(`{ onClose, onOpenLegal, onOpenAdmin }`)입니다.
- `[AdminPage.jsx:AdminPage]` — `/admin` 경로 전용 관리자 콘솔 페이지(`{ onBack }`)로 `ADMIN_EMAILS` 검증 실패 시 `403` 접근 제한 안내를 표시하고, 정책·한도 탭, 사용자 플랜 탭, 그리고 활성화 지표(Metrics) 탭(`fetchAdminMetrics`)을 제공합니다.
- `[LegalModal.jsx:LegalPage]` / `[LegalModal.jsx:LegalModal]` — 로그인 전 공개 경로(`/terms`, `/privacy`, `/bot`)용 독립 페이지(`LegalPage`)와 앱 내부 모달(`LegalModal`)로 4개 국어 이용약관·개인정보처리방침(Google Gemini AI 데이터 전송 및 원문 비보관 고지 포함)·수집 봇 정책(`OhMyScrapBot` `robots.txt` 예시 포함)을 렌더링합니다.
- `[ScrapChatPanel.jsx]` — 상세 패널 내 단일 스크랩 AI 챗 UI(도메인/AI 추천 1클릭 액션 칩, 세션 LRU 캐시, `[+ 내 노트에 추가]` 5,000자 가드 핸드오프)를 제공합니다.
- `[SpaceRail.jsx]` / `[SpaceModal.jsx]` / `[SpaceAutoOrganizeModal.jsx]` / `[SpaceAssignPopover.jsx]` / `[SpaceIcon.jsx]` — 와이드 데스크톱(`>= 1100px`) 전체 높이 접이식 왼쪽 공간 레일(`oms_space_rail_collapsed`), 태블릿 드롭다운, 모바일 바·시트(공간 0개일 때 `새 공간`·`AI 정리` 직접 실행, 1개 이상일 때 `공간 관리` 시트), 공간 생성/수정(최대 30개), 미분류 일괄 AI 정리, AI 추천 배지 수락/거절 팝오버를 제공합니다.
- `[SpaceSynthesizeModal.jsx]` / `[SpaceArtifactView.jsx]` — 공간 내 2건 이상 완료 스크랩 대상 5종 프리셋(추천 배지·커스텀 300자) AI 종합 생성, 저장된 인사이트 목록(최대 10개), HTML 미사용 순수 React 마크다운·표·체크리스트·출처 칩 뷰어를 제공합니다.
- `[ShareSpaceModal.jsx]` / `[PublicSpacePage.jsx]` / `[CloneSpaceModal.jsx]` — 22자 Base62 공개 링크 생성·수동 스냅샷 최신화·공유 중지(개인 메모 기본 제외, 이미지 스크랩 제외), `/s/:shareId` 비인증 공개 큐레이션 뷰어, 0회 AI 호출 공간 복제 모달을 제공합니다.

## Invariants
- `[AddScrapDialog.jsx:AddScrapDialog]` — `duplicateScrap`이 감지되면 `allowDuplicate`를 명시적으로 허용하기 전까지 중복 제출을 차단하고 기존 항목 보기·재분석(`<ReAnalyzeDialog />`)·무시 저장 선택지를 제공합니다. 즉시 저장 직후 `POST /scraps/ingest` 동기 접수 실패 시에도 저장된 문서를 `status: "failed"`로 표시하고 닫아 재시도가 가능하도록 유지합니다.
- `[AddScrapDialog.jsx:handleSubmit]` / `[ReAnalyzeDialog.jsx:handleAnalyze]` / `[ScrapItem.jsx:handleDelayedAnalysis]` — 초기 `pending` 문서는 `[scraper.js:applyRequiredTags]`를 통해 강제 사이트 태그 및 `"YouTube"` 태그를 보장하며, `[ScrapItem.jsx:handleDelayedAnalysis]`는 `!scrap.title`인 미분석 항목에 대해 전역 `useAi`와 무관하게 `useAi: true`로 비동기 재분석을 요청합니다.
- `[ScrapList.jsx:filteredScraps]` — `[scrapSearch.js]`(`buildScrapSearchEntry`, `parseSearchQuery`, `matchScrapSearch`)로 검색어(`title`, `originalTitle`, `tags`, `userNote`, `fullSummary`, `url` — 공백·구분자·대소문자·한글 초성·가나 차이 무시, 다중 토큰 AND, `"구문"`, `-제외`, `#태그` 지원), 태그, 상태(`pinned`), 날짜(`all`/`today`/`week`/`month`/`older`) 필터를 모두 적용한 뒤 `isPinned` 최상단 → 검색 활성 시 관련성 점수순 → 최신순으로 정렬합니다.
- `[ScrapList.jsx:ScrapList]` — 데스크톱(`>= 769px`)에서 100dvh 독립 2단 스크롤 셸을 유지하고, 집중 읽기 모드 전환 시 좌측 목록을 언마운트하지 않고 숨겨 목록 스크롤 위치를 보존합니다. `Esc`는 집중 모드 복귀 → 상세 닫기 순으로 동작합니다.
- `[ScrapDetailPane.jsx:ScrapDetailPane]` — `key={selectedScrap.id}`로 마운트되어 선택 항목 변경 시 로컬 편집 상태 및 스크롤 위치를 안전하게 초기화합니다.
- `[RediscoverBanner.jsx:RediscoverBanner]` — `scraps.length < 3`이면 렌더링하지 않으며, `ScrapList`에서 필터·검색이 비어 있는 `isDefaultView`일 때만 노출됩니다. 추천 항목은 `hashString(todayKey) % candidates.length`와 순차 `offset`으로 결정적으로 선택됩니다.
- `[QuickToolsModal.jsx:QuickToolsModal]` — JSX 내 `javascript:` URL 경고를 피하기 위해 북마클릿 `href`를 `useEffect`에서 DOM ref에 직접 설정합니다.
- `[UserAvatar.jsx:UserAvatar]` — `isValidProfilePhotoDataUrl` 검증을 통과하고 로드 오류가 없는 `photoDataUrl`만 원형 `<img>`로 렌더링하며, 미설정 또는 로드 실패 시 `displayName || email || "?"`의 첫 글자(`Array.from`)를 담은 기본 이니셜 SVG 아바타로 폴백합니다.
- `[ProfileModal.jsx:ProfileModal]` — 저장(`saving`), 이미지 압축(`processingPhoto`), 로그아웃(`signingOut`), 실제 데이터 삭제 진행(`deletingData`·`deletingAccount`) 중에는 닫기(`isCloseLocked`)를 잠그며, 계정 탈퇴 재인증 대기(`reauthenticating`) 단계에서는 `AbortController` 기반 취소 버튼과 모달 닫기(`Esc`/오버레이/닫기 버튼)를 허용해 Firebase 팝업 닫힘 감지 지연(8~10초)을 기다리지 않고 즉시 중단할 수 있습니다(창 포커스 복귀 후 1.2초 뒤 취소 안내 힌트 노출). 동일 파일 재선택이 가능하도록 `<input type="file">` 값을 선택 즉시 초기화하며, 표시 이름 공백 trim 기준 `1..50`자 및 변경 여부가 충족될 때만 저장이 활성화되고, 로그아웃 성공 시 `onClose()`를 호출해 모달 상태를 초기화합니다.

## Side Effects
- `[AddScrapDialog.jsx]` — 명시적 붙여넣기 버튼 클릭 시 `navigator.clipboard.readText()`, `document` `paste`/`keydown` 리스너, `[scrapImage.js:processScrapImage]`, `updateUseAi`, `refreshAiQuota`, `updateAiQuota`, `ScrapContext.createScrap`/`updateScrap`, `[gemini.js:ingestScrap]`, `FeedbackContext.toast`를 호출합니다.
- `[ReAnalyzeDialog.jsx]` — `document` `keydown`(`Escape`) 리스너, `refreshAiQuota`, `updateAiQuota`, `ScrapContext.updateScrap`, `[gemini.js:ingestScrap]`, `FeedbackContext.toast`를 호출합니다.
- `[ScrapDetailPane.jsx]` — `ScrapContext`의 `updateScrap`, `togglePin`, `saveUserNote`, `deleteScrap`으로 Firestore 문서를 갱신·삭제하고 `[gemini.js:ingestScrap]` 재시도, `openSafeUrl`, `FeedbackContext`의 `confirm`/`toast`, `scrollBodyRef.current.scrollTo`를 호출합니다.
- `[ScrapItem.jsx]` — `ScrapContext`의 `updateScrap`, `togglePin`, `saveUserNote`, `deleteScrap`으로 Firestore 문서를 갱신·삭제하고, 미분석 지연 분석/실패 재시도 시 `[gemini.js:ingestScrap]`과 `updateAiQuota`를 호출하며, `openSafeUrl`과 `FeedbackContext`의 `confirm`/`toast`를 사용합니다.
- `[SmartSummaryView.jsx]` — `ScrapContext`의 `toggleCheckedItem`, `resetCheckedItems`를 통해 Firestore `checkedItems`를 갱신하고, `openSafeUrl`로 YouTube 타임스탬프 링크를 새 탭에서 엽니다.
- `[ScrapList.jsx]` — `localStorage`(`oms_desktop_list_width`) 읽기/쓰기, `window` `resize` 및 포인터 드래그(`pointermove`/`pointerup`/`pointercancel`/`blur`) 리스너, `document` `keydown`, `ResizeObserver`, 태그 바 `wheel` 이벤트, `document.body.style`(`cursor`/`userSelect`) 변이, `window.scrollTo`/`scrollIntoView` 호출을 수행합니다.
- `[AskArchiveModal.jsx]` — `[gemini.js:askMyScraps]`, `refreshAiQuota` 및 `updateAiQuota`를 호출하고 `document` `keydown`(`Escape`) 리스너 등록 및 메시지 영역 자동 스크롤(`scrollIntoView`)을 수행합니다.
- `[RediscoverBanner.jsx]` — `localStorage`(`oms_rediscover_dismissed`)에 일일 닫기 날짜를 저장합니다.
- `[QuickToolsModal.jsx]` — `navigator.clipboard.writeText`, `document` `keydown`(`Escape`) 리스너, `bookmarkletRef.current.setAttribute("href", ...)` DOM 직접 변이, `useTranslation().setLanguage` 호출, `onOpenLegal` 및 `FeedbackContext.toast`를 수행합니다.
- `[ProfileModal.jsx]` — `document` `keydown`(`Escape`)·`visibilitychange` 및 `window` `focus` 리스너, `dialogRef.current.scrollTo`(계정 삭제 패널 펼침/상태 변화 시 자동 스크롤), `[profileImage.js:compressProfileImage]`(Blob URL/Canvas 이미지 압축), `[AuthContext.jsx:updateUserProfile]`·`logout`·`refreshAiQuota`·`deleteAccount`(`AbortSignal` 전달) 및 `onOpenLegal`·`onOpenAdmin` 호출을 수행합니다.
- `[AdminPage.jsx]` — `[admin.js]`(`fetchAdminPolicy`, `updateAdminPolicy`, `resetAdminPolicy`, `parseBlockedDomainsText`, `fetchAdminUsers`, `fetchAdminUserDetail`, `updateAdminUserPlan`, `resetAdminUserUsage`), `[AuthContext.jsx]`(`logout`, `refreshAiQuota`), `[useTranslation.js]`(`setLanguage`)를 호출합니다.
- `[LegalModal.jsx]` — `document` `keydown`(`Escape`) 리스너 등록 및 `useTranslation().setLanguage` 호출을 수행합니다.

## Verification
- Run: `npm run lint`
