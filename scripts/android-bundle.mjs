// Google Play 업로드용 서명된 앱 번들(AAB)을 만듭니다. 업로드는 Play Console에서 직접 합니다.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readAndroidVersion, resolveAndroidSetup } from './android-utils.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const setup = resolveAndroidSetup(repoRoot)
// 테스터 목록은 App Distribution 전달에만 필요합니다.
const problems = setup.problems.filter((text) => !text.includes('ANDROID_TESTERS'))
if (!fs.existsSync(path.join(os.homedir(), '.config', 'oh-my-scrap', 'keystore.properties'))) {
  problems.push('업로드 키가 없습니다 (~/.config/oh-my-scrap/keystore.properties). android/README.md를 참고하세요.')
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
run(setup.buildCommand.replace(':app:assembleDebug', ':app:bundleRelease'), androidDir)
spawnSync(setup.stopCommand, { cwd: androidDir, env: setup.env, stdio: 'ignore', shell: true })

const bundle = path.join(androidDir, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab')
const keytool = path.join(setup.env.JAVA_HOME, 'bin', 'keytool')
const cert = execFileSync(keytool, ['-printcert', '-jarfile', bundle], { encoding: 'utf8' })
const sha1 = cert.match(/SHA1:\s*([0-9A-F:]+)/i)?.[1]
if (!sha1) {
  console.error('앱 번들에 서명이 없습니다.')
  process.exit(1)
}
const { name, code } = readAndroidVersion(repoRoot)
console.log(`\n✔ ${name} (${code}) · 업로드 키 SHA-1 ${sha1}\n  ${bundle}`)
