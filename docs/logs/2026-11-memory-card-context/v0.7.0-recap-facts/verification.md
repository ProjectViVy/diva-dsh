# 验证记录 — DV-MEM-008

## 1. 契约层（`parse.mjs`）

| 用例 | 结果 |
| --- | --- |
| 无 `source_turn` 的 fact | 丢弃（`undefined/null/''/'three'/0/-1/1.5/{}` 全部覆盖） |
| 无 `text` 的 fact | 丢弃 |
| `importance` 越界 | clamp 到 1-100；非数字用 60 |
| 超长 text | 截断到 200 并标 `truncated` |
| facts 超量 | 截到 5 条，保留前面的 |
| `facts` 缺失/非数组/数字/对象 | 降级为 `[]`，**summary 仍然存活** |
| 一条坏 fact 混在中间 | 只丢那条，其余保留 |

## 2. 提示词

```js
assert.match(RECAP_INSTRUCTION, /facts 要求/)
assert.match(RECAP_INSTRUCTION, /source_turn/)
assert.match(RECAP_INSTRUCTION, /明说或确认过/)   // 防编造核心句
assert.match(RECAP_INSTRUCTION, /进度/)            // 明确进度不属于 facts
```

契约行：

```
{"summary": "<简报>", "next_action": "<下一步，或 null>", "facts": [{"text": "<事实>", "importance": 60, "source_turn": 3}]}
```

## 3. 端到端（真组件 IPC + 真记忆服务）

### 写入

两条 fact → 卡片上两条**独立**记录，每条验证：

```js
record.provenance.externalId === `session:${SESSION}`   // 溯源
record.scope === 'local'                                 // 不泄漏到外部平台
record.tags.includes('fact') && record.tags.includes('recap')
/第 \d+ 轮/.test(record.title)                           // 标题带出处
importance 排序后 = [75, 80]                             // 各条自己的重要度
```

### 幂等

同一 text 写两次 → `stored: 1` 然后 `stored: 0, skipped: 1`，卡上只有 1 条。
重复不算失败（`failed` 为空）—— 因为同一轮多次触发 recap 是正常情况。

### 空输入

`facts: []` 与 `facts: undefined` 都返回 `{ stored: 0, failed: [], skipped: 0 }`，
不抛错、不尝试连接组件。

## 4. 测试结果

```
npm test
tests 1828 ｜ pass 1821 ｜ fail 0 ｜ skipped 7
```

| 对照 | 数值 |
| --- | --- |
| 上一轮（DV-MEM-003） | 1816 / 1809 / 0 / 7 |
| 本轮 | 1828 / 1821 / 0 / 7 |
| 增量 | **+12 用例，0 回归** |

## 5. 改动的旧测试（都是预期内契约变更）

| 文件:行 | 原断言 | 为什么变 | 处理方式 |
| --- | --- | --- | --- |
| `actmem-recap.test.mjs:96` | `parseRecap` 返回无 `facts` | 契约新增字段 | 断言补 `facts: []` |
| `actmem-recap.test.mjs:322` | 摘要进卡 | D-a 默认不写摘要 | **显式** `writeSummaries: true`，保住这条路径的覆盖 |
| `actmem-recap.test.mjs:421` | 记忆卡不可用时「记忆卡未写入」 | 同上 | 同上 |
| `actmem-recap.test.mjs:885` | `normalizeCardConfig` 夹具 | 缺新字段会抛错 | 补齐三个新字段 |

**关键区分**：前两条不是「放宽断言让自己变绿」。那两条测试验的是**摘要写卡路径**，
该路径仍然存在（`writeSummaries: true`），只是不再默认走。所以显式打开它，
测试仍在验证同一件事。

## 6. 写测试时踩的坑（记下来省下次时间）

`registerMemoryInternal(ctx, home, service)` **返回的是清理函数，不是请求处理器**。
它把路由注册进 `ctx.webServer.register({ kind:'prefix', path, handler })`。

第一次写错的版本：

```js
const handler = registerMemoryInternal(...)          // ✗ handler 是 dispose 函数
const server = createServer((q,s)=>handler(q,s))     // ✗ 调用 dispose 当处理器
```

还有一处 TDZ：`createServer((q,s)=>{ void handler(q,s) })` 写在 `const handler = ...`
之前 —— 回调执行时如果还没赋值就是 `undefined`。

正确写法（现在的 `openMemoryComponent` helper）：

```js
let route
const server = createServer((q, s) => { void route(q, s) })
const disposeInternal = registerMemoryInternal({
  webServer: { port, register: ({ handler }) => { route = handler; return () => {} } },
}, home, service)
```

失败现象是 `{"stored":0,"failed":["memory component is unavailable"]}` ——
因为 `runtime.json` 没写进磁盘，组件发现失败。这个报错很迷惑，记在这里。

## 7. 未验证

- **3082 真机**：当前进程是旧代码，还没有真实 facts 进过卡
- **模型会不会滥用 `source_turn`**：写个轮次号但其实不来自那轮，提示词拦不住。
  这是本设计的**剩余风险**，需要真实跑一段时间后抽查
- **卡容量实际改善多少**：摘要退出后 `recent` 板块空出多少，要跑几天才知道
