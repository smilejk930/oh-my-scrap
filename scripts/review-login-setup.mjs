// 스토어 심사 전용 로그인(Worker POST /review-login)을 설정합니다. 실행: npm run review-login:setup
// 심사용 Google 계정의 갱신 토큰을 받아 Worker Secret `REVIEW_LOGIN`에 저장하며, 파일로는 남기지 않습니다.
import { spawnSync } from 'node:child_process'
import { randomBytes, randomInt } from 'node:crypto'
import path from 'node:path'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const REDIRECT_URI = 'http://localhost:8976'
const PROJECT_NUMBER = '157819867710'
const REVIEW_ID = 'play-reviewer'
// 심사자가 직접 입력하므로 헷갈리는 글자(0·o, 1·l·i)는 뺍니다.
const PASSWORD_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789'
const workerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../workers/scrape-proxy')

const requestToken = async (params) => {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams(params),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(`Google 토큰 요청 실패: ${data.error || response.status} ${data.error_description || ''}`)
  }
  return data
}

const readEmail = (idToken) =>
  JSON.parse(Buffer.from(String(idToken).split('.')[1] || '', 'base64url').toString() || '{}').email

const main = async (rl) => {
  console.log(`
준비 (한 번만)
1. Firebase 콘솔 → Authentication → 로그인 방법 → Google → "웹 SDK 구성"에서 웹 클라이언트 ID와 보안 비밀번호를 확인합니다.
2. Google Cloud 콘솔(oh-my-scrap) → API 및 서비스 → 사용자 인증 정보에서 같은 ID의 웹 클라이언트를 열고,
   "승인된 리디렉션 URI"에 ${REDIRECT_URI} 를 추가합니다. 기존 URI는 지우지 마세요. 반영에 몇 분 걸릴 수 있습니다.
`)
  const clientId = (await rl.question('웹 클라이언트 ID: ')).trim()
  if (!clientId.startsWith(`${PROJECT_NUMBER}-`) || !clientId.endsWith('.apps.googleusercontent.com')) {
    throw new Error('oh-my-scrap 프로젝트의 웹 클라이언트 ID가 아닙니다.')
  }
  const clientSecret = (await rl.question('웹 클라이언트 보안 비밀번호: ')).trim()

  const state = randomBytes(16).toString('hex')
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  authUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    prompt: 'consent select_account',
    state,
  })
  console.log(`
아래 주소를 브라우저에서 열고 반드시 "심사용 계정"으로 로그인하세요.

${authUrl}

로그인 후 "사이트에 연결할 수 없음"이 나오면 정상입니다. 그 화면의 주소창 전체를 복사해 붙여 넣으세요.
`)
  const redirected = new URL((await rl.question('복사한 주소: ')).trim()).searchParams
  if (redirected.get('state') !== state) throw new Error('이번에 연 주소의 결과가 아닙니다. 다시 실행하세요.')
  if (!redirected.get('code')) throw new Error(`로그인이 취소됐습니다: ${redirected.get('error') || '코드 없음'}`)

  const client = { client_id: clientId, client_secret: clientSecret }
  const { refresh_token: refreshToken } = await requestToken({
    ...client,
    grant_type: 'authorization_code',
    code: redirected.get('code'),
    redirect_uri: REDIRECT_URI,
  })
  if (!refreshToken) throw new Error('갱신 토큰을 받지 못했습니다. 다시 실행하세요.')
  // Worker가 할 일을 그대로 해 보고 저장합니다.
  const { id_token: idToken } = await requestToken({
    ...client,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  })
  const email = readEmail(idToken)
  if (!email) throw new Error('Google이 ID 토큰을 주지 않았습니다.')

  const answer = await rl.question(`\n심사자는 ${email} 계정으로 로그인하게 됩니다. 저장할까요? (y/N) `)
  if (answer.trim().toLowerCase() !== 'y') {
    console.log('저장하지 않았습니다.')
    return
  }
  const password = Array.from({ length: 16 }, () => PASSWORD_CHARS[randomInt(PASSWORD_CHARS.length)]).join('')
  const { status } = spawnSync('npx wrangler secret put REVIEW_LOGIN', {
    cwd: workerDir,
    input: JSON.stringify({ id: REVIEW_ID, password, clientId, clientSecret, refreshToken }),
    stdio: ['pipe', 'inherit', 'inherit'],
    shell: true,
  })
  if (status !== 0) throw new Error('Worker Secret을 저장하지 못했습니다. `npx wrangler login` 상태를 확인하세요.')

  console.log(`
저장했습니다. Play Console → 앱 액세스 권한에 아래 내용을 입력하세요. 비밀번호는 다시 볼 수 없습니다.

  사용자 이름: ${REVIEW_ID}
  비밀번호: ${password}
  기타 안내:
    Do NOT use the Google sign-in button.
    1. On the first screen, tap "App reviewer sign-in" (Korean: "앱 심사용 로그인") below the Google button.
    2. Enter the ID and password above and tap "Sign in".
    3. Accept the terms if prompted. All features are available after sign-in.
`)
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
try {
  await main(rl)
} catch (error) {
  console.error(`\n✖ ${error.message}`)
  process.exitCode = 1
} finally {
  rl.close()
}
