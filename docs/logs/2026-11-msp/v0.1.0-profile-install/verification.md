# 验证记录 · dsh-msp 0.5.0

时间：2026-11-27 17:2x–17:3x（Asia/Shanghai）
环境：`DSH_PROFILE=superagent-local`，`DSH_PROFILE_DIR=.artifacts/dsh-home/profiles/superagent-local`，
DSH `0.2.1-rc.5`，宿主 `http://127.0.0.1:3082`，本机没有任何 `~/.msp/nodes`。

## 1. 安装

`plugin_manager install_bundle target=dsh-msp@0.5.0` →

```json
{"stage":"enable","target":"dsh-msp","enabled":true,"changed":true,"application":"applied",
 "registries":[null],
 "packageResult":{"exitCode":0,"output":"...dependencies:\n+ dsh-msp 0.5.0\nDone in 1.4s using pnpm v11.28.5\n"},
 "bundle":"dsh-msp","version":"0.5.0","warnings":[]}
```

- `application: applied` 是本条判据（不是日志，也不是进程列表）
- `warnings: []`，`packageResult.exitCode: 0`

## 2. profile 落点

- `package.json` → `"dsh-msp": "0.5.0"`；`dsh.profile.bundles` 末位出现 `dsh-msp`
- `pnpm-lock.yaml` → `dsh-msp:` / `dsh-msp@0.5.0:` / `dsh-msp@0.5.0: {}` 三处
- `node_modules/dsh-msp` 内含 `lib/{index,client,msp,a2a/…}.js`、`cordis.patch.yml`、`LICENSE`、`README*`
- `node --check lib/index.js` → OK；`node --check lib/client.js` → OK（语法，不是运行时）

## 3. 宿主半边（当场在线）

| 检查 | 结果 |
| --- | --- |
| `GET /msp/state` | 200，`ok:true`，`selfId:"dsh-msp-8f781fc9"`，`registrationErrors:[]`，`nodesDir:"C:\\Users\\Administrator\\.msp\\nodes"`，`peers:[]`，`discovered:[]`，`policy:{include:[],exclude:[],maxPeers:16}`，`hooks.sessionEvent:17`，`notifyIcon:{ok:true,source:"embedded",chars:11948}` |
| `GET /msp/graph` | 200，`stats:{nodes:1,connected:1,observed:0,reported:0,inferred:0}`，只有 self 一点 |
| `POST /msp/node` `{}` | 400（参数不全被拒，路由存在且没崩） |
| `Tool.listTools` | 出现 `msp_a2a`、`msp_call_wait`、`msp_status` |
| `msp_a2a {action:"list"}` | `{"action":"list","agents":[]}`（与 `/msp/state.a2a.agents` 一致） |
| `msp_status` | `{nodesDir, peers:[], a2a:[], discovered:[]}` |
| `msp_call_wait {node:"dsh-msp-8f781fc9", tool:"__nonexistent__"}` | 抛 `Error: 未连接节点 dsh-msp-8f781fc9`（错误按值抛给模型，不是空成功） |

## 4. 客户端半边（未生效，等页面重载）

- `cordis_inspect_query client/Slots.listSubTree`：整棵活 slot 树里 `msp` 出现 0 次——
  说明页面里的模块表还是安装前那份，面板还没注册
- `GET /plugins/dsh-msp/client.js`、`/plugins/include:dsh-msp/client.js` 均 404。
  同口径探测 `dsh-daily` / `dsh-connectors` / `dsh-vivy-studio` / `genui` 也 404，
  所以这个 URL 形状本身不是判据（真路由带 `??<ids>&rev=<rev>`），只用来说明「没能在无鉴权情况下
  直接证明 bundle 已注册」
- 宿主 `packages/client/modules/src/index.ts`：client 模块表按 Loader 条目增量对账
  （`processOne`/`flush`），manifest 里 `exports["./client"]` 与 `dsh.client.platform:"web"`
  都存在，`lib/client.js` 也在包里——所以先试刷新，刷新不够再重启

## 5. 未验证（不宣称）

1. 面板页真实渲染、图标出现在左栏、五个分区的观感与交互
2. 任何真实 MSP 节点 → `msp_<node>_<tool>` 出现、启停、调用 → 结果回灌
3. `msp_call_wait` 的三层等待（完成信号 / 状态轮询 / 后台 watch）与 `~/.dsh/dsh-msp/bindings.json`
4. `msp_a2a` 真对端技能投影
5. 通知：`approval/asked`、`tools/pre-execute(ask_user_question)`、`session/event(turn/end)` 三条钩子
   只在 `hooks` 计数里看到 `sessionEvent:17`，没有真弹过（本机零节点、`notifyNode` 不在线）
6. signals 入会话（默认关）
7. 重启宿主后客户端半边是否被新模块表收进去

## 6. 复跑方式

```pwsh
# 现状核对
(Get-Content "$env:DSH_PROFILE_DIR\package.json" -Raw | ConvertFrom-Json).dependencies.'dsh-msp'
Invoke-WebRequest http://127.0.0.1:3082/msp/state -UseBasicParsing | Select-Object -Expand Content
```

刷新/重启后再跑一次第 4 节的两条检查，`msp` 应出现在 slot 树里。
