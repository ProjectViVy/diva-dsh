/**
 * `daily_board` 工具面：让主会话在聊天里管理「日常 → 工作」看板。
 *
 * 这里钉三件事：
 * 1. **一次调用只改一格**——命令函数是纯的，不碰磁盘，错列/错卡立刻说清；
 * 2. **落盘只走 `mutateBoard`**——与网页保存共用同一把文件锁，版本号照常 +1，
 *    坏文件不许被「顺手覆盖」；
 * 3. **只挂顶层会话**——子代理 / 委派工人拿不到工具，绑错人要在测试里红。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import {
  MAX_CARDS, MAX_COLUMNS, MAX_CARD_TITLE, mutateBoard, readBoard, saveBoard, seedColumns,
} from '../plugins/dsh-daily/board.js'
import {
  applyBoardCommand, bindBoardTool, isManageableAgent, listBoards, listGoals,
} from '../plugins/dsh-daily/board-tool.js'
import { apply } from '../plugins/dsh-daily/index.js'

const GOAL = 'goal_tool'

function withScene(run) {
  const root = mkdtempSync(join(tmpdir(), 'daily-board-tool-'))
  return (async () => {
    try {
      return await run(root)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })()
}

/** 默认四列 + 一张卡在「待办」，够加/移/删用。 */
function scene() {
  const columns = seedColumns()
  columns[0].cards.push({ id: 'card_a', title: '先做第一件事', note: '' })
  return columns
}

/* ── 纯命令 ────────────────────────────────────────────────────────────── */

test('card_add：按列 id 或标题都认，追加到末尾，返回焦点', () => {
  const byId = applyBoardCommand(seedColumns(), { action: 'card_add', column: 'col_doing', title: '写路由' })
  assert.equal(byId.ok, true)
  assert.equal(byId.columns[1].cards.length, 1)
  assert.equal(byId.columns[1].cards[0].title, '写路由')
  assert.equal(byId.columns[1].cards[0].note, '')
  assert.match(byId.columns[1].cards[0].id, /^card_/)
  assert.deepEqual(byId.focus, { columnId: 'col_doing', cardId: byId.columns[1].cards[0].id })

  const byTitle = applyBoardCommand(seedColumns(), { action: 'card_add', column: '进行中', title: '按标题也能加' })
  assert.equal(byTitle.ok, true)
  assert.equal(byTitle.columns[1].cards[0].title, '按标题也能加')
})

test('card_add：position 生效；位置越界按端点算', () => {
  const added = applyBoardCommand(scene(), { action: 'card_add', column: '待办', title: '插到最前', position: 1 })
  assert.deepEqual(added.columns[0].cards.map((card) => card.title), ['插到最前', '先做第一件事'])
  const over = applyBoardCommand(scene(), { action: 'card_add', column: '待办', title: '越界就追加', position: 99 })
  assert.deepEqual(over.columns[0].cards.map((card) => card.title), ['先做第一件事', '越界就追加'])
})

test('card_add：错列 / 空标题 / 超长标题 / 位置不是整数都拒，且不动原数组', () => {
  const cases = [
    [{ action: 'card_add', column: '没有这列', title: 'x' }, /已有的分区/],
    [{ action: 'card_add', column: '待办', title: '   ' }, /标题不能为空/],
    [{ action: 'card_add', column: '待办', title: 'x'.repeat(MAX_CARD_TITLE + 1) }, /最多 200 字/],
    [{ action: 'card_add', column: '待办', title: 'x', position: 1.5 }, /position 必须是整数/],
  ]
  for (const [command, pattern] of cases) {
    const columns = scene()
    const result = applyBoardCommand(columns, command)
    assert.equal(result.ok, false, JSON.stringify(command))
    assert.match(result.message, pattern)
    assert.equal(columns[0].cards.length, 1, '拒绝时不能留下半张卡')
  }
})

test('card_add：一块看板满 200 张就不再收', () => {
  const columns = seedColumns()
  for (let index = 0; index < MAX_CARDS; index += 1) {
    columns[0].cards.push({ id: `card_${index}`, title: `第 ${index} 张`, note: '' })
  }
  const result = applyBoardCommand(columns, { action: 'card_add', column: '待办', title: '第 201 张' })
  assert.equal(result.ok, false)
  assert.match(result.message, new RegExp(`最多 ${MAX_CARDS} 张`))
})

test('card_update：改标题/备注；空改动 / 未知卡都拒', () => {
  const renamed = applyBoardCommand(scene(), { action: 'card_update', cardId: 'card_a', title: '改过的标题' })
  assert.equal(renamed.ok, true)
  assert.equal(renamed.columns[0].cards[0].title, '改过的标题')

  const noted = applyBoardCommand(scene(), { action: 'card_update', cardId: 'card_a', note: '带一条备注' })
  assert.equal(noted.columns[0].cards[0].note, '带一条备注')

  const empty = applyBoardCommand(scene(), { action: 'card_update', cardId: 'card_a' })
  assert.equal(empty.ok, false)
  assert.match(empty.message, /title 或 note/)

  const missing = applyBoardCommand(scene(), { action: 'card_update', cardId: 'card_nope', title: 'x' })
  assert.equal(missing.ok, false)
  assert.match(missing.message, /没有这张卡片/)
})

test('card_move：跨列移到最后、按 position 落位、同列向前挪', () => {
  const columns = seedColumns()
  columns[0].cards.push({ id: 'card_a', title: 'A', note: '' }, { id: 'card_b', title: 'B', note: '' })

  const moved = applyBoardCommand(columns, { action: 'card_move', cardId: 'card_a', column: 'col_done' })
  assert.equal(moved.ok, true)
  assert.deepEqual(moved.columns[3].cards.map((card) => card.id), ['card_a'])
  assert.deepEqual(moved.columns[0].cards.map((card) => card.id), ['card_b'])
  assert.deepEqual(moved.focus, { columnId: 'col_done', cardId: 'card_a' })

  const ordered = applyBoardCommand(scene(), { action: 'card_move', cardId: 'card_a', column: '待办', position: 1 })
  assert.equal(ordered.ok, true)
  assert.equal(ordered.columns[0].cards.at(-1).id, 'card_a')

  const same = applyBoardCommand(
    (() => { const next = seedColumns(); next[0].cards.push({ id: 'card_x', title: 'X', note: '' }, { id: 'card_y', title: 'Y', note: '' }); return next })(),
    { action: 'card_move', cardId: 'card_y', column: '待办', position: 1 },
  )
  assert.deepEqual(same.columns[0].cards.map((card) => card.id), ['card_y', 'card_x'])
})

test('card_move：未知卡 / 未知目标列都拒', () => {
  assert.match(applyBoardCommand(scene(), { action: 'card_move', cardId: 'card_nope', column: '待办' }).message, /没有这张卡片/)
  assert.match(applyBoardCommand(scene(), { action: 'card_move', cardId: 'card_a', column: '没有这列' }).message, /目标分区/)
})

test('card_remove：按 id 删掉；未知卡报错', () => {
  const removed = applyBoardCommand(scene(), { action: 'card_remove', cardId: 'card_a' })
  assert.equal(removed.ok, true)
  assert.deepEqual(removed.columns[0].cards, [])
  assert.equal(applyBoardCommand(scene(), { action: 'card_remove', cardId: 'card_nope' }).ok, false)
})

test('column_add：默认追加末尾、kind=custom、id 是 col_；position 可插队；满 12 列不再收', () => {
  const added = applyBoardCommand(seedColumns(), { action: 'column_add', title: '本周' })
  assert.equal(added.ok, true)
  assert.equal(added.columns.length, 5)
  assert.equal(added.columns[4].title, '本周')
  assert.equal(added.columns[4].kind, 'custom')
  assert.match(added.columns[4].id, /^col_/)

  const first = applyBoardCommand(seedColumns(), { action: 'column_add', title: '最前', position: 1 })
  assert.equal(first.columns[0].title, '最前')

  const full = seedColumns()
  while (full.length < MAX_COLUMNS) full.push({ id: `col_x${full.length}`, title: `X${full.length}`, kind: 'custom', cards: [] })
  const refused = applyBoardCommand(full, { action: 'column_add', title: '再来一列' })
  assert.equal(refused.ok, false)
  assert.match(refused.message, new RegExp(`最多 ${MAX_COLUMNS} 个分区`))
})

test('column_rename：按标题找到并改名；未知列报错', () => {
  const renamed = applyBoardCommand(seedColumns(), { action: 'column_rename', column: '进行中', title: '正在做' })
  assert.equal(renamed.ok, true)
  assert.equal(renamed.columns[1].title, '正在做')
  assert.equal(applyBoardCommand(seedColumns(), { action: 'column_rename', column: '没有这列', title: 'x' }).ok, false)
})

test('column_remove：空列可删；最后一个分区、非空分区都拒', () => {
  const removed = applyBoardCommand(seedColumns(), { action: 'column_remove', column: '持久化' })
  assert.equal(removed.ok, true)
  assert.deepEqual(removed.columns.map((column) => column.title), ['待办', '进行中', '已完成'])

  const nonEmpty = applyBoardCommand(scene(), { action: 'column_remove', column: '待办' })
  assert.equal(nonEmpty.ok, false)
  assert.match(nonEmpty.message, /还有 1 张卡片/)

  const last = applyBoardCommand([{ id: 'col_only', title: '唯一', kind: 'custom', cards: [] }], { action: 'column_remove', column: '唯一' })
  assert.equal(last.ok, false)
  assert.match(last.message, /最后一个分区不能删/)
})

test('未知动作 = invalid_input，不是静默成功', () => {
  const result = applyBoardCommand(seedColumns(), { action: 'board_nuke' })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'invalid_input')
  assert.match(result.message, /action 必须是/)
})

/* ── 落盘：mutateBoard 与网页保存共用一把锁 ────────────────────────────── */

test('mutateBoard：没有文件时以种子四列起步，改动后 version=1 且落盘', async () => {
  await withScene(async (root) => {
    const result = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, {
      action: 'card_add', column: '待办', title: '工具加的卡',
    }))
    assert.equal(result.ok, true)
    assert.equal(result.created, true)
    assert.equal(result.board.version, 1)
    assert.equal(result.board.columns[0].cards[0].title, '工具加的卡')
    assert.deepEqual(result.focus, { columnId: 'col_todo', cardId: result.board.columns[0].cards[0].id })

    const text = readFileSync(join(root, 'daily', 'boards', `${GOAL}.json`), 'utf8')
    assert.equal(JSON.parse(text).version, 1)

    const read = await readBoard(root, GOAL)
    assert.equal(read.ok, true)
    assert.equal(read.persisted, true)
    assert.equal(read.board.columns[0].cards[0].title, '工具加的卡')
  })
})

test('mutateBoard：第二次改动 version=2；坏命令不写盘、版本不动', async () => {
  await withScene(async (root) => {
    const first = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'card_add', column: '待办', title: '第一张' }))
    assert.equal(first.ok, true)
    const second = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'column_add', title: '本周' }))
    assert.equal(second.ok, true)
    assert.equal(second.board.version, 2)
    assert.equal(second.created, false)

    const cardId = first.board.columns[0].cards[0].id
    const refused = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'card_move', cardId, column: '没有这列' }))
    assert.equal(refused.ok, false)
    assert.equal(refused.code, 'invalid_input')
    const after = await readBoard(root, GOAL)
    assert.equal(after.board.version, 2, '拒绝的命令不能推版本')
    assert.equal(after.board.columns.length, 5)
  })
})

test('mutateBoard：坏看板文件明确报错，一个字节都不覆盖', async () => {
  await withScene(async (root) => {
    mkdirSync(join(root, 'daily', 'boards'), { recursive: true })
    const file = join(root, 'daily', 'boards', `${GOAL}.json`)
    const broken = '{"schema":1,"goalId":"goal_tool","version":3,"columns":"不是数组"}'
    writeFileSync(file, broken)

    const result = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'card_add', column: '待办', title: 'x' }))
    assert.equal(result.ok, false)
    assert.equal(result.code, 'dependency_missing')
    assert.equal(readFileSync(file, 'utf8'), broken)
  })
})

test('mutateBoard 与网页 saveBoard 共用版本号：工具先改，网页再拿旧版本保存 → 409', async () => {
  await withScene(async (root) => {
    const saved = await saveBoard(root, { goalId: GOAL, expectedVersion: 0, columns: scene() })
    assert.equal(saved.ok, true)
    assert.equal(saved.board.version, 1)

    const cardId = saved.board.columns[0].cards[0].id
    const moved = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'card_move', cardId, column: '已完成' }))
    assert.equal(moved.ok, true)
    assert.equal(moved.board.version, 2)

    const stale = await saveBoard(root, { goalId: GOAL, expectedVersion: 1, columns: scene() })
    assert.equal(stale.ok, false)
    assert.equal(stale.code, 'version_conflict')

    const read = await readBoard(root, GOAL)
    assert.equal(read.board.version, 2)
    assert.equal(read.board.columns[3].cards.length, 1, '工具的移动要留在盘上')
  })
})

/* ── 目标与看板概况 ─────────────────────────────────────────────────────── */

function writeGoals(root, document) {
  mkdirSync(join(root, 'assistant'), { recursive: true })
  writeFileSync(join(root, 'assistant', 'goals.json'), JSON.stringify(document))
}

test('listGoals：没有文件就是空列表，坏 JSON 明确报错，坏 id 跳过', async () => {
  await withScene(async (root) => {
    const missing = await listGoals(root)
    assert.equal(missing.ok, true)
    assert.deepEqual(missing.goals, [])

    writeGoals(root, { schema: 1, items: [
      { id: 'goal_ok', statement: '把看板变成可管理的', status: 'active', successCriteria: ['a', 'b'] },
      { id: 'sch_bad', statement: '不是目标' },
      { statement: '没有 id' },
    ] })
    const listed = await listGoals(root)
    assert.equal(listed.ok, true)
    assert.equal(listed.goals.length, 1)
    assert.deepEqual(listed.goals[0], { id: 'goal_ok', statement: '把看板变成可管理的', status: 'active', criteria: 2 })

    writeFileSync(join(root, 'assistant', 'goals.json'), '{no')
    const broken = await listGoals(root)
    assert.equal(broken.ok, false)
    assert.equal(broken.code, 'dependency_missing')
  })
})

test('listBoards：没见过的目标给种子概况（persisted=false），改过的给列与张数', async () => {
  await withScene(async (root) => {
    writeGoals(root, { schema: 1, items: [{ id: GOAL, statement: '一块看板', status: 'active', successCriteria: ['x'] }] })
    const fresh = await listBoards(root)
    assert.equal(fresh.ok, true)
    assert.equal(fresh.goals[0].persisted, false)
    assert.equal(fresh.goals[0].cards, 0)
    assert.deepEqual(fresh.goals[0].columns.map((column) => column.title), ['待办', '进行中', '持久化', '已完成'])

    await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'card_add', column: '进行中', title: '一条卡' }))
    const after = await listBoards(root)
    assert.equal(after.goals[0].persisted, true)
    assert.equal(after.goals[0].version, 1)
    assert.equal(after.goals[0].cards, 1)
    assert.equal(after.goals[0].columns[1].cards, 1)
  })
})

/* ── 绑定：只给用户可见的顶层会话 ───────────────────────────────────────── */

function fakeAgent(id, header = {}) {
  const registry = new Map()
  return {
    session: { id, header },
    registry,
    ctx: {
      tools: {
        register(definition) {
          registry.set(definition.name, definition)
          return () => registry.delete(definition.name)
        },
      },
    },
  }
}

function fakeContext() {
  const listeners = new Map()
  return {
    on(event, handler) {
      listeners.set(event, handler)
      return () => listeners.delete(event)
    },
    fire(event, payload) {
      listeners.get(event)?.(payload)
    },
  }
}

test('isManageableAgent：顶层会话才管理，子代理 / 委派会话不行', () => {
  assert.equal(isManageableAgent(fakeAgent('session-abc')), true)
  assert.equal(isManageableAgent(fakeAgent('orchestrator-123')), true)
  assert.equal(isManageableAgent(fakeAgent('session-abc', { parentSession: 'session-root' })), false)
  assert.equal(isManageableAgent(fakeAgent('session-abc', { origin: 'subagent' })), false)
  assert.equal(isManageableAgent(fakeAgent('session-abc', { delegationDepth: 2 })), false)
  assert.equal(isManageableAgent({}), false)
  assert.equal(isManageableAgent(undefined), false)
})

test('bindBoardTool：已有会话立刻挂上，子代理不挂，会话销毁要收回', () => {
  const top = fakeAgent('session-top')
  const worker = fakeAgent('session-worker', { parentSession: 'session-top' })
  const agents = { list: () => [top, worker] }
  const ctx = fakeContext()
  const binding = bindBoardTool({ ctx, agents, root: () => null })
  try {
    assert.equal(top.registry.has('daily_board'), true)
    assert.equal(worker.registry.has('daily_board'), false)
    assert.equal(binding.visible(top), true)
    assert.equal(binding.visible(worker), false)

    const later = fakeAgent('session-later')
    ctx.fire('agent/created', { agent: later })
    assert.equal(later.registry.has('daily_board'), true)

    ctx.fire('agent/disposed', { agent: later })
    assert.equal(later.registry.has('daily_board'), false)
  } finally {
    binding.dispose()
  }
  assert.equal(top.registry.has('daily_board'), false, 'dispose 要摘掉工具')
})

test('插件装配：apply 用 webServer/connection → agents 这条注入把工具挂上去', async () => {
  await withScene(async (root) => {
    const previous = process.env.DSH_HOME
    process.env.DSH_HOME = root
    const agent = fakeAgent('session-top')
    const seen = []
    const agentScope = {
      effect(run) { return run() },
      on() { return () => {} },
      get(name) { return name === 'agents' ? { list: () => [agent] } : undefined },
    }
    const webScope = {
      effect(run) { return run() },
      inject(deps, callback) {
        seen.push(deps)
        /* `['agents','orchestrator']` 那条是「了解用户」工具，这里不归它管。 */
        if (deps.length === 1 && deps[0] === 'agents') callback(agentScope)
      },
      get(name) {
        if (name === 'webServer') return { register: () => () => {}, getOrigin: () => null }
        if (name === 'connection') return { requestRejection: () => undefined }
        return undefined
      },
    }
    try {
      apply({
        logger: () => ({ info() {}, warn() {} }),
        inject(deps, callback) {
          seen.push(deps)
          callback(webScope)
        },
      })
    } finally {
      if (previous === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previous
    }
    assert.deepEqual(seen[0], ['webServer', 'connection'])
    assert.ok(seen.some((deps) => deps.length === 1 && deps[0] === 'agents'), '要有一条 agents 注入')
    assert.equal(agent.registry.has('daily_board'), true)

    const tool = agent.registry.get('daily_board')
    const listed = await tool.execute({ action: 'list' }, { agent })
    assert.equal(listed.ok, true)
  })
})

test('工具 execute：未绑定的会话调不动；读 / 写 / 列目标走的是同一份看板', async () => {
  await withScene(async (root) => {
    writeGoals(root, { schema: 1, items: [{ id: GOAL, statement: '工具面验收', status: 'active', successCriteria: ['能用'] }] })
    const agent = fakeAgent('session-top')
    const ctx = fakeContext()
    const binding = bindBoardTool({ ctx, agents: { list: () => [agent] }, root })
    try {
      const tool = agent.registry.get('daily_board')
      assert.equal(typeof tool.execute, 'function')

      await assert.rejects(() => tool.execute({ action: 'list' }, { agent: fakeAgent('session-router') }), /仅用户可见的会话/)

      const listed = await tool.execute({ action: 'list' }, { agent })
      assert.equal(listed.ok, true)
      assert.equal(listed.goals[0].id, GOAL)
      assert.equal(listed.goals[0].persisted, false)

      const added = await tool.execute({ action: 'card_add', goalId: GOAL, column: '进行中', title: '从聊天加进来' }, { agent })
      assert.equal(added.ok, true)
      assert.equal(added.board.version, 1)

      const read = await tool.execute({ action: 'read', goalId: GOAL }, { agent })
      assert.equal(read.ok, true)
      assert.equal(read.persisted, true)
      assert.equal(read.board.columns[1].cards[0].title, '从聊天加进来')

      const badGoal = await tool.execute({ action: 'read', goalId: 'sch_x' }, { agent })
      assert.equal(badGoal.ok, false)
      assert.equal(badGoal.code, 'invalid_input')
    } finally {
      binding.dispose()
    }
  })
})
