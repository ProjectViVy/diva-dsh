/**
 * `daily_board` 工具面：让主会话在聊天里管理「日常 → 工作」看板。
 *
 * 这里钉四件事：
 * 1. **看板文件只存布局**——`applyBoardCommand` 只认 `column_*`，卡片动作明确拒绝；
 * 2. **卡片活在助手待办库**——`applyCardCommand` 转发给 `assistantTodo`，新卡默认 agent 档；
 * 3. **落盘只走 `mutateBoard`**——与网页保存共用同一把文件锁，版本号照常 +1，
 *    坏文件不许被「顺手覆盖」；
 * 4. **只挂顶层会话**——子代理 / 委派工人拿不到工具，绑错人要在测试里红。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import {
  MAX_COLUMNS, MAX_CARD_TITLE, mutateBoard, readBoard, saveBoard, seedColumns,
} from '../plugins/dsh-daily/board.js'
import {
  applyBoardCommand, applyCardCommand, bindBoardTool, isManageableAgent, listBoards, listGoals,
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

/** 默认四列 + 一张旧卡在「待办」（schema 1 遗留的卡片形状，只给「非空分区不可删」那条用）。 */
function scene() {
  const columns = seedColumns()
  columns[0].cards.push({ id: 'card_a', title: '先做第一件事', note: '' })
  return columns
}

/** 假待办服务：记下每条命令，回一个像服务回包的形状。 */
function fakeTodo() {
  const calls = []
  return {
    calls,
    async upsert(input) {
      calls.push(['upsert', input])
      return input.id === undefined
        ? { ok: true, item: { id: 'todo_fake', title: input.title, note: input.note ?? '' }, created: true, version: 1 }
        : { ok: true, item: { id: input.id, title: input.title ?? '', note: input.note ?? '' }, version: 2 }
    },
    async move(input) {
      calls.push(['move', input])
      return { ok: true, item: { id: input.id }, version: 2 }
    },
    async remove(input) {
      calls.push(['remove', input])
      return { ok: true, deleted: true }
    },
  }
}

/* ── 卡片命令：转发给助手待办库 ─────────────────────────────────────────── */

test('applyCardCommand card_add：按列 id 或标题都认，写待办库并落到这列', async () => {
  const todo = fakeTodo()
  const byId = await applyCardCommand(seedColumns(), {
    todo, goalId: GOAL, args: { action: 'card_add', column: 'col_doing', title: '写路由' },
  })
  assert.equal(byId.ok, true)
  assert.equal(todo.calls[0][0], 'upsert')
  const input = todo.calls[0][1]
  assert.equal(input.domain, 'work')
  assert.equal(input.goalId, GOAL)
  assert.equal(input.title, '写路由')
  assert.equal(input.note, '')
  assert.equal(input.column, 'col_doing')
  assert.equal(input.lane, 'agent', '看板卡默认不打扰主人')
  assert.deepEqual(input.source, { kind: 'agent' })
  assert.deepEqual(byId.focus, { columnId: 'col_doing', cardId: 'todo_fake' })

  const byTitle = await applyCardCommand(seedColumns(), {
    todo, goalId: GOAL, args: { action: 'card_add', column: '进行中', title: '按标题也能加' },
  })
  assert.equal(byTitle.ok, true)
  assert.equal(todo.calls.at(-1)[1].column, 'col_doing')
})

test('applyCardCommand card_add：错列 / 空标题 / 超长标题都拒，一条命令都不打服务', async () => {
  const todo = fakeTodo()
  const cases = [
    [{ action: 'card_add', column: '没有这列', title: 'x' }, /已有的分区/],
    [{ action: 'card_add', column: '待办', title: '   ' }, /标题不能为空/],
    [{ action: 'card_add', column: '待办', title: 'x'.repeat(MAX_CARD_TITLE + 1) }, /最多 200 字/],
  ]
  for (const [args, pattern] of cases) {
    const result = await applyCardCommand(seedColumns(), { todo, goalId: GOAL, args })
    assert.equal(result.ok, false, JSON.stringify(args))
    assert.match(result.message, pattern)
  }
  assert.equal(todo.calls.length, 0, '输入不合格时不打服务')

  const offline = await applyCardCommand(seedColumns(), {
    todo: undefined, goalId: GOAL, args: { action: 'card_add', column: '待办', title: 'x' },
  })
  assert.equal(offline.ok, false)
  assert.equal(offline.code, 'dependency_missing')
})

test('applyCardCommand card_update：改标题/备注走 upsert(id)；空改动拒', async () => {
  const todo = fakeTodo()
  const renamed = await applyCardCommand(seedColumns(), {
    todo, goalId: GOAL, args: { action: 'card_update', cardId: 'todo_a', title: '改过的标题' },
  })
  assert.equal(renamed.ok, true)
  assert.deepEqual(todo.calls[0], ['upsert', { id: 'todo_a', title: '改过的标题' }])

  const noted = await applyCardCommand(seedColumns(), {
    todo, goalId: GOAL, args: { action: 'card_update', cardId: 'todo_a', note: '带一条备注' },
  })
  assert.equal(noted.ok, true)
  assert.deepEqual(todo.calls.at(-1), ['upsert', { id: 'todo_a', note: '带一条备注' }])

  const empty = await applyCardCommand(seedColumns(), { todo, goalId: GOAL, args: { action: 'card_update', cardId: 'todo_a' } })
  assert.equal(empty.ok, false)
  assert.match(empty.message, /title 或 note/)
})

test('applyCardCommand card_move / card_remove：都按 id 打服务，未知目标列拒', async () => {
  const todo = fakeTodo()
  const moved = await applyCardCommand(seedColumns(), {
    todo, goalId: GOAL, args: { action: 'card_move', cardId: 'todo_a', column: '已完成' },
  })
  assert.equal(moved.ok, true)
  assert.deepEqual(todo.calls[0], ['move', { id: 'todo_a', column: 'col_done' }])
  assert.deepEqual(moved.focus, { columnId: 'col_done', cardId: 'todo_a' })

  const removed = await applyCardCommand(seedColumns(), {
    todo, goalId: GOAL, args: { action: 'card_remove', cardId: 'todo_a' },
  })
  assert.equal(removed.ok, true)
  assert.deepEqual(todo.calls.at(-1), ['remove', { id: 'todo_a' }])

  const noColumn = await applyCardCommand(seedColumns(), {
    todo, goalId: GOAL, args: { action: 'card_move', cardId: 'todo_a', column: '没有这列' },
  })
  assert.equal(noColumn.ok, false)
  assert.match(noColumn.message, /目标分区/)
})

test('applyBoardCommand 只认布局命令：card_* 明确拒绝，不假装写进去了', () => {
  for (const action of ['card_add', 'card_update', 'card_move', 'card_remove']) {
    const result = applyBoardCommand(seedColumns(), { action, column: '待办', cardId: 'todo_a', title: 'x' })
    assert.equal(result.ok, false, action)
    assert.equal(result.code, 'invalid_input')
    assert.match(result.message, /待办库/)
  }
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
      action: 'column_rename', column: '进行中', title: '在做',
    }))
    assert.equal(result.ok, true)
    assert.equal(result.created, true)
    assert.equal(result.board.version, 1)
    assert.equal(result.board.columns[1].title, '在做')
    assert.deepEqual(result.focus, { columnId: 'col_doing' })

    const text = readFileSync(join(root, 'daily', 'boards', `${GOAL}.json`), 'utf8')
    assert.equal(JSON.parse(text).version, 1)
    assert.equal(JSON.parse(text).columns[1].title, '在做')

    const read = await readBoard(root, GOAL)
    assert.equal(read.ok, true)
    assert.equal(read.persisted, true)
    assert.equal(read.board.columns[1].title, '在做')
  })
})

test('mutateBoard：第二次改动 version=2；坏命令不写盘、版本不动', async () => {
  await withScene(async (root) => {
    const first = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'column_rename', column: '待办', title: '要做' }))
    assert.equal(first.ok, true)
    const second = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'column_add', title: '本周' }))
    assert.equal(second.ok, true)
    assert.equal(second.board.version, 2)
    assert.equal(second.created, false)

    const refused = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'column_rename', column: '没有这列', title: 'x' }))
    assert.equal(refused.ok, false)
    assert.equal(refused.code, 'invalid_input')
    const after = await readBoard(root, GOAL)
    assert.equal(after.board.version, 2, '拒绝的命令不能推版本')
    assert.equal(after.board.columns.length, 5)
    assert.equal(after.board.columns[0].title, '要做')
  })
})

test('mutateBoard：坏看板文件明确报错，一个字节都不覆盖', async () => {
  await withScene(async (root) => {
    mkdirSync(join(root, 'daily', 'boards'), { recursive: true })
    const file = join(root, 'daily', 'boards', `${GOAL}.json`)
    const broken = '{"schema":1,"goalId":"goal_tool","version":3,"columns":"不是数组"}'
    writeFileSync(file, broken)

    const result = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'column_add', title: 'x' }))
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
    assert.deepEqual(saved.board.columns[0].cards, [], '看板只存布局：旧卡片不落盘')

    const renamed = await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, { action: 'column_rename', column: '已完成', title: '做完了' }))
    assert.equal(renamed.ok, true)
    assert.equal(renamed.board.version, 2)

    const stale = await saveBoard(root, { goalId: GOAL, expectedVersion: 1, columns: scene() })
    assert.equal(stale.ok, false)
    assert.equal(stale.code, 'version_conflict')

    const read = await readBoard(root, GOAL)
    assert.equal(read.board.version, 2)
    assert.equal(read.board.columns[3].title, '做完了', '工具的改动要留在盘上')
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

    /* 2026-12-11 起卡片住在待办库：listBoards 的卡数从服务现算，不再数看板文件里的旧卡。 */
    const fakeTodo = {
      list: async (query) => ({
        ok: true,
        items: query?.goalId === GOAL
          ? [{ id: 'todo_1', title: '一条卡', column: 'col_doing', status: 'open' }]
          : [],
      }),
    }
    const fakePersist = { list: async () => ({ ok: true, items: [] }) }
    await mutateBoard(root, GOAL, (columns) => applyBoardCommand(columns, {
      action: 'column_rename', column: '进行中', title: '正在做',
    }))
    const after = await listBoards(root, fakeTodo, fakePersist)
    assert.equal(after.goals[0].persisted, true)
    assert.equal(after.goals[0].version, 1)
    assert.equal(after.goals[0].cards, 1)
    assert.equal(after.goals[0].columns[1].cards, 1, '待办按 column 归位')
    assert.equal(after.goals[0].columns[1].title, '正在做')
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

function fakeContext(services = {}) {
  const listeners = new Map()
  return {
    on(event, handler) {
      listeners.set(event, handler)
      return () => listeners.delete(event)
    },
    fire(event, payload) {
      listeners.get(event)?.(payload)
    },
    get(name) {
      return services[name]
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
    const fakeTodo = {
      calls: [],
      async list() { return { ok: true, items: [] } },
      async upsert(input) {
        this.calls.push(['upsert', input])
        return { ok: true, item: { id: 'todo_chat', title: input.title, note: input.note ?? '' }, created: true, version: 1 }
      },
      async move(input) { this.calls.push(['move', input]); return { ok: true, item: { id: input.id }, version: 2 } },
      async remove(input) { this.calls.push(['remove', input]); return { ok: true, deleted: true } },
    }
    const ctx = fakeContext({ assistantTodo: fakeTodo })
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
      assert.equal(fakeTodo.calls[0][0], 'upsert', '卡片动作写待办库，不写看板文件')
      assert.equal(fakeTodo.calls[0][1].lane, 'agent', '新卡默认不打扰主人')
      assert.equal(fakeTodo.calls[0][1].column, 'col_doing')

      const read = await tool.execute({ action: 'read', goalId: GOAL }, { agent })
      assert.equal(read.ok, true)
      assert.equal(read.persisted, false, '卡片动作不再落看板文件，看板仍未被写过')
      assert.deepEqual(read.items, [], 'read 的条目来自待办服务')

      const badGoal = await tool.execute({ action: 'read', goalId: 'sch_x' }, { agent })
      assert.equal(badGoal.ok, false)
      assert.equal(badGoal.code, 'invalid_input')
    } finally {
      binding.dispose()
    }
  })
})

test('工具 execute：删分区前先查待办库，列里还有条目就拒绝', async () => {
  await withScene(async (root) => {
    writeGoals(root, { schema: 1, items: [{ id: GOAL, statement: '删分区', status: 'active', successCriteria: ['x'] }] })
    const agent = fakeAgent('session-top')
    const fakeTodo = {
      async list() { return { ok: true, items: [{ id: 'todo_1', title: '在做的', status: 'doing' }] } },
    }
    const fakePersist = { async list() { return { ok: true, items: [] } } }
    const ctx = fakeContext({ assistantTodo: fakeTodo, assistantPersist: fakePersist })
    const binding = bindBoardTool({ ctx, agents: { list: () => [agent] }, root })
    try {
      const tool = agent.registry.get('daily_board')
      /* 按状态归列：doing 落「进行中」，所以删那一列要被挡住（看板文件里它是空的）。 */
      const refused = await tool.execute({ action: 'column_remove', goalId: GOAL, column: '进行中' }, { agent })
      assert.equal(refused.ok, false)
      assert.equal(refused.code, 'invalid_input')
      assert.match(refused.message, /还有 1 条内容/)

      const removed = await tool.execute({ action: 'column_remove', goalId: GOAL, column: '持久化' }, { agent })
      assert.equal(removed.ok, true)
      assert.deepEqual(removed.board.columns.map((column) => column.title), ['待办', '进行中', '已完成'])
    } finally {
      binding.dispose()
    }
  })
})

/* ── 建目标：工具面补上的那一格 ─────────────────────────────────────────── */
test('goal_create：经 assistantWork 建目标，返回 goalId，原话与条件原样交出（不需要 goalId）', async () => {
  const calls = []
  const work = {
    async upsert(input) {
      calls.push(input)
      return {
        ok: true,
        item: { id: 'goal_new', statement: input.statement, status: 'active', successCriteria: input.successCriteria },
        created: true,
        version: 1,
      }
    },
  }
  const agent = fakeAgent('session-top')
  const ctx = fakeContext({ assistantWork: work })
  const binding = bindBoardTool({ ctx, agents: { list: () => [agent] }, root: () => null })
  try {
    const tool = agent.registry.get('daily_board')
    const created = await tool.execute({
      action: 'goal_create',
      statement: '完成 DIVA 一期',
      successCriteria: ['个人助手闭环', '长短期记忆闭环'],
    }, { agent })
    assert.equal(created.ok, true)
    assert.equal(created.goalId, 'goal_new')
    assert.equal(created.goal.status, 'active')
    assert.deepEqual(calls, [{
      statement: '完成 DIVA 一期',
      successCriteria: ['个人助手闭环', '长短期记忆闭环'],
    }])
  } finally {
    binding.dispose()
  }
})

test('goal_create：服务未就绪 / 缺原话 / 条件为空或过多 / 服务拒绝，都如实失败且不写半条目标', async () => {
  const makeTool = (work) => {
    const agent = fakeAgent('session-top')
    const ctx = fakeContext(work === undefined ? {} : { assistantWork: work })
    const binding = bindBoardTool({ ctx, agents: { list: () => [agent] }, root: () => null })
    return { tool: agent.registry.get('daily_board'), agent, dispose: () => binding.dispose() }
  }

  const offline = makeTool(undefined)
  try {
    const result = await offline.tool.execute({ action: 'goal_create', statement: 'x', successCriteria: ['y'] }, { agent: offline.agent })
    assert.equal(result.ok, false)
    assert.equal(result.code, 'dependency_missing')
  } finally {
    offline.dispose()
  }

  let calls = 0
  const strict = {
    async upsert() {
      calls += 1
      return { ok: false, code: 'invalid_input', message: '条件不合法' }
    },
  }
  const guarded = makeTool(strict)
  try {
    const noStatement = await guarded.tool.execute({ action: 'goal_create', successCriteria: ['y'] }, { agent: guarded.agent })
    assert.equal(noStatement.ok, false)
    assert.equal(noStatement.code, 'invalid_input')
    assert.match(noStatement.message, /原话/)

    const noCriteria = await guarded.tool.execute({ action: 'goal_create', statement: 'x' }, { agent: guarded.agent })
    assert.equal(noCriteria.ok, false)
    assert.equal(noCriteria.code, 'invalid_input')

    const emptyCriteria = await guarded.tool.execute({ action: 'goal_create', statement: 'x', successCriteria: ['   '] }, { agent: guarded.agent })
    assert.equal(emptyCriteria.ok, false)
    assert.equal(emptyCriteria.code, 'invalid_input')

    const refused = await guarded.tool.execute({ action: 'goal_create', statement: 'x', successCriteria: ['y'] }, { agent: guarded.agent })
    assert.equal(refused.ok, false)
    assert.equal(refused.code, 'invalid_input')
    assert.equal(calls, 1, '前三种输入不合格时不该打服务')
  } finally {
    guarded.dispose()
  }
})
