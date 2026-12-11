#!/usr/bin/env node
/**
 * 모든 로컬 브랜치 및 Git 워크트리를 기준 브랜치로 일괄 현행화하는 스크립트.
 *
 * 사용법:
 *   node scripts/sync-branches.mjs [옵션]
 *   npm run sync-branches -- [옵션]
 */

import { execFileSync } from 'node:child_process'
import path from 'node:path'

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

function printHelp() {
  console.log(`
${color.bold('Git 브랜치 · 워크트리 일괄 현행화 스크립트')}

${color.bold('사용법:')}
  node scripts/sync-branches.mjs [옵션]
  npm run sync-branches
  npm run sync-branches:dry

${color.bold('옵션:')}
  --from <브랜치>        기준 브랜치 지정 (기본값: 현재 체크아웃된 브랜치)
  --strategy <방식>      동기화 방식: merge | rebase | ff-only (기본값: merge)
  --rebase               --strategy rebase 의 단축 옵션
  --ff-only              --strategy ff-only 의 단축 옵션
  --fetch                동기화 전 git fetch --all --prune 실행
  --pull                 기준 브랜치에 업스트림이 있으면 git pull --ff-only 먼저 실행
  --autostash            커밋되지 않은 변경사항이 있는 워크트리에서 임시 stash 후 복원
  --only-worktrees       워크트리에 체크아웃된 브랜치만 현행화
  --exclude <a,b,...>    제외할 브랜치 이름 (쉼표 구분, 여러 번 지정 가능)
  --no-abort             충돌 발생 시 merge/rebase를 자동 중단하지 않고 유지
  -n, --dry-run          실제 변경 없이 적용 예정 내역만 미리보기
  -h, --help             도움말 출력

${color.bold('예시:')}
  npm run sync-branches:dry
  npm run sync-branches
  node scripts/sync-branches.mjs --from main --rebase
  node scripts/sync-branches.mjs --fetch --pull --autostash
`.trim())
}

function parseArgs(argv) {
  const options = {
    from: null,
    strategy: 'merge',
    fetch: false,
    pull: false,
    autostash: false,
    onlyWorktrees: false,
    exclude: new Set(),
    noAbort: false,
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
      case '--fetch':
        options.fetch = true
        break
      case '--pull':
        options.pull = true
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
      case '--rebase':
        options.strategy = 'rebase'
        break
      case '--ff-only':
        options.strategy = 'ff-only'
        break
      case '--from': {
        const next = argv[++i]
        if (!next) throw new Error('--from 옵션에는 브랜치 이름이 필요합니다.')
        options.from = next
        break
      }
      case '--strategy': {
        const next = argv[++i]
        if (!['merge', 'rebase', 'ff-only'].includes(next)) {
          throw new Error('--strategy 값은 merge, rebase, ff-only 중 하나여야 합니다.')
        }
        options.strategy = next
        break
      }
      case '--exclude': {
        const next = argv[++i]
        if (!next) throw new Error('--exclude 옵션에는 브랜치 이름이 필요합니다.')
        for (const item of next.split(',').map((s) => s.trim()).filter(Boolean)) {
          options.exclude.add(item)
        }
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

function syncWorktreeBranch({ branch, wt, source, options, behind, ahead }) {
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
      ? 'fast-forward 예정'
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
    result = {
      status: 'updated',
      reason: `${actionLabel} 완료 (+${ahead}/-${behind} 반영)`,
    }
  } else {
    const aborted = abortIfNeeded(cwd, options.strategy, options.noAbort)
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

function main() {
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

  const source = options.from || (currentBranch !== 'HEAD' ? currentBranch : null)
  if (!source) {
    console.error(
      color.red('오류: 현재 detached HEAD 상태입니다. --from <브랜치> 로 기준 브랜치를 지정하세요.'),
    )
    process.exit(1)
  }

  if (!branchExists(repoRoot, source)) {
    console.error(color.red(`오류: 기준 브랜치 '${source}' 를 찾을 수 없습니다.`))
    process.exit(1)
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

  console.log('')
  console.log(
    `${color.bold('기준 브랜치:')} ${color.cyan(source)} (${getShortHash(repoRoot, source)})` +
      `  ${color.bold('전략:')} ${color.cyan(options.strategy)}` +
      (options.dryRun ? `  ${color.yellow('[DRY-RUN]')}` : ''),
  )

  if (options.fetch) {
    if (options.dryRun) {
      console.log(color.dim('  [DRY-RUN] git fetch --all --prune 실행 예정'))
    } else {
      console.log(color.dim('  원격 저장소 fetch 중...'))
      runGit(['fetch', '--all', '--prune'], { cwd: repoRoot })
    }
  }

  if (options.pull) {
    const sourceWt = worktreeByBranch.get(source)
    if (!sourceWt) {
      console.log(color.yellow(`  주의: 기준 브랜치 '${source}' 가 체크아웃된 워크트리가 없어 --pull 을 건너뜁니다.`))
    } else if (hasTrackedChanges(sourceWt.path)) {
      console.log(color.yellow(`  주의: 기준 브랜치 '${source}' 워크트리에 변경사항이 있어 --pull 을 건너뜁니다.`))
    } else {
      const upstream = runGit(['rev-parse', '--abbrev-ref', `${source}@{upstream}`], {
        cwd: sourceWt.path,
        allowFailure: true,
      })
      if (!upstream.ok) {
        console.log(color.dim(`  기준 브랜치 '${source}' 에 업스트림이 없어 --pull 을 건너뜁니다.`))
      } else if (options.dryRun) {
        console.log(color.dim(`  [DRY-RUN] '${source}' 에서 git pull --ff-only 예정 (${upstream.stdout.trim()})`))
      } else {
        console.log(color.dim(`  '${source}' pull 중 (${upstream.stdout.trim()})...`))
        const pullRes = runGit(['pull', '--ff-only'], { cwd: sourceWt.path, allowFailure: true })
        if (!pullRes.ok) {
          console.error(color.red(`오류: 기준 브랜치 pull 실패: ${pullRes.stderr}`))
          process.exit(1)
        }
      }
    }
  }

  const allBranches = listLocalBranches(repoRoot)
  const targetBranches = allBranches.filter((branch) => {
    if (branch === source) return false
    if (options.exclude.has(branch)) return false
    if (options.onlyWorktrees && !worktreeByBranch.has(branch)) return false
    return true
  })

  console.log('')
  const results = []

  for (const branch of targetBranches) {
    const wt = worktreeByBranch.get(branch) || null
    const location = formatLocation(wt?.path, mainRoot)

    const { behind, ahead } = getAheadBehind(repoRoot, source, branch)
    if (behind === 0) {
      const reason =
        ahead === 0
          ? '이미 최신'
          : `이미 최신 (${source} 포함, +${ahead} 커밋 앞섬)`
      results.push({ branch, location, status: 'up-to-date', reason })
      continue
    }

    // isAncestor double-check safety (behind > 0 implies source is not ancestor of branch)
    if (isAncestor(repoRoot, source, branch)) {
      results.push({ branch, location, status: 'up-to-date', reason: '이미 최신' })
      continue
    }

    const res = wt
      ? syncWorktreeBranch({ branch, wt, source, options, behind, ahead })
      : syncNonWorktreeBranch({ repoRoot, branch, source, ahead, behind, options })

    results.push({ branch, location, ...res })
  }

  // 결과 출력
  const statusBadge = {
    updated: color.green('✔ 갱신'),
    'up-to-date': color.dim('· 최신'),
    'dry-run': color.cyan('◎ 예정'),
    skipped: color.yellow('⊘ 건너뜀'),
    conflict: color.red('✖ 충돌'),
    error: color.red('✖ 오류'),
  }

  if (results.length === 0) {
    console.log(color.dim('  동기화할 대상 브랜치가 없습니다.'))
  } else {
    const maxBranchLen = Math.max(...results.map((r) => r.branch.length), 8)
    for (const r of results) {
      const badge = statusBadge[r.status] || r.status
      const name = r.branch.padEnd(maxBranchLen)
      console.log(`  ${badge}  ${color.bold(name)}  ${color.dim(r.location)}  ${r.reason}`)
    }
  }

  if (skippedSpecialWorktrees.length > 0) {
    console.log('')
    console.log(color.dim('  [제외된 특수 워크트리]'))
    for (const wt of skippedSpecialWorktrees) {
      const flags = [wt.detached && 'detached', wt.locked && 'locked', wt.bare && 'bare']
        .filter(Boolean)
        .join(', ')
      console.log(color.dim(`    - ${formatLocation(wt.path, mainRoot)} (${flags})`))
    }
  }

  const counts = results.reduce((acc, r) => {
    acc[r.status] = (acc[r.status] || 0) + 1
    return acc
  }, {})

  console.log('')
  const summaryParts = [
    counts.updated && color.green(`갱신 ${counts.updated}`),
    counts['dry-run'] && color.cyan(`예정 ${counts['dry-run']}`),
    counts['up-to-date'] && color.dim(`최신 ${counts['up-to-date']}`),
    counts.skipped && color.yellow(`건너뜀 ${counts.skipped}`),
    counts.conflict && color.red(`충돌 ${counts.conflict}`),
    counts.error && color.red(`오류 ${counts.error}`),
  ].filter(Boolean)

  console.log(`${color.bold('요약:')} ${summaryParts.join(' / ') || '대상 없음'}`)
  console.log('')

  if ((counts.conflict || 0) > 0 || (counts.error || 0) > 0) {
    process.exit(1)
  }
}

main()
