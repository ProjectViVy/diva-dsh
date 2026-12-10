# 技能进化（白日梦）为什么不出东西：gate 的判定窗口是错的

> 2026-12-08。只读诊断，本轮**未改代码**。
> 对象：`dsh-continual-harness` 的自动 gate（面板「进化 → 白日梦」那一页），**不是** AutoDream 人格链。
> 主人原话：「检查一下为什么自主进化还是没跑起来，我指的是技能进化白日梦不是 autodream。」

## 0. 一句话

**它跑了两次，两次都在「看错的东西」，所以两次都判 `declined`。**
不是没触发、不是崩溃、不是没批准 —— 是**判定阶段喂给模型的轨迹只有会话说开头 6000 字**，
而这两次 gate 分别在会话的第 21 轮和第 2 轮才触发，最近 13 小时的纠正与踩坑一个字都没进去。

模型自己在 `reviews.jsonl` 里把这件事说了出来：

> `"Only a compaction checkpoint and a completed design-doc edit are visible; ..."`

它看见的不是这段工作，是这段工作的**开头**。

## 1. 先确认「跑没跑」

`$DSH_HOME/harness/reviews.jsonl` 只有两条 —— 但这两条就是**真实的两次 gate 判定**，
各自对应一次真实的 `compaction/end`：

| # | 时间（本地） | 会话 | 触发 | `turnsSinceLastReview` | 结果 |
| ---: | --- | --- | --- | ---: | --- |
| 1 | 2026-12-07 07:14 | `session-0a4a6004` | `compact` | 21 | `declined` |
| 2 | 2026-12-08 05:10 | `session-6e58a761` | `compact` | 2 | `declined` |

自 2026-12-03 native 改造以来的每一次 compaction 都对应一条 review，**一条不漏**。
所以「没跑起来」这个说法要修正成：**它跑起来了，但只在 compaction 这一条腿上跑，而且看到的是错的窗口。**

## 2. 第一个问题：25 轮那条腿永远走不到

`driver.ts:99-105` 的计数是**进程内存**里的 `Map<string, SessionGateState>`（`driver.ts:85`），
重启即清零；只有一次 gate 真正跑完（成功或失败）才归零（`driver.ts:175`）。

本机 24 小时内有 **16 次启动**（`.artifacts/vivy-dsh-superagent-local-*.log`）。
会话跨重启继续，但计数器不跨。实测：

| 会话 | 总 `turn/end` | 跨重启间隙 >30min | gate 看到的 `turnsSinceLastReview` |
| --- | ---: | ---: | ---: |
| `session-0a4a6004` | 27 | 10 | **21** |
| `session-6e58a761` | 19 | 2 | **2** |

`turnInterval` 默认 25。53 个会话里只有 4 个总轮数 ≥25，而这 4 个又都被重启切碎。
**「25 轮」这条触发路径上线以来实际命中 0 次**；两条 review 全是 `compact` 触发。

`compact` 这条路本身很稀有：53 个会话里只有 10 个发生过 compaction，
其中落在 native 改造之后的只有 2 个 —— 正好就是这两次。

## 3. 第二个问题（真正的原因）：轨迹窗口取的是「最早」而不是「最近」

`store.ts:459` 的 `serializeTrajectory` 号称「tail-biased」，实际行为是：

### 3.1 逐字层几乎总是空的

`store.ts:481`：

```ts
if (text.length > cap) break      // cap: 助手 200 字 / 用户 300 字
```

从尾部往前扫，**遇到第一条超长消息就 `break`**，而不是「截断这条、继续往前」。
而 agent 的助手消息经常远超 200 字（本仓库实测最长 19,161 / 32,068 字），
于是**倒数第一条就 break**，逐字层 0 行。

用真实会话复现（surface `append`/`replace` 语义回放后再喂真实的 `lib/types/store.js`）：

| 指标 | 结果 |
| --- | --- |
| 有文本的会话（43 个） | 其中 **41 个（95%）** 的逐字层是 **0 行** |
| `session-6e58a761` 在 gate 时刻 | 12,000 预算 → 实际只产出 **6,000 字，逐字层 0 行** |

### 3.2 摘要层截的是头部

`store.ts:509`：

```ts
`${markerFor(body)}\n\n${digest.slice(0, body)}`   // 取最早的一段
```

两层叠加，结果是 gate 拿到的就是「**会话说开头那 6000 字**」，并且提示词里还诚实地写着
`(truncated, showing the first 5941 characters of 29717)`。

### 3.3 这 6000 字里有多少是真正的工作

`session-6e58a761`（gate 于 2026-12-08 05:10 触发）：

| 内容 | 占 6000 字窗口 |
| --- | ---: |
| 注入的运行时上下文（`runtime-context` / `time-context` / `agent-instructions` / `skill-catalog`） | **39%** |
| 只有工具调用、没有正文的助手轮 | **28%** |
| 真正的工作正文 | **27%** |

**时间盲区**：窗口覆盖 2026-12-07 15:33 → 16:10（37 分钟），
而 gate 在次日 05:10 才跑 —— **看不见最近 13 小时**，占该会话 17.2 小时长度的 96.7%。

`session-0a4a6004` 更极端：compaction 之后 surface 被 `replace` 折叠成一个 checkpoint，
gate 只看到 **2 条消息 / 522 字**（一条助手正文 + 一段 checkpoint 提示），
它的 rationale 原话「Only a compaction checkpoint … is visible」就是对这件事的准确描述。

### 3.4 空行也在占位

助手消息里「只有 reasoning / 只有 tool-call、没有 text」的轮次，`store.ts:479` 的
`if (!text.trim()) continue` 只挡在**逐字层**；摘要层 `digestOf()` 仍会给它渲染一行
`[assistant] ` 空行。`session-6e58a761` 的摘要里有 **143 行**这种空行，
`session-0a4a6004` 有 538 行（占该会话摘要的绝大部分）。

## 4. 顺带查出来的两个「成功也会被记成失败」

### 4.1 技能候选成功入库，面板记 `执行失败`

`coordinator.ts:477` 在技能候选**成功暂存**后返回
`failedAt: 'approval'` + `code: 'human-approval-required'`（这是预期内的「等人批」）。
`driver.ts:275` 的 `auditForExecution` 只要有 `execution.error` 就判 `failed`：

```js
// 用 src/driver.ts:275 的同一逻辑，喂 coordinator.ts:477 的真实成功返回
auditForExecution(stagedResult) → outcome: 'failed'
面板标签 → 「执行失败」
```

后果：**第一次真正产出技能候选的那天，面板会显示「执行失败」**，
而候选其实正躺在「审批」里等人批。这正是「看起来从没跑起来」最容易复发的形态。

### 4.2 失败的 compaction 也会启动 gate

`driver.ts:112` 只看 `event.type === 'compaction/end'`，不看 `event.data.error`。
实测 58 次 `compaction/end` 里有 **4 次是失败的**（`Request timed out.` / `524` / `Connection error.`）。
失败的 compaction 往往意味着上下文根本没被折叠，这时起 gate 看到的是半截状态。

## 5. 结论分层

| 层 | 状态 | 依据 |
| --- | --- | --- |
| 调度/触发 | 🟡 能跑，但只有 compaction 一条腿；25 轮那条从不命中（重启清零） | `reviews.jsonl` 2 条全 `compact`；16 次重启 |
| 判定输入 | 🔴 **错的窗口**：最早 6000 字 / 逐字层 95% 为空 / 27% 是正文 / 盲 13 小时 | 真实 `lib/types/store.js` 回放 |
| 判定输出 | ✅ 逻辑正常，两次都是合理的 `declined`（喂错了当然拒） | rationale 与窗口一致 |
| 成功后可见性 | 🔴 成功暂存被记成「执行失败」 | `auditForExecution` 复算 |
| 人工批准 | ✅ 链路在（`pending()` / 审批面板）——但还没有过真实的成功候选 | `candidates/` 里唯一一条是 12-01 的旧 Dream 候选 |

## 6. 最小修法（合计约 40 行，全部在 `plugins/dsh-continual-harness/src/`）

1. **`store.ts:481`**：`break` → 截断该条后继续，并剔除空/纯工具轮。逐字层才有东西。
2. **`store.ts:509`**：`digest.slice(0, body)` → `slice(-body)`（真正的 tail-biased），
   通知文字改成「省略了较早的 N 字」。
3. **`store.ts` 摘要层**：跳过「无 text、无 tool-call」的助手消息，别渲染空行。
4. **`store.ts`**：`runtime-context` / `time-context` / `agent-instructions` / `skill-catalog`
   这类注入消息不进摘要层（它们每轮都一样，是纯噪声）。
5. **`driver.ts:112`**：`compaction/end` 带 `error` 时不启动 gate。
6. **`driver.ts:275`**：`commitStatus==='not-committed' && approval==='pending'`（技能已暂存）
   → 记 `staged`（新 outcome，面板显示「已产出候选，待批」），不记 `failed`。

**不做的事**：不动 12,000 的预算、不动 20 分钟冷却、不改 `turnInterval` 默认值、
不把计数器持久化（重启清零只是「少触发」，不是「判错」；先修判错，触发面等修完再看是否需要）。
`turnInterval` 是否改为按 compaction 为主的策略，等前 6 条修完、真的出现过一次 `staged` 之后再谈。

## 7. 溯源：这是上游原版自带的缺陷，不是我们改出来的

主人 2026-12-08 追问：「我记得之前已经说过我们 dsh continualharness 已经全量切换到过去的原始版本了，
为什么还是出现这个老问题」。查证结果 —— **两件事都成立，而且不矛盾**：

### 7.1 确实就在原始版本上

```
根仓记录的指针   160000 commit a7bd5426…  plugins/dsh-continual-harness
子仓实际 HEAD    a7bd5426…
origin/main      a7bd5426…
子仓工作区       干净（git status 空）
```

`git rev-list --count origin/main..HEAD` = 0，`HEAD..origin/main` = 0。**就是原版，一字未改。**

### 7.2 但原版自己就带着这四行

`git blame` 逐行溯源（全部指向同一个快照提交 `d270109 chore: 作为独立仓库导入`，2026-11-08）：

| 位置 | 缺陷 | 出自 |
| --- | --- | --- |
| `store.ts:481` | `if (text.length > cap) break` | `d270109`（导入快照） |
| `store.ts:509` | `digest.slice(0, body)` 取头部 | `d270109` |
| `driver.ts:103-105` | 计数器为进程内存、重启清零 | `d270109` |
| `driver.ts:112` | 不看 `compaction/end` 的 `error` | `d270109` |
| `driver.ts:283-289` | 有 `error` 即判 `failed` | `d270109` |

`store.ts` 之后只有两次提交（`6787f83` / `f729ac4`），两次都没碰 `serializeTrajectory`、
`TRAJECTORY_ROLE_CAPS`、`signalBudget`（grep 计数为 0）；`driver.ts` 自导入以来**一次都没改过**。

**所以「老问题重现」这个描述不准确 —— 它不是重现，是从来没有被修过。**
2026-12-03 那次「全量切回原版」（`docs/logs/2026-12-evolution-consolidation/`）解决的是**另一个问题**：
删掉重复的第二段补丁生成器、让技能精炼改走 native coordinator。
那次切换是成功的、也是对的；它只是**没有、也不可能**修掉上游原版自带的轨迹截断 bug。

一句话：**「回到原版」≠「回到一个正确的实现」。原版本身就是带 bug 的。**

### 7.3 为什么上游自己的测试一直是绿的

`tests/store.spec.ts:736` 那条用例把**超长消息放在最前、短消息放在最近**：

```ts
session.append('user/message', … 'old-' + 'x'.repeat(2000))   // 超长，但在最前
session.append('user/message', … 'recent prompt')             // 短，最近
```

`break` 从尾部往前扫，第一条（`recent prompt`）就通过，于是断言绿。
而真实会话里**最近那一轮常常是长的助手正文**（本机最长 32,068 字），第一条就 `break`。
于是：**测试覆盖了「超长消息在中间」的情形，恰好避开了「超长消息在尾部」——而那才是常态。**

用同一份算法喂两种顺序验证过：测试顺序 → 逐字层 `["recent prompt"]` ✅；真实顺序 → `[]` ❌。

### 7.4 还有一处自相矛盾

`README.md:31` 与 `:145` 都写着 **"tail-biased truncation"**，
而 `store.ts:509` 取的是 `slice(0, body)`。**上游代码和自己的规格说明是冲突的**，
按 README 的描述，现在的行为是错的。

## 8. 未验证

- 修完之后 gate 是否**真的会** approve 一次 —— 没有对照数据，只能说「喂正确的窗口是必要前提」。
- 逐字层恢复后单次 gate 的输入字数会从 6,000 涨到接近 12,000（预算上限），
  真实模型延迟变化未测（历史单次 `complete` 有 120s deadline）。
- 未重启验证：本报告全部结论来自对磁盘上真实会话日志的回放 + 真实的 `lib/types/store.js`，
  **没有**在运行中的宿主里打点观察。
