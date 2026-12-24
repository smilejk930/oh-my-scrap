---
name: ship-deploy
description: git-commit → sync-branches → deploy 3개 스킬을 순차 실행해 변경사항 커밋, 전 브랜치·워크트리 main 수렴 동기화, 사전 검증 및 운영 배포를 한 번에 처리한다. -a 옵션으로 Android 앱을 빌드해 앱 테스터(App Distribution)에게 전달하고, -g 옵션으로 Google Play 내부 테스트 업로드와 비공개 테스트 트랙 교체까지, -t 옵션으로 할 일 문서(todo-list) 현행화와 워크트리 전파까지 포함한다. ship-deploy, /ship-deploy, 일괄 출하, 커밋 후 동기화 및 배포 요청 시 사용하며 -f 또는 -y 옵션 전달 시 3단계 전체를 대화형 승인 없이 순차 자동 실행한다.
---

# 일괄 출하 파이프라인 (`ship-deploy`: Commit → Sync Branches → Deploy)

로컬 변경사항 커밋부터 브랜치 수렴 동기화(`main`), 사전 검증 및 운영 배포까지 3단계를 순서대로 안전하게 연결해 실행하는 프로젝트 로컬 오케스트레이션 스킬입니다.

> **정본(Single Source of Truth) 원칙**: 각 단계의 세부 규칙과 명령은 아래 하위 스킬을 정본으로 따릅니다. 실행 전 해당 `SKILL.md`를 반드시 준수하세요.
> - **Stage 1 (커밋)**: `~/.agents/skills/git-commit/SKILL.md`
> - **Stage 2 (브랜치 동기화)**: `~/.agents/skills/sync-branches/SKILL.md`
> - **Stage 3 (운영 배포)**: [../deploy/SKILL.md](../deploy/SKILL.md)
> - **Stage 4 (할 일 문서, `-t` 지정 시)**: [../sync-todo/SKILL.md](../sync-todo/SKILL.md)
>
> **Windows PowerShell 규칙**: 여러 명령어를 한 줄로 연결할 때는 반드시 세미콜론(`;`)을 사용합니다.

---

## 0. 자주 쓰는 옵션

| 짧은 옵션 | 긴 옵션 | 하는 일 |
| --- | --- | --- |
| `-f` (`-y`) | `--yes` | 확인 질문 없이 끝까지 실행 |
| `-p` | `--push` | 동기화한 브랜치 중 원격에 같은 이름이 있는 것을 모두 push |
| `-a` | `--android` | APK를 빌드해 App Distribution 앱 테스터에게 전달 (앱에 담기는 변경이 있을 때만). Google Play는 건드리지 않음 |
| `-g` | `--play` | 앱 번들(AAB)을 빌드해 Google Play 내부 테스트에 올리고(마지막 업로드 뒤 앱 변경이 있을 때만) 비공개 테스트(`alpha`) 트랙 교체 |
| `-t` | `--todo` | 배포까지 끝난 뒤 `docs/private/todo-list`를 현행화하고 `main`과 모든 워크트리에 전파 |
| `-n` | `--dry-run` | 아무것도 바꾸지 않고 예정 작업만 표시 |

- **함께 쓰기**: 붙여 쓰거나(`/ship-deploy -fpa`) 띄어 써도(`/ship-deploy -f -p -a`) 같으며 순서는 상관없습니다. `-n`이 포함되면 다른 옵션과 관계없이 드라이런만 합니다.
- **권장 순서**: `-fpa`로 앱 테스터에서 먼저 확인하고, 문제가 없으면 `-fpg`로 같은 버전을 Google Play에 올립니다. `-ag`는 확인 없이 둘 다 배포합니다.
- **해석 규칙**: 위 짧은 옵션은 이 스킬에서만 씁니다. 하위 스크립트에는 `--push`, `--android`, `--play`처럼 긴 이름으로 바꿔 전달합니다. `-a`는 `--all`이 아닙니다. 표에 없는 글자가 섞이면 추측하지 말고 사용자에게 확인합니다.

| 예시 | 결과 |
| --- | --- |
| `/ship-deploy` | 단계마다 확인하며 커밋 → 동기화 → 변경된 웹/서버 배포 |
| `/ship-deploy -f` | 위와 같지만 질문 없이 실행 (push·앱 배포 없음) |
| `/ship-deploy -fp` | 추가로 GitHub에 push |
| `/ship-deploy -fpa` | 추가로 앱을 빌드해 앱 테스터에게 전달 |
| `/ship-deploy -fpg` | `-fp`에 더해 Google Play 내부 테스트에 올리고 비공개 테스트 교체 |
| `/ship-deploy -fpag` | 앱 테스터와 Google Play에 모두 배포 |
| `/ship-deploy -fpat` | `-fpa`에 더해 할 일 문서를 현행화해 모든 워크트리에 전파 |
| `/ship-deploy -npa` | `-fpa`를 실행하면 무엇이 되는지 미리보기 |

---

## 1. 실행 모드

| 모드 | 트리거 예시 | 동작 방식 |
| --- | --- | --- |
| **기본 모드** | `/ship-deploy`, `ship-deploy` | 각 단계에서 드라이런·미리보기 결과를 제시하고 명시적 승인(`ask_question` 또는 대화 답변) 후 진행 |
| **자동 실행 모드** | `/ship-deploy -f`, `/ship-deploy -y`, `/ship-deploy --yes`, "바로 출하해줘" | 3단계 모두 대화형 승인 없이 순차 자동 실행 (`commit -f` → `sync-branches -y` → `deploy -f`)<br>※ 단, 드라이런 사전 진단 및 안전장치(충돌·`main` 오염·린트/빌드 실패 차단)는 동일하게 강제 |
| **드라이런 모드** | `/ship-deploy -n`, `/ship-deploy --dry-run` | 실제 커밋·병합·배포 없이 3단계 예정 작업(초안 커밋 메시지, `sync-branches.mjs --dry-run`, `npm run deploy:dry`)만 시뮬레이션해 요약 보고 |

---

## 2. 단계별 실행 절차

### Stage 1: 변경사항 커밋 (`git-commit`)

1. **작업 상태 확인**:
   ```powershell
   git status --short ; git branch --show-current
   ```
2. **앱 버전 올리기 (`-a` / `--android` 또는 `-g` / `--play` 지정 시에만)**:
   ```powershell
   node scripts/deploy.mjs --bump-android
   ```
   - 현재 버전을 앱 테스터나 Google Play에 배포한 뒤 앱에 담기는 변경이 생긴 경우에만 `android/app/build.gradle`을 수정합니다. 앱 테스터에서 확인한 버전을 그대로 Play에 올릴 때는 번호를 유지합니다. 버전을 직접 올리지 않습니다.
   - **`-g`만 지정했는데 버전이 올라가면** 앱 테스터에서 확인하지 않은 변경이 비공개 테스터에게 간다는 뜻입니다. 기본 모드에서는 커밋 전에 계속할지 확인받고, 자동 모드에서는 진행하되 최종 보고에 알립니다.
   - 버전 변경은 이번 작업 커밋에 함께 넣고, 다른 변경이 없으면 `Chore: Android 앱 버전 x.y.z 상향`으로 커밋합니다.
   - **드라이런 모드 (`-n`)**에서는 `--dry-run`을 함께 붙입니다.
3. **변경사항이 없는 경우**:
   - `Skipped (변경사항 없음)`으로 기록하고 즉시 Stage 2로 넘어갑니다.
4. **변경사항이 있는 경우**:
   - `git-commit` 규칙에 따라 작업 단위 분리 필요 여부, 한국어 명사형 종결체 메시지 작성, `Co-Authored-By` 트레일러 금지, 목적 미확인 untracked 파일 미포함 원칙을 적용합니다.
   - **기본 모드**: 대상 파일과 커밋 메시지 전문을 제시하고 승인(`ask_question` 단일 선택) 후 커밋합니다.
   - **자동 모드 (`-f` / `-y`)**: 승인 질문을 생략하고 작업 단위별로 즉시 커밋합니다.
   - **드라이런 모드 (`-n`)**: staging·커밋 없이 제안할 커밋 메시지와 대상 파일 목록만 기록하고 Stage 2 드라이런으로 넘어갑니다.
5. **Stage 1 검증 및 중단 조건**:
   - 실제 커밋 수행 후 `git status --short`와 `git log -1 --format=%B`로 검증합니다.
   - 사용자가 취소했거나 커밋/hook이 실패하거나 의도하지 않은 tracked 변경이 남아 있으면 **즉시 파이프라인을 중단**합니다.

---

### Stage 2: 브랜치 · 워크트리 수렴 동기화 (`sync-branches`)

1. **사전 진단 (드라이런 필수)**:
   ```powershell
   node "$HOME/.agents/skills/sync-branches/scripts/sync-branches.mjs" --dry-run
   ```
   - 사용자가 `--push`, `--rebase`, `--no-ff`, `--no-pull`, `--fetch`, `--down-only` 등 `sync-branches` 옵션을 전달했다면 함께 붙여 실행합니다.
   - 드라이런에서 기준 브랜치(`main`) 워크트리에 미커밋 변경, 잠금(`locked`), 진행 중인 merge/rebase가 감지되면 **즉시 중단**하고 사용자에게 정리를 안내합니다.
   - **드라이런 모드 (`-n`)**라면 이 출력만 요약 보관하고 Stage 3 드라이런으로 넘어갑니다.
2. **동기화 실행**:
   - **기본 모드**: 드라이런 결과 `main`에 통합할 작업 브랜치가 1개 이상 있거나 `--push`가 포함된 경우 통합 요약과 함께 `ask_question`으로 승인을 받은 뒤 `-y`를 붙여 실행합니다(단순 하향 `fast-forward`만 예정된 경우 바로 실행 가능).
   - **자동 모드 (`-f` / `-y`)**: 확인 질문 없이 `-y`를 포함해 즉시 실행합니다.
   ```powershell
   node "$HOME/.agents/skills/sync-branches/scripts/sync-branches.mjs" -y
   ```
   > `--push` 옵션은 사용자가 명시적으로 요청/전달한 경우에만 추가합니다. 지정하면 `main`뿐 아니라 동기화를 마친 브랜치 중 원격에 같은 이름이 있는 것을 모두 push합니다.
3. **Stage 2 검증 및 중단 조건**:
   ```powershell
   git status --short --branch ; git branch -vv
   ```
   - 병합 충돌(`exit code 1`)이나 오류 발생 시 스크립트가 자동 `--abort` 원복한 상태를 보고하고 수동 충돌 해결 방법을 안내한 뒤 **즉시 중단**합니다(Stage 3 미실행).

---

### Stage 3: 사전 검증 및 운영 배포 (`deploy`)

1. **실행 브랜치(`main`) · 워크트리 확인**:
   - 현재 브랜치가 `main`이 아닌 경우(`--preview` 단독 요청 제외):
     - `git worktree list --porcelain`으로 `main` 브랜치가 체크아웃된 워크트리 경로를 확인합니다.
     - `main` 워크트리가 존재하고 깨끗하면 해당 워크트리 경로에서 Stage 3을 실행합니다.
     - 단일 워크트리 저장소이고 현재 작업 트리가 깨끗하면 `git switch main` 후 진행합니다.
     - `main` 워크트리가 dirty이거나 안전하게 전환할 수 없으면 `--allow-branch` / `--allow-dirty`로 우회하지 말고 **즉시 중단**합니다.
2. **배포 드라이런 (필수)**:
   ```powershell
   npm run deploy:dry
   ```
   - `-a`를 받았다면 `--android`, `-g`를 받았다면 `--play`를 붙여 `node scripts/deploy.mjs --android --play --dry-run`처럼 실행합니다(받은 것만). 자동 감지된 웹/서버 대상에 앱이 추가됩니다.
   - `앱 테스터에게 전달하지 않은 앱 변경이 Google Play에 올라갑니다` 경고가 나오면 승인 요청과 최종 보고에 함께 알립니다.
   - `-a` 없이 `Android 앱 테스터`에 `앱 재빌드 필요`가 표시되면 배포는 계속하고 최종 보고에 알립니다. 서버·규칙도 바뀌었다면 설치된 구버전 앱이 계속 동작하는지 함께 확인합니다.
   - 사용자가 `--all`, `--workers`, `--hosting`, `--firestore`, `--rules`, `--indexes`, `--preview [채널]`, `--check` 등 `deploy` 옵션을 전달한 경우:
     ```powershell
     node scripts/deploy.mjs <전달 옵션> --dry-run
     ```
   - **드라이런 모드 (`-n`)**라면 3단계 드라이런 결과를 종합 보고하고 종료합니다(`-t`가 있으면 Stage 4 드라이런까지 포함).
   - **변경 대상이 없는 경우**(`--all`이나 개별 타겟 플래그 미지정 시): Stage 1·2 완료 + `Skipped (마지막 배포 이후 변경된 타겟 없음)`으로 정상 종료합니다(`-g`가 있으면 Stage 3-2, `-t`가 있으면 Stage 4 실행 후 종료).
3. **배포 실행**:
   - **기본 모드**: `deploy` 스킬 형식대로 브랜치·배포 대상·의존성 동기화·사전 검증 예정 내역을 제시하고 `ask_question`(단일 선택)으로 승인을 받은 뒤 `node scripts/deploy.mjs <전달 옵션> -f`를 실행합니다.
   - **자동 모드 (`-f` / `-y`)**: 확인 질문 없이 `node scripts/deploy.mjs <전달 옵션> -f`를 즉시 실행합니다(`--check` 전용 지정 시 `-f` 불필요).
4. **배포 후 검증**:
   - `npm run deploy:dry`로 방금 배포한 타겟에 변경 없음이 기록되는지 확인합니다.
   - 배포 대상에 따라 운영 엔드포인트 HTTP 200 응답을 확인합니다:
     - Workers 포함 시: `https://api.ohmyscrap.app/health` (`{"status":"ok","service":"oh-my-scrap-proxy"}`)
     - Hosting 포함 시: `https://ohmyscrap.app`
     - 앱 테스터 포함 시(`-a`): 출력의 `uploaded new release`와 `distributed to testers` 확인
     - Google Play 포함 시(`-g`): `Google Play internal 트랙에 올림` 확인 (`초안`이면 Play Console에서 출시가 필요하다고 보고)
     - Play 업로드만 실패했다면 앞선 배포는 성공으로 보고하고 `main`에서 `node scripts/deploy.mjs --play` 재실행을 안내

---

### Stage 3-2: 비공개 테스트 교체 (`-g` / `--play` 지정 시에만)

Stage 3이 성공하거나 `Skipped`된 뒤 `main` 워크트리에서 실행합니다. 새로 빌드하지 않고 `internal` 트랙의 최신 버전을 `alpha`로 옮깁니다. 이번에 새 빌드가 없어도 `alpha`가 `internal`보다 뒤처져 있으면 옮깁니다.

```powershell
npm run android:promote -- --list
npm run android:promote -- --to alpha -n
npm run android:promote -- --to alpha -f
```

- **기본 모드**: `-n` 결과(버전)를 보여주고 승인받은 뒤 `-f`를 실행합니다. **자동 모드**: 바로 실행합니다. **드라이런 모드**: `-n`까지만 실행합니다(이번 실행에서 올릴 버전은 아직 `internal`에 없으므로 예정 버전을 함께 알립니다).
- Play 업로드가 실패했다면 이전 버전이 옮겨지지 않도록 건너뜁니다.
- `alpha`에 이미 같은 버전이 있으면 `Skipped`로 기록합니다.
- 결과가 `초안`이면 Play Console에서 검토 전송이 필요하다고 보고합니다. 운영(`production`) 출시는 `-g`에 포함하지 않습니다.
- 실행 뒤 `--list`로 `alpha`의 버전을 확인합니다.

---

### Stage 4: 할 일 문서 현행화 · 전파 (`sync-todo`, `-t` / `--todo` 지정 시에만)

배포 결과를 문서에 담아야 하므로 Stage 3이 성공하거나 `Skipped`된 뒤에 실행합니다. 대상은 Git 무시 폴더라 커밋이나 재배포가 필요하지 않습니다.

1. 처음 작업하던 워크트리에서 `sync-todo` 스킬을 실행합니다.
   - **기본 모드**: 현행화 내용을 제시하고 승인받은 뒤 수정·전파합니다.
   - **자동 모드 (`-f` / `-y`)**: `sync-todo -f`로 실행합니다.
   - **드라이런 모드 (`-n`)**: `sync-todo -n`으로 고칠 내용과 전파 예정 작업만 보고합니다.
2. 실패하거나 사용자 확인이 필요한 충돌이 있으면 앞 단계의 배포는 성공으로 보고하고, 이어서 실행할 `/sync-todo`를 안내합니다.

---

## 3. 옵션 전달 규칙

| 구분 | 지원 옵션 | 전달 대상 |
| --- | --- | --- |
| **파이프라인 공통** | `-f`, `-y`, `--yes` | Stage 1(`-f`) · Stage 2(`-y`) · Stage 3(`-f`) · Stage 4(`-f`) 모두 자동 승인 |
| **시뮬레이션** | `-n`, `--dry-run` | 3단계 모두 드라이런만 수행 (커밋·병합·배포 미실행) |
| **앱 테스터** | `-a`, `--android` | Stage 1 `deploy.mjs --bump-android` · Stage 3 `deploy.mjs --android` |
| **Google Play** | `-g`, `--play` | Stage 1 `deploy.mjs --bump-android` · Stage 3 `deploy.mjs --play` · Stage 3-2 `android:promote -- --to alpha` |
| **할 일 문서** | `-t`, `--todo` | Stage 4 `sync-todo` 스킬 실행 (하위 스크립트에는 전달하지 않음) |
| **브랜치 동기화** | `-p`, `--push`, `--rebase`, `--no-ff`, `--no-pull`, `--fetch`, `--down-only` | Stage 2 `sync-branches.mjs`로 전달 |
| **배포 제어** | `--all`, `--firebase`, `--workers`, `--hosting`, `--firestore`, `--rules`, `--indexes`, `--preview [채널]`, `--expires <기간>`, `--check`, `--no-install`, `--no-health-check` | Stage 3 `scripts/deploy.mjs`로 전달 |

---

## 4. 불변 안전장치

1. **Fail-Fast**: 앞 단계의 실패·사용자 취소·충돌 발생 시 후속 단계는 절대 실행하지 않습니다.
2. **보호 플래그 임의 추가 금지**: `-f`/`-y` 자동 모드라도 `--allow-branch`, `--allow-dirty`, `--no-abort`는 사용자가 명시적으로 요청하지 않는 한 절대 추가하지 않습니다.
3. **원격 푸시·앱 전달 보수성**: `-a`와 `-g`가 모두 없으면 앱 버전을 올리지 않습니다. `-a`가 명시되지 않으면 앱 테스터에게 전달하지 않습니다. `--push`가 명시되지 않으면 `sync-branches`에서 임의로 `git push`를 수행하지 않습니다. `-g`가 명시되지 않으면 Google Play의 어떤 트랙도 바꾸지 않습니다. `-t`가 명시되지 않으면 할 일 문서를 수정하거나 전파하지 않습니다.
4. **AI 트레일러 금지**: 커밋 메시지에 `Co-Authored-By` 등 AI 공동 작성자 표기를 넣지 않습니다.

---

## 5. 최종 결과 보고 형식

실행 종료 후 아래 항목을 한눈에 보이게 요약합니다.

- **실행 모드**: 기본 / 자동(`-f`) / 드라이런(`-n`)
- **Stage 1 (커밋)**: 커밋 해시·제목(또는 `Skipped: 변경사항 없음`)
- **Stage 2 (브랜치 동기화)**: 동기화된 브랜치 목록, 최종 `main` HEAD, 원격 푸시 여부
- **Stage 3 (운영 배포)**: 배포 대상, 서비스/API URL 및 헬스체크 결과(또는 `Skipped: 변경 타겟 없음`)
- **앱 테스터**: 전달한 버전과 설치 링크, 또는 `재빌드 필요(-a 미지정)` / `변경 없음`
- **Google Play**: 내부 테스트 업로드 결과(출시/초안), 비공개 테스트(`alpha`)의 버전과 상태, 앱 테스터에서 확인하지 않은 변경 포함 여부, 또는 `미반영(-g 미지정)` / `변경 없음`
- **할 일 문서 (`-t` 지정 시)**: 바뀐 문서, 전파된 워크트리, 확인이 필요해 남겨둔 항목
- **중단 시(해당하는 경우)**: 실패한 단계, 원인, 현재 Git/워크트리 상태, 수동 조치 후 이어서 실행할 단일 스킬(`/sync-branches`, `/deploy` 또는 `/sync-todo`) 안내
