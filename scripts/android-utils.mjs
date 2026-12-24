/**
 * Android 앱 배포(deploy.mjs --android / --play / --bump-android)용 유틸리티.
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const BUMP_KINDS = ['patch', 'minor', 'major']
const GRADLE_FILE = path.join('android', 'app', 'build.gradle')
const GOOGLE_SERVICES_FILE = path.join('android', 'app', 'google-services.json')
const APK_DIR = path.join('android', 'app', 'build', 'outputs', 'apk', 'debug')
const IS_WINDOWS = process.platform === 'win32'

export const isBumpKind = (value) => BUMP_KINDS.includes(value)

/** 설치된 앱의 내용이 바뀌는 파일인지 판별합니다 (웹 화면도 앱 안에 담깁니다). */
export function isAndroidAppFile(filePath) {
  if (filePath.endsWith('.md')) return false
  return (
    filePath.startsWith('src/') ||
    filePath.startsWith('public/') ||
    filePath.startsWith('android/') ||
    [
      'index.html',
      'vite.config.js',
      'capacitor.config.json',
      'package.json',
      'package-lock.json',
    ].includes(filePath)
  )
}

export function parseAndroidVersion(gradleText) {
  const code = gradleText.match(/^\s*versionCode\s+(\d+)\s*$/m)
  const name = gradleText.match(/^\s*versionName\s+"([^"]+)"\s*$/m)
  if (!code || !name) throw new Error(`${GRADLE_FILE} 에서 versionCode/versionName 을 찾을 수 없습니다.`)
  return { code: Number(code[1]), name: name[1] }
}

/** versionCode 는 항상 1, versionName 은 지정한 자리를 올립니다. */
export function bumpAndroidVersion(gradleText, kind = 'patch') {
  const current = parseAndroidVersion(gradleText)
  const parts = current.name.split('.').map(Number)
  while (parts.length < 3) parts.push(0)
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) {
    throw new Error(`versionName 형식을 해석할 수 없습니다: ${current.name}`)
  }
  const index = { major: 0, minor: 1, patch: 2 }[kind]
  const name = parts.map((n, i) => (i < index ? n : i === index ? n + 1 : 0)).join('.')
  const next = { code: current.code + 1, name }
  const text = gradleText
    .replace(/^(\s*versionCode\s+)\d+/m, `$1${next.code}`)
    .replace(/^(\s*versionName\s+)"[^"]+"/m, `$1"${next.name}"`)
  return { text, current, next }
}

/**
 * 이미 내보낸 버전 번호로 다른 내용을 배포하게 되는지 확인합니다.
 * releases 는 배포처별 { versionCode, changed } 이며, changed 는 그 배포 뒤 앱 내용이 바뀌었는지입니다.
 * 한쪽에 배포한 버전은 내용이 그대로면 다른 쪽에 같은 번호로 올릴 수 있습니다.
 */
export const needsVersionBump = (code, releases) =>
  releases.some((release) => release.versionCode >= code && release.changed)

export function readAndroidVersion(repoRoot) {
  return parseAndroidVersion(fs.readFileSync(path.join(repoRoot, GRADLE_FILE), 'utf8'))
}

export function writeAndroidVersionBump(repoRoot, kind) {
  const file = path.join(repoRoot, GRADLE_FILE)
  const { text, current, next } = bumpAndroidVersion(fs.readFileSync(file, 'utf8'), kind)
  fs.writeFileSync(file, text, 'utf8')
  return { current, next }
}

function readEnvValue(repoRoot, key) {
  if (process.env[key]) return process.env[key].trim()
  const envPath = path.join(repoRoot, '.env')
  if (!fs.existsSync(envPath)) return ''
  const match = fs.readFileSync(envPath, 'utf8').match(new RegExp(`^${key}=(.*)$`, 'm'))
  return match ? match[1].trim().replace(/^["']|["']$/g, '') : ''
}

/** ~/.local/opt 에 설치한 도구를 우선 사용하고, 없으면 환경 변수를 사용합니다. */
function resolveToolDir(localName, envKeys) {
  const local = path.join(os.homedir(), '.local', 'opt', localName)
  if (fs.existsSync(local)) return local
  return envKeys.map((key) => process.env[key]).find((dir) => dir && fs.existsSync(dir)) || null
}

/**
 * 빌드 도구와 설정을 점검합니다. 부족한 항목은 problems 로 모두 모아 반환합니다.
 * 테스터 목록은 App Distribution(testers), 업로드 키는 Google Play(play)에 배포할 때만 확인합니다.
 */
export function resolveAndroidSetup(repoRoot, { testers: needsTesters = false, play = false } = {}) {
  const problems = []
  const javaHome = resolveToolDir('jdk-21', ['JAVA_HOME'])
  const sdkRoot = resolveToolDir('android-sdk', ['ANDROID_HOME', 'ANDROID_SDK_ROOT'])
  if (!javaHome) problems.push('JDK 21 이 없습니다 (~/.local/opt/jdk-21 또는 JAVA_HOME).')
  if (!sdkRoot) problems.push('Android SDK 가 없습니다 (~/.local/opt/android-sdk 또는 ANDROID_HOME).')

  const pathDirs = javaHome ? [path.join(javaHome, 'bin')] : []
  if (Number(process.versions.node.split('.')[0]) < 24) {
    const nodeBin = path.join(os.homedir(), '.local', 'opt', 'node-24', 'bin')
    if (fs.existsSync(nodeBin)) pathDirs.unshift(nodeBin)
    else problems.push('Node.js 24 이상이 필요합니다 (~/.local/opt/node-24 또는 현재 Node 업그레이드).')
  }

  // Google 은 ARM Linux 용 aapt2 를 제공하지 않으므로 x86 실행 래퍼를 사용
  let aapt2Override = ''
  if (process.platform === 'linux' && process.arch === 'arm64') {
    aapt2Override = path.join(os.homedir(), '.local', 'opt', 'x86-compat', 'wrap', 'aapt2')
    if (!fs.existsSync(aapt2Override)) {
      problems.push(`ARM Linux 용 aapt2 래퍼가 없습니다 (${aapt2Override}).`)
    }
  }

  let appId = ''
  let certHashes = []
  const servicesPath = path.join(repoRoot, GOOGLE_SERVICES_FILE)
  if (fs.existsSync(servicesPath)) {
    const client = JSON.parse(fs.readFileSync(servicesPath, 'utf8')).client?.[0]
    appId = client?.client_info?.mobilesdk_app_id || ''
    certHashes = (client?.oauth_client || [])
      .map((item) => item.android_info?.certificate_hash?.toLowerCase())
      .filter(Boolean)
  }
  if (!/^[\w:]+$/.test(appId)) problems.push(`${GOOGLE_SERVICES_FILE} 이 없거나 앱 ID 가 없습니다.`)

  const testers = readEnvValue(repoRoot, 'ANDROID_TESTERS')
  if (needsTesters && !/^[^\s,;"'`$&|<>]+@[^\s,;"'`$&|<>]+(,[^\s,;"'`$&|<>]+@[^\s,;"'`$&|<>]+)*$/.test(testers)) {
    problems.push('.env 에 ANDROID_TESTERS=이메일[,이메일] 이 필요합니다.')
  }
  if (play && !fs.existsSync(UPLOAD_KEY_PROPERTIES)) {
    problems.push(`업로드 키가 없습니다 (${UPLOAD_KEY_PROPERTIES}). android/README.md를 참고하세요.`)
  }

  const env = { ...process.env }
  if (javaHome) env.JAVA_HOME = javaHome
  if (sdkRoot) env.ANDROID_HOME = sdkRoot
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') || 'PATH'
  env[pathKey] = [...pathDirs, env[pathKey]].filter(Boolean).join(path.delimiter)

  const gradlew = IS_WINDOWS ? 'gradlew.bat' : './gradlew'
  return {
    problems,
    env,
    sdkRoot,
    appId,
    certHashes,
    testers,
    apkPath: path.join(repoRoot, APK_DIR, 'app-debug.apk'),
    buildCommand:
      `${gradlew} :app:assembleDebug --console=plain` +
      (aapt2Override ? ` -Pandroid.aapt2FromMavenOverride="${aapt2Override}"` : ''),
    stopCommand: `${gradlew} --stop`,
  }
}

/** 빌드된 APK 의 버전과 서명이 기대값과 같은지 확인합니다. 서명이 다르면 Google 로그인이 실패합니다. */
export function verifyAndroidApk(repoRoot, setup, version) {
  const metadata = JSON.parse(
    fs.readFileSync(path.join(repoRoot, APK_DIR, 'output-metadata.json'), 'utf8'),
  )
  const built = metadata.elements?.[0]
  if (built?.versionCode !== version.code || built?.versionName !== version.name) {
    throw new Error(
      `APK 버전이 다릅니다: ${built?.versionName} (${built?.versionCode}), 예상 ${version.name} (${version.code})`,
    )
  }

  const buildToolsRoot = path.join(setup.sdkRoot, 'build-tools')
  const latest = fs
    .readdirSync(buildToolsRoot)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .at(-1)
  const apksigner = path.join(buildToolsRoot, latest, IS_WINDOWS ? 'apksigner.bat' : 'apksigner')
  const output = execFileSync(
    IS_WINDOWS ? `"${apksigner}"` : apksigner,
    ['verify', '--print-certs', IS_WINDOWS ? `"${setup.apkPath}"` : setup.apkPath],
    { env: setup.env, encoding: 'utf8', shell: IS_WINDOWS },
  )
  const sha1 = output.match(/SHA-1 digest:\s*([0-9a-f]+)/i)?.[1]?.toLowerCase()
  if (!sha1 || !setup.certHashes.includes(sha1)) {
    throw new Error(
      `APK 서명(SHA-1 ${sha1 || '확인 불가'})이 Firebase 에 등록되지 않아 Google 로그인이 실패합니다.`,
    )
  }
}

/** 마지막 앱 배포 이후 커밋 제목으로 릴리스 노트를 만듭니다. */
export function buildReleaseNotes(version, subjects) {
  const items = subjects.filter((s) => /^(Feat|Fix):/i.test(s)).slice(0, 20)
  const lines = items.length > 0 ? items.map((s) => `- ${s}`) : ['- 내부 개선']
  return [`${version.name} (${version.code})`, ...lines].join('\n')
}

const BUNDLE_PATH = path.join('android', 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab')
const MAPPING_PATH = path.join('android', 'app', 'build', 'outputs', 'mapping', 'release', 'mapping.txt')
export const UPLOAD_KEY_PROPERTIES = path.join(os.homedir(), '.config', 'oh-my-scrap', 'keystore.properties')

export function readAndroidPackageName(repoRoot) {
  const text = fs.readFileSync(path.join(repoRoot, GRADLE_FILE), 'utf8')
  const id = text.match(/^\s*applicationId\s+"([\w.]+)"\s*$/m)?.[1]
  if (!id) throw new Error(`${GRADLE_FILE} 에서 applicationId 를 찾을 수 없습니다.`)
  return id
}

/** Google Play 용 번들 빌드 명령. 웹 복사(android:sync)는 먼저 해 두어야 합니다. */
export function getBundleBuildCommand(setup) {
  return setup.buildCommand.replace(':app:assembleDebug', ':app:bundleRelease')
}

/** 빌드된 번들이 업로드 키로 서명되었는지 확인하고 경로와 SHA-1 을 돌려줍니다. */
export function verifyAndroidBundle(repoRoot, setup) {
  const bundlePath = path.join(repoRoot, BUNDLE_PATH)
  const keytool = path.join(setup.env.JAVA_HOME, 'bin', IS_WINDOWS ? 'keytool.exe' : 'keytool')
  const cert = execFileSync(keytool, ['-printcert', '-jarfile', bundlePath], { encoding: 'utf8' })
  const sha1 = cert.match(/SHA1:\s*([0-9A-F:]+)/i)?.[1]
  if (!sha1) throw new Error('앱 번들에 서명이 없습니다.')
  const mappingPath = path.join(repoRoot, MAPPING_PATH)
  return { bundlePath, mappingPath: fs.existsSync(mappingPath) ? mappingPath : null, sha1 }
}
