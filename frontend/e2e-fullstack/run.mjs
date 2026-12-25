// Runs the full-stack browser tests (`task e2e:fullstack`): a throwaway
// Postgres in Docker, the real Go API, and Vite in front of it, then
// Playwright. Everything it starts is stopped again, and nothing it did not
// start is touched.
//
// Ports are free ones picked at random, so a dev server or database already
// running never clashes. To pin one, set E2E_WEB_PORT, E2E_API_PORT or
// E2E_DB_PORT. Extra arguments go to Playwright (for example `--workers=2`).
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const backend = resolve(frontend, '..', 'backend')
const windows = process.platform === 'win32'
const work = mkdtempSync(join(tmpdir(), 'jobpilot-e2e-'))
const container = `jobpilot-e2e-db-${process.pid}`
const apiLog = join(work, 'api.log')

// The emails allowed to sign up. e2e-fullstack/accounts.ts builds the same list.
const ACCOUNT_COUNT = 20
const allowlist = Array.from({ length: ACCOUNT_COUNT }, (_, i) => `fullstack-${i + 1}@example.test`)

let api
let dbStarted = false
let cleaned = false

function freePort() {
  return new Promise((resolvePort, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolvePort(port))
    })
  })
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

async function until(what, attempt, seconds = 60) {
  for (let i = 0; i < seconds; i++) {
    if (await attempt()) return
    await sleep(1000)
  }
  throw new Error(`Timed out waiting for ${what}`)
}

function cleanup() {
  if (cleaned) return
  cleaned = true
  api?.kill()
  if (dbStarted) spawnSync('docker', ['rm', '-f', '-v', container], { stdio: 'ignore' })
}

async function main() {
  const webPort = process.env.E2E_WEB_PORT ?? (await freePort())
  const apiPort = process.env.E2E_API_PORT ?? (await freePort())
  const dbPort = process.env.E2E_DB_PORT ?? (await freePort())

  console.log(`full-stack e2e: web :${webPort}, api :${apiPort}, db :${dbPort}`)

  // 1. Postgres with pgvector, on a port of its own.
  const started = spawnSync(
    'docker',
    [
      ...['run', '-d', '--name', container],
      ...['-e', 'POSTGRES_USER=jobpilot', '-e', 'POSTGRES_PASSWORD=jobpilot'],
      ...['-e', 'POSTGRES_DB=jobpilot', '-p', `127.0.0.1:${dbPort}:5432`],
      'pgvector/pgvector:pg17',
    ],
    { stdio: 'inherit' },
  )
  if (started.status !== 0) throw new Error('docker could not start Postgres (is Docker running?)')
  dbStarted = true
  // Over TCP: while the image initialises, Postgres only answers on a socket.
  await until('Postgres', () => {
    const probe = spawnSync(
      'docker',
      ['exec', container, 'psql', '-h', '127.0.0.1', '-U', 'jobpilot', '-c', 'select 1'],
      { stdio: 'ignore' },
    )
    return probe.status === 0
  })

  // 2. The real API, built first so stopping it stops the server itself.
  const binary = join(work, windows ? 'api.exe' : 'api')
  const built = spawnSync('go', ['build', '-o', binary, './cmd/api'], {
    cwd: backend,
    stdio: 'inherit',
  })
  if (built.status !== 0) throw new Error('go build failed')

  const log = openSync(apiLog, 'w')
  api = spawn(binary, [], {
    cwd: work,
    stdio: ['ignore', log, log],
    env: {
      ...process.env,
      DATABASE_URL: `postgres://jobpilot:jobpilot@127.0.0.1:${dbPort}/jobpilot?sslmode=disable`,
      JOBPILOT_ADDR: `127.0.0.1:${apiPort}`,
      JOBPILOT_MASTER_KEY: Buffer.alloc(32, 'e').toString('base64'),
      JOBPILOT_SIGNUP_ALLOWLIST: allowlist.join(','),
      // No Ollama and no AI key: vectors without meaning, made in the API.
      JOBPILOT_EMBEDDER: 'fake',
      // No language model either: matches made by comparing words.
      JOBPILOT_MATCHER: 'fake',
      // The test browser talks plain http to Vite.
      JOBPILOT_COOKIE_SECURE: 'false',
      // Every test signs up and logs in from this one machine, so the strict
      // default limits would trip. They are raised, not turned off.
      JOBPILOT_LIMIT_IP_FAILURES: '1000',
      JOBPILOT_LIMIT_EMAIL_FAILURES: '1000',
      JOBPILOT_LIMIT_USER_FAILURES: '1000',
    },
  })
  let apiExit
  api.on('exit', (code) => (apiExit = code ?? 'a signal'))
  await until('the API', async () => {
    if (apiExit !== undefined) throw new Error(`the API stopped (${apiExit})`)
    try {
      return (await fetch(`http://127.0.0.1:${apiPort}/api/health`)).ok
    } catch {
      return false
    }
  })

  // 3. Playwright, which starts Vite (see playwright.fullstack.config.ts).
  const tests = spawn(
    'npx',
    ['playwright', 'test', '-c', 'playwright.fullstack.config.ts', ...process.argv.slice(2)],
    {
      cwd: frontend,
      stdio: 'inherit',
      shell: windows,
      env: {
        ...process.env,
        E2E_WEB_PORT: String(webPort),
        E2E_API_PORT: String(apiPort),
      },
    },
  )
  return new Promise((done) => tests.on('exit', (code) => done(code ?? 1)))
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    cleanup()
    process.exit(130)
  })
}

let code = 1
try {
  code = await main()
} catch (error) {
  console.error(error.message)
} finally {
  if (code !== 0) {
    try {
      console.error(`\n--- API log (${apiLog}) ---\n${readFileSync(apiLog, 'utf8').slice(-4000)}`)
    } catch {
      // The API never started: nothing to show.
    }
  }
  cleanup()
  rmSync(work, { recursive: true, force: true, maxRetries: 5 })
}
process.exit(code)
