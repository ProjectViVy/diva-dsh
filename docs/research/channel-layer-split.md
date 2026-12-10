# 渠道层拆分与 SurfCore 溶解（结构讨论稿）

> 日期：2026-12-03 ｜ 性质：结构讨论，**零代码/零配置改动**
> **2026-12-03 05:1x 三次修订**：唤醒归《心流》+ agent 自己决定，通道拆成**会话面 + 工具面**（像手机）。见 [channel-two-faces.md](channel-two-faces.md)；本文 §2 的"唤醒/沉睡/收尾归 scheduler"与 §5 阶段均以新文为准。
> **2026-12-03 03:1x 修订**：唤醒/沉睡/收尾/额度/主动/早安/目的/B站生物钟统一归 `dsh-scheduler`（见 [scheduler-layer.md](scheduler-layer.md)）；本文 §1/§2 已据此更新，**§5 的阶段顺序以新文 §4 的 E0–E6 为准**（先调度、后通道）。
> 主人 2026-12-03 02:5x 提出的结构：①渠道拆成 `dsh-im` 与 `surfcore-im`，后者继承 SurfCore 原来的渠道；②SurfCore 的机制逐块吸收进 DIVA（记忆卡、ASR/TTS 已拆），**最终不再存在一个完整的 SurfCore**。
> 前序：[im-capability-comparison.md](im-capability-comparison.md)、[im-channel-revival.md](im-channel-revival.md)

## 0. 结论

1. **方向成立，而且比"留一个冻结的 SurfCore"更省。** 现在真正贵的是：16k 行桥接 + 9 个锚点补丁 + 一整套只有读源码才能理解的社交护栏，而上游已经不会再修。把它拆成"一个薄通道 + 一组我们已有的插件"，是把不可控遗产换成可控代码；不拆则永远背着一座不能升级的桥。
2. **但「拆渠道」和「拆机制」必须分成两条独立的时间线。** 渠道拆错 → 双回复、双会话权威、群里刷屏被踢；机制拆错 → 记忆/人格/语音各自为政。两者混在一次里做，会同时踩两边的雷。
3. **结构上我建议收窄一处：不是"两个渠道插件"，而是"一个通道契约 + 两个 provider"。** `dsh-im` 是第三方、自带会话与审批，我们只能当它存在；`surfcore-im` 必须与它**同层**（IM 会话 ↔ DSH Session），而不是又变回编排器的 SourceKind——否则两条通道语义不同，日后每加一个渠道都要写一遍适配。
4. **`surfcore-im` 只装三样东西**：OneBot 传输（SnowLuma 连接/收发/媒体原语）、QQ 会话态（绑定/队列/唤醒/沉睡/收尾/额度）、QQ 动作面（精简 `qq_*`）。其余全部外移：人格→Laputa，记忆→ActMem/MemPalace，语音/ASR→已有插件，主动→编排器，B站→独立插件或退役，控制台→退役。
5. **最后一步不是"SurfCore 还在但很薄"，而是"SurfCore 变成源码参考库"**：fork 只作归档（`third-party/` 或 `.workspace/`），不再挂载、不再有锚点补丁。这才是"不再存在完整独立 SurfCore"的字面含义，也是把 9 文件补丁层归零的唯一路径。

## 1. 目标形态

```
DSH 插件层（我们拥有）
├─ dsh-im（第三方，vendored）        13 平台 · 自带会话/审批/媒体 · 只使用不改内部
├─ dsh-scheduler（新，通道无关）     时钟 + 策略/状态 + 预算裁决 + 出口编排
│    └─ jobs: qq-wake / greeting / purpose / proactive / bili-biorhythm
├─ dsh-cost（新，小）                usage ledger + 预算；scheduler 与通道共读
├─ surfcore-im（新，自有仓）          QQ 通道 provider（**只收发，不带定时器**）
│    ├─ transport   OneBot v11（HTTP/WS，token 自发现）
│    └─ tools       qq_send / qq_reply / qq_sticker / qq_poke / qq_voice / qq_history / qq_unread
├─ dsh-channel-bridge（新，很小）     把 dsh-im 的出站/身份/审批包成同一个契约（可选，见 §4）
├─ memory / voice / asr / laputa / actmem-recap（已有）
├─ dsh-bili（新，可选）              B站 功能：登录态/评论/动态/直播/养鱼/观看历史
└─ Superagent 编排器                 主动行为：准入 + 内容生成（不排程）

SurfCore fork → third-party/surfcore-archive（只读参考，不挂载、不打补丁）
```

### 1.1 一条铁律：通道只做"通道"

- 通道负责：把平台消息变成一条 `ChannelMessage`、把回复送回平台、维护会话态（未读/唤醒/收尾）、暴露平台动作（表情/语音/历史）。
- 通道**不**负责：人格、记忆、语音合成、B站、成本记账、主动意图。
- 判据：新增一个平台时，只应该写 transport + 动作映射；会话态与工具面复用同一套。

## 2. SurfCore 机制清单 → 归宿

| # | 现机制（`plugins/surfcore`） | 归宿 | 动作 |
| --- | --- | --- | --- |
| 1 | OneBot 传输、token 自发现、收发、引用、合并转发读取 | `surfcore-im` transport | 移植（`snowluma-conn.js` 可基本照搬） |
| 2 | 未读队列、唤醒规则、沉睡前观察、对话收尾 | `dsh-scheduler`（策略/状态）+ 通道只上报"消息到达/静默/收尾" | 移植；通道不再自带定时器 |
| 3 | 每日唤醒上限、2 分钟间隔、每次 8 条、Token 额度 | `dsh-scheduler`（预算裁决）+ `dsh-cost`（计量） | 拆两处：计量归 cost，裁决归 scheduler |
| 4 | 白名单/黑名单、鱼群保护 | `surfcore-im` 规则 | 移植（鱼群保护可选，先留） |
| 5 | 25+ `qq_*` 工具（发送/表情/拍一拍/语音/历史/社交状态） | `surfcore-im` tools | **精简**：动作面保留，`qq_memory_*`/`qq_slang_*`/`qq_report_feedback` 外移或删 |
| 6 | 人格卡、角色包、统一人格 | Laputa | 已独立（核对迁移即可） |
| 7 | 记忆卡、向量记忆、B站记忆、QQ↔B站同步 | ActMem / MemPalace / memory 插件 | 已拆；只保留"同步开关"的语义（若还留 B站） |
| 8 | 语音 TTS、ASR | `voice` / `asr` 插件 | 已拆 |
| 9 | 目的机制、主动搭话、早安问候 | `dsh-scheduler` jobs（时钟/窗口/节奏）→ 编排器生成 → 通道投递 | 拆三段：调度只决定"该开口" |
| 10 | B站全套（34 个 CLI、生物钟、养鱼、观看历史、评论/动态/私信/直播、分享到 QQ） | 生物钟 → `dsh-scheduler` job；功能 → `dsh-bili`（新）或退役 | **待定（D7）**，最大单块 |
| 11 | 控制台 `:3100`、SurfCore 设置页、MCP host | 丢弃 | 退役，UI 按 `vivy-module-dev` 重建 |
| 12 | 身份对齐、扩展平台注册表、三层人格同步 | 丢弃 | 退役（与 DIVA 的身份边界重复） |
| 13 | 发送账本/outbox/幂等 | 通道发送账本（`surfcore-im`）+ `dsh-cost` 计量 | 移植，账本与计量分开 |

## 3. 契约（最小 5 条，两个 provider 共用）

1. **命名**：`channelKey` 一律 `<channel>:<type>:<id>[:<sub>]`，如 `qq:group:101`、`qq:private:1136523089`、`dsh-im:feishu:oc_xxx:thread`。会话 ↔ 通道的映射只存 `channelKey`，不存裸 QQ 号/chatId。
2. **出站**：`send(channelKey, { text, format?, replyTo?, media? }) → { ok, externalId?, code? }`；`unknown` 一律不自动重发（沿用现有账本语义）。
3. **绑定**：`bind(sessionId, channelKey)` / `unbind`；dsh-im 用它的 `session-pre-bind`/`session-unbind` 事件，QQ 用我们自己的。**一 Session 一通道绑定**，不做多通道并行。
4. **审批**：dsh-im 由它自己给 10 个渠道的批准；QQ 通道默认**只发提醒、批准在 Web GUI**（D8）；不做"QQ 里回'批准'"的私有协议，除非 D8 选自定义。
5. **身份**：`identity(sessionId) → { channel, chatType, chatId, threadId, senderId, senderName }`，用于上下文注入与左栏展示。

> 为什么不做成"完整注册表服务"：现在只有 1.5 个 provider（dsh-im 只提供出站/身份/审批三件事），先按契约 + 两个薄适配器实现；等第三个 provider 出现再抽取，避免为假设的未来造框架。

## 4. dsh-im 的位置（要说清楚，避免误解）

- 它是**第三方 vendored 依赖**：上游已停，npm 停在 5.10.0，5.11.0 只有 git 快照。我们 pin 一个 commit、放进自己 fork，**不改内部**；DSH 升级导致它漂移时，我们打补丁或降级。
- 它的入站不可外接（除飞书 `consumeInbound`），所以 diva 侧只通过它做三件事：出站投递、读身份、复用审批。不做"把 dsh-im 的 QQ 消息导进 surfcore-im"这类做不到的事。
- 两条通道**不共享会话**：IM 里的群聊在 dsh-im 的会话里，QQ 群聊在 surfcore-im 的会话里。互不迁移，只在左栏/日常页按 `channelKey` 并列展示。

## 5. 分阶段（每阶段可停、可回滚）

> **03:1x 修订**：阶段顺序已由 [scheduler-layer.md](scheduler-layer.md) §4 的 **E0–E6** 取代（先调度、后通道）。下表保留为"通道侧"的实施细则。

| 阶段 | 做什么 | 完成判据 | 回滚 |
| --- | --- | --- | --- |
| **S0 冻结**（今天可做） | fork 分支快进 + tag + pins tag 字段；SurfCore 保持现状不动 | `setup:surfcore` 无漂移 | 无行为变化 |
| **S1 QQ 竖切片**（1–2 会话） | 新插件 `surfcore-im` 只做：一条白名单群的文本收/发 + 绑定 + 引用；用**测试小号**跑 | 小号群里一问一答，Web 里能切换会话 | 停插件，旧栈不动 |
| **S2 护栏移植**（2–4 会话） | 未读/唤醒/沉睡/收尾/额度/白名单 → 每项带测试；同时把 `qq_send_burst`、表情、拍一拍、语音条按需移植 | 小号上连续跑 3 天不被踢、不刷屏、额度生效 | 关 feature flag 回旧桥（小号） |
| **S3 切主号** | 一次切换：停旧桥 → 启 `surfcore-im` → 主号扫码登录 → 观察 72h | 前端/群聊/私聊/媒体/额度与旧体验一致 | 停新插件、启旧桥（需旧桥代码仍在） |
| **S4 退役** | 删桥接/控制台/MCP/锚点补丁；profile 摘掉 surfcore bundle；B站 按 D7 提取或退役 | `git grep surfcore-*.mjs` 只剩归档引用 | 用 fork tag 重建旧栈 |
| **S5 归档** | fork 移到 `third-party/` 作只读参考（保留 tag 与 README 说明） | 根仓不再有 surfcore 插件入口 | 从归档恢复 |

**S3 是唯一不可渐进的一步**：同一个 QQ 号不能同时跑两个协议端。所以 S1/S2 必须在小号上完成，主号切换只能一次；S4 之后旧栈"可重建但不可运行"。

## 6. 风险（按影响排序）

- **R1 双回复/抢登录**：同一 QQ 号两个 OneBot 端会互踢。→ 小号先行；切主号是单次操作。
- **R2 护栏缺失导致被踢**：唤醒/额度/收尾没移植就切主号，群里会刷屏。→ S2 必须在 S3 之前，且用小号压测 3 天。
- **R3 审批真空**：QQ 群里遇到危险操作，dsh-im 可以发批准按钮，我们自己没有。→ D8 定"Web 批准 + QQ 提醒"为默认；要做 QQ 内批准，另算成本。
- **R4 会话权威分裂**：dsh-im 管它的绑定、surfcore-im 管自己的；`channelKey` 是唯一桥。→ 禁止跨通道迁移会话。
- **R5 语义丢失**：桥接 16k 行里很多规则只有读源码才知道（鱼群、免打扰、历史补看、语音读回）。→ 移植顺序按"会不会被踢/会不会误答"排序，而不是按代码好搬。
- **R6 成本**：每条群消息都可能触发一次 turn。→ 额度门与唤醒门属于 S1 的必选，不是 S2。
- **R7 沉没成本**：S4 之后旧桥不再维护，B站 若没提取就一起死。→ D7 先答。

## 7. 决策（承接 DV-DOC-023）

| # | 问题 | 选项 | 影响 |
| --- | --- | --- | --- |
| **D6** | "群里的她"是不是产品核心？ | A 是（按本文做）／B 偶尔（只冻结，不做新通道）／C 不要（QQ 通道整体退役） | 决定 S1–S5 做不做；B/C 时 dsh-im 直接顶上 |
| **D7** | B站 自动化还留吗？ | A 保留 → 提取 `dsh-bili`（最大单块）／B 退役 → 工作量减半 | 决定 S4 的规模 |
| **D8** | 危险操作在 QQ 群里怎么批？ | A Web GUI 批准 + QQ 提醒（推荐）／B 自建 QQ 内批准（要写协议）／C 一律禁止 | 决定 surfcore-im 是否要审批模块 |
| **D9** | 编排器还接 QQ 入站吗？ | A 不接，QQ 只做会话（推荐）／B 仍作 SourceKind 接 Policy（现状） | 决定是否有"一条消息两个主人"的风险 |

## 8. 未验证

- `surfcore-im` 需要的最小能力集是否够用（S1 才能验证）。
- SnowLuma2 与当前 QQ 协议的兼容性（官方仓库 404，无法确认）。
- dsh-im 的 `ctx.dshIm` 能否稳定提供出站/身份（pin 版本 5.11.0 未实测）。
- QQ 语音条/表情/合并转发的 OneBot 动作在新协议端上的可用性。
- 一次主号切换的窗口成本（停机时长、观察期）。
