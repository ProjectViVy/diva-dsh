// Redirect legacy SurfCore paths only, including in plugin-owned Node subprocesses.
// The upstream source remains a clean, pinned submodule.
import { registerHooks } from 'node:module'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { renderPatchedSource } from './lib/surfcore-component-patch.mjs'
import { renderHostWorkdirSource } from './lib/surfcore-runtime-transform.mjs'

const sourceRoot = resolve(process.env.SURFCORE_LOCAL_SOURCE || '.')
const projectRoot = resolve(sourceRoot, '..', '..')
const patchRoot = process.env.SURFCORE_PATCH_DIR || join(projectRoot, '.artifacts', 'surfcore-adapter', 'patches')

/**
 * The guard the rewrite below inserts: prefer the project-local `DSH_HOME`.
 * Kept as one constant so the idempotence check and the rewrite cannot drift apart.
 */
const DSH_HOME_GUARD = 'process.env.DSH_HOME || '

/** The home half of `path.join(<home>, '.dsh', ...)`, in every spelling the pinned sources use. */
const HOME_EXPRESSION = String.raw`os\.homedir\(\)|HOME|home|String\(home\s*\|\|\s*['"]{2}\)|process\.env\.USERPROFILE\s*\|\|\s*os\.homedir\(\)`

/**
 * A fresh matcher for one unguarded `<home>/.dsh` join.
 * Group 1 is the home expression, group 2 the quote character.
 * A factory, not a shared constant: the `g` flag keeps `lastIndex` on the object.
 */
export function legacyDshHomePattern() {
  return new RegExp(String.raw`path\.join\(\s*(` + HOME_EXPRESSION + String.raw`)\s*,\s*(['"])\.dsh\2(?=\s*[,\)])`, 'g')
}

/**
 * Rewrite every legacy `<home>/.dsh` join in one module's source to prefer `DSH_HOME`.
 * @param source - the module source handed back by `nextLoad`.
 * @returns the rewritten source; unchanged when the module has no such join.
 */
export function redirectLegacyDshHome(source) {
  return source.replace(legacyDshHomePattern(), (match, home, quote, offset) => {
    // Generated patches ship already guarded; wrapping those again would nest the guard.
    const guardedAt = offset - DSH_HOME_GUARD.length
    if (guardedAt >= 0 && source.startsWith(DSH_HOME_GUARD, guardedAt)) return match
    return `path.join((${DSH_HOME_GUARD}path.join(${home}, ${quote}.dsh${quote}))`
  })
}

let manifest
function patchedManifest() {
  if (manifest === undefined) {
    try { manifest = JSON.parse(readFileSync(join(patchRoot, 'patched-manifest.json'), 'utf8')) }
    catch { manifest = null }
  }
  return manifest
}
/* 校验「生成补丁仍然是按当前源文件做的」。
 *
 * 早先这里对 `source`（即 nextLoad 交回来的内容）算哈希。在 `SURFCORE_COMPONENT_SPLIT=1`
 * 的进程里，nextLoad 对**已经注册过生成的路径**回来的就是生成后的内容，不是源文件——
 * 于是「源文件哈希」永远对不上，报的还是一个看不懂的 SURFCORE_PATCH_DRIFT
 * （found 值实际是生成文件的哈希）。清单里存的是 sourceSha256，所以校验必须读**磁盘上的源文件**，
 * 这才是「源有没有被改过」这个问题的正确答案；生成文件的内容对不对由 outputSha256 管。 */
function assertFreshPatch(relativeFile, source) {
  const built = patchedManifest()
  if (!built) throw new Error(`SURFCORE_PATCH_DRIFT: ${relativeFile} has generated patches but no patched-manifest.json. Run npm run setup:components.`)
  const entry = built.files?.find(item => item.path === relativeFile.replaceAll('\\', '/'))
  if (!entry) throw new Error(`SURFCORE_PATCH_DRIFT: ${relativeFile} is not listed in patched-manifest.json. Run npm run setup:components.`)
  const onDisk = `${join(sourceRoot, entry.path)}`
  let origin
  try { origin = readFileSync(onDisk, 'utf8') }
  catch { origin = source }
  const actual = createHash('sha256').update(origin).digest('hex')
  if (actual !== entry.sourceSha256) {
    throw new Error(`SURFCORE_PATCH_DRIFT: ${relativeFile} changed after the component patches were built (expected ${entry.sourceSha256}, found ${actual}). Run npm run setup:components.`)
  }
}

// Some pinned SurfCore files are checked in with CRLF while these anchors are written
// with LF. Match on a normalized copy and put the original endings back.
function replaceOnce(source, before, after) {
  const crlf = source.includes('\r\n')
  const text = crlf ? source.replaceAll('\r\n', '\n') : source
  if (text.split(before).length !== 2) {
    throw new Error('The pinned SurfCore source no longer matches the local automation safeguards.')
  }
  const replaced = text.replace(before, after)
  return crlf ? replaced.replaceAll('\n', '\r\n') : replaced
}

// A child started as `node --import <this file> <C:\path\entry.mjs>` hands a bare
// Windows path to the sync load hook; nextLoad only accepts URLs.
function loadableUrl(url) {
  if (typeof url !== 'string') return url
  if (/^[a-zA-Z]:[\\/]/.test(url) || url.startsWith('\\\\')) return pathToFileURL(url).href
  return url
}

registerHooks({
  load(url, context, nextLoad) {
    const target = loadableUrl(url)
    const loaded = nextLoad(target, context)
    if (!target.startsWith('file:') || loaded.format !== 'module' || loaded.source == null || !process.env.DSH_HOME) return loaded
    const file = fileURLToPath(target)
    const relativeFile = relative(sourceRoot, file)
    if (!relativeFile || relativeFile.startsWith(`..${sep}`) || relativeFile === '..' || isAbsolute(relativeFile) || relativeFile.split(sep).includes('node_modules')) return loaded
    let source = typeof loaded.source === 'string' ? loaded.source : Buffer.from(loaded.source).toString('utf8')
    let patched = false
    if (process.env.SURFCORE_COMPONENT_SPLIT === '1') {
      const generated = join(patchRoot, relativeFile)
      if (existsSync(generated)) {
        assertFreshPatch(relativeFile, source)
        source = readFileSync(generated, 'utf8')
        patched = true
      } else {
        const rendered = renderPatchedSource(relativeFile, source, { projectRoot })
        if (rendered !== null) { source = rendered; patched = true }
      }
    }
    // A handful of upstream modules use ~/.dsh even when DSH_HOME is set.
    //
    // The home half of that call is spelled five ways across the pinned sources:
    // `os.homedir()`, `HOME`, `home`, `String(home || '')` and
    // `process.env.USERPROFILE || os.homedir()`. Matching only the first three let
    // dsh-health keep auditing `~/.dsh/profiles` and let the embedding runtime point its
    // discovery file at the real user home. The regression test pins all five shapes.
    source = redirectLegacyDshHome(source)
    if (['bili-watch.mjs', 'subtitles.mjs', 'debrief.mjs'].some(name => relativeFile === join('plugins', 'surfcore', 'tools', 'commands', name))) {
      const legacyShotsPath = "path.join((process.env.USERPROFILE || process.env.HOME || '/'), '.dsh', 'shots'"
      if (source.includes(legacyShotsPath)) source = replaceOnce(source, legacyShotsPath, "path.join(process.env.DSH_HOME, 'shots'")
    }
    if (relativeFile === join('plugins', 'surfcore', 'tools', 'commands', 'whale-night.mjs')) {
      source = replaceOnce(source, 'const MAX_WAKES = Math.min(12, Math.max(0, Number(cfg.maxWakesPerDay ?? 12) || 12))', 'const MAX_WAKES = Math.min(12, Math.max(0, Number.isFinite(Number(cfg.maxWakesPerDay ?? 12)) ? Number(cfg.maxWakesPerDay ?? 12) : 12))')
      source = replaceOnce(source, 'const MIN_GAP_MIN = Math.max(0, Number(cfg.minGapMin ?? 20) || 20)', 'const MIN_GAP_MIN = Math.max(0, Number.isFinite(Number(cfg.minGapMin ?? 20)) ? Number(cfg.minGapMin ?? 20) : 20)')
      source = replaceOnce(source, "    fs.mkdirSync(biliState('whale-log.jsonl'),\n      JSON.stringify({ at: new Date().toISOString(), kind, target: null, note }) + '\\n')\n  } catch {}", "    const file = biliState('whale-log.jsonl')\n    fs.mkdirSync(path.dirname(file), { recursive: true })\n    fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), kind, target: null, note }) + '\\n')\n  } catch (error) { console.error('生物钟事件写入失败：' + String(error?.message ?? error)) }")
    }
    if (relativeFile === join('plugins', 'surfcore', 'tools', 'commands', 'selftest.mjs')) {
      source = replaceOnce(source, "const CFG = path.join(DSH, 'bili.config.json')", "const CFG = process.env.SURFCORE_BILI_CONFIG || path.join(DSH, 'surfcore', 'bili.config.json')")
      source = replaceOnce(source, "line(WARN, '依赖体检（deps）', '没跑起来：'", "line(NO, '依赖体检（deps）', '没跑起来或未通过：'")
      source = replaceOnce(source, "['当前角色目录', biliStateDir()]", "['平台状态目录', biliStateDir()]")
      source = replaceOnce(source, "console.log('     插件启动时会自动开一个会话，位置在：')", "console.log('     手动启动 B站生物钟后，可在工作区中查看对应会话。')")
      source = replaceOnce(source, "console.log('  ② 【给她完全权限】')", "console.log('  ② 【检查会话权限】')")
      source = replaceOnce(source, "console.log('     打开那个会话 → 权限设置 → 选「完全访问 / danger-full-access」')", "console.log('     打开对应会话，按实际任务检查权限设置。')")
      source = replaceOnce(source, "console.log('     否则她起来后跑不了命令、发不了评论、写不了日记 ✗')", "console.log('     项目状态与数据位于项目内的 DSH_HOME。')")
      source = replaceOnce(source, "} else {\n  console.log(`══════════ ${bad} 项没通过", "} else {\n  try { fs.unlinkSync(biliState('selftest-passed.json')) } catch (error) { if (error?.code !== 'ENOENT') console.error('旧自检标记无法清除：' + String(error?.message ?? error)) }\n  console.log(`══════════ ${bad} 项没通过")
    }
    if (relativeFile === join('plugins', 'surfcore', 'tools', 'commands', 'deps.mjs')) {
      source = replaceOnce(source, "let dirOk = false\ntry {\n  const d = biliStateDir()\n  fs.mkdirSync(d, { recursive: true })\n  const probe = path.join(d, '.write-probe')\n  fs.writeFileSync(probe, 'ok'); fs.unlinkSync(probe)\n  dirOk = true\n} catch {}", `let dirOk = false
let probeDir = '', probe = ''
try {
  const d = biliStateDir()
  fs.mkdirSync(d, { recursive: true })
  probeDir = fs.mkdtempSync(path.join(d, '.write-probe-'))
  probe = path.join(probeDir, 'probe')
  fs.writeFileSync(probe, 'ok', { flag: 'wx', mode: 0o600 })
  fs.unlinkSync(probe); probe = ''
  fs.rmdirSync(probeDir); probeDir = ''
  dirOk = true
} catch {} finally {
  if (probe) { try { fs.unlinkSync(probe) } catch {} }
  if (probeDir) { try { fs.rmdirSync(probeDir) } catch {} }
}`)
      source = replaceOnce(source, '① winget install ffmpeg  ② 或设环境变量 FFMPEG=路径  ③ 或放进 <仓库>/bin/ 或 ~/.dsh/surfcore/bili/bin/', '将 FFmpeg 放入项目内的 SurfCore 工具 bin 目录或项目状态目录 surfcore/bili/bin。')
    }
    if (relativeFile === join('plugins', 'surfcore', 'tools', 'lib', 'ffmpeg.mjs')) {
      source = replaceOnce(source, '  ① 装一个：winget install ffmpeg   （或 scoop install ffmpeg / brew install ffmpeg）', '  ① 在项目内准备 FFmpeg，放到下方所列目录')
      source = replaceOnce(source, '  ② 用环境变量指定：set FFMPEG=D:\\\\path\\\\to\\\\ffmpeg.exe', '  ② 也可为本项目进程指定已有 FFmpeg 路径')
    }
    if (relativeFile === join('plugins', 'surfcore', 'lib', 'index.js')) {
      if (!patched) {
        // Do not resume queued updates, start Bilibili, or poll for updates at boot.
        source = replaceOnce(source, 'try { resumePendingApply({ stateDir: STATE_DIR, pluginLog }); }',
          "try { if (process.env.SURFCORE_SKIP_AUTOSTART !== '1') resumePendingApply({ stateDir: STATE_DIR, pluginLog }); }")
        source = replaceOnce(source, '  startSchedulerNow();\n\n  // 管理员称呼',
          "  if (process.env.SURFCORE_SKIP_AUTOSTART !== '1') startSchedulerNow();\n\n  // 管理员称呼")
        source = replaceOnce(source, 'enabled: updCfg.enabled !== false && updCfg.checkOnStart !== false,',
          "enabled: process.env.SURFCORE_SKIP_AUTOSTART !== '1' && updCfg.enabled !== false && updCfg.checkOnStart !== false,")
      }
      if (source.includes('cwd: os.homedir(),')) source = renderHostWorkdirSource(source)
      if (!patched) {
        source = replaceOnce(source, '  ensureAdminProjection();',
          "  if (process.env.SURFCORE_SKIP_AUTOSTART !== '1') ensureAdminProjection();")
        source = replaceOnce(source, 'try { petPurpose.start(); }',
          "try { if (process.env.SURFCORE_SKIP_AUTOSTART !== '1') petPurpose.start(); }")
      }
    }
    if (relativeFile === join('src', 'voice-packs.js')) {
      source = source.replace(/^(\s*)push\(path\.join\(os\.homedir\(\), (?:'Documents', )?'surfcore', 'state', 'voice-packs'\)\);/gm,
        (line, indentation) => `${indentation}if (!process.env.DSH_HOME) ${line.trimStart()}`)
    }
    return { ...loaded, source }
  },
})
