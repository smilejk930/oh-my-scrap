# iOS 앱 (`ios`)

`dist/` 웹 빌드를 담아 실행하는 Capacitor 9 프로젝트입니다. 화면과 기능은 `src/`에서 고치고, 여기에는 iOS 전용 설정만 둡니다.

**현재는 시뮬레이터 확인 단계입니다.** 아직 기기에서 쓸 수 있는 앱이 아닙니다.

## 준비물
- 파일 복사(`ios:sync`): Node.js 24 이상. Windows와 리눅스에서도 됩니다.
- `ios/App/App/GoogleService-Info.plist` — Firebase에 등록된 iOS 앱의 설정입니다. `npx firebase-tools apps:sdkconfig IOS --out ios/App/App/GoogleService-Info.plist`로 받으며 Git에는 올리지 않습니다. **이 파일이 없으면 빌드는 되지만 앱이 켜지다가 종료될 수 있습니다.**
- 컴파일: Xcode 27 이상이 있는 macOS. Mac이 없으면 GitHub Actions를 사용합니다.

## 실행

```powershell
npm run ios:sync                                  # 웹 빌드 후 ios/로 복사
gh workflow run ios-build.yml --ref <브랜치>      # GitHub의 macOS 러너에서 빌드와 실행 확인
gh run watch                                      # 진행 상황 보기
gh run download -n ios-launch                     # 시뮬레이터 화면 받기
```

- `.github/workflows/ios-build.yml`은 직접 실행할 때만 동작합니다. 서명 없이 빌드해 시뮬레이터에서 켜고, 40초 뒤에도 실행 중인지 확인한 다음 화면을 저장합니다.
- 앱 설정은 GitHub Secrets `IOS_WEB_ENV`(`.env`의 `VITE_*` 줄만)와 `IOS_GOOGLE_SERVICE_INFO_BASE64`(plist를 base64로 인코딩)에서 읽습니다. 없으면 빌드만 확인합니다. 저장소가 공개이므로 로그와 화면 파일은 다른 사람도 볼 수 있습니다. 로그인한 화면을 캡처하거나 비공개 키를 이 Secrets에 넣지 않습니다.
- 워크플로는 외부인이 실행할 수 없도록 `workflow_dispatch`만 쓰고(`pull_request` 추가 금지), 외부 액션은 커밋 해시로 고정합니다.

## 남은 작업
- 로그인 — Google 로그인은 연결했지만 실제 계정으로는 확인하지 않았습니다. App Store 심사 지침 4.8에 맞는 다른 로그인 방법(Apple 로그인 등)도 검토해야 합니다.
- 공유 받기 — `ShareIntent`는 Android 전용입니다. iOS는 Share Extension을 따로 만들어야 합니다.
- App Check — Firebase 콘솔에 App Attest를 등록하고 앱에 App Attest 권한을 추가해야 합니다(Apple 팀 ID 필요). 그 전에는 확인되지 않은 요청으로 집계되므로 Worker `APP_CHECK_MODE`를 `enforce`로 바꾸면 iOS 앱이 막힙니다.
- 업데이트 안내 — `src/native/appUpdate.js`는 Google Play 기준이라 iOS용 처리가 필요합니다.
- 아이콘과 시작 화면 — 지금은 Capacitor 기본 이미지입니다.
- 배포 — Apple Developer Program 가입, 서명, TestFlight 업로드가 필요합니다.

## 구성과 불변식
- 번들 ID는 `app.ohmyscrap`이고 최소 버전은 iOS 16입니다.
- WebView 주소는 `capacitor://app.ohmyscrap.app`입니다(iOS는 `https`를 쓸 수 없음). Worker의 `ALLOWED_ORIGINS`와 `NATIVE_APP_ORIGINS`에 같은 값이 있어야 하며, 출시 후 바꾸면 사용자의 로그인과 로컬 데이터가 초기화됩니다.
- Google 로그인이 앱으로 돌아오는 URL 스킴은 저장소에 적지 않습니다. Xcode의 `Add Firebase config` 단계가 `GoogleService-Info.plist`의 `REVERSED_CLIENT_ID`를 읽어 앱에 넣습니다. 스킴이 없으면 로그인 버튼을 누를 때 앱이 종료됩니다.
- 네이티브 의존성은 Swift Package Manager로 관리합니다. `CapApp-SPM/Package.swift`는 `cap sync`가 만드는 파일이므로 직접 고치지 않습니다.
- Google 로그인 SDK는 `capacitor.config.json`의 `experimental.ios.spm.packageTraits`로 포함됩니다. 이 설정에는 `swiftToolsVersion` 6.1 이상이 필요합니다.
- `@capacitor-firebase/app-check`는 폴더 이름이 Google 로그인 SDK가 쓰는 `google/app-check`와 겹쳐 패키지를 불러오지 못하므로, `packageOptions`의 `symlink`로 다른 이름을 씁니다. 링크는 절대 경로라 Git에서 제외하며, 새로 내려받은 뒤에는 `ios:sync`를 먼저 실행해야 합니다.
- 서명 파일(`*.p8`, `*.p12`, `*.mobileprovision`)은 Git에 올리지 않습니다.
