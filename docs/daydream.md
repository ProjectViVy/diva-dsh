# 白日梦（Daydream）

> **2026-12-03 改线：白日梦 = continual-harness 的会话内精炼。**
> 本文 §2–§12 描述的「无会话两段式窗口引擎」已退役并归档到 `plugins/dsh-evolution/retired/daydream/`；
> 现在的白日梦是 `plugins/dsh-continual-harness` 的 native planner：会话内一次模型调用、自动 gate（25 助手轮 /
> compaction + 20 分钟冷却）、技能候选经 owner 面板人批后发布。面板的「白日梦」页读的是
> `harness/{reviews.jsonl, refinements.jsonl, skill-owner/owner-state.json}`。
> 改线原因与执行记录：`docs/evolution-one-line.md`、`docs/logs/2026-12-evolution-consolidation/`。
> 以下保留为**历史设计记录**，其中的窗口、冻结条目、`daydream.authorize` 均已不存。
>
> **状态：v0.1.1 修复模型调用与失败可见（2026-12-03），待重启真机验收。** 主人 2026-12-02「开始做白日梦设计吧，我批准加这个新功能」。
> v0.1.0 的窗口**一次都没跑起来**：`ask()` 引用了未定义的裸 `llm`（`ReferenceError`），且失败只进日志不写 journal，
> 于是面板永远是空的。v0.1.1 改为 `ctx.get('llm')`、失败落盘为 `failed` 窗口、`minTurns` 改为跨轮累计。
> 实现见 §11；面板见 §12；验收见 `docs/logs/2026-12-evolution-daydream/v0.1.0-window/acceptance.md`、
> 修复记录见 `docs/logs/2026-12-daydream-runnable/v0.0.1-llm-and-failure/`。
> 前置修复（AutoDream 产不出候选）见 [autodream-cadence.md](autodream-cadence.md) §9。
> 相关：[AutoDream 频率分析](autodream-cadence.md) · [进化审批面板](evolution-approval-panel.md) · [Dream 执行器](dream-executor.md)
> 决策来源：主人 2026-12-02「加一个白日梦系统：一两分钟一次整理技能；AutoDream 名字不变、频率改一天两次；
> AutoDream 可以改人格和做复杂记忆整理，白日梦只出小步提案」。

## 1. 定位

**白日梦是"刚过去的这一小段"的技能审阅。** 它和 AutoDream 是同一条链上的两种粒度，不是两套东西：

| | 白日梦 | AutoDream（自动精炼） |
| --- | --- | --- |
| 单位 | 当前会话最近的一小段 | 跨会话的增量合成 |
| 材料 | 内存里就有，几 KB | 冻结快照 / 蒸馏后的 facts |
| 节拍 | 信号触发，墙钟下限约 90 秒 | 一天两次 |
| 形态 | **无工具、无会话的结构化调用**（2–5 秒） | 独立 Agent 会话（分钟级） |
| 产出 | 技能小步（patch 优先），每窗口 ≤1 条 | 人格提案 + 技能 + 复杂记忆整理 |
| 失败代价 | 忽略，下次再来 | 占槽位，需要快速收敛 |

两条线共用**同一个出口**：候选都进 [进化审批面板](evolution-approval-panel.md)，人工批准后才生效。
白日梦不提供任何自动发布路径。

## 2. 形态：为什么不做成会话

`docs/dream-executor.md` 里 Dream 走独立 Session，是因为它要翻 4 MB 材料、且必须没有写文件的工具
（2026-11-10 那次 worker 往仓库里写了 9 个 `.mjs` 和 4.9 MB dump）。白日梦没有这两个前提：

- 材料就在内存里（刚发生的几轮），不需要分页，也就不需要工具；
- 不需要工作目录，就不会污染仓库；
- 2–5 秒 vs 40–60 秒，才配得上高频节拍。

所以采用 `dsh-actmem-recap` 已经验证过的形态：`ctx.on('session/event')` 抓 `turn/end` →
一次隔离的 `ctx.llm.stream()` 结构化调用，不带工具、不带会话系统提示词、输出必须是单个 JSON、
未知字段判失败、失败降级不抛。

**副作用（好事）**：没有会话就不会出现在会话列表，也就不会被下一次审阅当成一手证据 ——
前面提的"`daydream-` 前缀要加进排除表"这个坑自动消失。**但如果哪天升级成会话形态，必须同时改**
`dream.mjs:90/119` 与 `temp.mjs:452` 的前缀表，否则会自我消化。

### 两段式调用

| 段 | 输入 | 输出 | 何时花 |
| --- | --- | --- | --- |
| ① 判定 | 材料 + 技能目录（id + description，不含全文） | `{shouldChange, skillId, reason, evidenceSeq[]}` | 每个窗口 |
| ② 生成 | 材料 + 目标技能全文（基线） | `{entry:{content,description}, summary}` | 仅 ① 命中 |

没命中就只有一笔、几百 token。这是"高频"能成立的前提。

## 3. 输入边界

与 recap 同一条隐私边界，**一处有意偏离**：

| 材料 | 取不取 | 说明 |
| --- | --- | --- |
| 用户提示（`source.kind === 'user'`） | ✅ 全文 | 纠正、偏好是第一类技能信号 |
| 助手正文 | ✅ 全文 | |
| 工具**调用** | ✅ 只取 `name` + 成功/失败 | 失败正是"该记进技能的坑" |
| 工具**结果** | ⚠️ 只取首行错误 ≤200 字 | **不取全文**：里面全是路径、代码、凭据残留 |
| 注入的运行时 / 时间上下文 | ❌ | |
| 推理块 | ❌ | |

窗口默认取最近 8 个已答问答单元、单条正文头尾摘录，总输入硬上限 8k tokens。

## 4. 触发

```text
turn/end 且会话不是内部会话（worker-/orchestrator-/dream-/eval-/subagent）
  且（累计工具调用 ≥ 10  或  累计用户轮 ≥ 3）
  且 距上次窗口 ≥ 90s
  且 当前窗口未在跑
→ 起一个窗口
```

- 用户发来新消息 → **立刻取消**正在跑的白日梦（Hermes 是等 120 秒再抢占，我们直接取消更省）。
- **计数口径**：`user/message` 只把**工具**计数归零，用户轮**跨轮累计**，直到窗口真的跑一次（成功或失败）才清零。
  所以 `minTurns` 是「自上次窗口以来累计 N 个用户轮」，`minToolCalls` 是「同一轮内的工具调用」——两者是**或**关系。
  v0.1.0 曾在 `user/message` 里把 `turns` 也清零，导致每轮恒为 1、`minTurns` 永不成立。
- 连续 N（默认 5）个窗口都是 no-op → 节流下限翻倍（90s → 180s → …，上限 10 分钟），
  一旦命中一次立即复位。避免"安静聊天时一直在开会"。
- 每个会话独立计时，重启后第一个 `turn/end` 只建立基线、不立刻补跑（沿用 recap 的做法）。

### 生命周期与并发

- **重载守卫**：AutoDream 用 `globalThis[Symbol.for('diva.autodream.started')]` 防重复起定时器
  （`dream.mjs` 末尾）；白日梦的 `session/event` 监听是 effect 持有的，热重载会拆掉重挂，
  但**正在跑的窗口**是内存态，会丢。约定：窗口内已发出的请求不可撤回，重载后该窗口按 `failed`
  记一笔（带 `reason: 'reloaded'`），不重试。
- **同一轮至多一个模型窗口**：`dsh-actmem-recap` 和白日梦都挂 `turn/end`，同一轮可能同时起两笔
  模型调用。两个插件之间没有共享状态通道（各自的 effect 独立），所以**不要假装能协调**：
  用时间错开——白日梦在 `turn/end` 之后**延迟 20 秒**再起窗口（recap 是即时的），并在这 20 秒里
  重新检查一遍节流条件（用户可能已经又发了一条）。宁可晚二十秒，不要在一轮里并发两笔。
- **与 AutoDream 不共享槽位**：两条道各自的 in-flight 集合；AutoDream 的长会话不阻塞白日梦，
  白日梦也不该让 AutoDream 报 `in_progress`。

## 5. 预算与产出

| 项 | 默认 |
| --- | --- |
| 每窗口调用次数 | ≤ 2 |
| 输入 / 输出 | ≤ 8k / ≤ 1.5k tokens |
| 每窗口产出 | ≤ 1 条技能候选 |
| 同一 skill 24h 内 | ≤ 3 条候选 |
| 每日本身 | ≤ 60 个窗口（可配） |
| 语言/格式校验失败 | 直接丢弃，不重试 |

产出规则（照 Hermes 的经验，见 `skill_review` 提示词）：

1. **先 patch 已加载/刚用过的技能**，没有合适的才考虑新建；
2. 新建必须是 class-level（一类工作），不是"这次踩过的这一个坑"；
3. 同一句教训出现两次是**一条**规则，不是两条；
4. 没有值得记的东西是**正常结果**，且必须是零成本的正常结果。

## 6. 存储：自己的、极小的 journal

```
$DSH_HOME/evolution/daydream/<subjectId>/manifest.json
```

```json
{
  "version": 1,
  "config": {"enabled": true, "minToolCalls": 10, "minTurns": 3, "throttleMs": 90000, "dailyWindows": 60},
  "sessions": {"<sessionId>": {"lastTurn": 41, "lastAt": "...", "quietStreak": 2}},
  "windows": [{"id": "daydream_…", "at": "...", "sessionId": "...", "turns": [38, 41],
               "verdict": "noop|staged|failed", "skillId": null, "candidateId": null, "refs": 12}]
}
```

**不存对话快照。** 只保留最近 200 个窗口，超出丢弃。这是对 AutoDream 那个 35 MB manifest 的直接教训
（它每次 `journal.update` 都重写全文，见 [autodream-cadence.md](autodream-cadence.md) §1.1）。

**和 AutoDream 用两份 journal、两条道**：白日梦 90 秒一次，若共用 AutoDream 的 journal，
按 35 MB 计算每天约 25 GB 写放大；共用 `inFlight` 闸门则两边互相饿死。

## 7. 与 owner 契约的接缝（2026-12-02 定为 A）

`SkillOwner.stageCandidate()` 要求 `subjectId` + `requestId` + `idempotencyKey` + 非空
`evidenceRefs`，且 `dream.mjs` 的 `authorize(input, 'skill:stage')` 只认**冻结 Dream 计划里**
出现过的候选摘要。白日梦没有 Dream 计划，直接照搬会被 authorize 拒掉。

两个选项：

| 选项 | 做法 | 取舍 |
| --- | --- | --- |
| **A（已采纳）** | 白日梦窗口先在自己的 journal 里冻结一条"拟提交条目"：`{requestId: daydream_…, skillId, entryDigest, refs}`；`authorize()` 扩展为也识别 daydream request，且摘要必须与冻结值一致 | 保持**单一授权器**，不新增绕过入口；改动集中在 `authorize()` 与新 journal |
| B（不采纳） | 给 SkillOwner 加 `stageCandidateFromDaydream()` 轻量入口 | 少改 authorize，但多了第二条信任路径，往后更容易长出第三条 |

选 A 的理由：owner 门禁的存在意义是"你冻了什么才能提什么"。白日梦没有计划，那就给它一个**冻结条目**
——形状比 Dream 的 plan 小得多，但语义完整，且审计链一致。

**证据引用沿用 Dream 的形状**：`event:` + 64 位小写十六进制（对事件内容取 sha256）。理由不是美观，
而是审批面板靠 `refs[].sessionId` 做会话归因，`SkillOwner.compactRefs()` 也只保留那六个字段；
白日梦另发明一种引用，会话 tab 就是空的，跨会话去重也没法做。

另一个必须做的：**幂等**。同一会话同一 `skillId` 同一 `entryDigest` 在 24h 内不得重复建候选
（用 `idempotencyKey = daydream:<sessionId>:<skillId>:<entryDigest>`，owner 本来就有幂等语义）。

## 8. 与其它组件的关系

| 组件 | 关系 |
| --- | --- |
| `dsh-actmem-recap` | 同样挂 `turn/end`。recap 管记忆（人看得见的往来），白日梦管技能；两者**互不读取对方输出**，同一轮先后触发、不并发（见 §4 生命周期） |
| ActMem | **白日梦不碰记忆**。记忆只用现有四个工具（`memory_card_remember`/`recall`/`forget`/`propose_pin`），由会话模型自己调；常驻走 `propose_pin` 人批 |
| `dsh-continual-harness` | 不再注册按轮自动 refine（`driver.ts` 目前只在测试里注册）。白日梦是它的替代，且**必须复用**它的 `SkillOwner` 与审批面板，不另造写入路径 |
| AutoDream | 只做白日梦不碰的：人格与跨会话合成（记忆不经它，见 [autodream-cadence.md](autodream-cadence.md) §4·记忆边界）。两者候选撞到同一 `skillId` 时按审批面板的 supersede 规则处理 |
| 进化审批面板 | 白日梦候选的 `source` 一律标 `daydream`，面板按此分组与限流 |

## 9. 验收

- D1 连续 3 个 no-op 窗口后，节流下限翻倍；命中一次后复位。
- D2 用户新消息到达时，正在跑的白日梦被取消且不写 journal 的 `staged`。
- D3 工具输出全文**没有**进入任何一次请求（用打桩断言请求体里不含工具结果正文）。
- D4 同一 `skillId` + 同一 `entryDigest` 的白日梦候选只产生一条（幂等）。
- D5 未经 diff 展开的候选无法批准（与审批面板 A5 同一条）。
- D6 一个窗口最坏情况只发 2 次模型请求；no-op 只发 1 次。
- D7 白日梦从不产生会话，会话列表与证据扫描都不出现它的痕迹。
- D8 任何窗口失败（模型服务缺失、调用失败、重载中断）都以 `failed` + `reason` 出现在「最近窗口」，
  不会只留一行日志而让面板看起来像从未运行。

## 10. 已定与剩余未决

**已定（2026-12-02）**：owner 接缝选 A；证据引用复用 `event:<64 hex>`；白日梦不碰记忆。

剩余三条，都按下面的默认走，除非另有指示：

1. **"记住这个做法"立刻起窗口？** 默认**不做**特殊处理——这类话本来就会让本轮的工具/轮次计数
   增长，下一次 `turn/end` 自然覆盖；多一条特例就多一条要测的路径。
2. **模型路由**：默认**跟随会话最近一次路由的 provider/model**（`dsh-actmem-recap` 就是这么做的），
   不新增配置面。等实测出成本再考虑把审阅路由到便宜模型。
3. **技能候选的验证**：`DV-EV-014`（验证环境）仍未决，白日梦候选先只做**静态检查**（大小上限、
   frontmatter、`content` 非空、不覆盖用户同名技能），不做行为验证；面板上如实标注"未验证"。

## 11. 实现落点（v0.1.0）

| 文件 | 内容 |
| --- | --- |
| `plugins/dsh-evolution/src/daydream.mjs`（新） | `DAYDREAM_DEFAULTS`、`DaydreamJournal`、`windowCells`、两段式 `runWindow`、`freeze`/`authorize`、`record`、`status`/`config`、`startDaydreamSchedule` |
| `plugins/dsh-evolution/src/dream.mjs` | `DreamJournal` 加 `root` 参数（`dream` / `daydream` 共用同一套锁与原子写）；导出 `assetDigest`（owner 的摘要契约必须一致） |
| `plugins/dsh-evolution/src/internal.mjs` | `/dream/authorize` 按 `requestId` 前缀分派到 `daydream.authorize` —— **harness 侧零改动**，它本来就只调这一个回调 |
| `plugins/dsh-evolution/src/index.mjs` | 构造 daydream service、挂 `startDaydreamSchedule`、把 service 传给 HTTP 与 IPC。**不把 `llm` 加进 inject**：模型服务经 `ctx.get('llm')` 读取，缺失时只记一条 `failed` 窗口（`DAYDREAM_NO_LLM`），不让整个进化插件挂掉 |
| `plugins/dsh-evolution/src/http.mjs` | `GET /daydream`（状态 + 最近 20 窗口 + 当日计数）、`POST /daydream/config`（白名单校验） |
| 测试 | `plugins/dsh-evolution/tests/daydream.test.mjs` 11 例（含真实 `ask` 路径、失败落盘、3 轮触发）；`tests/daydream-evolution.test.mjs` 把它并入根仓套件 |

实现与上文设计的五处偏差（都更省或更稳）：

1. **不做会话**，也就没有 `daydream-` 前缀问题——只有 `windowCells` 里一条 `INTERNAL` 正则防未来回归。
2. **`sessionId` 前缀分派**取代了"第二个 authorize 入口"：owner 的授权回调地址不变，改的是 evolution 的分派。
3. **`expectedDigest` 来自 owner 的 `/status`**：patch 必须绑定它读到的那一版，否则发布时会被 `Skill baseline conflict` 拒。
4. **配置是活的**：`/daydream/config` 改完后调度器下一次判据就读到（`settings()` 缓存），不是写死在常量里。
5. **模型服务经 `ctx.get('llm')` 读取，失败窗口落盘**（v0.1.1，2026-12-03）：v0.1.0 的 `ask()` 引用了未定义的裸 `llm`，
   任何窗口都会 `ReferenceError`；而 `.catch` 只 `logger.warn`、不写 journal，于是面板上「从未触发 / 跳过 / 失败」完全同形。
   现在缺服务时抛 `DAYDREAM_NO_LLM`，失败也以 `failed` + `reason` 进「最近窗口」。

一处必须记住的坑：**已发布的 harness 技能也住在 `$DSH_HOME/skills/`**，和手写技能同目录。判定归属只能靠 owner 的 `/status`，不能只看目录名——否则要么挡住改自己的技能，要么让人写技能被覆盖。AutoDream 的 `catalogEntries()` 与白日梦的 `catalog()` 都按这条实现。

## 12. 面板（v0.2.0）

进化面板新增「白日梦」tab（`plugins/dsh-evolution/src/client.js` 的 `DaydreamTab`），三张卡：

| 卡 | 内容 |
| --- | --- |
| 运行状态 | 开启/关闭 · 今日 `N/上限` 个窗口 · 涉及会话数 · 最近窗口时间 · 信号门槛 · 节流与让位秒数 |
| 设置 | `enabled` / `minToolCalls` / `minTurns` / 节流（秒，保存时换算回毫秒）/ `dailyWindows`；只提交白名单字段 |
| 最近窗口 | 时间 · verdict（无事可记/已产出候选/已拒绝/失败/跳过）· `skillId` · 调用次数 · 材料条数 · 耗时 · `candidateId` · `reason` |

空态写明「正常聊到 3 轮对话或 10 次工具调用、停手 90 秒后这里会出现第一条」——一个没有条目的面板最该说清什么时候会有。

配置是活的：保存后调度器下一次判据即读到，不需要重启。
