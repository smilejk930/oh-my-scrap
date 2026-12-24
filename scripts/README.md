# scripts

로컬 개발·Git 워크트리 운영·운영 배포를 돕는 유틸리티 스크립트 디렉터리입니다.

## `dev.mjs`

모든 Git 워크트리에서 동일한 명령으로 누락된 환경 파일·의존성을 점검한 뒤 로컬 개발 서버(Vite 및 선택적 Cloudflare Workers)를 실행하는 가벼운 런처입니다.

### 기본 사용법

```powershell
# 프론트엔드 개발 서버 실행 (누락된 .env / node_modules 자동 점검)
npm run dev

# 프론트엔드 + 로컬 Worker 동시 실행 (VITE_SCRAPE_PROXY_URL 자동 연결)
npm run dev:all

# 현재 워크트리 상태 진단 및 실행 예정 명령 미리보기
node scripts/dev.mjs --dry-run

# 포트 명시 후 로컬 풀스택 실행
node scripts/dev.mjs --with-worker --port 5173
```

### npm 단축 명령 (`package.json`)

| 명령 | 설명 |
| --- | --- |
| `npm run dev` | `scripts/dev.mjs` 실행 (프론트엔드 Vite 단독 실행 + 워크트리 환경 점검) |
| `npm run dev:all` | 프론트엔드(Vite) + 로컬 Worker(`wrangler dev`) 동시 실행 |
| `npm run dev:vite` | 사전 점검 없이 기본 `vite` 직접 실행 |

### 주요 옵션

| 옵션 | 설명 |
| --- | --- |
| `-w`, `--with-worker` | Vite와 로컬 Worker(`workers/scrape-proxy`) 동시 실행 (`VITE_SCRAPE_PROXY_URL` 자동 주입) |
| `--port <포트>` | Vite 개발 서버 포트 지정 (기본값: `5173`) |
| `--worker-port <포트>` | 로컬 Worker 포트 지정 (기본값: `8787`) |
| `--host [호스트]` | Vite `--host` 옵션 전달 (값 생략 시 `0.0.0.0` 바인딩) |
| `--open` | Vite 시작 시 브라우저 자동 열기 |
| `--no-install` | `node_modules` 누락 시 자동 `npm install` 대신 안내 오류로 중단 |
| `--no-copy-env` | 링크된 워크트리에서 메인 워크트리의 `.env`/`.dev.vars` 자동 복사 안 함 |
| `-n`, `--dry-run` | 파일 복사·설치·서버 실행 없이 상태 진단과 예정 명령만 출력 |
| `-h`, `--help` | 도움말 출력 |

### 자동 복구 및 참고 사항

1. **링크된 워크트리 환경 파일 복구**: `.env`(및 `--with-worker` 시 `workers/scrape-proxy/.dev.vars`)가 없으면 메인 워크트리에서 자동 복사합니다.
2. **의존성 자동 동기화**: 루트(`node_modules/vite` 및 `package.json`·`package-lock.json` 대비 누락·버전 불일치 패키지)와 `--with-worker` 시 `workers/scrape-proxy` 의존성을 점검하고, 불일치 시 자동으로 `npm install`을 실행합니다(`--no-install` 시 중단).
3. **로컬 Worker 자동 연결**: `--with-worker` 실행 시 `.env` 파일을 수정하지 않고 Vite 자식 프로세스의 환경 변수로 `VITE_SCRAPE_PROXY_URL=http://localhost:<workerPort>`를 주입합니다.
4. **포트/CORS 안내**: `workers/scrape-proxy/wrangler.toml`의 `ALLOWED_ORIGINS`는 기본적으로 `5173`·`4173` 포트를 허용하므로, 다른 포트로 띄우거나 `5173`이 이미 점유된 경우 경고를 출력합니다.

---

## `e2e.mjs`

화면 없이 서버에서 실제 앱을 조작해 점검합니다(`npm run e2e`). Firebase Auth·Firestore 에뮬레이터를 띄운 뒤 `tests/e2e/*.e2e.mjs`를 헤드리스 Chromium으로 실행합니다. `demo-` 프로젝트만 사용하고 Worker 호출은 가로채므로 운영 데이터와 AI 쿼터에 영향이 없습니다.

- **점검 내용**: 데스크톱·모바일 화면에서 로그인 → 오프라인 핀 고정 → 목록 유지 → 재연결 후 서버 저장 → 다른 곳에서 삭제된 항목 제거를 확인합니다. 로그아웃 시 로그인 화면 복귀와 브라우저 사본 삭제도 확인합니다.
- **앱 분기 점검**: 가짜 Capacitor 브리지로 네이티브 로그인, 공유 수신, 뒤로가기를 확인합니다. Java 코드와 실제 Google 로그인은 실기기에서 확인해야 합니다.
- **화면 캡처**: 단계별 이미지를 `.playwright/e2e/`(Git 무시)에 저장하며, 실패하면 `*-failure.png`를 남깁니다.
- **사용 포트**: `5198`·`5199`(앱), `9099`(Auth), `8080`(Firestore)

Ubuntu에서 처음 한 번 필요한 설치:

```bash
sudo apt-get install -y openjdk-25-jre-headless fonts-noto-cjk
npx playwright install --with-deps chromium
```

Playwright 1.59.1은 Ubuntu 26.04(arm64)를 지원하지 않으므로, 이 환경에서는 두 번째 명령 대신 24.04용 빌드와 라이브러리를 설치합니다.

```bash
sudo apt-get install -y libatk1.0-0t64 libatk-bridge2.0-0t64 libx11-6 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxrandr2 libgbm1 libxcb1 libxkbcommon0 libatspi2.0-0t64 libnss3 libasound2t64 libcups2t64 libcairo2 libpango-1.0-0
PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-arm64 npx playwright install chromium
```

---

## `deploy.mjs`

Cloudflare Workers(`workers/scrape-proxy`)와 Firebase(Hosting, Firestore Rules/Indexes)의 사전 검증 및 프로덕션·프리뷰 배포, Android 앱 테스트 배포를 자동화합니다. AI 호출 없이 로컬 터미널에서 바로 실행할 수 있습니다.

### 기본 사용법

```powershell
# 마지막 배포 이후 변경된 대상 미리보기 (원격 배포 없음)
npm run deploy:dry

# 변경분 자동 감지 후 사전 검증 및 확인을 거쳐 배포
npm run deploy

# 전체 대상 즉시 프로덕션 배포 (확인 프롬프트 생략)
node scripts/deploy.mjs --all -f
```

### npm 단축 명령 (`package.json`)

| 명령 | 설명 |
| --- | --- |
| `npm run deploy` | 마지막 배포 이후 변경된 대상만 자동 감지해 배포 |
| `npm run deploy:dry` | 변경 대상 분석 및 실행 예정 명령만 미리보기 |
| `npm run deploy:all` | Workers + Firebase Hosting + Firestore 전체 배포 |
| `npm run deploy:hosting` | Firebase Hosting 만 배포 |
| `npm run deploy:firestore` | Firestore Rules + Indexes 배포 |
| `npm run deploy:workers` | Cloudflare Workers 만 배포 |
| `npm run deploy:preview` | Firebase Hosting 프리뷰 채널(`preview`) 배포 |

> PowerShell에서는 `npm run deploy -- --hosting` 대신 `node scripts/deploy.mjs --hosting`처럼 `node`로 직접 실행하는 편이 안전합니다.

### 주요 옵션

| 옵션 | 설명 |
| --- | --- |
| `--all` | Workers + Firebase Hosting + Firestore(Rules & Indexes) 전체 선택 |
| `--firebase` | Firebase Hosting + Firestore(Rules & Indexes) 선택 |
| `--hosting` | Firebase Hosting 만 선택 |
| `--firestore` | Firestore Rules + Indexes 선택 |
| `--rules` / `--indexes` | Firestore Rules 또는 Indexes 만 개별 선택 |
| `--workers` | Cloudflare Workers(`workers/scrape-proxy`) 만 선택 |
| `--android` | 선택된 대상에 더해 Android APK를 빌드하고 App Distribution 앱 테스터에게 전달 (마지막 전달 뒤 앱 변경이 있을 때만) |
| `--play` | 선택된 대상에 더해 앱 번들(AAB)을 빌드하고 Google Play 내부 테스트 트랙에 올림 (마지막 업로드 뒤 앱 변경이 있을 때만) |
| `--bump-android [자리]` | 배포 없이 앱 버전만 올림 (`patch` 기본, `minor`, `major`). 커밋 전에 실행 |
| `--preview [채널명]` | Firebase Hosting 프리뷰 채널 배포 (기본 채널: `preview`) |
| `--expires <기간>` | 프리뷰 채널 만료 기간 (기본: `7d`, 예: `24h`, `7d`) |
| `-f`, `-y`, `--yes` | 대화형 승인 프롬프트 생략 |
| `-n`, `--dry-run` | 빌드·원격 배포 없이 변경 분석과 예정 명령만 출력 |
| `--check` | 사전 검증(`test`, `lint`, `build`, `wrangler deploy --dry-run`)만 실행하고 종료 |
| `--no-install` | 의존성 누락·버전 불일치 감지 시 자동 `npm install` 대신 오류로 중단 |
| `--allow-branch` | `main` 외 브랜치에서도 프로덕션 배포 허용 |
| `--allow-dirty` | 커밋되지 않은 변경사항이 있어도 프로덕션 배포 허용 |
| `--no-health-check` | Workers 배포 후 `/health` 헬스체크 생략 |
| `--mark-deployed` | 실제 배포 없이 현재 `HEAD` 커밋을 배포 기준 상태로 기록 |

### 자동 감지·안전장치·실행 순서

1. **타겟별 변경 자동 감지 (`.firebase/deploy-state.json`)**: `workers`, `hosting`, `firestoreRules`, `firestoreIndexes`별로 마지막 성공 배포 커밋을 `.firebase/deploy-state.json`(Git 무시 대상)에 기록하고, 이후 변경된 대상만 자동으로 선택합니다. (기존 수동 배포 직후라면 `node scripts/deploy.mjs --mark-deployed`로 현재 `HEAD`를 기준 커밋으로 맞출 수 있습니다.)
2. **브랜치·작업 트리 보호**: 프로덕션 배포 시 `main` 브랜치가 아니거나 커밋되지 않은 변경사항이 있으면 경고를 띄우며, `-f`/`-y` 비대화형 모드에서는 `--allow-branch` / `--allow-dirty` 없이는 중단합니다.
3. **사전 검증 우선**: 원격 배포를 시작하기 전에 배포 대상(루트/`workers/scrape-proxy`)의 `package.json`·`package-lock.json` 대비 의존성 누락·버전 불일치를 먼저 점검해 자동 동기화(`--no-install` 시 오류 중단)합니다. 그다음 루트 `npm test`(모든 대상)와 Worker `npm test`(Workers 포함 시)를 실행해 하나라도 실패하면 중단하고, Hosting은 `npm run lint` → `npm run build`, Workers는 `npx wrangler deploy --dry-run`을 통과해야 진행합니다.
4. **의존성 순서 준수**: Workers 변경이 포함된 경우 `Workers 배포` → `https://api.ohmyscrap.app/health` 헬스체크(최대 3회) 통과 후에만 `Firebase` 배포를 실행합니다.

### Android 앱 배포 (`android-utils.mjs`, `play-upload.mjs`)

```powershell
node scripts/deploy.mjs --bump-android   # 버전 올리기 → 커밋 → main 병합
node scripts/deploy.mjs --android -f     # main에서 APK 빌드 후 앱 테스터에게 전달
node scripts/deploy.mjs --play -f        # 확인이 끝나면 main에서 AAB 빌드 후 Google Play 내부 테스트에 업로드
npm run android:bundle -- --upload       # 번들만 다시 만들어 Play에 올리기 (--track alpha 등으로 트랙 변경)
npm run android:promote -- --list        # Play 트랙별 출시 상태 보기
npm run android:promote                  # internal 최신 버전을 production에 출시 (확인 질문)
```

- **변경 감지**: 앱에는 웹 화면이 담기므로 `src/`, `public/`, `android/`, `capacitor.config.json` 등이 바뀌면 `앱 재빌드 필요`로 표시합니다. 앱 테스터(`android`)와 Google Play(`play`)는 기준 커밋과 버전을 따로 기록해 각각 판단합니다. `--android`·`--play`가 없으면 표시만 하고, `--all`에도 앱은 포함되지 않습니다.
- **순서**: 원격 배포 전에 선택한 APK·AAB를 빌드해 버전과 서명(APK는 Firebase에 등록된 SHA-1, AAB는 업로드 키)을 확인하고, Workers·Firebase 배포가 성공한 뒤 App Distribution → Google Play 순으로 올립니다. Play 업로드가 실패해도 앞선 배포와 전달은 유지되며 `node scripts/deploy.mjs --play`로 다시 올립니다.
- **버전 보호**: 한쪽에라도 배포한 `versionCode`는 그 뒤 앱 내용이 바뀌었으면 원격 배포 전에 중단합니다. 내용이 그대로면 앱 테스터에서 확인한 번호를 Play에 그대로 올립니다. 앱 테스터에 전달하지 않은 변경을 `--play`로 올리면 경고합니다. `--play`는 실행할 때마다 실제 `internal` 트랙의 버전을 조회해 기록을 맞추므로 직접 올린 버전도 반영됩니다. 기록은 `main` 워크트리의 `.firebase/deploy-state.json`에 남습니다.
- **준비물**: JDK 21, Android SDK, Node 24 이상(`~/.local/opt/{jdk-21,android-sdk,node-24}` 우선, 없으면 `JAVA_HOME`·`ANDROID_HOME`·현재 Node), `android/app/google-services.json`, `--android`에는 `.env`의 `ANDROID_TESTERS=이메일[,이메일]`, `--play`에는 업로드 키와 서비스 계정 키(없으면 원격 배포 전에 중단). ARM Linux는 `~/.local/opt/x86-compat/wrap/aapt2`(x86 `aapt2`를 `qemu`로 실행하는 래퍼)도 필요합니다.
- **서명**: App Distribution용 APK는 테스트용 디버그 키, Google Play용 AAB는 업로드 키로 서명합니다. 업로드 키는 [android/README.md](../android/README.md)를 참고하세요.
- **Google Play 업로드**: 서비스 계정 키(`~/.config/oh-my-scrap/play-service-account.json` 또는 `PLAY_SERVICE_ACCOUNT`)가 있으면 Play Developer API로 `internal` 트랙에 번들과 `mapping.txt`를 올리고 마지막 Play 업로드 이후의 커밋 제목으로 만든 출시 노트(`ko-KR`, 500자까지)를 붙입니다. 아직 공개되지 않은 앱이라 Play가 초안만 허용하면 초안으로 올리며, 이때는 Play Console에서 출시를 눌러야 합니다. 업로드 없이 AAB만 필요하면 `npm run android:bundle`을 씁니다. 추가 패키지 없이 Node 내장 `crypto`·`fetch`를 씁니다.
- **운영 승격 (`android-promote.mjs`)**: 내부 테스트에서 확인한 버전을 다시 빌드하지 않고 다른 트랙(기본 `production`)에 출시합니다. `--from`(기본 `internal`), `--to`, `--version-code`(기본: `--from` 트랙의 최신), `--rollout <1~99>`(일부 사용자에게 단계적 출시), `-n`(바꾸지 않고 확인), `-f`(확인 질문 생략)를 받습니다. 출시 노트는 `--from` 트랙의 것을 그대로 씁니다. 비공개 테스트(`--to alpha`) 교체는 `ship-deploy -g`에 포함됩니다. 운영 출시는 되돌리기 어려우므로 `ship-deploy`에 넣지 않고 직접 실행합니다. 서비스 계정에 Play Console 운영 출시 권한이 있어야 합니다.

---

## `sync-branches.mjs`

기준 브랜치(기본: `main`)를 허브로 삼아 로컬 브랜치와 Git 워크트리를 **4단계 양방향 수렴 동기화**합니다.

1. **기준 브랜치 최신화**: `main` 워크트리에서 `git pull --ff-only` 실행 (`--no-pull`로 생략 가능)
2. **작업 브랜치 순차 통합**: `ahead > 0`인 작업 브랜치마다 `브랜치 ← main` (`merge` 또는 `--rebase`) 후 `main ← 브랜치` (`fast-forward` 기본, `--no-ff` 선택 가능) 순차 병합
3. **최종 전 브랜치 현행화**: 통합이 끝난 최종 `main` 커밋으로 앞서 병합된 브랜치와 대기 브랜치(`ahead === 0`)를 모두 `fast-forward` 맞춤
4. **원격 푸시 (선택)**: `--push` 옵션 지정 시 충돌·오류가 없을 때만 기준 브랜치와 동기화를 마친 브랜치 중 **원격에 같은 이름의 브랜치가 있는 것을 모두** `git push`

> 기존처럼 `main → 나머지 브랜치`로 내리기만 하려면 `--down-only` 옵션을 사용합니다.

### 기본 사용법

```powershell
# 통합·현행화 계획 미리보기 (권장)
npm run sync-branches:dry

# main 기준 pull → 순차 양방향 통합 → 최종 전 브랜치 현행화 (실행 전 Y/n 확인)
npm run sync-branches

# 옵션을 함께 전달할 때는 node로 직접 실행 (PowerShell은 npm의 -- 구분자를 소비하므로 권장)
node scripts/sync-branches.mjs -y --push
node scripts/sync-branches.mjs --only feat-a,feat-b --rebase -y
node scripts/sync-branches.mjs --no-ff --push
node scripts/sync-branches.mjs --down-only --no-pull
```

### 주요 옵션

| 옵션 | 설명 |
| --- | --- |
| `--base <브랜치>` / `--from <브랜치>` | 허브 기준 브랜치 지정 (기본값: `main` → `master` → 현재 브랜치) |
| `--strategy <merge\|rebase\|ff-only>` | 작업 브랜치에 기준 반영 방식 (기본값: `merge`) |
| `--rebase` / `--ff-only` | `--strategy` 단축 옵션 |
| `--no-ff` | `main ← 브랜치` 병합 시 fast-forward 대신 머지 커밋(`--no-ff`) 생성 |
| `--down-only` | 기준 → 작업 브랜치 단방향 동기화만 수행 (`main`으로 병합 안 함) |
| `--fetch` | 동기화 전 `git fetch --all --prune` 실행 |
| `--pull` / `--no-pull` | 기준 브랜치 `git pull --ff-only` 선행 여부 (기본값: 활성화) |
| `--push` | 통합 성공 후 기준 브랜치와 동기화된 브랜치 중 원격에 같은 이름이 있는 것을 모두 `git push` |
| `--only <a,b,...>` | 지정한 브랜치만 대상에 포함 (쉼표 구분) |
| `--exclude <a,b,...>` | 특정 브랜치 제외 (쉼표 구분) |
| `--only-worktrees` | 워크트리에 체크아웃된 브랜치만 대상에 포함 |
| `--autostash` | 하향 fast-forward / `--down-only` 시 변경사항 임시 `stash` 후 복원 |
| `--no-abort` | 충돌 발생 시 `merge`/`rebase`를 자동 중단하지 않고 유지 |
| `--install` | 동기화 후 의존성 불일치가 감지된 워크트리에서 `npm install` 자동 실행 |
| `-y`, `-f`, `--yes` | 실행 전 확인 프롬프트(`Y/n`) 생략 |
| `-n`, `--dry-run` | 실제 변경 없이 실행 계획 및 예정 내역만 출력 |

### 안전장치

- **WIP 보호 (미커밋 브랜치 `main` 병합 차단)**: 커밋되지 않은 tracked 변경사항이 있는 작업 브랜치는 `--autostash` 사용 여부와 무관하게 1단계 `main` 통합에서 자동 제외됩니다.
- **실행 전 계획 확인 프롬프트**: `main` 병합이나 원격 `push`가 예정된 경우 계획을 출력하고 `Y/n` 확인을 거칩니다 (`-y`/`-f`로 생략, 비대화형 환경에서는 `-y` 필수).
- **특수·작업 중 워크트리 보호**: `detached HEAD`, `locked`, `prunable` 워크트리와 진행 중인 merge/rebase가 있는 워크트리는 건너뜁니다.
- **충돌 시 자동 원복 및 푸시 차단**: 통합 중 충돌이 발생하면 해당 워크트리를 `--abort`로 원복해 `main` 오염을 막고, `--push`도 자동으로 건너뛴 뒤 오류 코드(`1`)로 종료합니다.
- **푸시 범위 제한**: 강제 push는 하지 않습니다. 원격에 없는 로컬 전용 브랜치와 동기화에서 제외된 브랜치(WIP 등)는 건너뛰고, 원격에 로컬에 없는 커밋이 있는 브랜치는 오류(종료 코드 `1`)로 알린 뒤 나머지를 계속 push합니다.
- **워크트리 의존성 동기화 감지**: 동기화 종료 후 각 워크트리의 루트 및 `workers/scrape-proxy`에서 `package.json`·`package-lock.json` 대비 누락·버전 불일치 패키지를 자동 점검해 안내합니다(`--install` 지정 시 자동 `npm install` 실행).

---

## `sync-todo.mjs`

Git으로 전파되지 않는 `docs/private/todo-list`를 `main`과 모든 워크트리에서 같은 내용으로 맞춥니다. 문서 내용을 고치는 절차는 `.agents/skills/sync-todo/SKILL.md`를 따릅니다.

```powershell
npm run sync-todo:dry                      # 예정 작업 미리보기
npm run sync-todo                          # 바뀐 파일 전파
node scripts/sync-todo.mjs --from <브랜치>  # 충돌 파일은 이 브랜치의 내용을 사용
```

- **전파 기준**: 마지막 동기화 이후 한쪽에서만 추가·수정·삭제된 파일을 나머지에 반영합니다. 기준 상태는 공용 `.git/oms-todo-sync.json`에 기록합니다.
- **충돌 보호**: 같은 파일이 서로 다르게 바뀌었으면 아무것도 쓰지 않고 종료 코드 `1`로 끝냅니다.
- **삭제 보호**: 새 워크트리나 폴더가 비어 있는 워크트리는 삭제로 보지 않고 파일을 채웁니다.
- **백업**: 덮어쓰거나 삭제한 파일은 `.git/oms-todo-backups/<시각>/<브랜치>/`에 남깁니다. 자동으로 정리하지 않습니다.

---

## `review-login-setup.mjs`

Google이 스토어 심사자의 로그인을 막아도 심사할 수 있도록, 심사 전용 로그인(Worker `POST /review-login`)을 설정합니다. 안내에 따라 웹 클라이언트 정보를 넣고 심사용 Google 계정으로 한 번 로그인하면, Worker Secret `REVIEW_LOGIN`을 저장하고 Play Console에 입력할 아이디·비밀번호를 출력합니다.

```bash
npm run review-login:setup
```

- 다시 실행하면 비밀번호가 바뀌므로 Play Console도 함께 고쳐야 합니다.
- 갱신 토큰은 6개월 동안 쓰지 않거나 계정에서 앱 연결을 끊으면 만료됩니다. 심사를 보내기 전에 앱에서 한 번 로그인해 확인하세요.
- 끄기: `cd workers/scrape-proxy ; npx wrangler secret delete REVIEW_LOGIN`

---

## `deps-utils.mjs`

`dev.mjs`·`deploy.mjs`·`sync-branches.mjs`가 공통으로 사용하는 의존성 점검 유틸리티입니다.

- `inspectPackageDependencies(targetDir)`: 대상 디렉터리의 `package.json`(`dependencies`/`devDependencies`)과 `package-lock.json`을 기준으로 `node_modules` 내 직접 의존성 누락 및 버전 불일치를 검사합니다.
- `formatDependencyIssues(report)`: 점검 결과를 콘솔 출력용 요약 문자열로 변환합니다.
- `inspectWorktreeDependencies(worktreePath)`: 워크트리 루트와 `workers/scrape-proxy`의 의존성 상태를 일괄 점검합니다.
