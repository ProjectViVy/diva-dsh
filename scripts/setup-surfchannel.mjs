#!/usr/bin/env node
// Install dsh-surfchannel into the local profile: dependency link + bundle entry.
//
// Why a dedicated setup instead of folding it into setup-components.mjs: the
// channel layer ships its own HTTP surface (the panel API), so it has to be
// verified on its own — "the package resolves" and "the panel answers" are two
// different claims, and only the second one matters to the person looking at it.
//
// Stopping the host is the caller's job: this writes the profile manifest, and a
// running DSH keeps the bundle list it read at startup.
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const PLUGIN = join(ROOT, 'plugins', 'dsh-surfchannel')
const PROFILE = join(ROOT, '.artifacts', 'dsh-home', 'profiles', 'superagent-local')
const NAME = 'dsh-surfchannel'

if (!existsSync(join(PLUGIN, 'index.js'))) throw new Error(`Missing plugin entry: ${join(PLUGIN, 'index.js')}`)
if (!existsSync(join(PROFILE, 'package.json'))) throw new Error(`Missing profile: ${PROFILE}（先跑 npm run setup）`)

const manifestFile = join(PROFILE, 'package.json')
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))

// 1) dependency: a relative link:, the same shape the other project-owned plugins use.
manifest.dependencies = manifest.dependencies ?? {}
const link = `link:${relative(PROFILE, PLUGIN).replaceAll('\\', '/')}`
if (manifest.dependencies[NAME] !== link) {
  manifest.dependencies[NAME] = link
  console.log(`dependency ${NAME} → ${link}`)
}

// 2) bundle entry, so the loader actually mounts it.
const bundles = manifest.dsh?.profile?.bundles
if (!Array.isArray(bundles)) throw new Error('The profile has no dsh.profile.bundles array')
if (!bundles.includes(NAME)) {
  bundles.push(NAME)
  console.log(`bundle ${NAME} 已登记`)
}

writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`)

// 3) node_modules link. Replacing a wrong one is deliberate: a stale link is
// worse than none, because it silently loads an older copy of the plugin.
const installed = join(PROFILE, 'node_modules', NAME)
mkdirSync(join(PROFILE, 'node_modules'), { recursive: true })
let existing
try { existing = lstatSync(installed) } catch (error) { if (error.code !== 'ENOENT') throw error }
if (existing) {
  const pointsHere = existsSync(installed) && realpathSync(installed) === realpathSync(PLUGIN)
  if (!pointsHere) {
    unlinkSync(installed)
    console.log(`旧的 ${installed} 指向别处，已移除`)
    existing = undefined
  }
}
if (!existing) {
  symlinkSync(PLUGIN, installed, 'dir')
  console.log(`node_modules/${NAME} → ${PLUGIN}`)
}

// 4) verify the package resolves through the profile and exports what the host needs.
const resolved = await import(new URL(`file://${join(PROFILE, 'node_modules', NAME, 'index.js')}`).href)
if (resolved.name !== NAME || typeof resolved.apply !== 'function') {
  throw new Error('入口没有导出 name/apply')
}
console.log(`${NAME} 已装入 profile（${bundles.length} 个 bundle）`)
console.log('注意：宿主只在启动时读 profile，需要重启 3082 才会出现面板。')
