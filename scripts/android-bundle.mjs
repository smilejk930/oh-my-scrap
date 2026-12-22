// Google Play 업로드용 서명된 앱 번들(AAB)을 만듭니다.
// --upload 를 붙이면 서비스 계정으로 Play 내부 테스트 트랙에 올립니다(--track <이름>으로 바꿀 수 있음).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  UPLOAD_KEY_PROPERTIES,
  getBundleBuildCommand,
  readAndroidPackageName,
  readAndroidVersion,
  resolveAndroidSetup,
  verifyAndroidBundle,
} from './android-utils.mjs'
import { DEFAULT_PLAY_TRACK, resolvePlayServiceAccount, uploadBundleToPlay } from './play-upload.mjs'

const args = process.argv.slice(2)
const upload = args.includes('--upload')
const trackIndex = args.indexOf('--track')
const track = trackIndex >= 0 ? args[trackIndex + 1] : DEFAULT_PLAY_TRACK
if (!track || !/^[\w-]+$/.test(track)) {
  console.error('--track 값은 트랙 이름이어야 합니다 (예: internal, alpha).')
  process.exit(1)
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const setup = resolveAndroidSetup(repoRoot)
// 테스터 목록은 App Distribution 전달에만 필요합니다.
const problems = setup.problems.filter((text) => !text.includes('ANDROID_TESTERS'))
if (!fs.existsSync(UPLOAD_KEY_PROPERTIES)) {
  problems.push(`업로드 키가 없습니다 (${UPLOAD_KEY_PROPERTIES}). android/README.md를 참고하세요.`)
}
const keyFile = upload ? resolvePlayServiceAccount() : null
if (upload && !keyFile) {
  problems.push('Play 서비스 계정 키가 없습니다 (~/.config/oh-my-scrap/play-service-account.json 또는 PLAY_SERVICE_ACCOUNT).')
}
if (problems.length > 0) {
  console.error(`앱 번들 준비 미충족:\n  - ${problems.join('\n  - ')}`)
  process.exit(1)
}

const run = (command, cwd = repoRoot) => {
  const { status } = spawnSync(command, { cwd, env: setup.env, stdio: 'inherit', shell: true })
  if (status !== 0) process.exit(status ?? 1)
}

const androidDir = path.join(repoRoot, 'android')
run('npm run android:sync')
run(getBundleBuildCommand(setup), androidDir)
spawnSync(setup.stopCommand, { cwd: androidDir, env: setup.env, stdio: 'ignore', shell: true })

const { bundlePath, mappingPath, sha1 } = verifyAndroidBundle(repoRoot, setup)
const { name, code } = readAndroidVersion(repoRoot)
console.log(`\n✔ ${name} (${code}) · 업로드 키 SHA-1 ${sha1}\n  ${bundlePath}`)

if (upload) {
  try {
    const result = await uploadBundleToPlay({
      keyFile,
      packageName: readAndroidPackageName(repoRoot),
      bundlePath,
      mappingPath,
      versionCode: code,
      versionName: name,
      track,
    })
    console.log(`✔ Google Play ${result.track} 트랙에 올림 (${result.status === 'draft' ? '초안: Play Console에서 출시 버튼을 눌러야 합니다' : '테스터에게 출시'})`)
  } catch (error) {
    console.error(`✖ ${error.message}`)
    process.exit(1)
  }
}
