#!/usr/bin/env node
// Build and watch DSH web assets, then serve the template's configured profile.

import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createDevPlan } from './lib/dev-loop.mjs'
import { componentPackages, inspectComponents } from './lib/component-setup.mjs'
import { localEnvironment, prepareLocalDirectories, sourceRuntimeInvocation } from './lib/source.mjs'
/* The pid file is how `npm run stop` finds this server. This path starts the
   profile in the foreground instead of detaching it, so without recording the
   pid here a `stop` reports success while the server keeps serving, and
   `setup:components` is refused by its own still-running guard. */
import { processes, profileDir, recordPid } from './lib/vivy.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const DSH_ROOT = join(ROOT, 'deepseek-harness')
const DEV_WEB = join(DSH_ROOT, 'scripts', 'dev-web.ts')
const PNPM = join(DSH_ROOT, 'node_modules', 'pnpm', 'bin', 'pnpm.mjs')
const argv = process.argv.slice(2)

function help() {
  console.log(`Usage: just dev [options] [dsh profile arguments]

Build DSH artifacts, watch web client sources, and serve the project in the foreground.
The default DSH profile is superagent-local; pass --profile <name> to override it.

Options:
  --skip-build   Reuse artifacts from an earlier build
  --no-serve     Start watchers without starting the DSH profile
  --poll[=ms]    Poll source files (default: 500ms; enabled by default)

Other arguments are forwarded to the selected DSH profile. Press Ctrl+C to stop.
`)
}

/**
 * Refuse to start when starting would either collide with a running panel or
 * serve a profile that has not caught up with the repository. Both cases
 * otherwise look identical to success: the loop starts, the watcher goes
 * ready, and the browser shows the previous configuration.
 * @param plan - The dev plan; a watch-only run has no server to check.
 */
function preflight(plan) {
  if (!plan.serve) return
  const running = processes()
  if (running.length > 0) {
    throw new Error(`the panel is already running (PID ${running.join(', ')}). Run "npm run stop" first, then start the loop again.`)
  }
  const { missing } = inspectComponents(profileDir(), componentPackages(ROOT))
  if (missing.length > 0) {
    throw new Error(
      'these packages are declared in the repository but absent from the profile:\n'
      + missing.map(([name]) => `  ${name}`).join('\n')
      + '\nRun "npm run setup:components" first; the panel has to be stopped for it.',
    )
  }
}

function relayChildExit(children, code) {
  if (children.size === 0) process.exitCode = code
}

function runLoop(plan) {
  const children = new Set()
  let stopping = false
  let exitCode = 1
  let serverStarted = false

  function stopOthers(source, code) {
    if (stopping) return
    stopping = true
    exitCode = code
    const signal = process.platform === 'win32' ? 'SIGINT' : 'SIGTERM'
    for (const child of children) {
      if (child !== source && child.exitCode === null && child.signalCode === null) child.kill(signal)
    }
    relayChildExit(children, exitCode)
  }

  function track(child, name) {
    children.add(child)
    child.once('error', (error) => {
      console.error(`Unable to start ${name}: ${error.message}`)
      stopOthers(child, 1)
    })
    child.once('close', (code, signal) => {
      children.delete(child)
      if (!stopping) stopOthers(child, signal === 'SIGINT' ? 130 : code ?? 1)
      relayChildExit(children, exitCode)
    })
    return child
  }

  function startServer() {
    if (stopping || serverStarted || !plan.serve) return
    serverStarted = true
    try {
      const invocation = sourceRuntimeInvocation(ROOT, plan.serverArgs)
      const child = track(spawn(process.execPath, invocation.args, {
        cwd: invocation.cwd,
        env: invocation.env,
        stdio: 'inherit',
        windowsHide: false,
      }), 'the DSH profile')
      if (child.pid !== undefined) recordPid(child.pid)
      /* Clear the record the moment this server is gone, so a later `stop`
         never reads a recycled pid as a running panel. */
      child.once('close', () => { recordPid(undefined) })
      console.log(`dev: serving profile ${plan.serverArgs[1]}`)
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
      stopOthers(undefined, 1)
    }
  }

  const watcher = track(spawn(process.execPath, [PNPM, 'run', 'dev:web', '--', ...plan.watcherArgs], {
    cwd: DSH_ROOT,
    env: localEnvironment(ROOT),
    stdio: ['inherit', 'pipe', 'inherit'],
    windowsHide: false,
  }), 'DSH dev:web watchers')

  let readinessOutput = ''
  watcher.stdout.on('data', (chunk) => {
    const output = chunk.toString()
    process.stdout.write(output)
    if (stopping || !plan.serve || serverStarted) return
    readinessOutput += output
    if (readinessOutput.includes('dev-web: watching ')) startServer()
    if (readinessOutput.length > 512) readinessOutput = readinessOutput.slice(-256)
  })
}

if (argv[0] === '--help' || argv[0] === '-h') {
  help()
} else {
  try {
    const plan = createDevPlan(argv)
    const missing = [DEV_WEB, PNPM].find((path) => !existsSync(path))
    if (missing) {
      throw new Error(`DSH development tools are missing at ${missing}; run "npm run setup" first.`)
    }
    prepareLocalDirectories(ROOT)
    preflight(plan)
    runLoop(plan)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
