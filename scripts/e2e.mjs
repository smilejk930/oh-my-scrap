// 자동 화면 점검 실행기: Firebase 에뮬레이터를 띄우고 그 안에서 tests/e2e를 실행합니다.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

if (spawnSync('java', ['-version'], { stdio: 'ignore' }).status !== 0) {
  console.error('Firestore 에뮬레이터에 Java 25 이상이 필요합니다. 설치 방법은 scripts/README.md를 참고하세요.')
  process.exit(1)
}

// `demo-` 프로젝트 ID를 쓰면 에뮬레이터가 실제 Firebase 프로젝트에 접속하지 않습니다.
const result = spawnSync(
  'npx --yes firebase-tools@16 emulators:exec --only auth,firestore --project demo-oh-my-scrap ' +
    '"node --test --test-concurrency=1 --test-reporter=spec tests/e2e/scrap-edit.e2e.mjs tests/e2e/native-app.e2e.mjs"',
  { cwd: rootDir, stdio: 'inherit', shell: true }
)
process.exit(result.status ?? 1)
