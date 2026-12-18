#!/usr/bin/env node
/**
 * main(기준 브랜치) 허브 기반 Git 브랜치 · 워크트리 일괄 동기화 스크립트.
 *
 * 기본 모드(4단계 수렴 동기화):
 *   1. 기준 브랜치(기본: main) pull --ff-only 최신화
 *   2. 작업 브랜치 순차 통합 (작업 브랜치 ← main 후 main ← 작업 브랜치)
 *   3. 최종 기준 브랜치로 모든 대상 브랜치 fast-forward 현행화
 *   4. (--push 지정 시) 기준 브랜치와 동기화된 브랜치 중 원격에 있는 것을 모두 push
 *
 * 단방향 모드(--down-only):
 *   기준 브랜치 → 나머지 브랜치 방향으로만 동기화
 *
 * 사용법:
 *   node scripts/sync-branches.mjs [옵션]
 *   npm run sync-branches
 */

import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import {
  inspectPackageDependencies,
  inspectWorktreeDependencies,
  formatDependencyIssues,
} from './deps-utils.mjs'

const USE_COLOR = process.stdout.isTTY && !process.env.NO_COLOR
const color = {
  reset: (s) => (USE_COLOR ? `\x1b[0m${s}\x1b[0m` : s),
  bold: (s) => (USE_COLOR ? `\x1b[1m${s}\x1b[0m` : s),
  dim: (s) => (USE_COLOR ? `\x1b[2m${s}\x1b[0m` : s),
  green: (s) => (USE_COLOR ? `\x1b[32m${s}\x1b[0m` : s),
  yellow: (s) => (USE_COLOR ? `\x1b[33m${s}\x1b[0m` : s),
  red: (s) => (USE_COLOR ? `\x1b[31m${s}\x1b[0m` : s),
  cyan: (s) => (USE_COLOR ? `\x1b[36m${s}\x1b[0m` : s),
}

const STATUS_BADGE = {
  integrated: color.green('✔ 통합'),
  updated: color.green('✔ 갱신'),
  'up-to-date': color.dim('· 최신'),
  kept: color.dim('· 유지'),
  pushed: color.green('✔ 푸시'),
  'dry-run': color.cyan('◎ 예정'),
  skipped: color.yellow('⊘ 건너뜀'),
  conflict: color.red('✖ 충돌'),
  error: color.red('✖ 오류'),
}

// 동기화를 정상적으로 마쳐 원격에 push 해도 되는 상태
const PUSHABLE_STATUSES = new Set(['updated', 'up-to-date'])

function printHelp() {
  console.log(`
${color.bold('Git 브랜치 · 워크트리 양방향 수렴 동기화 스크립트')}

${color.bold('사용법:')}
  node scripts/sync-branches.mjs [옵션]
  npm run sync-branches
  npm run sync-branches:dry

${color.bold('옵션:')}
  --base <브랜치>        허브 기준 브랜치 지정 (기본값: main → master → 현재 브랜치)
  --from <브랜치>        --base 의 별칭 (하위 호환)
  --strategy <방식>      작업 브랜치에 기준 반영 방식: merge | rebase | ff-only (기본값: merge)
  --rebase               --strategy rebase 의 단축 옵션
  --ff-only              --strategy ff-only 의 단축 옵션
  --no-ff                기준 브랜치로 병합 시 fast-forward 대신 머지 커밋 생성
  --down-only            기준 → 작업 브랜치 단방향 동기화만 수행 (기준으로 병합 안 함)
  --fetch                동기화 전 git fetch --all --prune 실행
  --pull                 기준 브랜치 git pull --ff-only 선행 (기본 활성화)
  --no-pull              기준 브랜치 자동 pull 건너뛰기
  --push                 통합 성공 후 기준 브랜치와 동기화된 브랜치 중 원격에 있는 것을 모두 push
  --only <a,b,...>       지정한 브랜치만 대상에 포함 (쉼표 구분, 여러 번 지정 가능)
  --exclude <a,b,...>    제외할 브랜치 이름 (쉼표 구분, 여러 번 지정 가능)
  --only-worktrees       워크트리에 체크아웃된 브랜치만 대상에 포함
  --autostash            하향 fast-forward / --down-only 시 변경사항 임시 stash 후 복원
                         (주의: 미커밋 변경이 있는 작업 브랜치는 WIP 보호로 main 병합 제외)
  --no-abort             충돌 발생 시 merge/rebase를 자동 중단하지 않고 유지
  --install              동기화 후 의존성 불일치가 감지된 워크트리에서 npm install 자동 실행
  -y, -f, --yes          실행 전 확인 프롬프트 생략
  -n, --dry-run          실제 변경 없이 적용 예정 내역만 미리보기
  -h, --help             도움말 출력

${color.bold('예시:')}
  npm run sync-branches:dry
  npm run sync-branches
  node scripts/sync-branches.mjs -y --push
  node scripts/sync-branches.mjs --only feat-a,feat-b --rebase -y
  node scripts/sync-branches.mjs --no-ff --push
  node scripts/sync-branches.mjs --down-only --no-pull
`.trim())
}

function readNextValue(argv, index, flagName) {
  const next = argv[index + 1]
  if (!next || next.startsWith('-')) {
    throw new Error(`${flagName} 옵션에는 유효한 값이 필요합니다.`)
  }
  return next
}

function addCommaSeparatedItems(targetSet, rawValue) {
  for (const item of rawValue.split(',').map((s) => s.trim()).filter(Boolean)) {
    targetSet.add(item)
  }
}

function parseArgs(argv) {
  const options = {
    base: null,
    strategy: 'merge',
    noFf: false,
    downOnly: false,
    fetch: false,
    pull: true,
    push: false,
    autostash: false,
    onlyWorktrees: false,
    only: new Set(),
    exclude: new Set(),
    noAbort: false,
    install: false,
    yes: false,
    dryRun: false,
    help: false,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    switch (arg) {
      case '-h':
      case '--help':
        options.help = true
        break
      case '-n':
      case '--dry-run':
        options.dryRun = true
        break
      case '-y':
      case '-f':
      case '--yes':
        options.yes = true
        break
      case '--fetch':
        options.fetch = true
        break
      case '--pull':
        options.pull = true
        break
      case '--no-pull':
        options.pull = false
        break
      case '--push':
        options.push = true
        break
      case '--no-ff':
        options.noFf = true
        break
      case '--down-only':
        options.downOnly = true
        break
      case '--autostash':
        options.autostash = true
        break
      case '--only-worktrees':
        options.onlyWorktrees = true
        break
      case '--no-abort':
        options.noAbort = true
        break
      case '--install':
        options.install = true
        break
      case '--rebase':
        options.strategy = 'rebase'
        break
      case '--ff-only':
        options.strategy = 'ff-only'
        break
      case '--base':
      case '--from': {
        options.base = readNextValue(argv, i, arg)
        i += 1
        break
      }
      case '--strategy': {
        const next = readNextValue(argv, i, '--strategy')
        if (!['merge', 'rebase', 'ff-only'].includes(next)) {
          throw new Error('--strategy 값은 merge, rebase, ff-only 중 하나여야 합니다.')
        }
        options.strategy = next
        i += 1
        break
      }
      case '--only': {
        const next = readNextValue(argv, i, '--only')
        addCommaSeparatedItems(options.only, next)
        i += 1
        break
      }
      case '--exclude': {
        const next = readNextValue(argv, i, '--exclude')
        addCommaSeparatedItems(options.exclude, next)
        i += 1
        break
      }
      default:
        throw new Error(`알 수 없는 옵션입니다: ${arg} (--help 로 사용법 확인)`)
    }
  }

  return options
}

function runGit(args, { cwd = process.cwd(), allowFailure = false } = {}) {
  try {
    const stdout = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    return { ok: true, stdout: stdout.trimEnd(), stderr: '' }
  } catch (err) {
    const stderr = (err.stderr || err.message || '').toString().trim()
    const stdout = (err.stdout || '').toString().trim()
    if (allowFailure) {
      return { ok: false, stdout, stderr, status: err.status ?? 1 }
    }
    throw new Error(`git ${args.join(' ')} 실패: ${stderr || stdout}`)
  }
}

function parseWorktrees(repoRoot) {
  const { stdout } = runGit(['worktree', 'list', '--porcelain'], { cwd: repoRoot })
  const blocks = stdout.split(/\r?\n\r?\n/).filter(Boolean)
  return blocks.map((block) => {
    const entry = {
      path: '',
      head: '',
      branch: null,
      detached: false,
      bare: false,
      locked: false,
      prunable: false,
    }
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) {
        entry.path = path.resolve(line.slice('worktree '.length).trim())
      } else if (line.startsWith('HEAD ')) {
        entry.head = line.slice('HEAD '.length).trim()
      } else if (line.startsWith('branch ')) {
        const ref = line.slice('branch '.length).trim()
        entry.branch = ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref
      } else if (line === 'detached') {
        entry.detached = true
      } else if (line === 'bare') {
        entry.bare = true
      } else if (line === 'locked' || line.startsWith('locked ')) {
        entry.locked = true
      } else if (line === 'prunable' || line.startsWith('prunable ')) {
        entry.prunable = true
      }
    }
    return entry
  })
}

function listLocalBranches(repoRoot) {
  const { stdout } = runGit(['for-each-ref', '--format=%(refname:short)', 'refs/heads/'], {
    cwd: repoRoot,
  })
  return stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function branchExists(repoRoot, branch) {
  return runGit(['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], {
    cwd: repoRoot,
    allowFailure: true,
  }).ok
}

function getShortHash(repoRoot, ref) {
  return runGit(['rev-parse', '--short', ref], { cwd: repoRoot }).stdout.trim()
}

function isAncestor(repoRoot, ancestor, descendant) {
  return runGit(['merge-base', '--is-ancestor', ancestor, descendant], {
    cwd: repoRoot,
    allowFailure: true,
  }).ok
}

function getAheadBehind(repoRoot, source, target) {
  // left = source에만 있는 커밋 수 (target이 뒤처진 수), right = target에만 있는 커밋 수
  const { stdout } = runGit(['rev-list', '--left-right', '--count', `${source}...${target}`], {
    cwd: repoRoot,
  })
  const [behindStr = '0', aheadStr = '0'] = stdout.trim().split(/\s+/)
  return { behind: Number(behindStr), ahead: Number(aheadStr) }
}

function hasTrackedChanges(cwd) {
  const { stdout } = runGit(['status', '--porcelain', '--untracked-files=no'], { cwd })
  return stdout.trim().length > 0
}

function hasOperationInProgress(cwd) {
  const checks = ['MERGE_HEAD', 'REBASE_HEAD', 'CHERRY_PICK_HEAD']
  return checks.some(
    (ref) => runGit(['rev-parse', '-q', '--verify', ref], { cwd, allowFailure: true }).ok,
  )
}

function getUpstreamRef(cwd, branch) {
  const res = runGit(['rev-parse', '--abbrev-ref', `${branch}@{upstream}`], {
    cwd,
    allowFailure: true,
  })
  return res.ok ? res.stdout.trim() : null
}

function formatLocation(wtPath, mainRoot) {
  if (!wtPath) return '(워크트리 없음)'
  const rel = path.relative(mainRoot, wtPath)
  return rel ? rel.replace(/\\/g, '/') : '.'
}

function abortIfNeeded(cwd, strategy, noAbort) {
  if (noAbort) return false
  if (strategy === 'rebase') {
    const res = runGit(['rebase', '--abort'], { cwd, allowFailure: true })
    return res.ok
  }
  const inMerge = runGit(['rev-parse', '-q', '--verify', 'MERGE_HEAD'], {
    cwd,
    allowFailure: true,
  }).ok
  if (inMerge) {
    const res = runGit(['merge', '--abort'], { cwd, allowFailure: true })
    return res.ok
  }
  return false
}

function resolveBaseBranch(repoRoot, explicitBase, currentBranch) {
  if (explicitBase) return explicitBase
  if (branchExists(repoRoot, 'main')) return 'main'
  if (branchExists(repoRoot, 'master')) return 'master'
  return currentBranch !== 'HEAD' ? currentBranch : null
}

async function askConfirm(question) {
  if (!process.stdin.isTTY) {
    return { confirmed: false, nonInteractive: true }
  }
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  try {
    const raw = await rl.question(question)
    const answer = raw.trim().toLowerCase()
    return {
      confirmed: answer === '' || answer === 'y' || answer === 'yes',
      nonInteractive: false,
    }
  } finally {
    rl.close()
  }
}

/**
 * 양방향 동기화 전에 기준 브랜치(base) 워크트리 상태를 검증합니다.
 */
function validateBaseWorktree(base, baseWt, options) {
  if (!baseWt) {
    console.error(
      color.red(
        `오류: 기준 브랜치 '${base}' 가 체크아웃된 워크트리가 없어 양방향 통합을 진행할 수 없습니다.`,
      ),
    )
    console.error(
      color.dim('  단방향 동기화만 필요하면 --down-only 옵션을 사용하세요.'),
    )
    process.exit(1)
  }
  if (baseWt.locked) {
    console.error(color.red(`오류: 기준 브랜치 '${base}' 워크트리가 잠겨(locked) 있어 진행할 수 없습니다.`))
    process.exit(1)
  }
  if (baseWt.prunable) {
    console.error(
      color.red(`오류: 기준 브랜치 '${base}' 워크트리 경로가 유실(prunable)되어 진행할 수 없습니다.`),
    )
    process.exit(1)
  }
  if (hasOperationInProgress(baseWt.path)) {
    console.error(
      color.red(`오류: 기준 브랜치 '${base}' 워크트리에 진행 중인 merge/rebase 작업이 있습니다.`),
    )
    process.exit(1)
  }
  if (hasTrackedChanges(baseWt.path)) {
    if (options.dryRun) {
      console.log(
        color.yellow(
          `  주의: 기준 브랜치 '${base}' 워크트리에 커밋되지 않은 변경사항이 있습니다. 실제 실행 전 먼저 정리해야 합니다.`,
        ),
      )
    } else {
      console.error(
        color.red(
          `오류: 기준 브랜치 '${base}' 워크트리에 커밋되지 않은 변경사항이 있습니다. 먼저 커밋하거나 정리하세요.`,
        ),
      )
      process.exit(1)
    }
  }
}

/**
 * 선택적 fetch 및 기준 브랜치 fast-forward pull 을 수행합니다.
 */
function runFetchAndPull({ repoRoot, base, baseWt, options }) {
  if (options.fetch) {
    if (options.dryRun) {
      console.log(color.dim('  [DRY-RUN] git fetch --all --prune 실행 예정'))
    } else {
      console.log(color.dim('  원격 저장소 fetch 중...'))
      runGit(['fetch', '--all', '--prune'], { cwd: repoRoot })
    }
  }

  if (!options.pull) {
    console.log(color.dim(`  --no-pull 지정으로 '${base}' pull 을 건너뜁니다.`))
    return
  }

  if (!baseWt) {
    console.log(
      color.yellow(`  주의: 기준 브랜치 '${base}' 가 체크아웃된 워크트리가 없어 pull 을 건너뜁니다.`),
    )
    return
  }

  if (hasTrackedChanges(baseWt.path)) {
    console.log(
      color.yellow(`  주의: 기준 브랜치 '${base}' 워크트리에 변경사항이 있어 pull 을 건너뜁니다.`),
    )
    return
  }

  const upstream = getUpstreamRef(baseWt.path, base)
  if (!upstream) {
    console.log(color.dim(`  기준 브랜치 '${base}' 에 업스트림이 없어 pull 을 건너뜁니다.`))
    return
  }

  if (options.dryRun) {
    console.log(color.dim(`  [DRY-RUN] '${base}' 에서 git pull --ff-only 예정 (${upstream})`))
    const { ahead: remoteAhead } = getAheadBehind(repoRoot, base, upstream)
    if (remoteAhead > 0) {
      console.log(
        color.yellow(
          `  참고: 원격 '${upstream}' 이 +${remoteAhead} 커밋 앞서 있어 실제 실행 시 pull 후 분기 상태가 달라질 수 있습니다.`,
        ),
      )
    }
    return
  }

  const beforeHash = getShortHash(repoRoot, base)
  console.log(color.dim(`  '${base}' pull 중 (${upstream})...`))
  const pullRes = runGit(['pull', '--ff-only'], { cwd: baseWt.path, allowFailure: true })
  if (!pullRes.ok) {
    console.error(color.red(`오류: 기준 브랜치 '${base}' pull 실패: ${pullRes.stderr || pullRes.stdout}`))
    console.error(
      color.dim(
        `  원격 브랜치와 분기되었거나 fast-forward 할 수 없습니다. 수동 정리 후 재실행하거나 --no-pull 옵션을 사용하세요.`,
      ),
    )
    process.exit(1)
  }

  const afterHash = getShortHash(repoRoot, base)
  if (beforeHash !== afterHash) {
    console.log(color.green(`  ✔ '${base}' 최신화 완료 (${beforeHash} → ${afterHash})`))
  } else {
    console.log(color.dim(`  · '${base}' 이미 원격과 동일 (${afterHash})`))
  }
}

/**
 * 워크트리에 체크아웃된 브랜치를 기준 브랜치(source)로 하향 동기화합니다.
 */
function syncWorktreeBranch({ branch: _branch, wt, source, options, behind, ahead }) {
  const cwd = wt.path

  if (wt.locked) {
    return { status: 'skipped', reason: '잠긴(locked) 워크트리' }
  }
  if (wt.prunable) {
    return { status: 'skipped', reason: '경로가 유실된(prunable) 워크트리' }
  }
  if (hasOperationInProgress(cwd)) {
    return { status: 'skipped', reason: '진행 중인 merge/rebase 작업이 있음' }
  }

  const dirty = hasTrackedChanges(cwd)
  if (dirty && !options.autostash) {
    return {
      status: 'skipped',
      reason: '커밋되지 않은 변경사항 있음 (--autostash 로 자동 보관 가능)',
    }
  }

  const canFastForward = ahead === 0
  if (options.strategy === 'ff-only' && !canFastForward) {
    return {
      status: 'skipped',
      reason: `분기됨 (+${ahead}/-${behind}, --ff-only 전략)`,
    }
  }

  if (options.dryRun) {
    const action = canFastForward
      ? `fast-forward 예정 (-${behind})`
      : options.strategy === 'rebase'
        ? `rebase 예정 (+${ahead}/-${behind})`
        : `merge 예정 (+${ahead}/-${behind})`
    const stashNote = dirty ? ' [autostash]' : ''
    return { status: 'dry-run', reason: `${action}${stashNote}` }
  }

  let stashed = false
  if (dirty && options.autostash) {
    const stashRes = runGit(
      ['stash', 'push', '-m', `sync-branches: auto-stash before syncing ${source}`],
      { cwd, allowFailure: true },
    )
    if (!stashRes.ok) {
      return { status: 'error', reason: `autostash 실패: ${stashRes.stderr}` }
    }
    stashed = !stashRes.stdout.includes('No local changes to save')
  }

  let syncRes
  let actionLabel = ''
  if (canFastForward) {
    actionLabel = 'fast-forward'
    syncRes = runGit(['merge', '--ff-only', source], { cwd, allowFailure: true })
  } else if (options.strategy === 'rebase') {
    actionLabel = 'rebase'
    syncRes = runGit(['rebase', source], { cwd, allowFailure: true })
  } else {
    actionLabel = 'merge'
    syncRes = runGit(['merge', '--no-edit', source], { cwd, allowFailure: true })
  }

  let result
  if (syncRes.ok) {
    const delta = ahead > 0 ? `+${ahead}/-${behind} 반영` : `-${behind} 반영`
    result = {
      status: 'updated',
      reason: `${actionLabel} 완료 (${delta})`,
    }
  } else {
    const aborted = abortIfNeeded(cwd, canFastForward ? 'merge' : options.strategy, options.noAbort)
    const detail = aborted
      ? '충돌 발생 → 자동 원복됨 (수동 해결 필요)'
      : options.noAbort
        ? '충돌 발생 (--no-abort로 충돌 상태 유지)'
        : `실패: ${(syncRes.stderr || syncRes.stdout).split(/\r?\n/)[0]}`
    result = { status: 'conflict', reason: detail }
  }

  if (stashed) {
    const popRes = runGit(['stash', 'pop'], { cwd, allowFailure: true })
    if (!popRes.ok) {
      result.reason += ' (주의: stash pop 충돌 발생, 수동 확인 필요)'
      if (result.status === 'updated') result.status = 'conflict'
    }
  }

  return result
}

function syncNonWorktreeBranch({ repoRoot, branch, source, ahead, behind, options }) {
  if (ahead === 0) {
    if (options.dryRun) {
      return { status: 'dry-run', reason: `fast-forward 예정 (-${behind})` }
    }
    const res = runGit(['branch', '-f', branch, source], { cwd: repoRoot, allowFailure: true })
    if (!res.ok) {
      return { status: 'error', reason: `브랜치 갱신 실패: ${res.stderr}` }
    }
    return { status: 'updated', reason: `fast-forward 완료 (-${behind} 반영)` }
  }

  return {
    status: 'skipped',
    reason: `워크트리 미연결 & 분기됨 (+${ahead}/-${behind}, 직접 checkout 후 병합 필요)`,
  }
}

/**
 * 워크트리의 하향 fast-forward 준비 상태를 미리 점검합니다 (계획/드라이런 표시용).
 */
function inspectCatchUpReadiness(wt, options) {
  if (!wt) return { ok: true, note: '' }
  if (wt.locked) return { ok: false, reason: '잠긴(locked) 워크트리' }
  if (wt.prunable) return { ok: false, reason: '경로가 유실된(prunable) 워크트리' }
  if (hasOperationInProgress(wt.path)) {
    return { ok: false, reason: '진행 중인 merge/rebase 작업이 있음' }
  }
  if (hasTrackedChanges(wt.path)) {
    if (!options.autostash) {
      return {
        ok: false,
        reason: '커밋되지 않은 변경사항 있음 (--autostash 로 자동 보관 가능)',
      }
    }
    return { ok: true, note: ' [autostash]' }
  }
  return { ok: true, note: '' }
}

/**
 * 양방향 동기화 실행 계획을 사전에 분석하고 정렬합니다.
 */
function planBidirectionalSync({ repoRoot, base, targetBranches, worktreeByBranch, mainRoot, options }) {
  const integrateQueue = []
  const preSkippedPhase1 = []
  const standbyBranches = []

  for (const branch of targetBranches) {
    const wt = worktreeByBranch.get(branch) || null
    const location = formatLocation(wt?.path, mainRoot)
    const { behind, ahead } = getAheadBehind(repoRoot, base, branch)

    if (ahead === 0) {
      standbyBranches.push({ branch, wt, location, behind, ahead })
      continue
    }

    if (wt?.locked) {
      preSkippedPhase1.push({ branch, location, status: 'skipped', reason: '잠긴(locked) 워크트리' })
      continue
    }
    if (wt?.prunable) {
      preSkippedPhase1.push({
        branch,
        location,
        status: 'skipped',
        reason: '경로가 유실된(prunable) 워크트리',
      })
      continue
    }
    if (wt && hasOperationInProgress(wt.path)) {
      preSkippedPhase1.push({
        branch,
        location,
        status: 'skipped',
        reason: '진행 중인 merge/rebase 작업이 있음',
      })
      continue
    }
    if (wt && hasTrackedChanges(wt.path)) {
      // WIP 보호: --autostash 여부와 무관하게 미커밋 작업이 있는 브랜치는 main 통합에서 제외
      preSkippedPhase1.push({
        branch,
        location,
        status: 'skipped',
        reason: `커밋되지 않은 변경사항 있음 (WIP 보호: ${base} 병합 제외)`,
      })
      continue
    }
    if (!wt && behind > 0) {
      preSkippedPhase1.push({
        branch,
        location,
        status: 'skipped',
        reason: `워크트리 미연결 & 분기됨 (+${ahead}/-${behind}, 직접 checkout 후 병합 필요)`,
      })
      continue
    }
    if (wt && behind > 0 && options.strategy === 'ff-only') {
      preSkippedPhase1.push({
        branch,
        location,
        status: 'skipped',
        reason: `분기됨 (+${ahead}/-${behind}, --ff-only 전략)`,
      })
      continue
    }

    integrateQueue.push({ branch, wt, location, behind, ahead })
  }

  // behind === 0 브랜치를 먼저 처리해 불필요한 머지 커밋 생성을 최소화하고,
  // 동일 조건에서는 워크트리 미연결(!wt) 브랜치를 우선해 분기 전 통합 기회를 확보
  integrateQueue.sort((a, b) => {
    const aZero = a.behind === 0 ? 0 : 1
    const bZero = b.behind === 0 ? 0 : 1
    if (aZero !== bZero) return aZero - bZero
    if (aZero === 0) {
      const aNoWt = a.wt ? 1 : 0
      const bNoWt = b.wt ? 1 : 0
      if (aNoWt !== bNoWt) return aNoWt - bNoWt
    }
    return a.branch.localeCompare(b.branch)
  })

  return { integrateQueue, preSkippedPhase1, standbyBranches }
}

function formatIntegrationPlannedReason(item, base, options) {
  const baseMergeLabel = options.noFf ? '--no-ff' : 'fast-forward'
  if (item.behind === 0) {
    return `${base} ← ${item.branch} (${baseMergeLabel}, +${item.ahead})`
  }
  const stepLabel = options.strategy === 'rebase' ? 'rebase' : 'merge'
  return `${stepLabel}(${item.branch} ← ${base}) + ${base} ← ${item.branch} (${baseMergeLabel}, +${item.ahead}/-${item.behind})`
}

function printResultRows(rows) {
  if (rows.length === 0) return
  const maxBranchLen = Math.max(...rows.map((r) => r.branch.length), 8)
  for (const r of rows) {
    const badge = STATUS_BADGE[r.status] || r.status
    const name = r.branch.padEnd(maxBranchLen)
    console.log(`  ${badge}  ${color.bold(name)}  ${color.dim(r.location)}  ${r.reason}`)
  }
}

/**
 * 실행 전(또는 --dry-run 시) 단계별 계획을 출력하고 예정 결과 요약 통계를 반환합니다.
 */
function printBidirectionalPlan({ repoRoot, base, plan, options }) {
  const { integrateQueue, preSkippedPhase1, standbyBranches } = plan
  const baseWillAdvance = integrateQueue.length > 0

  console.log('')
  console.log(color.bold(`[1단계: 작업 브랜치 → ${base} 순차 통합]`))
  const phase1Rows = [
    ...integrateQueue.map((item) => ({
      branch: item.branch,
      location: item.location,
      status: 'dry-run',
      reason: formatIntegrationPlannedReason(item, base, options),
    })),
    ...preSkippedPhase1,
  ]
  if (phase1Rows.length === 0) {
    console.log(color.dim(`  통합할 작업 브랜치가 없습니다 (${base} 보다 앞선 브랜치 없음).`))
  } else {
    printResultRows(phase1Rows)
  }

  console.log('')
  console.log(color.bold(`[2단계: 최종 전 브랜치 현행화 (${base} → 모든 대상 브랜치)]`))
  const phase2Rows = []
  for (const item of integrateQueue) {
    const isLastFf =
      !options.noFf && item === integrateQueue[integrateQueue.length - 1]
    if (isLastFf) {
      phase2Rows.push({
        branch: item.branch,
        location: item.location,
        status: 'up-to-date',
        reason: `통합 직후 최종 ${base} 와 동일`,
      })
    } else {
      phase2Rows.push({
        branch: item.branch,
        location: item.location,
        status: 'dry-run',
        reason: `통합 후 최종 ${base} fast-forward 맞춤 예정`,
      })
    }
  }

  for (const item of standbyBranches) {
    if (item.behind === 0 && !baseWillAdvance) {
      phase2Rows.push({
        branch: item.branch,
        location: item.location,
        status: 'up-to-date',
        reason: '이미 최신',
      })
      continue
    }

    const readiness = inspectCatchUpReadiness(item.wt, options)
    if (!readiness.ok) {
      phase2Rows.push({
        branch: item.branch,
        location: item.location,
        status: 'skipped',
        reason: readiness.reason,
      })
      continue
    }

    const behindLabel = item.behind > 0 ? `(-${item.behind} + 1단계 반영분)` : '(1단계 반영분)'
    phase2Rows.push({
      branch: item.branch,
      location: item.location,
      status: 'dry-run',
      reason: `fast-forward 예정 ${behindLabel}${readiness.note}`,
    })
  }

  for (const skipped of preSkippedPhase1) {
    phase2Rows.push({
      branch: skipped.branch,
      location: skipped.location,
      status: 'kept',
      reason: '1단계 통합 제외로 현행화 유지',
    })
  }

  if (phase2Rows.length === 0) {
    console.log(color.dim('  대상 브랜치가 없습니다.'))
  } else {
    printResultRows(phase2Rows)
  }

  if (options.push) {
    printPushPlan({ repoRoot, base, rows: phase2Rows, baseWillAdvance, title: '[3단계: 원격 푸시]' })
  }

  return { phase1Rows, phase2Rows }
}

async function confirmExecution(options, needsConfirmation) {
  if (!needsConfirmation || options.yes) return

  console.log('')
  const res = await askConfirm(color.bold('위 계획대로 진행할까요? [Y/n]: '))
  if (res.nonInteractive) {
    console.error(color.red('오류: 비대화형 환경에서는 -y (또는 -f) 옵션이 필요합니다.'))
    process.exit(1)
  }
  if (!res.confirmed) {
    console.log(color.yellow('작업을 취소했습니다.'))
    process.exit(0)
  }
}

/**
 * 2·3단계(작업 브랜치 → base 순차 통합 + 최종 base 기준 전 브랜치 fast-forward 현행화)를 실행합니다.
 */
function executeBidirectionalSync({
  repoRoot,
  base,
  baseWt,
  targetBranches,
  worktreeByBranch,
  mainRoot,
  options,
  plan,
}) {
  const { integrateQueue, preSkippedPhase1 } = plan
  const failedOrSkippedForPhase2 = new Set(preSkippedPhase1.map((item) => item.branch))
  const phase1Results = [...preSkippedPhase1]

  // Phase 1: 작업 브랜치 → base 순차 통합
  for (const item of integrateQueue) {
    const { branch, wt, location } = item
    const { behind, ahead } = getAheadBehind(repoRoot, base, branch)

    if (ahead === 0) {
      phase1Results.push({
        branch,
        location,
        status: 'up-to-date',
        reason: `이미 ${base} 에 포함됨`,
      })
      continue
    }

    let stepPerformed = false
    let stepLabel = ''
    if (behind > 0) {
      if (!wt) {
        phase1Results.push({
          branch,
          location,
          status: 'skipped',
          reason: `앞선 통합으로 분기됨 (+${ahead}/-${behind}, 워크트리 미연결로 수동 병합 필요)`,
        })
        failedOrSkippedForPhase2.add(branch)
        continue
      }
      if (options.strategy === 'ff-only') {
        phase1Results.push({
          branch,
          location,
          status: 'skipped',
          reason: `앞선 통합으로 분기됨 (+${ahead}/-${behind}, --ff-only 전략)`,
        })
        failedOrSkippedForPhase2.add(branch)
        continue
      }

      stepLabel = options.strategy === 'rebase' ? 'rebase' : 'merge'
      const syncCmd =
        options.strategy === 'rebase' ? ['rebase', base] : ['merge', '--no-edit', base]
      const syncRes = runGit(syncCmd, { cwd: wt.path, allowFailure: true })
      if (!syncRes.ok) {
        const aborted = abortIfNeeded(wt.path, options.strategy, options.noAbort)
        const detail = aborted
          ? `${stepLabel} 충돌 발생 → 자동 원복됨 (수동 해결 필요)`
          : options.noAbort
            ? `${stepLabel} 충돌 발생 (--no-abort로 충돌 상태 유지)`
            : `${stepLabel} 실패: ${(syncRes.stderr || syncRes.stdout).split(/\r?\n/)[0]}`
        phase1Results.push({ branch, location, status: 'conflict', reason: detail })
        failedOrSkippedForPhase2.add(branch)
        continue
      }
      stepPerformed = true
    }

    // rebase로 모든 커밋이 이미 base에 흡수되어 ahead === 0이 된 경우 안전하게 종료
    const postStep = getAheadBehind(repoRoot, base, branch)
    if (postStep.ahead === 0 && postStep.behind === 0) {
      phase1Results.push({
        branch,
        location,
        status: 'up-to-date',
        reason: stepPerformed
          ? `${stepLabel} 후 ${base} 와 동일 (모든 변경 이미 포함됨)`
          : `이미 ${base} 와 동일`,
      })
      continue
    }

    const baseMergeArgs = options.noFf
      ? ['merge', '--no-ff', '--no-edit', branch]
      : ['merge', '--ff-only', branch]
    const baseMergeLabel = options.noFf ? '--no-ff' : 'fast-forward'
    const baseMergeRes = runGit(baseMergeArgs, { cwd: baseWt.path, allowFailure: true })

    if (!baseMergeRes.ok) {
      const aborted = abortIfNeeded(baseWt.path, 'merge', options.noAbort)
      const inMerge = runGit(['rev-parse', '-q', '--verify', 'MERGE_HEAD'], {
        cwd: baseWt.path,
        allowFailure: true,
      }).ok
      const isConflict = aborted || inMerge
      const firstLine = (baseMergeRes.stderr || baseMergeRes.stdout).split(/\r?\n/)[0]
      const detail = aborted
        ? `${base} 병합 충돌 발생 → 자동 원복됨`
        : inMerge && options.noAbort
          ? `${base} 병합 충돌 발생 (--no-abort로 충돌 상태 유지)`
          : `${base} 병합 실패: ${firstLine}`
      phase1Results.push({
        branch,
        location,
        status: isConflict ? 'conflict' : 'error',
        reason: detail,
      })
      failedOrSkippedForPhase2.add(branch)
      continue
    }

    const reason = stepPerformed
      ? `${stepLabel}(${branch} ← ${base}) + ${base} ← ${branch} (${baseMergeLabel}, +${ahead}/-${behind})`
      : `${base} ← ${branch} (${baseMergeLabel}, +${ahead})`

    phase1Results.push({
      branch,
      location,
      status: 'integrated',
      reason,
    })
  }

  // Phase 2: 최종 base 커밋으로 전 브랜치 fast-forward 현행화
  const phase2Results = []
  for (const branch of targetBranches) {
    const wt = worktreeByBranch.get(branch) || null
    const location = formatLocation(wt?.path, mainRoot)

    if (failedOrSkippedForPhase2.has(branch)) {
      phase2Results.push({
        branch,
        location,
        status: 'kept',
        reason: '1단계 통합 제외/실패로 상태 유지',
      })
      continue
    }

    const { behind, ahead } = getAheadBehind(repoRoot, base, branch)
    if (behind === 0) {
      const reason =
        ahead === 0
          ? `최종 ${base} 와 동일`
          : `이미 최신 (${base} 포함, +${ahead} 커밋 앞섬)`
      phase2Results.push({ branch, location, status: 'up-to-date', reason })
      continue
    }

    if (ahead > 0) {
      phase2Results.push({
        branch,
        location,
        status: 'skipped',
        reason: `새 커밋(+${ahead}/-${behind})이 감지되어 2단계 자동 현행화 제외`,
      })
      continue
    }

    if (isAncestor(repoRoot, base, branch)) {
      phase2Results.push({
        branch,
        location,
        status: 'up-to-date',
        reason: `최종 ${base} 와 동일`,
      })
      continue
    }

    const res = wt
      ? syncWorktreeBranch({ branch, wt, source: base, options, behind, ahead: 0 })
      : syncNonWorktreeBranch({ repoRoot, branch, source: base, ahead: 0, behind, options })

    phase2Results.push({ branch, location, ...res })
  }

  return { phase1Results, phase2Results }
}

/**
 * 브랜치를 push 할 원격 대상을 찾습니다. 원격에 같은 이름의 브랜치가 있을 때만 반환합니다.
 * 업스트림 이름이 다른 경우(예: feat-a 가 origin/main 을 추적)는 다른 브랜치를 덮지 않도록 사용하지 않습니다.
 */
function resolvePushTarget(cwd, branch) {
  const configured = runGit(['config', '--get', `branch.${branch}.remote`], {
    cwd,
    allowFailure: true,
  })
  const remotes = [configured.ok ? configured.stdout.trim() : '', 'origin']
  for (const remote of remotes) {
    if (!remote || remote === '.') continue
    const ref = `refs/remotes/${remote}/${branch}`
    if (runGit(['rev-parse', '-q', '--verify', ref], { cwd, allowFailure: true }).ok) {
      return { remote, ref, label: `${remote}/${branch}` }
    }
  }
  return null
}

/**
 * 원격 푸시 예정 내역을 출력합니다 (기준 브랜치 + 동기화 대상 브랜치).
 */
function printPushPlan({ repoRoot, base, rows, baseWillAdvance, title }) {
  console.log('')
  console.log(color.bold(title))
  const planned = [{ branch: base, status: baseWillAdvance ? 'dry-run' : 'up-to-date' }, ...rows]
  printResultRows(
    planned.map(({ branch, status }) => {
      const row = { branch, location: '' }
      if (!PUSHABLE_STATUSES.has(status) && status !== 'dry-run') {
        return { ...row, status: 'skipped', reason: '동기화에서 제외되어 push 안 함' }
      }
      const target = resolvePushTarget(repoRoot, branch)
      if (!target) return { ...row, status: 'skipped', reason: '원격에 같은 이름의 브랜치 없음' }
      const { ahead } = getAheadBehind(repoRoot, target.ref, `refs/heads/${branch}`)
      if (ahead === 0 && status !== 'dry-run' && !baseWillAdvance) {
        return { ...row, status: 'up-to-date', reason: `${target.label} 과 동일` }
      }
      return { ...row, status: 'dry-run', reason: `→ ${target.label} (git push 예정)` }
    }),
  )
}

/**
 * 기준 브랜치와 동기화를 마친 브랜치 중 원격에 같은 이름의 브랜치가 있는 것을 모두 push 합니다.
 * 강제 push 는 하지 않으며, 원격이 앞서 있는 브랜치는 오류로 처리하고 나머지를 계속 진행합니다.
 */
function pushBranches({ repoRoot, base, results, hasFailure }) {
  console.log('')
  console.log(color.bold('[3단계: 원격 푸시]'))

  if (hasFailure) {
    console.log(color.yellow('  주의: 충돌 또는 오류가 발생해 원격 push 를 건너뜁니다.'))
    return { pushedCount: 0, errorCount: 0 }
  }

  const candidates = [{ branch: base, status: 'up-to-date' }, ...results]

  // 삭제됐거나 앞서 나간 원격 브랜치를 정확히 판별하도록 추적 정보를 먼저 갱신
  const remotes = new Set(
    candidates.map(({ branch }) => resolvePushTarget(repoRoot, branch)?.remote).filter(Boolean),
  )
  const failedRemotes = new Set()
  for (const remote of remotes) {
    if (!runGit(['fetch', '--prune', remote], { cwd: repoRoot, allowFailure: true }).ok) {
      failedRemotes.add(remote)
    }
  }

  const rows = candidates.map(({ branch, status }) => {
    const row = { branch, location: '' }
    if (!PUSHABLE_STATUSES.has(status)) {
      return { ...row, status: 'skipped', reason: '동기화에서 제외되어 push 안 함' }
    }
    const target = resolvePushTarget(repoRoot, branch)
    if (!target) return { ...row, status: 'skipped', reason: '원격에 같은 이름의 브랜치 없음' }
    if (failedRemotes.has(target.remote)) {
      return { ...row, status: 'error', reason: `원격 '${target.remote}' fetch 실패로 push 안 함` }
    }
    const { behind, ahead } = getAheadBehind(repoRoot, target.ref, `refs/heads/${branch}`)
    if (behind > 0) {
      return {
        ...row,
        status: 'error',
        reason: `${target.label} 에 로컬에 없는 커밋 ${behind}개가 있어 push 안 함`,
      }
    }
    if (ahead === 0) {
      return { ...row, status: 'up-to-date', reason: `${target.label} 과 동일` }
    }
    const res = runGit(['push', target.remote, `refs/heads/${branch}:refs/heads/${branch}`], {
      cwd: repoRoot,
      allowFailure: true,
    })
    if (!res.ok) {
      const lines = (res.stderr || res.stdout).split(/\r?\n/)
      const detail = lines.find((l) => /rejected|error:|fatal:/.test(l)) || lines[0]
      return { ...row, status: 'error', reason: `push 실패: ${detail.trim()}` }
    }
    return { ...row, status: 'pushed', reason: `→ ${target.label} (+${ahead} 커밋)` }
  })
  printResultRows(rows)

  const counts = countStatuses(rows)
  return { pushedCount: counts.pushed || 0, errorCount: counts.error || 0 }
}

/**
 * 단방향(--down-only) 동기화를 실행합니다.
 */
function executeDownOnlySync({ repoRoot, base, targetBranches, worktreeByBranch, mainRoot, options }) {
  const results = []
  for (const branch of targetBranches) {
    const wt = worktreeByBranch.get(branch) || null
    const location = formatLocation(wt?.path, mainRoot)

    const { behind, ahead } = getAheadBehind(repoRoot, base, branch)
    if (behind === 0) {
      const reason =
        ahead === 0 ? '이미 최신' : `이미 최신 (${base} 포함, +${ahead} 커밋 앞섬)`
      results.push({ branch, location, status: 'up-to-date', reason })
      continue
    }

    if (isAncestor(repoRoot, base, branch)) {
      results.push({ branch, location, status: 'up-to-date', reason: '이미 최신' })
      continue
    }

    const res = wt
      ? syncWorktreeBranch({ branch, wt, source: base, options, behind, ahead })
      : syncNonWorktreeBranch({ repoRoot, branch, source: base, ahead, behind, options })

    results.push({ branch, location, ...res })
  }
  return results
}

function printSkippedSpecialWorktrees(skippedSpecialWorktrees, mainRoot) {
  if (skippedSpecialWorktrees.length === 0) return
  console.log('')
  console.log(color.dim('  [제외된 특수 워크트리]'))
  for (const wt of skippedSpecialWorktrees) {
    const flags = [wt.detached && 'detached', wt.locked && 'locked', wt.bare && 'bare']
      .filter(Boolean)
      .join(', ')
    console.log(color.dim(`    - ${formatLocation(wt.path, mainRoot)} (${flags})`))
  }
}

/**
 * 기준·대상 브랜치의 워크트리를 순회하며 package.json/package-lock.json 대비 의존성 불일치를 점검합니다.
 */
function checkAndSyncWorktreeDependencies({
  baseWt,
  targetBranches,
  worktreeByBranch,
  mainRoot,
  options,
}) {
  const seenPaths = new Set()
  const worktreesToCheck = []
  const addWorktree = (wt) => {
    if (!wt || wt.bare || wt.prunable || !wt.path || !fs.existsSync(wt.path)) return
    const norm = process.platform === 'win32' ? wt.path.toLowerCase() : wt.path
    if (seenPaths.has(norm)) return
    seenPaths.add(norm)
    worktreesToCheck.push(wt)
  }

  addWorktree(baseWt)
  for (const branch of targetBranches) {
    addWorktree(worktreeByBranch.get(branch))
  }

  const issues = []
  for (const wt of worktreesToCheck) {
    const checks = inspectWorktreeDependencies(wt.path)
    for (const item of checks) {
      if (!item.report.ok) {
        issues.push({ wt, ...item })
      }
    }
  }

  if (issues.length === 0) {
    return { issueCount: 0, installErrors: 0 }
  }

  console.log('')
  console.log(color.bold('[의존성 동기화 필요]'))

  let installErrors = 0
  for (const issue of issues) {
    const loc = formatLocation(issue.dir, mainRoot)
    const branchName = issue.wt.branch || '(detached)'
    const detail = formatDependencyIssues(issue.report)
    console.log(`  ${color.yellow('! 주의')}  ${color.bold(branchName)}  ${color.dim(loc)}  ${detail}`)

    if (options.install) {
      if (options.dryRun) {
        console.log(color.dim(`    [DRY-RUN] (${loc}) $ npm install`))
      } else {
        console.log(color.cyan(`    ▸ npm install 실행 중 (${loc})...`))
        const res = spawnSync('npm', ['install'], {
          cwd: issue.dir,
          stdio: 'inherit',
          shell: true,
        })
        if (res.error || res.status !== 0) {
          installErrors += 1
          const errDetail = res.error ? res.error.message : `종료 코드 ${res.status}`
          console.log(color.red(`    ✖ 의존성 설치 실패 (${loc}): ${errDetail}`))
        } else {
          const post = inspectPackageDependencies(issue.dir)
          if (!post.ok) {
            installErrors += 1
            console.log(
              color.red(
                `    ✖ 의존성 설치 후에도 불일치 남음 (${loc}): ${formatDependencyIssues(post)}`,
              ),
            )
          } else {
            console.log(color.green(`    ✔ 의존성 설치 완료 (${loc})`))
          }
        }
      }
    }
  }

  if (!options.install) {
    console.log(
      color.dim(
        '  안내: 해당 워크트리에서 `npm install` 을 실행하거나 `node scripts/sync-branches.mjs --install` 옵션을 사용하세요.',
      ),
    )
  }

  return { issueCount: issues.length, installErrors }
}

function countStatuses(rows) {
  return rows.reduce((acc, r) => {
    acc[r.status] = (acc[r.status] || 0) + 1
    return acc
  }, {})
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(color.red(`오류: ${err.message}`))
    process.exit(1)
  }

  if (options.help) {
    printHelp()
    process.exit(0)
  }

  const repoRoot = runGit(['rev-parse', '--show-toplevel']).stdout.trim()
  const currentBranch = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoRoot }).stdout.trim()

  const base = resolveBaseBranch(repoRoot, options.base, currentBranch)
  if (!base) {
    console.error(
      color.red(
        '오류: 현재 detached HEAD 상태이며 main/master 브랜치를 찾을 수 없습니다. --base <브랜치> 로 지정하세요.',
      ),
    )
    process.exit(1)
  }

  if (!branchExists(repoRoot, base)) {
    console.error(color.red(`오류: 기준 브랜치 '${base}' 를 찾을 수 없습니다.`))
    process.exit(1)
  }

  if (options.only.size > 0) {
    const missingOnly = [...options.only].filter((b) => !branchExists(repoRoot, b))
    if (missingOnly.length > 0) {
      console.error(
        color.red(`오류: --only 로 지정한 브랜치를 찾을 수 없습니다: ${missingOnly.join(', ')}`),
      )
      process.exit(1)
    }
  }

  const worktrees = parseWorktrees(repoRoot)
  const mainRoot = worktrees[0]?.path || repoRoot
  const worktreeByBranch = new Map()
  const skippedSpecialWorktrees = []

  for (const wt of worktrees) {
    if (wt.branch) {
      worktreeByBranch.set(wt.branch, wt)
    } else if (wt.detached || wt.bare) {
      skippedSpecialWorktrees.push(wt)
    }
  }

  const baseWt = worktreeByBranch.get(base) || null

  console.log('')
  if (options.downOnly) {
    console.log(
      `${color.bold('기준 브랜치:')} ${color.cyan(base)} (${getShortHash(repoRoot, base)})` +
        `  ${color.bold('모드:')} ${color.cyan('단방향(--down-only)')}` +
        `  ${color.bold('전략:')} ${color.cyan(options.strategy)}` +
        (options.dryRun ? `  ${color.yellow('[DRY-RUN]')}` : ''),
    )
  } else {
    console.log(
      `${color.bold('기준 브랜치:')} ${color.cyan(base)} (${getShortHash(repoRoot, base)})` +
        `  ${color.bold('전략:')} ${color.cyan(options.strategy)}` +
        `  ${color.bold('기준 병합:')} ${color.cyan(options.noFf ? '--no-ff' : 'fast-forward')}` +
        (options.dryRun ? `  ${color.yellow('[DRY-RUN]')}` : ''),
    )
  }

  if (!options.downOnly) {
    validateBaseWorktree(base, baseWt, options)
  }

  runFetchAndPull({ repoRoot, base, baseWt, options })

  const allBranches = listLocalBranches(repoRoot)
  const targetBranches = allBranches.filter((branch) => {
    if (branch === base) return false
    if (options.only.size > 0 && !options.only.has(branch)) return false
    if (options.exclude.has(branch)) return false
    if (options.onlyWorktrees && !worktreeByBranch.has(branch)) return false
    return true
  })

  if (options.downOnly) {
    if (!options.dryRun && options.push) {
      await confirmExecution(options, true)
    }

    console.log('')
    const results = executeDownOnlySync({
      repoRoot,
      base,
      targetBranches,
      worktreeByBranch,
      mainRoot,
      options,
    })

    if (results.length === 0) {
      console.log(color.dim('  동기화할 대상 브랜치가 없습니다.'))
    } else {
      printResultRows(results)
    }

    let pushErrors = 0
    let pushedCount = 0
    const counts = countStatuses(results)
    const hasFailure = (counts.conflict || 0) > 0 || (counts.error || 0) > 0

    if (!options.dryRun && options.push) {
      const pushRes = pushBranches({ repoRoot, base, results, hasFailure })
      pushErrors = pushRes.errorCount
      pushedCount = pushRes.pushedCount
    } else if (options.dryRun && options.push) {
      printPushPlan({
        repoRoot,
        base,
        rows: results,
        baseWillAdvance: false,
        title: '[원격 푸시 예정]',
      })
    }

    printSkippedSpecialWorktrees(skippedSpecialWorktrees, mainRoot)
    const depRes = checkAndSyncWorktreeDependencies({
      baseWt,
      targetBranches,
      worktreeByBranch,
      mainRoot,
      options,
    })

    console.log('')
    const totalErrorCount = (counts.error || 0) + pushErrors + depRes.installErrors
    const summaryParts = [
      counts.updated && color.green(`갱신 ${counts.updated}`),
      counts['dry-run'] && color.cyan(`예정 ${counts['dry-run']}`),
      counts['up-to-date'] && color.dim(`최신 ${counts['up-to-date']}`),
      counts.skipped && color.yellow(`건너뜀 ${counts.skipped}`),
      counts.conflict && color.red(`충돌 ${counts.conflict}`),
      totalErrorCount > 0 && color.red(`오류 ${totalErrorCount}`),
      pushedCount > 0 && color.green(`푸시 ${pushedCount}`),
    ].filter(Boolean)

    console.log(`${color.bold('요약:')} ${summaryParts.join(' / ') || '대상 없음'}`)
    console.log('')

    if (hasFailure || pushErrors > 0 || depRes.installErrors > 0) {
      process.exit(1)
    }
    return
  }

  // 기본 4단계 양방향 수렴 동기화
  const plan = planBidirectionalSync({
    repoRoot,
    base,
    targetBranches,
    worktreeByBranch,
    mainRoot,
    options,
  })

  const { phase1Rows, phase2Rows } = printBidirectionalPlan({
    repoRoot,
    base,
    plan,
    options,
  })

  if (options.dryRun) {
    printSkippedSpecialWorktrees(skippedSpecialWorktrees, mainRoot)
    checkAndSyncWorktreeDependencies({
      baseWt,
      targetBranches,
      worktreeByBranch,
      mainRoot,
      options,
    })

    const p1Counts = countStatuses(phase1Rows)
    const p2Counts = countStatuses(phase2Rows)
    console.log('')
    const summaryParts = [
      p1Counts['dry-run'] && color.cyan(`통합 예정 ${p1Counts['dry-run']}`),
      p2Counts['dry-run'] && color.cyan(`현행화 예정 ${p2Counts['dry-run']}`),
      p2Counts['up-to-date'] && color.dim(`최신 ${p2Counts['up-to-date']}`),
      (p1Counts.skipped || 0) + (p2Counts.skipped || 0) > 0 &&
        color.yellow(`건너뜀 ${(p1Counts.skipped || 0) + (p2Counts.skipped || 0)}`),
    ].filter(Boolean)
    console.log(`${color.bold('요약:')} ${summaryParts.join(' / ') || '대상 없음'}`)
    console.log('')
    return
  }

  const needsConfirmation = plan.integrateQueue.length > 0 || options.push
  await confirmExecution(options, needsConfirmation)

  console.log('')
  console.log(color.bold('실행 결과:'))

  const { phase1Results, phase2Results } = executeBidirectionalSync({
    repoRoot,
    base,
    baseWt,
    targetBranches,
    worktreeByBranch,
    mainRoot,
    options,
    plan,
  })

  console.log('')
  console.log(color.bold(`[1단계 결과: 작업 브랜치 → ${base} 통합]`))
  if (phase1Results.length === 0) {
    console.log(color.dim('  통합 대상 작업 브랜치 없음'))
  } else {
    printResultRows(phase1Results)
  }

  console.log('')
  console.log(color.bold(`[2단계 결과: 최종 ${base} (${getShortHash(repoRoot, base)}) 기준 전 브랜치 현행화]`))
  if (phase2Results.length === 0) {
    console.log(color.dim('  대상 브랜치 없음'))
  } else {
    printResultRows(phase2Results)
  }

  const p1Counts = countStatuses(phase1Results)
  const p2Counts = countStatuses(phase2Results)
  const totalConflicts = (p1Counts.conflict || 0) + (p2Counts.conflict || 0)
  const totalErrors = (p1Counts.error || 0) + (p2Counts.error || 0)
  const totalSkipped = (p1Counts.skipped || 0) + (p2Counts.skipped || 0)
  const hasFailure = totalConflicts > 0 || totalErrors > 0

  let pushErrors = 0
  let pushedCount = 0
  if (options.push) {
    const pushRes = pushBranches({ repoRoot, base, results: phase2Results, hasFailure })
    pushErrors = pushRes.errorCount
    pushedCount = pushRes.pushedCount
  }

  printSkippedSpecialWorktrees(skippedSpecialWorktrees, mainRoot)
  const depRes = checkAndSyncWorktreeDependencies({
    baseWt,
    targetBranches,
    worktreeByBranch,
    mainRoot,
    options,
  })

  console.log('')
  const totalErrorWithDeps = totalErrors + pushErrors + depRes.installErrors
  const summaryParts = [
    p1Counts.integrated && color.green(`통합 ${p1Counts.integrated}`),
    p2Counts.updated && color.green(`현행화 ${p2Counts.updated}`),
    p2Counts['up-to-date'] && color.dim(`최신 ${p2Counts['up-to-date']}`),
    totalSkipped && color.yellow(`건너뜀 ${totalSkipped}`),
    totalConflicts && color.red(`충돌 ${totalConflicts}`),
    totalErrorWithDeps > 0 && color.red(`오류 ${totalErrorWithDeps}`),
    pushedCount > 0 && color.green(`푸시 ${pushedCount}`),
  ].filter(Boolean)

  console.log(`${color.bold('요약:')} ${summaryParts.join(' / ') || '대상 없음'}`)
  console.log('')

  if (hasFailure || pushErrors > 0 || depRes.installErrors > 0) {
    process.exit(1)
  }
}

main()
