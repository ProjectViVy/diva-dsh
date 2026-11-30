# 验证记录 — DV-MEM-007

## 1. 抓到的三个真 bug

### bug-1 死锁（最危险：不是报错，是挂死）

```
decidePin() → serial(async () => {                  // 已在该 serial 队列内
   ...
   await api.action('pin', ...)                      // action() 又调 serial()
})
```

`service.mjs:101` 的实现是 `const result = chain.then(run, run); chain = result.catch(...)`，
即在**同一条 promise 链**上排队。队列内的任务 await 一个重新入队的任务 → 等自己 → 永挂。

**发现方式**：`node --test tests/memory-card-tools.test.mjs` 跑满 60s 无输出，进程不退出。

**修法**：把 `action()` 的实现体抽成内部函数 `runManualAction`，`decidePin` 在队列内
直接调它（不再入队）。

### bug-2 `scope:'local'` 被静默降级成 `qq`

`service.mjs` 的 `safeManualPayload('add')` 白名单：

```js
const scope = payload.scope === 'bili' || payload.scope === 'shared' ? payload.scope : 'qq'
```

阶段 A 只把 `local` 加进了 `card-engine.mjs`，**写入口这一层漏了**。
后果：工具写进去的东西 scope 全是 `qq`，没有任何会话能按要求读到。

**发现方式**：断言 `stored.scope === 'local'` 失败，实际 `'qq'`。

**修法**：白名单改为 `['bili','shared','local'].includes(...)`，并加注释说明
「漏掉它会静默降级」。

### bug-3 `recall` 永远返回空

```js
records.filter(record => record.retiredAt === undefined || record.retiredAt === null)
```

实际数据里 `retiredAt` 是**空字符串** `""`（`normalizeRecord` 的默认值），两个条件都不成立
→ 所有记录被过滤掉。

**发现方式**：断言 `recall` 能查到刚写入的条目，实际 `count === 0`。

**修法**：`!record.retiredAt`（空串/null/缺失 三者都算未退役）。

## 2. 架构不变量拦下的一次违规

`tests/ownership-boundaries.test.mjs` 规定：`plugins/memory/src` 里**只能在 index.mjs
以 `name: 'mempalace'` 引用归档组件**。

我在 `tools.mjs` 的头注释里写了 `plugins/dsh-mempalace/src/tools.mjs` 这个路径，
被该测试拦下（`stripComments` 处理后仍残留匹配）。已把注释改为「记忆宫殿那套工具」，
不写跨组件路径。

这条值得记：**该测试防的是耦合，不只是 import**。

## 3. 三个测试自身的错误（我写错，不是代码错）

| 断言 | 我写的 | 实际 | 结论 |
| --- | --- | --- | --- |
| pin 后 `clarity` | `'vivid'` | `'clear'` | `pin` 只改 `pinned`/`anchor`；`clarity` 由每日衰减推到 `vivid`（`targetClarity` 第一行）。**改断言**为「不会掉档」 |
| 提案理由 | `'理由足够长，先常驻'` | 被拒 | 这句只有 **9** 个字，低于 `MIN_REASON_CHARS=10`。**校验是对的**，改测试文案 |
| `actmem-recap` 的 scope | `'qq'` | `'local'` | 阶段 A 遗留的过期断言（默认值已改）。改断言 |

## 4. 测试结果

```
npm test
tests 1807 ｜ pass 1800 ｜ fail 0 ｜ skipped 7
```

对照：
- 阶段 B 结束时：1781 / 1774 / 0 / 7
- 本轮：**+26 用例，0 回归**

单文件：
- `tests/memory-card-tools.test.mjs` 12/12
- `tests/memory-pending-pins.test.mjs` 14/14

## 5. 核心断言（这条最重要）

```js
test('propose_pin queues a proposal and leaves the record unpinned', ...)
  const proposed = await propose_pin.execute({ id, reason }, {})
  assert.match(proposed.text, /现在还不是常驻/)
  const still = (await service.snapshot()).records.find(...)
  assert.equal(still.pinned, false, 'a proposal must never pin by itself')
```

以及：

```js
test('a rejected proposal keeps the record unpinned and cannot be flipped later', ...)
  await assert.rejects(
    () => service.decidePin({ id, decision: 'approved' }),
    /PIN_PROPOSAL_DECIDED/,
    'a rejection must not be silently flipped to approval afterwards',
  )
```

## 6. 未验证

- **3082 真机**：4 个工具是否出现、模型是否会用 `recall` 而不是瞎猜
- 面板「待确认常驻」UI 未做，现在只能由 agent 调 `pendingPins()` 读给用户
- 真实提案流一次端到端（目前测试里全绿，但没有真人在环）
- `anchors` 是否会被用满：卡里现在 0 条 pinned，5 个位全是空的
