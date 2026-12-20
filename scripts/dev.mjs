#!/usr/bin/env node
/**
 * 로컬 개발 서버(Vite 및 선택적 Cloudflare Workers) 실행 런처.
 * 모든 Git 워크트리에서 동일한 명령으로 누락된 환경 파일/의존성을 점검한 뒤 서버를 실행합니다.
 *
 * 사용법:
 *   node scripts/dev.mjs [옵션]
 *   npm run dev
 *   npm run dev:all
 */

import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectPackageDependencies, formatDependencyIssues } from './deps-utils.mjs'

const USE_COLOR = process.stdout.isTTY && !process.env.NO_COLOR
const color = {
  reset: (s) => (USE_COLOR ? `\x1b[0m${s}\x1b[0m` : s),
  bold: (s) => (USE_COLOR ? `\x1b[1m${s}\x1b[0m` : s),
  dim: (s) => (USE_COLOR ? `\x1b[2m${s}\x1b[0m` : s),
  green: (s) => (USE_COLOR ? `\x1b[32m${s}\x1b[0m` : s),
  yellow: (s) => (USE_COLOR ? `\x1b[33m${s}\x1b[0m` : s),
  red: (s) => (USE_COLOR ? `\x1b[31m${s}\x1b[0m` : s),
  cyan: (s) => (USE_COLOR ? `\x1b[36m${s}\x1b[0m` : s),
  magenta: (s) => (USE_COLOR ? `\x1b[35m${s}\x1b[0m` : s),
}

const DEFAULT_VITE_PORT = 5173
const DEFAULT_WORKER_PORT = 8787
const PORT_PROBE_TIMEOUT_MS = 150
const WINDOWS_KILL_TIMEOUT_MS = 1500

function printHelp() {
  console.log(`
${color.bold('Oh My Scrap 로컬 개발 서버 런처 (Vite + 선택적 Cloudflare Workers)')}

${color.bold('사용법:')}
  node scripts/dev.mjs [옵션]
  npm run dev
  npm run dev:all

${color.bold('옵션:')}
  -w, --with-worker       프론트엔드(Vite)와 로컬 Worker(wrangler dev)를 함께 실행
                          (VITE_SCRAPE_PROXY_URL 을 로컬 Worker 주소로 자동 연결)
  --port <포트>           Vite 개발 서버 포트 지정 (기본값: ${DEFAULT_VITE_PORT})
  --worker-port <포트>    로컬 Worker 포트 지정 (기본값: ${DEFAULT_WORKER_PORT})
  --host [호스트]         Vite --host 옵션 전달 (값 생략 시 0.0.0.0 바인딩)
  --open                  Vite 시작 시 브라우저 자동 열기
  --no-install            node_modules 누락 시 자동 npm install 건너뛰기
  --no-copy-env           링크된 워크트리에서 메인 워크트리 .env/.dev.vars 자동 복사 안 함
  -n, --dry-run           파일 복사·설치·서버 실행 없이 상태 진단과 예정 명령만 출력
  -h, --help              도움말 출력

${color.bold('예시:')}
  npm run dev                                        # 프론트엔드만 실행 (누락 파일/의존성 자동 점검)
  npm run dev:all                                    # 프론트엔드 + 로컬 Worker 동시 실행
  node scripts/dev.mjs --dry-run                     # 현재 워크트리 상태 및 실행 예정 명령 확인
  node scripts/dev.mjs --with-worker --port 5173     # 포트 명시 후 로컬 풀스택 실행
  node scripts/dev.mjs --host --open                 # LAN 접속 허용 + 브라우저 자동 열기
`.trim())
}

function parsePort(rawValue, flagName) {
  if (!rawValue || !/^\d+$/.test(rawValue)) {
    throw new Error(`${flagName} 옵션에는 1~65535 범위의 포트 번호가 필요합니다.`)
  }
  const port = Number(rawValue)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${flagName} 포트 번호는 1~65535 범위여야 합니다: ${rawValue}`)
  }
  return port
}

function parseArgs(argv) {
  const options = {
    withWorker: false,
    port: DEFAULT_VITE_PORT,
    workerPort: DEFAULT_WORKER_PORT,
    host: null,
    open: false,
    noInstall: false,
    noCopyEnv: false,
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
      case '-w':
      case '--with-worker':
        options.withWorker = true
        break
      case '-n':
      case '--dry-run':
        options.dryRun = true
        break
      case '--open':
        options.open = true
        break
      case '--no-install':
        options.noInstall = true
        break
      case '--no-copy-env':
        options.noCopyEnv = true
        break
      case '--port':
        options.port = parsePort(argv[++i], '--port')
        break
      case '--worker-port':
        options.workerPort = parsePort(argv[++i], '--worker-port')
        break
      case '--host': {
        const next = argv[i + 1]
        if (next && !next.startsWith('-')) {
          options.host = next
          i += 1
        } else {
          options.host = true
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

function resolveRepoRoot() {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url))
  const fallbackRoot = path.resolve(scriptDir, '..')
  const res = runGit(['rev-parse', '--show-toplevel'], { cwd: fallbackRoot, allowFailure: true })
  return res.ok ? path.resolve(res.stdout.trim()) : fallbackRoot
}

function resolveMainWorktreeRoot(repoRoot) {
  const res = runGit(['worktree', 'list', '--porcelain'], { cwd: repoRoot, allowFailure: true })
  if (!res.ok || !res.stdout) return null
  for (const line of res.stdout.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) {
      const worktreePath = line.slice('worktree '.length).trim()
      if (worktreePath) {
        return path.resolve(worktreePath)
      }
    }
  }
  return null
}

function isSamePath(a, b) {
  if (!a || !b) return false
  const resolvedA = path.resolve(a)
  const resolvedB = path.resolve(b)
  return process.platform === 'win32'
    ? resolvedA.toLowerCase() === resolvedB.toLowerCase()
    : resolvedA === resolvedB
}

function getCurrentBranch(repoRoot) {
  const branchRes = runGit(['branch', '--show-current'], { cwd: repoRoot, allowFailure: true })
  if (branchRes.ok && branchRes.stdout.trim()) {
    return branchRes.stdout.trim()
  }
  const headRes = runGit(['rev-parse', '--short', 'HEAD'], { cwd: repoRoot, allowFailure: true })
  return headRes.ok && headRes.stdout.trim() ? `detached (${headRes.stdout.trim()})` : 'detached'
}

function ensureEnvFile({ repoRoot, mainRoot, relPath, description, noCopyEnv, dryRun }) {
  const targetPath = path.join(repoRoot, relPath)
  if (fs.existsSync(targetPath)) {
    return { status: 'present', relPath }
  }

  const isLinkedWorktree = Boolean(mainRoot && !isSamePath(repoRoot, mainRoot))
  const sourcePath = isLinkedWorktree ? path.join(mainRoot, relPath) : null
  if (!noCopyEnv && sourcePath && fs.existsSync(sourcePath)) {
    if (dryRun) {
      console.log(color.dim(`  [DRY-RUN] 메인 워크트리에서 복사 예정: ${relPath}`))
      return { status: 'would_copy', relPath }
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true })
    fs.copyFileSync(sourcePath, targetPath)
    console.log(color.green(`✓ 메인 워크트리에서 ${relPath} 복사 완료`))
    return { status: 'copied', relPath }
  }

  console.log(color.yellow(`⚠ ${relPath} 파일이 없습니다 (${description}).`))
  return { status: 'missing', relPath }
}

function ensureDependencies({ targetDir, label, packageCheckPath, binRelPath, noInstall, dryRun }) {
  const pkgPath = path.join(targetDir, packageCheckPath)
  const binPath = path.join(targetDir, binRelPath)
  const depReport = inspectPackageDependencies(targetDir)
  if (fs.existsSync(pkgPath) && fs.existsSync(binPath) && depReport.ok) {
    return { status: 'present', binPath, detail: '' }
  }

  const reason = !depReport.ok ? formatDependencyIssues(depReport) : '실행 파일 누락'

  if (noInstall) {
    throw new Error(
      `${label} 의존성 불일치 (${reason}). (${targetDir} 에서 \`npm install\` 을 먼저 실행하거나 --no-install 옵션을 제거하세요.)`
    )
  }

  if (dryRun) {
    console.log(color.yellow(`⚠ ${label} 의존성 불일치 감지 (${reason})`))
    console.log(color.dim(`  [DRY-RUN] (${targetDir}) $ npm install`))
    return { status: 'would_install', binPath, detail: reason }
  }

  console.log(color.cyan(`▸ ${label} 의존성 불일치 감지 (${reason}) — npm install 실행 중...`))
  const result = spawnSync('npm', ['install'], {
    cwd: targetDir,
    stdio: 'inherit',
    shell: true,
  })
  if (result.error) {
    throw new Error(`${label} npm install 실행 실패: ${result.error.message}`)
  }
  if (result.status !== 0) {
    throw new Error(`${label} npm install 이 종료 코드 ${result.status}로 실패했습니다.`)
  }
  if (!fs.existsSync(binPath)) {
    throw new Error(`${label} npm install 후에도 실행 파일을 찾을 수 없습니다: ${binPath}`)
  }
  const postReport = inspectPackageDependencies(targetDir)
  if (!postReport.ok) {
    throw new Error(
      `${label} npm install 후에도 의존성 불일치가 남아 있습니다: ${formatDependencyIssues(postReport)}`
    )
  }
  console.log(color.green(`✓ ${label} 의존성 설치 완료`))
  return { status: 'installed', binPath, detail: reason }
}

function probeTcpHost(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port })
    let settled = false
    const finish = (inUse) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(inUse)
    }

    socket.setTimeout(PORT_PROBE_TIMEOUT_MS)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
}

async function checkPortInUse(port) {
  const results = await Promise.all([
    probeTcpHost('127.0.0.1', port),
    probeTcpHost('::1', port),
  ])
  return results.some(Boolean)
}

function pipePrefixedStream(stream, prefix, targetStream) {
  if (!stream) return
  let remainder = ''
  stream.setEncoding('utf8')
  stream.on('data', (chunk) => {
    remainder += chunk
    const lines = remainder.split(/\r?\n/)
    remainder = lines.pop() ?? ''
    for (const line of lines) {
      targetStream.write(`${prefix}${line}\n`)
    }
  })
  stream.on('end', () => {
    if (remainder.length > 0) {
      targetStream.write(`${prefix}${remainder}\n`)
      remainder = ''
    }
  })
}

function terminateChildProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return null
  }
  try {
    child.kill()
  } catch {
    // 이미 종료된 프로세스 무시
  }

  if (process.platform !== 'win32' || !child.pid) {
    return null
  }

  const timer = setTimeout(() => {
    if (child.exitCode !== null || child.signalCode !== null) return
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
      })
    } catch {
      // 이미 종료되었거나 권한 제한 시 무시
    }
  }, WINDOWS_KILL_TIMEOUT_MS)
  timer.unref()
  return timer
}

function buildViteArgs(viteBin, options) {
  const args = [viteBin, '--port', String(options.port)]
  if (options.host === true) {
    args.push('--host')
  } else if (typeof options.host === 'string') {
    args.push('--host', options.host)
  }
  if (options.open) {
    args.push('--open')
  }
  return args
}

function printSummaryHeader({ branch, isLinkedWorktree, repoRoot, options, workerUrl }) {
  const worktreeLabel = isLinkedWorktree
    ? `${color.cyan('링크된 워크트리')} (${repoRoot})`
    : `메인 워크트리 (${repoRoot})`
  console.log('')
  console.log(color.bold('Oh My Scrap 개발 서버'))
  console.log(`  브랜치   : ${color.green(branch)}`)
  console.log(`  워크트리 : ${worktreeLabel}`)
  console.log(`  프론트   : ${color.cyan(`http://localhost:${options.port}`)}`)
  if (options.withWorker) {
    console.log(`  Worker   : ${color.magenta(workerUrl)}`)
    console.log(`  프록시   : ${color.dim(`VITE_SCRAPE_PROXY_URL=${workerUrl} (프로세스 환경 변수로 주입)`)}`)
  }
  console.log('')
}

function runSingleVite({ repoRoot, viteArgs, viteEnv }) {
  const child = spawn(process.execPath, viteArgs, {
    cwd: repoRoot,
    env: viteEnv,
    stdio: 'inherit',
  })

  let signalReceived = false
  const handleSignal = () => {
    signalReceived = true
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill('SIGTERM')
      } catch {
        // 무시
      }
    }
  }

  process.on('SIGINT', handleSignal)
  process.on('SIGTERM', handleSignal)

  child.on('error', (err) => {
    console.error(color.red(`✖ Vite 실행 실패: ${err.message}`))
    process.exit(1)
  })

  child.on('exit', (code, signal) => {
    process.off('SIGINT', handleSignal)
    process.off('SIGTERM', handleSignal)
    if (signalReceived) {
      process.exit(0)
    }
    process.exit(code ?? (signal ? 0 : 1))
  })
}

function runDualServers({ repoRoot, workerDir, viteArgs, viteEnv, workerArgs, workerEnv }) {
  const viteChild = spawn(process.execPath, viteArgs, {
    cwd: repoRoot,
    env: viteEnv,
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  const workerChild = spawn(process.execPath, workerArgs, {
    cwd: workerDir,
    env: workerEnv,
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  const children = [
    { name: 'vite', child: viteChild, timer: null },
    { name: 'worker', child: workerChild, timer: null },
  ]

  pipePrefixedStream(viteChild.stdout, color.cyan('[vite] '), process.stdout)
  pipePrefixedStream(viteChild.stderr, color.cyan('[vite] '), process.stderr)
  pipePrefixedStream(workerChild.stdout, color.magenta('[worker] '), process.stdout)
  pipePrefixedStream(workerChild.stderr, color.magenta('[worker] '), process.stderr)

  let shuttingDown = false
  let desiredExitCode = 0

  const isRunning = (entry) => entry.child.exitCode === null && entry.child.signalCode === null

  const maybeExitParent = () => {
    if (children.every((entry) => !isRunning(entry))) {
      for (const entry of children) {
        if (entry.timer) {
          clearTimeout(entry.timer)
          entry.timer = null
        }
      }
      process.exit(desiredExitCode)
    }
  }

  const shutdown = (exitCode) => {
    if (shuttingDown) return
    shuttingDown = true
    desiredExitCode = exitCode
    for (const entry of children) {
      if (isRunning(entry)) {
        entry.timer = terminateChildProcess(entry.child)
      }
    }
    maybeExitParent()
  }

  const handleSignal = () => {
    if (!shuttingDown) {
      console.log(color.dim('\n개발 서버를 종료하는 중입니다...'))
    }
    shutdown(0)
  }

  process.on('SIGINT', handleSignal)
  process.on('SIGTERM', handleSignal)

  for (const entry of children) {
    entry.child.on('error', (err) => {
      console.error(color.red(`✖ [${entry.name}] 프로세스 오류: ${err.message}`))
      shutdown(1)
    })

    entry.child.on('exit', (code, signal) => {
      if (entry.timer) {
        clearTimeout(entry.timer)
        entry.timer = null
      }

      if (!shuttingDown) {
        const reason = code !== null ? `코드 ${code}` : `시그널 ${signal}`
        console.log(color.yellow(`\n⚠ [${entry.name}] 프로세스가 종료되었습니다 (${reason}). 나머지 프로세스를 정리합니다.`))
        shutdown(code === 0 ? 0 : code || 1)
        return
      }

      maybeExitParent()
    })
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    printHelp()
    return
  }

  const repoRoot = resolveRepoRoot()
  const mainRoot = resolveMainWorktreeRoot(repoRoot)
  const isLinkedWorktree = Boolean(mainRoot && !isSamePath(repoRoot, mainRoot))
  const branch = getCurrentBranch(repoRoot)
  const workerDir = path.join(repoRoot, 'workers', 'scrape-proxy')
  const workerUrl = `http://localhost:${options.workerPort}`

  // 1. 환경 파일 점검 및 링크된 워크트리 자동 복사
  const envResults = [
    ensureEnvFile({
      repoRoot,
      mainRoot,
      relPath: '.env',
      description: 'Firebase 설정 및 VITE_SCRAPE_PROXY_URL',
      noCopyEnv: options.noCopyEnv,
      dryRun: options.dryRun,
    }),
  ]

  if (options.withWorker) {
    envResults.push(
      ensureEnvFile({
        repoRoot,
        mainRoot,
        relPath: path.join('workers', 'scrape-proxy', '.dev.vars'),
        description: '로컬 Worker 시크릿: GEMINI_API_KEY, YOUTUBE_API_KEY',
        noCopyEnv: options.noCopyEnv,
        dryRun: options.dryRun,
      })
    )
  }

  // 2. 의존성 점검 및 필요 시 자동 설치
  const viteDep = ensureDependencies({
    targetDir: repoRoot,
    label: '프론트엔드(Vite)',
    packageCheckPath: path.join('node_modules', 'vite', 'package.json'),
    binRelPath: path.join('node_modules', 'vite', 'bin', 'vite.js'),
    noInstall: options.noInstall,
    dryRun: options.dryRun,
  })

  let workerDep = null
  if (options.withWorker) {
    workerDep = ensureDependencies({
      targetDir: workerDir,
      label: 'Worker(Wrangler)',
      packageCheckPath: path.join('node_modules', 'wrangler', 'package.json'),
      binRelPath: path.join('node_modules', 'wrangler', 'bin', 'wrangler.js'),
      noInstall: options.noInstall,
      dryRun: options.dryRun,
    })
  }

  // 3. 포트 점유 및 CORS 안내
  const [vitePortInUse, workerPortInUse] = await Promise.all([
    checkPortInUse(options.port),
    options.withWorker ? checkPortInUse(options.workerPort) : Promise.resolve(false),
  ])

  if (vitePortInUse) {
    console.log(
      color.yellow(
        `⚠ 포트 ${options.port}이(가) 이미 사용 중입니다. Vite가 다음 빈 포트로 자동 이동하며, 허용된 Origin(5173/4173) 외 포트에서는 API CORS가 차단될 수 있습니다.`
      )
    )
  }
  if (options.port !== 5173 && options.port !== 4173) {
    console.log(
      color.yellow(
        `ℹ 참고: workers/scrape-proxy/wrangler.toml 의 ALLOWED_ORIGINS 기본 허용 포트는 5173 / 4173 입니다 (현재 지정 포트: ${options.port}).`
      )
    )
  }
  if (options.withWorker && workerPortInUse) {
    console.log(
      color.yellow(
        `⚠ Worker 포트 ${options.workerPort}이(가) 이미 사용 중입니다. 다른 포트를 쓰려면 --worker-port <포트> 옵션을 지정하세요.`
      )
    )
  }

  // 4. 실행 인자/환경 구성
  const viteArgs = buildViteArgs(viteDep.binPath, options)
  const viteEnv = {
    ...process.env,
    ...(USE_COLOR && !process.env.FORCE_COLOR ? { FORCE_COLOR: '1' } : {}),
    ...(options.withWorker ? { VITE_SCRAPE_PROXY_URL: workerUrl } : {}),
  }

  const workerArgs = workerDep
    ? [workerDep.binPath, 'dev', '--var', 'APP_CHECK_MODE:off', '--port', String(options.workerPort)]
    : []
  const workerEnv = {
    ...process.env,
    ...(USE_COLOR && !process.env.FORCE_COLOR ? { FORCE_COLOR: '1' } : {}),
  }

  if (options.dryRun) {
    printSummaryHeader({ branch, isLinkedWorktree, repoRoot, options, workerUrl })
    console.log(color.bold('진단 결과 (DRY-RUN):'))
    for (const item of envResults) {
      console.log(`  - ${item.relPath}: ${item.status}`)
    }
    console.log(
      `  - 프론트엔드 의존성: ${viteDep.status}${viteDep.detail ? ` (${viteDep.detail})` : ''}`
    )
    if (workerDep) {
      console.log(
        `  - Worker 의존성    : ${workerDep.status}${workerDep.detail ? ` (${workerDep.detail})` : ''}`
      )
    }
    console.log(`  - 포트 ${options.port} 상태   : ${vitePortInUse ? '사용 중' : '사용 가능'}`)
    if (options.withWorker) {
      console.log(`  - 포트 ${options.workerPort} 상태   : ${workerPortInUse ? '사용 중' : '사용 가능'}`)
    }
    console.log('')
    console.log(color.bold('실행 예정 명령:'))
    console.log(color.dim(`  [DRY-RUN] (${repoRoot}) $ ${process.execPath} ${viteArgs.join(' ')}`))
    if (options.withWorker) {
      console.log(color.dim(`  [DRY-RUN] VITE_SCRAPE_PROXY_URL=${workerUrl}`))
      console.log(color.dim(`  [DRY-RUN] (${workerDir}) $ ${process.execPath} ${workerArgs.join(' ')}`))
    }
    return
  }

  printSummaryHeader({ branch, isLinkedWorktree, repoRoot, options, workerUrl })

  if (options.withWorker) {
    runDualServers({
      repoRoot,
      workerDir,
      viteArgs,
      viteEnv,
      workerArgs,
      workerEnv,
    })
  } else {
    runSingleVite({
      repoRoot,
      viteArgs,
      viteEnv,
    })
  }
}

main().catch((err) => {
  console.error(color.red(`✖ ${err.message}`))
  process.exit(1)
})
