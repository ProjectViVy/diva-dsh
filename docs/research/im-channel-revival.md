# IM 渠道复苏 + SurfCore 冻结分支

> 日期：2026-12-03（Asia/Shanghai）｜ 状态：调研已出，待主人拍 D1–D5 ｜ **本轮零代码、零配置改动**
> 关联：[im-gateway-unification.md](im-gateway-unification.md)（2026-11-10 的旧路线，需重新校准）、[surfcore-upstream-status.md](surfcore-upstream-status.md)、TODOLIST `DV-DOC-001`

## 0. 结论

1. **"完全独立的 surfcore 分支体系"其实已经存在，但它现在挂错了主分支。** fork `vivy-dsh/surfcore` 的 `main` 仍是纯上游 v0.8.9（`0ce8580`）；我们 7 个修复（Windows 批处理行尾、`DSH_HOME`、规范语音库路径、隔离区命名、首次见面元数据、fork 同步记录等）全在 `feat/surfcore-fork-wip-20261117`（`7dc3888`），而且 fork **没有任何 tag**。子模块 pin 的恰是那条 `wip` 分支。跑 `git submodule update --remote`、在 GitHub 上 Sync fork、或新机器按 `main` 理解重新接线，都会掉回纯上游 v0.8.9。pins 的 commit 校验会拦住（`SURFCORE_PATCH_DRIFT`，不会带着错补丁跑），但代价是一次红色启动故障 + 一次人工排查。这条先修，约 10 分钟。
2. **不要"救活成 SourceKind"，要把 IM 从编排器里拿出来。** 11-10 的路线（A → B1 → B2）是把 IM 接成编排器的第 4 个 `SourceKind`；但 dsh-im 的形态是 **IM 会话直接绑定 DSH Session、自己跑 turn**。而 persona（Laputa 是 profile 级注入）、记忆（ActMem / MemPalace）、语音都在插件层，**跟着会话走，不依赖编排器**。编排器真正不可替代的是主动行为（wake / Policy / 去重 / 工单），不是"把消息收进来"。
3. **"我在电脑前干活、手机收到结果"这条最有用的链路，dsh-im 原生就给，不需要我们写一行代码**：会话双向同步（其它来源 Turn 的最终回答按当前绑定投递）+ 主动投递（`botId + targetId`，9 个内置渠道，HTTP / RPC / 同 Host Service 三种入口）。
4. **唯一值得写代码的入站档只有飞书/Lark**：dsh-im 提供 `consumeInbound`（`inboundVersion:1`，外部消费模式）+ `replyChecked` + `historyChecked`，能把它收到的文本交给我们的编排器。只在"必须过 Policy/审批"时才做。QQ 个人号（SnowLuma）只服务"进别人的群/用现有 QQ 好友关系"，与"官方接入"方向相反，要单独拍。

## 1. 口径与限制

- "上游"= `Mieksido/surfcore`；"fork"= `vivy-dsh/surfcore`；"本地"= 本仓 `plugins/surfcore` 子模块 + `scripts/lib/surfcore-*` 锚点补丁 + `plugins/dsh-surfcore-adapter`。
- "dsh-im"= `@xmanrui/dsh-im`。**版本必须钉 tag/commit**：GitHub `main` 的 `package.json` 是 **5.11.0**（2026-11-26），npm `latest` 仍是 **5.10.0**（2026-11-03），两者兼容声明不同（见 §2）。
- 外部项目只读官方仓库/registry；本地结论都来自命令输出（见 `docs/logs/2026-12-im-revival/v0.1.0-survey/verification.md`）。二手结论与推断单列在 §8。

## 2. 现状盘点（2026-12-03 实测）

### 2.1 SurfCore 上游已分叉成两条不相干的路

| 位置 | 提交 | 日期 | 是什么 |
| --- | --- | --- | --- |
| `Mieksido/surfcore` `main` | `fdd322a` | 2026-11-30 | **空树**（GitHub empty tree）+ 提交信息 `Archive the legacy architecture and clear main for the next stable release` |
| `Mieksido/surfcore` `archive/legacy-main-20261201` | `0ce8580` | 2026-11-06 | 旧架构终点 = **v0.8.9**（主人给的链接即此分支） |
| `Mieksido/surfcore` `dev` / `pre-release` | `7876272` / `c5a2db9` | 2026-12-01 | 新系统 v0.8.11-dev.1（in-app update / 下载进度）；提交里有 `Remove obsolete QQ bridge notice from SurfCore license` |

**推断（非结论）**：新路线把 QQ 桥接当"过时物"删掉了牌子，说明 SnowLuma 个人号那条路在新系统里没有位置。这解释了"与 diva 职能冲突"：新系统要自己做记忆/语音/角色，而我们这些能力在独立插件里。

### 2.2 fork 已有，但主分支没被认领

| 位置 | 提交 | 说明 |
| --- | --- | --- |
| `vivy-dsh/surfcore` `main` | `0ce8580` | 纯上游 v0.8.9，**不含我们的修复** |
| `vivy-dsh/surfcore` `feat/surfcore-fork-wip-20261117` | `7dc3888` | 我们的 7 个提交（2026-11-17），**子模块 pin 的就是它** |
| fork tags | 空 | 没有任何可引用的冻结点 |

本仓 `scripts/lib/surfcore-component-pins.json`：`patchVersion: 8`、`commit: 7dc3888`、`tag: "v0.8.9"`、9 个文件的 `sourceSha256`。**`tag` 字段是错的语义**——fork 里根本没有 `v0.8.9` 这个 tag，它指向上游；实际校验用的是 commit，所以暂时不出错，但人读会误解。

### 2.3 运行态：插件活着，通道零流量

- `plugins/surfcore/plugin.log` 最后一条：`2026-12-02T17:08:40Z 已激活 v0.8.9`（即本机 12-03 01:08，当前 3082 进程里插件是起着的）。
- `.artifacts/dsh-home/surfcore/config.json`：`platforms.start = { qq: false, bili: false }`，无 `snowluma` 段。
- 无 `surfcore/runtime.json`（桥接从未运行）；`surfcore-adapter/runtime.json` 与 `ledger/` 各 1 字节（从未有流量）。
- SnowLuma 目录不存在。
- 结论：**"半残废"的实测含义是——两套 IM 架构都没通电，不是某处半通。** dsh-im 在 profile `superagent-local` 里从未安装（`node_modules/@xmanrui` 不存在，profile 依赖无此包）。

### 2.4 dsh-im 的两个版本（改口的直接原因）

| 来源 | 版本 | `compatibility.dsh` | `profiles` | 备注 |
| --- | --- | --- | --- | --- |
| npm `latest` | 5.10.0 | `0.2.1-rc.2` | `["web"]` | 本机 DSH 是 `0.2.2-rc.5`，**版本门会被拦** |
| GitHub `main` | 5.11.0 | **`0.2.2-rc.5`** | `["web"]` | `dshReleases` 明确写了 `0.2.2-rc.5: compatible`；**未发 npm、无 tag** |

也就是说：11-10 调研时"不兼容 rc.5"这个最大阻塞，作者在 main 上已经修掉，但还没发版。**窗口就在这里**：要么装 `github:xmanrui/dsh-im#6d49cfe`（pin commit），要么等 v5.11.0 发 npm 再升级。

dsh-im 的接法与边界（上游文档原文，2026-12-03 抓取）：
- 会话绑定即一条 DSH Session；IM 里的普通提问走原回复链，不经过我们的编排器。
- 会话双向同步：Web GUI / 定时任务 / `subagent-settled` 等"非本聊天发起"的 Turn，只投递**最后一次工具调用之后的最终回答**到当前绑定聊天；两个全局开关默认关。
- 主动投递：`botId + targetId`，9 个内置渠道（微信、飞书、钉钉、企微、QQ、Slack、Telegram、Discord、WhatsApp），`POST /api/dsh-im/delivery/messages`（**无鉴权、无 CORS，仅回环/可信网络**）、同 Host `ctx.dshIm.send()`、RPC `message.send`；不存历史、不自动重试。
- 入站交给外部应用：**仅飞书/Lark**，`consumeInbound` + `external-consumer` 模式；`replyChecked` 沿原消息/话题回复；`historyChecked` 有界读历史。其他渠道没有这个口子。
- QQ 走官方 `@tencent-connect/qqbot-connector`（openid 体系）；微信走 iLink 服务（不是微信官方开放平台）。**这两条和 SnowLuma 的"个人号进群"不是一回事**。

## 3. 候选方案

| 方案 | 是什么 / 怎么接 | 代价 | 风险 |
| --- | --- | --- | --- |
| **R1 直连会话（推荐起点）** | 装 dsh-im，绑一条官方渠道（飞书或 Telegram），IM 聊天 ↔ DSH Session 直接对话 | **0 行我们的代码**；半天验证 | 每条消息=一个 Turn（群里被 @ 就烧 token，需白名单/限速）；直连可能绕开编排器 Policy（红线 4，必须验） |
| **R2 出站投递（推荐第二步）** | 编排器的主动结果（定时/告警/日报/子代理）用 `ctx.dshIm.send(botId,targetId)` 推出 | 20–50 行 adapter 插件，或先用 HTTP 打通 | 无投递历史、不重试；平台接受 ≠ 送达 |
| **R3 飞书入站接编排器（按需）** | `consumeInbound` 收文本 → `InputEnvelope` → Policy → `replyChecked` 回复 | 2–3 天（要持久提交、去重、释放注册） | 仅飞书；`external-consumer` 模式下该账号不建独立 Session、不出卡片 |
| **R4 维持旧路线** | 继续 SnowLuma + 锚点补丁 + SourceKind（A→B1→B2） | 我们替上游养传输层/游标/账本/双发送仲裁 | 逆协议、封号、上游已弃；锚点层永冻但不再白拿修复 |

**取舍（多快好省）**：R1+R2 用**零代码**换掉整条 A 案，把"IM 是编排器的第 4 个入口"降级为"IM 是 DSH 的一个会话界面"；R3 只在"必须过 Policy"时才买，且只买飞书一条；R4 只在"QQ 个人号是刚需"时保留，且改为**直接在 fork 里改源码**，不再叠锚点补丁。

## 4. 卡点

- **K1** npm 上只有 5.10.0（声明 0.2.1-rc.2），装 npm 包会被 DSH 版本门拦；5.11.0 只在 GitHub `main`。→ 用 git 源 pin commit，或等发版。
- **K2** dsh-im 声明 `profiles: ["web"]`，本机 profile 真名 `superagent-local`；是否硬拦未验证。
- **K3** dsh-im 自带 web 客户端注入（设置页「IM机器人」等），与 `dsh-vivy-studio` 的侧栏/皮肤**冲突面真实存在**（MSP 那次就是同类问题）。
- **K4** 直连模式下审批是否仍然生效：编排器 Policy 不在链路上，DSH 自身审批是否独立成立——**没验过，这是红线 4 的前置**。
- **K5** 每条消息一个 Turn：群聊/多人群的唤醒规则、白名单、限速必须自己定，否则 token 与噪音都失控。
- **K6** 记忆/摘要口径：ActMem recap 按"3 轮/30 分钟"判定，IM 会话进卡走 `local` 还是 `qq` scope 需要一次实测（否则又会出现"写进去没人读得到"）。
- **K7** SnowLuma 个人号若继续：就是逆协议维护，与新上游方向相反；且官方 QQ 机器人拿不到"进任意群"的能力。

## 5. 决策清单（D1–D5，未拍板不实施）

| # | 问题 | 选项 | 推荐 |
| --- | --- | --- | --- |
| D1 | 先通哪条渠道？ | A 飞书 ／ B Telegram ／ C 微信(iLink) ／ D 官方 QQ ／ E 先不装 | **A 飞书**（境内直连、不用代理、官方应用机器人）；没有飞书空间则 **B Telegram**（要过本机 7890 代理） |
| D2 | 接受"IM 直连 DSH 会话、不在编排器里过 Policy"吗？ | A 接受（白名单/限速做在 dsh-im 层）／ B 不接受，只做 R2 出站／ C 要 R3 | **A + 保留 R2**；审批是否仍成立用 S0 一次危险动作验，验不过就退回 B |
| D3 | QQ 个人号（SnowLuma / 进别人的群）还要不要？ | A 要（需要养 fork，按 R4 但改源码）／ B 不要，退役 QQ 线 ／ C 只要 B站 | **B**（先退役；B站同样只在真用时再启） |
| D4 | SurfCore fork 分支怎么定？ | A 把 `wip` 快进合进 `main` + 打 tag + 改 pins 的 tag 字段（10 分钟）／ B 维持现状（随时可能掉回纯上游） | **A，立刻做** |
| D5 | 要不要现在就做飞书入站（R3）？ | A 不做，先用 R1+R2 观察 ／ B 做 | **A**；等 R1 用一周、确有"必须过 Policy"的需求再上 |

## 6. 拍板后的验证计划（S0，隔离试装）

1. 复制 profile：`superagent-local` → 临时 profile（不碰 3082 的 profile；失败删除即回滚）。
2. `dsh plugin --profile <tmp> add -w github:xmanrui/dsh-im#6d49cfe`（或等 v5.11.0 npm）。
3. 验收 A1：手机 Telegram 发一句 → diva 用她自己的人格回一句（人格来自 Laputa，不是通用助手口吻）。
4. 验收 A2：Web GUI 侧问一句需要工具的话，最终回答出现在 Telegram（R2 的会话同步路径）。
5. 验收 A3：请它做一次需要审批的动作（写文件/外发），确认**审批仍出现且默认拒绝**（K4；不通过则 D2 改选 B）。
6. 验收 A4：这一轮对话之后，ActMem 卡/recap 有这条会话的记录（K6）。
7. 验收 A5：侧栏/皮肤无新增冲突（K3）；`npm run status` 无服务错误。
8. 回滚：删临时 profile + 从 `cordis.patch.yml` 移除该插件条目；不动 `superagent-local`。

## 7. 参考（访问于 2026-12-03）

- <https://github.com/Mieksido/surfcore>（`main`/`dev`/`archive/legacy-main-20261201` 分支与提交）
- <https://github.com/vivy-dsh/surfcore>（fork；`main`=`0ce8580`，`feat/surfcore-fork-wip-20261117`=`7dc3888`）
- <https://github.com/xmanrui/dsh-im>（`main` `package.json` 5.11.0；`PROACTIVE_DELIVERY.md`）
- <https://registry.npmjs.org/@xmanrui/dsh-im/latest>（5.10.0）
- 本仓：`plugins/surfcore`（HEAD `7dc3888`）、`scripts/lib/surfcore-component-pins.json`、`plugins/dsh-surfcore-adapter/`、`.artifacts/dsh-home/surfcore/{config.json,plugin.log}`

## 8. 未验证（不得当结论用）

- dsh-im 5.11.0 在 `superagent-local`（非 `web`）profile 上能否安装/启动。
- 直连会话是否绕开 DSH 审批与编排器 Policy（K4）。
- 客户端注入与 `dsh-vivy-studio` 侧栏/皮肤的真实冲突面（K3）。
- `consumeInbound` 在真实飞书账号上的行为（需飞书应用与 external-consumer 模式）。
- dsh-im 内部实现（**本轮只读官方文档，没读源码**）；"绕开编排器"是上游文档描述，不是本地验证。
- 上游"新系统删除 QQ 桥接"是依提交信息推断，未读新架构源码。
- 各渠道主动消息的官方限额/封号规则，沿用 11-10 的 `DV-DOC-002`（仍未核实）。
