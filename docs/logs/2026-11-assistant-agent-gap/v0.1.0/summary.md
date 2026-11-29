# 完整助手类 agent 差距盘点（v0.1.0）

- 日期：2026-11-23 18:46–19:0x (Asia/Shanghai)
- 状态：**调研交付，零代码改动**；等主人拍 D1–D7
- 报告：[docs/research/assistant-agent-gap.md](../../../research/assistant-agent-gap.md)

## 目标

主人 2026-11-23 18:46：「上次我们梳理出来了一批他们 openbot 之类的特性。你再去调研一下，为了实现一个完整的助手类agent，我们还差多少？」

「那批特性」= 2026-11-05《OpenDots 调研》§3 列的 14 条原语（Spaces、Dot 配置、Memory、定时任务、审批卡、Dot computer、Calls、Slack、Automatic Learning、Mascot、AG-UI 卡…）。本轮做两件事：①按今天的真实状态重算这批特性的 13 项落地情况；②用 2026-11 八家主力（OpenDots / OpenHands / Codex / Claude Code / Manus / Letta / ChatGPT agent / Cursor）的公开能力面当基准，给出「还差多少」。

## 结论（详细论证见报告）

1. **「有没有」不再是差距，差的是接线与产品面。** DSH base bundle 95 个依赖里已经有沙箱、subagent、workflow、skill、goal、jobs、MCP 资源；experimental 里有 browser-use ×3、computer-use ×2、speech-to-text、voice-input、agent-team、hooks、webhook、plugin-market。**profile 只启用了其中 24 个 bundle，MCP 服务器 0 个、浏览器/电脑一个没开。**
2. **13 条 OpenDots 特性：✅5 ｜ 🟡4 ｜ ❌4。** 缺的 4 条是 Spaces 共同文档、每 Dot 电脑、每 Dot MCP 连接与写操作审批、Composio 类外部账号。空着的仍是上次那两块（共同空间 + 电脑），新增两条入场券（MCP、外部账号）。
3. **真正的主链缺三条**：工具生态（MCP）、电脑操作（浏览器/桌面）、主动开口（现在只有「到点梳理」，没有「该不该说」与审批卡）。
4. **距离估计（推断）**：功能面 ≈75%，可用面 ≈60%。分场景：干活 ≈90%、代办 ≈40%、陪伴 ≈55%、常驻 ≈35%。
5. **推荐**：先做 P0 三条（MCP 只读 → 浏览器操作 → 主动策略+审批卡，3–6 天级），Spaces 与实时通话放 P1，桌面 GUI 自动化放 P2。

## 未验证（本轮）

- DSH experimental 的 browser-use / computer-use **能否在 Windows 上跑起来没验证**（没装、没跑）；
- `web_search` 因缺 `DEEPSEEK_API_KEY` 不可用，外部结论改由 `web_fetch` 抓官方页面与仓库 README 得出；未抓到的六家以只读调研汇总的形式引用，逐条 URL 在 `verification.md`；
- 「75% / 60%」是**估算**，没有任何打分表支撑；
- 3082 仍是旧代码，本轮所有「已实现」判断来自文件、profile 与测试，不是肉眼验收。

## 本轮无代码交付

只写了 `docs/research/assistant-agent-gap.md`、本目录四件套、`TODOLIST.md` 一条决策闸门条目。
