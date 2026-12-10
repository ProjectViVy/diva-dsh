import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { homedir, tmpdir } from 'node:os'

/** Environment for project-owned child processes; it never modifies the parent shell. */
export function localEnvironment(root, parent = process.env) {
  const project = resolve(root)
  const local = join(project, '.artifacts')
  const temp = join(externalTempRoot(project, parent), 'diva-dsh-tmp', projectHash(project))
  return {
    ...parent,
    PATH: [join(project, 'deepseek-harness', 'node_modules', '.bin'), parent.PATH].filter(Boolean).join(delimiter),
    DSH_HOME: join(local, 'dsh-home'),
    DIVA_DSH_SEARCH_MESSAGES_MODULE: join(project, 'deepseek-harness', 'packages', 'web', 'web-search-deepseek', 'lib', 'index.js'),
    DIVA_DSH_SEARCH_API_MODULE: join(project, 'deepseek-harness', 'packages', 'web', 'web-deepseek-api', 'lib', 'index.js'),
    PNPM_HOME: join(local, 'pnpm-home'),
    COREPACK_HOME: join(local, 'corepack'),
    XDG_CONFIG_HOME: join(local, 'xdg-config'),
    XDG_CACHE_HOME: join(local, 'xdg-cache'),
    XDG_DATA_HOME: join(local, 'xdg-data'),
    CARGO_HOME: join(local, 'cargo-home'),
    ELECTRON_CACHE: join(local, 'electron-cache'),
    ELECTRON_BUILDER_CACHE: join(local, 'electron-builder-cache'),
    PLAYWRIGHT_BROWSERS_PATH: join(local, 'playwright-browsers'),
    PUPPETEER_CACHE_DIR: join(local, 'puppeteer-cache'),
    npm_config_cache: join(local, 'npm-cache'),
    npm_config_devdir: join(local, 'node-gyp'),
    npm_package_config_node_gyp_devdir: join(local, 'node-gyp'),
    pnpm_config_store_dir: join(local, 'pnpm-store'),
    TMPDIR: temp,
    TMP: temp,
    TEMP: temp,
  }
}

/** Run the DSH source entry while keeping the template as the default workspace. */
export function sourceRuntimeInvocation(root, args) {
  const project = resolve(root)
  const harness = join(project, 'deepseek-harness')
  const require = createRequire(join(harness, 'package.json'))
  return {
    cwd: project,
    args: ['--import', pathToFileURL(require.resolve('tsx/esm')).href, join(harness, 'apps', 'cli', 'src', 'bin.ts'), ...args],
    env: { ...localEnvironment(project), TSX_TSCONFIG_PATH: join(harness, 'tsconfig.json') },
  }
}

/**
 * Whether a vendored plugin's build output is older than its source.
 *
 * The setup scripts used to rebuild only when `lib/types/index.js` was missing, so a
 * plugin that had ever been built was never built again. That is how `dsh-continual-harness`
 * and `dsh-laputa` came to run an 11-18 build against 11-29 source for eleven days: the
 * compiled `stageCandidate` still demanded a `ticketId` the Dream planner no longer sent,
 * so every skill candidate failed with "Candidate requires subject, ticket, idempotency…"
 * and the run was recorded as blocked. Nothing else looked wrong.
 *
 * Compares the newest mtime under `src/` against the build output. Missing source is not
 * stale (callers check that separately); a missing output is always stale.
 *
 * @param pluginDir - the plugin checkout.
 * @param [output] - build output relative to the plugin, defaulting to the usual entry.
 * @returns true when the output is missing or older than any source file.
 */
export function buildOutputIsStale(pluginDir, output = join('lib', 'types', 'index.js')) {
  const built = join(pluginDir, output)
  if (!existsSync(built)) return true
  const builtAt = statSync(built).mtimeMs
  const pending = [join(pluginDir, 'src')]
  let newest = 0
  while (pending.length > 0) {
    const directory = pending.pop()
    if (!existsSync(directory)) continue
    for (const name of readdirSync(directory, { withFileTypes: true })) {
      const target = join(directory, name.name)
      if (name.isDirectory()) { pending.push(target); continue }
      // Editors leave temporary files behind; they must not force a rebuild forever.
      if (name.name.endsWith('~') || name.name.startsWith('.#')) continue
      const at = statSync(target).mtimeMs
      if (at > newest) newest = at
    }
  }
  return newest > builtAt
}

/** Create the directories that tools expect to exist before they are launched. */
export function prepareLocalDirectories(root) {  const env = localEnvironment(root)
  const names = [
    'DSH_HOME', 'PNPM_HOME', 'COREPACK_HOME', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME',
    'CARGO_HOME', 'ELECTRON_CACHE', 'ELECTRON_BUILDER_CACHE', 'PLAYWRIGHT_BROWSERS_PATH',
    'PUPPETEER_CACHE_DIR', 'npm_config_cache', 'npm_config_devdir', 'npm_package_config_node_gyp_devdir', 'pnpm_config_store_dir',
  ]
  for (const name of names) {
    if (!validateStateDirectory(root, env[name])) {
      throw new Error(`The project-local ${name} path resolves outside the project: ${env[name]}`)
    }
  }
  if (!isAbsolute(env.TMPDIR) || validateStateDirectory(root, env.TMPDIR)) {
    throw new Error(`The temporary directory must be outside the project: ${env.TMPDIR}`)
  }
  /* 2026-12-08：`plugins/surfcore` 从这份校验清单里移除。
     它原本要求 surfcore 目录存在且落在项目内；surfcore 退役后这个目录会被删掉，
     留着这条校验只会让 `npm run setup` 报「路径解析到项目外」这种误导性错误。
     清单里其余三条是启动器真正依赖的，保持不变。 */
  for (const path of [join(root, '.artifacts', 'control'), join(root, '.artifacts', 'tools'),
    join(root, 'deepseek-harness'), join(root, 'superagent')]) {
    if (!validateStateDirectory(root, path)) {
      throw new Error(`A project path resolves outside the project: ${path}`)
    }
  }
  for (const name of ['DSH_HOME', 'PNPM_HOME', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME', 'TMPDIR']) {
    mkdirSync(env[name], { recursive: true })
  }
}

function resolvedPath(path) {
  let current = resolve(path)
  const suffix = []
  while (!existsSync(current)) {
    const parent = dirname(current)
    if (parent === current) throw new Error(`Cannot resolve an existing ancestor for ${path}`)
    suffix.unshift(basename(current))
    current = parent
  }
  return resolve(realpathSync(current), ...suffix)
}

/** Reject paths outside the project, including symlinks leading outside it. */
export function validateStateDirectory(root, target) {
  if (!isAbsolute(target)) return false
  const path = relative(resolvedPath(root), resolvedPath(target))
  return path !== '' && path !== '..' && !path.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && !isAbsolute(path)
}

/**
 * The Windows ACL sandbox refuses a temp root inside the workspace, because every
 * child created below it would inherit the standing workspace capability. Prefer
 * the OS temp root, but never accept one that canonicalizes inside the project.
 */
function externalTempRoot(project, parent) {
  const candidates = [
    parent.LOCALAPPDATA,
    tmpdir(),
    process.platform === 'win32' ? join(homedir(), 'AppData', 'Local') : '/tmp',
  ]
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || candidate === '' || !isAbsolute(candidate)) continue
    if (resolve(candidate) === project) continue
    if (validateStateDirectory(project, candidate)) continue
    return resolve(candidate)
  }
  throw new Error('No temporary directory outside the project is available; the Windows ACL sandbox refuses a workspace-internal temp root')
}

/** Stable per-checkout namespace so two copies of the project share no temp files. */
function projectHash(project) {
  const key = process.platform === 'win32' ? project.toLowerCase() : project
  return createHash('sha256').update(key).digest('hex').slice(0, 12)
}

/** Read the stateDir value from a profile patch without changing its other settings. */
export function configuredStateDirectory(patch) {
  // The profile writer wraps long double-quoted YAML paths with escaped newlines.
  const unfolded = patch.replace(/\\\r?\n[ \t]*/g, '')
  const match = /^\s*stateDir\s*:\s*(.+?)\s*$/m.exec(unfolded)
  if (!match) return undefined
  const value = match[1].trim()
  if (value.startsWith('"')) return JSON.parse(value)
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replaceAll("''", "'")
  return value
}

/** Return the authenticated local panel link from this profile's newest log. */
export function panelLinkFromLogs(directory, profile, serviceUrl) {
  if (!existsSync(directory)) return undefined
  const prefix = `vivy-dsh-${profile}-`
  const logs = readdirSync(directory).filter(name => name.startsWith(prefix) && name.endsWith('.log'))
    .map(name => join(directory, name)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  if (logs.length === 0) return undefined
  const match = /^dsh web: (\S+)\s*$/m.exec(readFileSync(logs[0], 'utf8'))
  if (!match) return undefined
  try {
    const url = new URL(match[1])
    return url.origin === new URL(serviceUrl).origin && url.searchParams.has('token') ? url.href : undefined
  } catch {
    return undefined
  }
}

/** Register the template root as a DSH workspace using the local panel's authenticated API. */
export async function ensureRootWorkspace(panelLink, root) {
  const url = new URL(panelLink)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') {
    throw new Error('The DSH workspace API must use a local loopback URL.')
  }
  const login = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) })
  const cookie = login.headers.get('set-cookie')?.split(';', 1)[0]
  if (!cookie) throw new Error(`DSH workspace authentication failed (HTTP ${login.status}).`)
  const method = 'workspace/create'
  const response = await fetch(new URL(`/api/${method}`, url), {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({
      type: 'client-request', rpcId: randomUUID(), method,
      payload: { args: { request: { path: resolve(root) } } },
    }),
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error(`DSH workspace registration failed (HTTP ${response.status}).`)
  const result = await response.json()
  if (!result.result?.ok) throw new Error(`DSH workspace registration failed: ${result.result?.error?.message ?? 'unknown error'}`)
  return result.result.value.created
}

function patchText(directory, patchPath) {
  const patchText = readFileSync(patchPath, 'utf8').replaceAll('\r\n', '\n')
  return patchText.split(/(?=^--- a\/)/m).map((section) => {
    const match = /^--- a\/([^\n]+)\n\+\+\+ b\/([^\n]+)\n/.exec(section)
    if (!match || match[1] !== match[2]) return section
    const target = resolve(directory, match[1])
    if (!validateStateDirectory(directory, target) || !existsSync(target)) return section
    const contents = readFileSync(target, 'utf8')
    return contents.includes('\r\n') && !/(?<!\r)\n/.test(contents) ? section.replaceAll('\n', '\r\n') : section
  }).join('')
}

function gitApply(directory, text, args) {
  const result = spawnSync('git', ['apply', ...args, '-'], { cwd: directory, encoding: 'utf8', input: text })
  if (result.error) throw result.error
  return result
}

export function patchManifest(path) {
  const parsed = JSON.parse(readFileSync(path, 'utf8'))
  if (!Array.isArray(parsed?.patches) || parsed.patches.length === 0) {
    throw new Error('The patch manifest must list at least one patch')
  }
  for (const name of parsed.patches) {
    if (typeof name !== 'string' || !/^[A-Za-z0-9._-]+\.patch$/.test(name)) {
      throw new Error(`Invalid patch name in the manifest: ${String(name)}`)
    }
  }
  return parsed.patches
}

/** The cordis patch-list overlay that restores the Superagent main Session's delegation tools (passed with `--patch`). */
export const SUPERAGENT_ROUTER_OVERLAY = 'patches/superagent-router-delegation.patch.yml'

export function superagentPatches(root) {
  const directory = join(root, 'patches')
  return patchManifest(join(directory, 'superagent-patches.json')).map(name => join(directory, name))
}

/** Apply build-only patches without retaining changes made by this invocation. */
export function withTemporaryPatch(directory, patchPaths, operation) {
  const patches = Array.isArray(patchPaths) ? patchPaths : [patchPaths]
  const applied = []
  let failure
  try {
    for (const patchPath of patches) {
      const text = patchText(directory, patchPath)
      const forward = gitApply(directory, text, ['--check'])
      if (forward.status !== 0) {
        const reverse = gitApply(directory, text, ['--reverse', '--check'])
        if (reverse.status === 0) continue
        throw new Error(`Cannot apply the build patch ${basename(patchPath)} without changing existing edits: ${forward.stderr.trim()}`)
      }
      const patched = gitApply(directory, text, [])
      if (patched.status !== 0) {
        throw new Error(`Cannot apply the build patch ${basename(patchPath)}: ${patched.stderr.trim()}`)
      }
      applied.push({ patchPath, text })
    }
    return operation()
  } catch (error) {
    failure = error
    throw error
  } finally {
    const restoreErrors = []
    for (const { patchPath, text } of applied.reverse()) {
      const restored = gitApply(directory, text, ['--reverse'])
      if (restored.status !== 0) {
        restoreErrors.push(`${basename(patchPath)}: ${restored.stderr.trim()}`)
      }
    }
    if (restoreErrors.length) {
      const detail = `Could not restore the build patches: ${restoreErrors.join('; ')}`
      if (failure) failure.message = `${failure.message}; ${detail}`
      else throw new Error(detail)
    }
  }
}

/** Check the checkout against the superproject's gitlink without moving it. */
export function verifyPinnedSubmodule(root, path, warn = console.warn) {
  const entry = spawnSync('git', ['ls-files', '--stage', '--', path], { cwd: root, encoding: 'utf8' })
  if (entry.error) throw entry.error
  const match = /^160000 ([0-9a-f]{40,64}) 0\t/m.exec(entry.stdout)
  if (entry.status !== 0 || !match) throw new Error(`No pinned submodule entry exists for ${path}.`)
  const revision = spawnSync('git', ['-C', join(root, path), 'rev-parse', 'HEAD'], { encoding: 'utf8' })
  if (revision.error) throw revision.error
  if (revision.status !== 0) throw new Error(`Cannot read the ${path} submodule revision: ${revision.stderr.trim()}`)
  const current = revision.stdout.trim()
  if (current !== match[1]) {
    throw new Error(`${path} is at ${current}, but the pinned revision is ${match[1]}; the checkout was left unchanged.`)
  }
  const status = spawnSync('git', ['-C', join(root, path), 'status', '--porcelain', '--untracked-files=no', '--ignore-submodules=none'], { encoding: 'utf8' })
  if (status.error) throw status.error
  if (status.status !== 0) throw new Error(`Cannot inspect ${path} submodule changes: ${status.stderr.trim()}`)
  if (status.stdout.trim()) warn(`${path} has modified tracked source files; the pinned revision is the base, and local changes will be used.`)
  return current
}

/** Initialize a missing submodule without overwriting an unrelated directory. */
export function initializePinnedSubmodule(root, path, env = localEnvironment(root)) {
  const directory = join(root, path)
  if (!existsSync(join(directory, '.git'))) {
    if (existsSync(directory) && readdirSync(directory).length > 0) {
      throw new Error(`${directory} is not an initialized submodule and is not empty; it was left unchanged.`)
    }
    const result = spawnSync('git', ['submodule', 'update', '--init', '--', path], {
      cwd: root, env, stdio: 'inherit',
    })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(`Could not initialize submodule ${path}: ${result.status ?? result.signal}`)
  }
  return verifyPinnedSubmodule(root, path)
}

/** Configure a fresh profile, preserving any existing profile with a local stateDir. */
export function ensureMachineConfig(root, profile, port) {
  const project = resolve(root)
  const local = join(project, '.artifacts', 'dsh-home')
  const profileDir = join(local, 'profiles', profile)
  const patchPath = join(profileDir, 'cordis.patch.yml')
  const existing = existsSync(patchPath) ? readFileSync(patchPath, 'utf8') : ''
  const configured = configuredStateDirectory(existing)
  if (configured !== undefined) {
    if (!validateStateDirectory(project, configured)) {
      const state = join(local, 'state', profile)
      let marker
      try { marker = JSON.parse(readFileSync(join(project, '.artifacts', 'component-migration.json'), 'utf8')) } catch {}
      const backup = typeof marker?.backup === 'string' ? marker.backup.replaceAll('\\', '/') : ''
      const boundary = backup.lastIndexOf('/.artifacts/backups/')
      const oldRoot = boundary > 0 ? backup.slice(0, boundary) : ''
      const expected = `${oldRoot}/.artifacts/dsh-home/state/${profile}`
      const lines = existing.match(/^[ \t]*stateDir[ \t]*:[ \t]*[^\r\n]+[ \t]*$/gm) || []
      if (marker?.version !== 1 || !/^[a-zA-Z0-9_-]+$/.test(profile) || !oldRoot || configured.replaceAll('\\', '/') !== expected || existsSync(configured) || !existsSync(state) || !statSync(state).isDirectory() || !validateStateDirectory(project, state) || lines.length !== 1) {
        throw new Error(`The profile stateDir is outside the project: ${configured}`)
      }
      const backupPath = join(profileDir, existsSync(join(profileDir, 'cordis.patch.pre-relocation.yml')) ? `cordis.patch.pre-relocation-${randomUUID()}.yml` : 'cordis.patch.pre-relocation.yml')
      writeFileSync(backupPath, existing, { flag: 'wx', mode: 0o600 })
      const updated = existing.replace(/^([ \t]*stateDir[ \t]*:[ \t]*)[^\r\n]+/m, `$1${JSON.stringify(state.replaceAll('\\', '/'))}`)
      const temp = `${patchPath}.${randomUUID()}.tmp`
      try { writeFileSync(temp, updated, { flag: 'wx', mode: 0o600 }); renameSync(temp, patchPath) }
      catch (error) { try { unlinkSync(temp) } catch {}; throw error }
      return true
    }
    return false
  }
  const contents = existing.split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('#')).join('')
  if (contents && contents !== '[]') {
    throw new Error(`The existing profile has settings but no stateDir; configure it manually: ${patchPath}`)
  }
  const state = join(local, 'state', profile)
  if (!validateStateDirectory(project, state)) throw new Error(`The stateDir is outside the project: ${state}`)
  mkdirSync(profileDir, { recursive: true })
  mkdirSync(state, { recursive: true })
  writeFileSync(patchPath, [
    '- id: webserver',
    '  config:',
    '    host: 127.0.0.1',
    `    port: ${port}`,
    '- id: dsh-superagent',
    '  config:',
    `    stateDir: ${JSON.stringify(state.replaceAll('\\', '/'))}`,
    '',
  ].join('\n'))
  return true
}
