// 端点检测：什么时候算开口、什么时候算说完。
//
// 这组测试全部用合成信号，不需要浏览器也不需要麦克风——因为端点检测本身是纯计算。
// 要证明的东西很具体：
//   ① 静音里不该冒出「有人说话」；
//   ② 一句话的起止要落在真实位置附近（偏了就是切字）；
//   ③ 持续底噪不该触发，而底噪里说话要能触发（这两条必须同时成立）；
//   ④ 分块喂和整段喂的结果必须完全一致（差一个样本就会让线上和测试各说各话）。
import test from 'node:test'
import assert from 'node:assert/strict'

import { VAD_DEFAULTS, createVad, sliceByRange } from '../stage-app/src/vad.mjs'

const RATE = 16000

/** 一段静音，带一点底噪（真实麦克风不会是数字零）。 */
function silence(ms, { level = 0 } = {}) {
  const out = new Float32Array(Math.round((RATE * ms) / 1000))
  if (level > 0) {
    // 用确定性的锯齿而不是随机：测试要可复现，换个种子就红的那种测试没用。
    for (let index = 0; index < out.length; index += 1) {
      out[index] = (index % 2 === 0 ? level : -level)
    }
  }
  return out
}

/** 一段「说话」：正弦波，够响。 */
function speech(ms, { level = 0.15, hz = 220 } = {}) {
  const out = new Float32Array(Math.round((RATE * ms) / 1000))
  for (let index = 0; index < out.length; index += 1) {
    out[index] = Math.sin((index / RATE) * 2 * Math.PI * hz) * level
  }
  return out
}

function concat(...parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Float32Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/** 一次喂完，收集所有事件。 */
function feed(signal, options = {}) {
  const vad = createVad({ sampleRate: RATE, ...options })
  return { events: vad.push(signal), vad }
}

test('全静音：等到上限就如实说没人开口，而且只说一次', () => {
  const { events } = feed(silence(10000))
  assert.deepEqual(events.map(event => event.type), ['no-speech'])
  // 一次性判定：继续喂也不该再冒第二个
  const vad = createVad({ sampleRate: RATE })
  const first = vad.push(silence(9000))
  assert.deepEqual(first.map(e => e.type), ['no-speech'])
  assert.deepEqual(vad.push(silence(3000)), [])
})

test('说一句就停：先开口、再收尾，起止落在音段附近', () => {
  // 1s 静音 + 600ms 说话 + 2s 静音
  const signal = concat(silence(1000), speech(600), silence(2000))
  const { events } = feed(signal)
  assert.deepEqual(events.map(event => event.type), ['onset', 'end'])

  const onset = events[0]
  // 确认点回推：开口时间应该在语音真正开始附近（音段从 1000ms 开始）
  assert.ok(Math.abs(onset.atMs - 1000) <= 80, `开口定在 ${onset.atMs}ms，应该接近 1000ms`)

  const end = events[1]
  // 收了余量之后，区间要盖住整段语音（1000~1600ms），但不该拖太远
  assert.ok(end.startMs <= 1000, `起点 ${end.startMs}ms 应该不晚于语音开始`)
  assert.ok(end.endMs >= 1600, `终点 ${end.endMs}ms 应该不早于语音结束`)
  assert.ok(end.endMs <= 1600 + VAD_DEFAULTS.leadPadMs + VAD_DEFAULTS.tailPadMs + 400, `终点 ${end.endMs}ms 拖得太远`)
  // 语音段本身约 600ms
  assert.ok(end.speechMs >= 500 && end.speechMs <= 750, `语音长度 ${end.speechMs}ms 不对`)
})

test('转瞬即逝的响声不算开口（一下爆音、敲键盘）', () => {
  // 只有 20ms 的响声，远不够 3 帧门槛
  const signal = concat(silence(500), speech(20), silence(9000))
  const types = feed(signal).events.map(event => event.type)
  assert.deepEqual(types, ['no-speech'], '单帧瞬态不该被当成说话')
})

test('持续底噪不该触发：安静但不等于是人在说', () => {
  // 0.005 是开了降噪之后一个真实房间的量级（数字静音是 0.0001，那是实验室）。
  const { events, vad } = feed(silence(9000, { level: 0.005 }))
  assert.deepEqual(events.map(e => e.type), ['no-speech'])
  // 底噪被学到了：floor 从绝对下限爬向真实底噪
  assert.ok(vad.state().floor >= 0.004, `底噪没学到（floor=${vad.state().floor.toFixed(4)}）`)
  // 阈值跟着抬到"底噪的 3 倍"这一侧，而不是还贴着绝对下限
  assert.ok(vad.state().threshold >= 0.01, `阈值没跟着抬（${vad.state().threshold.toFixed(4)}）`)
})

test('底噪里说话仍然能触发：阈值封顶，不许抬到人声之上', () => {
  const signal = concat(silence(2000, { level: 0.005 }), speech(600, { level: 0.15 }), silence(2000, { level: 0.005 }))
  const { events, vad } = feed(signal)
  assert.deepEqual(events.map(e => e.type), ['onset', 'end'], `阈值 ${vad.state().threshold.toFixed(4)} 把说话挡掉了`)
})

test('响一点的底噪下，阈值被「底噪 + 上限」封住，不会追着人声跑', () => {
  // 0.03 的底噪已经比初始阈值响，所以永远不会被判成安静帧——
  // 这条测的是上限：阈值必须停在 floor + maxDelta 之内，而不是无穷抬升。
  const vad = createVad({ sampleRate: RATE })
  vad.push(silence(3000, { level: 0.03 }))
  const { floor, threshold } = vad.state()
  assert.ok(threshold <= floor + VAD_DEFAULTS.maxDelta + 1e-6, `阈值 ${threshold.toFixed(4)} 没有封顶`)
})

test('一上来就说：没有安静帧可学，也必须能触发', () => {
  const signal = concat(speech(600), silence(2000))
  const { events } = feed(signal)
  assert.deepEqual(events.map(e => e.type), ['onset', 'end'])
})

test('分块喂和整段喂结果完全一致', () => {
  const signal = concat(silence(700), speech(500), silence(1600))

  const whole = createVad({ sampleRate: RATE })
  const wholeEvents = whole.push(signal)

  // 模拟 worklet：128 采样一块
  const chunked = createVad({ sampleRate: RATE })
  const chunkedEvents = []
  for (let offset = 0; offset < signal.length; offset += 128) {
    chunkedEvents.push(...chunked.push(signal.subarray(offset, Math.min(offset + 128, signal.length))))
  }

  assert.deepEqual(chunkedEvents, wholeEvents, '分块喂出来的事件和整段喂不一致')
  assert.deepEqual(chunked.state(), whole.state())
})

test('一直说下去就没有终点：只能靠手动或上限收', () => {
  const { events } = feed(speech(4000), { noSpeechMs: 2000 })
  assert.deepEqual(events.map(e => e.type), ['onset'], '一直在说，不该自己判结束')
})

test('reset 之后能重新用：第二句话不受第一句影响', () => {
  const vad = createVad({ sampleRate: RATE })
  const first = vad.push(concat(speech(600), silence(1600)))
  assert.deepEqual(first.map(e => e.type), ['onset', 'end'])
  // 不 reset 的话已经判定完毕，不会再有任何反应
  assert.deepEqual(vad.push(concat(speech(600), silence(1600))), [])

  vad.reset()
  const second = vad.push(concat(speech(600), silence(1600)))
  assert.deepEqual(second.map(e => e.type), ['onset', 'end'])
})

test('没有采样率就明确报错，不猜一个默认值', () => {
  assert.throws(() => createVad({}), /采样率/)
  assert.throws(() => createVad({ sampleRate: 0 }), /采样率/)
})

/* ---------------- 切片 ---------------- */

test('切片：按区间取，留了余量，而且不越界', () => {
  const samples = new Float32Array(RATE)  // 1 秒
  const cut = sliceByRange(samples, RATE, { startMs: 200, endMs: 600 })
  assert.equal(cut.startMs, 200)
  assert.equal(cut.endMs, 600)
  assert.equal(cut.samples.length, RATE * 0.4)
})

test('切片：区间超出录音范围时夹紧，不抛也不产出越界视图', () => {
  const samples = new Float32Array(RATE * 0.5)  // 0.5 秒
  const cut = sliceByRange(samples, RATE, { startMs: -500, endMs: 99999 })
  assert.equal(cut.startMs, 0)
  assert.equal(cut.endMs, 500)
  assert.equal(cut.samples.length, samples.length)
})

test('切片：结束早于开始时给出空段，而不是反向', () => {
  const cut = sliceByRange(new Float32Array(RATE), RATE, { startMs: 800, endMs: 200 })
  assert.equal(cut.samples.length, 0)
})
