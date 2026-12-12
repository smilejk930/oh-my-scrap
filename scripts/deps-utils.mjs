import fs from 'node:fs'
import path from 'node:path'

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'))
  } catch {
    return null
  }
}

/**
 * package.json 및 package-lock.json 기준으로 node_modules 내 직접 의존성 설치·버전 일치 여부를 점검합니다.
 * @param {string} targetDir
 */
export function inspectPackageDependencies(targetDir) {
  const pkgPath = path.join(targetDir, 'package.json')
  if (!fs.existsSync(pkgPath)) {
    return {
      targetDir,
      hasPackageJson: false,
      hasNodeModules: false,
      ok: true,
      missing: [],
      mismatched: [],
    }
  }

  const pkg = readJsonSafe(pkgPath)
  const declaredNames = Object.keys({
    ...(pkg?.dependencies || {}),
    ...(pkg?.devDependencies || {}),
  })

  const nodeModulesDir = path.join(targetDir, 'node_modules')
  const hasNodeModules = fs.existsSync(nodeModulesDir)

  const lockPath = path.join(targetDir, 'package-lock.json')
  const lock = fs.existsSync(lockPath) ? readJsonSafe(lockPath) : null

  const missing = []
  const mismatched = []

  for (const name of declaredNames) {
    const installedPkgPath = path.join(nodeModulesDir, ...name.split('/'), 'package.json')
    if (!fs.existsSync(installedPkgPath)) {
      missing.push(name)
      continue
    }

    const expected = lock?.packages?.[`node_modules/${name}`]?.version
    if (expected) {
      const installedPkg = readJsonSafe(installedPkgPath)
      const installed = installedPkg?.version || 'unknown'
      if (installed !== expected) {
        mismatched.push({ name, installed, expected })
      }
    }
  }

  return {
    targetDir,
    hasPackageJson: true,
    hasNodeModules,
    ok: hasNodeModules && missing.length === 0 && mismatched.length === 0,
    missing,
    mismatched,
  }
}

/**
 * inspectPackageDependencies 결과를 사람이 읽기 쉬운 요약 문자열로 변환합니다.
 * @param {ReturnType<typeof inspectPackageDependencies>} report
 * @param {{ maxItems?: number }} [options]
 */
export function formatDependencyIssues(report, { maxItems = 6 } = {}) {
  if (!report.hasNodeModules) {
    return 'node_modules 디렉터리 미설치'
  }

  const parts = []

  if (report.missing.length > 0) {
    const listed = report.missing.slice(0, maxItems).join(', ')
    const extra = report.missing.length > maxItems ? ` 외 ${report.missing.length - maxItems}개` : ''
    parts.push(`미설치 ${report.missing.length}개 (${listed}${extra})`)
  }

  if (report.mismatched.length > 0) {
    const listed = report.mismatched
      .slice(0, maxItems)
      .map((item) => `${item.name}: ${item.installed} → ${item.expected}`)
      .join(', ')
    const extra =
      report.mismatched.length > maxItems ? ` 외 ${report.mismatched.length - maxItems}개` : ''
    parts.push(`버전 불일치 ${report.mismatched.length}개 (${listed}${extra})`)
  }

  return parts.join(', ')
}

/**
 * 워크트리 루트와 Cloudflare Workers 패키지의 의존성 상태를 일괄 점검합니다.
 * @param {string} worktreePath
 */
export function inspectWorktreeDependencies(worktreePath) {
  const targets = [
    { key: 'root', label: '프론트엔드(루트)', dir: worktreePath, relDir: '.' },
    {
      key: 'workers',
      label: 'Workers(workers/scrape-proxy)',
      dir: path.join(worktreePath, 'workers', 'scrape-proxy'),
      relDir: 'workers/scrape-proxy',
    },
  ]

  const results = []
  for (const target of targets) {
    const report = inspectPackageDependencies(target.dir)
    if (report.hasPackageJson) {
      results.push({ ...target, report })
    }
  }
  return results
}
