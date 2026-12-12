# 验证 · DV-SA-001 / v0.0.2 主会话掩码

环境：Windows，Node v24.14.1，仓库根 `C:\Users\Administrator\Desktop\diva-dsh`，
宿主 PID 12848（12-11 06:57 启动，未重启）。

## 1. 定位证据（只读，不改宿主）

### 1.1 主会话工具表

解密 `orchestrator-4d1802aebad9163249a492fde7acb59a/session.v4.jsonl.zstd`
（多帧 zstd，按 magic `28 B5 2F FD` 切帧）后取最后一个 `request/header`：

```
last header: 2026-12-11T10:15:16.887Z   (18:15:16 CST)
tool count: 32
tools: assistant_goal, assistant_schedule, daily_board, gmail_read_message, gmail_search,
gmail_watch_status, job_kill, job_list, job_output, laputa_init, orchestrator_eval,
orchestrator_eval_decide, orchestrator_eval_read, orchestrator_evolution_request,
orchestrator_policy_sync, orchestrator_prompts_save, orchestrator_read, orchestrator_reply,
orchestrator_route, orchestrator_settings_save, orchestrator_thread_unsubscribe,
orchestrator_ticket_note, orchestrator_ticket_request_status, orchestrator_ticket_retry,
orchestrator_trigger_requeue, pwsh, read, read_image, render_ui, skill, understand_user,
validate_dsh_ui
```

没有 `subagent` / `list_agents` / `send_message` / `wait_agent` / `interrupt_agent` /
`list_subagent_models`。

### 1.2 运行中的 preset 是对的

```
POST http://127.0.0.1:3082/api/agentPresets/read  {"agentPreset":"dsh-superagent-router"}
→ ok，content 的 plugins 末尾是 delegation 组（tool-subagent-control + tool-subagent）
```

`agentPresets/list` 里 `dsh-superagent-router` 在列、无 `broken` 字段。

### 1.3 同一宿主上新开的 router 会话拿得到工具

```
POST /api/session/create   {"cwd":"…\\diva-dsh","agentPreset":"dsh-superagent-router"}
→ session-a1060da2-929e-498d-a1a4-a5e5e56b90b2
POST /api/session/prompt   {"requestId":"probe-tools-1", …, "content":[{"type":"text","text":"只回一句 pong。不要调用任何工具。"}]}
→ request/header 39 个工具，含 subagent / list_agents / send_message / wait_agent /
  interrupt_agent / list_subagent_models
```

结论：preset 供得上工具，差别只在主会话被 `Sessions.decorate()` 的掩码盖住。

### 1.4 编译产物里就是那张掩码

`superagent/lib/index.js`（12-11 05:03）行 10344-10354：

```
if (master) binding.disposers.push(agent.ctx.tools.restrict({ allow: [
"skill", process.platform === "win32" ? "pwsh" : "bash", "read", "read_image",
"job_output", "job_list", "job_kill", "render_ui", "validate_dsh_ui"
] }), …)
```

## 2. patch 链

`superagent/src` 的行尾**混着**：`sessions.ts`/`runtime.ts`/`http.ts`/`locales.ts` 是 LF，
`context.ts`/`prompts.ts` 是 CRLF；patch 文件同样混着（`superagent-personal.patch` 等 7 个是 CRLF，
`superagent-windows.patch` 等是 LF）。所以直接 `git apply patches/*.patch` 会失败，
必须照 `scripts/lib/source.mjs` 的 `patchText()` 做**逐文件**归一化：
先把 patch 统一成 LF，再对目标是 CRLF 的文件把那一段换成 CRLF。

复现脚本（不入库）：`.artifacts/normalize-patches.mjs`，归一化后逐个 `git apply`：

```
applied superagent-windows.patch exit=0
…（14 条，全 0）…
applied superagent-master-delegation.patch exit=0
```

不归一化时的失败样本：`superagent-worker-today.patch` → `error: patch failed: src/app/context.ts:6`；
`superagent-genui.patch` → `src/app/prompts.ts:114`。不是 patch 坏了，是行尾没对齐。

## 3. 构建

```
node scripts/build-bundle.mjs
$ pnpm install --frozen-lockfile   Already up to date (293ms)
$ pnpm run build                   tsdown v0.22.14 → lib/client.js 378.25 kB, lib/index.js 495.73 kB
✔ Build complete in 1690ms / 1848ms
Bundle rebuilt. Run "npm run restart" to load it.
```

沙箱说明：workspace-write 下 `spawnSync git` 直接 EPERM（命名管道限制），
本次以 danger-full-access 跑通构建（主人 18:4x 把审批策略改成 never，等价放行）。

构建后 `superagent/` 工作树干净（`withTemporaryPatch` 已回滚），`git status --porcelain` 空。

产物核对（`superagent/lib/index.js`）：

```
10090: const MAIN_TOOLS = [
10091: "skill", … 10102: "list_agents", …
10367: const parent = scopeParentOf(agent), allow = MAIN_TOOLS.filter((name) => agent.ctx.tools.get(name, parent));
10368: binding.disposers.push(agent.ctx.tools.restrict({ allow }), …)
```

## 4. 测试

```
node tests/superagent-router-overlay.test.mjs
✔ 7 tests, 7 pass, 0 fail
```

新增第 7 例断言：`superagent-master-delegation.patch` 在 `superagent-patches.json` 里、
`MAIN_TOOLS` 含六个名字、掩码那一行必须是 `MAIN_TOOLS.filter(name => agent.ctx.tools.get(name, parent))`。

## 5. 端到端：隔离宿主里主会话真的拿到了工具

不能重启 3082（会杀掉本会话），所以按 `scripts/lib/isolated-host.mjs` 的做法起了一个隔离实例
（独立 home `.artifacts/probe-delegation-home`、独立端口 **3099**、profile 复制时把 overlay
追加进 profile 层——`--patch` 与 profile 层是同一个叠放位置，效果等价），
等 superagent 自己建出主会话后，用 `session/prompt` 让它跑一轮，再读它会话日志里的 `request/header`：

```
== master session: orchestrator-0a50a8ddc0b641193305ed9d5123a2b0
== prompt: 200 {"ok":true,"value":{"accepted":true}}
== preset=dsh-superagent-router headers=1 tools=37
assistant_goal, assistant_schedule, daily_board, gmail_read_message, gmail_search,
gmail_watch_status, interrupt_agent, job_kill, job_list, job_output, laputa_init,
list_agents, list_subagent_models, orchestrator_eval, … orchestrator_trigger_requeue,
pwsh, read, read_image, render_ui, send_message, skill, subagent, validate_dsh_ui, wait_agent
== delegation present: subagent, list_agents, send_message, wait_agent, interrupt_agent, list_subagent_models
== missing: (none)
== 已停掉 pid=24800 / stopped=true
```

同一份 profile 的 3082 主会话是 32 个（多一个 `understand_user`、少六个 delegation）；
隔离实例 37 个 = 31 + 6，差的那个 `understand_user` 是 3082 profile 里才有的。
**主会话掩码通了**，剩下的只是 3082 重启。

## 未验证

1. **3082 重启后的真机主会话**：旧 `lib` 还在 PID 12848 内存里，必须主人外部终端 `npm run restart`。
   预期 32 → 38 个工具（+6）。
2. 一次真实派工：`subagent` 起子会话 → 子会话干活 → 回报；`send_message` 续跑。
3. 去掉 `--patch` overlay 后的退化路径：掩码里六个名字被过滤掉、主会话照常起来（隔离实例只验了带 overlay 的一侧）。
4. 桌面 shell 启动路径（`npm run start:shell`）是否同样加载新 `lib`——没查。


## 跑不了/没跑

- 在本会话里重启宿主：会把自己一起杀掉，按规矩留给外部终端。
- `npm test` 全量：本轮只改 patch 清单 / 新 patch / 一个测试文件，跑目标测试文件即可；全量留给重启后。
