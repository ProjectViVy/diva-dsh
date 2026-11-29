# 完整助手类 agent 差距盘点（对照 OpenDots / OpenBot 那批特性）

- 状态：**调研结论，未改任何代码与配置**（只写了 `docs/`、`docs/logs/`、`TODOLIST.md`）
- 日期：2026-11-23 (Asia/Shanghai)
- 上一次同类调研：[OpenDots 调研（2026-11-05）](opendots-survey.md) —— 这批「OpenBot 之类」的特性最早就是在那份里列的
- 2026-11-24 决策更新：本文保留横向对标的历史数据。五项产品能力、两种取数方式、复用与延后事项见[原话与 OpenDuet UA 研究](openduet-personal-assistant.md)。§4 估值只描述当时的对标口径，后续排期按[个人助手设计](../personal-assistant-design.md)的验收场景。
- 关联：[个人助手闭环 v2](personal-assistant-loop-v2.md)、[三源工作台调研](workbench-landscape.md)

---

## 0. 先说结论

1. **到 2026-11，「有没有」已经不构成差距——DSH 底座几乎每一项都有现成的包，我们缺的是接线、默认值和产品面。** 例：MCP 客户端 `dsh-mcp-client` 在仓库里（`deepseek-harness/packages/mcp/mcp-client`），base bundle 只挂了 `mcp-resources`（`packages/bundle/base/cordis.patch.yml:492`），要按 profile 自己加客户端条目——我们一条也没加；浏览器与电脑操作有 5 个 experimental 包，一个都没启用；实时语音有 TTS/ASR/世界网关，缺双向通话那一段。
2. **逐项对 OpenDots 那 13 条特性：5 条已具备或更强、4 条部分、4 条没有。** 没有的 4 条是：Spaces 共同文档、每 Dot 的电脑、每 Dot 的 MCP 连接与写操作审批、Composio 类外部账号（邮箱/日历）。
3. **真正的差距集中在「三条主链 + 三个底座接线」**：
   - A｜工具生态：**MCP 服务器 0 个**（能力有、接线无）→ 助手只能用手边自带的工具。
   - B｜电脑操作：**浏览器/桌面自动化未启用**（包在、profile 没开）→ 不能替你「去那个网站点一下」。
   - C｜主动：**只有「到点梳理」，没有「什么时候该开口」**（schedule 与 dsh-daily 一期覆盖前者）→ 不会主动关心，也不会停在门口等你点头。
   - 底座接线：实时双向语音、评估闭环（`benchmark/` 不存在）、多端常驻（PENS 桌面壳在建、移动端为零）。
4. **距离估计（推断，不是测量）**：功能面约 **75%**，能端到端用的面约 **60%**。分场景：干活（写码/查资料/跑命令）≈90%；代办（浏览器/外部账号）≈40%；陪伴（语音/形象/主动）≈55%；常驻（多端随时在线）≈35%。
5. **11-23 历史候选路线（已由 11-24 五项功能设计接续）**。 P0 三条（MCP 只读、浏览器操作、主动策略+审批卡）是 3–6 天级；P1 三条（实时语音、Spaces、桌面常驻）各 1–2 周级。四条决策见 §6，未拍板不实施。

---

## 1. 调查口径与限制

| 项 | 内容 |
| --- | --- |
| 「完整助手类 agent」定义 | 2026-11 八家主力（OpenDots、OpenHands、Codex、Claude Code、Manus、Letta、ChatGPT agent、Cursor）公开文档里**几乎逐项都有**的能力面，加上 OpenDots/OpenBot 的特性表（用户说的「那批」） |
| 外部方法 | 只取官方文档与仓库 README，访问日期 2026-11-23；**没有跑任何一方**，没有账号、没有容器 |
| 内部方法 | 读本仓 `plugins/*`、`patches/superagent-patches.json`、`deepseek-harness/packages/**` 的包清单与 README、**线上 profile 真身** `.artifacts/dsh-home/profiles/superagent-local/{package.json,cordis.patch.yml}`、`TODOLIST.md` |
| 关键限制 | ①`web_search` 因缺 `DEEPSEEK_API_KEY` 不可用，改用 `web_fetch` 抓官方页面（已在 §7 标注来源形态）；②DSH experimental 包**是否能在 Windows 上跑起来没有验证**；③「功能面 75% / 可用面 60%」是**估算**，不是打分表算出来的；④3082 仍是旧代码，本轮所有「已实现」判断都来自文件与测试，不是肉眼 |
| 隐私口径 | 不复述主人在 `.artifacts/` 里的任何路径细节与凭据 |

---

## 2. 现状：17 个能力域（本仓真实形态）

| # | 能力域 | 实现形态 | 证据 | 状态 |
| --- | --- | --- | --- | --- |
| 1 | 对话与会话 | DSH 自带 + `dsh-daily` 左栏 | `deepseek-harness/packages/session`、`plugins/dsh-daily` | 已验证可用（本会话即是） |
| 2 | 长期记忆 | ActMem（活跃）+ MemPalace（归档/知识图谱） | `plugins/memory`、`plugins/dsh-mempalace`、`docs/architecture.md:259-330` | 已落地；面板写面退役、只读投影 |
| 3 | 人格与身份 | Laputa（revision/CAS/回滚） | `plugins/dsh-laputa`、`docs/architecture.md:32-37` | 已落地 |
| 4 | 技能与工具扩展 | DSH `skill` + 本机 skills 目录；**MCP 客户端有包、profile 没挂、服务器 0 个** | `deepseek-harness/packages/skill`、`packages/mcp/mcp-client/README.md`（原文「No server is enabled by default」）、`packages/bundle/base/cordis.patch.yml:492` 只挂 `mcp-resources`、profile `cordis.patch.yml` 无 mcp 段 | 技能有；**MCP 未接线**（加一条 profile 条目即可） |
| 5 | 工具执行与沙箱 | DSH fs/bash/pwsh 沙箱 + policy | `deepseek-harness/packages/bundle/base/package.json`（`dsh-fs-sandbox`/`dsh-bash-sandbox`/`dsh-pwsh-sandbox`/`dsh-sandbox-policy`） | 有，**Windows 上是 ACL 类沙箱，非容器** |
| 6 | 定时与主动 | Superagent `settings.schedule`（14 个补丁里的 schedule/schedule-panel）+ `dsh-daily` 六源扫描 | `patches/superagent-patches.json`、`plugins/dsh-daily/job.js`、`docs/architecture.md:696` | 前半有用；**「该不该开口」没有** |
| 7 | 审批与回执 | Superagent Effect/Receipt + approval policy；语音 commit-send fail-closed | `patches/superagent-effects.patch`、`voice-closeout.patch`、`docs/architecture.md:694` | 语义有；**面向生活的审批卡 UI 无** |
| 8 | 语音 | TTS `dsh-local-voice`、ASR `dsh-local-asr`、世界网关（`capability-hub/src/http.mjs:130,141` 已有真实 tts/asr invoke；**README 说过期了**）、MOSS-Live 插槽 | `plugins/voice`、`plugins/asr`、`plugins/capability-hub`（word-gateway）、`docs/research/moss-live-tool-calling.md` | TTS/ASR 已接线（DV-VOICE-004/005 待重启验收）；**实时双向通话未接** |
| 9 | 视觉输入 | `dsh-see-now`（看屏幕/相机，按变化挑帧） | `plugins/dsh-see-now`、`skills/setup-see-now.mjs` | 已用在本次会话 |
| 10 | 电脑与浏览器操作 | DSH 两个一等包族 `packages/browser-use/browser-use`、`packages/computer-use/computer-use`，外加 `experimental/` 下 playwright / chrome-devtools / stagehand / cua 五种实现 | `deepseek-harness/packages/browser-use`、`packages/computer-use`、`packages/experimental/browser-use-*`、`computer-use-cua-driver-*` | **包在，profile 未启用** |
| 11 | 多 agent 编排 | DSH `subagent`/`workflow`/`agent-team` + Superagent orchestrator/worker | session 工具面（本会话有 `subagent`/`workflow`/`send_message`）、profile bundles 含 `dsh-experimental-agent-team-profile` | 已验证可用；**委派深度上限 1**（不能再套） |
| 12 | 界面 | DSH Web GUI + 面板插件 + genui 卡 + 皮肤 | `plugins/dsh-vivy-studio`、`dsh-daily`（`client.js`）、`third-party/genui` | 可用；排版刚回改过 |
| 13 | 外部渠道 | SurfCore QQ + B站（边缘适配器 → InputEnvelope） | `plugins/surfcore`（只读上游）+ `scripts/lib/surfcore-*.mjs` + `plugins/dsh-surfcore-adapter` | 已落地（平台限频/规则待核实） |
| 14 | 共同空间/可编辑文档 | —— | 查了 `docs/`、`plugins/*`、`docs/architecture.md` §15 | **没有**（MemPalace 是只读归档） |
| 15 | 自我进化 | continual-harness（证据→候选→人工发布）+ Evolution 面板 + AutoDream | `plugins/dsh-continual-harness`、`plugins/dsh-evolution`、`docs/architecture.md:411-486` | 已落地，且比 OpenDots 更保守（必过人工闸） |
| 16 | 可观测与评估 | 日志 + Evolution 记录 + `harness_benchmark` 工具；**仓库里没有评测集** | `harness_benchmark`（工具面可用）；`deepseek-harness/benchmarks/` 是场景目录不是评估集；根 `benchmark/` 不存在（`Get-ChildItem benchmark` 为空） | 半有：**评测闭环没建起来** |
| 17 | 部署与打包 | 源码级启动器（`scripts/`）；桌面壳 PENS 在建 | `package.json` scripts、`TODOLIST.md` DV-PENS-002…009 | 启动器可用；**打包未完成** |

---

## 3. 对照：OpenDots / OpenBot 那 13 条特性

外部事实来自 [OpenDots README](https://github.com/CopilotKit/OpenDots)（2026-11-23 抓取，其 Features 表与「Connections / Dot computers / Calls / Spaces」四节）与 [OpenHands Agent Canvas README](https://github.com/All-Hands-AI/OpenHands)（同日）。

| # | OpenDots 原语 | 它解决什么 | 我们今天的对应物 | 判定 |
| --- | --- | --- | --- | --- |
| 1 | **Spaces / Pages**：可搜索文档库 + 可视化编辑器 + 修订检查 | 一个不走 ticket 的共同生活空间 | 无（`docs/` 是文件，MemPalace 只读） | ❌ 没有 |
| 2 | **Specialist Dots**：每 Dot 名字/角色/工具/记忆权限 | 具名伙伴，权限按伙伴收窄 | Laputa 单人格 + `subagent` 定义；**没有「每伙伴权限收窄」** | 🟡 部分 |
| 3 | **Memory**：用户手管偏好清单 | 透明可编辑的偏好 | ActMem + MemPalace（强得多），但**没有轻量「用户偏好」入口** | ✅ 有（更强） |
| 4 | **Scheduled / background turns**：原会话里定时跑，可暂停/重试，中断标 Interrupted | 例行主动 | `schedule` + Superagent schedule + `dsh-daily`（六源、连续失败暂停、单飞） | ✅ 有 |
| 5 | **Review before saving**：Approve & save 卡，重复草稿可恢复 | 代你动手前确认 | Effect/Receipt + approval policy；**面向生活的卡片与「哪些动作必须问」清单没有** | 🟡 部分 |
| 6 | **Dot computers**：每 Dot 独立浏览器/文件/shell，可接管，动作记录 | 一个自己的房间 | DSH `computer-use-cua-driver-*`（experimental，未启用） | ❌ 没有 |
| 7 | **Connections**：每 Dot 挂 MCP，按工具开关，写操作过 Approve & run | 工具生态 | `dsh-mcp-client` 在 base，**服务器 0 个，无按工具审批 UI** | ❌ 没有 |
| 8 | **Connected apps**：Composio 接邮箱/日历 | 真实账号动作 | 无 | ❌ 没有 |
| 9 | **Text and calls**：WebRTC 实时通话 + 双方字幕 + 计时 + 回执 | 陪伴的语音面 | TTS/ASR/世界网关 + MOSS-Live 插槽；**实时链路没写** | 🟡 部分 |
| 10 | **Slack**：workspace/user 白名单 | 在既有聊天软件里出现 | QQ + B站（`dsh-surfcore-adapter`） | ✅ 有（更贴生活） |
| 11 | **Automatic Learning**：证据→候选→人工发布→下发 skill | 从相处中长能力 | continual-harness + Evolution + `harness_refine` | ✅ 有 |
| 12 | **Mascot**：按 identity 稳定形象与状态 | 身份的视觉连续性 | Live2D 独立舞台（`plugins/dsh-live2d` + `stage-app/`）+ 皮肤 + PENS 桌面壳在建 | 🟡 部分 |
| 13 | **AG-UI 流式工具卡** | 过程可见、可介入 | DSH Web GUI + genui `dsh-ui` 围栏卡 | ✅ 有 |

**计数：✅ 5 ｜ 🟡 4 ｜ ❌ 4。** 与 11-05 那次（当时 ✅ 6 / 缺口集中在 Spaces 与陪伴界面）相比，**没有变差，变的是缺口位置**：Spaces 与电脑操作仍然空着，而 MCP 与外部账号这两个当时没列进去的，现在成了入场券。

---

## 4. 还差多少（分场景估算）

| 场景 | 现在能走到哪一步 | 缺口 | 估 |
| --- | --- | --- | --- |
| 干活：写码、查资料、跑命令、改仓库 | 完整闭环（本会话即是） | 几乎没有；缺的是「干完自动汇报到某个渠道」的收尾 | ≈90% |
| 代办：去网站点一下、登账号、读邮件/日历 | 只能看（`see-now`），不能动 | 浏览器操作、MCP/外部账号、动作审批 | ≈40% |
| 陪伴：说话、被看见、主动关心 | 文字 + TTS/ASR + Live2D + 每日梳理 | 实时双向语音、主动开口策略、Spaces 共同笔记 | ≈55% |
| 常驻：换台机器/手机上也在、随手可叫 | 本机 Web GUI + QQ | 桌面壳（PENS 在建）、移动端、云端常驻 | ≈35% |
| **整体** | —— | —— | **功能面 ≈75%，可用面 ≈60%**（估算） |

**为什么「功能面 75% 但可用面 60%」**：底座有包 ≠ 用户能用。MCP、浏览器、电脑操作三项都是「包已装、开关没开、审批没定」的状态——这类差距最容易在盘点时被高估，也是最便宜能补的一批。

---

## 5. 卡点

| 编号 | 卡点 | 说明 | 对应决策 |
| --- | --- | --- | --- |
| K1 | MCP 的「谁批」没定 | 只读工具可以直接跑；写工具必须人工确认（OpenDots 就是这个模型）。DSH 侧目前没有「按工具粒度审批」的面板，接了 MCP 等于要么全放行、要么每次手改配置 | D1 |
| K2 | Windows 上没有真沙箱 | DSH 在本机是 ACL 类文件沙箱 + pwsh 约束，**不是容器**。浏览器/桌面自动化跑起来就是「用你的身份动你的电脑」；先接浏览器、桌面留到二期 | D2、D3 |
| K3 | Spaces 撞「唯一事实源」 | 可编辑文档必须先答「谁是内容事实源」：原文件系统 or 新资产所有者。否则就是第二事实源（`docs/architecture.md` §6.1） | D5 |
| K4 | 主动开口撞「不打扰」哲学 | `000-philosophy` 要求「人必须行动才有价值」；陪伴要求「你在，本身有价值」。这条只能在 Policy 层改写，不能靠提示词 | D4 |
| K5 | 没有评测闭环 | `benchmark/` 不存在，改完助手只能靠手感判断好坏；`harness_benchmark` 工具在，但没用例 | D7 |

---

## 6. 横向对标的历史候选（2026-11-23）

| 编号 | 决策 | 选项 | 推荐 | 影响面 / 代价 |
| --- | --- | --- | --- | --- |
| D1 | 要不要接 MCP | (a) 先接 1 个只读服务器（filesystem 或 github read-only）(b) 一次接 3 个含写工具 (c) 不接 | **(a)** | 改 profile `cordis.patch.yml` 一次、写一个 `scripts/setup-mcp.mjs`；半天内可验。风险：工具名 `mcp__*` 会进上下文，要控数量 |
| D2 | 要不要启用浏览器操作 | (a) 只在独立 profile 开 `browser-use-playwright-mcp` (b) 主 profile 直接开 (c) 不开 | **(a)** | `npm run setup` 级别改动 + 一个「开/关」设置项；**Windows 可用性未验证**（未核实项） |
| D3 | 桌面 GUI 自动化（cua）要不要现在做 | (a) 二期 (b) 现在接 | **(a)** | 权限最大、回归最难；等 D2 跑通再谈 |
| D4 | 「主动开口」归谁 | (a) Superagent Policy 出规则 + `dsh-daily` 只产候选，人点才说 (b) `dsh-daily` 自己决定开口 (c) 不做 | **(a)** | 改 Policy 文本 + 给 daily 加「候选」字段；1–2 天级。保住「不打扰」底线 |
| D5 | Spaces 归谁所有 | (a) 原文件系统为事实源，面板只做编辑+索引 (b) 新建资产所有者 | **(a)** | 一页文档 + 插件只读投影可先做；避免第二事实源 |
| D6 | 实时语音通话 | (a) 先做「按住说话」半双工（世界网关已有 ASR/TTS）(b) 直接 WebRTC 实时 (c) 只保留 TTS/ASR | **(a)** | 半双工 1 天级；WebRTC 要 MOSS-Live 事件桥，见 `moss-live-tool-calling.md` §5「现在不做」 |
| D7 | 评测 | (a) 先给助手场景塞 5 条 `harness_benchmark` 用例 (b) 等有稳定场景再说 | **(a)** | 半天；没有它，后面每条改动都只能靠观感 |

---

## 7. 参考

外部（均 2026-11-23 访问）：

- OpenDots 仓库 README（Features 表、Spaces / Dot computers / Connections / Calls 四节）：<https://github.com/CopilotKit/OpenDots>
- OpenHands Agent Canvas README（automations、ACP 多后端、Docker 沙箱）：<https://github.com/All-Hands-AI/OpenHands>
- 其余六家的能力矩阵与出处来自本轮只读调研的汇总（Codex `learn.chatgpt.com`、Claude Code `code.claude.com/docs`、Manus `manus.im/docs`、Letta `docs.letta.com`、Cursor `cursor.com/docs`），逐条 URL 见 `docs/logs/2026-11-assistant-agent-gap/v0.1.0/verification.md`

内部：

- `deepseek-harness/packages/mcp/mcp-client/README.md`（原文：No server is enabled by default）
- `deepseek-harness/packages/bundle/base/package.json`（95 个依赖：沙箱、subagent、workflow、skill、goal、jobs 都在）
- `deepseek-harness/packages/experimental/`（browser-use ×3、computer-use ×2、speech-to-text、voice-input、agent-team、hooks、webhook、plugin-market）
- `.artifacts/dsh-home/profiles/superagent-local/package.json`（24 个 bundles，无 mcp / 无 browser-use / 无 computer-use）
- `patches/superagent-patches.json`（14 个补丁）
- `docs/architecture.md` §6（唯一事实源）、§8（控制主链）、§11（Evolution）、§18（当前差异）
- `docs/research/opendots-survey.md`（2026-11-05 的同一批特性清单）
