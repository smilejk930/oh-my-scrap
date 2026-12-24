/**
 * Google Play Developer API 로 앱 번들(AAB)을 테스트 트랙에 올립니다.
 * 서비스 계정 키는 저장소 밖(~/.config/oh-my-scrap/play-service-account.json 또는 PLAY_SERVICE_ACCOUNT)에 둡니다.
 * 추가 패키지 없이 Node 내장 crypto·fetch 만 사용합니다.
 */

import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications'
const UPLOAD_API = 'https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications'
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher'
const RELEASE_NOTES_MAX = 500

export const DEFAULT_PLAY_TRACK = 'internal'

/** 서비스 계정 키 경로. 없으면 null 을 돌려줍니다. */
export function resolvePlayServiceAccount() {
  const candidates = [
    process.env.PLAY_SERVICE_ACCOUNT,
    path.join(os.homedir(), '.config', 'oh-my-scrap', 'play-service-account.json'),
  ].filter(Boolean)
  return candidates.find((file) => fs.existsSync(file)) || null
}

const base64url = (value) => Buffer.from(value).toString('base64url')

async function getAccessToken(keyFile) {
  const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'))
  if (key.type !== 'service_account' || !key.client_email || !key.private_key) {
    throw new Error(`서비스 계정 키 형식이 아닙니다: ${keyFile}`)
  }
  const tokenUri = key.token_uri || 'https://oauth2.googleapis.com/token'
  const now = Math.floor(Date.now() / 1000)
  const unsigned = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(
    JSON.stringify({ iss: key.client_email, scope: SCOPE, aud: tokenUri, iat: now, exp: now + 3600 }),
  )}`
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url')
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.access_token) {
    throw new Error(`서비스 계정 인증 실패 (${res.status}): ${body.error_description || body.error || ''}`)
  }
  return { token: body.access_token, email: key.client_email }
}

function createClient(token) {
  return async (url, { method = 'GET', json, file, contentType } = {}) => {
    const headers = { Authorization: `Bearer ${token}` }
    let body
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(json)
    } else if (file) {
      headers['Content-Type'] = contentType || 'application/octet-stream'
      body = fs.readFileSync(file)
    }
    const res = await fetch(url, { method, headers, body })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const error = new Error(`Play API ${method} 실패 (${res.status}): ${data.error?.message || res.statusText}`)
      error.status = res.status
      error.apiMessage = data.error?.message || ''
      throw error
    }
    return data
  }
}

/** 트랙 이름으로 쓸 수 있는 값인지 확인합니다 (internal, alpha, beta, production, 비공개 테스트 트랙 이름). */
export const isPlayTrackName = (value) => typeof value === 'string' && /^[\w-]+$/.test(value)

/** 수정 세션(edit)을 열고 작업이 끝나면 확정하거나 버립니다. 읽기만 할 때는 commit 을 false 로 둡니다. */
async function withEdit({ keyFile, packageName, commit = true }, work) {
  const { token, email } = await getAccessToken(keyFile)
  const call = createClient(token)
  const app = `${API}/${packageName}`
  const edit = await call(`${app}/edits`, { method: 'POST', json: {} })
  const editUrl = `${app}/edits/${edit.id}`
  try {
    const result = await work({ call, editUrl, editId: edit.id, email })
    if (commit) await call(`${editUrl}:commit`, { method: 'POST' })
    else await call(editUrl, { method: 'DELETE' }).catch(() => {})
    return result
  } catch (error) {
    await call(editUrl, { method: 'DELETE' }).catch(() => {})
    throw error
  }
}

/**
 * 아직 공개되지 않은 앱은 초안 출시만 허용되므로, 그 오류가 나면 초안으로 다시 시도합니다.
 * 이 오류는 트랙을 바꿀 때(PUT)가 아니라 확정할 때 나올 수 있어, 확정 전에 validate 로 먼저 확인합니다.
 */
async function putTrackRelease(call, editUrl, track, release) {
  const put = (next) => call(`${editUrl}/tracks/${track}`, { method: 'PUT', json: { track, releases: [next] } })
  try {
    await put(release)
    await call(`${editUrl}:validate`, { method: 'POST' })
    return release.status
  } catch (error) {
    if (!/draft/i.test(error.apiMessage) || release.status === 'draft') throw error
    const { userFraction: _userFraction, ...rest } = release
    await put({ ...rest, status: 'draft' })
    return 'draft'
  }
}

/** 모든 트랙의 출시 상태를 읽습니다 (아무것도 바꾸지 않음). */
export async function listPlayTracks({ keyFile, packageName }) {
  return withEdit({ keyFile, packageName, commit: false }, async ({ call, editUrl, email }) => {
    const { tracks = [] } = await call(`${editUrl}/tracks`)
    return { email, tracks }
  })
}

/** 트랙에 올라간 가장 높은 버전 코드. 없으면 0 을 돌려줍니다. */
export const getLatestVersionCode = (tracks, name) =>
  Math.max(
    0,
    ...tracks
      .filter((item) => item.track === name)
      .flatMap((item) => item.releases || [])
      .flatMap((release) => (release.versionCodes || []).map(Number))
  )

/** 글자 수 제한을 넘으면 마지막 줄이 중간에 끊기지 않게 줄 단위로 줄입니다. */
export const fitReleaseNotes = (text) =>
  text.length <= RELEASE_NOTES_MAX ? text : text.slice(0, RELEASE_NOTES_MAX + 1).replace(/\n[^\n]*$/, '').slice(0, RELEASE_NOTES_MAX)

/**
 * from 트랙에 올라간 버전을 to 트랙에 그대로 출시합니다(새로 빌드하지 않음).
 * versionCode 를 주지 않으면 from 트랙의 가장 높은 버전을 씁니다. rollout(0~1 미만)을 주면 일부 사용자에게만 단계적으로 출시합니다.
 * 출시 노트는 from 트랙의 것을 그대로 가져옵니다.
 */
export async function promotePlayRelease({ keyFile, packageName, from, to, versionCode, rollout, dryRun = false }) {
  return withEdit({ keyFile, packageName, commit: !dryRun }, async ({ call, editUrl, email }) => {
    const source = await call(`${editUrl}/tracks/${from}`)
    const candidates = (source.releases || []).filter((release) => release.versionCodes?.length)
    const codes = candidates.flatMap((release) => release.versionCodes.map(Number))
    if (codes.length === 0) throw new Error(`${from} 트랙에 올라간 버전이 없습니다.`)
    const code = versionCode ?? Math.max(...codes)
    const picked = candidates.find((release) => release.versionCodes.map(Number).includes(code))
    if (!picked) throw new Error(`${from} 트랙에 버전 코드 ${code} 가 없습니다 (있는 버전: ${codes.join(', ')}).`)

    const release = {
      name: picked.name,
      versionCodes: [String(code)],
      releaseNotes: picked.releaseNotes || [],
      status: rollout ? 'inProgress' : 'completed',
      ...(rollout ? { userFraction: rollout } : {}),
    }
    const status = dryRun ? release.status : await putTrackRelease(call, editUrl, to, release)
    return { email, name: picked.name, versionCode: code, status, from, to, rollout }
  })
}

/**
 * 번들을 올리고 트랙에 출시한 뒤 수정 사항을 확정합니다. 실패하면 수정 사항을 버려 Play Console 에 반쯤 올라간 상태가 남지 않게 합니다.
 */
export async function uploadBundleToPlay({
  keyFile,
  packageName,
  bundlePath,
  mappingPath,
  versionCode,
  versionName,
  releaseNotes,
  track = DEFAULT_PLAY_TRACK,
  log = console.log,
}) {
  return withEdit({ keyFile, packageName }, async ({ call, editUrl, editId, email }) => {
    log(`  서비스 계정 ${email} · ${packageName} · ${track} 트랙`)
    const uploadUrl = `${UPLOAD_API}/${packageName}/edits/${editId}`
    const bundle = await call(`${uploadUrl}/bundles?uploadType=media`, { method: 'POST', file: bundlePath })
    if (bundle.versionCode !== versionCode) {
      throw new Error(`올라간 번들의 버전 코드(${bundle.versionCode})가 예상(${versionCode})과 다릅니다.`)
    }
    log(`  ✔ 번들 업로드 (${versionName}, ${versionCode})`)

    if (mappingPath && fs.existsSync(mappingPath)) {
      await call(`${uploadUrl}/apks/${versionCode}/deobfuscationFiles/proguard?uploadType=media`, {
        method: 'POST',
        file: mappingPath,
      })
      log('  ✔ 난독화 해제 파일(mapping.txt) 업로드')
    }

    const status = await putTrackRelease(call, editUrl, track, {
      name: `${versionName} (${versionCode})`,
      versionCodes: [String(versionCode)],
      status: 'completed',
      releaseNotes: releaseNotes ? [{ language: 'ko-KR', text: fitReleaseNotes(releaseNotes) }] : [],
    })
    return { status, track }
  })
}
