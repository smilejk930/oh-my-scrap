import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildReleaseNotes,
  bumpAndroidVersion,
  isAndroidAppFile,
  needsVersionBump,
  parseAndroidVersion,
} from '../scripts/android-utils.mjs'
import { fitReleaseNotes, getLatestVersionCode } from '../scripts/play-upload.mjs'

const GRADLE = `    defaultConfig {
        versionCode 3
        versionName "1.0.2"
    }
`

test('앱 버전은 코드와 이름을 함께 올린다', () => {
  const { text, next } = bumpAndroidVersion(GRADLE)
  assert.deepEqual(next, { code: 4, name: '1.0.3' })
  assert.deepEqual(parseAndroidVersion(text), next)
  assert.equal(bumpAndroidVersion(GRADLE, 'minor').next.name, '1.1.0')
  assert.equal(bumpAndroidVersion(GRADLE, 'major').next.name, '2.0.0')
  assert.equal(bumpAndroidVersion(GRADLE.replace('1.0.2', '1.0')).next.name, '1.0.1')
  assert.throws(() => parseAndroidVersion(''))
})

test('앱에 담기는 파일만 앱 변경으로 본다', () => {
  for (const file of ['src/App.jsx', 'public/sw.js', 'android/app/build.gradle', 'package.json']) {
    assert.equal(isAndroidAppFile(file), true, file)
  }
  for (const file of ['src/README.md', 'android/README.md', 'firestore.rules', 'scripts/deploy.mjs']) {
    assert.equal(isAndroidAppFile(file), false, file)
  }
})

test('릴리스 노트에는 기능과 수정 커밋만 담는다', () => {
  const version = { code: 4, name: '1.0.3' }
  assert.equal(
    buildReleaseNotes(version, ['Feat: 기능', 'Chore: 설정', 'Fix: 수정']),
    '1.0.3 (4)\n- Feat: 기능\n- Fix: 수정',
  )
  assert.equal(buildReleaseNotes(version, []), '1.0.3 (4)\n- 내부 개선')
})

test('내보낸 버전 번호는 앱 내용이 그대로일 때만 다른 배포처에 다시 쓴다', () => {
  const testers = (versionCode, changed) => ({ versionCode, changed })
  // 앱 테스터에서 확인한 30을 그대로 Play에 올림
  assert.equal(needsVersionBump(30, [testers(30, false), testers(29, true)]), false)
  // 확인한 뒤 앱이 바뀌었으면 새 번호가 필요함
  assert.equal(needsVersionBump(30, [testers(30, true), testers(29, true)]), true)
  // 아직 내보내지 않은 번호
  assert.equal(needsVersionBump(31, [testers(30, true), testers(29, true)]), false)
})

test('Play 트랙의 가장 높은 버전과 줄 단위로 줄인 출시 노트를 구한다', () => {
  const tracks = [
    { track: 'internal', releases: [{ versionCodes: ['28', '29'] }, { status: 'draft' }] },
    { track: 'alpha', releases: [{ versionCodes: ['31'] }] },
    { track: 'beta' },
  ]
  assert.equal(getLatestVersionCode(tracks, 'internal'), 29)
  assert.equal(getLatestVersionCode(tracks, 'beta'), 0)
  assert.equal(getLatestVersionCode(tracks, 'production'), 0)
  assert.equal(fitReleaseNotes('짧은 노트'), '짧은 노트')
  assert.equal(fitReleaseNotes(`${'가'.repeat(300)}\n${'나'.repeat(300)}`), '가'.repeat(300))
  assert.equal(fitReleaseNotes('다'.repeat(600)).length, 500)
})
