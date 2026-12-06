#!/usr/bin/env node
// Build the offline, self-contained agent-diva-dsh desktop application (Windows x64 unsigned).
//
// Usage:
//   node scripts/build-desktop.mjs              # Build full NSIS installer (.exe) + win-unpacked directory
//   node scripts/build-desktop.mjs --dir        # Build win-unpacked directory only (faster)
//   node scripts/build-desktop.mjs --skip-bundle # Reuse previously assembled .artifacts/desktop-stage/diva-bundle

import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ARTIFACTS, DSH_DIR, ROOT } from './lib/vivy.mjs'
import { withTemporaryPatch } from './lib/source.mjs'
import { safeResolveProxy } from './lib/proxy.mjs'
import { assembleOfflineDivaBundle } from './lib/desktop-bundle.mjs'

const argv = new Set(process.argv.slice(2))
const dirOnly = argv.has('--dir')
const skipBundle = argv.has('--skip-bundle')

const pnpm = join(ARTIFACTS, 'tools', 'node_modules', 'pnpm', 'bin', 'pnpm.cjs')
if (!existsSync(pnpm)) {
  throw new Error('Project-local pnpm is missing; run "npm run setup" first.')
}

const patchPath = join(ROOT, 'patches', 'dsh-desktop-agent-diva.patch')
if (!existsSync(patchPath)) {
  throw new Error(`Desktop branding/bootstrap patch is missing: ${patchPath}`)
}

const brandingDir = join(ROOT, 'desktop-branding')
const brandConfigPath = join(brandingDir, 'brand.json')
const brand = existsSync(brandConfigPath) ? JSON.parse(readFileSync(brandConfigPath, 'utf8')) : {}
const appId = brand.appId ?? 'com.vivy.agent-diva-dsh'

const divaBundleDir = join(ARTIFACTS, 'desktop-stage', 'diva-bundle')
if (!skipBundle || !existsSync(join(divaBundleDir, 'manifest.json'))) {
  console.log('== Assemble offline DIVA plugin bundle')
  const summary = assembleOfflineDivaBundle(ROOT, divaBundleDir)
  console.log(`Bundled ${summary.packageCount} packages (${summary.bundleCount} bundles), ${summary.totalMB} MB -> ${summary.outDir}`)
} else {
  console.log(`== Reusing offline DIVA plugin bundle at ${divaBundleDir}`)
}

const configRoot = join(ARTIFACTS, 'desktop-packaging-config')
const presetDir = join(configRoot, 'presets')
mkdirSync(presetDir, { recursive: true })
writeFileSync(
  join(presetDir, 'test.env'),
  [
    `DSH_DESKTOP_APP_ID=${appId}`,
    'DSH_DESKTOP_AUTO_UPDATE_ENV=test',
    'DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN=https://localhost.invalid',
    'DSH_DESKTOP_MANDATORY_UPDATE_CONFIG=\'{"allowedAuthOrigins":["https://login.localhost.invalid"]}\'',
    'DSH_DESKTOP_WINDOWS_COMPRESSION_LEVEL=3',
    '',
  ].join('\n'),
  'utf8',
)

const lowTmp = join(ARTIFACTS, 'tmp-build')
const medTmp = join(DSH_DIR, 'apps', 'desktop', '.desktop-build', 'tmp')
mkdirSync(lowTmp, { recursive: true })
mkdirSync(medTmp, { recursive: true })

const env = {
  ...process.env,
  TMP: lowTmp,
  TEMP: lowTmp,
  TMPDIR: medTmp,
  DSH_PACKAGING_PRESET: 'test',
  DSH_PACKAGING_CONFIG_DIR: configRoot,
  DSH_DESKTOP_PACKAGE_CACHE_DIR: join(ARTIFACTS, 'desktop-cache'),
  DSH_DESKTOP_EXTRA_DIVA_BUNDLE: divaBundleDir,
  ...(existsSync(brandingDir) ? { DSH_DESKTOP_BRANDING_DIR: brandingDir } : {}),
}

const proxy = safeResolveProxy({ root: ROOT, env: process.env })
if (proxy.kind === 'proxy' && proxy.url) {
  env.HTTP_PROXY = proxy.url
  env.HTTPS_PROXY = proxy.url
  env.NO_PROXY = '127.0.0.1,localhost'
  env.ELECTRON_GET_USE_PROXY = '1'
}

const pnpmArgs = [
  '--filter',
  '@deepseek-ai/dsh-desktop',
  'run',
  'package:win:x64:unsigned',
  ...(dirOnly ? ['--', '--dir'] : []),
]

/** Temporarily overlay custom NSIS installer images from desktop-branding/installer/ and restore afterwards. */
function withTemporaryInstallerAssets(operation) {
  const installerAssets = brand.installerAssets ?? {}
  const targetAssetsDir = join(DSH_DIR, 'apps', 'desktop', 'installer', 'assets')
  const backups = []
  try {
    for (const [targetName, relSrc] of Object.entries(installerAssets)) {
      const srcPath = join(brandingDir, ...String(relSrc).split('/'))
      const dstPath = join(targetAssetsDir, targetName)
      if (!existsSync(srcPath) || !existsSync(dstPath)) continue
      const backupPath = join(ARTIFACTS, 'tmp-build', `backup-${targetName}`)
      copyFileSync(dstPath, backupPath)
      backups.push({ dstPath, backupPath })
      copyFileSync(srcPath, dstPath)
    }
    return operation()
  } finally {
    for (const { dstPath, backupPath } of backups) {
      try { copyFileSync(backupPath, dstPath) } catch { /* ignore */ }
      try { rmSync(backupPath, { force: true }) } catch { /* ignore */ }
    }
  }
}

console.log(`== Build agent-diva-dsh desktop (${dirOnly ? 'unpacked directory' : 'NSIS installer + directory'})`)
withTemporaryPatch(DSH_DIR, [patchPath], () => withTemporaryInstallerAssets(() => {
  const result = spawnSync(process.execPath, [pnpm, ...pnpmArgs], {
    stdio: 'inherit',
    cwd: DSH_DIR,
    env,
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`Desktop build failed with exit code ${result.status ?? result.signal}`)
  }
}))

const outRoot = join(DSH_DIR, 'apps', 'desktop', '.desktop-build', 'targets', 'win-x64', 'unsigned-artifacts')
const exePath = join(outRoot, 'win-unpacked', 'agent-diva-dsh.exe')
console.log('\n== Build complete')
console.log(`Unpacked app: ${exePath}`)
if (!dirOnly && existsSync(outRoot)) {
  const installers = readdirSync(outRoot).filter((name) => name.endsWith('.exe'))
  for (const name of installers) console.log(`Installer:    ${join(outRoot, name)}`)
}
