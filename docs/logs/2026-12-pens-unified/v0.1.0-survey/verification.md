# PENS 单口方案调研 · 验证

只读轮，未改代码、配置、profile、依赖；未运行 MSP 节点、未连 MCP server。

## 命令与输出（实际）

| # | 命令 / 操作 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `node scripts/vivy-dsh.mjs status` | 宿主在跑 | `pids:[12848]`、`health.runtime:"ready"`、`url:http://127.0.0.1:3082`（2026-12-12 00:4x） |
| 2 | `msp_status`（会话工具） | dsh-msp 已装、0 节点 | `nodesDir:"C:\\Users\\Administrator\\.msp\\nodes"`，`peers:[]`、`a2a:[]`、`discovered:[]` |
| 3 | `Test-Path .workspace/dsh-msp-recovery` + 读 `dsh-msp/package.json` | 0.5.0 | `dsh-msp@0.5.0`；`lib/` 22 文件（msp.js 15916B、index.js 65471B 等） |
| 4 | 读 `dsh-msp/lib/msp.js` 头注释 | 帧类型可读 | `HELLO{manifest}`、`tool_call{payload:{tool,args},reqid}`、`ping/pong` 等；4 字节长度前缀 |
| 5 | grep `msp.js` 的入站/监听 | 若为 server 应有 `createServer`/`listen` | 零命中；`writeFileSync` 只写 prefs/signals/bindings → **纯客户端** |
| 6 | 读 `deepseek-harness/packages/mcp/mcp-client/README.md` | 能力清单 | tools + resources + instructions；`taskSupport==='required'` 拒绝；无 prompts/apps/skills；“image is the only durable rich-result bridge” |
| 7 | grep `presentCall|presentResult` in `packages/mcp/**` | 若无则无呈现层 | 零命中；`contracts.ts:94-102` 有可选展示钩子 |
| 8 | 读 `desktop-shell/main.cjs:456-490` | 桌宠窗现状 | `alwaysOnTop:true`、`backgroundColor:'#14161c'`、无透明/穿透/热键 |
| 9 | grep `desktop-shell/**`：`transparent|setIgnoreMouseEvents|globalShortcut` | 无业务命中 | 仅 CSS/PIXI 命中；无窗口 API 调用 |
| 10 | 读 `plugins/capability-hub/src/capabilities.mjs`、`plugins/asr/README.md`、`plugins/voice/src/{voice-tts.js,internal.mjs}` | 接口与鉴权 | 面板/组件双面；组件需 `x-component-token`；TTS 合成返回 `{path,durationMs,cached}`，无字节出口 |
| 11 | 读 `scripts/lib/skills.mjs`、`~/.../skills`、`.artifacts/dsh-home/skills` | 技能安装口径 | `author:'diva-dsh'` 认领、不覆盖用户技能；`$DSH_HOME/skills` 已落 4 件 |
| 12 | grep `dsh-connectors` 的 PENS 页 | 占位 | `PENS_BUNDLES`/`PENS_ABILITIES` 写死，文案「CENTER 未接入，当前只是占位条目」 |
| 13 | web_fetch MSP 站 `why-not-mcp` / docs | 定位与能力 | 8 字段 + 4 字节帧；模块/信号/任务；“MCP only at import time”；“trust equal to reachability” |
| 14 | web_fetch MCP `extensions/skills/overview`、`claude.com` 公告 | 扩展状态 | Skills Beta、SEP-2640 Final、`skills/list|get` + resources；官方矩阵 5 个 Partial；Claude 公测（2026-11-24 公告） |
| 15 | web_search MCP Apps / Tasks | 扩展状态 | Apps Stable（2026-01-26）；Tasks Beta→Core；audio 仅 base64 content block，SEP-2998 流式仍 open |

## 未跑

- `npm test` / 插件测试：本轮未改代码，未跑。
- MSP 节点实测：`~/.msp/nodes` 不存在，所有多节点行为为读码结论。
- MCP 连接实测：无 server、无凭据，未连。
- 端到端桌宠/语音：未启动舞台、未装模型（`$DSH_HOME/live2d` 无 `models/`）。

## 失败与修正

无命令失败。唯一不一致：MCP 官方扩展矩阵（Claude Code 全空）与 Claude Code 自身文档（支持 Tasks）冲突；报告按「以产品文档为准、矩阵视为滞后」处理，并列为未核实（报告 §9.1）。
