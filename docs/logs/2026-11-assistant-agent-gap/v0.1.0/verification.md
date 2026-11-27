# 验证记录：完整助手类 agent 差距盘点（v0.1.0）

只读调研。下面是本轮跑过的命令、看到的输出，以及外部来源。

## 1. 本仓能力面

| 命令 | 关键输出 |
| --- | --- |
| `Get-ChildItem plugins -Directory` + 读各自 `package.json` 的 description | 20 个目录（17 个自有插件 + `surfcore` 上游子模块 + `_shared`）：`dsh-daily`、`dsh-mempalace`、`dsh-laputa`、`dsh-see-now`、`dsh-live2d`、`dsh-vivy-studio`、`dsh-continual-harness`、`dsh-evolution`、`dsh-surfcore-adapter`、`dsh-actmem-recap`、`dsh-ui-scope`、`dsh-vivy-tone`、`dsh-superagent-reset`、`dsh-skin-manager`、`capability-hub`、`memory`、`voice`/`asr` |
| `Select-String patches\superagent-patches.json` | 14 个补丁：windows / personal / subject / input / effects / surfcore / voice / context / schedule / schedule-panel / voice-closeout / persona / worker-today / genui |
| `Get-ChildItem deepseek-harness\packages -Directory` | 52 个包族：含 `mcp`、`browser-use`、`computer-use`、`schedule`、`subagent`、`workflow`、`skill`、`goal`、`jobs`、`deliverables`、`sandbox`、`acp` |
| 同上 `packages\experimental -Directory` | 47 个：`browser-use-playwright-mcp`、`browser-use-chrome-devtools-mcp`、`browser-use-stagehand-native`、`computer-use-cua-driver-{mcp,native}`、`speech-to-text`、`voice-input-bundle`、`agent-team`、`hooks-*`、`webhook`、`plugin-market-bundle`、`tool-session-query` 等 |
| `packages\bundle\base\package.json` | 95 个依赖；`dsh-fs-sandbox`/`dsh-bash-sandbox`/`dsh-pwsh-sandbox`/`dsh-sandbox-policy`/`dsh-subagent`/`dsh-tool-workflow`/`dsh-skill`/`dsh-goal`/`dsh-jobs-local`/`dsh-mcp-resources` 都在 |
| `packages\mcp\mcp-client\README.md` | 原文：「Configure one server per entry… **No server is enabled by default.**」 |
| `.artifacts\dsh-home\profiles\superagent-local\package.json` → `dsh.profile.bundles` | 24 个 bundle：base + web-app + 我们 17 个 + `dsh-experimental-agent-team-profile` + `dsh-experimental-auto-review` + genui + ui-scope + oil-ui；**无 mcp 配置、无 browser-use、无 computer-use** |
| `.artifacts\dsh-home\profiles\superagent-local\cordis.patch.yml` | 只有 webserver / superagent / ui 设置 / llm provider / laputa；无 mcp 段 |
| `Get-ChildItem benchmark` | 空（不存在）→ 评测闭环没建起来 |
| `Get-ChildItem .artifacts\dsh-home\skills -Directory` | 3 个：`card-guide`、`diva-dream`、`more-faster-better-economical` |

## 2. 外部来源（均 2026-11-23 访问）

直接抓取成功（`web_fetch` 200）：

- <https://raw.githubusercontent.com/CopilotKit/OpenDots/main/README.md> —— Features 表 + Spaces / Specialist Dots / Dot computers / Review before saving / Connections / Connected apps / Text and calls / Slack 各节。**注意：这份 README 明确写了 MCP 与写操作审批**（「Give a Dot tools from any MCP server… Any other tool pauses for an Approve & run card」），与另一路调研里「OpenDots MCP 未查到」的结论相反，以 README 为准。
- <https://raw.githubusercontent.com/All-Hands-AI/OpenHands/main/README.md> —— Agent Canvas：ACP 多后端（OpenHands / Claude Code / Codex / Gemini / Pi / OpenCode）、automations（schedule + webhook + Slack/GitHub/Linear）、Docker 沙箱、Agent Server API。

未直接抓取、由只读调研汇总（转述，未逐页复核）：

- Codex：`learn.chatgpt.com/docs/{customization/memories,automations,computer-use,features/voice,agent-configuration/subagents,permission-modes,sandboxing}`
- Claude Code：`code.claude.com/docs/en/{overview,sandboxing,monitoring-usage,memory,sub-agents}`
- Manus：`manus.im/docs/{features/overview,integrations/connectors}`、`manus.im/blog/introducing-manus-2-0`
- Letta：`docs.letta.com/`（导航：Memory / Schedules / Computers / Subagents / Permissions / Channels / MCP / Skills）
- Cursor：`cursor.com/docs/cloud-agent`、`cursor.com/docs`（导航：Voice Chat / Subagents / Plugins / Skills / Automations）
- ChatGPT agent：`learn.chatgpt.com/docs/{dots/tasks-and-memory,computer-use,automations,dots/channels}`

## 3. 未验证

- DSH browser-use / computer-use 在 **Windows** 上是否可运行（只读了包清单与 README，没装没跑）；
- MCP 客户端接一个真实服务器后的工具命名、上下文占用、审批面（没接线）；
- 336 行的 OpenDots README 与我 11-05 那份本地克隆（commit `d4214af`）之间的差异细节（只看结论层）；
- 「功能面 75% / 可用面 60%」是估算。


## 4. 复核后的三处精度修正（2026-11-23 19:1x，另一路只读盘点交叉验证）

| 原写法 | 修正为 | 依据 |
| --- | --- | --- |
| 「MCP 客户端在 base bundle 里」 | base bundle **只挂 `mcp-resources`**（`packages/bundle/base/cordis.patch.yml:492`）；`dsh-mcp-client` 要按 profile 自己加一条（serverName / transport / command），我们一条没加 | 读 base 的 cordis.patch.yml |
| 「浏览器/电脑操作在 experimental 下」 | 两个**一等包族**在 `packages/browser-use/browser-use`、`packages/computer-use/computer-use`；`experimental/` 下是 playwright / chrome-devtools / stagehand / cua 五种实现 | `Get-ChildItem packages\browser-use,packages\computer-use` |
| 「多 agent 编排已验证可用」 | 已验证，但**委派深度上限 1**（subagent 不能再套 subagent） | 只读盘点交叉验证 |

另：`plugins/capability-hub/README.md` 仍写「未接任何能力、没有 invoke」，而 `src/http.mjs:130,141` 已有真实 tts/asr invoke——**README 过期**，本轮只记录不修改。
