import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { createInterface } from 'node:readline'
import { runInNewContext } from 'node:vm'

function launcher() {
  const source = readFileSync(new URL('../scripts/dev.mjs', import.meta.url), 'utf8')
  const body = source.slice(source.indexOf('    const children = []'), source.lastIndexOf('  } catch (error)'))
  const children = []
  const processMock = new EventEmitter()
  Object.assign(processMock, { execPath: 'node', platform: 'win32', stdout: { write() {} }, stderr: { write() {} } })
  runInNewContext(body, {
    process: processMock, createInterface, setTimeout, clearTimeout, URL,
    console: { log() {}, error() {} },
    spawn: (_exe, argv) => {
      const child = new EventEmitter()
      Object.assign(child, { argv, stdout: new PassThrough(), stderr: new PassThrough() })
      children.push(child)
      return child
    },
    spawnSync() {}, pnpm: 'pnpm', harness: 'harness', childEnv: {}, args: [], PROFILE: 'test',
    runtime: { args: ['runtime'], cwd: 'runtime', env: {} },
  })
  return { children, stop: () => processMock.emit('SIGTERM') }
}

test('runtime/browser waits for successful first Vite build, ignoring plugin rebuilds and errors', () => {
  const { children, stop } = launcher()
  try {
    assert.equal(children.length, 1, 'only watchers may start before frontend readiness')
    children[0].stdout.write('✔ plugin Rebuilt in 55ms.\nerror during build\n')
    assert.equal(children.length, 1)
    children[0].stdout.write('\u001b[32m✓ built in 3439ms.\u001b[0m\n')
    assert.equal(children.length, 2)
    assert.deepEqual(Array.from(children[1].argv), ['runtime'])
    children[0].stdout.write('built in 200ms.\n')
    assert.equal(children.length, 2, 'hot rebuild must not spawn another host/browser')
  } finally { stop() }
})

test('shutdown before first build prevents a late runtime/browser launch', () => {
  const { children, stop } = launcher()
  stop()
  children[0].stderr.write('built in 10ms.\n')
  assert.equal(children.length, 1)
})
