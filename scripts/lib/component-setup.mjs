import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { validateStateDirectory } from './source.mjs'

/** Relocate only known project-owned profile links, preserving both original files. */
export function relocateProfileDependencies(root, profileName) {
  if (!/^[a-zA-Z0-9_-]+$/.test(profileName)) throw new Error('Invalid profile name')
  const project = resolve(root), profile = join(project, '.artifacts/dsh-home/profiles', profileName)
  if (!validateStateDirectory(project, profile)) throw new Error('Profile resolves outside the project')
  const pendingFile = join(profile, '.dependency-relocation.json')
  const hash = value => createHash('sha256').update(value).digest('hex')
  const validName = name => ['package.json', 'pnpm-lock.yaml'].includes(name)
  function resume() {
    if (!existsSync(pendingFile)) return false
    if (!lstatSync(pendingFile).isFile()) throw new Error('Profile dependency relocation record is invalid')
    const pending = JSON.parse(readFileSync(pendingFile, 'utf8'))
    if (pending?.version !== 1 || !/^[a-f0-9-]{36}$/.test(pending.id || '') || !Array.isArray(pending.files) || !pending.files.length || pending.files.some(item => !validName(item.name) || !/^[a-f0-9]{64}$/.test(item.before || '') || !/^[a-f0-9]{64}$/.test(item.after || '')) || new Set(pending.files.map(item => item.name)).size !== pending.files.length) throw new Error('Profile dependency relocation record is invalid')
    for (const item of pending.files) {
      const file = join(profile, item.name), stage = join(profile, `.${item.name}.${pending.id}.relocation`)
      if (!lstatSync(file).isFile()) throw new Error('Profile dependency file is not a regular file')
      const current = hash(readFileSync(file))
      if (current !== item.before && current !== item.after) throw new Error('Profile dependency file changed during relocation')
      if (current === item.before && (!lstatSync(stage).isFile() || hash(readFileSync(stage)) !== item.after)) throw new Error('Profile dependency relocation data is invalid')
    }
    for (const item of pending.files) {
      const file = join(profile, item.name), stage = join(profile, `.${item.name}.${pending.id}.relocation`)
      if (hash(readFileSync(file)) === item.before) renameSync(stage, file)
      else rmSync(stage, { force: true })
    }
    rmSync(pendingFile)
    return true
  }
  if (resume()) return true
  const manifestFile = join(profile, 'package.json')
  if (!existsSync(manifestFile)) return false
  let marker
  try { marker = JSON.parse(readFileSync(join(project, '.artifacts/component-migration.json'), 'utf8')) } catch { return false }
  const backup = typeof marker?.backup === 'string' ? marker.backup.replaceAll('\\', '/') : ''
  const boundary = backup.lastIndexOf('/.artifacts/backups/'), oldRoot = boundary > 0 ? backup.slice(0, boundary) : ''
  if (marker?.version !== 1 || !oldRoot || oldRoot === project.replaceAll('\\', '/')) return false
  const mappings = { 'dsh-superagent': 'superagent', 'dsh-local-memory': 'plugins/memory', 'dsh-local-voice': 'plugins/voice', 'dsh-see-now': 'plugins/dsh-see-now', 'dsh-mempalace': 'plugins/dsh-mempalace', 'dsh-continual-harness': 'plugins/dsh-continual-harness', 'dsh-evolution': 'plugins/dsh-evolution', 'dsh-laputa': 'plugins/dsh-laputa', 'dsh-actmem-recap': 'plugins/dsh-actmem-recap', 'dsh-capability-hub': 'plugins/capability-hub', surfcore: '.artifacts/surfcore-adapter/bundle', 'surfcore-local-qq-mode': '.artifacts/surfcore-adapter/qq-mode' }
  const manifestText = readFileSync(manifestFile, 'utf8'), manifest = JSON.parse(manifestText)
  const lockFile = join(profile, 'pnpm-lock.yaml'), lockText = existsSync(lockFile) ? readFileSync(lockFile, 'utf8') : null
  let updatedLock = lockText, changed = false
  for (const [name, suffix] of Object.entries(mappings)) {
    const old = `link:${oldRoot}/${suffix}`
    if (manifest.dependencies?.[name]?.replaceAll('\\', '/') !== old) continue
    const target = join(project, suffix)
    if (existsSync(oldRoot) || !existsSync(target) || !validateStateDirectory(project, target)) throw new Error(`Cannot safely relocate profile dependency ${name}`)
    const next = `link:${relative(profile, target).replaceAll('\\', '/')}`
    if (updatedLock !== null) {
      const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      // The lockfile and the manifest may disagree on slash direction on Windows.
      const escapeSpecifier = value => value.replaceAll('\\', '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\//g, '[\\\\/]')
      const entry = new RegExp(`(^[ \\t]+(?:${escape(name)}|'${escape(name)}'|"${escape(name)}"):[ \\t]*\\r?\\n[ \\t]+specifier:[ \\t]*)(["']?)${escapeSpecifier(old)}\\2([ \\t]*\\r?$)`, 'gm')
      const matches = [...updatedLock.matchAll(entry)]
      if (matches.length !== 1) throw new Error(`Profile lockfile does not match dependency ${name}`)
      updatedLock = updatedLock.replace(entry, (_match, prefix, quote, ending) => `${prefix}${quote}${next}${quote}${ending}`)
    }
    manifest.dependencies[name] = next; changed = true
  }
  if (!changed) return false
  const files = [{ name: 'package.json', old: manifestText, next: `${JSON.stringify(manifest, null, 2)}\n` }]
  if (lockText !== null && updatedLock !== lockText) files.push({ name: 'pnpm-lock.yaml', old: lockText, next: updatedLock })
  const id = randomUUID()
  for (const item of files) {
    const file = join(profile, item.name)
    if (!lstatSync(file).isFile()) throw new Error('Profile dependency file is not a regular file')
    writeFileSync(join(profile, `${item.name}.pre-relocation-${id}`), item.old, { flag: 'wx', mode: 0o600 })
    writeFileSync(join(profile, `.${item.name}.${id}.relocation`), item.next, { flag: 'wx', mode: 0o600 })
  }
  const pendingStage = `${pendingFile}.${id}.tmp`
  try {
    writeFileSync(pendingStage, JSON.stringify({ version: 1, id, files: files.map(item => ({ name: item.name, before: hash(item.old), after: hash(item.next) })) }), { flag: 'wx', mode: 0o600 })
    renameSync(pendingStage, pendingFile)
  } finally { rmSync(pendingStage, { force: true }) }
  return resume()
}

/**
 * Inspect a profile without rewriting its existing dependencies or other bundles.
 *
 * `missing` answers "what does the repo declare that the profile lacks". The
 * converse matters just as much once a component is retired: the profile keeps
 * its dependency, its bundle entry and its node_modules link forever, and every
 * start logs `skipping profile bundle "<name>"` because the target directory is
 * gone. `stale` reports those, but only when the caller passes the complete set
 * — a caller inspecting a subset (third-party, user plugins) would otherwise
 * see every other component as stale.
 *
 * @param profile Absolute profile directory.
 * @param packages Pairs of [package name, target directory].
 * @param options.complete Set true only when `packages` is the whole registry.
 */
export function inspectComponents(profile, packages, { complete = false } = {}) {
  const manifest = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8'))
  const bundles = manifest.dsh?.profile?.bundles ?? []
  const missing = []
  for (const [name, target] of packages) {
    const installed = join(profile, 'node_modules', name)
    let linked = false
    try {
      lstatSync(installed)
      linked = existsSync(installed) && realpathSync(installed) === realpathSync(target)
      if (!linked) throw new Error(`Existing profile dependency ${name} points elsewhere; it was left unchanged`)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      if (manifest.dependencies?.[name]) throw new Error(`Existing profile dependency ${name} is missing or points elsewhere; it was left unchanged`)
    }
    if (!linked || !manifest.dependencies?.[name] || !bundles.includes(name)) missing.push([name, target])
  }
  const stale = complete ? staleComponents(profile, manifest, new Set(packages.map(([name]) => name))) : []
  return { missing, stale }
}

/**
 * Components the profile still registers although nothing declares them.
 *
 * Only project-owned packages count: `@deepseek-ai/*` and `surfcore*` come from
 * the launcher itself, and the third-party set is registered by its own setup,
 * so neither is this registry's business.
 *
 * @returns Pairs of [package name, reason] for a caller to report or prune.
 */
function staleComponents(profile, manifest, expected) {
  const stale = []
  for (const name of Object.keys(manifest.dependencies ?? {})) {
    if (expected.has(name) || name.startsWith('@') || name.startsWith('surfcore')) continue
    let linked = false
    try { linked = existsSync(join(profile, 'node_modules', name)) } catch { linked = false }
    /* A dependency whose target is gone is the case that produces the startup
       warning, and is the one worth acting on. A dependency that still resolves
       is registered on purpose by a setup this call knows nothing about. */
    if (!linked) stale.push([name, 'target is gone'])
  }
  return stale
}

/**
 * Drop retired components' bundle entries from a profile manifest.
 *
 * `dsh plugin remove` forwards to pnpm, which owns the dependency, the lockfile
 * and the node_modules link but knows nothing about `dsh.profile.bundles`. Left
 * alone that entry is what keeps the startup warning alive, so it is removed
 * here, in place, after the dependency is gone.
 *
 * @returns Names actually dropped.
 */
export function pruneProfileBundles(profile, names) {
  const file = join(profile, 'package.json')
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  const bundles = manifest.dsh?.profile?.bundles
  if (!Array.isArray(bundles)) return []
  const drop = new Set(names)
  const kept = bundles.filter(name => !drop.has(name))
  if (kept.length === bundles.length) return []
  manifest.dsh.profile.bundles = kept
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`)
  return bundles.filter(name => drop.has(name))
}

export function componentMigrationReady(root) {
  const artifacts = join(root, '.artifacts')
  try {
    const marker = JSON.parse(readFileSync(join(artifacts, 'component-migration.json'), 'utf8'))
    return marker.version === 1 && ['memory', 'voice'].every(name => existsSync(join(artifacts, 'dsh-home', name)))
  } catch { return false }
}

export function componentCutoverReady(root, profile, packages) {
  try { return componentMigrationReady(root) && inspectComponents(profile, packages).missing.length === 0 }
  catch { return false }
}

export function componentPackages(root) {
  return [
    ['dsh-local-memory', join(root, 'plugins', 'memory')],
    ['dsh-local-voice', join(root, 'plugins', 'voice')],
    ['dsh-local-asr', join(root, 'plugins', 'asr')],
    ['dsh-see-now', join(root, 'plugins', 'dsh-see-now')],
    ['dsh-mempalace', join(root, 'plugins', 'dsh-mempalace')],
    ['dsh-continual-harness', join(root, 'plugins', 'dsh-continual-harness')],
    ['dsh-evolution', join(root, 'plugins', 'dsh-evolution')],
    ['dsh-laputa', join(root, 'plugins', 'dsh-laputa')],
    ['dsh-actmem-recap', join(root, 'plugins', 'dsh-actmem-recap')],
    ['dsh-capability-hub', join(root, 'plugins', 'capability-hub')],
    ['dsh-vivy-studio', join(root, 'plugins', 'dsh-vivy-studio')],
    ['dsh-skin-manager', join(root, 'plugins', 'dsh-skin-manager')],
    ['dsh-vivy-tone', join(root, 'plugins', 'dsh-vivy-tone')],
    ['dsh-daily', join(root, 'plugins', 'dsh-daily')],
    /* 2026-11-27 上游新增的两个插件（diva/main）：个人助手与「技能与连接器」。
       它们此前只装在部署副本里，主仓没有——「唯一真相」的要求就是把这些接线搬回来。 */
    ['dsh-connectors', join(root, 'plugins', 'dsh-connectors')],
    ['dsh-assistant', join(root, 'plugins', 'dsh-assistant')],
    ['dsh-ui-scope', join(root, 'plugins', 'dsh-ui-scope')],
    ['dsh-superagent-reset', join(root, 'plugins', 'dsh-superagent-reset')],
    /* 心流：独立心跳。默认关闭（enabled: false），装上不等于会跳。 */
    ['dsh-heartflow', join(root, 'plugins', 'dsh-heartflow')],
    /* 汐频道：surfcore 的渠道层（观看历史 / 身份对齐 / B站 工具链 / QQ 访问工具）。
       第一批**不挂 cordis 插件**：本包当前只有可 import 的纯能力与 CLI，
       没有 index.js/cordis.patch.yml，所以登记在这里只是让 setup 认得它的依赖，
       不会往宿主里插任何运行时行为。接线批次再补那三件事。 */
    ['dsh-surfchannel', join(root, 'plugins', 'dsh-surfchannel')],
    /* 2026-12-04 从 `user-plugins/daydream-badge` 收编：长期维护的插件进 `plugins/`，
       读新的进化读模型（`/dsh-evolution/api/daydream` + `/approvals`）。 */
    ['dsh-daydream-badge', join(root, 'plugins', 'dsh-daydream-badge')],
  ]
}
