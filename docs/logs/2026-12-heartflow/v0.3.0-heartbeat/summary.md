# v0.3.0 阶段 C：心跳（独立时钟 + 免费闸门 + 一拍的状态）

- 状态：**代码与测试完成；未注册进 profile（按主人意思「自己找时间重启」）**
- 范围：`plugins/dsh-heartflow/{index.js,cordis.patch.yml,package.json,src/flow/gate.mjs,src/flow/state.mjs}`、3 个根仓测试文件、`scripts/lib/component-setup.mjs`（登记一行）、`docs/heartflow/design.md`（新增 §5、章节顺延、规则 6 更新）、`README.md`（D14–D17）、`TODOLIST.md`
- 验证：心流 **157/157**；全量 `npm test` **1976 用例 / 1969 通过 / 0 失败 / 7 跳过**
- 回滚：删 `index.js`、`cordis.patch.yml`、两个新模块、三个测试；`component-setup.mjs` 删那一行；文档 `git checkout`

## 这一批真正定下来的是什么

不是「又写了几个模块」，是**心流的定位被钉死了**，而这件事是被你的追问逼出来的。

### D14：心流是完全独立的心跳

你的原话：**「心流必须完全独立时钟。因为本来心流就是心跳的概念，没了心跳怎么活着。」**

这句话改变了 `design.md` §2 规则 6 的性质。原文只写「`.unref()` 不拖进程」——那是在防**第 8 个定时器**
这种工程问题。现在要防的是**定位问题**：心流不是「一个定时任务」，它不借 `dsh-assistant` 的 30s 轮询，
也不借 Superagent 的 2s 泵。

### D15：别人的时钟只能从世界池进来

你说「是入口问题，assistant 这个来源应该改到世界池」——这一句把整件事从「架构冲突」降级成「接线位置」。

日程到期、外部事件一律写进世界池，等下一拍她自己看到，**不绕开心跳另开回合**。
于是全仓只有一个决定「该不该说话」的节拍源。

### D16 / D17

- `dsh-assistant` 的日程线**最终**改到世界池；现在不动它（阶段 C 只让心流独立跑通）。
- 心流**不走 Ticket**：`superagent/src/executor/dsh.ts:24` 的 `workerSessionId = \`worker-${ticketId}\``
  说明 Ticket 是**一次性执行容器**，而她是常驻的一个人。

## 昨天那个「架构冲突」的最终结论

我昨天报了三条，查实后**两条不成立**：

| 昨天的说法 | 查实后的结论 |
| --- | --- |
| 不变量 5「每个自主行为都有 Ticket」vs 心流不经 Ticket | **不是冲突**。不变量 5 管的是执行链（Effect/Receipt）；心流决定「怎么活」，不产生对外任务 |
| Ticket → `worker-<id>` 一次性会话 | **不存在**。心流有自己的常驻 session |
| 心流的时钟与日程轮询冲突 | **是入口问题**（你说对了）。日程写世界池即可，不需要两个节拍源 |

**唯一还需要改的**：`docs/architecture.md` §17 不变量 5 的措辞——区分「自主行为（决定怎么活）」与
「对外执行（Effect/Receipt）」。**待办，本批没动**（那是架构正家的文档，该单独一笔并请你过目）。

## 新增的两个模块

### `src/flow/gate.mjs` — 免费闸门（17 例）

**一次模型调用都不发**，全靠本地时间与计数。它最容易出的错不是算错，是**悄悄长出判断**——
一旦这里开始想「她大概想不想说话」，D1 就被规则替掉了。

所以它的入参只有可观测的禁止条件：`at` / `day` / `decisionsToday` / `consecutiveIdle` /
`lastDecisionAt` / `agentStatus` / `paused`。**不读世界、不读人格、不猜意图。**

两个容易做错的地方，各有专门用例：

- **0 长窗口不是全天静默**：把 `start === end` 读成「永远安静」会让心跳再也不跳；
- **退避有封顶**：`backoffInterval(100)` 仍是 15m。再久也不会变成「一小时才跳一次」，
  因为心跳停了就不是活着。

### `src/flow/state.mjs` — 一拍的状态（14 例）

它只做算术，但有一件事做错就毁掉整个退避语义：

> **`failed` 不是她的决定。**

把失败算进连续 idle，一次网络故障就会让她降频——**她会越沉默，越沉默越降频，最后彻底不动。**
所以 `applyTick` 里 `failed` 既不加 `consecutiveIdle`、也不归零，只在 `failures` 里加一次。

### `index.js` 装配（15 例）

`tick()` 是这一批的核心，它的每个用例都盯着一件具体的副作用（这里的错不是崩溃，是**悄悄花了钱**）：

| 场景 | 断言 |
| --- | --- |
| 宿主忙 | **一次模型调用都没有** |
| 暂停 / 间隔未到 | 同上 |
| 选 `idle` | 调一次模型，**零投递**（D8：发呆不进会话） |
| 选 `free_turn` | 调一次模型，**恰好一次**投递，退避重置 |
| 模型答案不合法 | 记 `failed`，不投递，**`consecutiveIdle` 不动** |
| 响应无正文 | 记 `failed(no-text)`，**不当成她选择安静** |
| 投递失败 | 记 `failed(deliver)`，不算做了事 |
| 世界池为空 | 仍能决策，不崩、不伪造观察 |

一条额外断言：题面里带世界快照，但 **`request.system` 里不含世界内容**（D4：快照不进常驻块）。

## 一件事值得单独说：`failed` 的三条分账

`measure.mjs` 早在阶段 B 就把失败分了类，阶段 C 把它接进状态机，于是同一次「失败」在三个地方
有不同处置，这是刻意的：

| 分类 | 谁的问题 | 退避 | 今日计数 |
| --- | --- | --- | --- |
| `no-text` / `truncated` | 配置（预算太小） | 不动 | 不加 |
| `invalid-json` / `bad-shape` / `unknown-choice` | 模型没按契约 | 不动 | 不加 |
| `http` / `net` / `deliver` | 传输或宿主 | 不动 | 不加 |

换句话说：**只有 `idle` 增加退避，只有真实决策增加计数。** 所有失败都是「没有决定」，
既不该让她降频，也不该算成她的选择。

## 接线状态（这是本轮最需要你注意的）

| 项 | 状态 |
| --- | --- |
| `cordis.patch.yml` | ✅ 已写，`enabled: false` |
| `package.json` 的 `dsh.bundle` | ✅ 已加 |
| `componentPackages()` | ✅ 已登记一行 |
| `npm run setup` | ❌ **没跑**（按你的意思） |
| profile 里的 `dsh-heartflow` 依赖 | ❌ 没有（实测 `grep -c` = 0） |
| 3082 | ✅ 仍在跑，`needs_restart: false` |

加 `dsh.bundle` 之后 `tests/component-setup.test.mjs` 立刻红了——那条测试断言「有 bundle 的插件必须
被默认注册」，**它是对的**，所以我改的是 `componentPackages()` 而不是测试。

**注意**：即使 `npm run setup` 跑过，`enabled: false` 时 `apply()` 里连 `setTimeout` 都不建，
会直接打印「未启用」并返回。要真跳起来得在 profile 的 `cordis.patch.yml` 里把 `enabled` 改 true。

## 未验证（不得当作已验证）

1. **心跳从未真实跳过。** 全部 157 个用例都是注入替身。真实时钟、真实模型、真实投递一次都没跑过。
2. **`deliver()` 的主会话解析未验。** 用的是 `orchestrator-` 前缀 + 无 `parentSession` 的判断
   （与 `dsh-assistant/dispatch/session.js:33` 同一判据），但没在真宿主里确认过能找到。
3. **`modelAsk()` 的 `llm.stream()` 调用未验。** 参数形状照 `dsh-actmem-recap` 的既有写法，
   但没有在真宿主里跑过任何一次。
4. ~~`agent.status` 的取法可疑~~ → **确认为真 bug，已在写这份总结的过程中修掉**（见下节）。
5. 参数表（60s / N=3 / 96 次）仍是设计值。

## 写总结时发现并修掉的一个真 bug

初版 `index.js` 这样取宿主忙闲：

```js
const selection = ctx?.get?.('agentDefaultModel')?.currentSelection?.()
const status = agents?.list?.()?.find(agent => agent?.session?.id === selection?.sessionId)?.status
```

`currentSelection()` 只返回 `{ provider, model, reasoningEffort? }`
（`packages/core/agent-default-model/src/index.ts:67-73`），**没有 `sessionId`**。
于是 `status` 恒为 `undefined`，闸门的 `busy` 判断**实际从未生效**——心跳会在用户说话时照样跳、照样花钱。

15 个 `tick` 用例全绿也没抓到它，因为它们都是**直接注入** `agentStatus`，绕过了这段取状态的代码。
**这是替身测试的盲区：它验证了下游，没验证上游。**

修法：抽出 `hostStatus(ctx)`，判据改为「**任何一个 agent 在跑就算忙**」。

保守是刻意的：心流在别人干活时插一脚，最坏情况是和用户回合抢配额。少跳几拍没代价，抢一次就有。
并且**取不到状态时返回 `undefined`（闸门当作「不忙」）而不是「忙」**——不能因为读状态失败就永久停跳。

补了 2 个用例，其中一个专门钉住「不能靠 `currentSelection` 取会话」。

