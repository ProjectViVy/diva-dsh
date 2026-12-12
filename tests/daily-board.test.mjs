/**
 * 工作看板宿主半边：每目标一块看板（`$DSH_HOME/daily/boards/<goalId>.json`）。
 *
 * 这一层的失败方式很安静：看板文件坏了却返回空四列，用户下一次编辑就把好数据覆盖掉。
 * 所以这里先钉三件事：种子与四列顺序、整板 CAS 保存、坏文件明确报错不冒充空。
 * 路由部分只打 handler，不起真服务器（写法照 `tests/daily-today.test.mjs`）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import {
  BOARD_ID, COLUMN_KINDS, DEFAULT_COLUMNS, MAX_CARDS, MAX_COLUMNS,
  normalizeColumns, readBoard, saveBoard, seedColumns,
} from '../plugins/dsh-daily/board.js'

const API = '/dsh-daily/api'
const GOAL = 'goal_test'

/** 一个干净的 DSH_HOME。 */
function scene() {
  const root = mkdtempSync(join(tmpdir(), 'daily-board-'))
  return root
}

function withScene(run) {
  const root = scene()
  try {
    return run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

let cardSeq = 0

function card(title, note = '', id = 'card_t' + (++cardSeq)) {
  return { id, title, note }
}

/** 默认四列 + 一张卡，够断言「保存/读回」用。 */
function sampleColumns() {
  const columns = seedColumns()
  columns[0].cards.push(card('先做第一件事', '这一条写备注'))
  return columns
}

/* ── 域：种子与校验 ─────────────────────────────────────────────────────── */

test('种子看板：四列顺序固定，id/标题/kind 稳定，卡片为空且每次都是新数组', () => {
  assert.deepEqual(DEFAULT_COLUMNS.map((column) => column.title), ['待办', '进行中', '持久化', '已完成'])
  assert.deepEqual(DEFAULT_COLUMNS.map((column) => column.id), ['col_todo', 'col_doing', 'col_persistent', 'col_done'])
  assert.deepEqual(DEFAULT_COLUMNS.map((column) => column.kind), ['todo', 'doing', 'persistent', 'done'])
  const first = seedColumns()
  const second = seedColumns()
  assert.deepEqual(first, second)
  first[0].cards.push(card('x'))
  assert.deepEqual(second[0].cards, [], '两次种子不能共享卡片数组')
  assert.ok(COLUMN_KINDS.includes('custom'))
})

test('校验：合法看板原样通过，未知字段被剥掉，返回值是新对象', () => {
  const expected = sampleColumns()
  const input = JSON.parse(JSON.stringify(expected))
  input[0].extra = '宿主不认识的列字段'
  input[0].cards[0].extra = '宿主不认识的卡字段'
  const checked = normalizeColumns(input)
  assert.equal(checked.ok, true)
  assert.notEqual(checked.columns, input)
  assert.notEqual(checked.columns[0], input[0])
  assert.equal('extra' in checked.columns[0], false)
  assert.equal('extra' in checked.columns[0].cards[0], false)
  assert.deepEqual(checked.columns, expected)
})

test('校验：坏列、坏卡、重复 id、超限逐条拒绝，不就地改输入', () => {
  const bad = [
    ['不是数组', 'nope'],
    ['空数组', []],
    ['超过 12 列', Array.from({ length: MAX_COLUMNS + 1 }, (_, index) => ({ id: 'col_' + index, title: '列' + index, kind: 'custom', cards: [] }))],
    ['列 id 不合法', [{ ...seedColumns()[0], id: 'todo' }]],
    ['列 id 重复', [seedColumns()[0], { ...seedColumns()[1], id: 'col_todo' }]],
    ['列标题为空', [{ ...seedColumns()[0], title: '  ' }]],
    ['列标题超长', [{ ...seedColumns()[0], title: '字'.repeat(41) }]],
    ['kind 不认识', [{ ...seedColumns()[0], kind: 'other' }]],
    ['cards 不是数组', [{ ...seedColumns()[0], cards: null }]],
    ['卡 id 不合法', [{ ...seedColumns()[0], cards: [{ id: 'x', title: '卡', note: '' }] }]],
    ['卡 id 重复', [{ ...seedColumns()[0], cards: [card('a', '', 'card_same'), card('b', '', 'card_same')] }]],
    ['卡标题为空', [{ ...seedColumns()[0], cards: [{ id: 'card_a', title: ' ', note: '' }] }]],
    ['卡标题超长', [{ ...seedColumns()[0], cards: [{ id: 'card_a', title: '字'.repeat(201), note: '' }] }]],
    ['备注超长', [{ ...seedColumns()[0], cards: [{ id: 'card_a', title: '卡', note: '字'.repeat(1001) }] }]],
    ['卡总数超限', [
      { ...seedColumns()[0], cards: Array.from({ length: MAX_CARDS + 1 }, (_, index) => ({ id: 'card_' + index, title: '卡' + index, note: '' })) },
      seedColumns()[1], seedColumns()[2], seedColumns()[3],
    ]],
  ]
  for (const [label, value] of bad) {
    const checked = normalizeColumns(value)
    assert.equal(checked.ok, false, label + ' 应该被拒')
    assert.equal(checked.code, 'invalid_input', label + ' 的错误码')
  }
  /* 坏输入不能把它自己改成合法形状再返回。 */
  const input = [{ ...seedColumns()[0], extra: 1 }]
  normalizeColumns(input)
  assert.equal(input[0].extra, 1)
})

test('校验：12 列与 200 张卡是边界内，不误杀', () => {
  const columns = Array.from({ length: MAX_COLUMNS }, (_, index) => ({
    id: 'col_' + index, title: '列' + index, kind: 'custom', cards: [],
  }))
  columns[0].cards = Array.from({ length: MAX_CARDS }, (_, index) => ({ id: 'card_' + index, title: '卡' + index, note: '' }))
  const checked = normalizeColumns(columns)
  assert.equal(checked.ok, true)
  assert.equal(checked.columns.length, MAX_COLUMNS)
  assert.equal(checked.columns[0].cards.length, MAX_CARDS)
})

/* ── 域：保存与读取 ─────────────────────────────────────────────────────── */

test('读取：没有文件时给种子，version=0、persisted=false，且不落盘', () => {
  return withScene(async (root) => {
    assert.match(GOAL, BOARD_ID)
    const read = await readBoard(root, GOAL)
    assert.equal(read.ok, true)
    assert.equal(read.persisted, false)
    assert.equal(read.board.version, 0)
    assert.equal(read.board.updatedAt, '')
    assert.deepEqual(read.board.columns, seedColumns())
    assert.equal(existsSync(join(root, 'daily', 'boards', GOAL + '.json')), false)
  })
})

test('读取：goalId 形状不对直接拒，不拼路径', () => {
  return withScene(async (root) => {
    const read = await readBoard(root, '../etc/passwd')
    assert.equal(read.ok, false)
    assert.equal(read.code, 'invalid_input')
  })
})

test('保存：首次写入 version=1，文件在 daily/boards 下，读回同一份', () => {
  return withScene(async (root) => {
    const columns = sampleColumns()
    const saved = await saveBoard(root, { goalId: GOAL, expectedVersion: 0, columns })
    assert.equal(saved.ok, true)
    assert.equal(saved.created, true)
    assert.equal(saved.board.version, 1)
    assert.equal(saved.board.goalId, GOAL)
    assert.match(saved.board.updatedAt, /^\d{4}-\d{2}-\d{2}T/)

    const file = join(root, 'daily', 'boards', GOAL + '.json')
    assert.equal(existsSync(file), true)
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(raw.schema, 2, '写盘永远是 schema 2：看板只存布局')
    assert.equal(raw.goalId, GOAL)
    assert.equal(raw.version, 1)

    const read = await readBoard(root, GOAL)
    assert.equal(read.ok, true)
    assert.equal(read.persisted, true)
    assert.deepEqual(read.board, saved.board)
  })
})

test('保存：更新按 expectedVersion 递增，读回是新版本', () => {
  return withScene(async (root) => {
    const first = await saveBoard(root, { goalId: GOAL, expectedVersion: 0, columns: sampleColumns() })
    const renamed = seedColumns()
    renamed[1].title = '在做'
    const second = await saveBoard(root, { goalId: GOAL, expectedVersion: 1, columns: renamed })
    assert.equal(second.ok, true)
    assert.equal(second.created, false)
    assert.equal(second.board.version, 2)
    assert.deepEqual(second.board.columns, renamed)
    assert.equal(first.board.version, 1)
  })
})

test('保存：schema 2 落盘前清空 cards（卡片住在待办库，不写回看板文件）', () => {
  return withScene(async (root) => {
    const withCards = seedColumns()
    withCards[1].cards.push(card('挪过来'))
    const saved = await saveBoard(root, { goalId: GOAL, expectedVersion: 0, columns: withCards })
    assert.equal(saved.ok, true)
    const empty = [[], [], [], []]
    assert.deepEqual(saved.board.columns.map((column) => column.cards), empty)
    const raw = JSON.parse(readFileSync(join(root, 'daily', 'boards', GOAL + '.json'), 'utf8'))
    assert.deepEqual(raw.columns.map((column) => column.cards), empty)
    const read = await readBoard(root, GOAL)
    assert.deepEqual(read.board.columns.map((column) => column.cards), empty)
  })
})

test('保存：版本过期回 409，文件一个字节都没动', () => {
  return withScene(async (root) => {
    await saveBoard(root, { goalId: GOAL, expectedVersion: 0, columns: sampleColumns() })
    const file = join(root, 'daily', 'boards', GOAL + '.json')
    const before = readFileSync(file, 'utf8')
    const stale = await saveBoard(root, { goalId: GOAL, expectedVersion: 0, columns: seedColumns() })
    assert.equal(stale.ok, false)
    assert.equal(stale.code, 'version_conflict')
    assert.match(stale.message, /1/)
    assert.equal(readFileSync(file, 'utf8'), before)
  })
})

test('保存：新建只接受 expectedVersion=0/缺省；更新缺 expectedVersion 是 invalid_input', () => {
  return withScene(async (root) => {
    const wrong = await saveBoard(root, { goalId: GOAL, expectedVersion: 3, columns: sampleColumns() })
    assert.equal(wrong.ok, false)
    assert.equal(wrong.code, 'version_conflict')

    await saveBoard(root, { goalId: GOAL, expectedVersion: 0, columns: sampleColumns() })
    const missing = await saveBoard(root, { goalId: GOAL, columns: seedColumns() })
    assert.equal(missing.ok, false)
    assert.equal(missing.code, 'invalid_input')
  })
})

test('保存：坏 goalId / 坏 body / 坏列都不写盘', () => {
  return withScene(async (root) => {
    const requests = [
      null,
      { goalId: 'sch_x', expectedVersion: 0, columns: seedColumns() },
      { goalId: GOAL, expectedVersion: 0, columns: [] },
      { goalId: GOAL, expectedVersion: '0', columns: seedColumns() },
    ]
    for (const body of requests) {
      const saved = await saveBoard(root, body)
      assert.equal(saved.ok, false)
      assert.equal(saved.code, 'invalid_input')
    }
    assert.equal(existsSync(join(root, 'daily', 'boards', GOAL + '.json')), false)
  })
})

test('读取：坏 JSON / 缺字段 / schema 不认识 / 超过 1 MB → 明确报错，不冒充空看板', () => {
  return withScene(async (root) => {
    const file = join(root, 'daily', 'boards', GOAL + '.json')
    const { mkdirSync } = await import('node:fs')
    mkdirSync(join(root, 'daily', 'boards'), { recursive: true })

    writeFileSync(file, '{not json', 'utf8')
    let read = await readBoard(root, GOAL)
    assert.equal(read.ok, false)
    assert.equal(read.code, 'dependency_missing')

    writeFileSync(file, JSON.stringify({ schema: 1, goalId: GOAL }), 'utf8')
    read = await readBoard(root, GOAL)
    assert.equal(read.ok, false)
    assert.equal(read.code, 'dependency_missing')

    writeFileSync(file, JSON.stringify({ schema: 99, goalId: GOAL, version: 1, columns: seedColumns(), updatedAt: '' }), 'utf8')
    read = await readBoard(root, GOAL)
    assert.equal(read.ok, false)
    assert.equal(read.code, 'dependency_missing')

    writeFileSync(file, JSON.stringify({ schema: 1, goalId: 'goal_other', version: 1, columns: seedColumns(), updatedAt: '' }), 'utf8')
    read = await readBoard(root, GOAL)
    assert.equal(read.ok, false)
    assert.equal(read.code, 'dependency_missing')

    writeFileSync(file, 'x'.repeat(1024 * 1024 + 10), 'utf8')
    read = await readBoard(root, GOAL)
    assert.equal(read.ok, false)
    assert.equal(read.code, 'dependency_missing')
    assert.match(read.message, /1 MB|太大|超过/)
  })
})

test('并发：同一版本两次保存，只成功一次（按文件串行）', () => {
  return withScene(async (root) => {
    await saveBoard(root, { goalId: GOAL, expectedVersion: 0, columns: sampleColumns() })
    const one = saveBoard(root, { goalId: GOAL, expectedVersion: 1, columns: seedColumns() })
    const two = saveBoard(root, { goalId: GOAL, expectedVersion: 1, columns: sampleColumns() })
    const results = await Promise.all([one, two])
    assert.equal(results.filter((item) => item.ok === true).length, 1, '只能有一个成功')
    assert.equal(results.filter((item) => item.code === 'version_conflict').length, 1, '另一个必须 409')
  })
})

/* ── 路由（只打 handler） ─────────────────────────────────────────────── */

function answer() {
  const res = {
    status: 0,
    headers: null,
    body: null,
    writeHead(status, headers) {
      this.status = status
      this.headers = headers
    },
    end(text) {
      this.body = JSON.parse(text)
    },
  }
  return res
}

function request(method, url, options = {}) {
  const body = options.body
  return {
    method,
    url,
    headers: { host: '127.0.0.1:3082', ...(options.headers ?? {}) },
    on(event, handler) {
      if (event === 'data' && body !== undefined) handler(Buffer.from(body, 'utf8'))
      if (event === 'end') handler()
      return this
    },
  }
}

async function hostBridge(root) {
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = root
  const routes = []
  const ctx = {
    logger: () => ({ info() {}, warn() {} }),
    inject(deps, callback) {
      assert.deepEqual(deps, ['webServer', 'connection'])
      callback({
        effect(run) { run() },
        get(name) {
          if (name === 'webServer') return { register: (route) => { routes.push(route); return () => {} } }
          return name === 'connection' ? { requestRejection: () => undefined } : undefined
        },
      })
    },
  }
  const module = await import('../plugins/dsh-daily/index.js')
  module.apply(ctx)
  assert.equal(routes.length, 1)
  return {
    async call(method, path, options) {
      const res = answer()
      await routes[0].handler(request(method, path, options), res)
      return res
    },
    restore() {
      if (previous === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previous
    },
  }
}

test('路由：GET 种子 / POST 保存 / 409 / 400 / 外站 403', async () => {
  const root = scene()
  const bridge = await hostBridge(root)
  try {
    const read = await bridge.call('GET', `${API}/boards?goalId=${GOAL}`)
    assert.equal(read.status, 200)
    assert.equal(read.body.ok, true)
    assert.equal(read.body.persisted, false)
    assert.equal(read.body.board.version, 0)

    const posted = await bridge.call('POST', `${API}/boards`, {
      body: JSON.stringify({ goalId: GOAL, expectedVersion: 0, columns: sampleColumns() }),
    })
    assert.equal(posted.status, 200)
    assert.equal(posted.body.ok, true)
    assert.equal(posted.body.created, true)
    assert.equal(posted.body.board.version, 1)

    const again = await bridge.call('POST', `${API}/boards`, {
      body: JSON.stringify({ goalId: GOAL, expectedVersion: 0, columns: seedColumns() }),
    })
    assert.equal(again.status, 409)
    assert.equal(again.body.code, 'version_conflict')

    const badJson = await bridge.call('POST', `${API}/boards`, { body: '{no' })
    assert.equal(badJson.status, 400)
    assert.equal(badJson.body.code, 'invalid_input')

    const badGoal = await bridge.call('GET', `${API}/boards?goalId=sch_x`)
    assert.equal(badGoal.status, 400)

    const missing = await bridge.call('GET', `${API}/boards`)
    assert.equal(missing.status, 400)

    const foreign = await bridge.call('GET', `${API}/boards?goalId=${GOAL}`, { headers: { host: 'evil.example' } })
    assert.equal(foreign.status, 403)

    const cross = await bridge.call('POST', `${API}/boards`, {
      body: '{}', headers: { origin: 'http://evil.example' },
    })
    assert.equal(cross.status, 403)
  } finally {
    bridge.restore()
    rmSync(root, { recursive: true, force: true })
  }
})

test('路由：DSH_HOME 未设置回 503', async () => {
  const root = scene()
  const bridge = await hostBridge(root)
  try {
    delete process.env.DSH_HOME
    const res = await bridge.call('GET', `${API}/boards?goalId=${GOAL}`)
    assert.equal(res.status, 503)
  } finally {
    bridge.restore()
    rmSync(root, { recursive: true, force: true })
  }
})
