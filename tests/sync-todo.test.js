import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../scripts/sync-todo.mjs', import.meta.url))

function setup(t) {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'oms-todo-')))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const roots = { main: path.join(temp, 'main'), a: path.join(temp, 'a'), b: path.join(temp, 'b') }
  const git = (...args) => execFileSync('git', args, { cwd: roots.main, stdio: 'ignore' })
  fs.mkdirSync(roots.main)
  git('init', '-b', 'main')
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '--allow-empty', '-m', 'init')
  git('worktree', 'add', '-b', 'feat/a', roots.a)
  git('worktree', 'add', '-b', 'feat/b', roots.b)

  const file = (tree, name) => path.join(roots[tree], 'docs/private/todo-list', name)
  return {
    roots,
    git,
    write(tree, name, content) {
      fs.mkdirSync(path.dirname(file(tree, name)), { recursive: true })
      fs.writeFileSync(file(tree, name), content)
    },
    read: (tree, name) => (fs.existsSync(file(tree, name)) ? fs.readFileSync(file(tree, name), 'utf8') : null),
    remove: (tree, name) => fs.rmSync(file(tree, name)),
    run: (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: roots.a, encoding: 'utf8' }),
  }
}

test('한 워크트리의 추가·수정·삭제를 전체에 전파하고 이전 내용을 백업한다', (t) => {
  const repo = setup(t)
  repo.write('main', 'plan.md', 'v1')
  repo.write('main', 'sub/old.md', 'old')
  assert.equal(repo.run().status, 0)
  for (const tree of ['a', 'b']) assert.equal(repo.read(tree, 'sub/old.md'), 'old')

  repo.write('a', 'plan.md', 'v2')
  repo.remove('b', 'sub/old.md')
  assert.equal(repo.run('--dry-run').status, 0)
  assert.equal(repo.read('main', 'plan.md'), 'v1')

  assert.equal(repo.run().status, 0)
  for (const tree of ['main', 'a', 'b']) {
    assert.equal(repo.read(tree, 'plan.md'), 'v2')
    assert.equal(repo.read(tree, 'sub/old.md'), null)
  }
  const backups = path.join(repo.roots.main, '.git/oms-todo-backups')
  const [stamp] = fs.readdirSync(backups)
  assert.equal(fs.readFileSync(path.join(backups, stamp, 'main/plan.md'), 'utf8'), 'v1')
})

test('서로 다르게 수정되면 아무것도 쓰지 않고, --from 지정 시 해당 내용을 사용한다', (t) => {
  const repo = setup(t)
  repo.write('main', 'plan.md', 'v1')
  repo.run()
  repo.write('a', 'plan.md', 'from a')
  repo.write('b', 'plan.md', 'from b')
  repo.write('b', 'new.md', 'new')

  assert.equal(repo.run().status, 1)
  assert.equal(repo.read('main', 'plan.md'), 'v1')
  assert.equal(repo.read('main', 'new.md'), null)

  assert.equal(repo.run('--from', 'feat/b').status, 0)
  for (const tree of ['main', 'a', 'b']) {
    assert.equal(repo.read(tree, 'plan.md'), 'from b')
    assert.equal(repo.read(tree, 'new.md'), 'new')
  }
})

test('새 워크트리나 비워진 폴더를 삭제로 해석하지 않는다', (t) => {
  const repo = setup(t)
  repo.write('main', 'plan.md', 'v1')
  repo.run()
  repo.remove('a', 'plan.md')
  repo.roots.c = path.join(repo.roots.main, '../c')
  repo.git('worktree', 'add', '-b', 'feat/c', repo.roots.c)

  assert.equal(repo.run().status, 0)
  for (const tree of ['main', 'a', 'b', 'c']) assert.equal(repo.read(tree, 'plan.md'), 'v1')
})

test('한쪽 수정과 다른 쪽 삭제는 충돌로 처리한다', (t) => {
  const repo = setup(t)
  repo.write('main', 'plan.md', 'v1')
  repo.write('main', 'keep.md', 'keep')
  repo.run()
  repo.write('a', 'plan.md', 'v2')
  repo.remove('b', 'plan.md')
  assert.equal(repo.run().status, 1)
  assert.equal(repo.read('a', 'plan.md'), 'v2')
})
