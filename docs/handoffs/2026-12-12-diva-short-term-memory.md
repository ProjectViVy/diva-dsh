# Handoff Brief — DIVA / DSH 短期记忆与工作上下文架构现状

> 写于 2026-12-12 约 19:00（Asia/Shanghai），对象：**场外 agent**（不读本仓库会话史也能接手）。
> 本文只描述**本机这份 checkout 的现状**：`C:\Users\Administrator\Desktop\diva-dsh`。
> 标「推断」的是按代码读出来的、尚未实测结论；标「未知」的是没人核过。
> 配套调研包：`docs/research/DIVA-DSH-无限上下文调研/`（00 索引 + 01–06 外部项目 + 07 内部设计稿 v0.1，**设计稿未开工**）。

---

## 1. Handoff Type

- **主：Research** —— 接手方要理解「今天一轮对话的记忆是怎么进、怎么写、怎么被换掉」，再判断 07 的设计稿哪一段能落。
- **副：Delegation** —— 交付物是「短期记忆 / 无限上下文」的下一步设计与实现切片；边界见 §3。
- 不是 continuation：本轮没有半截改动。但**工作树本来就不干净**：写本文时 `git status` 显示 `docs/` 下有多处既有未提交修改（`architecture.md`、`daily-work-board.md` 等）和一堆未跟踪的 `docs/logs/*` 目录，都不是本文产生的。接手方别把别人的未提交改动当成自己的基线。

## 2. Goal

主人的原话是「看一下调研结果，然后交接一份 diva 短期记忆架构现状文档给一个场外 agent」。
实际期望的产出：**一份能独立成立的现状说明**，让接手方能回答三个问题而不回问：

1. 现在一轮对话结束时到底写了什么、写到哪里、谁先谁后、失败了会怎样？
2. 上下文里**常驻的是哪几段**、多大、多久刷新一次、什么时候会失效？
3. 工作窗被压掉之后，什么接得住、什么接不住？距 07 设计稿还差哪几块？

## 3. Scope And Boundaries

**Own（本文覆盖）**
- 宿主侧工作窗与压缩：DSH 会话日志、token-meter、compaction-basic、`/compact`、tool-result-pruner、image-offload。
- 活跃记忆（ActMem）与每轮摘要卡：`plugins/memory` + `plugins/dsh-actmem-recap`。
- 长期归档与检索：`plugins/dsh-mempalace`。
- 决策插槽：`plugins/capability-hub` 的 `decide('decision', …)`。
- 上述链路的真实配置文件、数据文件与已知缺口。

**Do not touch（红线，见根 `AGENTS.md` §5）**
- `deepseek-harness/`、`superagent/`、`plugins/surfcore/` 三个上游仓只读；要改行为走 `patches/`、`scripts/lib/surfcore-*.mjs` 或插件。
- 不提交凭据、不提交 `.gitignore` 已排除的资产、不做不可逆删除。
- 不自动提交（用户说提交才提交）。

**Out of scope**
- 人格（`dsh-laputa`）、心流（`dsh-heartflow`）、进化（`dsh-evolution`）、QQ/B 站渠道（`dsh-surfchannel` + `surfcore`）。
- 长期记忆的评测口径细节（见调研包 05）与云端向量选型（见 `docs/architecture.md` §10.4）。

## 4. Current State

### 4.1 已完成、在本机运行中（不是设计，是装载中的代码）

- **四层写入链路**（2026-12-11 起）：每轮 `turn/end` 写「原始问答 → 宫殿条目 → 摘要卡」三样，各归其位。
- **分诊 skip/new**（12-12）：寒暄/打断/无新信息的轮次不写卡、不写条目，原话仍进 raw，内容由下一张卡吸收；判定走世界网关决策插槽，失败回退 `new`。
- **无自动召回**：`mempalace:recall` 与 `system-prompt/assemble` 召回注入已删，只剩房间目录 + 手动检索。
- **聊天窗口里的卡**：`conversation.chat.turnTail` order 5，只读接口 `GET /dsh-actmem-recap/api/cards`。
- **面板**：记忆面板「概览 / 记忆卡 / 设置」，列表优先、按 `createdAt` 降序（DV-MEM-016，**等主人重启验收**）。

### 4.2 进行中 / 待验收（都在等一次重启 + Ctrl+F5）

| 条目 | 状态 | 卡在哪 |
| --- | --- | --- |
| DV-MEM-016 记忆列表排序 + 筛选 + 布局 | waiting-user | 实现在盘，未重启 3082 |
| DV-MEM-015 分诊 skip/new + raw 写错修复 + 写卡失败终态 | waiting-user | 同上 |
| DV-MEM-014 聊天窗口末尾记忆卡 | waiting-user | 同上 |
| DV-MEM-013 记忆四层闭环 | waiting-user | 13 张卡真机跑通，三处预算/条数问题已修，待再重启 |

### 4.3 未开始

- 07 设计稿的全部落地项：ActMem 有预算的常驻视图、本地可逆卸载、无全文摘要换窗、统一提交门（`plan→verify→install`）。**一行代码都没写**。

### 4.4 阻塞

- 无硬阻塞。软阻塞：DIVA 一期要多条链同时欠「重启验收」，任何改动前先看 `TODOLIST.md` 的 `## NOW`，别撞车。

## 5. Key Context

### 5.1 调研包说了什么（一句话版）

| 报告 | 机制 | 对 DIVA 的可用结论 |
| --- | --- | --- |
| 01 Weave | 小切折叠 → 带来源审计的检查点 | **借**：原话与派生视图分开；归档失败保留原窗口。**不借**：文本覆盖率 ≠ 授权判定 |
| 02 CREMATOR | 可回取裁剪 + 删除理由可验 | **借**：「冗余删除」要证明新证据完整替代；「可逆卸载」只改窗口留指针 |
| 03 Live Compact | 本地规则选已结束片段，短卡替换 | **借**：默认只卸已结束、可回查的工具输出；找不到合法段是正常结果 |
| 04 Jev | 模型分别判「调用」「结果」价值 | **不照搬**：v1 不做；模型只给排序建议，不批准切割 |
| 05 Compaction Bench | 同题对照、配对评分、逐题落账 | **必须借**：三臂对照（完整上下文 / 可回查卸载 / 不可回查卸载），硬门不用均值抵扣 |
| 06 Codex `new_context` | 模型请求、宿主无摘要换窗 | **借**：换窗与持久化分开，新窗继承 ActMem 最新有效视图 |
| 07 内部架构 v0.1 | DIVA 自己的设计稿 | 见 §5.2，**未开工** |

七份报告的共性红线：**压缩不能重写授权**。旧许可即使被召回也不能复活；漏写不是撤回。

### 5.2 07 设计稿的五个构件（都还没有）

1. **ActMem 常驻视图**：按任务读有效活跃状态，编成一个小而稳定的块（`workKey`、`revision`、目标、有效约束含原文引用、关键决定、进度、未完成事项、证据路标），有独立预算、稳定排序、确定性渲染；保护项超预算就停，不静默截断。
2. **压缩状态机**：读快照 → 软水位本地可逆卸载（只动已落盘的大工具输出）→ 可选 Jev → 硬水位无全文摘要换窗 → 统一提交门 `plan(snapshot) → verify(plan) → install(expectedRevision)`。
3. **最小降级约定**：ActMem 落后于必须交接的轮次时，不以旧卡冒充最新卡；纯投影卸载可继续但不碰这批事件；顶不住就停。
4. **「不降智」验收五项**：约束没变 / 证据真能回来 / 工作没断 / 失败不丢状态 / 预算有上界。
5. **第一条纵切**：单任务单窗口，ActMem 常驻 → 卸载唯一工具证据 → 几轮后主动取回 → 无全文摘要换窗续做，另跑一次拒绝提交的反例。

### 5.3 现状与 07 的差距（接手方最该先看的）

| 07 要的 | 今天有什么 | 差在哪 |
| --- | --- | --- |
| 有预算的活跃视图 | 摘要卡块（最近 5 张 + 常驻）+ 房间目录 | 两者都是**叙述/索引**，不携带「目标 / 有效约束 / 未完成事项 / workKey / revision」这类工作状态 |
| 可逆卸载 | 宿主 `tool-result-pruner`（按字符阈值截头尾）+ `image-offload` | 不是「选择已落盘的大输出、留指针、可回查」；它改写模型可见结果，回查指针不是它的概念 |
| 无全文摘要换窗 | 宿主 `compaction-basic`：**带摘要**的检查点压缩，按水位自动触发 | 换窗与摘要绑在一起；07 要的是「用 ActMem 最新有效视图组装新窗、不写全历史摘要」 |
| 统一提交门 | 宿主 compaction 自己是一笔日志事务（`compaction/start → summary → end`） | 没有 ActMem 版本参与校验；`install(expectedRevision)` 不存在 |
| 状态交接失败语义 | 写卡失败写 `{failed:true}`、游标不前移、下一张卡补 | 只覆盖「写卡」；没有「换窗时交接不完整就保留旧窗并暂停」 |

## 6. Architecture And Code Map

### 6.1 三层，按「离模型多远」排

```
① 工作窗（宿主，逐字）        DSH session log + compaction-basic
        ↑ 压缩/换窗时由宿主决定保留哪些
② 活跃视图（每轮可写，常驻）  actmem:card (order 130)  ← plugins/memory
                              mempalace:index (order 132) ← plugins/dsh-mempalace
                              mempalace:policy (order 510)
③ 归档（按需检索）            MemPalace memories.db（房间=project，材料= topic）
```

### 6.2 一轮的写入顺序（`turn/end`，`plugins/dsh-actmem-recap`）

```
turn/end
  ├─ ① raw：他原话 + 我的回复，全文 → $DSH_HOME/actmem-recap/raw/YYYY-MM.jsonl
  │      （不调模型、最先写；写失败只告警，不让对话失败）
  ├─ ② 分诊：reason.kind !== 'completed' → 直接 skip（不花模型调用）
  │      否则 capabilityHub.decide('decision', …)（TypeSafe System One / 千问）
  │      解析失败/超时/调用失败 → 回退 'new'，记 decisions.jsonl
  │      skip → cards.jsonl 写墓碑 {turn, skipped:true, why}；recaps.jsonl 记 trigger:'skip'；游标前移
  └─ ③ 判 new：一次模型调用同时产出 gist（≤120 字）+ 六栏 points（who/did/said/saw/fact/meaning，≤4000 字）
         → 先写归档账本（写穿，archive_id = arch_card_<6位>_r<rev>）
         → 再写 ActMem 卡（`[房间 · 时间] #编号 摘要`）
         → 失败：cards.jsonl 写 {failed:true}，failures.jsonl 记因，游标不前移，下一张卡综合
```

- 编号 `#e4k2p`：`sha256(sessionId | turn)` → 6 位 base32，只由这两个值决定，重试幂等。
- 房间：模型每轮给 2–6 字，优先复用 `rooms.json`；上限 60，30 天不活动不进提示（记录不删）。
- 内部会话（`dream-` / `worker-` / `orchestrator-`）与子 agent 不写。

### 6.3 归档投递（ActMem → MemPalace，异步、有账本）

```
memory-card-retired.jsonl（append-only 账本，写穿行与退役行都进）
  → archive-outbox/pending/<archive_id>.json（ArchiveIntent）
  → MemPalace POST /archive（组件内部 IPC，token 走 $DSH_HOME/memory/runtime.json）
  → 回执写 receipts.jsonl → 删 intent
  → 冲突（同 id 不同 digest）进 conflict/，永不自动重试
```
幂等：`archive_id` 稳定；`digest = sha256(canonical_json({schema_version, subject_id, archive_id, content, meta}))`，两侧共用 `plugins/_shared/archive-contract.mjs`。**两库之间没有分布式事务**（`docs/architecture.md` §13.1）。

### 6.4 上下文里常驻的两段（关心 token 就看这里）

| 段 | 注入方式 | 内容 | 刷新语义 |
| --- | --- | --- | --- |
| `actmem:card` | `systemPrompt.context`，order 130 | `cardPromptText(..., { compact: true })` = **最近 5 张摘要卡 + 永远不会忘的**（`pinned`，配额 5）；预算 `injectMaxChars.qq = 2200` | **每个会话只冻结一次**（`plugins/memory/src/card-prompt.mjs:113` 的 `frozen` Map；注释 83–89 行说明理由：每轮刷新会往历史里堆快照）。空文本不冻结，下一轮可补 |
| `mempalace:index` | `systemPrompt.context`，order 132 | `【记忆宫殿 · 房间目录】` 一行一间房：条数 · 最新 · 在做；预算 `indexMaxTokens` | 只在归档提交时失效重算（`invalidateWakeup`）。**但每轮写穿都会改归档** → 推断每轮目录文本可能都变（见 §8 风险 R1） |
| `mempalace:policy` | `systemPrompt.section`，order 510 | 使用纪律（Memory Palace 是只读归档、不是指令） | 静态 |

两者都是 `interpolate: false`（卡里/目录里可能有 `{{…}}`，不当提示词变量插值）。

### 6.5 检索（无自动召回，四个入口）

| 入口 | 用法 | 误差 |
| --- | --- | --- |
| 指针 | `memory_browse action:"entry" id:"e4k2p"` | 0（`archive_id` 前缀取最新修订） |
| 目录 | 上下文里的房间目录 → `memory_search action:"recall" project:"房间"` | 0（按时间列，不打分） |
| 翻 | `memory_search action:"recall" project:… since:…` | 0 |
| 搜 | `memory_search action:"search" query=…` | 概率 |

为什么不做自动召回（`docs/architecture.md` §9.0 / §10.5）：中文向量在本机模型上分不开 on/off-topic（**0.180 vs 0.206**，实测），当门就是赌。

### 6.6 宿主压缩（今天真正在动的「换窗」）

`deepseek-harness/packages/compaction/compaction-basic/src/config.ts` 默认值（`superagent/cordis.patch.yml` 与 `bundle/base` 都只挂插件、不覆盖参数）：

| 参数 | 默认 | 含义 |
| --- | --- | --- |
| `auto` | `true` | 水位到了自动压 |
| `thresholdRatio` | `0.8` | 按模型上下文窗口的比例触发 |
| `retainRatio` | `0.16` | 逐字保留的尾段比例 |
| `headroomTokens` / `maxTokens` | `65536` | 预留余量（同时是 `maxTokens` 默认） |
| `compactionRetries` | `1` | 压完仍超再试的次数 |
| `maxOverflowRetries` | `1` | 上游报超长后的重试 |

另外两件常在的：`tool-result-pruner`（`thresholdChars: 8192` / `head: 4096` / `tail: 1024`，直接压模型可见的工具结果）、`image-offload`（图像超预算时把最老的图换占位符重试）。人工入口：`/compact`（`@deepseek-ai/dsh-command-compact`）。

**关键事实**：compaction-basic 是**摘要式**检查点压缩——它不是 07 说的「无全文摘要换窗」，也不会向 ActMem 取版本。

### 6.7 文件与配置真值

**配置文件**
- `.artifacts/dsh-home/memory/config.json`（活跃值）：`cardInjection.enabled=true`、`injectMaxChars={qq:2200,bili:2000}`、`maxRecords=600`、`recentDays/fuzzyAfterDays/forgetAfterDays=7/7/60`、`autoCompact=true`、`archiveOut` 默认开。
- `plugins/dsh-actmem-recap/cordis.patch.yml`（默认值，未覆盖）：`historyMaxTurns:3`、`historyMaxBytes:16000`、`maxTokens:3000`、`card.gistMaxChars:120`、`card.scope:'local'`、`decide.enabled:true`、`decide.maxTokens:200`、`decide.timeoutMs:20000`、`rooms.promptLimit:40`。
- `.artifacts/dsh-home/profiles/superagent-local/{package.json,cordis.patch.yml}`：bundle 列表与 web 端口 3082。

**数据文件**（`$DSH_HOME = .artifacts/dsh-home`）

| 路径 | 内容 | 本次实测 |
| --- | --- | --- |
| `actmem-recap/raw/raw-2026-12.jsonl` | 原始问答全文 | 179,047 B |
| `actmem-recap/cards.jsonl` | 每轮卡（gist/points/tools；skip 墓碑；failed 终态） | 22 行 |
| `actmem-recap/decisions.jsonl` | 分诊审计（`decision/fallback/code/source/confidence/elapsedMs`） | 8 行；最后一条 `new / gateway / conf 0.76` |
| `actmem-recap/recaps.jsonl` | 覆盖游标与历史 | 185 行 |
| `actmem-recap/rooms.json` | 房间表 | 334 B |
| `memory/data/memory-card.json` | 活跃卡（含 5 个常驻位） | 504,339 B |
| `memory/data/memory-card-retired.jsonl` | 归档账本（append-only） | 361,002 B |
| `mempalace/memories.db` | 归档库（SQLite + 向量表） | 3,309,568 B |

**模型工具面**（模型手里现成的）：`memory_card_recall / remember / forget / propose_pin`（`plugins/memory`）；`memory_search / memory_browse / memory_fact / memory_diary`（`plugins/dsh-mempalace`）。常驻只能**提议**（`propose_pin`），人脸批才算——自动 pin 的路径被主动删过（`card-engine.mjs:1773`）。

## 7. Evidence And Verification

- **读过并据此写本文的文件**：`docs/architecture.md` §9–§10（284–470 行）；`plugins/dsh-actmem-recap/README.md` 全篇；`plugins/memory/README.md` 全篇；`plugins/memory/src/card-prompt.mjs`（60–188 行）；`plugins/dsh-mempalace/src/index.mjs`（85–130 行）；`plugins/dsh-mempalace/src/{config,service}.mjs` 命中段；`superagent/cordis.patch.yml`（72–111、177–193 行）；`deepseek-harness/packages/bundle/base/cordis.patch.yml`（330–459 行）；`deepseek-harness/packages/compaction/compaction-basic/src/config.ts` 全篇；TODOLIST `DV-MEM-011…016` 条目；调研包 00–07 全篇。
- **实测数字**：§6.7 表格里的行数与字节数（2026-12-12 约 19:00 读文件得到）。
- **没做的事**：没有改一行代码、没重启、没跑测试、没有新增/删除任何状态文件；`docs/research/DIVA-DSH-无限上下文调研/` 是从桌面拷进来的未跟踪副本。

## 8. Risks, Pitfalls, And Unknowns

### R1（推断，未实测）runtime-context 快照可能每轮追加
DSH 的 runtime context 是「内容变才发新快照、旧快照用 `append` 永不删」。摘要卡块按会话冻结，不会每轮变；但**房间目录跟着每轮的写穿条目变**（条数/最新/在做）。若属实，每轮会新增一份包含全部静态段的快照（历史里见过单份 ≈2.8KB）。DV-MEM-012 记的正是这个形状的老版本（那次是召回块一进一出）。
**先别改**：先用一次真机观察（同一会话连续 3 轮后看快照份数与体积）证实或证伪，再谈修法。老方案乙（改走 `agent.inject()` 每条独立消息）现在也适用。

### R2 长会话里卡片块会变旧
`actmem:card` 每会话只冻结一次 → 一个跑 200 轮的会话，上下文里那张卡还是开会话时的样子。会话内的延续靠对话本身，这只在「工作窗被压掉、模型要重新接上」时才疼，而那正是 07 要解决的问题。**这可能是 07 落地时第一个要动的地方。**

### R3 双库没有原子提交
写穿是「先归档账本、再写卡」。账本成功、卡失败 → 游标不前移、下一张卡补；卡成功、账本失败不可达（顺序决定）。MemPalace 侧未拿回执前，本地不报告已归档。跨库半成功可恢复，但不能说「一定一致」。

### R4 中文向量不可当门
`memory_search action:"search"` 是概率入口；on/off-topic 实测 0.180 vs 0.206。任何「检索命中就注入」的设计都会重现 12-11 拆掉的那条路。

### R5 压缩与记忆没有交接协议
compaction-basic 不知道 ActMem 的存在，ActMem 也不知道工作窗什么时候被换。今天系统能撑住，是因为「每轮都写、编号可回查、目录确定性」，而不是因为有交接约定。07 §4 的提交门就是补这个洞。

### 已知待修（都在 TODOLIST，别重复发现）
- `decisions.jsonl` 缺「网关失败码」：`source:"model"` 分不清「没接」与「失败回退」（DV-MEM-015 遗留）。
- 记忆面板/卡片的浏览器观感待重启验收（DV-MEM-014/015/016）。
- `tests/memory-plugin.test.mjs` 有 1 例红：`fs.symlinkSync` EPERM，Windows 沙箱夹具问题，与业务无关。

### Unknowns（别当已知用）
- 本机实际路由模型（`opendesign/deepseek-v4.1-flash`）的 `contextWindow` 声明值 → 80% 阈值折算成多少 token、本机是否真的触发过 compaction，都没实测。
- 冻结卡在宿主压缩之后是否还在上下文里（压缩只动「区间」，理论上不动已发的 runtime-context，**未验证**）。
- `archive-outbox` 当前真实积压（pending/conflict 计数）没数。
- 07 里「另一台机器/另一分支每轮 recap」那段是**别处的架构输入**，不是本机验收结论；本机核过的只有 `plugins/dsh-actmem-recap` 这一份代码。

### Assumptions
- 「短期记忆」按主人语境 = **工作窗 + 每轮卡 + 活跃视图**，不含长期知识索引（§10.2）。
- 接手方有权读本仓库文件，但不一定有 DSH 运行环境；标注「需重启验收」的项不要凭空宣称通过。

## 9. Next Actions（按优先级）

1. **先证实或证伪 R1**（半天内可做完，只读）：开一个会话连续 3 轮，看 session 日志里 `runtime-context` 快照的份数与单份体积；同时确认 `mempalace:index` 文本是否每轮变化。结论写进 `TODOLIST.md`，别直接改代码。
2. **给 07 定一条最小纵切**（设计，不写实现）：只做「ActMem 常驻视图（`workKey/revision/目标/有效约束/未完成事项`）+ 预算 + 稳定渲染」，先不碰卸载与换窗。理由：现状最缺的是「工作状态」而不是「省 token」，而卸载/换窗每加一层都要新证据。
3. **在常驻视图落盘前，先定读边界**：确认 DSH 给插件的注入面（`systemPrompt.context` 能带多大、能否按轮刷新而不堆快照）、原文定位/回读接口、以及宿主压缩的钩子（`compaction/*` 事件）是否够用。07 §6.2 就是这个动作。
4. **借 05 的评测台搭「跨窗继续」题**：撤回禁令/许可、旧工具证据、不能重复的副作用操作、归档写失败。四条题、三臂对照、逐题落账。
5. 需要动宿主行为时，**优先插件**；确实要改才进 `patches/`（根 `AGENTS.md` §1）。

## 10. Acceptance Criteria

接手方算「接住了」的判据：

- 能不看本文、照着文件把 §6.2 的顺序重述一遍，并说清「哪一步失败会怎样」。
- 能指出「宿主 compaction-basic」与「07 的无摘要换窗」是两件事，并说出差在哪三处（摘要、版本校验、交接失败语义）。
- R1 有明确结论（证实/证伪 + 证据路径），不是「可能吧」。
- 任何代码改动都带上匹配的验证命令输出；跑不了要写原因（根 `AGENTS.md` rulebook `validation-required`）。

## 11. Notes To The Receiving Agent

- **先读 `TODOLIST.md` 的 `## NOW`**，那是真正在做的事；本文是背景，不是任务队列。
- **这份仓库的规矩比一般项目硬**：上游三仓只读、不自动提交、删除要可回滚、交付要有日志四件套。动手前加载 `skills/more-faster-better-economical/SKILL.md`（多·快·好·省），产出要带「最简方案 + 一个备选 + 依据」。
- **别急着加机器**。现状的四层之所以站得住，是因为每层只做一件事、且都便宜（raw 不调模型、目录只在归档变时重算、卡只印索引）。任何新层先回答「它替掉了谁的活」。
- **压缩不是重点，交接才是重点**。07 的每一节最后都落回「换窗时哪些状态必须带过去、带不过去就停」。这一条比任何 token 数字都重要。
- 有疑问优先看 `docs/architecture.md` §9–§10 与两个插件的 README——它们是本仓库里被维护得最勤的现状文档。

Handoff complete.
