#!/usr/bin/env node
// Register the third-party community plugins under `third-party/` into the profile.
//
// Each of them is a git submodule pinned to an upstream tag that declares
// compatibility with the DSH version this deployment runs (see
// `third-party/pins.json`). Missing JavaScript entrypoints are built before
// the plugin is mounted.
//
//   npm run setup:third-party              # build if needed, then register (panel stopped)
//   npm run setup:third-party -- --check   # report pin/build/registration state, change nothing
//   npm run setup:third-party -- --build   # force a rebuild before registering
//   npm run setup:third-party -- --remove  # unregister every pinned plugin
//
// Adding a plugin means: `git submodule add` it to the pinned tag, add one entry
// to `third-party/pins.json`, then run this. No other edit is needed.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ARTIFACTS, PROFILE, ROOT, profileDir, state } from './lib/vivy.mjs'
import { localEnvironment, prepareLocalDirectories, sourceRuntimeInvocation } from './lib/source.mjs'
import { inspectComponents } from './lib/component-setup.mjs'
import { inspectThirdPartyPlugin, readPins } from './lib/third-party.mjs'

const pnpm = join(ARTIFACTS, 'tools', 'node_modules', 'pnpm', 'bin', 'pnpm.cjs')

function step(message) {
  console.log(`\n== ${message}`)
}

function parseArgs(argv) {
  const options = { check: false, remove: false, build: false }
  for (const arg of argv) {
    if (arg === '--check') options.check = true
    else if (arg === '--remove') options.remove = true
    else if (arg === '--build') options.build = true
    else throw new Error(`Unknown argument: ${arg}`)
  }
  if (options.check && options.remove) throw new Error('--check and --remove cannot be combined')
  return options
}

function runIn(directory, args, env) {
  console.log(`$ pnpm ${args.join(' ')}`)
  const result = spawnSync(process.execPath, [pnpm, ...args], { cwd: directory, env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`pnpm ${args.join(' ')} exited with ${result.status ?? result.signal}`)
}

/**
 * Install one plugin's dependencies with the package manager its own lockfile
 * names. `pnpm install --frozen-lockfile` cannot serve a plugin that ships only
 * `package-lock.json` — dsh-im does — so choosing the lockfile first keeps the
 * frozen guarantee (a pinned install, no silent upgrades) instead of falling
 * back to an unpinned `install`.
 */
function installIn(entry, env) {
  const lockfile = ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock']
    .find(name => existsSync(join(entry.dir, name)))
  if (lockfile === 'package-lock.json') {
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
    /** `--ignore-scripts` matches `npm run setup`: this repo never runs install hooks. */
    const args = ['ci', '--ignore-scripts', '--no-audit', '--no-fund']
    console.log(`$ npm ${args.join(' ')}`)
    const result = spawnSync(npm, args, { cwd: entry.dir, env, stdio: 'inherit', shell: process.platform === 'win32' })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(`npm ${args.join(' ')} exited with ${result.status ?? result.signal}`)
    return
  }
  if (lockfile !== 'pnpm-lock.yaml') throw new Error(`${entry.name} ships no lockfile this setup knows how to install frozen from`)
  runIn(entry.dir, ['install', '--frozen-lockfile'], env)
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
const pins = readPins(ROOT)
const names = Object.keys(pins.plugins)
if (!names.length) throw new Error('third-party/pins.json pins no plugins')

/* A pin key is the directory under `third-party/`; the profile registers the
   package's own manifest name, which is not always the directory — dsh-genui
   ships as `@changfenhuang/dsh-genui`. Reading the name from the manifest keeps
   both sides in step instead of assuming they match. */
function packageName(name) {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'third-party', name, 'package.json'), 'utf8'))
  if (typeof manifest.name !== 'string' || !manifest.name) throw new Error(`third-party/${name}/package.json declares no package name`)
  return manifest.name
}

const inspectAll = () => names.map(name => inspectThirdPartyPlugin(ROOT, name, pins))
const registrationMissing = () => inspectComponents(profileDir(), names.map(name => [packageName(name), join(ROOT, 'third-party', name)])).missing

/* The pin key is a directory; a registrable entry carries the package name, so log
   lines and messages map the package back to the directory a reader can open. */
const labelOf = (registered) => names.find(name => packageName(name) === registered) ?? registered

function describe(entry) {
  console.log(`\n${entry.name}`)
  console.log(`  pin:       ${entry.pinnedTag}`)
  console.log(`  checkout:  ${entry.version ?? '(missing)'}`)
  console.log(`  DSH:       ${entry.dshVersion}`)
  console.log(`  declares:  ${entry.releases.length ? entry.releases.join(', ') : entry.range === null ? '(nothing)' : 'engines.dsh'}`)
  if (entry.range !== null) console.log('  range:     ' + entry.range)
  if (entry.missing.length) for (const item of entry.missing) console.log(`  MISSING    ${item}`)
}

if (options.check) {
  const entries = inspectAll()
  step(`Inspect third-party plugins for DSH ${entries[0]?.dshVersion ?? '?'}`)
  for (const entry of entries) describe(entry)
  const pending = registrationMissing()
  for (const [name] of pending) console.log(`\n${labelOf(name)} (${name}) is not registered in ${PROFILE}.`)
  const failed = entries.some(entry => entry.missing.length) || pending.length > 0
  console.log(failed
    ? `\nNot ready. Fix the entries above, then run "npm run stop && npm run setup:third-party && npm start".`
    : `\nAll third-party plugins are pinned, built and registered.`)
  process.exit(failed ? 1 : 0)
}

if ((await state()) !== undefined) {
  throw new Error('Stop the local panel with "npm run stop" before changing profile registration.')
}

if (options.remove) {
  for (const name of names) {
    step(`Unregister ${name}`)
    dsh(['plugin', '--profile', PROFILE, 'remove', packageName(name)])
  }
  console.log(`\nUnregistered: ${names.join(', ')}. The sources stay under third-party/.`)
  process.exit(0)
}

const entries = inspectAll()
for (const entry of entries) {
  const fatal = entry.missing.filter(item => !item.startsWith('build:') && !item.startsWith('dependency:'))
  if (fatal.length) throw new Error(`${entry.name} is not installable: ${fatal.join('; ')}`)
}

const needsInstall = entries.filter(entry => options.build || entry.missing.some(item => item.startsWith('build:') || item.startsWith('dependency:')))
const needsBuild = entries.filter(entry => options.build || entry.missing.some(item => item.startsWith('build:')))
if (needsInstall.length) prepareLocalDirectories(ROOT)
for (const entry of needsInstall) {
  if (!existsSync(pnpm)) throw new Error('The project-local package manager is missing; run "npm run setup" first.')
  step(`Install ${entry.name} at ${entry.pinnedTag}`)
  const env = { ...localEnvironment(ROOT), CI: 'true' }
  installIn(entry, env)
  if (needsBuild.includes(entry)) runIn(entry.dir, ['run', 'build'], env)
  const after = inspectThirdPartyPlugin(ROOT, entry.name, pins)
  if (after.missing.length) throw new Error(`${entry.name} is not ready after setup: ${after.missing.join('; ')}`)
}

for (const name of names) {
  step(`Register ${name}`)
  dsh(['plugin', '--profile', PROFILE, 'add', `link:${join(ROOT, 'third-party', name)}`])
}

step('Confirm')
const pending = registrationMissing()
if (pending.length) throw new Error(`Registration is incomplete: ${pending.map(([name]) => labelOf(name)).join(', ')}`)
console.log(`${names.join(', ')} registered in ${PROFILE}. Start the panel with "npm run start".`)
