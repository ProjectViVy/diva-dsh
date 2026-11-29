#!/usr/bin/env node
// 把语音插件的第三条线路接到世界网关上（幂等，可以反复跑）。
//
// 做的事，都在 `.artifacts/dsh-home` 里，不碰代码：
//   1. 建 `voice/packs/voice-dashscope/`，写一份最小 `config.toml`（只有 `[engine].endpoint`）
//      和 `.installed` 标记——语音插件靠它认出「世界网关语音包已接线」。
//   2. 在 `capability-hub/registry.json` 里把 `tts` / `asr` 插槽指向百炼并启用。
//   3. 如果环境里给了 `DASHSCOPE_API_KEY` 且凭据库里还没有这一项，就把它写进去
//      （已有就绝不覆盖），这样「有 key 的人跑一次 setup 就有语音」。
//      没有 key 就只打印一句怎么填——不编、不猜、不写空值。
//
// 为什么包目录要真建出来而不是软链：语音插件读包内 config.toml 时会拒绝符号链接。
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { prepareStateDir, projectHome } from '../plugins/_shared/paths.mjs'

const PORT = 3082
const GATEWAY_ENDPOINT = `http://127.0.0.1:${PORT}/dsh-capability-hub/api`
const PACK_ID = 'voice-dashscope'

const TTS_MODEL = process.env.DSH_TTS_MODEL || 'qwen3-tts-flash'
const TTS_BASE = process.env.DSH_TTS_BASE_URL || 'https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com'
// 识别默认用 3.0：同一段 2 秒官方样例里 3.0 首词正确，3.1 首词错（样本小，足以选默认、不足以定优劣）。
const ASR_MODEL = process.env.DSH_ASR_MODEL || 'qwen-audio-3.0-asr-flash'
const ASR_BASE = process.env.DSH_ASR_BASE_URL || 'https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com'

function writeAtomic(file, body) {
  writeFileSync(`${file}.tmp`, body, { mode: 0o600 })
  renameSync(`${file}.tmp`, file)
}

/**
 * 把一把 key 塞进凭据库的 `refs:` 段。已有同名项就不动——这是我们没资格覆盖的东西。
 *
 * 只处理「`refs:` 下面是 `名字: 值` 的简单映射」这一段：不认识的结构一律放弃并交给人工，
 * 宁可没有自动接线，也不能把别人的凭据文件改坏。
 *
 * @returns `{ wrote: boolean, reason?: string }`
 */
function ensureRef(file, name, value) {
  if (!existsSync(file)) return { wrote: false, reason: '凭据文件还不存在' }
  const text = readFileSync(file, 'utf8')
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(/\r?\n/)
  const refsAt = lines.findIndex(line => /^refs:\s*$/.test(line))
  if (lines.some(line => new RegExp(`^\\s{1,4}${name}\\s*:`).test(line))) return { wrote: false, reason: '已有同名凭据，未覆盖' }
  const entry = `  ${name}: '${value}'`
  if (refsAt < 0) {
    const tail = text.endsWith(eol) ? '' : eol
    writeAtomic(file, `${text}${tail}refs:${eol}${entry}${eol}`)
    return { wrote: true }
  }
  // 插在 refs 段最后一个缩进行之后；段里夹杂复杂结构时也不改它们，只是插在末尾。
  let insertAt = refsAt + 1
  for (let index = refsAt + 1; index < lines.length; index++) {
    const line = lines[index]
    if (line.trim() === '') continue
    if (/^\s/.test(line)) { insertAt = index + 1; continue }
    break
  }
  const next = [...lines.slice(0, insertAt), entry, ...lines.slice(insertAt)]
  writeAtomic(file, next.join(eol))
  return { wrote: true }
}

try {
  const home = projectHome(process.env)

  // 1. 语音包目录
  const packDir = prepareStateDir(join(home, 'voice', 'packs', PACK_ID), '世界网关语音包目录')
  const configFile = join(packDir, 'config.toml')
  const config = [
    '# 世界网关语音包：没有本机进程，合成由宿主的世界网关转发到阿里云百炼。',
    '# 由 scripts/setup-capability-hub.mjs 生成；改端口请改这里后重启宿主。',
    '',
    '[engine]',
    `endpoint = "${GATEWAY_ENDPOINT}"`,
    '',
  ].join('\n')
  if (!existsSync(configFile) || readFileSync(configFile, 'utf8') !== config) writeAtomic(configFile, config)
  const markerFile = join(packDir, '.installed')
  if (!existsSync(markerFile)) writeAtomic(markerFile, `${JSON.stringify({ id: PACK_ID, endpoint: GATEWAY_ENDPOINT, external: true }, null, 2)}\n`)
  console.log(`voice-dashscope: 已接线 → ${GATEWAY_ENDPOINT}`)

  // 2. registry 的 tts 插槽
  const stateDir = prepareStateDir(join(home, 'capability-hub'), '世界网关状态目录')
  const registryFile = join(stateDir, 'registry.json')
  let registry = null
  if (existsSync(registryFile)) {
    try {
      registry = JSON.parse(readFileSync(registryFile, 'utf8'))
    } catch (error) {
      // 读坏了不能覆盖：那是用户手改过的配置，宁可停下让人看。
      throw new Error(`registry.json 不是合法 JSON，先手动修好：${error?.message ?? error}`)
    }
  }
  const slots = registry?.slots && typeof registry.slots === 'object' ? registry.slots : {}
  const current = slots.tts ?? {}
  const next = {
    ...current,
    enabled: true,
    kind: 'dashscope',
    baseURL: String(current.baseURL ?? '').includes('{WorkspaceId}') && process.env.DSH_TTS_BASE_URL ? TTS_BASE : (current.baseURL || TTS_BASE),
    model: process.env.DSH_TTS_MODEL || current.model || TTS_MODEL,
    authRef: current.authRef || 'DASHSCOPE_API_KEY',
    note: current.note ?? '',
  }
  // asr 插槽与 tts 同一把 key、同一个接入点：一起接线，面板里「识别」才有世界网关可选。
  const currentAsr = slots.asr ?? {}
  const nextAsr = {
    ...currentAsr,
    enabled: true,
    kind: 'dashscope',
    baseURL: String(currentAsr.baseURL ?? '').includes('{WorkspaceId}') && process.env.DSH_ASR_BASE_URL ? ASR_BASE : (currentAsr.baseURL || next.baseURL),
    model: process.env.DSH_ASR_MODEL || currentAsr.model || ASR_MODEL,
    authRef: currentAsr.authRef || next.authRef,
    note: currentAsr.note ?? '',
  }
  const before = JSON.stringify(current)
  const beforeAsr = JSON.stringify(currentAsr)
  if (before !== JSON.stringify(next) || beforeAsr !== JSON.stringify(nextAsr) || !registry) {
    writeAtomic(registryFile, `${JSON.stringify({ version: 1, ...(registry ?? {}), slots: { ...slots, tts: next, asr: nextAsr } }, null, 2)}\n`)
  }
  console.log(`capability-hub: tts 插槽已启用（${next.kind} / ${next.model}）`)
  console.log(`capability-hub: asr 插槽已启用（${nextAsr.kind} / ${nextAsr.model}）`)

  // 3. 有 key 就顺手接线（没有同名项才写），让「有 key 的人跑一次 setup 就有语音」
  const credentialsFile = join(home, '.credentials.yaml')
  const envKey = String(process.env.DASHSCOPE_API_KEY ?? '').trim()
  let keyState = { wrote: false, reason: '环境里没有 DASHSCOPE_API_KEY' }
  if (envKey) {
    try { keyState = ensureRef(credentialsFile, next.authRef, envKey) }
    catch (error) { keyState = { wrote: false, reason: `写凭据失败：${error?.message ?? error}` } }
  }
  if (keyState.wrote) console.log(`capability-hub: 凭据 ${next.authRef} 已写入（来自环境变量）`)
  else console.log(`capability-hub: 凭据未写入（${keyState.reason}）`)

  // 4. 剩下的手动步骤
  const placeholder = next.baseURL.includes('{WorkspaceId}')
  const keyed = next.authRef
  console.log('')
  if (keyState.wrote) {
    console.log('下一步：重启宿主（npm run stop && npm start）→ 语音页「总览」应显示「网关已就绪」，点试听应出声。')
  } else {
    console.log('下一步（两件，脚本不替你做）：')
    if (placeholder) console.log(`  1. 把 tts/asr 的 baseURL 改成你自己的工作空间域名：${next.baseURL}`)
    else console.log('  1. baseURL 已设置。')
    console.log(`  2. 填凭据 ${keyed}：面板块 → 世界网关 → 语音合成 → 凭据，或在「语音」页填 key。`)
    console.log('     填完在「语音」页选「世界网关语音包」→ 试听；识别在「识别」页选「世界网关（千问）」。')
  }
  console.log('  重启宿主后新路由才生效：npm run stop && npm start')
  chmodSync(configFile, 0o600)
} catch (error) {
  console.error(`setup-capability-hub: ${error?.message ?? error}`)
  process.exit(1)
}
