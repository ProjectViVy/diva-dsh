// The dev loop serves DSH only once a client bundle actually exists.
//
// The watcher announcing "dev-web: watching" means the file handles are live,
// not that `dist` is complete — serving then hands the browser the previous
// build and the change looks like it silently did not take. So these cases pin
// the readiness rule itself: the first completed Vite build starts the profile,
// and nothing else does. Plugin rebuilds, build errors, and a hot rebuild after
// the profile is already up must all leave the count unchanged.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

/**
 * Evaluate only `runLoop` from scripts/dev.mjs against doubles.
 *
 * The slice starts at the child registry and ends at the outer try's catch, so
 * it covers the watcher wiring and the readiness handler but not argument
 * parsing, preflight, or process startup.
 */
function runLoop() {
  const source = readFileSync(new URL('../scripts/dev.mjs', import.meta.url), 'utf8')
  const start = source.indexOf('  const children = new Set()')
  // runLoop closes with a brace at column 0 right after the readiness handler.
  const end = source.indexOf('\n}\n\nif (argv[0]', start)
  assert.ok(start >= 0 && end > start, 'dev.mjs no longer has the expected runLoop shape')
  const body = source.slice(start, end)

  const children = []
  const stopped = []
  const processMock = new EventEmitter()
  Object.assign(processMock, {
    execPath: 'node',
    platform: 'win32',
    stdout: { write() {} },
    stderr: { write() {} },
    exitCode: undefined,
  })

  const makeChild = (argv) => {
    const child = new EventEmitter()
    Object.assign(child, {
      argv,
      pid: 1000 + children.length,
      exitCode: null,
      signalCode: null,
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: (signal) => { stopped.push({ argv, signal }) },
    })
    children.push(child)
    return child
  }

  const plan = { serve: true, serverArgs: ['--profile', 'superagent-local'], watcherArgs: ['--no-serve'] }
  const run = new Function(
    'process', 'spawn', 'console', 'plan', 'childEnv',
    'ROOT', 'DSH_ROOT', 'PNPM', 'sourceRuntimeInvocation', 'recordPid',
    'relayChildExit',
    `${body}\n return { children: () => [...children], stopOthers };`,
  )

  const state = run(
    processMock,
    (_exe, argv) => makeChild(argv),
    { log() {}, error() {} },
    plan,
    {},
    '/root', '/root/deepseek-harness', '/root/pnpm',
    (_root, args) => ({ args, cwd: '/root', env: {} }),
    () => {},
    (set, code) => { if (set.size === 0) processMock.exitCode = code },
  )

  return { children, stopped, processMock, state }
}

test('the profile starts only after the first completed Vite build', () => {
  const { state } = runLoop()
  assert.equal(state.children().length, 1, 'only the watcher may start before the bundle is ready')
  const watcher = state.children()[0]

  // A plugin rebuild and a build error both reach this stream; neither means
  // the client bundle is complete.
  watcher.stdout.write('✔ plugin Rebuilt in 55ms.\nerror during build\n')
  assert.equal(state.children().length, 1, 'plugin rebuilds and errors must not start the profile')

  watcher.stdout.write('\u001b[32m✓ built in 3439ms.\u001b[0m\n')
  assert.equal(state.children().length, 2, 'the first completed build starts the profile')
  assert.deepEqual(state.children()[1].argv.slice(1), ['superagent-local'], 'the profile name is passed through')

  // The profile is already up; a later hot rebuild must not start a second one.
  watcher.stdout.write('built in 200ms.\n')
  assert.equal(state.children().length, 2, 'a hot rebuild must not spawn another host')
  assert.ok(state)
})

test('a build that lands after shutdown does not start the profile', () => {
  const { state } = runLoop()
  const watcher = state.children()[0]
  state.stopOthers(undefined, 0)
  watcher.stderr.write('built in 10ms.\n')
  assert.equal(state.children().length, 1, 'a stopped loop must stay stopped')
})
