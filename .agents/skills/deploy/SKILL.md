---
name: deploy
description: npm run deploy(scripts/deploy.mjs)로 변경된 배포 대상(Cloudflare Workers, Firebase Hosting, Firestore 규칙/인덱스)을 자동 감지하고, 의존성·린트·빌드·드라이런 사전 검증을 거쳐 안전하게 운영 또는 프리뷰 배포한다. 배포, 운영 배포, 프로덕션 배포, 프리뷰 배포, /deploy 요청 시 사용하며 -f 또는 -y 옵션 전달 시 대화형 승인 없이 검증 후 즉시 배포한다.
---

# 통합 운영 배포 (`deploy`)

이 스킬은 `npm run deploy`([scripts/deploy.mjs](../../../scripts/deploy.mjs))를 통해 Cloudflare Workers(`workers/scrape-proxy`)와 Firebase(Hosting, Firestore Rules/Indexes)의 변경 감지, 사전 검증, 원격 배포를 일괄 수행하는 절차를 정의합니다.

> **Windows PowerShell 규칙**: 여러 명령어를 한 줄로 연결할 때는 반드시 세미콜론(`;`)을 사용합니다. 추가 옵션을 전달할 때는 PowerShell의 `npm run deploy -- ...` 인자 파싱 문제를 피하기 위해 `node scripts/deploy.mjs ...`로 직접 호출하는 편이 안전합니다.

---

## Step 1: 사전 진단 (드라이런 필수)

실제 빌드나 원격 배포를 실행하기 전에 항상 드라이런으로 변경 타겟과 안전장치 상태를 먼저 확인합니다.

```powershell
npm run deploy:dry
```

- 특정 타겟이나 옵션을 지정한 경우: `node scripts/deploy.mjs <옵션> --dry-run`
- **확인 항목**:
  - 현재 브랜치(`main` 여부) 및 작업 트리 상태(미커밋 변경사항 유무)
  - `.firebase/deploy-state.json` 기준 변경 감지 타겟(`Cloudflare Workers`, `Firebase Hosting`, `Firestore Rules`, `Firestore Indexes`)
  - 루트 및 `workers/scrape-proxy`의 의존성(`package.json`·`package-lock.json`) 불일치 감지 여부
- **변경 대상이 없는 경우**: 사용자에게 마지막 배포 이후 변경된 타겟이 없음을 알리고 종료합니다. 강제 재배포가 필요하면 `--all`, `--hosting`, `--workers` 등 명시적 타겟 옵션을 안내합니다.
- **브랜치·작업 트리 경고 시**: `main` 외 브랜치이거나 커밋되지 않은 변경사항이 있으면 안전장치를 임의로 우회하지 말고 사용자에게 먼저 보고합니다(사용자가 명시적으로 허용한 경우에만 `--allow-branch` / `--allow-dirty` 사용).

---

## Step 2: 승인 절차

- **자동 승인 (`-f` / `-y` / `--yes` 또는 사용자의 명시적 즉시 배포 요청)**:
  - `ask_question` 없이 Step 3으로 바로 진행합니다.
  - 단, 브랜치(`main` 외) 또는 미커밋 변경 보호 가드에 걸리는 경우에는 사용자 동의 없이 `--allow-branch` / `--allow-dirty`를 임의로 추가하지 않습니다.
- **기본 승인 절차 (`-f` 미지정 시)**:
  - 드라이런 결과를 바탕으로 아래 요약 정보를 제시하고 `ask_question`(단일 선택)으로 명시적 승인을 받습니다.
    ```markdown
    다음 계획대로 운영 배포를 진행하시겠습니까?

    - **브랜치**: `<branch> @ <shortHead>`
    - **배포 대상**: `<예: Cloudflare Workers, Firebase Hosting>`
    - **의존성 동기화**: `<없음 / 자동 npm install 예정>`
    - **실행 예정**: 사전 검증(`test` / `lint` / `build` / `wrangler dry-run`) → 원격 배포
    ```
  - `ask_question` 선택지 구성:
    - `"(Recommended) 예, 위 계획대로 운영 배포를 진행합니다"`
    - `"Firebase 프리뷰 채널(--preview)에만 테스트 배포합니다"`
    - `"사전 검증(--check)만 실행하고 원격 배포는 하지 않습니다"`
    - `"아니요, 배포를 취소합니다"`

---

## Step 3: 배포 실행

> **비대화형 셸 주의**: `npm run deploy`는 내부적으로 대화형 TTY 확인 프롬프트(`[y/N]`)를 띄우므로, 에이전트가 실행할 때는 사용자 승인을 확인한 뒤 반드시 `-f`를 붙여 `node scripts/deploy.mjs`를 호출해야 합니다.

```powershell
# 변경 타겟 자동 감지 후 즉시 배포 (승인 완료 후 실행)
node scripts/deploy.mjs -f

# 특정 옵션과 함께 배포
node scripts/deploy.mjs <옵션> -f

# Firebase 프리뷰 채널 배포 / 사전 검증 전용
node scripts/deploy.mjs --preview -f
node scripts/deploy.mjs --check
```

### 스크립트 자동 수행 순서

1. **의존성 자동 동기화**: 선택된 타겟(루트 및 `workers/scrape-proxy`)의 `package.json`·`package-lock.json` 대비 누락·버전 불일치를 검사해 자동 `npm install`을 실행합니다(`--no-install` 지정 시 오류로 중단).
2. **사전 검증**: 루트 `npm test`(모든 대상)와 Worker `npm test`(Workers 포함 시), Hosting/프리뷰 포함 시 `npm run lint` → `npm run build`, Workers 포함 시 `npx wrangler deploy --dry-run`을 통과해야 원격 배포로 넘어갑니다.
3. **원격 배포 및 헬스체크**: `Cloudflare Workers` 배포 → `https://api.ohmyscrap.app/health` 헬스체크(최대 3회) 통과 → `Firebase`(`hosting` / `firestore:rules` / `firestore:indexes`) 배포 순으로 실행합니다.
4. **Android 앱 (`--android`, `--play` 지정 시)**: 사전 검증 단계에서 `--android`는 APK, `--play`는 AAB를 빌드해 서명을 확인하고, 다른 배포가 모두 성공한 뒤 마지막에 앱 테스터 전달 → Google Play 내부 테스트 업로드 순으로 실행합니다. 사용자가 요청하지 않으면 붙이지 않습니다.
5. **배포 기준 커밋 기록**: 성공한 타겟(미커밋 변경이 없는 경우)의 기준 커밋을 `.firebase/deploy-state.json`에 자동 저장합니다.

### 인증 오류 대응
- **Cloudflare Workers**: `cd workers/scrape-proxy ; npx wrangler login`
- **Firebase CLI**: `npx firebase-tools login --reauth`

---

## Step 4: 배포 후 검증 및 보고

1. **배포 상태 확인**:
   ```powershell
   npm run deploy:dry
   ```
   - 방금 배포한 타겟에 변경 없음으로 표시되는지 확인합니다.
2. **운영 엔드포인트 확인 (HTTP 200)**:
   - Workers 배포 시: `https://api.ohmyscrap.app/health` → `{"status":"ok","service":"oh-my-scrap-proxy"}`
   - Hosting 배포 시: `https://ohmyscrap.app`
3. **결과 보고**: 실제 배포된 대상, 서비스/API URL, Worker 버전(또는 프리뷰 URL)과 소요 시간을 사용자에게 요약 안내합니다.

---

## 주요 옵션 요약

| 분류 | 옵션 | 설명 |
| --- | --- | --- |
| 대상 지정 | `--all` / `--firebase` | Workers+Firebase 전체 또는 Firebase 전체 선택 |
| 대상 지정 | `--hosting` / `--workers` | Firebase Hosting 또는 Cloudflare Workers 단독 선택 |
| 대상 지정 | `--firestore` / `--rules` / `--indexes` | Firestore Rules·Indexes 전체 또는 개별 선택 |
| 앱 | `--android` | 선택된 대상에 더해 Android 앱을 빌드하고 App Distribution 테스터에게 전달 |
| 앱 | `--play` | 선택된 대상에 더해 앱 번들(AAB)을 빌드하고 Google Play 내부 테스트에 올림 |
| 앱 | `--bump-android [patch\|minor\|major]` | 배포 없이 앱 버전만 올림 (커밋 전 실행) |
| 프리뷰 | `--preview [채널]` / `--expires <기간>` | Firebase Hosting 프리뷰 채널 배포 (기본 `preview`, `7d`) |
| 실행 제어 | `-f`, `-y`, `--yes` | 대화형 확인 프롬프트 생략 |
| 실행 제어 | `-n`, `--dry-run` / `--check` | 실행 예정 분석만 출력 / 사전 검증(`test`·`lint`·`build`·`wrangler`)만 수행 |
| 안전장치 | `--no-install` | 의존성 불일치 감지 시 자동 `npm install` 대신 오류 중단 |
| 안전장치 | `--allow-branch` / `--allow-dirty` | `main` 외 브랜치 또는 미커밋 상태 배포 허용 |
| 기타 | `--no-health-check` / `--mark-deployed` | Workers 헬스체크 생략 / 원격 배포 없이 현재 `HEAD` 기준 커밋 기록 |

전체 옵션과 내부 동작 상세는 [scripts/README.md](../../../scripts/README.md)를 참고하세요.
