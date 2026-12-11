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
2. **의존성 자동 설치**: 루트 `node_modules/vite`(및 `--with-worker` 시 `workers/scrape-proxy/node_modules/wrangler`)가 없으면 자동으로 `npm install`을 실행합니다.
3. **로컬 Worker 자동 연결**: `--with-worker` 실행 시 `.env` 파일을 수정하지 않고 Vite 자식 프로세스의 환경 변수로 `VITE_SCRAPE_PROXY_URL=http://localhost:<workerPort>`를 주입합니다.
4. **포트/CORS 안내**: `workers/scrape-proxy/wrangler.toml`의 `ALLOWED_ORIGINS`는 기본적으로 `5173`·`4173` 포트를 허용하므로, 다른 포트로 띄우거나 `5173`이 이미 점유된 경우 경고를 출력합니다.

---

## `deploy.mjs`

Cloudflare Workers(`workers/scrape-proxy`)와 Firebase(Hosting, Firestore Rules/Indexes)의 사전 검증 및 프로덕션·프리뷰 배포를 자동화합니다. AI 호출 없이 로컬 터미널에서 바로 실행할 수 있습니다.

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
| `--preview [채널명]` | Firebase Hosting 프리뷰 채널 배포 (기본 채널: `preview`) |
| `--expires <기간>` | 프리뷰 채널 만료 기간 (기본: `7d`, 예: `24h`, `7d`) |
| `-f`, `-y`, `--yes` | 대화형 승인 프롬프트 생략 |
| `-n`, `--dry-run` | 빌드·원격 배포 없이 변경 분석과 예정 명령만 출력 |
| `--check` | 사전 검증(`lint`, `build`, `wrangler deploy --dry-run`)만 실행하고 종료 |
| `--allow-branch` | `main` 외 브랜치에서도 프로덕션 배포 허용 |
| `--allow-dirty` | 커밋되지 않은 변경사항이 있어도 프로덕션 배포 허용 |
| `--no-health-check` | Workers 배포 후 `/health` 헬스체크 생략 |
| `--mark-deployed` | 실제 배포 없이 현재 `HEAD` 커밋을 배포 기준 상태로 기록 |

### 자동 감지·안전장치·실행 순서

1. **타겟별 변경 자동 감지 (`.firebase/deploy-state.json`)**: `workers`, `hosting`, `firestoreRules`, `firestoreIndexes`별로 마지막 성공 배포 커밋을 `.firebase/deploy-state.json`(Git 무시 대상)에 기록하고, 이후 변경된 대상만 자동으로 선택합니다. (기존 수동 배포 직후라면 `node scripts/deploy.mjs --mark-deployed`로 현재 `HEAD`를 기준 커밋으로 맞출 수 있습니다.)
2. **브랜치·작업 트리 보호**: 프로덕션 배포 시 `main` 브랜치가 아니거나 커밋되지 않은 변경사항이 있으면 경고를 띄우며, `-f`/`-y` 비대화형 모드에서는 `--allow-branch` / `--allow-dirty` 없이는 중단합니다.
3. **사전 검증 우선**: 원격 배포를 시작하기 전에 Hosting은 `npm run lint` → `npm run build`, Workers는 `npx wrangler deploy --dry-run`을 먼저 통과해야 진행합니다.
4. **의존성 순서 준수**: Workers 변경이 포함된 경우 `Workers 배포` → `https://api.ohmyscrap.app/health` 헬스체크(최대 3회) 통과 후에만 `Firebase` 배포를 실행합니다.

---

## `sync-branches.mjs`

현재 브랜치(또는 `--from`으로 지정한 기준 브랜치)의 변경사항을 모든 로컬 브랜치 및 연결된 Git 워크트리에 일괄 반영합니다.

### 기본 사용법

```powershell
# 변경 전 미리보기 (권장)
npm run sync-branches:dry

# 현재 브랜치를 기준으로 모든 브랜치/워크트리 현행화 (기본 전략: merge)
npm run sync-branches

# 옵션을 함께 전달할 때는 node로 직접 실행 (PowerShell은 npm의 -- 구분자를 소비하므로 권장)
node scripts/sync-branches.mjs --from main --rebase
node scripts/sync-branches.mjs --fetch --pull --autostash
```

### 주요 옵션

| 옵션 | 설명 |
| --- | --- |
| `--from <브랜치>` | 기준 브랜치 지정 (기본값: 현재 체크아웃된 브랜치) |
| `--strategy <merge\|rebase\|ff-only>` | 동기화 전략 (기본값: `merge`, fast-forward 가능 시 자동 fast-forward) |
| `--rebase` / `--ff-only` | `--strategy` 단축 옵션 |
| `--fetch` | 동기화 전 `git fetch --all --prune` 실행 |
| `--pull` | 기준 브랜치에 업스트림이 있고 변경사항이 없으면 `git pull --ff-only` 선행 |
| `--autostash` | 커밋되지 않은 변경사항이 있는 워크트리에서 임시 `stash` 후 복원 |
| `--only-worktrees` | 워크트리에 체크아웃된 브랜치만 대상에 포함 |
| `--exclude <a,b,...>` | 특정 브랜치 제외 (쉼표 구분) |
| `--no-abort` | 충돌 발생 시 `merge`/`rebase`를 자동 중단하지 않고 유지 |
| `-n`, `--dry-run` | 실제 변경 없이 적용 예정 내역만 출력 |

### 안전장치

- **특수 워크트리 자동 제외**: `detached HEAD`, `locked`, `prunable` 상태의 워크트리(예: `.orca-preparing/...`)는 건너뜁니다.
- **작업 중 변경사항 보호**: 커밋되지 않은 tracked 변경사항이나 진행 중인 merge/rebase가 있는 워크트리는 기본적으로 건너뜁니다(`--autostash`로 자동 보관 가능).
- **충돌 시 자동 원복**: 동기화 중 충돌이 발생하면 해당 워크트리를 `--abort`로 원복한 뒤 최종 요약에 보고합니다.
