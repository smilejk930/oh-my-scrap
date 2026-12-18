import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildReleaseNotes,
  bumpAndroidVersion,
  isAndroidAppFile,
  parseAndroidVersion,
} from '../scripts/android-utils.mjs'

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
