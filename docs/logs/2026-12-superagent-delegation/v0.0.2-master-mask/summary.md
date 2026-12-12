# 2026-12-superagent-delegation · v0.0.2-master-mask

## 这轮修了什么

v0.0.1 的 overlay 把 delegation 组塞进了 `dsh-superagent-router` preset，重启后「日常」主会话
**还是**没有 `subagent` / `list_agents` / `send_message` / `wait_agent` / `interrupt_agent`
（2026-12-11 18:15 那一轮工具表 32 个，`tool-addition` 只有 `daily_board`）。

根因在下一层：`dsh-superagent` 自己给主会话套了一张**白名单**。
`superagent/src/app/sessions.ts` 的 `Sessions.decorate()` 对 `master` 调
`agent.ctx.tools.restrict({ allow: [...] })`，只放行
`skill`、`pwsh`(win)/`bash`、`read`、`read_image`、`job_output`、`job_list`、`job_kill`
（本仓 `superagent-genui.patch` 另加 `render_ui`、`validate_dsh_ui`）。
preset 里挂的 delegation 工具是**继承来的全局工具**，被这张掩码一起盖掉；
只有 agent 自己 scope 上注册的工具（`orchestrator_*` 等）不受影响。
所以 overlay 再对也没用——工具从没进过主会话。

## 证据

1. 运行中的宿主（PID 12848，12-11 06:57 启动）里读活的 preset：
   `POST /api/agentPresets/read {"agentPreset":"dsh-superagent-router"}` → 插件表**含** `delegation` 组
   （`tool-subagent-control` + `tool-subagent`，`agentPreset: standard`）。overlay 确实生效。
2. 同一宿主上新建一个 router preset 会话（`session-a1060da2-…`，`session/create` +
   `session/prompt`）：`request/header` **39 个工具**，六个 delegation 工具全在。
   → preset 供得上；只有被 decorate 的主会话拿不到。
3. 主会话 `orchestrator-4d1802aebad9163249a492fde7acb59a` 最后一轮（18:15）**32 个工具**，
   没有 delegation。12-09 23:53 那轮 `tool-removal` 掉的是旧版团队工具（9 个），与此无关。
4. `superagent/lib/index.js`（12-11 05:03 构建）里 master 掩码就是那张 9 个名字的白名单。

## 做法

新增构建期 git patch `patches/superagent-master-delegation.patch`，登记进
`patches/superagent-patches.json`（排最后，叠在 `superagent-genui.patch` 之后）：

- 新常量 `MAIN_TOOLS` = 原白名单 + `subagent`、`list_agents`、`send_message`、`wait_agent`、
  `interrupt_agent`、`list_subagent_models`；
- 掩码改成 `MAIN_TOOLS.filter(name => agent.ctx.tools.get(name, parent))`（`parent = scopeParentOf(agent)`，
  与同文件 `workOnly()` 对 worker 的写法一致）。为什么要过滤：`tools.restrict()` **对看不见的名字会抛错**，
  而没加 `--patch` overlay 的 profile 根本没有这六个工具（v0.0.1 的 A6 就是「去掉 overlay 后干净消失」），
  照抄名字会把主会话直接弄挂。

为什么是 git patch 而不是 overlay：掩码是 TypeScript 逻辑，只有编译进 `lib/` 才活到运行期；
preset 用 overlay，代码用 patch，分界见 `docs/superagent-router-delegation.md`。

## 改动清单

| 文件 | 动作 |
| --- | --- |
| `patches/superagent-master-delegation.patch` | 新增（2 个 hunk：`MAIN_TOOLS` + master 掩码） |
| `patches/superagent-patches.json` | 追加该 patch（第 16 条） |
| `superagent/lib/*` | 重新构建（`node scripts/build-bundle.mjs`，tsdown） |
| `tests/superagent-router-overlay.test.mjs` | +1 例：patch 已登记、六个名字在 `MAIN_TOOLS`、掩码必须过滤 |
| `docs/superagent-router-delegation.md` | 补「主会话掩码」一节与新的验收项 |
| `TODOLIST.md` | DV-SA-001 状态与下一步更新 |

## 结果

- 16 个 patch 按清单顺序全部 `git apply` 成功（先做 `patchText` 等价归一化，见 verification）。
- `node scripts/build-bundle.mjs`：`pnpm install` up-to-date，tsdown 构建成功（1.7s / 1.8s）。
- 新 `lib/index.js` 里有 `MAIN_TOOLS`（行 10090）与
  `MAIN_TOOLS.filter((name) => agent.ctx.tools.get(name, parent))`（行 10367）。
- `node tests/superagent-router-overlay.test.mjs` **7/7**。
- **端到端**（隔离宿主，端口 3099，同一份 profile + 新 lib）：superagent 建出的主会话
  `orchestrator-0a50a8ddc0b641193305ed9d5123a2b0` 一轮之后工具表 **37 个**，六个 delegation 工具全在，
  `missing: (none)`。3082 上同一会话仍是 32 个——差别只在于它还在旧 lib 内存里。

## 遗留

- **重启验收没做**：运行中的宿主在 06:57 就把旧 `lib` 读进内存了；本会话在自己宿主里重启会把自己一起杀掉。
  主人在外部终端 `npm run restart` → Ctrl+F5 → 日常里说一句派活的话。
- 探针会话 `session-a1060da2-929e-498d-a1a4-a5e5e56b90b2`（标题来自我发的那句 pong）留在会话列表里，
  只发过一句「只回一句 pong。」，主人不需要可以直接删。
- 团队任务板 `team_task_*` 仍需该会话的 Team 开关，本轮同样不默认开（与 v0.0.1 一致）。
- prompt 层的「workers implement」文案没动；若重启后模型仍不肯派，再改 prompt revision。
