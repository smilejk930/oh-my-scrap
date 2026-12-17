# Firebase (`src/firebase`)

## Overview
Vite 환경 변수로부터 Firebase 애플리케이션 인스턴스를 초기화하고, Firebase Authentication, Google OAuth, Cloud Firestore의 싱글턴 핸들을 내보냅니다.

## Interface
- `[firebase.js:auth]` — 웹에서는 `getAuth(app)`, 앱(Capacitor)에서는 `initializeAuth`와 `browserLocalPersistence`로 생성하는 Firebase Authentication 인스턴스입니다(iOS WebView의 IndexedDB 잠금으로 로그인 복원이 멈추는 문제 예방).
- `[firebase.js:googleProvider]` — `new GoogleAuthProvider()`를 통해 생성되어 내보내지는 `GoogleAuthProvider` 인스턴스입니다.
- `[firebase.js:db]` — `initializeFirestore` 기반 IndexedDB 영속 로컬 캐시(`persistentLocalCache` 다중 탭/단일 탭 매니저 + `experimentalAutoDetectLongPolling: true`, 미지원 환경 시 `memoryLocalCache` → `getFirestore` 순 폴백)를 통해 생성되어 내보내지는 Cloud Firestore 인스턴스입니다.

## Invariants
- `[firebase.js:db]` — Firestore를 열기 전에 `[localUserData.js:prepareLocalCache]`를 기다려(top-level `await`) 이전 사용자의 캐시를 지웁니다. 4초 안에 지우지 못하면 이번 페이지는 `memoryLocalCache`로 동작하고 다음 실행에서 다시 지웁니다. 사용자 데이터가 있을 수 있을 때만 인증 상태 복원을 기다립니다.
- `[firebase.js]` — 삭제할 IndexedDB 이름(`firestore/[DEFAULT]/<projectId>/main`)은 Firestore SDK 내부 규칙입니다. 앱 이름이나 데이터베이스 ID를 바꾸거나 SDK를 올릴 때 이름이 같은지 확인합니다.

- `[firebase.js]` — 개발 모드에서 `VITE_USE_FIREBASE_EMULATORS=true`일 때만 로컬 Auth(`127.0.0.1:9099`)·Firestore(`127.0.0.1:8080`) 에뮬레이터에 연결합니다(`npm run e2e` 전용). 프로덕션 빌드에는 이 분기가 포함되지 않습니다.

## Side Effects
- `[firebase.js:firebaseConfig]` — 모듈 평가 시점에 Vite 환경 변수(`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`)를 읽습니다.
- `[firebase.js:app]` — 모듈 로드 시점에 `initializeApp(firebaseConfig)`을 호출합니다.
- `[firebase.js:auth]` — 모듈 로드 시점에 `getAuth(app)`(앱에서는 `initializeAuth`)을 호출합니다.
- `[firebase.js:googleProvider]` — 모듈 로드 시점에 `GoogleAuthProvider` 인스턴스를 생성합니다.
- `[firebase.js:db]` — 모듈 로드 시점에 IndexedDB 영속 캐시 구성을 포함한 Firestore 초기화를 시도합니다.
- `[firebase.js]` — `[localUserData.js:watchSessionEnd]`를 등록해 다른 탭이 로그아웃하면 `terminate(db)`로 DB를 닫습니다.

## Verification
- Run: `npm run lint`
