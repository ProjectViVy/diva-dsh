#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { ROOT, PROFILE, home, processes, profileDir, state } from './lib/vivy.mjs'
import { activateDefaultPersona } from './lib/laputa.mjs'
import { installProjectSkill, PROJECT_SKILLS } from './lib/skills.mjs'
import { prepareLocalDirectories, sourceRuntimeInvocation } from './lib/source.mjs'
import { componentCutoverReady, componentPackages, inspectComponents, pruneProfileBundles } from './lib/component-setup.mjs'
import { migrateComponents } from './lib/component-migration.mjs'

prepareLocalDirectories(ROOT)
if (processes().length || (await state()) !== undefined) throw new Error('Stop the local panel with "npm run stop" before migrating components')
/* 2026-12-08：这里原本调 configureStaticSurfcore(ROOT, profileDir(), PROFILE)，
   把 surfcore 的空壳面板注册回 profile。surfcore 整体退役后这一步不再需要，
   而且它每跑一次就会把 surfcore 重新接上——正是要切断的那根线。 */
const seeNowPatch = spawnSync(process.execPath, [join(ROOT, 'scripts', 'setup-see-now.mjs')], { cwd: ROOT, stdio: 'inherit' })
if (seeNowPatch.error) throw seeNowPatch.error
if (seeNowPatch.status !== 0) throw new Error('dsh-see-now VIVY心核 patch failed')
const packages = componentPackages(ROOT)
const profile = profileDir()
const before = inspectComponents(profile, packages)
const migrated = migrateComponents(ROOT)
console.log(migrated.alreadyMigrated ? 'Preserved the existing component data.' : `Component backup: ${migrated.backup}`)
if (before.missing.length) {
  const invocation = sourceRuntimeInvocation(ROOT, ['plugin', '--profile', PROFILE, 'add', ...before.missing.map(([, target]) => `link:${target}`)])
  const result = spawnSync(process.execPath, invocation.args, { cwd: invocation.cwd, env: { ...invocation.env, CI: 'true' }, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Component registration failed (${result.status ?? result.signal})`)
}
/* Registering is only half of convergence. A component that has been retired
   stays in the profile as a dependency, a bundle entry and a node_modules link,
   and every start then logs `skipping profile bundle "<name>"` pointing at a
   directory that no longer exists. Prune those here so removing a plugin from
   the repo does not leave a permanent dead entry behind. */
const stale = inspectComponents(profile, packages, { complete: true }).stale
if (stale.length) {
  const names = stale.map(([name]) => name)
  /* pnpm owns the dependency, the lockfile and the node_modules link. */
  const invocation = sourceRuntimeInvocation(ROOT, ['plugin', '--profile', PROFILE, 'remove', ...names])
  const result = spawnSync(process.execPath, invocation.args, { cwd: invocation.cwd, env: { ...invocation.env, CI: 'true' }, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Pruning retired components failed (${result.status ?? result.signal})`)
  /* ...and the bundle entry is ours, because pnpm has never heard of it. */
  const dropped = pruneProfileBundles(profile, names)
  console.log(`Pruned retired components: ${names.join(', ')}${dropped.length ? ` (bundles: ${dropped.join(', ')})` : ''}`)
}
if (!componentCutoverReady(ROOT, profile, packages)) throw new Error('Component migration or profile registration is incomplete')
if (activateDefaultPersona(profile, join(home(), 'laputa'))) console.log('Enabled the default persona; the first conversation will guide setup.')
for (const name of PROJECT_SKILLS) installProjectSkill(ROOT, home(), name)
console.log('All local components are registered, including persona guidance, DIVA skins, skin manager and Chinese prompts.')
