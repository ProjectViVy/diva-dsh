# IM 能力对照：dsh-im vs SurfCore 的 SnowLuma 通道

> 日期：2026-12-03 ｜ 性质：只读调研，**零代码/零配置改动**
> 前提（主人 2026-12-03 02:4x）：**两家上游都已停止**；GitHub 上公开的是第三方 fork / 备份重传。本文按"两边都不会再有上游修复"来评估，**可维护性权重高于功能数量**。
> 姊妹文档：[im-channel-revival.md](im-channel-revival.md)（路线与决策）

## 0. 结论

1. **两者不是同类产品。** dsh-im 是"把 13 个平台接到 DSH 的机器人接入层"；SnowLuma 通道是"用你自己的 QQ 个人号，在群里像人一样活着"的仿真层。一个解决"我在哪都能找到她"，一个解决"她能不能混进我的群"。
2. **能力面互有胜负**：dsh-im 赢在渠道数、审批/会话管理/媒体、跨平台一致；SnowLuma 赢在 QQ 场景深度——未读队列、唤醒条件、沉睡观察、对话收尾、每日唤醒额度、全群可见、表情包/语音/拍一拍/合并转发/B站联动。
3. **决定性差异只有三条**：
   - **身份**：机器人号 vs 个人号。官方 QQ 机器人**必须被 @** 才响应、拿不到"进任意群、看所有消息"；SnowLuma 的号本身就是群成员。
   - **可修性**：dsh-im 是 MIT + 可构建源码（5000+ 测试），我们能 fork 改；SnowLuma 是**专有二进制、不随仓库分发**，协议一变我们零手段。
   - **寿命**：SnowLuma 依赖 QQ 私有协议，项目一停就只能等死；dsh-im 依赖 DSH 插件契约，DSH 升级会漂移，但源码在手可以自己跟。
4. **所以"救活 IM"和"保留群里的她"是两件事**：前者用 dsh-im（零协议风险、13 渠道、审批与投递齐全）；后者只能靠 SnowLuma 那条，且从现在起要按"一次性遗产"对待——能跑就继续跑，跑不动时没有替代品。

## 1. 两个东西分别是什么（证据口径）

| | dsh-im | SurfCore 的 SnowLuma 通道 |
| --- | --- | --- |
| 本体 | `@xmanrui/dsh-im` v5.11.0（GitHub main），DSH bundle 插件 | SurfCore 桥接 `src/bridge.js` + 第三方专有 QQ 运行时 SnowLuma2（OneBot 11） |
| 许可/源码 | MIT，源码可构建（`src/`、`plugin-src/`、`lib/`） | 桥接 MIT；**SnowLuma2 专有、不随仓库分发（EULA §5.4）**，本仓只做"检测/打开/连接" |
| 安装 | `dsh plugin --profile <p> add -w @xmanrui/dsh-im` + 重启；npm 或在 Gym 源 | 自己下载 SnowLuma win-x64 → 解压 → 扫码登录；SurfCore 配置 `snowluma.{wsUrl,httpUrl,accessToken}` |
| 连接方式 | 各平台原生 SDK/WebSocket/长轮询 | OneBot v11：HTTP `:3000` + WS `:3001`（**两个 token 不同**，按账号存 `config/onebot_<uin>.json`） |
| 运行前提 | Host 重启；web 客户端注入 | Windows + SnowLuma 已装已扫码；桥接进程 |

## 2. 能力对照（按维度）

### 2.1 身份与覆盖面

| 维度 | dsh-im | SnowLuma 通道 |
| --- | --- | --- |
| 身份 | **机器人**（官方/企业应用/自建应用） | **你的个人 QQ 号**（扫码登录） |
| 渠道数 | **13 个聊天渠道 + AI Office**：飞书、微信(iLink)、钉钉、企微机器人、企微应用、QQ(官方机器人)、Slack、Telegram、Discord、WhatsApp、iMessage(macOS 文本私聊)、Matrix(实验)、邮箱 | QQ 一个平台（群/私聊/好友），深度做在 QQ 里 |
| 群聊入站 | QQ/Slack/Telegram/WhatsApp/Matrix **必须 @ 或回复机器人**；飞书默认 @，可设"全部"，另收其他机器人 @；Discord 首次 @ 后线程内免 @ | **不需要 @**：账号在群里，所有消息都看得到（可按白名单/唤醒条件过滤） |
| 私聊 | 各平台私聊；Telegram/WhatsApp 有安全模式白名单 | 好友私聊 + 非好友私聊（部分平台限制） |
| 多账号 | 每渠道可接多个机器人，状态/工作区/模型/绑定互相独立 | 单账号（`onebot_<uin>.json` 换号可自愈 token） |
| 国内可用性 | 飞书/钉钉/企微/QQ/微信都是境内直连；Telegram/Discord/Slack/WhatsApp/Matrix 需网络条件 | 境内直连（但需要 QQ 协议端） |

### 2.2 入站与"她怎么被叫醒"

| 维度 | dsh-im | SnowLuma 通道 |
| --- | --- | --- |
| 触发模型 | 消息即会话：排队（默认，串行处理）或插话（`/steer` 权限）；`/stop` 停当前回合 | **唤醒规则**：`qq_set_wake_config` 支持 @、名字、关键词、提问、拍一拍、概率、任意消息、指定群友发言，可限时/无限期 |
| 未读与观察 | 无 QQ 式未读队列；不读=不触发 | **未读队列 + 沉睡前观察**：`qq_wait_for_messages(300s)` 看 5 分钟没人说话才沉睡；`qq_mark_read` 带水位 |
| 对话收尾 | 无"收尾"概念；会话就是会话 | `qq_close_conversation`：留 summary/nextOpening，跨重启保留，下次醒来知道"上次收在哪" |
| 频率控制 | 平台自身限流；无内建预算 | **单会话每日唤醒上限（群 20 / 私聊 10）、两次苏醒≥2 分钟、每次最多发 8 条**；被 @/引用/拍一拍可越过间隔；Token 额度 ¥8/8M，100% 停唤醒 |
| 历史补看 | 群记录 6 渠道（WhatsApp/飞书/Telegram/Discord/Slack/QQ），默认 14 天滚动，只存实际收到的 | **上线补历史**：桥接启动/账号重登时用 OneBot 历史接口补白名单会话，按 messageId+水位去重并入未读 |
| 群聊上下文 | 可选 8 个注入字段（channel/sender/chatId/threadId…），写进用户消息 | 复合工具一次读全：`qq_read` = 未读+最近+社交状态+活跃成员；跨会话群记忆（印象/待说/话题） |

### 2.3 出站与内容形态

| 维度 | dsh-im | SnowLuma 通道 |
| --- | --- | --- |
| 文本 | 全渠道；占位消息编辑、流式卡片（飞书/钉钉/企微/Telegram/Discord/WhatsApp） | 全 QQ；一代/二代仿真节奏，`qq_send_burst` 分条发送带真人化间隔（最多 8 条） |
| 引用/回复 | 平台原生回复（部分渠道） | `qq_reply` 引用指定消息（先校验消息属于当前会话） |
| 图片 | **收**：每张 30MB、每条最多 20 张；**发**：原生图片消息，不支持时回退文件 | **收**：`qq_get_message_images`、转发消息里的图最多 5 张给视觉模型；**发**：表情包（收藏/发送/备注），未见任意图片发送 |
| 文件 | **发**：支持原生附件的渠道可回传文件（飞书≤30MB、QQ 受当日配额） | 未见文件收发能力（OneBot 有，桥接未暴露） |
| 语音 | 仅飞书：入站 ASR（qwen3-asr-flash）+ 出站 TTS（qwen3-tts-flash） | **收**：QQ 自动转写别人语音（可读回）；**发**：`qq_send_voice`（本地 TTS 或语音库），`verified` 才敢说发了 |
| 表情/拍一拍 | 无 QQ 专属 | **收藏表情包**（列表/看图/收藏/发送/备注/情绪分类）、`qq_send_poke` 拍一拍 |
| 合并转发 | 无 | `qq_get_forward_msg` 读取聊天记录（含嵌套、最多 5 张图） |
| 长消息 | 按渠道分段；微信 1800 字符/段 | 桥接侧约束为主 |
| 主动消息 | **主动投递**：9 渠道，`botId+targetId`，HTTP/RPC/同 Host Service；仅文字，不重试 | 目的机制/早安问候/主动搭话：桌宠或 QQ 载体，节奏/安静时段/素材可配 |
| 送达语义 | 明确失败最多 3 次；**结果不确定不重发**；`{sent:true}` 只代表平台接受 | 失败会显示；到额度/断线时停；无投递账本 |

### 2.4 DSH 集成（这是 dsh-im 的护城河）

| 能力 | dsh-im | SnowLuma 通道 |
| --- | --- | --- |
| 会话绑定 | `/session`、`/new`、`/sessionlist`、`/clear`、`/compact`、`/workspace(s)`；绑定事件 `session-pre-bind`/`session-unbind` | 桥接自己管会话状态，不绑定 DSH Session（走编排器/自建会话） |
| 审批 | **10 个渠道**可批（回复"批准/拒绝"），Web 与 IM 双端先到先得，无永久批准 | 无审批链路（工具调用在桥接内受白名单/守卫约束） |
| 模型/推理 | `/model`、`/reasoning`、`/models`、`/reasonings`，只影响新会话 | 无 |
| 权限档位 | `/permission`（仅飞书/QQ） | 无（白名单/黑名单+工具开关代替） |
| Agent Preset | `/preset` + `groupByAgentPreset` 工作区分组 | 有 QQ 专用 preset（`qq-chat`/`qq-chat-v2`） |
| 定时/子代理/Goal | 定时与 `subagent-settled` 的最终回答可按绑定投递；**无 Goal 命令** | 早安问候、B站生物钟、目的机制；无 DSH 级 Goal/定时投递 |
| UI | 设置页「设置 → IM机器人」、左栏入口、`dshImClient` 服务 | SurfCore 设置页 + 控制台 `:3100` |
| 对外接口 | `ctx.dshIm` 服务（send/sendChecked/consumeInbound/replyChecked/historyChecked…）、HTTP、RPC | 三个 MCP server（QQ 工具/探活/搜索）+ 桥接 HTTP |

### 2.5 安全与成本

| 维度 | dsh-im | SnowLuma 通道 |
| --- | --- | --- |
| 默认开放 | **扫码新建的飞书/QQ 机器人默认允许所有用户**聊天和执行内置命令；Telegram 默认兼容模式（非白名单） | 默认无白名单？桥接有 `allow.groups/private` 与黑名单，**不配就不响应** |
| 鉴权 | 主动投递 HTTP **无鉴权、无 CORS**；RPC 默认回环 | 控制台需 token；桥接 token 自发现 |
| 账号风险 | 官方机器人体系内，风险主要是权限/配额 | **个人号协议、封号风险**；QQ 风控与协议更新会直接打断 |
| 成本控制 | 无内建预算（靠平台限额） | **Token 额度**（默认 ¥8/天，80% 提醒、100% 停唤醒）+ 唤醒次数上限 |
| 平台独有坑 | 微信 iLink 的 `context_token`、QQ 文件当日配额、Slack scope 重装、Matrix 加密未完备 | Windows-only、SnowLuma 版本与 QQ 客户端版本绑定、双 token 易错 |

## 3. 三条决定性差异（会直接决定选型）

1. **能不能不被 @ 就看到群消息。** SnowLuma 能（个人号是群成员）；官方 QQ 机器人只能被 @。如果你要的是"她在我熟悉的群里自然存在"，dsh-im 的 QQ 通道做不到。
2. **坏了以后谁修。** SnowLuma 不可修（专有二进制 + 私有协议）；dsh-im 可修（MIT，源码+测试，我们 fork 后能跟着 DSH 改）。两边上游都停了以后，这一条会随时间放大。
3. **要的是"广度"还是"深度"。** dsh-im 用一套东西覆盖 13 个平台、审批、媒体、会话管理；SnowLuma 只做 QQ，但把 QQ 里"像人一样"的每一层都做了（唤醒、沉睡、收尾、额度、表情、语音、B 站联动）。

## 4. 各自不可替代的部分

- **只有 SnowLuma 有**：个人号进群、全群可见、未读队列/沉睡/收尾、每日唤醒额度、收藏表情与拍一拍、QQ 语音条、合并转发、B站联动（34 个 CLI 命令、养鱼/生物钟/观看历史）。
- **只有 dsh-im 有**：13 平台、官方机器人身份、会话绑定与切换、10 渠道审批、模型/推理/权限/Preset 命令、图片文件语音（部分）、主动投递契约、群消息记录（6 渠道 14 天）、DSH 级 UI 与服务。

## 5. 对"上游已停"的直接影响

- SurfCore 侧：`plugins/surfcore` 已是我们的 fork（v0.8.9 + 7 个本地修复），可以继续修，但 SnowLuma 本体**修不了**；QQ 协议一变，这条通道只能整体报废。
- dsh-im 侧：npm 停在 5.10.0，5.11.0 只有 git 快照（2026-11-26，声明兼容 DSH 0.2.2-rc.5）；DSH 后续升级会漂移，但源码可 fork、可 patch。
- 结论：**把 dsh-im 当 vendored 依赖（pin commit + 我们自己的 fork），把 SnowLuma 当一次性遗产（能跑就跑到不能跑）。** 不再假设任何一方会修 bug。

## 6. 未验证

- dsh-im 5.11.0 能否装进 `superagent-local`（声明 `profiles: ["web"]`，README 却给 `--profile desktop`）。
- SnowLuma2 v1.14.9 与当前 QQ 客户端/协议是否仍兼容（仓库已 404，无法确认）。
- SnowLuma 通道能否发送任意图片/文件（本仓工具面只暴露表情与语音）。
- dsh-im 的"排队/插话"是否等于"每条消息一个 Turn"（文档只给行为描述）。
- dsh-im 默认开放的真实风险面（扫码新建飞书/QQ 机器人默认允许所有用户），我们若用必须改成白名单。
- 两边都未做"与 DSH 升级兼容"的回归；升级后必须各自重验。
