# 2026-12-superagent-delegation · v0.0.1-router-overlay

## 这轮修了什么

「日常」主会话（Superagent orchestrator）在 2026-12-10 07:53 之后派不了 worker：
工具表从 40 个掉到 31 个，`team_task_create` / `list_agents` 直接 `unknown tool`。

根因两条叠加，都在 12-03 前后的那次 DSH 运行时对齐之后才显形：

1. DSH 0.2.2-rc.5 重写 Agent Teams：`spawn_teammate` 删除、团队工具改成按 Session 开关且默认关，
   `tool-agent-team` 的四个工具带 `when: agentTeams.isEnabled(agent)`。该会话没有任何 `team/mode`
   记录 → 判定关闭 → 工具不注册。
2. `dsh-superagent-router` preset 本来就不含 subagent 工具（上游注释 `no subagents`），
   而「聊天消息 → ticket」这条路上游没有（ticket 只能从 trigger/candidate 产生）。

证据（会话 journal，zstd 多帧解压后）：
`request/header` seq 2253（11-27 13:17）40 个工具 → seq 2321（12-10 07:53）31 个；
`developer/message` seq 2322 是对应 9 个名字的 `tool-removal`；seq 2580 / 2586 两条
`Error: unknown tool`。

## 做法

新增 cordis patch-list overlay `patches/superagent-router-delegation.patch.yml`，
启动时经 `dsh --patch` 叠在 profile 层之后，把 `dsh-superagent-router-preset` 的 `config`
换成「上游原样插件表 + delegation 组」（`tool-subagent-control` + `tool-subagent`，子代理 `standard`）。

为什么不是 git patch：preset 在 `superagent/cordis.patch.yml`，宿主启动时从包目录读文本；
现有 `patches/superagent-*.patch` 是构建期临时打、构建完撤销，YAML 改了会被撤回。
README 级说明见 `docs/superagent-router-delegation.md`。

## 改动清单

| 文件 | 动作 |
| --- | --- |
| `patches/superagent-router-delegation.patch.yml` | 新增（overlay，约 120 行，含 delegation 组） |
| `scripts/lib/source.mjs` | 新增导出常量 `SUPERAGENT_ROUTER_OVERLAY` |
| `scripts/vivy-dsh.mjs` | start 的 invocation 加 `--patch <overlay>`，排在 `--no-open` 之前 |
| `tests/superagent-router-overlay.test.mjs` | 新增 6 例（结构 / 身份 / 漂移 / delegation 组 / 不在 git patch 清单 / 启动器顺序） |
| `docs/superagent-router-delegation.md` | 新增（缘由、接线、漂移规则、回滚、诊断） |
| `AGENTS.md` §1 | 落点表加「Superagent preset / 组合层配置」一行 |
| `TODOLIST.md` | 新增 DV-SA-001 条目（含「聊天→ticket 不做」的决策） |

## 结果

- 新测试 6/6；反向验证（删掉 delegation 组）2 例按预期变红，恢复后回到 6/6。
- 组合预检 `--dump-config`：`dsh-superagent-router-preset` 只出现一次，plugins 末尾是 `delegation` 组，
  `agentPreset: standard` 在位，启动退出码 0、无告警。
- 三个改动文件的 `node --check` 全 0。
- `vivy-sidebar-core` 26/26、`vivy-module-standard` 10/10（顺带回归）。

## 遗留

- **重启验收没做**：宿主还在旧启动参数上跑，必须主人在外部终端 `npm run restart` 才生效；
  本会话不能在自己宿主里重启。
- 团队任务板（`team_task_*`）仍需要该会话的 Team 开关；router preset 没挂 `commands`，
  `/team on` 大概率无效，走输入框旁的 Team 开关。本轮不默认打开。
- prompt 层面没有改：orchestrator 的提示词仍写「workers implement」。若实测模型不肯派，
  第二轮再改（首选存 prompt revision，零代码）。
- 「聊天 → ticket」的原生链路没做，已作为决策项记在 TODOLIST。
