# SurfCore 退役后：还有什么独到设计值得迁回来

> 调研日期：2026-12-08 ｜ 触发：主人「surfcore 已经全量拆除，新架构落成之后，老 surfcore 还有什么独到设计值得迁移回来」
> 口径：只读核对，**本轮未改任何代码**。依据 = `plugins/surfcore` @ `7dc3888`（MIT，vivy-dsh fork）、
> `plugins/dsh-surfchannel`、`plugins/dsh-surfcore-adapter`、`plugins/dsh-heartflow`、
> `superagent/src/app/`、`deepseek-harness/packages/`。
> 同类前作：[`surfcore-purpose-mechanism.md`](surfcore-purpose-mechanism.md)（自主性）、
> [`surfcore-extensions-mechanism.md`](surfcore-extensions-mechanism.md)（可插拔边界）、
> [`surfcore-token-and-diagnostics.md`](surfcore-token-and-diagnostics.md)（预算与诊断）。
> 本文只回答一件事：**新架构没继承、而旧设计已经付过学费的那几块**。

---

## 0. 一句话结论

surfcore 的**架构**不值得迁回（心流 / ActMem / MemPalace / laputa 都比它干净），
但它的**踩坑记录**值钱：有 6 处是「旧代码已经因为具体故障改过一次，新代码目前是改之前的样子」。
其中 3 处会在真实链路上直接出事（隐私外发、配置丢失、请求 400），且**加起来不到 400 行**。

排序原则不是「哪个代码好」，而是**「不搬会不会出事，出事时看得见吗」**。

---

## 1. 先说清：这条链现在的真实状态

「全量拆除」完成的是**启动链**，不是**通道链**。以下三条不是设计债，是会让下文所有设计讨论失去前提的事实，
先列出来，避免在「架构已落成」的假设上做规划。

| # | 事实 | 证据 |
| --- | --- | --- |
| S1 | **QQ 工具面全部指向已死的桥接**。`mcp-qq.mjs` 有 **41 处** `agentApi()` 打 `127.0.0.1:3100`，而 3100 当前**无进程监听**（`lsof -iTCP:3100` 空）。42 个 `server.tool` 注册照旧，但每一次调用都会连接被拒。 | `src/qq/mcp-qq.mjs:108` `agentApiBase()` 默认 3100 |
| S2 | **web 搜索 MCP 一 import 就崩**。`mcp-web-search.mjs` 依赖 `./safe-fetch.js` 与 `./web-search.js`，这两个文件**没搬过来**。实测 `import` 抛 `ERR_MODULE_NOT_FOUND`。 | `node -e "import('./src/qq/mcp-web-search.mjs')"` |
| S3 | **`qq-core.mjs`（284 行，含独立收发/状态机）没有消费者**。`index.js` 只 import `egress/` 与 `ingress/`，`cordis.patch.yml` 不注册 MCP。 | `grep qq-core index.js cordis.patch.yml` = 0 命中 |

**这意味着**：现在 DSH 与 QQ 之间既没有入口（S1/S2）也没有本地收发自持（S3）。
下文第 2 节的建议在**接通之后**才有意义；同时也说明——**接通时就是搬这几块的最佳时机**，
因为它们补的正是「接通后会立刻遇到的坑」。

---

## 2. 值得迁回来的设计（按「不搬会不会出事」排序）

### P0-1 出站文本敏感信息审计（surfcore 20 处 → 新代码 0 处）

**旧设计**：`bridge.js` 里 `SENSITIVE_RE` 出现 **20 次**、`KNOWN_AGENT_TOKENS` **17 次**。
两个模块分工明确，且注释里写清了为什么必须两道：

- `SENSITIVE_RE`（启发式）：抓「长得像本机路径 / 像凭据赋值」的文本，**任何出站文本都能过**；
- `KNOWN_AGENT_TOKENS`（精确名单）：抓**已知的**会话令牌原文。32 位十六进制的裸令牌**不匹配**上面那条正则，
  只有精确名单能拦住。注释还明确写了「不要为了顺带覆盖把 `[0-9a-f]{32}` 加进正则」——
  表情 md5、图片 URL 本身就是 32-hex，加了会把正常消息整条拦掉。

**新代码**：`src/egress/egress.mjs` 对出站文本只做 `escapeCqText()`（把 `[CQ:` 换成全角）。
`SENSITIVE_RE` / `SECRET_TOKEN_RE` 在 egress **0 次**命中。

**最刺眼的一处**：`src/qq/mcp-qq.mjs:16-20` 的注释仍然写着

> 「出站文本的敏感信息拦截**统一由桥接负责**……因此 MCP 侧不再重复实现一遍」

并且 `import { SENSITIVE_RE }` 后**一次都没用**（`.test(` 出现 0 次）。
这句注释现在是一句**已经失效的保证**——桥接已经退役，而它承诺的审计没有任何人接手。
Superagent 侧只有 `checkedImText()`，且只对 `feishu` 生效。

**后果**：模型回复直接进 QQ 群 / B站私信，唯一的内容闸门是提示词里的「不许泄露」。
B站 是公开面，发出去收不回来。这不是「风格差异」，是**能力回退**。

**最小改法**：把 `src/qq/sensitive.mjs`（已搬过来了，21 行）接进 `egress.send()`，在 `ledger.attempt()` **之前**判定；
命中即 `return { outcome: 'gone' }` 并附可读原因（沿用现成的 `gone` 语义，不新增状态）。
精确名单那一半等 agent token 在本层有归属后再补，先做启发式那一半就能盖住最大面积。

---

### P0-2 状态文件损坏必须「大声失败」，不能静默覆盖

**旧设计**：`bridge.js:1428-1440`。原注释值得整段保留：

> `sessions.json` 读不动/读坏时必须**大声失败**，不能静默回落成空映射：
> 那会让每个 QQ 会话都拿到一个全新的 DSH 会话（上下文全丢），而紧接着的
> `saveState()` 会把这份空映射原子写回磁盘 —— 一次截断/占用/写满就变成永久丢失。

落法是 `stateWritable = false`：读失败后**整份状态转为只读**，`saveState()` 直接 return，
原文件保留等人来处理。

**新代码**：`src/channel/qq-core.mjs:115` 的 `createStateStore().read()` 在 `catch` 里直接
`return { paused: false, conversations: {} }`，且 `write()` 无条件写回。

**实测复现**（已跑，不是推测）：

```
写入截断文件 {"conversations":{"group:1":{"agentToken":"tok"}}
read()  → {"paused":false,"conversations":{}}
patch('group:2', …) 之后再读磁盘 → conversations 里只剩 group:2，group:1 永久消失
```

**后果**：一次截断/占用/写满 = 全部会话的 `agentToken` 与 seq 水位永久丢失。
比 surfcore 当年更糟的地方在于：这里丢的是**回程地址与令牌**，丢完之后 MCP 的 3 道闸
（`gate.mjs` 的 token 校验）会永久 403，而现象是「工具全都调不动」，看不出是状态文件坏的。

**最小改法**：`read()` 区分「不存在」（ENOENT，回落空白合理）与「存在但读不懂」（返回结果里带
`degraded: true`），`write()` 在 degraded 时抛错而不是覆盖。与旧实现语义完全一致，约 10 行。

---

### P0-3 截断不能劈开代理对（会把模型 API 打成 400）

**旧设计**：`src/safe-text.js`（74 行）+ `src/md-to-plain.js`。文件头记着一次真实故障：

> `text.slice(0, n)` 按 UTF-16 单元截断，如果第 n 个位置正好落在 emoji 中间，会留下孤立高位代理。
> 它能存进 JSON、能拼进提示词，但发给模型 API 时序列化出的请求体不合法，提供方直接回 400
> （DeepSeek 的响应里没有 error.message，客户端只看得到 "request failed (400)"）。

两道防线：`sliceHead` / `clipText` 治本，`wellFormed` / `deepWellFormed` 治标。

**新代码**：`src/egress/ingress.mjs` 三处（`:43 / :70 / :95`）都是同一个写法：

```js
`${body.slice(0, maxTextChars)}\n…（比这还长的 N 字被截断了）`
```

**实测复现**：`'😀'.repeat(10).slice(0,5)` 末位落在高位代理上，`TextEncoder` 编码成
`f0 9f 98 80 f0 9f 98 80 ef bf bd` —— 孤立代理被替换成 U+FFFD。

**后果**：群友发长消息（含 emoji）+ 超过 `maxIngestChars` 时，这条 fact 进入 InputEnvelope，
可能让**整轮请求** 400。而且是概率性的：取决于那条消息第 N 个码元恰好是不是 emoji。
这类故障最难查——「有时候能回，有时候整轮失败」。

**最小改法**：搬 `safe-text.js` 的 `sliceHead`（19 行，零依赖），三处 `slice` 换成它。
顺带 `md-to-plain.js`（117 行）也值得一起搬：egress 现在不做 Markdown → 纯文本转换，
模型输出的 `**粗体**`、``` 围栏会原样出现在 QQ 里——这在旧代码里是修过三轮的老问题
（O(n²) 正则导致卡事件循环、单星号斜体条件、跨行误匹配，注释里全有）。

---

### P1-1 故障分级与告警确认（gate-events，208 行零依赖）

**旧设计**：`src/gate-events.js`。核心不是「记录故障」，是**「级别不属于闸门」**：

- `classifyGateEvent()` 把「发生了什么」映射成 L0–L3。同一个闸门会因**重复次数 / 是否正在跑回合 / 影响面**升级；
- `dedupeKey` + `ackByDedupe()`：故障恢复后**自动确认**旧告警（SnowLuma 重连成功那条就是这么用的）；
- `safeEvidence()` 自动脱敏 token/secret/password 类键（正则 5 个词，够用）。

**新代码**：DSH/Superagent 有 `Source.report({state, detail})`，但**只有状态**：
没有分级、没有去重、没有确认。`dsh-surfchannel` 的 `report('ready'|'error')` 就是它的全部。

**后果**：不是「坏了不知道」，是「坏了和正常一样安静」。这正是
[`surfcore-token-and-diagnostics.md`](surfcore-token-and-diagnostics.md) §3.3 判定的「唯一空缺」，至今没填。

**依据**：这是**唯一零依赖**的一块（只用 `node:fs` / `node:path` / `node:crypto`），
且它的判据是纯函数，可以整份照搬而不带走任何 surfcore 语义。
`plugins/surfcore/scripts/test-gate-events.mjs` 也还在，37 条断言可以直接作为验收基线。

---

### P1-2 上线补历史（水位法，144 行）

**旧设计**：`src/history-catchup.js`。问题定义得很准：

> 桥接/QQ 掉线期间，SnowLuma 不会把消息补发过来；这些消息只存在 QQ 的历史记录里。

做法是取三者的最大值当水位（最近消息时间、本地已读、断线时刻），只并入「水位之后、本地没存过」的，
三个目的分别是：不重复灌进未读、不把几小时前的旧消息当成刚发生、断线重连风暴时不反复请求。

**新代码**：`createReceiver()` 只做「连上、归一、emit、退避重连」。**断线期间的消息直接丢**，
没有水位、没有补取（`catchup` / `watermark` 在 surfchannel 全仓 0 命中）。

**后果**：与心流 D5「群聊完整落盘，一条不漏」**直接冲突**——漏的就是掉线窗口。
落盘文件会看起来连续，实际上中间少一段，而且没有任何标记说明少过。

**最小改法**：先只做「重连后拉一次 `get_group_msg_history` 补齐水位之后」，
并按 `maxAgeMinutes` 丢弃过旧的。这是旧代码里最值钱的一半，另一半（`wake` 决策）属于心流，不该搬。

---

### P1-3 出站长停机补发（outbox 语义，不是 outbox 代码）

**旧设计**：`src/outbox.js`（138 行）。`TTL 24h` / `max 60` / `maxTries 12`，
在**连接类失败**时暂存，账号上线后按序补发。

**新代码**：Superagent 已经有 `app/outbox.ts` + `effects.ts`，`retry: [5000, 300_000]`，
`FAILURES_BEFORE_ERROR = 3`。**不是没有，是语义不同**：3 次失败就判 error，退避封顶 5 分钟。

**判断**：这不是「搬代码」，是**「要不要一档长停机语义」的决策**。
如果 QQ 网关一晚没起，现在那批回执会全部落在 error，而旧设计会等 24 小时。
要不要这样做，取决于「宁可漏回还是宁可隔夜回」——这是产品判断，不是技术判断。**需要主人拍板**。

**建议先不做**。理由：隔夜补发一条「在吗」比不发更糟；而且 Superagent 的 Receipt 已经是权威账本，
再加一层暂存会出现「两个地方都记着这条消息」。

---

### P2 其它值得记但不必现在搬

| 设计 | 位置 | 为什么还成立 | 现在不搬的理由 |
| --- | --- | --- | --- |
| 单实例锁（`wx` 建锁 + PID 存活 + 端口占用二次判据） | `bridge.js` `acquireLock` | surfchannel **没有任何锁**；两个 profile 共享 `DSH_HOME` 时会双发 | 当前只有一个宿主进程；等症状出现再上 |
| 「当前称呼」只在当前会话生效（`callname.js`，36 行） | `src/callname.js` | 旧 bug：主人被叫成「琳琳」（他对象的称呼），根因是称呼没按人归属。**新代码里 align 有 label，但没有任何东西把它注入提示词** | 纯函数 36 行，可以随时搬；但注入点要等心流/主会话接线定了 |
| 出站身份闸（B站公开面不许出现 QQ 号 / mid） | `tools/lib/outbound-guard.mjs` | **只挂在 `tools/commands/*`（CLI），不在 egress 路径上**。现在 B站 出口只有私信，风险尚可 | 一旦补上「B站 评论出入口」（已知缺口），这条必须同步上；届时是公开面 |
| 人格超预算时**按层降级**而不是抛错 | `src/persona-layers.js` | 超预算先砍日常、再砍场景、核心优先 | laputa 现在直接 `throw persona_character_budget_exceeded`。抛错更诚实（不静默丢人格），**旧设计更好用但更危险**，不建议换 |
| 每次检查必须带 `fix`（四参数签名） | `lib/doctor.js` | 「报故障必须同时说怎么修」 | 检查项本身全作废；等有诊断面时再定形状 |

---

## 3. 确认**不要**迁回的（防止后人考古时重开）

| 模块 | 行数 | 为什么不搬 |
| --- | --- | --- |
| `token-ledger.js` | 1193 | DSH `tokenMeter` 的 `tokenUsage` projection 已做完同一件事（幂等折叠 `(turn, step, retry)`）。旧代码重造它只是因为桥接是**独立进程**看不到 `ctx.get('tokenMeter')`；同进程这个理由不成立 |
| `dsh-health.js` | 52 | 有实测路径 bug：默认扫 `~/.dsh/profiles`，本模板 `DSH_HOME` 在 `.artifacts/dsh-home`，**一直在扫真实 `~/.dsh`**，已在 `gate-events.jsonl` 写了 3 条 L2 误报（DV-OPS-026）。上游补了参数但**没有调用方传它** |
| `extensions.js` / `platforms.js` | 452 | 从上线到拆除**一个扩展包、一个自定义平台都没装过**。为假想未来付费的完整样本，见 `surfcore-extensions-mechanism.md` §3.6 |
| `purpose` 的 `select` / `fire` / `planNextFire` | ~700 | 用评分替模型挑目的，与心流 D1 正面冲突。2026-12-07 实测：一句安抚话把 `idle` 从 30% 推到 98%——有倾向性的评分只会更糟 |
| `token-guard.js` 的唤醒配额 | 137 | 按 `private:` / `group:` 分档，是**渠道闸门**不是本体预算；心流的 `maxDecisionsPerDay` 是另一个维度（全局决策数），不冲突也不必合并 |
| `session-rollover.js` | 136 | 「换会话省 token」的前提是历史全量重发；DSH 的 `compaction-basic` 在 base bundle 里 `auto: true` 默认开，press 语义已经不同 |
| 桌宠载体（`pet*.js`） | ~1000 | 已按主人要求彻底退役，不再有第二个载体 |

---

## 4. 唯一真正的「已设计但未实现」缺口

`docs/heartflow/design.md` §7.1 已明确认领的四组数据结构——
**驱动向量 / 目标假设 / 观察账本 / 闭环反馈**——**至今没有一行实现**。
`plugins/dsh-heartflow/src/` 只有 `flow/{decide,gate,measure,prompt,state}` 与 `world/{entry,ledger,pool}`，
`drives` / `observations` / `goals` 全仓 0 命中。

这不是本文建议的搬回项（心流自己会做），但它是**旧设计里唯一一处「判断力被重写了、数据结构没跟上」**的地方，
值得在排期时单列，别默认它已经完成。

其中 `观察账本` 的判据最反直觉、也最值钱：**同一素材重复出现才抬置信度，`seenIds` 保证旧素材不刷分**。
没有这一层，主动型 agent 会「看一眼就深深爱上」——这是旧代码注释里的原话，也是它被单独走出来一个模块的原因。

---

## 5. 建议的落地顺序（最简方案）

**方案**：先搬 P0 三件（合计约 **150 行**：`sensitive.mjs` 接线 ~15 行、`safe-text.js` 74 行 + 三处替换、`qq-core` degraded 改动 ~10 行），
与 S1/S2/S3 的接通**同一批**做——因为它们补的正是「接通后立刻会遇到的三类故障」，分开做等于先上线再修。
P1 两件（`gate-events` 208 行、`history-catchup` 144 行）单独一批，各自有独立测试可跑。

**备选**：只做 P0-3（代理对），因为它是唯一「不搬就一定会在某天 400」的一条，其余可以等真实故障触发。
代价是 P0-1 的隐私外发属于**不可逆**损失（B站 公开面发出去收不回来），不适合等。

**取舍依据**：P0 三件的共同特征是「旧代码为它改过一次、根因注释完整、新代码是改之前的样子」——
这是最划算的一类迁移：**不需要重新设计，只需要不重犯**。而 P1 两件是新能力，需要排期和验收。

**不建议做的**：整体搬 2700 行「预算 + 诊断」（会把 1193 行重复计量和 117 行作废检查项带回来），
或为了「完整性」把 `token-guard` / `session-rollover` 也拉进来（都不是本体职责）。

---

## 6. 验证方式（搬的时候照这个跑）

```bash
# P0-1：出站审计
node -e "…"   # 构造含 /Users/ 路径与 sk- 开头的文本 → send() 必须返回 gone，不回执 sent

# P0-2：损坏不覆盖
写入截断 JSON → read() 带 degraded → write() 抛错 → 磁盘原文件 sha256 不变

# P0-3：代理对
'😀'.repeat(10) 截到奇数位 → 输出不含孤立代理（Buffer 编码后无 ef bf bd）

# P1-1 / P1-2
plugins/surfcore/scripts/test-gate-events.mjs（37 条，可作基线）
重连场景：断线期间的 N 条消息，重连后按水位补齐且不重复
```

---

## 7. 未验证

- **真实 B站 / QQ 链路**：本轮全程离线核对。S1/S2/S3 是「静态事实」（进程不存在、模块 import 失败、无消费者），
  但「接通后审计是否真的拦得住」需要真机。
- **孤立代理是否真的 400**：只验证到「编码出不合法 UTF-8」这一步；DeepSeek 侧是否拒绝、以及拒绝时错误码是什么，
  旧注释说是 400 但那是桥接进程直接发 HTTP 时的观察，DSH 的请求组装路径不同，**没有实测**。
- **P1-3 的取舍**：本文给的是「先不做」，属于产品判断建议，不是技术结论，需主人拍板。
- **`compaction-basic` 的 `auto: true`** 是读 `config.ts` 默认值得到的，未核对本 profile 的实际生效配置
  （live profile 里没有 compaction 条目，走的是 base bundle 默认）。
