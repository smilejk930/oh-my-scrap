// Google Play 테스트 트랙에서 확인한 버전을 다른 트랙(기본: 운영)으로 승격합니다. 새로 빌드하거나 올리지 않습니다.
import path from 'node:path'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { readAndroidPackageName } from './android-utils.mjs'
import {
  DEFAULT_PLAY_TRACK,
  isPlayTrackName,
  listPlayTracks,
  promotePlayRelease,
  resolvePlayServiceAccount,
} from './play-upload.mjs'

const HELP = `사용법: npm run android:promote -- [옵션]

  (옵션 없음)            internal 트랙의 최신 버전을 production 에 전체 출시 (확인 질문)
  --list                 트랙별 출시 상태만 보기
  --from <트랙>          가져올 트랙 (기본: ${DEFAULT_PLAY_TRACK})
  --to <트랙>            출시할 트랙 (기본: production, 예: alpha, beta)
  --version-code <번호>  승격할 버전 코드 (기본: --from 트랙의 최신)
  --rollout <퍼센트>     일부 사용자에게만 단계적 출시 (1~99, 예: 20)
  -n, --dry-run          아무것도 바꾸지 않고 승격할 내용만 표시
  -f, -y, --yes          확인 질문 없이 실행`

function parseArgs(argv) {
  const options = { from: DEFAULT_PLAY_TRACK, to: 'production', list: false, dryRun: false, yes: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const value = () => {
      const next = argv[++i]
      if (next === undefined || next.startsWith('-')) throw new Error(`${arg} 에 값이 필요합니다.`)
      return next
    }
    if (arg === '--help' || arg === '-h') options.help = true
    else if (arg === '--list') options.list = true
    else if (arg === '--from') options.from = value()
    else if (arg === '--to') options.to = value()
    else if (arg === '--version-code') options.versionCode = Number(value())
    else if (arg === '--rollout') options.rolloutPercent = Number(value())
    else if (arg === '-n' || arg === '--dry-run') options.dryRun = true
    else if (arg === '-f' || arg === '-y' || arg === '--yes') options.yes = true
    else throw new Error(`알 수 없는 옵션: ${arg}`)
  }
  if (!isPlayTrackName(options.from) || !isPlayTrackName(options.to)) throw new Error('트랙 이름이 올바르지 않습니다.')
  if (options.from === options.to) throw new Error('--from 과 --to 가 같습니다.')
  if (options.versionCode !== undefined && !(Number.isInteger(options.versionCode) && options.versionCode > 0)) {
    throw new Error('--version-code 는 양의 정수여야 합니다.')
  }
  if (options.rolloutPercent !== undefined) {
    const p = options.rolloutPercent
    if (!(Number.isFinite(p) && p > 0 && p < 100)) throw new Error('--rollout 은 1~99 사이 퍼센트여야 합니다 (전체 출시는 생략).')
    options.rollout = Math.round(p * 100) / 10000
  }
  return options
}

const describeRelease = (release) => {
  const codes = (release.versionCodes || []).join(', ') || '-'
  const fraction = release.userFraction ? ` ${Math.round(release.userFraction * 100)}%` : ''
  return `${release.name || '(이름 없음)'} [${codes}] ${release.status}${fraction}`
}

async function confirm(question) {
  if (!process.stdin.isTTY) return null
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  try {
    return /^y(es)?$/i.test((await rl.question(`${question} [y/N] `)).trim())
  } finally {
    rl.close()
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log(HELP)
    return
  }
  const keyFile = resolvePlayServiceAccount()
  if (!keyFile) {
    throw new Error('Play 서비스 계정 키가 없습니다 (~/.config/oh-my-scrap/play-service-account.json 또는 PLAY_SERVICE_ACCOUNT).')
  }
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const packageName = readAndroidPackageName(repoRoot)

  if (options.list) {
    const { email, tracks } = await listPlayTracks({ keyFile, packageName })
    console.log(`서비스 계정 ${email} · ${packageName}`)
    for (const track of tracks) {
      const releases = track.releases?.length ? track.releases.map(describeRelease).join(' / ') : '출시 없음'
      console.log(`  ${track.track.padEnd(12)} ${releases}`)
    }
    return
  }

  // 먼저 바꾸지 않고 확인한 뒤, 승인받으면 실제로 승격합니다.
  const base = { keyFile, packageName, from: options.from, to: options.to, versionCode: options.versionCode, rollout: options.rollout }
  const plan = await promotePlayRelease({ ...base, dryRun: true })
  const scope = options.rollout ? `사용자 ${options.rolloutPercent}%에게 단계적 출시` : '전체 출시'
  console.log(`서비스 계정 ${plan.email} · ${packageName}`)
  console.log(`  ${plan.from} → ${plan.to}: ${plan.name} (버전 코드 ${plan.versionCode}), ${scope}`)
  if (options.dryRun) {
    console.log('✔ 드라이런 완료 (Play 에 바뀐 것 없음).')
    return
  }
  if (!options.yes) {
    const answer = await confirm(`${plan.to} 트랙에 출시할까요?`)
    if (answer === null) throw new Error('비대화형 환경에서는 -f 가 필요합니다.')
    if (!answer) {
      console.log('취소했습니다.')
      return
    }
  }

  const result = await promotePlayRelease(base)
  if (result.status === 'draft') {
    console.log(`✔ ${result.to} 트랙에 초안으로 올림. 아직 공개되지 않은 앱이라 Play Console에서 출시 버튼을 눌러야 합니다.`)
  } else {
    console.log(`✔ ${result.to} 트랙에 출시 요청 (${scope}). 운영 트랙은 Google 검토 후 공개됩니다.`)
  }
}

main().catch((error) => {
  console.error(`✖ ${error.message}`)
  process.exit(1)
})
