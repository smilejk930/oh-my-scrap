#!/usr/bin/env node
/**
 * Cloudflare Workers, Firebase(Hosting / Firestore) 운영 배포 및 Android 앱 배포(App Distribution / Google Play) 스크립트.
 *
 * 사용법:
 *   node scripts/deploy.mjs [옵션]
 *   npm run deploy
 *   npm run deploy:dry
 */

import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { inspectPackageDependencies, formatDependencyIssues } from './deps-utils.mjs'
import {
  buildReleaseNotes,
  getBundleBuildCommand,
  isAndroidAppFile,
  isBumpKind,
  needsVersionBump,
  readAndroidPackageName,
  readAndroidVersion,
  resolveAndroidSetup,
  verifyAndroidApk,
  verifyAndroidBundle,
  writeAndroidVersionBump,
} from './android-utils.mjs'
import {
  DEFAULT_PLAY_TRACK,
  getLatestVersionCode,
  listPlayTracks,
  resolvePlayServiceAccount,
  uploadBundleToPlay,
} from './play-upload.mjs'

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

const SERVER_TARGETS = ['workers', 'hosting', 'firestoreRules', 'firestoreIndexes']
// 앱은 변경을 감지해 알리기만 하고, android(앱 테스터)는 --android, play(Google Play)는 --play 를 지정했을 때만 배포합니다.
const APP_TARGETS = ['android', 'play']
const ALL_TARGETS = [...SERVER_TARGETS, ...APP_TARGETS]
const TARGET_LABELS = {
  workers: 'Cloudflare Workers',
  hosting: 'Firebase Hosting',
  firestoreRules: 'Firestore Rules',
  firestoreIndexes: 'Firestore Indexes',
  android: 'Android 앱 테스터',
  play: 'Google Play',
}

const CHANNEL_REGEX = /^[a-zA-Z0-9_-]{1,64}$/
const EXPIRES_REGEX = /^[0-9]+[hdm]$/

function printHelp() {
  console.log(`
${color.bold('Oh My Scrap 운영 배포 스크립트 (Cloudflare Workers + Firebase)')}

${color.bold('사용법:')}
  node scripts/deploy.mjs [옵션]
  npm run deploy
  npm run deploy:dry

${color.bold('배포 대상 (미지정 시 마지막 배포 이후 변경된 대상 자동 감지):')}
  --all                 Workers + Firebase Hosting + Firestore (Rules & Indexes)
  --firebase            Firebase Hosting + Firestore (Rules & Indexes)
  --hosting             Firebase Hosting 만 배포
  --firestore           Firestore Rules + Indexes 배포
  --rules               Firestore Rules 만 배포 (firestore:rules)
  --indexes             Firestore Indexes 만 배포 (firestore:indexes)
  --workers             Cloudflare Workers (workers/scrape-proxy) 만 배포
  --android             위 대상에 더해 Android APK를 빌드하고 App Distribution 테스터에게 전달
  --play                위 대상에 더해 앱 번들(AAB)을 빌드하고 Google Play 내부 테스트에 올림
  --bump-android [자리] 배포 없이 앱 버전만 올림: patch | minor | major (기본: patch, 커밋 전 실행)
  --preview [채널명]    Firebase Hosting 프리뷰 채널 배포 (기본 채널: preview)
  --expires <기간>      프리뷰 채널 만료 기간 (기본: 7d, 예: 24h, 7d)

${color.bold('실행 제어 및 안전장치:')}
  -f, -y, --yes         확인 프롬프트 없이 즉시 배포 진행
  -n, --dry-run         실제 빌드/배포 없이 대상 분석 및 실행 예정 명령만 출력
  --check               사전 검증(test, lint, build, wrangler dry-run)만 실행하고 종료
  --no-install          의존성 누락·불일치 감지 시 자동 npm install 대신 오류로 중단
  --allow-branch        main 외 브랜치에서도 프로덕션 배포 허용
  --allow-dirty         커밋되지 않은 변경사항이 있어도 배포 허용
  --no-health-check     Workers 배포 후 /health 엔드포인트 확인 생략
  --mark-deployed       실제 배포 없이 현재 HEAD 커밋을 배포 완료 상태로 기록
  -h, --help            도움말 출력

${color.bold('예시:')}
  npm run deploy:dry                              # 변경된 배포 대상 미리보기
  npm run deploy                                  # 변경분 자동 감지 후 확인을 거쳐 배포
  node scripts/deploy.mjs --all -f                # 전체 대상 즉시 프로덕션 배포
  node scripts/deploy.mjs --hosting --rules       # Hosting + Firestore Rules 만 배포
  node scripts/deploy.mjs --preview staging       # 'staging' 프리뷰 채널 배포
  node scripts/deploy.mjs --mark-deployed         # 현재 HEAD를 기준 커밋으로 기록
`.trim())
}

function parseArgs(argv) {
  const options = {
    explicit: {
      workers: false,
      hosting: false,
      firestoreRules: false,
      firestoreIndexes: false,
    },
    hasExplicitTarget: false,
    android: false,
    play: false,
    bumpAndroid: null,
    allFlag: false,
    firebaseFlag: false,
    preview: false,
    previewChannel: 'preview',
    expires: '7d',
    yes: false,
    dryRun: false,
    check: false,
    noInstall: false,
    allowBranch: false,
    allowDirty: false,
    noHealthCheck: false,
    markDeployed: false,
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
      case '-f':
      case '-y':
      case '--yes':
        options.yes = true
        break
      case '--check':
        options.check = true
        break
      case '--no-install':
        options.noInstall = true
        break
      case '--allow-branch':
        options.allowBranch = true
        break
      case '--allow-dirty':
        options.allowDirty = true
        break
      case '--no-health-check':
        options.noHealthCheck = true
        break
      case '--mark-deployed':
        options.markDeployed = true
        break
      case '--all':
        options.allFlag = true
        options.hasExplicitTarget = true
        options.explicit.workers = true
        options.explicit.hosting = true
        options.explicit.firestoreRules = true
        options.explicit.firestoreIndexes = true
        break
      case '--firebase':
        options.firebaseFlag = true
        options.hasExplicitTarget = true
        options.explicit.hosting = true
        options.explicit.firestoreRules = true
        options.explicit.firestoreIndexes = true
        break
      case '--hosting':
        options.hasExplicitTarget = true
        options.explicit.hosting = true
        break
      case '--firestore':
        options.hasExplicitTarget = true
        options.explicit.firestoreRules = true
        options.explicit.firestoreIndexes = true
        break
      case '--rules':
        options.hasExplicitTarget = true
        options.explicit.firestoreRules = true
        break
      case '--indexes':
        options.hasExplicitTarget = true
        options.explicit.firestoreIndexes = true
        break
      case '--workers':
        options.hasExplicitTarget = true
        options.explicit.workers = true
        break
      case '--android':
        options.android = true
        break
      case '--play':
        options.play = true
        break
      case '--bump-android': {
        options.bumpAndroid = 'patch'
        const next = argv[i + 1]
        if (next && !next.startsWith('-')) {
          i += 1
          if (!isBumpKind(next)) {
            throw new Error(`--bump-android 값은 patch, minor, major 중 하나여야 합니다: '${next}'`)
          }
          options.bumpAndroid = next
        }
        break
      }
      case '--preview': {
        options.preview = true
        const next = argv[i + 1]
        if (next && !next.startsWith('-')) {
          i += 1
          if (!CHANNEL_REGEX.test(next)) {
            throw new Error(
              `--preview 채널명이 올바르지 않습니다: '${next}' (영문, 숫자, -, _ 만 허용, 최대 64자)`
            )
          }
          options.previewChannel = next
        }
        break
      }
      case '--expires': {
        const next = argv[++i]
        if (!next || !EXPIRES_REGEX.test(next)) {
          throw new Error('--expires 옵션은 숫자+단위(h, d, m) 형식이어야 합니다. 예: 7d, 24h')
        }
        options.expires = next
        break
      }
      default:
        throw new Error(`알 수 없는 옵션입니다: ${arg} (--help 로 사용법 확인)`)
    }
  }

  if (options.preview) {
    const conflicts = []
    if (options.android) conflicts.push('--android')
    if (options.play) conflicts.push('--play')
    if (options.allFlag) conflicts.push('--all')
    if (options.firebaseFlag) conflicts.push('--firebase')
    if (options.explicit.workers) conflicts.push('--workers')
    if (options.explicit.firestoreRules && !options.firebaseFlag && !options.allFlag) {
      conflicts.push('--firestore / --rules')
    }
    if (options.explicit.firestoreIndexes && !options.firebaseFlag && !options.allFlag) {
      conflicts.push('--firestore / --indexes')
    }
    if (options.markDeployed) conflicts.push('--mark-deployed')
    if (conflicts.length > 0) {
      throw new Error(
        `--preview 옵션은 다음 옵션과 함께 사용할 수 없습니다: ${conflicts.join(', ')}`
      )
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

function runShellCommand(command, { cwd, label, dryRun = false, env = process.env }) {
  if (dryRun) {
    console.log(color.dim(`  [DRY-RUN] (${cwd}) $ ${command}`))
    return { ok: true, status: 0 }
  }
  console.log(color.cyan(`▸ ${label}`))
  console.log(color.dim(`  $ ${command}`))
  const result = spawnSync(command, {
    cwd,
    env,
    stdio: 'inherit',
    shell: true,
  })
  if (result.error) {
    throw new Error(`${label} 실행 실패: ${result.error.message}`)
  }
  if (result.status !== 0) {
    return { ok: false, status: result.status ?? 1 }
  }
  return { ok: true, status: 0 }
}

function resolveRepoRoot() {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url))
  const fallbackRoot = path.resolve(scriptDir, '..')
  const res = runGit(['rev-parse', '--show-toplevel'], { cwd: fallbackRoot, allowFailure: true })
  return res.ok ? path.resolve(res.stdout.trim()) : fallbackRoot
}

function loadProjectConfig(repoRoot) {
  let firebaseProject = 'oh-my-scrap'
  const firebasercPath = path.join(repoRoot, '.firebaserc')
  if (fs.existsSync(firebasercPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(firebasercPath, 'utf8'))
      if (parsed?.projects?.default) {
        firebaseProject = String(parsed.projects.default).trim()
      }
    } catch {
      // 파싱 실패 시 기본값 유지
    }
  }

  let workerName = 'oh-my-scrap-proxy'
  let workerDomain = 'api.ohmyscrap.app'
  const wranglerPath = path.join(repoRoot, 'workers', 'scrape-proxy', 'wrangler.toml')
  if (fs.existsSync(wranglerPath)) {
    const toml = fs.readFileSync(wranglerPath, 'utf8')
    const nameMatch = toml.match(/^\s*name\s*=\s*"([^"]+)"/m)
    if (nameMatch?.[1]) {
      workerName = nameMatch[1].trim()
    }
    const routeMatch = toml.match(/pattern\s*=\s*"([^"]+)"[^}]*custom_domain\s*=\s*true/)
    if (routeMatch?.[1]) {
      workerDomain = routeMatch[1].trim()
    }
  }

  return { firebaseProject, workerName, workerDomain }
}

function getDeployStatePath(repoRoot) {
  return path.join(repoRoot, '.firebase', 'deploy-state.json')
}

function loadDeployState(repoRoot) {
  const statePath = getDeployStatePath(repoRoot)
  if (!fs.existsSync(statePath)) return {}
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function saveDeployState(repoRoot, nextState) {
  const statePath = getDeployStatePath(repoRoot)
  fs.mkdirSync(path.dirname(statePath), { recursive: true })
  fs.writeFileSync(statePath, `${JSON.stringify(nextState, null, 2)}\n`, 'utf8')
}

function isValidCommit(repoRoot, sha) {
  if (!sha || typeof sha !== 'string') return false
  const res = runGit(['cat-file', '-e', `${sha}^{commit}`], { cwd: repoRoot, allowFailure: true })
  return res.ok
}

function normalizeGitPath(p) {
  return p.replace(/\\/g, '/').replace(/^\.\//, '')
}

function classifyChangedFile(rawPath) {
  const filePath = normalizeGitPath(rawPath)
  const targets = []

  if (
    filePath.startsWith('workers/scrape-proxy/') &&
    !filePath.endsWith('.md') &&
    !filePath.endsWith('/.dev.vars') &&
    filePath !== 'workers/scrape-proxy/.dev.vars'
  ) {
    targets.push('workers')
  }

  if (
    (filePath.startsWith('src/') && !filePath.endsWith('.md')) ||
    filePath.startsWith('public/') ||
    filePath === 'index.html' ||
    filePath === 'vite.config.js' ||
    filePath === 'firebase.json' ||
    filePath === 'package.json' ||
    filePath === 'package-lock.json'
  ) {
    targets.push('hosting')
  }

  if (filePath === 'firestore.rules') {
    targets.push('firestoreRules')
  }

  if (filePath === 'firestore.indexes.json') {
    targets.push('firestoreIndexes')
  }

  if (isAndroidAppFile(filePath)) {
    targets.push(...APP_TARGETS)
  }

  return targets
}

function getWorkingTreeChanges(repoRoot) {
  const res = runGit(['status', '--porcelain', '-z'], { cwd: repoRoot })
  const tokens = res.stdout.split('\0')
  const entries = []

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (!token) continue
    const status = token.slice(0, 2)
    const filePath = normalizeGitPath(token.slice(3))
    if (filePath) {
      entries.push({ status, path: filePath })
    }
    if (status.includes('R') || status.includes('C')) {
      const origPath = tokens[i + 1]
      if (origPath) {
        entries.push({ status, path: normalizeGitPath(origPath) })
        i += 1
      }
    }
  }

  return entries
}

/** range 를 '...' 로 주면 ref 에서 새로 바꾼 파일만 봅니다 (기준보다 뒤처진 브랜치는 변경 없음). */
function getDiffFilesSince(repoRoot, baseCommit, ref = 'HEAD', range = '..') {
  const res = runGit(['diff', '--name-only', '-z', `${baseCommit}${range}${ref}`], {
    cwd: repoRoot,
    allowFailure: true,
  })
  if (!res.ok) return null
  return res.stdout.split('\0').filter(Boolean).map(normalizeGitPath)
}

function analyzeTargetChanges(repoRoot, deployState) {
  const dirtyEntries = getWorkingTreeChanges(repoRoot)
  const analysis = {}

  for (const target of ALL_TARGETS) {
    analysis[target] = {
      lastCommit: null,
      lastDeployedAt: null,
      unknownBaseline: false,
      committedFiles: [],
      dirtyFiles: [],
      changed: false,
    }
  }

  for (const entry of dirtyEntries) {
    const matched = classifyChangedFile(entry.path)
    for (const target of matched) {
      if (!analysis[target].dirtyFiles.includes(entry.path)) {
        analysis[target].dirtyFiles.push(entry.path)
        analysis[target].changed = true
      }
    }
  }

  const diffCache = new Map()
  for (const target of ALL_TARGETS) {
    const record = deployState?.[target]
    const lastCommit = record?.commit
    if (!isValidCommit(repoRoot, lastCommit)) {
      analysis[target].unknownBaseline = true
      analysis[target].changed = true
      continue
    }

    analysis[target].lastCommit = lastCommit
    analysis[target].lastDeployedAt = record?.deployedAt || null

    if (!diffCache.has(lastCommit)) {
      diffCache.set(lastCommit, getDiffFilesSince(repoRoot, lastCommit))
    }
    const files = diffCache.get(lastCommit)
    if (files === null) {
      analysis[target].unknownBaseline = true
      analysis[target].changed = true
      continue
    }

    for (const filePath of files) {
      const matched = classifyChangedFile(filePath)
      if (matched.includes(target) && !analysis[target].committedFiles.includes(filePath)) {
        analysis[target].committedFiles.push(filePath)
        analysis[target].changed = true
      }
    }
  }

  return { dirtyEntries, analysis }
}

/**
 * 앱 변경이 있고 아직 버전을 올리지 않았을 때만 버전을 올립니다.
 * 배포 기록은 main 워크트리에 있으므로 작업 브랜치에서는 그쪽 기록을 사용하고,
 * 이후 main 으로 합쳐질 다른 로컬 브랜치의 앱 변경도 함께 확인합니다.
 */
function bumpAndroid(repoRoot, deployState, options) {
  const worktrees = runGit(['worktree', 'list', '--porcelain'], { cwd: repoRoot }).stdout
  const mainRoot = worktrees.match(/^worktree (.+)$/m)?.[1] || repoRoot
  const records = APP_TARGETS.map((key) => deployState[key] || loadDeployState(mainRoot)[key]).filter(
    (record) => record?.versionCode
  )
  const version = readAndroidVersion(repoRoot)
  const label = `${version.name} (${version.code})`

  if (records.length > 0) {
    const released = records.filter((record) => record.versionCode >= version.code)
    if (released.length === 0) {
      console.log(`앱 버전 ${label} 은 아직 배포되지 않아 그대로 사용합니다.`)
      return
    }
    const refs = runGit(['for-each-ref', '--format=%(refname)', 'refs/heads'], { cwd: repoRoot })
    const dirtyFiles = getWorkingTreeChanges(repoRoot).map((entry) => entry.path)
    const releases = released.map((record) => {
      if (!isValidCommit(repoRoot, record.commit)) return { ...record, changed: true }
      const files = ['HEAD', ...refs.stdout.split('\n').filter(Boolean)].flatMap(
        (ref) => getDiffFilesSince(repoRoot, record.commit, ref, '...') || []
      )
      return { ...record, changed: [...dirtyFiles, ...files].some(isAndroidAppFile) }
    })
    if (!needsVersionBump(version.code, releases)) {
      console.log(`버전 ${label} 을 배포한 뒤 앱 변경이 없어 그대로 사용합니다.`)
      return
    }
  }
  if (options.dryRun) {
    console.log(`[DRY-RUN] 앱 버전 ${label} 을 올릴 예정입니다 (${options.bumpAndroid}).`)
    return
  }
  const { next } = writeAndroidVersionBump(repoRoot, options.bumpAndroid)
  console.log(
    color.green(`✔ 앱 버전 ${label} → ${next.name} (${next.code}). 커밋한 뒤 --android 또는 --play 로 배포하세요.`)
  )
}

/**
 * Play Console 이나 android:bundle 로 직접 올렸을 수 있으므로, 기록이 실제 내부 테스트 트랙과 다르면 맞춥니다.
 * 앱 테스터에게 전달한 버전과 같으면 그 커밋을 기준으로 삼고, 아니면 기준 커밋을 모르는 것으로 둡니다.
 */
async function syncPlayRecord(repoRoot, deployState, keyFile, options) {
  let versionCode
  try {
    const { tracks } = await listPlayTracks({ keyFile, packageName: readAndroidPackageName(repoRoot) })
    versionCode = getLatestVersionCode(tracks, DEFAULT_PLAY_TRACK)
  } catch (err) {
    throw new Error(`Google Play 트랙을 조회하지 못했습니다: ${err.message}`, { cause: err })
  }
  if (deployState.play?.versionCode === versionCode) return deployState
  const { android } = deployState
  const play = android?.versionCode === versionCode ? { ...android } : { versionCode }
  const nextState = { ...deployState, play }
  if (!options.dryRun) saveDeployState(repoRoot, nextState)
  return nextState
}

/**
 * 테스터에게 APK 를 전달합니다. 릴리스 노트는 셸 해석을 피하려고 파일로 넘깁니다.
 */
function getAndroidReleaseNotes(repoRoot, version, lastCommit) {
  const range = lastCommit ? [`${lastCommit}..HEAD`] : ['-1']
  const log = runGit(['log', '--no-merges', '--format=%s', ...range], { cwd: repoRoot })
  return buildReleaseNotes(version, log.stdout.split('\n'))
}

function distributeAndroid({ repoRoot, setup, version, lastCommit, firebaseProject }) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oms-android-'))
  const notesPath = path.join(tempDir, 'notes.txt')
  try {
    fs.writeFileSync(notesPath, getAndroidReleaseNotes(repoRoot, version, lastCommit), 'utf8')
    return runShellCommand(
      `npx firebase-tools appdistribution:distribute "${setup.apkPath}" --app ${setup.appId}` +
        ` --project ${firebaseProject} --testers "${setup.testers}" --release-notes-file "${notesPath}"`,
      { cwd: repoRoot, label: `Android 앱 ${version.name} (${version.code}) 테스터 전달` }
    )
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

function getCurrentBranchInfo(repoRoot) {
  const branchRes = runGit(['symbolic-ref', '--quiet', '--short', 'HEAD'], {
    cwd: repoRoot,
    allowFailure: true,
  })
  const headRes = runGit(['rev-parse', '--short', 'HEAD'], {
    cwd: repoRoot,
    allowFailure: true,
  })
  const fullHeadRes = runGit(['rev-parse', 'HEAD'], {
    cwd: repoRoot,
    allowFailure: true,
  })

  return {
    branch: branchRes.ok ? branchRes.stdout.trim() : null,
    shortHead: headRes.ok ? headRes.stdout.trim() : 'unknown',
    fullHead: fullHeadRes.ok ? fullHeadRes.stdout.trim() : null,
  }
}

async function promptConfirm(question) {
  if (!process.stdin.isTTY) {
    return { confirmed: false, nonInteractive: true }
  }
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  try {
    const answer = (await rl.question(`${question} ${color.dim('[y/N]')} `)).trim().toLowerCase()
    return { confirmed: answer === 'y' || answer === 'yes', nonInteractive: false }
  } finally {
    rl.close()
  }
}

function formatFirebaseTargets(selected) {
  const parts = []
  if (selected.hosting) parts.push('hosting')
  if (selected.firestoreRules && selected.firestoreIndexes) {
    parts.push('firestore')
  } else if (selected.firestoreRules) {
    parts.push('firestore:rules')
  } else if (selected.firestoreIndexes) {
    parts.push('firestore:indexes')
  }
  return parts
}

function validatePrerequisites(repoRoot, selected, options) {
  const missing = []
  if (selected.hosting || selected.android || selected.play || options.preview) {
    if (!fs.existsSync(path.join(repoRoot, '.env'))) {
      missing.push('.env 파일이 프로젝트 루트에 없습니다 (VITE_FIREBASE_* / VITE_SCRAPE_PROXY_URL 필요).')
    }
  }
  if (missing.length > 0) {
    throw new Error(`사전 요구사항 미충족:\n  - ${missing.join('\n  - ')}`)
  }
}

function ensureDeployDependencies(repoRoot, workerDir, selected, options) {
  // 루트 테스트를 모든 배포에서 실행하므로 루트 의존성은 항상 확인합니다.
  const targets = [{ dir: repoRoot, label: '프론트엔드(루트)' }]
  if (selected.workers) {
    targets.push({ dir: workerDir, label: 'Cloudflare Workers(workers/scrape-proxy)' })
  }

  for (const target of targets) {
    const report = inspectPackageDependencies(target.dir)
    if (report.ok) continue

    const issueText = formatDependencyIssues(report)
    if (options.dryRun) {
      console.log(color.yellow(`  ! ${target.label} 의존성 불일치 감지: ${issueText}`))
      if (options.noInstall) {
        console.log(color.yellow('  ! --no-install 지정으로 실제 실행 시 여기서 중단됩니다.'))
      } else {
        runShellCommand('npm install', {
          cwd: target.dir,
          label: `${target.label} 의존성 동기화`,
          dryRun: true,
        })
      }
      continue
    }

    if (options.noInstall) {
      console.error(color.red(`✖ ${target.label} 의존성 불일치 감지: ${issueText}`))
      console.error(
        color.dim(`  (${target.dir}) 에서 \`npm install\` 을 실행하거나 --no-install 옵션을 제거하세요.`)
      )
      process.exit(1)
    }

    console.log(
      color.yellow(`  ! ${target.label} 의존성 불일치 감지 (${issueText}) — npm install 자동 실행`)
    )
    const installRes = runShellCommand('npm install', {
      cwd: target.dir,
      label: `${target.label} 의존성 동기화 (npm install)`,
      dryRun: false,
    })
    if (!installRes.ok) {
      console.error(color.red(`✖ ${target.label} 의존성 설치에 실패해 배포를 중단합니다.`))
      process.exit(installRes.status || 1)
    }

    const postReport = inspectPackageDependencies(target.dir)
    if (!postReport.ok) {
      console.error(
        color.red(
          `✖ ${target.label} 의존성 설치 후에도 불일치가 남아 있습니다: ${formatDependencyIssues(postReport)}`
        )
      )
      process.exit(1)
    }

    console.log(color.green(`  ✔ ${target.label} 의존성 동기화 완료`))
  }
}

/**
 * 원격 변경 전에 테스트를 실행하고 하나라도 실패하면 배포를 중단합니다.
 * 루트 테스트는 웹·Worker·Firestore 규칙이 서로 맞는지도 검사하므로 대상과 관계없이 실행합니다.
 */
function runDeployTests(repoRoot, workerDir, selected, options) {
  const suites = [{ dir: repoRoot, label: '프론트엔드(루트) 테스트' }]
  if (selected.workers) suites.push({ dir: workerDir, label: 'Cloudflare Workers 테스트' })

  for (const suite of suites) {
    const res = runShellCommand('npm test', {
      cwd: suite.dir,
      label: suite.label,
      dryRun: options.dryRun,
    })
    if (!res.ok) {
      console.error(color.red(`✖ ${suite.label}에 실패해 배포를 중단합니다.`))
      process.exit(res.status || 1)
    }
  }
}

async function verifyWorkerHealth(workerDomain) {
  const url = `https://${workerDomain}/health`
  const maxAttempts = 3
  console.log(color.cyan(`▸ Workers 헬스체크 확인 (${url})`))

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10000)
    try {
      const response = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { 'cache-control': 'no-cache' },
      })
      clearTimeout(timer)
      const text = await response.text()
      let data = null
      try {
        data = JSON.parse(text)
      } catch {
        data = null
      }
      if (response.ok && data?.status === 'ok') {
        console.log(color.green(`  ✔ 헬스체크 통과 (${response.status}): ${text}`))
        return true
      }
      console.log(
        color.yellow(
          `  ! 시도 ${attempt}/${maxAttempts} 예상치 못한 응답 (${response.status}): ${text.slice(0, 200)}`
        )
      )
    } catch (err) {
      clearTimeout(timer)
      console.log(
        color.yellow(`  ! 시도 ${attempt}/${maxAttempts} 요청 실패: ${err.message}`)
      )
    }
    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
  }

  return false
}

function recordTargetState(repoRoot, currentState, targetKeys, headSha, extra = {}) {
  if (!headSha) return currentState
  const nextState = { ...currentState }
  const now = new Date().toISOString()
  for (const key of targetKeys) {
    nextState[key] = {
      commit: headSha,
      deployedAt: now,
      ...extra,
    }
  }
  saveDeployState(repoRoot, nextState)
  return nextState
}

function printTargetSummary(analysis, selected, options) {
  console.log(color.bold('  [타겟별 변경 감지]'))
  for (const target of ALL_TARGETS) {
    const info = analysis[target]
    const label = TARGET_LABELS[target].padEnd(20)
    const willDeploy = options.preview ? target === 'hosting' : selected[target]
    const mark = willDeploy ? color.green('● 배포') : color.dim('· 제외')

    let detail = ''
    if (info.unknownBaseline) {
      detail = color.yellow('이전 배포 기록 없음 (기준 커밋 미확인)')
    } else if (info.committedFiles.length === 0 && info.dirtyFiles.length === 0) {
      detail = color.dim(`변경 없음 (기준: ${info.lastCommit.slice(0, 7)})`)
    } else {
      const parts = []
      if (info.committedFiles.length > 0) {
        parts.push(`커밋 변경 ${info.committedFiles.length}개`)
      }
      if (info.dirtyFiles.length > 0) {
        parts.push(`미커밋 ${info.dirtyFiles.length}개`)
      }
      detail = `${parts.join(', ')} (기준: ${info.lastCommit.slice(0, 7)})`
    }

    if (target === 'android' && info.changed && !willDeploy) {
      detail += color.yellow(' → 앱 재빌드 필요 (--android)')
    }
    if (target === 'play' && info.changed && !willDeploy) {
      detail += color.yellow(' → Play 미반영 (--play)')
    }
    console.log(`    ${mark}  ${color.bold(label)} ${detail}`)
  }
}

async function main() {
  const startedAt = Date.now()
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(color.red(`오류: ${err.message}`))
    process.exit(1)
  }

  if (options.help) {
    printHelp()
    return
  }

  const repoRoot = resolveRepoRoot()
  const config = loadProjectConfig(repoRoot)
  const branchInfo = getCurrentBranchInfo(repoRoot)
  let deployState = loadDeployState(repoRoot)

  if (options.bumpAndroid) {
    bumpAndroid(repoRoot, deployState, options)
    return
  }

  if (options.markDeployed) {
    if (!branchInfo.fullHead) {
      console.error(color.red('오류: 현재 HEAD 커밋을 확인할 수 없습니다.'))
      process.exit(1)
    }
    const serverKeys = options.hasExplicitTarget
      ? SERVER_TARGETS.filter((k) => options.explicit[k])
      : options.android || options.play
        ? []
        : SERVER_TARGETS
    const appKeys = APP_TARGETS.filter((k) => options[k])
    const targetKeys = [...serverKeys, ...appKeys]

    if (options.dryRun) {
      console.log(
        color.cyan(
          `[DRY-RUN] .firebase/deploy-state.json 에 다음 대상을 ${branchInfo.shortHead} 로 기록 예정:`
        )
      )
      for (const k of targetKeys) {
        console.log(`  - ${TARGET_LABELS[k]} (${k})`)
      }
      return
    }

    deployState = recordTargetState(repoRoot, deployState, serverKeys, branchInfo.fullHead)
    if (appKeys.length > 0) {
      recordTargetState(repoRoot, deployState, appKeys, branchInfo.fullHead, {
        versionCode: readAndroidVersion(repoRoot).code,
      })
    }
    console.log(
      color.green(
        `✔ 배포 기준 커밋(${branchInfo.shortHead})을 기록했습니다: ${targetKeys
          .map((k) => TARGET_LABELS[k])
          .join(', ')}`
      )
    )
    return
  }

  const playKeyFile = options.play ? resolvePlayServiceAccount() : null
  if (playKeyFile) {
    deployState = await syncPlayRecord(repoRoot, deployState, playKeyFile, options)
  }
  const { dirtyEntries, analysis } = analyzeTargetChanges(repoRoot, deployState)

  const selected = options.preview
    ? { workers: false, hosting: true, firestoreRules: false, firestoreIndexes: false }
    : options.hasExplicitTarget
      ? { ...options.explicit }
      : {
          workers: analysis.workers.changed,
          hosting: analysis.hosting.changed,
          firestoreRules: analysis.firestoreRules.changed,
          firestoreIndexes: analysis.firestoreIndexes.changed,
        }

  // 앱은 변경이 있을 때만 배포하며, 이미 배포한 버전 번호는 다시 쓰지 않습니다.
  selected.android = options.android && analysis.android.changed
  selected.play = options.play && analysis.play.changed
  const deploysApp = selected.android || selected.play
  const androidVersion = deploysApp ? readAndroidVersion(repoRoot) : null

  const anySelected = ALL_TARGETS.some((k) => selected[k])

  console.log('')
  console.log(color.bold('=== Oh My Scrap 운영 배포 ==='))
  console.log(
    `  프로젝트: ${color.bold(config.firebaseProject)} (Firebase) / ${color.bold(
      config.workerName
    )} (Workers)`
  )
  console.log(
    `  브랜치  : ${color.bold(branchInfo.branch || 'detached HEAD')} @ ${color.dim(
      branchInfo.shortHead
    )}`
  )
  console.log(
    `  모드    : ${
      options.preview
        ? color.cyan(`프리뷰 채널 (${options.previewChannel}, 만료 ${options.expires})`)
        : options.hasExplicitTarget
          ? '수동 지정'
          : '변경분 자동 감지'
    }${options.dryRun ? color.yellow(' [DRY-RUN]') : ''}${
      options.check ? color.yellow(' [CHECK-ONLY]') : ''
    }`
  )
  console.log('')

  if (!options.preview) {
    printTargetSummary(analysis, selected, options)
    if (
      analysis.android.changed &&
      !deploysApp &&
      (selected.workers || selected.firestoreRules)
    ) {
      console.log(
        color.yellow('  ! 서버/규칙 변경이 이미 설치된 앱에서도 동작하는지 확인하세요 (앱은 재빌드 전까지 이전 화면).')
      )
    }
    if (selected.play && !selected.android && analysis.android.changed) {
      console.log(
        color.yellow('  ! 앱 테스터에게 전달하지 않은 앱 변경이 Google Play에 올라갑니다. 먼저 확인하려면 --android 로 배포하세요.')
      )
    }
    console.log('')
  }

  if (!anySelected) {
    console.log(color.green('✔ 마지막 배포 이후 변경된 배포 대상이 없습니다.'))
    console.log(
      color.dim('  강제 전체 배포가 필요하면 `npm run deploy:all` 또는 `--hosting` 등을 사용하세요.')
    )
    console.log('')
    return
  }

  try {
    validatePrerequisites(repoRoot, selected, options)
  } catch (err) {
    console.error(color.red(`오류: ${err.message}`))
    process.exit(1)
  }

  let androidSetup = null
  let playBundle = null
  if (deploysApp) {
    androidSetup = resolveAndroidSetup(repoRoot, { testers: selected.android, play: selected.play })
    const problems = [...androidSetup.problems]
    if (selected.play && !playKeyFile) {
      problems.push('Play 서비스 계정 키가 없습니다 (~/.config/oh-my-scrap/play-service-account.json 또는 PLAY_SERVICE_ACCOUNT).')
    }
    const releases = APP_TARGETS.map((key) => ({
      versionCode: deployState[key]?.versionCode || 0,
      changed: analysis[key].changed,
    }))
    if (needsVersionBump(androidVersion.code, releases)) {
      problems.unshift(
        `앱 버전 코드 ${androidVersion.code} 는 이미 배포했습니다. 'node scripts/deploy.mjs --bump-android' 실행 후 커밋하세요.`
      )
    }
    if (problems.length > 0) {
      const text = `Android 배포 준비 미충족:\n  - ${problems.join('\n  - ')}`
      if (!options.dryRun) {
        console.error(color.red(`오류: ${text}`))
        process.exit(1)
      }
      console.log(color.yellow(`  ! 경고: ${text}`))
    }
  }

  const isProductionDeploy = !options.preview && !options.check
  if (isProductionDeploy && branchInfo.branch !== 'main' && !options.allowBranch) {
    const msg = `현재 브랜치가 'main'이 아닙니다 (${branchInfo.branch || 'detached HEAD'}).`
    if (options.dryRun) {
      console.log(color.yellow(`  ! 경고: ${msg} (실제 배포 시 --allow-branch 또는 확인 필요)`))
    } else if (options.yes) {
      console.error(color.red(`오류: ${msg} 비대화형 배포를 허용하려면 --allow-branch 를 지정하세요.`))
      process.exit(1)
    } else {
      console.log(color.yellow(`  ! 경고: ${msg}`))
      const res = await promptConfirm('  그래도 프로덕션 배포를 계속 진행하시겠습니까?')
      if (res.nonInteractive) {
        console.error(
          color.red('오류: 비대화형 환경입니다. -f --allow-branch 옵션으로 실행하세요.')
        )
        process.exit(1)
      }
      if (!res.confirmed) {
        console.log(color.yellow('배포가 취소되었습니다.'))
        return
      }
    }
  }

  if (isProductionDeploy && dirtyEntries.length > 0 && !options.allowDirty) {
    const previewList = dirtyEntries
      .slice(0, 10)
      .map((e) => `    ${e.status} ${e.path}`)
      .join('\n')
    const moreText =
      dirtyEntries.length > 10 ? `\n    ... 외 ${dirtyEntries.length - 10}개 파일` : ''
    if (options.dryRun) {
      console.log(
        color.yellow(
          `  ! 경고: 커밋되지 않은 변경사항이 ${dirtyEntries.length}개 있습니다 (실제 배포 시 --allow-dirty 또는 확인 필요):`
        )
      )
      console.log(color.dim(`${previewList}${moreText}`))
    } else if (options.yes) {
      console.error(
        color.red(
          `오류: 커밋되지 않은 변경사항(${dirtyEntries.length}개)이 있습니다. 커밋 후 배포하거나 --allow-dirty 를 지정하세요.`
        )
      )
      console.error(color.dim(`${previewList}${moreText}`))
      process.exit(1)
    } else {
      console.log(
        color.yellow(`  ! 경고: 커밋되지 않은 변경사항이 ${dirtyEntries.length}개 있습니다:`)
      )
      console.log(color.dim(`${previewList}${moreText}`))
      const res = await promptConfirm('  커밋되지 않은 상태로 프로덕션 배포를 진행하시겠습니까?')
      if (res.nonInteractive) {
        console.error(
          color.red('오류: 비대화형 환경입니다. -f --allow-dirty 옵션으로 실행하세요.')
        )
        process.exit(1)
      }
      if (!res.confirmed) {
        console.log(color.yellow('배포가 취소되었습니다.'))
        return
      }
    }
  }

  const workerDir = path.join(repoRoot, 'workers', 'scrape-proxy')
  const firebaseTargets = formatFirebaseTargets(selected)

  // 1단계: 사전 검증 (원격 변경 전 모든 로컬 검증 수행)
  console.log(color.bold('1. 사전 검증'))
  ensureDeployDependencies(repoRoot, workerDir, selected, options)
  runDeployTests(repoRoot, workerDir, selected, options)
  if (selected.hosting || selected.android || selected.play || options.preview) {
    const lintRes = runShellCommand('npm run lint', {
      cwd: repoRoot,
      label: '프론트엔드 Lint 검사',
      dryRun: options.dryRun,
    })
    if (!lintRes.ok) {
      console.error(color.red('✖ Lint 검사에 실패해 배포를 중단합니다.'))
      process.exit(lintRes.status || 1)
    }

    const buildRes = runShellCommand('npm run build', {
      cwd: repoRoot,
      label: '프론트엔드 프로덕션 빌드 (dist/)',
      dryRun: options.dryRun,
    })
    if (!buildRes.ok) {
      console.error(color.red('✖ 프로덕션 빌드에 실패해 배포를 중단합니다.'))
      process.exit(buildRes.status || 1)
    }
  }

  if (selected.workers) {
    const dryWorkerRes = runShellCommand('npx wrangler deploy --dry-run', {
      cwd: workerDir,
      label: 'Cloudflare Workers 드라이런 검증',
      dryRun: options.dryRun,
    })
    if (!dryWorkerRes.ok) {
      console.error(color.red('✖ Workers 드라이런 검증에 실패해 배포를 중단합니다.'))
      console.error(
        color.dim('  인증 오류인 경우 `cd workers/scrape-proxy ; npx wrangler login` 을 실행하세요.')
      )
      process.exit(dryWorkerRes.status || 1)
    }
  }

  if (deploysApp) {
    const { env, buildCommand, stopCommand } = androidSetup
    const androidDir = path.join(repoRoot, 'android')
    const versionLabel = `${androidVersion.name}, ${androidVersion.code}`
    const builds = [
      selected.android && { command: buildCommand, label: `Android APK 빌드 (${versionLabel})` },
      selected.play && {
        command: getBundleBuildCommand(androidSetup),
        label: `Google Play 앱 번들 빌드 (${versionLabel})`,
      },
    ].filter(Boolean)
    let buildRes = runShellCommand('npm run android:sync', {
      cwd: repoRoot,
      env,
      label: 'Android 앱에 웹 빌드 복사',
      dryRun: options.dryRun,
    })
    for (const { command, label } of builds) {
      if (!buildRes.ok) break
      buildRes = runShellCommand(command, { cwd: androidDir, env, label, dryRun: options.dryRun })
    }
    if (!options.dryRun) {
      spawnSync(stopCommand, { cwd: androidDir, env, stdio: 'ignore', shell: true })
      if (!buildRes.ok) {
        console.error(color.red('✖ Android 빌드에 실패해 배포를 중단합니다.'))
        process.exit(buildRes.status || 1)
      }
      if (selected.android) {
        verifyAndroidApk(repoRoot, androidSetup, androidVersion)
        console.log(color.green('  ✔ APK 버전과 서명 확인 완료'))
      }
      if (selected.play) {
        playBundle = verifyAndroidBundle(repoRoot, androidSetup)
        console.log(color.green(`  ✔ 앱 번들 서명 확인 완료 (업로드 키 SHA-1 ${playBundle.sha1})`))
      }
    }
  }

  if (options.check) {
    console.log('')
    console.log(color.green('✔ 모든 사전 검증(--check)이 통과했습니다.'))
    return
  }

  // 실행 예정 원격 명령 정리
  const plannedSteps = []
  if (selected.workers) {
    plannedSteps.push(`Cloudflare Workers 배포 (${workerDir} -> npm run deploy)`)
    if (!options.noHealthCheck) {
      plannedSteps.push(`Workers 헬스체크 (https://${config.workerDomain}/health)`)
    }
  }
  if (options.preview) {
    plannedSteps.push(
      `Firebase Hosting 프리뷰 배포 (npx firebase-tools hosting:channel:deploy ${options.previewChannel} --expires ${options.expires})`
    )
  } else if (firebaseTargets.length > 0) {
    plannedSteps.push(
      `Firebase 프로덕션 배포 (npx firebase-tools deploy --only ${firebaseTargets.join(',')})`
    )
  }

  if (selected.android) {
    plannedSteps.push(
      `Android 앱 ${androidVersion.name} (${androidVersion.code}) 테스터 전달 (Firebase App Distribution)`
    )
  }
  if (selected.play) {
    plannedSteps.push(
      `Google Play ${DEFAULT_PLAY_TRACK} 트랙에 앱 번들 ${androidVersion.name} (${androidVersion.code}) 업로드`
    )
  }

  if (options.dryRun) {
    console.log('')
    console.log(color.bold('2. [DRY-RUN] 실행 예정 원격 배포'))
    if (selected.workers) {
      runShellCommand('npm run deploy', {
        cwd: workerDir,
        label: 'Cloudflare Workers 배포',
        dryRun: true,
      })
      if (!options.noHealthCheck) {
        console.log(color.dim(`  [DRY-RUN] GET https://${config.workerDomain}/health 확인`))
      }
    }
    if (options.preview) {
      runShellCommand(
        `npx firebase-tools hosting:channel:deploy ${options.previewChannel} --expires ${options.expires}`,
        {
          cwd: repoRoot,
          label: 'Firebase Hosting 프리뷰 배포',
          dryRun: true,
        }
      )
    } else if (firebaseTargets.length > 0) {
      runShellCommand(`npx firebase-tools deploy --only ${firebaseTargets.join(',')}`, {
        cwd: repoRoot,
        label: 'Firebase 프로덕션 배포',
        dryRun: true,
      })
    }
    for (const step of plannedSteps.filter((text) => /Android 앱|Google Play/.test(text))) {
      console.log(color.dim(`  [DRY-RUN] ${step}`))
    }
    console.log('')
    console.log(color.cyan('✔ 드라이런 완료 (실제 원격 변경 없음).'))
    return
  }

  // 2단계: 배포 승인 확인
  console.log('')
  console.log(color.bold('2. 배포 실행 계획'))
  for (const step of plannedSteps) {
    console.log(`  - ${step}`)
  }
  console.log('')

  if (!options.yes) {
    const res = await promptConfirm('위 계획대로 배포를 진행하시겠습니까?')
    if (res.nonInteractive) {
      console.error(
        color.red('오류: 비대화형 환경에서는 자동 승인 플래그(-f 또는 -y)가 필요합니다.')
      )
      process.exit(1)
    }
    if (!res.confirmed) {
      console.log(color.yellow('배포가 취소되었습니다.'))
      return
    }
    console.log('')
  }

  // 3단계: 원격 배포 실행 (Workers -> Health Check -> Firebase)
  console.log(color.bold('3. 원격 배포 실행'))
  const deployedSummary = []

  if (selected.workers) {
    const workerDeployRes = runShellCommand('npm run deploy', {
      cwd: workerDir,
      label: `Cloudflare Workers 배포 (${config.workerName})`,
    })
    if (!workerDeployRes.ok) {
      console.error(color.red('✖ Cloudflare Workers 배포에 실패해 후속 배포를 중단합니다.'))
      console.error(
        color.dim('  인증 오류인 경우 `cd workers/scrape-proxy ; npx wrangler login` 을 실행하세요.')
      )
      process.exit(workerDeployRes.status || 1)
    }
    deployedSummary.push(`Cloudflare Workers (${config.workerName})`)

    if (analysis.workers.dirtyFiles.length === 0 && branchInfo.fullHead) {
      deployState = recordTargetState(repoRoot, deployState, ['workers'], branchInfo.fullHead)
    }

    if (!options.noHealthCheck) {
      const healthy = await verifyWorkerHealth(config.workerDomain)
      if (!healthy) {
        console.error(
          color.red(
            `✖ Workers 헬스체크(https://${config.workerDomain}/health)가 통과하지 않아 Firebase 배포를 중단합니다.`
          )
        )
        process.exit(1)
      }
    }
  }

  if (options.preview) {
    const previewRes = runShellCommand(
      `npx firebase-tools hosting:channel:deploy ${options.previewChannel} --expires ${options.expires}`,
      {
        cwd: repoRoot,
        label: `Firebase 프리뷰 채널 배포 (${options.previewChannel})`,
      }
    )
    if (!previewRes.ok) {
      console.error(color.red('✖ Firebase 프리뷰 배포에 실패했습니다.'))
      console.error(color.dim('  인증 오류인 경우 `npx firebase-tools login --reauth` 를 실행하세요.'))
      process.exit(previewRes.status || 1)
    }
    deployedSummary.push(`Firebase Preview (${options.previewChannel})`)
  } else if (firebaseTargets.length > 0) {
    const fbRes = runShellCommand(
      `npx firebase-tools deploy --only ${firebaseTargets.join(',')}`,
      {
        cwd: repoRoot,
        label: `Firebase 프로덕션 배포 (${firebaseTargets.join(',')})`,
      }
    )
    if (!fbRes.ok) {
      console.error(color.red('✖ Firebase 배포에 실패했습니다.'))
      console.error(color.dim('  인증 오류인 경우 `npx firebase-tools login --reauth` 를 실행하세요.'))
      process.exit(fbRes.status || 1)
    }

    const fbStateKeys = ['hosting', 'firestoreRules', 'firestoreIndexes'].filter(
      (key) => selected[key] && analysis[key].dirtyFiles.length === 0
    )
    if (fbStateKeys.length > 0 && branchInfo.fullHead) {
      deployState = recordTargetState(repoRoot, deployState, fbStateKeys, branchInfo.fullHead)
    }
    deployedSummary.push(`Firebase (${firebaseTargets.join(', ')})`)
  }

  // 새 앱이 새 서버를 기대할 수 있으므로 앱은 마지막에 전달
  if (selected.android) {
    const appRes = distributeAndroid({
      repoRoot,
      setup: androidSetup,
      version: androidVersion,
      lastCommit: analysis.android.lastCommit,
      firebaseProject: config.firebaseProject,
    })
    if (!appRes.ok) {
      console.error(color.red('✖ Android 앱 전달에 실패했습니다. 앞선 서버/웹 배포는 완료된 상태입니다.'))
      process.exit(appRes.status || 1)
    }
    if (analysis.android.dirtyFiles.length === 0 && branchInfo.fullHead) {
      deployState = recordTargetState(repoRoot, deployState, ['android'], branchInfo.fullHead, {
        versionCode: androidVersion.code,
      })
    }
    deployedSummary.push(`Android 앱 ${androidVersion.name} (${androidVersion.code})`)
  }

  if (selected.play) {
    console.log(color.bold(`▸ Google Play ${DEFAULT_PLAY_TRACK} 트랙에 앱 번들 업로드`))
    try {
      const result = await uploadBundleToPlay({
        keyFile: playKeyFile,
        packageName: readAndroidPackageName(repoRoot),
        bundlePath: playBundle.bundlePath,
        mappingPath: playBundle.mappingPath,
        versionCode: androidVersion.code,
        versionName: androidVersion.name,
        releaseNotes: getAndroidReleaseNotes(repoRoot, androidVersion, analysis.play.lastCommit),
      })
      const draft = result.status === 'draft'
      console.log(
        color.green(`  ✔ Google Play ${result.track} 트랙에 올림${draft ? ' (초안: Play Console에서 출시 필요)' : ''}`)
      )
      deployedSummary.push(`Google Play ${result.track} ${androidVersion.name}${draft ? ' 초안' : ''}`)
    } catch (err) {
      console.error(color.red(`✖ Google Play 업로드 실패: ${err.message}`))
      console.error(color.dim('  앞선 배포는 완료됐습니다. 다시 올리려면 `node scripts/deploy.mjs --play`'))
      process.exit(1)
    }
    if (analysis.play.dirtyFiles.length === 0 && branchInfo.fullHead) {
      deployState = recordTargetState(repoRoot, deployState, ['play'], branchInfo.fullHead, {
        versionCode: androidVersion.code,
      })
    }
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1)
  console.log('')
  console.log(color.green(color.bold(`✔ 운영 배포 완료 (${elapsedSec}초)`)))
  console.log(`  배포 대상 : ${deployedSummary.join(' / ')}`)
  if (!options.preview) {
    if (selected.hosting) {
      console.log(`  서비스 URL: https://ohmyscrap.app (https://${config.firebaseProject}.web.app)`)
    }
    if (selected.workers) {
      console.log(`  API URL   : https://${config.workerDomain}`)
    }
    if (firebaseTargets.length > 0) {
      console.log(
        `  콘솔      : https://console.firebase.google.com/project/${config.firebaseProject}/overview`
      )
    }
  }
  console.log('')
}

main().catch((err) => {
  console.error(color.red(`오류: ${err.message}`))
  process.exit(1)
})
