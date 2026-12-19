#!/usr/bin/env node
/**
 * docs/private/todo-list(Git 무시)를 main 및 모든 워크트리에 동기화하는 스크립트.
 *
 * Git 이력이 없는 폴더이므로 마지막 동기화 상태(파일 해시)를 공용 .git 디렉터리에 기록하고,
 * 그 이후 한쪽에서만 바뀐 파일을 나머지 워크트리에 전파합니다.
 * 여러 워크트리에서 서로 다르게 바뀐 파일이 있으면 아무것도 쓰지 않고 중단합니다.
 *
 * 사용법:
 *   node scripts/sync-todo.mjs [--dry-run] [--from <브랜치>]
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const TODO_DIR = 'docs/private/todo-list'
const STATE_FILE = 'oms-todo-sync.json'
const BACKUP_DIR = 'oms-todo-backups'

const HELP = `
docs/private/todo-list 워크트리 동기화

사용법:
  node scripts/sync-todo.mjs [옵션]

옵션:
  --from <브랜치>   서로 다르게 수정된 파일은 이 브랜치의 워크트리 내용을 사용
  -n, --dry-run     파일을 바꾸지 않고 예정 작업만 출력
  -h, --help        도움말 출력
`

function parseArgs(argv) {
  const options = { dryRun: false, from: null, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '-n' || arg === '--dry-run') options.dryRun = true
    else if (arg === '-h' || arg === '--help') options.help = true
    else if (arg === '--from') {
      options.from = argv[i += 1]
      if (!options.from || options.from.startsWith('-')) throw new Error('--from 에 브랜치 이름이 필요합니다.')
    } else throw new Error(`알 수 없는 옵션: ${arg}`)
  }
  return options
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

function listWorktrees(cwd) {
  return git(['worktree', 'list', '--porcelain'], cwd)
    .split(/\r?\n\r?\n/)
    .map((block) => {
      const lines = block.split(/\r?\n/)
      const value = (key) => lines.find((line) => line.startsWith(`${key} `))?.slice(key.length + 1)
      const root = path.resolve(value('worktree'))
      return {
        root,
        label: value('branch')?.replace('refs/heads/', '') || path.basename(root),
        bare: lines.includes('bare'),
      }
    })
    .filter((wt) => !wt.bare && fs.existsSync(wt.root))
}

const hashOf = (content) => createHash('sha256').update(content).digest('hex')

/** 폴더 안의 일반 파일을 `상대 경로 → 해시`로 읽습니다. 심볼릭 링크는 다른 곳을 덮어쓸 수 있어 거부합니다. */
function scanFiles(dir, prefix = '', files = {}) {
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false })
  if (!stat) return files
  if (!stat.isDirectory()) throw new Error(`일반 폴더가 아니어서 동기화할 수 없습니다: ${dir}`)
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    const relPath = prefix + entry.name
    if (entry.isDirectory()) scanFiles(fullPath, `${relPath}/`, files)
    else if (entry.isFile()) files[relPath] = hashOf(fs.readFileSync(fullPath))
    else throw new Error(`심볼릭 링크·특수 파일은 동기화할 수 없습니다: ${fullPath}`)
  }
  return files
}

/**
 * 파일별로 어느 워크트리의 내용을 쓸지 정합니다.
 * @param {{label: string, root: string, files: Record<string, string>}[]} trees
 * @param {{files: Record<string, string>, roots: string[]}} state 마지막 동기화 상태
 */
export function planTodoSync(trees, state, from = null) {
  const conflicts = []
  const actions = []
  const finalFiles = {}
  const allPaths = new Set([...Object.keys(state.files), ...trees.flatMap((tree) => Object.keys(tree.files))])

  for (const file of [...allPaths].sort()) {
    const baseHash = state.files[file] ?? null
    const versions = new Map() // 마지막 동기화 이후 바뀐 해시(null이면 삭제) → 워크트리
    for (const tree of trees) {
      const hash = tree.files[file] ?? null
      if (hash === baseHash) continue
      // 처음 참여하거나 폴더가 비어 있는 워크트리에 파일이 없는 것은 삭제가 아닙니다.
      const isNewTree = !state.roots.includes(tree.root) || Object.keys(tree.files).length === 0
      if (hash === null && isNewTree) continue
      if (!versions.has(hash)) versions.set(hash, tree)
    }

    let source = null
    let finalHash = baseHash
    if (versions.size === 1) {
      [[finalHash, source]] = versions
    } else if (versions.size > 1) {
      source = trees.find((tree) => tree.label === from)
      if (!source) {
        const labels = trees
          .filter((tree) => versions.has(tree.files[file] ?? null))
          .map((tree) => `${tree.label}${tree.files[file] ? '' : '(없음)'}`)
        conflicts.push({ file, labels })
        continue
      }
      finalHash = source.files[file] ?? null
    }

    if (finalHash !== null) {
      source = trees.find((tree) => tree.files[file] === finalHash)
      // 모든 워크트리에서 사라진 파일은 되살릴 원본이 없으므로 기록에서만 지웁니다.
      if (!source) continue
      finalFiles[file] = finalHash
    }
    for (const tree of trees) {
      const hash = tree.files[file] ?? null
      if (hash === finalHash) continue
      const type = finalHash === null ? 'delete' : hash === null ? 'add' : 'update'
      actions.push({ type, file, source, target: tree, previousHash: hash })
    }
  }
  return { conflicts, actions, finalFiles }
}

function readState(statePath) {
  if (!fs.existsSync(statePath)) return { files: {}, roots: [] }
  return JSON.parse(fs.readFileSync(statePath, 'utf8'))
}

function applyAction({ type, file, source, target, previousHash }, backupRoot) {
  const targetPath = path.join(target.root, TODO_DIR, file)
  const currentHash = fs.existsSync(targetPath) ? hashOf(fs.readFileSync(targetPath)) : null
  if (currentHash !== previousHash) {
    throw new Error(`동기화 중 파일이 수정되어 중단했습니다. 다시 실행하세요: ${targetPath}`)
  }
  if (previousHash !== null) {
    const backupPath = path.join(backupRoot, target.label, file)
    fs.mkdirSync(path.dirname(backupPath), { recursive: true })
    fs.copyFileSync(targetPath, backupPath)
  }
  if (type === 'delete') {
    fs.rmSync(targetPath)
    return
  }
  const sourcePath = path.join(source.root, TODO_DIR, file)
  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  fs.copyFileSync(sourcePath, targetPath)
  const { atime, mtime } = fs.statSync(sourcePath)
  fs.utimesSync(targetPath, atime, mtime)
}

export function main(argv = process.argv.slice(2), cwd = process.cwd()) {
  const options = parseArgs(argv)
  if (options.help) {
    console.log(HELP)
    return 0
  }

  const trees = listWorktrees(cwd).map((wt) => ({ ...wt, files: scanFiles(path.join(wt.root, TODO_DIR)) }))
  if (options.from && !trees.some((tree) => tree.label === options.from)) {
    throw new Error(`--from 브랜치의 워크트리가 없습니다: ${options.from}`)
  }
  if (trees.every((tree) => Object.keys(tree.files).length === 0)) {
    throw new Error(`어느 워크트리에도 ${TODO_DIR} 파일이 없습니다.`)
  }

  const gitDir = path.resolve(cwd, git(['rev-parse', '--git-common-dir'], cwd))
  const statePath = path.join(gitDir, STATE_FILE)
  const { conflicts, actions, finalFiles } = planTodoSync(trees, readState(statePath), options.from)

  console.log(`todo-list 동기화 대상: ${trees.map((tree) => tree.label).join(', ')}`)
  if (conflicts.length > 0) {
    console.error('\n✖ 워크트리마다 내용이 다른 파일이 있어 아무것도 바꾸지 않았습니다.')
    for (const { file, labels } of conflicts) console.error(`  - ${file}: ${labels.join(' / ')}`)
    console.error('내용을 직접 합친 워크트리를 --from <브랜치> 로 지정해 다시 실행하세요.')
    return 1
  }

  const names = { add: '추가', update: '갱신', delete: '삭제' }
  for (const { type, file, target } of actions) console.log(`  ${names[type]}  ${target.label}: ${file}`)
  if (options.dryRun) {
    console.log(actions.length ? `◎ 예정 ${actions.length}건 (드라이런)` : '✔ 이미 모두 같습니다.')
    return 0
  }

  const backupRoot = path.join(gitDir, BACKUP_DIR, new Date().toISOString().replace(/[:.]/g, '-'))
  for (const action of actions) applyAction(action, backupRoot)
  const state = { files: finalFiles, roots: trees.map((tree) => tree.root) }
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`)

  console.log(actions.length ? `✔ ${actions.length}건 동기화 완료` : '✔ 이미 모두 같습니다.')
  if (fs.existsSync(backupRoot)) console.log(`  이전 내용 백업: ${backupRoot}`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = main()
  } catch (error) {
    console.error(`✖ ${error.message}`)
    process.exitCode = 1
  }
}
