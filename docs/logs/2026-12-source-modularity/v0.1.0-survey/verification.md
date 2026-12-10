# 验证记录（只读调研）

本轮无代码改动；验证 = 读取路径与工具输出。时间 2026-12-05 00:37–00:58（Asia/Shanghai）。未运行 `npm test` / `npm start` / 任何写命令；`pwsh` 未使用。

| # | 读取 / 调用 | 预期 | 实际 |
|---|---|---|---|
| 1 | `TODOLIST.md` `## NOW`（`:9-25`） | 当前任务 | DV-EVO-012 / -010 / -009；**无**来源模块化条目 → 本调研进决策闸门 |
| 2 | `docs/architecture.md:22-64,256` | 来源方向 | 「后续 Source/Channel 通过同一 `SourceKind` 契约接入」 |
| 3 | `superagent/src/sources/registry.ts`（全 138 行） | 注册/卸载/未安装 | `register()` 返 disposer、重复 id 抛错、`instances()` 含 `installed:false`、缺 kind 时 `scope` 返回 `source_not_installed` |
| 4 | `superagent/src/sources/kind.ts:85-113` | 契约字段 | schema/fields/health/scope/channel/threadContext/find/repliesTo/policy/environment；**无**工具/动作位置 |
| 5 | `superagent/src/sources/host.ts:23-66` | 宿主接口 | `SourceHost.sources` + `context(kind)`；`SourceContext` 暴露 receive/state/threads/tickets/notify/report |
| 6 | `superagent/src/app/runtime.ts:51,109-114` | 注册点 | `declare Context { orchestrator: SourceHost }`；registry 构造与动态注册 hook |
| 7 | `superagent/src/sources/feishu.ts:133`、`github.ts:113` | 内置来源也是插件式注册 | `ctx.effect(() => ctx.orchestrator.sources.register(...))` |
| 8 | `plugins/dsh-surfcore-adapter/src/index.mjs:13,36-41` | 外部来源范例 | `inject:['orchestrator','webServer']`；register + context + health；disposer 成对 |
| 9 | 同上 `ingress.mjs:9,48,136` | 跨进程入站 | `POST /orchestrator/api/inputs`、`sourceId:'surfcore'`、`x-orchestrator-request: 1` |
| 10 | 同上 `egress.mjs:270` | trusted | `trusted: true`（kind 声明） |
| 11 | `patches/superagent-input.patch:175-176,236,283-293,446` | trusted/inputs | 仅 trusted 来源可提交 inputs；trusted 免发送者白名单；`localKind` 在 runtime 注册 |
| 12 | `patches/superagent-personal.patch:729` | 测试里注册 | `next.sources.register(feishuKind); next.sources.register(githubKind)` |
| 13 | `superagent/src/app/views/settings.ts:30-37` | 面板由 registry 生成 | title/description/fields/facts/installed/policy 全部来自 kind |
| 14 | `superagent/src/client/source.tsx:40-49` | 未安装态 | `sourceNotInstalled` 标签 + 提示 |
| 15 | `superagent/src/client/eval.tsx:142` | 策略页签过滤 | `sources.filter(s => s.installed && s.policy)` → 无 policy 的 kind 不出现 |
| 16 | `superagent/package.json:11-21` | 是否导出契约 | 仅 `.` / `./client` / `./github-watch` / `./feishu-watch`；**无** `./sources/kind` |
| 17 | `superagent/cordis.patch.yml:4-12` | 内置来源装配 | github-watch / feishu-watch 是独立 bundle 条目 |
| 18 | `deepseek-harness/packages/mcp/mcp-client/src/tools.ts:177`；grep `presentCall|presentResult` | MCP 呈现面 | 只 `ctx.tools.register(definition)`；两个 present 字段 0 命中 |
| 19 | `dsh-msp/lib/index.js:1-20`；grep `tools.register`/`orchestrator` | 工具 vs 来源 | 7 处 `ctx.tools.register`；`orchestrator` **0 命中** |
| 20 | `dsh-msp/lib/msp.js:146-165,272-274` | 节点发现 | 声明文件 endpoint + timestamp，30s 过期；工具来自握手 manifest |
| 21 | `dsh-msp/lib/signals.js:2-15` | 信号语义 | 「组装成 `user/message` … 只 inject，不唤醒」，source 标 `plugin: dsh-msp` + `form:"notice"` |
| 22 | `dsh-msp/README.md:77-100` | 工具命名/断线 | `msp_<node>_<tool>`；断开不摘、租约过期才摘；MANIFEST_UPDATE 动态增删 |
| 23 | `msp_status` 工具调用 | 节点现状 | `nodesDir=C:\Users\Administrator\.msp\nodes`；`peers: []`、`a2a: []`、`discovered: []` |
| 24 | profile `package.json:5-32,34-69` | 分发现状 | 28 依赖 = 27 `link:` + `dsh-msp: 0.5.0`；30 个 bundle |
| 25 | `scripts/lib/component-setup.mjs:176-202` | 内置包 | 20 个（memory/voice/asr/see-now/…/daydream-badge） |
| 26 | `.gitmodules`（grep `[submodule]`） | 子模块数 | 25 个（AGENTS.md 记 26，差额未追） |
| 27 | `user-plugins/README.md:7-17` | 第三档安装 | 不钉 tag、不进 componentPackages、不进根仓 git |
| 28 | `.workspace/pens/docs/DECISIONS.md:388-442` | PENS 设计 | Bundle 按包选机制；Ability=MSP 节点；节点运行/挂载分开记录 |
| 29 | `.workspace/pens/README.md:123-133` | PENS 实现状态 | 「Neither is packaged as a PEN yet, and no PENS runtime loads them.」 |
| 30 | `.workspace/pens` grep `node_id|msp/nodes|\.msp` | PENS 是否已有 MSP | **0 命中** |
| 31 | `docs/research/pen-two-channel-standard.md:19-31` | MSP 结论 | 形状比 MCP 合适；无认证、alpha、DSH 适配器曾 404；「借语义不借依赖」 |
| 32 | 同上 `:277,301`（仅 grep 命中，未读全节） | 生态冷度 | `msp-py` 0.1.0a1/a2；`msp-ts` 0 star、最后提交 2026-10-28 |
| 33 | `docs/research/pens-design.md:11-23` | 4 恒定工具理由 | Blender 32 工具 ≈8.9k token/轮；工具数随应用线性涨 |
| 34 | `TODOLIST.md:326` | 前例 | 「不做 DIVA 内置，改走 PENS」，widgets 子模块整体移入隔离区 |
| 35 | `TODOLIST.md:342-348` | MSP 安装状态 | profile 安装 applied；零节点；面板/真节点未验 |

## 未能验证

- 没有真 MSP 节点：租约过期摘工具、`msp_call_wait` 三层等待、error→throw 只在源码/README 层面确认。
- 未做安装/卸载实验：外部 kind 的 revision、`source:` block 在重启/重装后的表现是代码推断。
- 未测 token 成本：8.9k/26.8k 是 `pens-design.md` 引用的别家实测，不是本机。
- `.gitmodules` 25 与 AGENTS.md「26」的差额未追。
