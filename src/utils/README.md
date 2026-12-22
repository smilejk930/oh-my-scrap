# Utilities (`src/utils`)

## Overview
클라이언트 측에서 공통으로 사용하는 유틸리티 함수를 제공합니다. 프로필 이미지 검증·256×256 정사각형 압축 유틸리티(`profileImage.js`), 스크린샷 멀티모달 분석용 이미지 및 Firestore 썸네일 Data URL 압축 유틸리티(`scrapImage.js`), 다국어·공백/구분자·한글 초성 무시 검색, 관련성 점수화, 하이라이트·스니펫 추출 유틸리티(`scrapSearch.js`), 순수 React 렌더링용 마크다운·GFM 표 파서(`markdown.js`), 관리자 지표 RFC 4180 CSV/JSON 내보내기 유틸리티(`metricsExport.js`), 웹/네이티브 외부 링크 오픈 추상화(`externalLink.js`), 앱에서는 Capacitor Clipboard 플러그인·웹에서는 `navigator.clipboard`를 쓰는 클립보드 추상화(`clipboard.js`), 그리고 비동기 스크랩 상태 판별 유틸리티(`scrapStatus.js`)를 포함합니다.

## Interface
- `[useScrollTopOnChange.js:useScrollTopOnChange]` — `(viewKey, containerRef = null)`: `viewKey`가 바뀌면 지정한 스크롤 영역(없으면 페이지)을 맨 위로 되돌리는 훅입니다.
- `[scrapThumbnail.js:getScrapThumbnailSrc]` — 스크랩 썸네일의 표시 주소를 반환합니다. 값이 없거나 예전에 저장된 Google 파비콘 주소이면 `/placeholder.svg`를 반환해 Google로 요청하지 않습니다.
- `[scrapThumbnail.js:hasScrapThumbnail]` — 자리표시 이미지가 아닌 실제 썸네일이 있는지 확인합니다.
- `[clipboard.js:readClipboardText]` / `[clipboard.js:writeClipboardText]` — 앱(Capacitor)에서는 `@capacitor/clipboard`로, 웹에서는 `navigator.clipboard`로 텍스트를 읽고 씁니다(Android WebView에서 `readText()`가 막히는 문제 회피).
- `[externalLink.js:sanitizeHttpUrl]` / `[externalLink.js:isNativePlatform]` / `[externalLink.js:getPublicOrigin]`(앱에서도 공유 링크에 실제 웹 주소 사용) / `[externalLink.js:registerExternalUrlOpener]` / `[externalLink.js:openExternalUrl]` — `http:`/`https:` 스킴 검증, Capacitor 네이티브 환경 감지, 커스텀 외부 링크 오프너 등록, 네이티브 Browser 플러그인 또는 웹 새 탭(`noopener,noreferrer`) 폴백 열기를 제공합니다.
- `[requestError.js:getRequestErrorKey]` — 오류를 연결 실패·시간 초과·읽을 내용 없음·화면별 기본 문구의 번역 키로 바꿉니다.
- `[feedbackMail.js:buildFeedbackMailto]` — 문의 메일(`SUPPORT_EMAIL`)의 `mailto:` 주소를 만듭니다.
- `[scrapStatus.js:getScrapTimestampMs]` / `[scrapStatus.js:getScrapStatusFlags]` — Firestore Timestamp/Date/ms 변환 및 `ready`(`isReady`)/`pending`/`processing`/`failed`·2분 초과 정체(`isStalePending`) 플래그를 계산합니다.
- `[profileImage.js:PROFILE_IMAGE_SIZE]` — 압축된 프로필 아바타 한 변 크기(`256`px)입니다.
- `[profileImage.js:PROFILE_IMAGE_MAX_INPUT_BYTES]` — 업로드 허용 원본 이미지 최대 바이트(`10 * 1024 * 1024`, 10MB)입니다.
- `[profileImage.js:PROFILE_IMAGE_MAX_DATA_URL_LENGTH]` — Firestore `users/{uid}` 규칙과 동기화된 Data URL 최대 길이(`150000`자)입니다.
- `[profileImage.js:PROFILE_DISPLAY_NAME_MAX_LENGTH]` — Firestore `users/{uid}` 규칙과 동기화된 표시 이름 최대 길이(`50`자)입니다.
- `[profileImage.js:isValidProfilePhotoDataUrl]` — `(value) => boolean`: 허용된 래스터 이미지(`webp`/`jpeg`/`png`) base64 Data URL 형식과 길이(`24..150000`)를 검증합니다.
- `[profileImage.js:compressProfileImage]` — `(file) => Promise<string>`: 이미지 파일을 중앙 `1:1` 정사각형으로 크롭하고 `256×256` WebP(미지원·용량 초과 시 JPEG 폴백) Data URL로 압축합니다.
- `[scrapImage.js:processScrapImage]` — `(file) => Promise<{ analysisImage: { mimeType, data }, thumbnailDataUrl, width, height, fileName }>`: 최대 15MB 입력 이미지를 비율 유지(최대 1280×1920, base64 1,400,000자 이하)로 AI 분석용 압축하고, 동시에 480px 이하·90,000자 이하 썸네일 Data URL을 생성합니다.
- `[scrapImage.js:extractImageFileFromClipboardData]` / `[scrapImage.js:getScrapImageErrorMessage]` — 붙여넣기에서 이미지 파일을 꺼내고, 압축 오류를 화면 문구로 바꿉니다.
- `[scrapSearch.js:normalizeSearchText]` — `(str) => string`: NFKC 정규화·소문자 변환·라틴 발음 구별 기호 제거·일본어 가타카나→히라가나 변환을 수행합니다(한글 음절 및 일본어 탁점/반탁점은 보존).
- `[scrapSearch.js:toCompactText]` / `[scrapSearch.js:toLooseText]` — 공백·제로 너비 문자를 제거한 compact 문자열과 일반 연결 구분자(`-`, `_`, `.`, `/` 등, `C++`/`C#`/`R&D` 기호 제외)까지 제거한 loose 문자열을 반환합니다.
- `[scrapSearch.js:getSearchableUrlText]` — `(rawUrl) => string`: 프로토콜(`http://`, `https://`)과 선행 `www.`를 제거하고 경로·쿼리를 안전하게 디코딩한 URL 검색 문자열을 생성합니다.
- `[scrapSearch.js:findChosungMatchIndex]` — `(haystack, needle, startIndex = 0) => number`: 한글 초성(단독 및 음절 혼합) 부분 문자열 일치 인덱스를 탐색합니다.
- `[scrapSearch.js:parseSearchQuery]` — `(rawQuery) => object | null`: 다중 토큰(AND), 큰따옴표 구문(`"..."`), 제외어(`-term`, `-"..."`, `-#tag`), `#태그` 접두어, 붙여넣은 `http(s)` URL 및 인접 공백 통합 구문(`fullPhraseTerm`)을 파싱합니다.
- `[scrapSearch.js:buildScrapSearchEntry]` — `(scrap) => object`: `title`, `originalTitle`, `tags`, `userNote`(`stripMarkdownToPlainText`로 마크다운 기호 제거), `fullSummary`, `url` 6개 필드의 정규화 인덱스를 생성합니다.
- `[scrapSearch.js:matchScrapSearch]` — `(entry, parsedQuery) => { score: number } | null`: 제외어·태그·텍스트/구문 일치를 평가하고 필드 가중치·연속 구문 보너스·일치 티어 기반 관련성 점수를 반환합니다.
- `[scrapSearch.js:findHighlightRanges]` / `[scrapSearch.js:splitHighlightSegments]` / `[scrapSearch.js:hasSearchMatchInText]` / `[scrapSearch.js:extractMatchSnippet]` — 이모지 서로게이트 페어 및 NFKC 확장 문자에서도 UTF-16 오프셋을 보존해 일치 구간을 분할하고 비제목 필드 스니펫(`userNote`는 마크다운 표·서식을 제거한 평문)을 추출합니다.
- `[ragRetriever.js:selectAdaptiveAskContext]` — `scrapSearch.js`의 정규화·초성·CJK 바이그램을 재사용해 IDF·필드 가중치·길이 보정·최신성/핀 가산 및 `spaceId` 필터 기반 120건/38,000자 적응형 컨텍스트 패킹(상위 1~20건 요약 1,000자·메모 300자)을 수행합니다.
- `[scrapChatPrompts.js]` / `[scrapChatSession.js]` — `suggestedPrompts` 우선 및 6종 도메인 폴백 1클릭 칩 카탈로그와 서버 대화 기록의 화면용 사본(20개 스크랩 LRU)과 병합 함수를 제공합니다.
- `[curatorName.js:resolveCuratorName]` / `[curatorName.js:isEmailAsName]` — 공개 공유에 쓸 이름을 이메일 대체 없이 결정하고, 이름이 이메일과 같은지(공개 문서의 50자 절단 고려) 판별합니다.
- `[spaceMeta.js]` / `[spaceSynthesizePresets.js]` / `[sharedSpaceSnapshot.js]` — 공간 아이콘/색상 테마(`MAX_SPACES = 30`), 5종 종합 프리셋 및 `contentType` 기반 자동 추천, 22자 무편향 Base62 ID 생성·이미지/메모 기본 제외 소유자 식별 정보가 없는 공개 스냅샷 빌더(`MAX_SHARED_ITEMS = 50`, `MAX_SHARED_ARTIFACTS = 5`, `MAX_SHARED_NOTE_LENGTH = 1500` 기반 줄 경계 안전 메모 절단)를 제공합니다.
- `[citations.js:expandGroupedCitations]` / `[citations.js:replaceCitations]` / `[citations.js:splitCitations]` — 인사이트 본문의 출처 표기(`[Source N]`, `[Source 1, 3]`, `[ID:...]`, `[ID:a, b]`, `[Source 1 | ID:a]`)를 해석합니다. 저장 형식은 `[Source N]` 그대로이고 화면과 마크다운 복사에서만 사용자 언어의 "출처 N"으로 바꿉니다. `sharedSpaceSnapshot.js`는 이를 이용해 공개 본문의 스크랩 ID를 제거합니다.
- `[citations.js:stripInlineScrapIds]` — 보관함 질문 답변에 섞인 `[ID:a, b]` 같은 내부 ID 표기를 지우고 `{ text, ids }`를 반환합니다. 서버가 먼저 거르므로(`workers/scrape-proxy/src/scrapIds.js`) 앱에서는 한 번 더 확인하는 역할입니다.
- `[markdown.js:parseMarkdownBlocks]` / `[markdown.js:hasMarkdownTable]` / `[markdown.js:tokenizeInlineMarkdown]` / `[markdown.js:splitTableCells]` / `[markdown.js:isTableSeparatorLine]` / `[markdown.js:parseTableAlignments]` / `[markdown.js:stripMarkdownToPlainText]` / `[markdown.js:truncateMarkdownSafely]` — 채팅 버블(`ScrapChatPanel`, `AskArchiveModal`)·개인 메모(`ScrapItem`, `ScrapDetailPane`, `PublicSpacePage`)·공간 아티팩트(`SpaceArtifactView`)가 공용으로 사용하는 순수 마크다운 블록 파서, GFM 표(양 끝 `|` 생략·열 정렬·`\|` 이스케이프·행 열 수 정규화 지원) 감지기, 인라인 토큰 분리기(`<br>`, `` `code` ``, `**bold**`, `~~del~~`, `*em*`), 평문 변환기(`stripMarkdownToPlainText`), 그리고 줄 경계 및 표/코드펜스 안전 절단기(`truncateMarkdownSafely`)를 제공합니다.
- `[metricsExport.js:escapeCsvCell]` / `[metricsExport.js:buildMetricsCsv]` / `[metricsExport.js:buildMetricsJson]` / `[metricsExport.js:getMetricsExportFilename]` / `[metricsExport.js:triggerTextDownload]` — 관리자 지표 데이터를 UTF-8 BOM + CRLF + RFC 4180 + 수식 인젝션 방어(`=+-@\t\r` 앞 `'` 접두) 다중 섹션 CSV(`[Overview]`, `[Activation]`, `[AiUsage]`, `[Series]`, `[Features]`, `[Cohorts]`, `[PeriodActive]`) 및 JSON으로 직렬화·다운로드합니다.

## Invariants
- `[profileImage.js:compressProfileImage]` — `image/svg+xml` 및 비이미지 MIME 타입과 10MB 초과 파일은 거부하며(`INVALID_TYPE` / `FILE_TOO_LARGE`), 압축 결과는 항상 `isValidProfilePhotoDataUrl`을 통과해야 반환됩니다(`COMPRESS_FAILED`).
- `[scrapImage.js:processScrapImage]` — `image/svg+xml` 및 비이미지 MIME 타입과 15MB 초과 파일은 거부하며(`INVALID_TYPE` / `FILE_TOO_LARGE`), 썸네일 Data URL은 `90,000`자 이하(`[firestore.rules:/scraps/{scrapId}]` 150,000자 제한 이내)로 보장합니다.
- `[profileImage.js:isValidProfilePhotoDataUrl]` — 길이 상한(`150000`) 및 허용 포맷(`webp`, `jpeg`, `png`)은 `[firestore.rules:/users/{userId}]`의 `isValidUserFields`와 반드시 일치해야 합니다.
- `[scrapSearch.js:parseSearchQuery]` — 불완전한 단독 접두어(`"-"`, `"#"`)나 공백/구분자만 남은 입력은 `null`을 반환해 입력 도중 빈 결과 깜박임을 방지합니다.
- `[scrapSearch.js:matchScrapSearch]` — 다중 토큰 쿼리 내 1글자 영숫자(`a-z`, `0-9`)는 단어 시작 경계(`(?:^|[^a-z0-9])`)에서만 일치시켜 오탐을 방지합니다.
- `[scrapSearch.js:findHighlightRanges]` — UTF-16 클러스터 매핑을 통해 원문 슬라이싱 시 서로게이트 페어나 결합 문자가 손상되지 않으며, 텀당 최대 20개 일치 구간으로 제한합니다.
- `[markdown.js:parseMarkdownBlocks]` / `[markdown.js:tokenizeInlineMarkdown]` / `[markdown.js:truncateMarkdownSafely]` — Raw HTML 태그(`dangerouslySetInnerHTML`)를 허용하지 않으며(셀 내 `<br>`만 안전한 React 줄바꿈 토큰으로 변환), 양 끝 `|`가 생략된 GFM 표(`열1 | 열2` + `---|---`)도 구분선 판별을 통해 정상 파싱하고 단독 `---` 수평선 및 `2 * 3 * 4` 곱셈 표현식은 오탐하지 않습니다. `truncateMarkdownSafely`는 반환 길이를 `maxLength` 이하로 보장하며 미완성 표 헤더/구분선과 닫히지 않은 코드 펜스를 제거합니다. 목록 블록의 `items`는 `{ text, children }`이며, 앞 항목보다 2칸 이상 들여쓴 항목은 `children`의 하위 목록이 됩니다(최대 4단계).

## Side Effects
- `[externalLink.js:openExternalUrl]` — Capacitor `Browser.open` 또는 `window.open`을 통해 검증된 외부 URL을 한 번만 엽니다. `noopener`를 쓰면 `window.open`은 성공해도 `null`을 반환하므로 반환값으로 재시도하지 않습니다.
- `[profileImage.js:compressProfileImage]` / `[scrapImage.js:processScrapImage]` — `URL.createObjectURL` / `URL.revokeObjectURL`로 임시 Blob URL을 생성·해제하고, 오프스크린 `<canvas>` 및 `Image` 객체를 사용해 이미지를 디코딩·리사이즈합니다.

## Verification
- Run: `npm run lint`
- Unit test: `npm test` (`tests/scrap-status.test.js` 및 `tests/telemetry-export.test.js` #10 `metricsExport.js` 회귀 테스트 포함)
