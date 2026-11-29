// 舞台的「听」接线：WAV 编码、录音信箱，以及真进程里的两个路由。
//
// 这组测试盯的是**录进来这段最容易假绿的地方**：
//   ① 编码出去的东西必须能被解码器原样读回来（写错头字节时，"时长对"也可能是错的）；
//   ② 信箱是替换语义而不是排队（连录两段，旧的不能留到下一轮）；
//   ③ /api/hear 交上来的字节取回来必须逐字节相同，没页面时不许假装收到。
//
// 识别质量不在这里测：那要真模型，属于 tap-check 与手验的范围。
// 这里只钉死「页面到舞台」这一段的可靠性——它坏了，后面多准都没意义。
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { encodeWav, envelope, parseWav, wavDurationMs } from '../stage-app/src/wav.mjs'
import { HEAR_TTL_MS, createHearMailbox } from '../stage-app/src/hear-mailbox.mjs'

/** 造一段正弦波：比全零更能暴露"写对了采样却没有内容"的错误。 */
function tone({ sampleRate = 48000, seconds = 0.5, hz = 220, amplitude = 0.5 } = {}) {
  const samples = new Float32Array(Math.round(sampleRate * seconds))
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = Math.sin((index / sampleRate) * 2 * Math.PI * hz) * amplitude
  }
  return { samples, sampleRate }
}

/* ---------------- encodeWav ---------------- */

test('编码出去的字节能被解码器原样读回：采样率、声道、时长都对', () => {
  const { samples, sampleRate } = tone({ sampleRate: 48000, seconds: 1.5 })
  const wav = encodeWav({ samples, sampleRate })
  const info = parseWav(wav)
  assert.equal(info.sampleRate, 48000)
  assert.equal(info.channels, 1)
  assert.equal(info.bitsPerSample, 16)
  assert.equal(info.dataOffset, 44)
  assert.equal(info.dataOffset + info.dataBytes, wav.length)
  assert.equal(wavDurationMs(wav), 1500)
  // 逐采样对回去：头写对了但数据错位，时长一样会对。
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  for (const index of [0, 1, 100, 1000, samples.length - 1]) {
    const expected = Math.round(samples[index] * 32767)
    assert.equal(view.getInt16(44 + index * 2, true), expected, `第 ${index} 个采样不对`)
  }
})

test('超范围的采样硬截断，不做归一化', () => {
  const wav = encodeWav({ samples: [2, -2, 0.5], sampleRate: 8000 })
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  assert.equal(view.getInt16(44, true), 32767)
  // 负半轴到 32768：PCM16 是不对称的，写错了会破音。
  assert.equal(view.getInt16(46, true), -32768)
  assert.equal(view.getInt16(48, true), Math.round(0.5 * 32767))
})

test('全静音的编码结果，包络必须是全零而不是把底噪放大', () => {
  const wav = encodeWav({ samples: new Float32Array(4800), sampleRate: 48000 })
  const { frames } = envelope(wav)
  assert.ok(frames.length > 0)
  assert.deepEqual([...new Set(frames)], [0])
})

test('空采样写出合法的空 WAV，不抛也不产出垃圾', () => {
  const wav = encodeWav({ samples: [], sampleRate: 16000 })
  assert.equal(wav.length, 44)
  // 空 data 块本身是合法的，但 parseWav 按契约会拒绝——这里只确认头没写坏。
  assert.throws(() => parseWav(wav), /没有数据/)
})

test('多声道按交错写，声道数如实记在头里', () => {
  // 左右声道交替：+0.5 / -0.5
  const wav = encodeWav({ samples: [0.5, -0.5, 0.5, -0.5], sampleRate: 8000, channels: 2 })
  const info = parseWav(wav)
  assert.equal(info.channels, 2)
  assert.equal(info.dataBytes, 8)
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  assert.equal(view.getInt16(44, true), Math.round(0.5 * 32767))
  assert.equal(view.getInt16(46, true), -16384)
})

test('采样率不合法时明确报错，不写一个坏文件出去', () => {
  assert.throws(() => encodeWav({ samples: [0], sampleRate: 0 }), /采样率无效/)
  assert.throws(() => encodeWav({ samples: [0], sampleRate: 8000, channels: 0 }), /声道数无效/)
  assert.throws(() => encodeWav({}), /需要采样数据/)
})

/* ---------------- hear 信箱 ---------------- */

const record = (id) => ({ hearId: id, audio: Buffer.from([1, 2, 3]), audioUrl: `/api/audio/${id}.wav`, durationMs: 900, sampleRate: 48000 })

/** 造一个信箱；容量默认走真实值，测试要验边界时显式传。 */
const hearFixture = (options = {}) => ({ box: createHearMailbox(options) })

test('录音信箱：先进先出，说了两句就听到两句', async t => {
  // 这一条和"说话"的语义**故意不同**：说话是新的顶掉旧的（插话是错的），
  // 听是排队（丢掉用户已经说出口的一句话，是根本没听见）。
  const { box } = hearFixture()
  box.put(record('a'))
  box.put(record('b'))
  assert.equal((await box.take()).hearId, 'a', '最旧的先被听见')
  assert.equal((await box.take()).hearId, 'b')
  assert.equal((await box.take()).type, 'idle', '取完就没了')
})

test('录音信箱：满了丢最旧的，并且告诉对面漏了几条', async t => {
  const { box } = hearFixture({ capacity: 2 })
  box.put(record('a'))
  box.put(record('b'))
  box.put(record('c'))
  const first = await box.take()
  assert.equal(first.hearId, 'b', '容量 2 时最旧的 a 该被挤掉')
  assert.equal(first.dropped, 1, '漏了一条必须报出来，不能让它以为一切正常')
  const second = await box.take()
  assert.equal(second.hearId, 'c')
  assert.equal(second.dropped, undefined, '报过之后不该一直重复报')
})

test('录音信箱：state 报出攒了几条', t => {
  const { box } = hearFixture()
  assert.equal(box.state().queued, 0)
  box.put(record('a'))
  box.put(record('b'))
  assert.equal(box.state().queued, 2)
  assert.equal(box.state().hearing, true)
})

test('录音信箱：录音不进 payload，只给地址和元数据', async () => {
  const box = createHearMailbox()
  const payload = box.put(record('c'))
  assert.equal(payload.audio, undefined)
  assert.equal(payload.audioUrl, '/api/audio/c.wav')
  assert.equal(payload.sampleRate, 48000)
  assert.equal(payload.durationMs, 900)
})

test('录音信箱：有人等的时候立刻交出去，而且不会留在槽里', async () => {
  const box = createHearMailbox()
  const waiting = box.take({ waitMs: 5000 })
  box.put(record('d'))
  const taken = await waiting
  assert.equal(taken.hearId, 'd')
  assert.equal((await box.take({ waitMs: 0 })).type, 'idle')
})

test('录音信箱：超时就如实说没人说话，不是报错', async () => {
  const box = createHearMailbox()
  const taken = await box.take({ waitMs: 30 })
  assert.equal(taken.type, 'idle')
})

test('录音信箱：过期就扔掉，别一直攥着别人的声音', async () => {
  let clock = 1000
  const box = createHearMailbox({ now: () => clock })
  box.put(record('e'))
  clock += HEAR_TTL_MS + 1
  assert.equal((await box.take({ waitMs: 0 })).type, 'idle')
  assert.equal(box.state().hearing, false)
})

test('录音信箱：clear 之后等的人立刻拿到 idle', async () => {
  const box = createHearMailbox()
  const waiting = box.take({ waitMs: 5000 })
  box.clear()
  assert.equal((await waiting).type, 'idle')
})

test('录音信箱：没有 hearId 或没有音频就拒绝放进槽', () => {
  const box = createHearMailbox()
  assert.throws(() => box.put({ audio: Buffer.from([1]) }), /hearId/)
  assert.throws(() => box.put({ hearId: 'x' }), /音频/)
  assert.throws(() => box.put({ hearId: 'x', audio: Buffer.alloc(0) }), /音频/)
})

/* ---------------- 真进程里的路由 ---------------- */

async function startStage(t) {
  const base = resolve('.artifacts/test-tmp'); mkdirSync(base, { recursive: true })
  const home = mkdtempSync(join(base, 'stage-hear-')); t.after(() => rmSync(home, { recursive: true, force: true }))
  const profiles = join(home, 'profiles'); mkdirSync(profiles, { recursive: true })
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child = spawn(process.execPath, ['stage-app/server.mjs'], {
    cwd: resolve('.'),
    env: { ...process.env, DSH_HOME: home, STAGE_PORT: String(port), STAGE_PROFILES: profiles, STAGE_MODELS: resolve('.artifacts/dsh-home/live2d/models') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  child.stdout.on('data', (chunk) => { log += chunk })
  child.stderr.on('data', (chunk) => { log += chunk })
  t.after(() => { try { child.kill('SIGKILL') } catch { /* 已经退了 */ } })
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    if (log.includes('角色舞台已启动')) break
    if (child.exitCode !== null) throw new Error(`舞台没起来：${log}`)
    await new Promise(done => setTimeout(done, 100))
  }
  if (!log.includes('角色舞台已启动')) throw new Error(`舞台启动超时：${log}`)
  const token = readFileSync(join(home, 'live2d', 'stage-token'), 'utf8').trim()
  return { base: `http://127.0.0.1:${port}`, token }
}

const api = async (stage, path, init = {}) => {
  const url = new URL(path, stage.base)
  url.searchParams.set('token', stage.token)
  return fetch(url, { ...init, headers: { 'x-stage-token': stage.token, ...init.headers } })
}

/** 假装页面打开了一次：舞台靠这条长轮询判断「有没有人在看」。 */
const markAlive = (stage) => api(stage, '/api/pending?wait=0&vis=visible').then(response => response.json())

test('舞台：没打开页面时录音要被拒绝，而不是假装收到', async (t) => {
  const stage = await startStage(t)
  const wav = encodeWav(tone({ sampleRate: 16000, seconds: 0.3 }))
  const response = await api(stage, '/api/hear', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wav })
  assert.equal(response.status, 409)
  assert.equal((await response.json()).code, 'NO_STAGE')
})

test('舞台：录音交上去、宿主取回来，字节逐字节相同', async (t) => {
  const stage = await startStage(t)
  await markAlive(stage)
  const wav = Buffer.from(encodeWav(tone({ sampleRate: 48000, seconds: 0.4 })))

  const posted = await api(stage, '/api/hear', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wav })
  assert.equal(posted.status, 200)
  const detail = await posted.json()
  assert.equal(detail.ok, true)
  assert.equal(detail.sampleRate, 48000)
  assert.equal(detail.durationMs, 400)
  assert.match(detail.hearId, /^[a-f0-9]{16}$/)

  // 宿主侧的长轮询拿到同一条
  const pending = await (await api(stage, '/api/hear/pending?wait=0')).json()
  assert.equal(pending.type, 'hear')
  assert.equal(pending.hearId, detail.hearId)

  // 按地址取字节，必须一模一样——差一个字节就等于录坏了。
  const fetched = Buffer.from(await (await fetch(new URL(detail.audioUrl, stage.base))).arrayBuffer())
  assert.deepEqual(fetched, wav)
})

test('舞台：空请求体和非 WAV 各自报清楚的错', async (t) => {
  const stage = await startStage(t)
  await markAlive(stage)

  const empty = await api(stage, '/api/hear', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: Buffer.alloc(0) })
  assert.equal(empty.status, 400)
  assert.equal((await empty.json()).code, 'NO_AUDIO')

  const garbage = await api(stage, '/api/hear', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: Buffer.from('这不是 wav'.repeat(20)) })
  assert.equal(garbage.status, 400)
  const detail = await garbage.json()
  assert.equal(detail.code, 'BAD_AUDIO')
  assert.match(detail.error, /WAV/)
})

test('舞台：超过 8MiB 的录音被拒，且回的是 413 而不是把连接掐断', async (t) => {
  const stage = await startStage(t)
  await markAlive(stage)
  // 比上限多 1 字节：验证的是上限本身，不是"特别大"。
  const oversized = Buffer.alloc(8 * 1024 * 1024 + 1)
  const response = await api(stage, '/api/hear', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: oversized })
  assert.equal(response.status, 413)
  assert.equal((await response.json()).code, 'AUDIO_TOO_LARGE')
})

test('舞台：按下停止后，还没取走的录音被清掉', async (t) => {
  const stage = await startStage(t)
  await markAlive(stage)
  const wav = encodeWav(tone({ sampleRate: 16000, seconds: 0.3 }))
  await api(stage, '/api/hear', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wav })
  assert.equal((await (await api(stage, '/api/state')).json()).hear.hearing, true)

  await api(stage, '/api/stop', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  const state = await (await api(stage, '/api/state')).json()
  assert.equal(state.hear.hearing, false)
  assert.equal((await (await api(stage, '/api/hear/pending?wait=0')).json()).type, 'idle')
})

test('舞台：没人在录时，长轮询等满窗口后返回 idle', async (t) => {
  const stage = await startStage(t)
  await markAlive(stage)
  const started = Date.now()
  const payload = await (await api(stage, '/api/hear/pending?wait=250')).json()
  assert.equal(payload.type, 'idle')
  assert.ok(Date.now() - started >= 200, '应该真的等过，而不是立刻返回')
})
