# Native (`src/native`)

## Overview
Capacitor 앱에서만 쓰는 연결 코드입니다. `backButton.js`를 제외한 모듈은 `isNativePlatform()`일 때만 동적 `import()`로 불러오므로 웹 첫 화면 번들에 포함되지 않습니다.

Android와 iOS가 함께 쓰며, iOS는 아직 출시 전입니다. iOS에서 남은 작업은 [../../ios/README.md](../../ios/README.md)를 참고하세요.

## Interface
- `[index.js:initNativeApp]` — 외부 링크를 앱 내 브라우저로 열도록 등록하고 Android 뒤로가기 이벤트를 연결합니다.
- `[backButton.js:handleBack]` — 열린 화면 하나를 닫거나 홈으로 이동하고 `true`를, 닫을 것이 없으면 `false`를 반환합니다.
- `[backButton.js:hasOpenOverlay]` — 뒤로가기로 닫아야 하는 창이 열려 있는지 확인합니다.
- `[backButton.js:pushBackHandler]` — 오버레이가 아닌 상태(펼친 카드, 선택한 상세)를 뒤로가기로 닫도록 등록하고 해제 함수를 반환합니다.
- `[nativeAuth.js:getNativeGoogleCredential]` — 휴대폰의 Google 계정 선택 창으로 Firebase JS SDK용 자격 증명을 얻습니다.
- `[nativeAuth.js:clearNativeGoogleSession]` — 로그아웃 시 저장된 Google 계정 선택을 지웁니다.
- `[appUpdate.js:subscribeRequiredUpdate]` — 앱을 열 때와 다시 돌아올 때 Worker `/health`의 최소 버전을 확인하고, 업데이트가 필요하면 주소를, 아니면 빈 문자열을 전달합니다.
- `[appUpdate.js:subscribeAvailableUpdate]` — 같은 시점에 Google Play In-App Update API 또는 App Store 조회(`@capawesome/capacitor-app-update`)로 이 사용자가 받을 수 있는 새 버전이 있는지 확인해 알립니다. 안내에 답한 지 3일(`oms_update_prompted_at`)이 지나지 않았으면 알리지 않습니다.
- `[appUpdate.js:canShowUpdatePrompt]` / `[appUpdate.js:markUpdatePrompted]` / `[appUpdate.js:openAppStore]` — 안내를 보여줘도 되는지 확인, 답한 시각 기록, 이 앱의 스토어(Play 스토어, App Store) 페이지 열기입니다.
- `[appUpdate.js:getUpdateTextKeys]` — 플랫폼의 스토어 이름에 맞는 안내 문구의 번역 키를 반환합니다.
- `[appStore.js:IOS_APP_STORE_ID]` — App Store의 앱 ID입니다. 비어 있으면(출시 전) iOS에서 새 버전을 확인하지 않습니다.
- `[appUpdate.js:openUpdatePage]` — 업데이트 주소를 운영체제에 넘겨 스토어 앱 등에서 엽니다.
- `[shareIntent.js:subscribeNativeShare]` — 공유 시트로 받은 제목·텍스트·이미지를 전달합니다. Android는 공유하면 앱이 바로 열리고, iOS는 공유 확장이 보관한 내용을 앱을 열 때 받습니다.

## Invariants
- `[backButton.js:handleBack]` — 순서는 오버레이(`Escape` 전달) → 등록된 처리기 → 홈이 아닌 경로 → 앱 최소화입니다. 새 오버레이를 추가하면 `Escape`로 닫히게 하고 `ESCAPABLE_SELECTOR`에 포함되는지 확인합니다. 여러 겹이 열릴 수 있으면 위쪽 화면이 `Escape`를 캡처 단계에서 처리하고 `stopPropagation()`을 호출해야 하나만 닫힙니다.
- `[nativeAuth.js]` — 로그인 세션은 Firebase JS SDK 한 곳에서만 관리합니다(`skipNativeAuth: true`). 취소는 웹과 같은 `auth/popup-closed-by-user`로 바꿔 던집니다.
- `[shareIntent.js]` — 공유 내용은 네이티브에 한 건만 보관되며 `consumePending`으로 한 번만 읽습니다.

- `[appUpdate.js]` — 확인에 실패하면 앱을 막지 않습니다(오프라인 사용 유지). 이 기능이 없는 1.0.6 이하 버전에는 안내가 표시되지 않습니다. 새 버전 안내(선택)는 1.0.28부터 있으며, Play에서 설치한 앱에만 나옵니다(App Distribution 설치본은 Play가 확인을 거절).

## Verification
- Run: `npm run lint`, `npm test`
