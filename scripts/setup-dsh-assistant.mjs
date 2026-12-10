#!/usr/bin/env node
// Register dsh-assistant in the profile: the personal-assistant host half (E1: the
// replaceable AssistantScheduler service + its two routes).
//
// Build-free and dependency-free: this only links the package into the profile and
// adds it to the profile's bundles, exactly like `setup:vivy-tone`. It also belongs to
// `npm run setup:components` (see scripts/lib/component-setup.mjs), so a full setup
// registers it too.
//
//   node scripts/setup-dsh-assistant.mjs            # register (the panel must be stopped)
//   node scripts/setup-dsh-assistant.mjs --check    # report the current state, change nothing
//   node scripts/setup-dsh-assistant.mjs --remove   # unregister; the data under
//                                                   # $DSH_HOME/assistant stays
//
// After registering, the panel exposes:
//   GET  /dsh-assistant/api/state
//   GET  /dsh-assistant/api/schedules
//   POST /dsh-assistant/api/schedules   {action: upsert|pause|resume|cancel|remove|runNow|resolveDue}
// and the host service `assistantScheduler` (see plugins/dsh-assistant/README.md).
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PROFILE, ROOT, profileDir, state } from './lib/vivy.mjs'
import { sourceRuntimeInvocation } from './lib/source.mjs'
import { inspectComponents } from './lib/component-setup.mjs'

const NAME = 'dsh-assistant'
const PLUGIN = join(ROOT, 'plugins', NAME)
const PACKAGES = [[NAME, PLUGIN]]

function step(message) {
  console.log(`\n== ${message}`)
}

function parseArgs(argv) {
  const options = { check: false, remove: false }
  for (const arg of argv) {
    if (arg === '--check') options.check = true
    else if (arg === '--remove') options.remove = true
    else throw new Error(`Unknown argument: ${arg}`)
  }
  if (options.check && options.remove) throw new Error('--check and --remove cannot be combined')
  return options
}

/** Run the deployment's own DSH CLI against this profile. */
function dsh(args) {
  const invocation = sourceRuntimeInvocation(ROOT, args)
  const result = spawnSync(process.execPath, invocation.args, {
    cwd: invocation.cwd,
    env: { ...invocation.env, CI: 'true' },
    stdio: 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`dsh ${args.join(' ')} exited with ${result.status ?? result.signal}`)
}

const options = parseArgs(process.argv.slice(2))
if (!existsSync(join(PLUGIN, 'index.js'))) throw new Error(`Missing package: ${PLUGIN}`)

if (options.check) {
  step(`Inspect ${PROFILE}`)
  const { missing } = inspectComponents(profileDir(), PACKAGES)
  console.log(missing.length
    ? `${NAME} is not registered yet; run "npm run stop && node scripts/setup-dsh-assistant.mjs && npm run start".`
    : `${NAME} is registered; it provides assistantScheduler and /dsh-assistant/api.`)
  process.exit(missing.length ? 1 : 0)
}

if ((await state()) !== undefined) {
  throw new Error('Stop the local panel with "npm run stop" before changing profile registration.')
}

if (options.remove) {
  step(`Unregister ${NAME}`)
  dsh(['plugin', '--profile', PROFILE, 'remove', NAME])
  console.log(`\n${NAME} is unregistered. Its data stays in $DSH_HOME/assistant/;`)
  console.log('remove that directory yourself if you also want the schedules gone.')
  process.exit(0)
}

step(`Register ${NAME}`)
dsh(['plugin', '--profile', PROFILE, 'add', `link:${PLUGIN}`])

step('Confirm')
const { missing } = inspectComponents(profileDir(), PACKAGES)
if (missing.length) throw new Error(`Registration is incomplete: ${missing.map(([name]) => name).join(', ')}`)
console.log(`${NAME} is registered. Start the panel with "npm run start", then read`)
console.log('GET /dsh-assistant/api/state — adapter, schedules and any problems show up there.')
