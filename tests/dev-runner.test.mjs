import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

test('dev runner help succeeds without starting the build and server loop', () => {
  const result = spawnSync(process.execPath, ['scripts/dev.mjs', '--help'], {
    cwd: root,
    encoding: 'utf8',
  })

  assert.equal(result.error, undefined)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Usage: just dev/)
  assert.match(result.stdout, /superagent-local/)
  assert.match(result.stdout, /--skip-build/)
  assert.match(result.stdout, /--poll/)
})

async function devPlan(args) {
  try {
    const { createDevPlan } = await import('../scripts/lib/dev-loop.mjs')
    return createDevPlan(args)
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

test('dev loop watches DSH without its built-in server and serves the project profile', async () => {
  assert.deepEqual(await devPlan(['--skip-build', '--poll=250', '--port', '3088']), {
    watcherArgs: ['--no-serve', '--skip-build', '--poll=250'],
    serve: true,
    serverArgs: ['--profile', 'superagent-local', '--no-open', '--port', '3088'],
  })
})

test('dev loop preserves an explicit DSH profile override', async () => {
  assert.deepEqual(await devPlan(['--profile', 'web', '--port', '3088']), {
    watcherArgs: ['--no-serve'],
    serve: true,
    serverArgs: ['--profile', 'web', '--no-open', '--port', '3088'],
  })
})

/* The loop used to start over a live panel and over a profile that had not
   caught up with the repository: both look like success (the watcher goes
   ready, the browser shows the old configuration), and the second one cost a
   whole debugging round when a plugin was added but never registered. */
test('the dev loop refuses to start over a running panel', () => {
  const source = readFileSync(join(root, 'scripts', 'dev.mjs'), 'utf8')
  assert.match(source, /from '..?\/lib\/vivy.mjs'/, 'the run must consult the launcher process record')
  assert.match(source, /processes\(\)/, 'a running panel must be detected')
  assert.match(source, /already running/, 'the refusal must name the collision')
})

test('the dev loop refuses to serve a profile that lags the repository', () => {
  const source = readFileSync(join(root, 'scripts', 'dev.mjs'), 'utf8')
  assert.match(source, /inspectComponents/, 'the profile must be compared against componentPackages()')
  assert.match(source, /setup:components/, 'the refusal must name the command that fixes it')
})

/* A watch-only run binds no port, so it must stay allowed while the panel runs;
   the checks above would otherwise make the inner loop unusable. */
test('the guards apply only to a run that serves', () => {
  const source = readFileSync(join(root, 'scripts', 'dev.mjs'), 'utf8')
  assert.match(source, /if \(!plan\.serve\) return/, 'a watch-only run must skip the preflight')
})

test('dev loop can watch without launching a DSH profile', async () => {
  assert.deepEqual(await devPlan(['--no-serve', '--skip-build']), {
    watcherArgs: ['--no-serve', '--skip-build'],
    serve: false,
    serverArgs: [],
  })
})
