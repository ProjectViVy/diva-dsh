import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CloudEmbeddingService } from '../plugins/dsh-mempalace/src/store/cloud_embedding.mjs'
import { readEmbeddingSlot } from '../plugins/dsh-mempalace/src/store/capability_slot.mjs'
import { createEmbeddingSource } from '../plugins/dsh-mempalace/src/store/embedding_source.mjs'
import { resolveConfig } from '../plugins/dsh-mempalace/src/config.mjs'

const SLOT = {
  kind: 'dashscope',
  baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/embeddings',
  model: 'text-embedding-v4',
  authRef: 'DASHSCOPE_API_KEY',
}

const fakeResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
})

const vectorOf = (fill, dim = 512) => Array.from({ length: dim }, () => fill)

function tempDir(t) {
  const base = resolve('.artifacts/test-tmp')
  mkdirSync(base, { recursive: true })
  const dir = mkdtempSync(join(base, 'cloud-embedding-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function serviceWith(fetch, overrides = {}) {
  return new CloudEmbeddingService({
    slot: SLOT,
    dim: 512,
    resolveKey: async () => 'k-test',
    fetch,
    now: () => 0,
    sleep: async () => {},
    logger: { warn() {} },
    ...overrides,
  })
}

test('the request carries the model, dimensions and bearer key, and order follows index', async () => {
  const calls = []
  const service = serviceWith(async (url, init) => {
    calls.push({ url, init })
    return fakeResponse({
      data: [
        { index: 1, embedding: vectorOf(0.5) },
        { index: 0, embedding: vectorOf(0.25) },
      ],
    })
  })
  const vectors = await service.embedMany(['第一段', '第二段'])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, SLOT.endpoint)
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.authorization, 'Bearer k-test')
  const body = JSON.parse(calls[0].init.body)
  assert.equal(body.model, 'text-embedding-v4')
  assert.deepEqual(body.input, ['第一段', '第二段'])
  assert.equal(body.dimensions, 512)
  assert.equal(body.encoding_format, 'float')
  assert.ok(Math.abs(vectors[0][0] - 0.25) < 1e-6, 'index 0 必须排在最前')
  assert.ok(Math.abs(vectors[1][0] - 0.5) < 1e-6)
})

test('a rejected key fails closed and the breaker stops further calls until it expires', async () => {
  let clock = 0
  let calls = 0
  const service = serviceWith(async () => {
    calls += 1
    return fakeResponse('invalid api key', 401)
  }, { now: () => clock })

  await assert.rejects(service.embed('x'), error => {
    assert.equal(error.code, 'MEMPALACE_EMBEDDING_AUTH')
    assert.match(error.hint, /DASHSCOPE_API_KEY/)
    return true
  })
  await assert.rejects(service.embed('y'), error => error.code === 'MEMPALACE_EMBEDDING_AUTH')
  assert.equal(calls, 1, '熔断期间不得再发请求')

  clock = 5 * 60_000 + 1
  await assert.rejects(service.embed('z'), error => error.code === 'MEMPALACE_EMBEDDING_AUTH')
  assert.equal(calls, 2, '熔断过期后重新尝试')
})

test('a width that disagrees with the active space is reported with the measured width', async () => {
  const service = serviceWith(async () => fakeResponse({ data: [{ index: 0, embedding: vectorOf(0.1, 384) }] }))
  await assert.rejects(service.embed('x'), error => {
    assert.equal(error.code, 'MEMPALACE_SPACE_MISMATCH')
    assert.match(error.message, /384/)
    assert.match(error.hint, /cloudEmbeddingDim/)
    return true
  })
})

test('dimensions is dropped once when the endpoint rejects it, then the response is accepted', async () => {
  const bodies = []
  const service = serviceWith(async (_url, init) => {
    bodies.push(JSON.parse(init.body))
    if (bodies.length === 1) {
      return fakeResponse('{"error":{"message":"dimensions is not supported for this model"}}', 400)
    }
    return fakeResponse({ data: [{ index: 0, embedding: vectorOf(0.3) }] })
  })
  const vector = await service.embed('x')
  assert.equal(vector.length, 512)
  assert.equal(bodies.length, 2)
  assert.equal(bodies[0].dimensions, 512)
  assert.equal('dimensions' in bodies[1], false)
})

test('a hanging endpoint surfaces as a typed timeout instead of a vector', async () => {
  const service = serviceWith(() => new Promise((_resolve, reject) => {
    setTimeout(() => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), 5)
  }), { timeoutMs: 10 })
  await assert.rejects(service.embed('x'), error => {
    assert.equal(error.code, 'MEMPALACE_EMBEDDING_TIMEOUT')
    return true
  })
})

test('a missing key never reaches the network', async () => {
  let calls = 0
  const service = serviceWith(async () => {
    calls += 1
    return fakeResponse({ data: [] })
  }, { resolveKey: async () => null })
  await assert.rejects(service.embed('x'), error => {
    assert.equal(error.code, 'MEMPALACE_EMBEDDING_AUTH')
    return true
  })
  assert.equal(calls, 0)
  assert.equal(service.status().keyConfigured, false)
})

test('probe reports the measured width and leaves the store untouched', async () => {
  const service = serviceWith(async () => fakeResponse({ data: [{ index: 0, embedding: vectorOf(0.2) }] }))
  const probe = await service.probe()
  assert.equal(probe.ok, true)
  assert.equal(probe.expectedDim, 512)
  assert.equal(probe.measuredDim, 512)
  assert.equal(probe.endpoint, SLOT.endpoint)
  assert.equal(typeof probe.latencyMs, 'number')
})

test('the slot reader turns every unusable gateway state into an actionable error', t => {
  const home = tempDir(t)
  const registry = (slot) => {
    mkdirSync(join(home, 'capability-hub'), { recursive: true })
    writeFileSync(join(home, 'capability-hub', 'registry.json'), JSON.stringify({ version: 1, slots: { embedding: slot } }))
  }

  assert.equal(readEmbeddingSlot({ home }).error.code, 'MEMPALACE_SLOT_MISSING')

  registry({ ...SLOT, enabled: false })
  const disabled = readEmbeddingSlot({ home })
  assert.equal(disabled.error.code, 'MEMPALACE_SLOT_DISABLED')
  assert.equal(disabled.partial.model, 'text-embedding-v4', '被拒绝时仍保留模型名，空间命名才稳定')

  registry({ ...SLOT, enabled: true, baseURL: 'https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com' })
  assert.equal(readEmbeddingSlot({ home }).error.code, 'MEMPALACE_SLOT_PLACEHOLDER')

  registry({ ...SLOT, enabled: true, kind: 'minimax' })
  assert.equal(readEmbeddingSlot({ home }).error.code, 'MEMPALACE_SLOT_KIND_UNSUPPORTED')

  registry({ ...SLOT, enabled: true, baseURL: 'http://insecure.example.com' })
  assert.equal(readEmbeddingSlot({ home }).error.code, 'MEMPALACE_SLOT_INVALID')

  registry({ ...SLOT, enabled: true, model: '' })
  assert.equal(readEmbeddingSlot({ home }).error.code, 'MEMPALACE_SLOT_INVALID')

  registry({ ...SLOT, enabled: true })
  const ok = readEmbeddingSlot({ home })
  assert.equal(ok.ok, true)
  assert.equal(ok.slot.endpoint, `${SLOT.baseURL}/embeddings`)
  assert.equal(ok.slot.authRef, 'DASHSCOPE_API_KEY')
})

test('an outage arms the breaker, a configuration mistake does not', async t => {
  // Docblock: "A five-minute circuit breaker keeps one outage from paying the network cost on
  // every write". It only covered auth/network/timeout paths — 429 and the generic HTTP branch
  // threw bare errors, so `degradedUntil` stayed 0 and every write hit the network again.
  //
  // And the opposite risk: a 400/404 never fixes itself, so arming the breaker there would
  // make the user wait five minutes after correcting the setting.
  const slot = { kind: 'embedding', baseURL: 'https://x/v1', endpoint: '/embeddings', model: 'm', authRef: 'K' }
  const countRequests = async status => {
    let hits = 0
    const service = new CloudEmbeddingService({
      slot, dim: 8, resolveKey: async () => 'k', logger: { warn() {} }, sleep: async () => {},
      fetch: async () => { hits += 1; return { ok: false, status, text: async () => 'err' } },
    })
    await assert.rejects(service.embed('a'))
    const afterFirst = hits
    await assert.rejects(service.embed('b'))
    return hits - afterFirst
  }

  assert.equal(await countRequests(503), 0, '5xx 应熔断，第二次不该再打网络')
  assert.equal(await countRequests(429), 0, '429 应熔断')
  assert.equal(await countRequests(400), 1, '400 是配置错误，不该熔断')
  assert.equal(await countRequests(404), 1, '404 是配置错误（模型名），不该熔断')
})

test('the documented cloud config keys each change behaviour', async t => {
  // README names cloudEmbeddingDim / cloudEmbeddingTimeoutMs / cloudEmbeddingBatch. A key that
  // is read but never used is a lie, so assert the behaviour each one is supposed to cause.
  const slot = { kind: 'embedding', baseURL: 'https://x/v1', endpoint: '/embeddings', model: 'm', authRef: 'K' }
  const calls = []
  const makeWith = (dim, batchSize) => new CloudEmbeddingService({
    slot, dim, batchSize, resolveKey: async () => 'k', logger: { warn() {} },
    fetch: async (url, init) => {
      const body = JSON.parse(init.body)
      calls.push(body)
      return { ok: true, status: 200, json: async () => ({ data: body.input.map((_, index) => ({ index, embedding: new Array(dim).fill(0.1) })) }) }
    },
  })

  // batchSize splits the inputs across requests
  const batched = makeWith(8, 4)
  const vectors = await batched.embedMany(Array.from({ length: 16 }, (_, index) => `t${index}`))
  assert.equal(calls.length, 4, '16 条 / 每批 4 → 4 次请求')
  assert.deepEqual(calls.map(body => body.input.length), [4, 4, 4, 4])
  assert.equal(vectors.length, 16)

  // dim is both requested and enforced
  assert.equal(vectors[0].length, 8)
  const wrong = new CloudEmbeddingService({
    slot, dim: 12, resolveKey: async () => 'k', logger: { warn() {} },
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ data: [{ index: 0, embedding: new Array(8).fill(0.1) }] }) }),
  })
  await assert.rejects(wrong.embed('x'), error => {
    assert.equal(error.code, 'MEMPALACE_SPACE_MISMATCH')
    return true
  })

  // timeoutMs bounds each request (the retry adds a fixed 400ms backoff, so allow for it)
  const slow = new CloudEmbeddingService({
    slot, dim: 8, timeoutMs: 120, resolveKey: async () => 'k', logger: { warn() {} }, sleep: async () => {},
    fetch: async (url, init) => new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    }),
  })
  const started = Date.now()
  await assert.rejects(slow.embed('x'), error => {
    assert.equal(error.code, 'MEMPALACE_EMBEDDING_TIMEOUT')
    return true
  })
  assert.ok(Date.now() - started < 800, `超时应有界，实际 ${Date.now() - started}ms`)
})

test('a missing capability slot degrades loudly instead of faking vectors', async t => {
  // `createBrokenCloudSource` had 0% coverage: the branch taken when the world-gateway
  // embedding slot is absent or invalid. It is the first thing a cloud user hits, and the
  // failure mode that matters is fabricating a zero vector (which would silently poison
  // similarity) or throwing at construction (which would break plugin startup).
  const dir = mkdtempSync(join(resolve('.artifacts/test-tmp'), 'mempalace-slot-'))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const config = resolveConfig({ embeddingSource: 'cloud' }, {})
  const warnings = []
  const source = createEmbeddingSource({ config, home: dir, logger: { warn: message => warnings.push(String(message)) } })

  assert.equal(source.source, 'cloud')
  assert.ok(warnings.length > 0, '构造时就应留下可诊断的告警')

  const status = source.status()
  assert.equal(status.embedding, 'error')
  assert.equal(status.degraded, true)
  assert.equal(status.errorCode, 'MEMPALACE_SLOT_MISSING')
  assert.match(String(status.hint), /向量化/, 'hint 要指向具体动作')

  await assert.rejects(source.embed('x'), error => {
    assert.equal(error.code, 'MEMPALACE_SLOT_MISSING')
    return true
  })
  await assert.rejects(source.embedIfReady('x'), error => {
    assert.equal(error.code, 'MEMPALACE_SLOT_MISSING')
    return true
  })

  const warm = await source.warmModels()
  assert.equal(warm.embedding, 'error')
  assert.ok(warm.errors.length > 0)
  const probe = await source.probe()
  assert.equal(probe.ok, false)
  assert.equal(probe.code, 'MEMPALACE_SLOT_MISSING')
  assert.equal(probe.measuredDim, null, '没测到宽度就不该编一个')
})

test('a slow cloud embedder does not block a save', { skip: !existsSync(resolve('plugins/dsh-mempalace/node_modules/better-sqlite3')) && 'native dependencies are not installed' }, async t => {
  // Round 27 made local saves non-blocking. The cloud source wires `embedIfReady` straight
  // to `embed`, which awaits the network — so verify the store-level grace period covers it
  // too, rather than assuming the local fix generalised.
  const { MemoryStore } = await import('../plugins/dsh-mempalace/src/store/memory_store.mjs')
  const dir = mkdtempSync(join(resolve('.artifacts/test-tmp'), 'mempalace-cloudslow-'))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const slow = async () => {
    await new Promise(resolve => setTimeout(resolve, 1200))
    const vector = new Float32Array(512)
    vector[0] = 1
    return vector
  }
  const store = new MemoryStore({
    memoryDir: dir,
    embed: slow,
    space: { source: 'cloud', kind: 'embedding', model: 'cloud-m', dim: 512 },
    logger: { warn() {} },
  })
  await store.open()
  t.after(() => { try { store.close() } catch { /* already closed */ } })

  const started = Date.now()
  const stored = await store.store({ content: '云端慢接口下的写入', project: 'qq', topic: 'x', timestamp: '2026-11-01T00:00:00.000Z' })
  const waited = Date.now() - started
  assert.ok(waited < 900, `宽限期应让云端路径也不阻塞，实际 ${waited}ms`)
  assert.equal(store.db.prepare('SELECT embedded FROM memories WHERE id = ?').get(stored.id).embedded, 0)
  assert.equal(store.db.prepare("SELECT COUNT(*) AS cnt FROM memories WHERE content = '云端慢接口下的写入'").get().cnt, 1)
})

test('the healthy cloud source wires status, embed, warmup and probe together', async t => {
  // `createCloudSource` with a valid slot had 0% coverage — the path every cloud user is on
  // when things work. Check the wiring end to end with an injected fetch.
  const dir = mkdtempSync(join(resolve('.artifacts/test-tmp'), 'mempalace-cloudok-'))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  mkdirSync(join(dir, 'capability-hub'), { recursive: true })
  writeFileSync(join(dir, 'capability-hub', 'registry.json'), JSON.stringify({
    slots: {
      embedding: {
        enabled: true, kind: 'siliconflow', baseURL: 'https://api.example.com/v1',
        model: 'text-embedding-3-small', authRef: 'TEST_KEY',
      },
    },
  }))

  let requests = 0
  const fakeFetch = async (url, init) => {
    requests += 1
    const body = JSON.parse(init.body)
    const dim = body.dimensions ?? 512
    return { ok: true, status: 200, json: async () => ({ data: body.input.map((_, index) => ({ index, embedding: new Array(dim).fill(0.1) })) }) }
  }
  const config = resolveConfig({ embeddingSource: 'cloud', cloudEmbeddingDim: 512 }, {})
  const source = createEmbeddingSource({
    config, home: dir, logger: { warn() {} }, resolveKey: async () => 'k', fetch: fakeFetch,
  })

  assert.equal(source.source, 'cloud')
  assert.equal(source.model, 'text-embedding-3-small')
  assert.equal(source.dim, 512)
  assert.notEqual(source.status().embedding, 'error')

  const vector = await source.embed('hello world')
  assert.ok(vector instanceof Float32Array)
  assert.equal(vector.length, 512)

  const warm = await source.warmModels()
  assert.equal(warm.embedding, 'ready', 'probe 成功时预热应报 ready')
  assert.deepEqual(warm.errors, [])

  const probe = await source.probe()
  assert.equal(probe.ok, true)
  assert.equal(probe.measuredDim, 512, 'probe 要报告实测宽度')
  assert.equal(typeof probe.latencyMs, 'number')
  assert.ok(requests >= 3, `embed + warmup + probe 至少三次请求，实际 ${requests}`)
})

test('network and timeout failures arm the breaker, 4xx does not', async t => {
  // Round 75: the network and timeout branches built their error directly instead of going
  // through #fail(), so `degradedUntil` was never set — an unreachable endpoint was retried on
  // every call, forever, while 429/5xx armed the breaker correctly.
  const armedFor = async fetchImpl => {
    const service = serviceWith(fetchImpl, { degradeMs: 60_000 })
    try { await service.embed(['x']) } catch { /* expected */ }
    return Number(service.degradedUntil ?? 0) > 0
  }
  assert.equal(await armedFor(async () => ({ ok: false, status: 429, text: async () => 'rate' })), true, '429 应熔断')
  assert.equal(await armedFor(async () => ({ ok: false, status: 503, text: async () => 'down' })), true, '5xx 应熔断')
  assert.equal(await armedFor(async () => { throw new TypeError('fetch failed') }), true, '网络失败应熔断')
  assert.equal(await armedFor(async () => ({ ok: false, status: 400, text: async () => 'bad' })), false, '4xx 不该熔断')

  // The codes themselves must still be right after the change.
  const codeFor = async fetchImpl => {
    const service = serviceWith(fetchImpl)
    try { await service.embed(['x']); return '(none)' } catch (error) { return error.code }
  }
  assert.equal(await codeFor(async () => { throw new TypeError('fetch failed') }), 'MEMPALACE_EMBEDDING_NETWORK')
  assert.equal(await codeFor(async () => ({ ok: false, status: 400, text: async () => 'bad' })), 'MEMPALACE_EMBEDDING_HTTP')
})
