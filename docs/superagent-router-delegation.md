# Superagent 主会话的派工能力（router preset delegation overlay）

## 是什么

`patches/superagent-router-delegation.patch.yml` 是一份 **cordis patch-list overlay**，
在启动时用 `dsh --patch <文件>` 叠加在 profile 层之后，把 `dsh-superagent-router`
preset 的 `config` 换成「上游原样插件表 + 一个 delegation 组」。

delegation 组照抄 `dsh-superagent-worker` preset 的同一段：`tool-subagent-control` +
`tool-subagent`（`provider: spawn`、`toolName: subagent`、`agentPreset: standard`）。
子会话因此是普通 DSH `standard` 子代理：能读写文件、能跑命令，不再是「没有手的 orchestrator」。

## 为什么需要它

1. **上游设计**：Superagent 的主会话定义为「只路由」（`superagent/cordis.patch.yml` 里
   router preset 的注释就是 `no subagents`），执行交给 ticket worker。
2. **聊天没有原生派工路**：ticket 只能从 trigger / candidate 产生
   （`src/app/api.ts` 只有 `GET tickets/:id`、`POST .../retry|stop`；`orchestrator_route` 只认
   `trigger_id`，trigger 来自 GitHub / 飞书之类的 source）。在日常里说一句话，不会变成 trigger。
3. **11 月那套是怎么来的**：旧 DSH 的 Agent Teams 把 `spawn_teammate` 等 9 个工具直接挂在会话上；
   `docs/logs/2026-11-main-runtime-cutover` 之后代码换成 DSH 0.2.2-rc.5，
   Agent Teams 改成「按 Session 开关、默认关、删掉 `spawn_teammate`」，
   于是 2026-12-10 07:53 工具注册表把这 9 个工具摘掉了
   （journal `seq 2321` 头 40→31、`seq 2322` `tool-removal`、`seq 2580/2586` `unknown tool`）。

## 为什么不能用 `patches/*.patch`

preset 写在 `superagent/cordis.patch.yml`，宿主**启动时**从包目录按文本读取；
`patches/superagent-*.patch` 是构建期临时打、构建后撤销的 git patch
（`scripts/lib/source.mjs` 的 `withTemporaryPatch`），只有编译进 `lib/*.js` 的 `src/*.ts`
改动才活到运行期。对 YAML 的补丁改完就被撤掉，等于没改。

所以：**代码改动用 git patch，preset 配置用 overlay**。overlay 不入
`patches/superagent-patches.json`（那个清单只列 git patch）。

## 接线

`scripts/vivy-dsh.mjs` 的启动参数：

```js
sourceRuntimeInvocation(ROOT, ['--profile', PROFILE, '--patch', join(ROOT, SUPERAGENT_ROUTER_OVERLAY), '--no-open'])
```

`--patch` 必须排在 `--no-open` 之前：CLI 的 launcher flag 在第一个不认识的参数处结束，
之后全部当 app 参数（`apps/cli/src/args.ts` 的 `passThroughOptions`）。
路径常量 `SUPERAGENT_ROUTER_OVERLAY` 在 `scripts/lib/source.mjs`，启动器与测试共用。

## 为什么还需要一个 git patch：主会话掩码

preset 只是「供得上」工具。`dsh-superagent` 在 `Sessions.decorate()` 里还给主会话套了一张白名单：

```ts
if (master) agent.ctx.tools.restrict({ allow: [...] })   // 只留 skill / 壳 / read / job / UI
```

`tools.restrict()` 掩的是 agent **继承来的全局工具**，preset 挂的 delegation 工具正好在这一层，
于是被整张盖掉；agent 自己 scope 上注册的 `orchestrator_*` 不受影响。
2026-12-11 的实测：overlay 已生效（活的 `agentPresets/read` 里有 delegation 组）、
同宿主新开的 router 会话 39 个工具，但主会话仍是 32 个、一个 delegation 都没有。

所以 `patches/superagent-master-delegation.patch` 把那张白名单换成
`MAIN_TOOLS` + `MAIN_TOOLS.filter(name => agent.ctx.tools.get(name, parent))`：
preset 供的六个名字留下，profile 没供的（没加 `--patch` 时）自动漏掉——
`tools.restrict()` 对看不见的名字会抛错，照抄名字会把主会话直接弄挂。

分工：**preset 配置走 overlay，掩码逻辑走 git patch。**

## 影响面

- 只替换 `dsh-superagent-router-preset` 这一条；ticket worker 的 `dsh-superagent-worker`
  preset、通知、ticket、看板、面板都不动。
- 无持久化变更、无数据迁移：删掉启动参数即恢复原样。
- 隔离实例 / 验收脚本不走这条启动路径，因此合成不变（本轮有意只改生产 start）。

## 漂移规则

overlay 里的插件行是上游 router preset 的副本，`tests/superagent-router-overlay.test.mjs`
会逐行比对 `superagent/cordis.patch.yml`：

- 上游加/删/改插件行 → 测试变红，提示 `upstream router preset changed; re-sync the overlay rows`；
  修法：把那一行同步进 overlay，**delegation 组保持在最后**。
- 上游改 preset `id`/`name` → 开机告警 `patch: entry ... not found` 或 `name mismatch`，
  工具不出现（失败是响的，不会静默）。
- overlay 文件路径错 → `dsh --patch` 启动直接报错。

## 验证

1. `node tests/superagent-router-overlay.test.mjs`（7 例：结构 / 身份 / 漂移 / delegation 组 /
   不在 git patch 清单 / 启动器参数顺序 / master 掩码保留六个工具）。
   反向验证：删掉 delegation 组会红 2 例；删掉 `superagent-master-delegation.patch` 的 `MAIN_TOOLS`
   行或把它从清单里拿掉，新那例会红。
2. 组合预检：`dsh --profile superagent-local --patch patches/superagent-router-delegation.patch.yml --dump-config`
   里 `dsh-superagent-router-preset` 只出现一次，且 plugins 末尾有 `delegation` 组。
   掩码在构建产物里核对：`superagent/lib/index.js` 的 `MAIN_TOOLS` + `restrict({ allow })`。
3. 重启后（主人在外部终端执行，改了 `superagent/lib` 就必须重启）：

| 编号 | 验收 |
| --- | --- |
| A1 | 启动日志无 `patch: entry` / `name mismatch` / `config conflict` |
| A2 | 日常会话第一条 `request/header` 从 32 个工具变 38 个（+`subagent` `list_agents` `send_message` `wait_agent` `interrupt_agent` `list_subagent_models`） |
| A3 | 一句话派活 → `list_agents` 出现子会话，子会话完成并回报 |
| A4 | `send_message` 追问能续跑 |
| A5 | ticket worker / 通知 / 看板 / 面板不变 |
| A6 | 去掉 `--patch` 后重启：主会话照常起来（掩码过滤掉六个名字），六个工具干净消失 |

## 回滚

删掉 `scripts/vivy-dsh.mjs` 里的 `'--patch', join(ROOT, SUPERAGENT_ROUTER_OVERLAY),` 一处，
下次启动即恢复原样；overlay 文件留着可随时再开。无数据变更。

## 诊断：工具又没了怎么办

会话日志是多帧 zstd（`session.v4.jsonl.zstd`，每帧独立）。查某个会话某轮的 request header：

1. 按 magic `28 B5 2F FD` 切成帧，逐帧 `zlib.zstdDecompressSync`，拼成 JSONL；
2. 取 `type === 'request/header'` 的 `data.header.tools[].name`；
3. 看 `developer/message` 里有没有 `tool-removal` / `tool-addition`。

探针脚本不用入库：`scripts/lib/source.mjs` 之外的两条事实（工具由 `tool-agent-team` 的
`when: agentTeams.isEnabled` 控制、`defaultEnabled` 默认 false）写在
`docs/research/dsh-0.2.2-upgrade.md` 与 `deepseek-harness/packages/team/agent-team/README.md`。

## 已知边界

- **不解决「聊天 → ticket」**：那要绕开上游 admission/policy，安全性另议，TODOLIST 里留了决策项。
- **团队任务板（`team_task_*`）仍需开关**：新 DSH 里它按会话开关、默认关；router preset 没挂
  `commands`，`/team on` 大概率不生效，用输入框旁的 Team 开关。开不开不影响派工本身。
- preset 的 `description` 沿用上游原文（含「只含路由所需的工具」），为了漂移测试逐字比对；
  这个 preset 本来就不供手动选择，文案不改。
