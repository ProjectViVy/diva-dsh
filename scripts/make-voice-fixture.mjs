#!/usr/bin/env node
// 造一段「真实人声」的测试音频，给 ASR 验收用。
//
// 为什么不用麦克风录：验收的环境往往没有麦克风（或者不方便开口），
// 而这条链路真正要证明的是「字节能进去、文字能出来」，不是"我嗓门够大"。
// 所以用系统 TTS 造一段中文语音——它是真人声的合成，ASR 认得出，
// 且每次生成的字节完全一样，测试能断言具体内容。
//
// 为什么不把 wav 提交进仓库：二进制进 git 审不了、也说不清是哪个模型合成的。
// 改成用时现造：macOS 自带 say + afconvert，两行命令，几十毫秒。
//
// 用法：
//   node scripts/make-voice-fixture.mjs            # 生成到 .artifacts/fixtures/
//   node scripts/make-voice-fixture.mjs --print    # 只打印路径
// 在别的平台上缺工具时会以退出码 2 结束并说明缺什么，调用方据此 skip 而不是假装通过。

import { execFileSync } from 'node:child_process'
import { mkdirSync, existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { rmSync } from 'node:fs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * 断言用的那句话。
 *
 * 为什么是这句：实测「你好呀，我是汐」的开头单字会被裁掉（识别成「好呀，我是西」），
 * 而「今天天气不错」开头的「今」不会被裁、六个字全对。
 * 测试要断言的是链路通不通，不该被一个已知的裁头现象反复绊倒。
 */
export const FIXTURE_TEXT = '今天天气不错'
export const FIXTURE_FILE = 'asr-hello.wav'

/** 16k 单声道 PCM16：ASR 的规范形态，不依赖它的重采样就能测。 */
const SAMPLE_RATE = 16000

function tool(name) {
  try {
    execFileSync('which', [name], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/**
 * 确保 fixture 存在，返回它的绝对路径。
 * @param {{dir?: string, force?: boolean}} [options]
 * @returns {{ok: true, path: string, created: boolean} | {ok: false, reason: string}}
 */
export function ensureVoiceFixture({ dir = join(ROOT, '.artifacts', 'fixtures'), force = false } = {}) {
  const target = join(dir, FIXTURE_FILE)
  if (!force && existsSync(target) && statSync(target).size > 44) return { ok: true, path: target, created: false }
  // 这两样是 macOS 自带的；缺了就别假装能测。
  if (!tool('say')) return { ok: false, reason: '这台机器没有 say（macOS 的语音合成），造不出人声 fixture' }
  if (!tool('afconvert')) return { ok: false, reason: '这台机器没有 afconvert（macOS 的音频转码），造不出人声 fixture' }

  mkdirSync(dir, { recursive: true })
  const aiff = join(tmpdir(), `voice-fixture-${process.pid}.aiff`)
  try {
    execFileSync('say', ['-o', aiff, FIXTURE_TEXT], { stdio: 'ignore' })
    execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEI16@${SAMPLE_RATE}`, '-c', '1', aiff, target], { stdio: 'ignore' })
  } finally {
    rmSync(aiff, { force: true })
  }
  if (!existsSync(target) || statSync(target).size <= 44) {
    return { ok: false, reason: 'say/afconvert 跑完了但没有产出有效音频' }
  }
  return { ok: true, path: target, created: true }
}

// 当脚本直接跑时：造一次并报告结果。
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = ensureVoiceFixture({ force: process.argv.includes('--force') })
  if (!result.ok) {
    console.error(`造不出 fixture：${result.reason}`)
    process.exit(2)
  }
  if (process.argv.includes('--print')) { console.log(result.path) } else {
    console.log(`${result.created ? '已生成' : '已存在'}：${result.path}（「${FIXTURE_TEXT}」）`)
  }
}
