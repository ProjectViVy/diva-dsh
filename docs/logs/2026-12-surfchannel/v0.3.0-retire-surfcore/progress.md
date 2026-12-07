# 施工进展 · surfcore 退役

## 已完成

### 阶段一：adapter 并入（commit 9b9bdca）

- `src/egress/{egress,ingress,cursor}.mjs` 从 `dsh-surfcore-adapter` 并入
- `SOURCE`: `surfcore` → `surfchannel`；健康条目、ingress sourceId、provenance actor 同步
- 配置/凭据路径改读 surfchannel 根，旧路径保留后备
- 账本迁到 `<root>/egress/ledger`，历史 1 条已迁移
- 测试 42 → 52（新增 10 条 egress 契约）

**踩到的两个宿主契约**（都已写进测试 harness）：
1. `send` 在 `kind.channel.send`，不在返回对象顶层；
2. `registerComponentInternal` 读 `ctx.webServer.port` 且自己调 `ctx.webServer.register`。

### 阶段二前置：端点闸门（commit 待）

`src/channel/gate.mjs`：把桥接里散在 20 多个端点的鉴权收成一处。
- 不带 `x-agent-token` = 非智能体调用，三闸全跳（控制台不能被拦）
- 带令牌时三道闸：令牌匹配 / 会话准入 / 工具开关
- 定长比较（防时延试探）、严格会话键（防路径穿越）
- 测试 +9

## 计划调整（重要）

原计划「阶段二搬无状态端点 → 阶段三搬状态层」**顺序有误**。实测：

`unread` 看似只读，实际调用 `noteModelMessagesV2`（更新读水位）与
`stickerMatchDueV2`（状态副作用）；`getSocialV2State` 会**惰性创建会话**
（含 `crypto.randomBytes` 生成 agentToken）并挂定时器。
**端点没有一个是真无状态的。**

修正后的顺序：**状态层 → 端点 → 主循环**。

## 未开始

- 状态层 `state-v2.mjs`（`getSocialV2State` / `loadSocialV2State` / `saveSocialV2State` 等）
- 37 个端点
- 收消息主循环
- memory/voice 路径迁移
- surfcore 移除

---

## 阶段零：切断全部启动接线（已交付，commit cb056ee + 8addba7）

**目标**：`npm start` / `npm run setup` / `npm run setup:components` / 桌面打包，都不再触碰 surfcore。

### 切掉的 6 处（全部实测确认在运行路径上）

| # | 位置 | 原行为 |
|---|---|---|
| 1 | `scripts/vivy-dsh.mjs:198` | **每次 start** 调 `configureStaticSurfcore`，重建空壳并注册进 profile |
| 2 | `scripts/setup.mjs` | 跑 `setup-surfcore.mjs`、安装 adapter 依赖、把 surfcore 放进 submodule 初始化列表 |
| 3 | `scripts/setup-components.mjs` | 同样调 `configureStaticSurfcore` |
| 4 | `scripts/lib/source.mjs` | 把 `plugins/surfcore` 列进「必须存在且落在项目内」的校验清单 |
| 5 | `scripts/lib/desktop-bundle.mjs` | 打包时携带 surfcore / qq-mode / adapter，并改写包内路径 |
| 6 | `scripts/setup-surfcore*.mjs` | 改成明确拒绝执行（说清为什么，而不是 `Cannot find module`） |

**最关键的是第 1 处**：`configureStaticSurfcore` 每次启动都重建 surfcore 的空壳面板并注册进 profile。这就是「surfcore 每次都活过来」的真正原因。

### 顺带修掉一个既有 bug

`desktop-bundle.mjs` 里有一行 `ensureStaticSurfcoreBundle(root)` **调用，但对应的 import 早已被删除**（之前清理留下的悬空调用）。留着它，每次桌面打包都会 `ReferenceError`。这次连调用带两个 builder 模块一起清掉。

### 发现并确认的死代码

- `scripts/surfcore-loader.mjs`：只被测试引用，`vivy-dsh.mjs` 不 import 它
- `scripts/lib/surfcore.mjs`：无任何运行期 import
- 结论：加载器与补丁注入体系**不在启动链上**，属于后续清理批次

### profile 清理

- 移除 `surfcore` dependency 与 bundle 条目（bundle 25 个，无 surfcore）
- 删除两条悬空的 `node_modules` 链接
- 备份：`.artifacts/backups/surfcore-profile-20261208T053428/`

### 隔离（可回滚，不直接删）

`.artifacts/retired-20261208T053555/`：`surfcore-panel-only.mjs`、`surfcore-static.client.js`、`surfcore-panel-only.test.mjs`

`npm test` 结果与基线逐字相同（1972 / 1920 过 / 45 失败），失败全部是既有的 surfcore 拆除遗留，**没有一条来自本次切断**。

### 现在可以给出的确定性结论

接线切断后，验收基线变干净了：**`npm test` 全绿 + 面板有数据 ⇒ 一定是新代码在跑**，不可能是 surfcore 偷偷参与。

---

## 收尾决定（2026-12-08 05:55）：状态层不再搬迁

**主人口径**：
> 我们的逻辑是：频道 → 注入世界上下文，由心流决策是否行动。所以东西全部需要重新设计。现在应该已经结了。

### 为什么这个判断是对的

我原计划「搬 surfcore 的状态层（18 个函数 / 约 540 行）」。核实后确认这是**方向错误**：

surfcore 状态层的存在目的，就是**替模型回答「该不该醒、该不该说话」**——
`isSleepingConfigV2`（潜水中？）、`preSleepWaitBlockedV2`（能不能睡）、
`computeWakeSafetyV2`（还有没有唤醒途径）、`ensureWakeableV2`（防永眠）、
`wakeTimes` / `wakeBudgetTimes`（每天醒几次）。

**这些正是心流要取代实现的事。** 搬过来等于把旧答案再抄一遍，而且会在新体系里留下第二套决策逻辑——
那正是 `surfchannel.md` 判据明确禁止的（「判该不该回」「判是不是在问它」归模型，不归渠道）。

### 心流侧已具备（实测）

| 能力 | 位置 | 说明 |
|---|---|---|
| 节奏与退避 | `src/flow/gate.mjs`（147 行） | `gateTick` / `backoffInterval` / `nextTickAt` / 安静时段 |
| 计数与状态 | `src/flow/state.mjs`（125 行） | `applyTick` / `readState` / `writeState` |
| 决策 | `src/flow/decide.mjs`（127 行） | `parseDecisionReply` |
| 世界池 | `src/world/pool.mjs`（335 行） | 三个来源写同一目录，模型读切片 |
| 世界条目契约 | `src/world/entry.mjs`（152 行） | `observe` / `infer` / `act` 三态 |

**接口已定义**：`surfchannel.md` §6 写明投递格式
`{ "source": "surfchannel", "channel": "text", "kind": "observe", ... }`，
与 `WORLD_KINDS` 对得上。

### 所以通道层只该做两件事

1. **收**：把协议层能确定的事实归一（`qq-core.mjs` 已交付，21 个测试）
2. **投**：把事实写进世界池（下一批的事，接口已由心流定义）

**不该做**：自己记「醒了几次」「还能不能睡」。那是心流的账本。

### 因此本轮结论

surfcore 的 18 个状态层函数 **不搬、不重写、不参考**。
遗留的状态文件 `social-v2.json` 只作为历史数据保留，不参与新逻辑。

Done.
