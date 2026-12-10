# 调度层：把"她什么时候行动"从通道里拆出来

> 日期：2026-12-03 ｜ 性质：结构讨论，**零代码/零配置改动**
> **2026-12-03 05:1x 修订（作废其中一部分）**：唤醒不归调度——目标态是《心流》产生意图、agent 自己决定行动；调度退为"节奏门"（窗口/安静时段/预算/最小间隔）。沉睡/收尾改拆为"可读状态 + 执行器护栏 + 软提示"，见 [channel-two-faces.md](channel-two-faces.md)。本文 §0 第 4 条、§2 的 policy 范围、§4 的 E3 以新文为准；§1/§3 的"时钟复用 DSH schedule""额度独立"仍然成立。
> 主人 03:1x：唤醒规则、沉睡观察、收尾这类"逻辑性内容"，以及额度，都要拆成独立的调度层；主动搭话、早安、目的同样进调度；B站 要把"生物钟（调度）"与"功能"分开；SurfCore 本体不拆，只把东西搬出来重新归并、去耦，调度可以沿用原来的架构。
> 前序：[channel-layer-split.md](channel-layer-split.md)、[im-capability-comparison.md](im-capability-comparison.md)

## 0. 结论

1. **同意，而且这比通道拆分更该先做**：调度层可以离线验证——不碰 QQ、不碰账号、不需要 SnowLuma，fake clock 就能测。它是整条路线里风险最低、收益最先兑现的一步。
2. **但"调度"必须拆成三件事，否则会重新长成一个 SurfCore**：**时钟**（何时）、**策略与状态**（该不该、还能不能、上次说到哪）、**出口**（生成什么、发到哪）。三者混在一个插件里，就是现在的桥接。
3. **时钟不要自建。** DSH 自带 `schedule`：`after/at/every/daily/weekly/cron/rrule`、投递历史、重启只补最近一次、不自动重试。新调度层复用它做"发生计算 + 定时投递"，自己只做它没有的：窗口/安静时段/预算/去抖/每会话状态。
4. **唤醒不是 cron。** QQ 的唤醒是"事件 + 去抖 + 预算 + 状态"：消息到达/被 @/拍一拍触发；静默 5 分钟才允许睡；每日次数、2 分钟间隔、每次 8 条；未读水位与收尾点决定"接得上接不上"。只做定时器的调度器会漏掉一半，且会把消息状态塞进定时器里。
5. **早安/主动搭话/目的：调度只决定"该开口了"。** 内容生成归编排器，投递归通道。否则调度器会长成一个会写文案的东西——那正是 SurfCore 的老毛病。
6. **B站**：生物钟是 slot/window 调度（每窗至少 1 次、全天 ≤N、最小间隔、skip/missed）→ 进调度；登录态、评论/动态/直播/养鱼留在 `dsh-bili`，由 job 触发。
7. **命名**：它服务两个通道 + B站，不该再叫 surfcore。用 `dsh-scheduler`（或 `dsh-rhythm`），"surfcore" 只留在来源说明里。

## 1. 现状：定时器散落在 9 个插件

`setInterval` 出现在：`asr`、`memory`、`voice`、`dsh-actmem-recap`、`dsh-assistant`、`dsh-connectors`、`dsh-evolution`、`dsh-see-now`、`surfcore`。

**不接管全部**。调度层只收"行为调度"：她什么时候说话/行动/投递；健康检查、转录轮询、缓存刷新、下载进度留在原处。判据：这个定时器打不打开一次会话/发不发一条消息。

## 2. 三层契约（调度层的边界）

| 层 | 负责 | 不负责 |
| --- | --- | --- |
| **clock** | at / every / daily / weekly / cron / rrule；复用 DSH `schedule` 的发生计算与投递语义（重启只补最近一次） | 自建 cron 引擎、补偿历史槽 |
| **policy** | 窗口、安静时段、每日预算、最小间隔、去抖、幂等、每会话状态（醒/睡/收尾点/未读水位） | 内容、平台细节 |
| **deliver** | 把"该做了"交给出口：通道发送 / 编排器 Input / 桌宠 | 决定通道怎么发 |

一条硬规则：**一个 job 只有一个时钟来源**。用 DSH `schedule` 的 job 不许再自带 `setInterval`；反之亦然。否则重启/时区/夏令时各算各的。

## 3. 组件与依赖方向

```
dsh-scheduler（新，通道无关）
├─ jobs: greeting / purpose / proactive / qq-wake / bili-biorhythm …
├─ clock: 复用 DSH schedule（rrule/cron 发生计算 + 定时投递）
├─ policy: 预算 / 窗口 / 间隔 / 去抖 / 会话状态
└─ deliver: channel.send 或 Input→编排器 或 桌宠
      ↑ 读
dsh-cost（新，小）   usage ledger + 预算；scheduler 裁决前读它
      ↑ 事件
surfcore-im（新）    OneBot 收发 + 把"消息到达/静默/收尾"报给 scheduler；**自己不带定时器**
dsh-bili（新）       B站 功能；向 scheduler 注册"生物钟 job"，到点自己做
dsh-im（vendored）   13 平台，自带 runtime；**暂不接 scheduler**（语义统一是后面的事）
编排器               只做"准入 + 内容生成"，不排程
```

依赖方向：通道/bili → scheduler → cost；scheduler 不认识 SnowLuma、不认识 dsh-im、不认识 B站 接口。它只认识 `job`、`budget`、`channelKey`。

## 4. 迁移顺序（E0–E6，先做调度、后动通道）

| 阶段 | 做什么 | 为什么这个顺序 | 判据 |
| --- | --- | --- | --- |
| **E0 契约** | `dsh-scheduler` + `dsh-cost` 接口与空实现；fake clock；job/预算/窗口的测试 | 先把契约钉死，后面每块都能对照 | 单测全绿，零线上行为 |
| **E1 B站生物钟** | 把 slot/window 调度迁进 scheduler（沿用原架构） | B站没在跑、可离线复算 slot；零风险 | fake clock 下与旧 `scheduler.js` 同输入同输出 |
| **E2 早安/目的/主动** | 注册 job，先 **dry-run**：只记"该开口"，不发送 | 验证"调度≠内容"，且不打扰任何人 | dry-run 日志与旧行为对得上 |
| **E3 QQ 唤醒/沉睡/收尾** | 计时与裁决进 scheduler；消息状态仍由通道提供 | 通道还没重建，先把逻辑搬空 | 小号上 3 天：该醒的醒、该睡的睡、不刷屏 |
| **E4 额度** | ledger 独立成 `dsh-cost`；scheduler 裁决前读 | 计量与裁决分离，换通道不丢账 | 预算 100% 时不再唤醒，账目可对 |
| **E5 通道切片** | `surfcore-im`：OneBot 传输 + 精简动作面，**无定时器** | 调度先就位，通道只做收发 | 小号一问一答；旧桥仍可回滚 |
| **E6 切主号 + 退役** | 停旧桥→启新→观察 72h→删桥接/控制台/MCP/锚点；fork 归档 | 唯一不可渐进的一步 | 体验一致；补丁层归零 |

关键判断：**E3 不再是"在桥接里改"，而是"把逻辑搬进 scheduler，桥接只留传输"**。这样切主号时，桥接已经是一具空壳，风险比"边切边改"小一个量级。

## 5. 风险

- **双时钟**：DSH schedule 与自建 job 并存会漂移。→ 一个 job 一个时钟源；到期计算只认 `dsh-util-time`/schedule 的实现。
- **事件风暴**：每条群消息都进 scheduler。→ 入口限流 + 去抖；scheduler 只收"状态变化"（未读水位变、静默开始、被 @），不收全量消息。
- **状态膨胀**：每会话状态写盘。→ 只存醒/睡、水位、收尾点、当日预算；不存消息正文（正文归通道/会话）。
- **收尾语义**：summary/nextOpening 是模型产出，调度只存指针。→ 工具在通道、内容进记忆、调度只读"上次收在哪"。
- **重启补槽**：与 DSH schedule 一致，只补最近一次；绝不补历史，避免"醒来补三天前的群聊"。
- **与 dsh-im 语义冲突**：先并行、不强行统一（主人已定：样式后面再说）。
- **过度收编**：不要一次接管 9 个插件的定时器；只收"会说话/会行动"的。

## 6. 决策（D10–D14，承接 D6–D9）

| # | 问题 | 选项 | 推荐 |
| --- | --- | --- | --- |
| **D10** | 时钟来源 | A 复用 DSH `schedule`/`dsh-util-time` + 自己的 policy（推荐）／B 自建 cron 引擎 | A |
| **D11** | 会话状态放哪 | A 独立 `dsh-conversation` 服务／B 就放 scheduler 内部（接口仍是 conversation 语义）／C 放通道 | **B**（先一个插件三个接口，出现第二个消费者再拆） |
| **D12** | 额度放哪 | A 独立 `dsh-cost`（推荐）／B 塞 scheduler／C 复用已有的 token 统计 | A |
| **D13** | 调度出口 | A 对话类 → 通道；主动类 → 编排器 Input（推荐）／B 全走通道／C 全走编排器 | A；且一条消息只能有一个主人 |
| **D14** | 调度层命名与归属 | A `dsh-scheduler`（自有仓）／B 仍叫 `surfcore-scheduler` | **A**（它要活过 SurfCore） |

## 7. 未验证

- DSH `schedule` 的投递能否被第三方插件以"程序化创建"的方式复用（当前只有 Agent 工具/Web UI 入口，内部 service 是否可 `ctx.get` 未核实）。
- `dsh-util-time` 是否作为独立包对外暴露、能否在自有插件里 import（只看过 schedule 包 README 的引用）。
- 旧 B站 `scheduler.js` 的 slot 算法能否原样搬（需读源码，本文只依据 README 的四条规则：每窗≥1、全天≤N、minGap、skip/missed）。
- QQ 唤醒状态机的最小状态集（未读水位、静默计时、收尾点、当日预算）是否够；要在 E3 用真实流量校。
- dsh-im 的 runtime 是否将来能接同一套 scheduler（现在不接，只保证接口不绑死通道）。
