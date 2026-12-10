# 验收 · DV-SA-001（router preset delegation overlay）

**前提**：主人在**外部终端**执行 `npm run restart`（在会话里重启会连命令一起被杀），然后打开 3082。

| 编号 | 判据 | 谁验 | 结果 |
| --- | --- | --- | --- |
| A1 | 新日志文件里搜不到 `patch: entry` / `name mismatch` / `config conflict`；启动正常、页面能开 | 主人 / 代理读日志 | ☐ |
| A2 | 日常会话第一条请求的工具表从 31 个变 37 个：新增 `subagent`、`list_agents`、`send_message`、`wait_agent`、`interrupt_agent`、`list_subagent_models` | 代理解会话 journal 的 `request/header` | ☐ |
| A3 | 在日常说一句明确的活 → orchestrator 调 `subagent` → `list_agents` 能看到子会话 → 子会话完成后回报 | 主人一句话 | ☐ |
| A4 | 对同一个子会话用 `send_message` 追问，子会话续跑并回报 | 主人 | ☐ |
| A5 | ticket worker、通知、看板、进化/人格面板行为不变 | 代理抽查 / 主人 | ☐ |
| A6 | 回滚演练：注释掉 `scripts/vivy-dsh.mjs` 里的 `'--patch', join(ROOT, SUPERAGENT_ROUTER_OVERLAY),` 后重启，六个工具干净消失、无报错 | 代理（可选，需再重启一次） | ☐ |

判定：A1–A5 全过 → 条目改 `done`；A3 或 A4 不成立 → 先看 prompt（orchestrator 仍写
「workers implement」），按 summary 的遗留第 3 条走 prompt revision，再复验。

## 已知不进这轮验收

- 团队任务板 `team_task_*`：需要该会话的 Team 开关（输入框旁），不开也不影响派工。
- 桌面 shell（`npm run start:shell`）启动路径是否带 overlay：本轮未查。
