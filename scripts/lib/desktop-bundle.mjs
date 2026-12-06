// Assemble an offline, self-contained DIVA plugin bundle for agent-diva-dsh Desktop.
// Zero repo-absolute paths, zero secrets, zero proprietary Live2D assets, production deps only.

import {
  cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync,
  realpathSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const SKIP_DIRS = new Set([
  '.git', '.github', 'node_modules', 'tests', 'test', '__tests__',
  'coverage', '.cache', '.turbo', '.vite', 'demo', 'docs',
])

const SKIP_FILES = new Set([
  'live2dcubismcore.min.js', '.env', '.credentials.yaml', 'config.json',
])

/** All DIVA packages bundled into the offline desktop distribution. */
export function divaDesktopPackageSpecs(root) {
  return [
    { name: 'dsh-superagent', src: join(root, 'superagent'), rel: 'superagent' },
    { name: 'surfcore', src: join(root, '.artifacts', 'surfcore-adapter', 'bundle'), rel: 'surfcore-adapter/bundle' },
    { name: 'surfcore-local-qq-mode', src: join(root, '.artifacts', 'surfcore-adapter', 'qq-mode'), rel: 'surfcore-adapter/qq-mode' },
    { name: 'dsh-vivy-tone', src: join(root, 'plugins', 'dsh-vivy-tone'), rel: 'plugins/dsh-vivy-tone' },
    { name: 'dsh-actmem-recap', src: join(root, 'plugins', 'dsh-actmem-recap'), rel: 'plugins/dsh-actmem-recap' },
    { name: 'dsh-continual-harness', src: join(root, 'plugins', 'dsh-continual-harness'), rel: 'plugins/dsh-continual-harness' },
    { name: 'dsh-evolution', src: join(root, 'plugins', 'dsh-evolution'), rel: 'plugins/dsh-evolution' },
    { name: 'dsh-laputa', src: join(root, 'plugins', 'dsh-laputa'), rel: 'plugins/dsh-laputa' },
    { name: 'dsh-local-asr', src: join(root, 'plugins', 'asr'), rel: 'plugins/asr' },
    { name: 'dsh-local-memory', src: join(root, 'plugins', 'memory'), rel: 'plugins/memory' },
    { name: 'dsh-local-voice', src: join(root, 'plugins', 'voice'), rel: 'plugins/voice' },
    { name: 'dsh-mempalace', src: join(root, 'plugins', 'dsh-mempalace'), rel: 'plugins/dsh-mempalace' },
    { name: 'dsh-see-now', src: join(root, 'plugins', 'dsh-see-now'), rel: 'plugins/dsh-see-now' },
    { name: 'dsh-surfcore-adapter', src: join(root, 'plugins', 'dsh-surfcore-adapter'), rel: 'plugins/dsh-surfcore-adapter' },
    { name: 'dsh-skin-manager', src: join(root, 'plugins', 'dsh-skin-manager'), rel: 'plugins/dsh-skin-manager' },
    { name: 'dsh-vivy-studio', src: join(root, 'plugins', 'dsh-vivy-studio'), rel: 'plugins/dsh-vivy-studio' },
    { name: 'dsh-capability-hub', src: join(root, 'plugins', 'capability-hub'), rel: 'plugins/capability-hub' },
    { name: 'dsh-daily', src: join(root, 'plugins', 'dsh-daily'), rel: 'plugins/dsh-daily' },
    { name: 'dsh-ui-scope', src: join(root, 'plugins', 'dsh-ui-scope'), rel: 'plugins/dsh-ui-scope' },
    { name: 'dsh-connectors', src: join(root, 'plugins', 'dsh-connectors'), rel: 'plugins/dsh-connectors' },
    { name: 'dsh-superagent-reset', src: join(root, 'plugins', 'dsh-superagent-reset'), rel: 'plugins/dsh-superagent-reset' },
    { name: 'dsh-assistant', src: join(root, 'plugins', 'dsh-assistant'), rel: 'plugins/dsh-assistant' },
    { name: 'dsh-daydream-badge', src: join(root, 'plugins', 'dsh-daydream-badge'), rel: 'plugins/dsh-daydream-badge' },
    { name: 'dsh-context', src: join(root, 'third-party', 'dsh-context'), rel: 'third-party/dsh-context' },
    { name: '@changfenhuang/dsh-genui', src: join(root, 'third-party', 'genui'), rel: 'third-party/genui' },
    { name: 'dsh-oil-ui', src: join(root, 'third-party', 'dsh-oil-ui'), rel: 'third-party/dsh-oil-ui' },
    {
      name: 'dsh-msp',
      src: join(root, '.artifacts', 'dsh-home', 'profiles', 'superagent-local', 'node_modules', 'dsh-msp'),
      rel: 'npm/dsh-msp',
      optional: true,
    },
  ]
}

export const DIVA_DESKTOP_BUNDLES = [
  '@deepseek-ai/dsh-base',
  '@deepseek-ai/dsh-web-app',
  'dsh-superagent',
  'surfcore',
  'dsh-vivy-tone',
  'dsh-actmem-recap',
  'dsh-continual-harness',
  'dsh-evolution',
  'dsh-laputa',
  'dsh-local-asr',
  'dsh-local-memory',
  'dsh-local-voice',
  'dsh-mempalace',
  'dsh-see-now',
  'dsh-surfcore-adapter',
  'dsh-skin-manager',
  'dsh-vivy-studio',
  'dsh-capability-hub',
  'dsh-context',
  'dsh-daily',
  '@deepseek-ai/dsh-experimental-auto-review',
  '@changfenhuang/dsh-genui',
  'dsh-ui-scope',
  'dsh-oil-ui',
  'dsh-connectors',
  'dsh-superagent-reset',
  'dsh-assistant',
  'dsh-msp',
  'dsh-daydream-badge',
]

function shouldCopyEntry(srcPath, isProdNodeModule = false) {
  const normalized = srcPath.replaceAll('\\', '/')
  const base = normalized.slice(normalized.lastIndexOf('/') + 1)
  if (SKIP_FILES.has(base.toLowerCase())) return false
  if (base.endsWith('.map') || base.endsWith('.tsbuildinfo')) return false
  if (!isProdNodeModule && SKIP_DIRS.has(base)) return false
  if (isProdNodeModule) {
    if (base === '.bin' || base === '.git' || base === 'test' || base === 'tests' || base === '__tests__') return false
    // Strip non-win32-x64 prebuilds in onnxruntime-node / sharp / sqlite-vec to keep installer lean.
    if (/\/onnxruntime-node\/bin\/napi-v\d+\/(?:darwin|linux)\b/i.test(normalized)) return false
    if (/\/onnxruntime-node\/bin\/napi-v\d+\/win32\/(?:arm64|ia32)\b/i.test(normalized)) return false
    if (/\/prebuilds\/(?:darwin|linux|android)-/i.test(normalized)) return false
    if (/\/prebuilds\/win32-(?:arm64|ia32)\b/i.test(normalized)) return false
  }
  return true
}

function copyTree(src, dst, isProdNodeModule = false) {
  if (!existsSync(src)) return
  const realSrc = realpathSync(src)
  cpSync(realSrc, dst, {
    recursive: true,
    dereference: true,
    force: true,
    filter: (candidate) => shouldCopyEntry(candidate, isProdNodeModule),
  })
}

/** Resolve a package directory from a starting package directory via standard Node lookup. */
function resolvePackageDir(fromDir, pkgName) {
  let cursor = resolve(fromDir)
  for (;;) {
    const candidate = join(cursor, 'node_modules', ...pkgName.split('/'))
    if (existsSync(join(candidate, 'package.json'))) return realpathSync(candidate)
    const parent = dirname(cursor)
    if (parent === cursor) return undefined
    cursor = parent
  }
}

/**
 * Copy only runtime production dependencies (and transitive deps) into dst/node_modules.
 * Avoids bundling gigabytes of devDependencies (typescript, vitest, jsdom, esbuild).
 */
function copyProductionDependencies(srcPkgDir, dstPkgDir) {
  const manifestPath = join(srcPkgDir, 'package.json')
  if (!existsSync(manifestPath)) return
  const rootManifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const initialDeps = {
    ...(rootManifest.dependencies ?? {}),
    ...(rootManifest.optionalDependencies ?? {}),
  }
  if (Object.keys(initialDeps).length === 0) return

  const queue = Object.keys(initialDeps).map((name) => ({ name, from: srcPkgDir }))
  const copied = new Map() // pkgName -> resolved real path

  while (queue.length > 0) {
    const { name, from } = queue.shift()
    // Host-provided @deepseek-ai/* peer/core packages live in app.asar/dsh; still copy if explicitly resolved.
    const resolved = resolvePackageDir(from, name)
    if (!resolved) continue
    if (copied.has(name)) continue
    copied.set(name, resolved)

    const targetDir = join(dstPkgDir, 'node_modules', ...name.split('/'))
    mkdirSync(dirname(targetDir), { recursive: true })
    copyTree(resolved, targetDir, true)

    try {
      const depManifest = JSON.parse(readFileSync(join(resolved, 'package.json'), 'utf8'))
      const nextDeps = {
        ...(depManifest.dependencies ?? {}),
        ...(depManifest.optionalDependencies ?? {}),
      }
      for (const nextName of Object.keys(nextDeps)) {
        if (!copied.has(nextName)) queue.push({ name: nextName, from: resolved })
      }
    } catch {
      // Ignore unreadable sub-manifest.
    }
  }
}

function rewriteSurfcoreRelativeImports(bundleRoot) {
  const hostEntry = join(bundleRoot, 'surfcore-adapter', 'bundle', 'surfcore-host.mjs')
  if (existsSync(hostEntry)) {
    let text = readFileSync(hostEntry, 'utf8')
    text = text.replace(
      /file:\/\/\/[^"'\s]+\/plugins\/surfcore\/plugins\/surfcore\/lib\/index\.js/g,
      '../../plugins/surfcore/plugins/surfcore/lib/index.js',
    )
    writeFileSync(hostEntry, text, 'utf8')
  }
  const qqEntry = join(bundleRoot, 'surfcore-adapter', 'qq-mode', 'index.mjs')
  if (existsSync(qqEntry)) {
    let text = readFileSync(qqEntry, 'utf8')
    text = text.replace(
      /file:\/\/\/[^"'\s]+\/plugins\/surfcore\/plugins\/surfcore\/lib\/qq-mode\.js/g,
      '../../plugins/surfcore/plugins/surfcore/lib/qq-mode.js',
    )
    writeFileSync(qqEntry, text, 'utf8')
  }
}

function directorySizeBytes(dir) {
  let total = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) total += directorySizeBytes(full)
    else if (entry.isFile()) total += statSync(full).size
  }
  return total
}

/**
 * Assemble the complete offline DIVA bundle directory ready to be packed as extraResources/diva-bundle.
 */
export function assembleOfflineDivaBundle(root, outDir) {
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })

  // 1. Shared plugin helpers (referenced via ../_shared and ../../_shared)
  const sharedSrc = join(root, 'plugins', '_shared')
  if (existsSync(sharedSrc)) copyTree(sharedSrc, join(outDir, 'plugins', '_shared'), false)

  // 2. Upstream SurfCore runtime (referenced by surfcore-adapter via relative path)
  const surfcoreSrc = join(root, 'plugins', 'surfcore')
  if (existsSync(surfcoreSrc)) {
    const surfcoreDst = join(outDir, 'plugins', 'surfcore')
    copyTree(surfcoreSrc, surfcoreDst, false)
    copyProductionDependencies(surfcoreSrc, surfcoreDst)
  }

  // 3. All DIVA + third-party + bundled npm plugins
  const packages = {}
  const includedNames = new Set()
  for (const spec of divaDesktopPackageSpecs(root)) {
    if (!existsSync(spec.src)) {
      if (spec.optional) continue
      throw new Error(`Missing required DIVA package source: ${spec.name} (${spec.src})`)
    }
    const dst = join(outDir, ...spec.rel.split('/'))
    mkdirSync(dirname(dst), { recursive: true })
    copyTree(spec.src, dst, false)
    copyProductionDependencies(spec.src, dst)
    packages[spec.name] = spec.rel
    includedNames.add(spec.name)
  }

  // 4. Rewrite surfcore-adapter absolute file:// URLs to relative paths inside diva-bundle
  rewriteSurfcoreRelativeImports(outDir)

  // 5. Public built-in skills (no personal data)
  const skillsSrc = join(root, 'skills')
  if (existsSync(skillsSrc)) copyTree(skillsSrc, join(outDir, 'skills'), false)

  // 6. Write bundle manifest consumed by DesktopProjectManager on first launch / upgrade
  const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  let brand = {}
  const brandFile = join(root, 'desktop-branding', 'brand.json')
  if (existsSync(brandFile)) {
    try { brand = JSON.parse(readFileSync(brandFile, 'utf8')) } catch { /* ignore */ }
  }
  const bundles = DIVA_DESKTOP_BUNDLES.filter(
    (name) => name.startsWith('@deepseek-ai/') || includedNames.has(name),
  )
  const manifest = {
    schemaVersion: 1,
    product: brand.productName ?? 'agent-diva-dsh',
    version: rootPkg.version ?? '0.1.0',
    builtAt: new Date().toISOString(),
    defaultSkin: brand.defaultSkin ?? 'diva',
    fallbackTheme: brand.fallbackTheme ?? 'system',
    packages,
    bundles,
  }
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  const totalBytes = directorySizeBytes(outDir)
  return {
    outDir,
    packageCount: Object.keys(packages).length,
    bundleCount: bundles.length,
    totalMB: Number((totalBytes / (1024 * 1024)).toFixed(1)),
  }
}
