# scripts

로컬 개발·Git 워크트리 운영을 돕는 유틸리티 스크립트 디렉터리입니다.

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
