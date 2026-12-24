# Android 앱 (`android`)

`dist/` 웹 빌드를 담아 실행하는 Capacitor 9 프로젝트입니다. 화면과 기능은 `src/`에서 고치고, 여기에는 Android 전용 설정과 공유 수신 플러그인만 둡니다.

## 준비물
- Node.js 24 이상(Capacitor CLI 요구), JDK 21, Android Studio(Android SDK 37)
- `android/app/google-services.json` — Firebase 콘솔에서 패키지 이름 `app.ohmyscrap`으로 Android 앱을 등록하고 받습니다. Git에는 올리지 않습니다. **이 파일이 없으면 빌드는 되지만 Google 로그인이 동작하지 않습니다.**
- Firebase 콘솔의 Android 앱에 서명 키 SHA-1 등록 — 디버그 키, 업로드 키, Play 앱 서명 키를 각각 등록해야 합니다. 빠지면 `[16] Account reauth failed` 오류로 로그인이 실패합니다.

## 실행

```powershell
npm run android:sync   # 웹 빌드 후 android/로 복사
npm run android:open   # Android Studio에서 열기
```

웹 코드를 고치면 `android:sync`를 다시 실행해야 앱에 반영됩니다.

## 테스터에게 배포

`/ship-deploy -fpa` 또는 `node scripts/deploy.mjs --bump-android` → 커밋 → `main`에서 `node scripts/deploy.mjs --android`로 APK를 빌드해 Firebase App Distribution에 올립니다. 휴대폰에서 확인한 뒤 `/ship-deploy -fpg` 또는 `node scripts/deploy.mjs --play`로 같은 버전의 AAB를 Google Play 내부 테스트 트랙에 올립니다. `ship-deploy -g`는 이어서 비공개 테스트 트랙도 같은 버전으로 교체합니다. 준비물과 동작은 [scripts/README.md](../scripts/README.md)를 참고하세요.

## Google Play 업로드용 번들

```powershell
npm run android:bundle              # android/app/build/outputs/bundle/release/app-release.aab
npm run android:bundle -- --upload  # 만든 뒤 Google Play 내부 테스트 트랙에 올리기
npm run android:promote             # 내부 테스트의 최신 버전을 운영에 출시 (--rollout 20 으로 단계적 출시)
npm run android:promote -- --to alpha # 내부 테스트의 최신 버전으로 비공개 테스트 교체 (ship-deploy -g 에 포함)
```

- 보통은 `deploy.mjs --play`가 만들고 올리므로 `android:bundle`은 번들 파일만 필요할 때 씁니다. 한 번 올린 `versionCode`는 다시 쓸 수 없습니다.
- 자동 업로드에는 서비스 계정 키 `~/.config/oh-my-scrap/play-service-account.json`이 필요합니다. Google Cloud에서 서비스 계정을 만들어 JSON 키를 받고, Play Console **사용자 및 권한**에서 그 서비스 계정 이메일을 초대해 이 앱의 출시 권한을 주면 됩니다. 키가 없으면 `npm run android:bundle`로 AAB만 만들어 Play Console에 직접 올립니다.
- 업로드 키는 저장소 밖 `~/.config/oh-my-scrap/`의 `upload-keystore.jks`와 `keystore.properties`(`storeFile`, `storePassword`, `keyAlias`)입니다. Git에 올리지 말고 따로 백업하세요. 키가 없으면 release 빌드는 서명되지 않습니다.
- Play에서 설치한 앱은 Google의 앱 서명 키로 다시 서명됩니다. Play Console에 표시되는 그 키의 SHA-1도 Firebase에 등록해야 Google 로그인이 됩니다.
- App Distribution으로 받은 앱은 서명이 달라 Play 버전으로 업데이트되지 않습니다. 먼저 삭제해야 합니다.

## 구성과 불변식
- 패키지 이름은 `app.ohmyscrap`입니다. Google Play에 한 번 올리면 바꿀 수 없습니다.
- WebView 주소는 `https://app.ohmyscrap.app`(`capacitor.config.json`의 `server.hostname`)입니다. 실제 접속하는 사이트가 아니며, Worker의 `ALLOWED_ORIGINS`에 같은 값이 있어야 합니다. 출시 후 바꾸면 사용자의 로그인과 로컬 데이터가 초기화됩니다.
- `ShareIntentPlugin.java`는 `ACTION_SEND`(텍스트·이미지 1장, 15MB 이하)를 받아 `src/native/shareIntent.js`로 전달합니다. `content://` 주소만 받고 이 앱의 파일 주소는 거부합니다.
- `@capacitor-firebase/app-check`가 Play Integrity로 공식 앱인지 확인합니다. Firebase 콘솔 App Check에 앱과 서명 키 SHA-256을 등록해야 토큰이 발급됩니다. 기본 설정에서는 Google Play가 아닌 App Distribution으로 설치한 앱은 확인되지 않습니다.
- `allowBackup="false"`로 로그인 정보가 Google 백업에 복사되지 않게 합니다.
- Google 로그인 SDK는 `variables.gradle`의 `rgcfaIncludeGoogle = true`로 포함됩니다.
- 테스터용(debug) 빌드는 `app/src/debug/res`에서 이름을 `Test OhMyScrap`, 아이콘 배경을 노란색으로 바꿔 웹앱(PWA)과 구분합니다. Google Play용(release) 빌드는 `OhMyScrap` 그대로입니다. 패키지 이름은 같으므로 두 빌드를 한 휴대폰에 함께 설치할 수는 없습니다.
- `targetSdkVersion`을 올릴 때는 뒤로가기와 화면 여백을 실기기에서 다시 확인합니다.
