# v0.5.0 surfchannel 面板：设置分区 + 世界区块（DV-FLOW-006）

- 状态：**已交付，待主人重启验收**（2026-12-12 01:0x）
- owner：lead ｜ 开始：2026-12-12 00:35 ｜ 交付：2026-12-12 01:0x
- 需求（主人 2026-12-11 20:13）：「surfchannel，加一个设置分区，支持对各种来源进行配置，并显示开放给agent的发消息工具；另外加一个分区叫做世界区块，这一部分是提供给agent的预先开放世界上下文预览。要支持实时刷新。」
- 澄清（主人）：来源 = 渠道数据源（QQ 网关 + 白名单 / B站 账号与额度 / 联网搜索）；世界区块 = 「准备给心流发送的、surfchannel 读到的世界上下文聚合预览」；设置允许写。
- 模块：`plugins/dsh-surfchannel`（submodule）+ 根仓测试、TODOLIST、本日志。

## 1. 做了什么

### 1.1 面板：四页只读 → 六页（含两个新分区），并按模块规范重写

`client.js` 整份重写（343 → 约 950 行）：

- 骨架照 `skills/vivy-module-dev`：页头（kicker / h1 / sub / 状态点）、`role="tablist"`、
  `.scv-body` 滚动体、1060px 内容列、`section.scv-card`、`--scv-*` 映射块、三态类名；
  样式从 `const S = {}` 对象常量改成 `<style data-plugin="dsh-surfchannel">` 注入的类名样式。
- 页签：概况 / 世界区块 / QQ 通道 / 观看历史 / 身份对齐 / 设置。
- 数据 hook 只放在页面根组件；子卡片是纯展示（便于测试，也避免同一份数据两处各拉一次）。
- 世界页在**可见时每 2.5 秒轮询**（切页/`document.hidden` 即停、请求单飞、失败保留旧数据）。
- 设置页按宿主返回的 `sources[].fields` 泛化渲染（以后加来源只改宿主）；令牌输入框永远空值、
  placeholder「已设置（留空保持不变）」+「清除」勾选。
- 「开放给 agent 的发消息工具」卡：按活动会话的真实工具面（`tools.get(name, agent)`）
  逐项报告「已开放 / 未注册 / 未知」，并单独列出「频道出站（回复路径，不是工具）」。

### 1.2 宿主：设置读写（新 `src/panel/sources.mjs`）

- `GET /settings`：三个来源（QQ / B站 / 联网搜索）+ 工具面探针 + 来源实例摘要。
- `POST /settings/qq`：写 `$DSH_HOME/surfchannel/qq/config.json`——只改提交里出现的键，
  未知键（`consolePort` 等）原样保留；URL / 号码 / 列表长度 / 未知字段全校验；
  token 只写不读（留空 = 保持，`clearAccessToken` 才删）；写前 `backupFile()` 备份到
  `<状态根>/backups`（按来源留 40 份），再临时文件 + rename 原子替换；配置损坏时默认拒绝，
  带 `force` 才覆盖；`SURFCHANNEL_QQ_CONFIG` 指向状态根之外 / 符号链接时只读，写入回 409。
- `GET /settings/qq/probe`：`POST {httpUrl}/get_login_info`（4s 超时，只读），回
  reachable / online / userId / nickname / hint；426 明确提示「地址填成 WebSocket 端口」。
- `POST /settings/bili`：只写 `biliSend` 开关，走 `orchestrator.settings.block/save`
  （`source:surfchannel`，revision CAS，`origin:'panel'`），不直接改 sqlite；冲突 409、缺服务 503。
- 工具面探针：`agents.list()` × `tools.get(name, agent)`，名字来自 `src/qq/mcp-qq.mjs`
  的注册表（8 个发送工具）；没有活动会话时状态是 `unknown`，不冒充「未开放」。

### 1.3 宿主：世界区块聚合（新 `src/panel/world.mjs` + `log.recent()`）

- `log.recent({ limit, since })`：按房间读文件尾巴（64KB 起翻倍），跨房间按 `recvAt` 升序合并，
  取最新 N 条；`more` 表示还有更早的没取。**给面板的读法**，心流仍只用 `factsSince`。
- 投影镜像心流 `world/entry.mjs`：`id='surfchannel:<room>:<messageId|recvAt>'`、
  `at` 用协议时刻、`kind:'observe'`、`who` 只放非空字段、`atMe`；空正文标 `admitted:false`
  （与 `worldEntry` 的 `bad-text` 一致）。
- 渲染镜像 `pool.render`：`【群里】/【私聊】` 行文、400 字默认预算、超出追加
  「（更早还有 N 条）」；不做 TTL 淘汰（那是心流的运行期行为，面板写明）。
- `GET /world?window=pending|15m|1h|24h|all&limit=`：`pending` 只读
  `$DSH_HOME/heartflow/state.json` 的 `lastSeenAt`（读不到就标不可用并说明原因）；
  响应封顶（默认 60 条、单条 200 字、快照 400 字），不返回 lifetime 房间计数（3 秒轮询扛不住全量扫）。

### 1.4 宿主：白名单接进出站（行为变化，已在 TODOLIST 留决策位）

- `src/egress/egress.mjs` 的 `channel.allowed` 对 QQ 目标按同一份 allow/deny 判定
  （每次现读文件，保存即生效）；B站 仍只看 `biliSend` + 凭据文件。
- **只做出站门禁**：接收端不按白名单过滤，收到的消息一律落盘（维持「一条不漏」）。
  是否改成双向，记 `DV-FLOW-007` 待主人拍板。
- 被拒回执由 Superagent 结为 `channelIgnored`（可见的 drop 原因），不是静默吞掉。
- 空名单且未开 `allowAllWhenEmpty` ⇒ 所有 QQ 回复会被拒（安全侧默认）。

### 1.5 顺带修掉的两个真实缺陷（不是本轮需求，但不修会让新功能撒谎）

1. **出站读错了 `home`**：`createChannelEgress({ home: root })` 传的是状态根，而适配器
   按 `home` 拼 `$DSH_HOME/surfchannel/qq/config.json` 与 `bili/credentials.json`——
   结果两处默认路径都多套了一层 `surfchannel/`。面板改了网关地址、出站却读不到。
   改成传 `dshHome()`。
2. **`@snowluma/sdk` 的 npm 发布打包 bug**：dist 内的相对导入缺 `.js` 扩展名，纯 Node ESM
   直接 `ERR_MODULE_NOT_FOUND`。本机装的 1.14.22 就是这种形状；线上进程是升级前启动的，
   所以问题只在**下一次重启**时出现——正好会砸在本轮验收那一刻。修法是抄
   `plugins/surfcore/scripts/patch-snowluma-sdk.mjs` 的机械修补，放进本仓
   `scripts/patch-snowluma-sdk.mjs` 并由 `postinstall` 执行（幂等）。

### 1.6 测试

| 测试 | 内容 | 结果 |
| --- | --- | --- |
| `plugins/dsh-surfchannel/tests/channel-log.test.mjs` | 原 20 + `recent` 4 条 | **24/24** |
| `plugins/dsh-surfchannel/tests/egress.test.mjs` | 原 10 + 发送白名单 4 条 | **14/14** |
| `plugins/dsh-surfchannel/tests/panel-settings.test.mjs` | 设置读写/校验/备份/CAS/探活/工具面（新） | **14/14** |
| `plugins/dsh-surfchannel/tests/panel-api.test.mjs` | 原 13 + 世界区块 HTTP 4 条 | **17/17** |
| `plugins/dsh-surfchannel/tests/world-preview.test.mjs` | 投影/行文/预算/窗口/游标（新） | **14/14** |
| `plugins/dsh-surfchannel/tests/qq-core.test.mjs` | 未改语义，重跑 | **22/22** |
| `plugins/dsh-surfchannel/tests/gate.test.mjs` | 未改 | **9/9** |
| `plugins/dsh-surfchannel/tests/watch-and-align.test.mjs` | 未改 | **8/8** |
| 根仓 `tests/surfchannel-client.test.mjs` | 注册项/六页签/保存请求体/令牌不预填/轮询与清理（新） | **6/6** |
| 根仓 `tests/surfchannel-world-contract.test.mjs` | 与心流 `entryFromFact` / `describeEntry` / `pool.render` 对账（新） | **6/6** |
| 根仓 `tests/vivy-module-standard.test.mjs` | LEGACY 移除 surfchannel 后骨架门禁生效 | **10/10** |
| 根仓 `tests/vivy-sidebar-core.test.mjs` | 左栏分组未动 | **29/29** |

## 2. 决策（最简方案 + 备选 + 依据）

- **D1 来源清单**：QQ（文件）、B站（账号/额度只读 + `biliSend` 开关）、联网搜索（只读「未接线」）。
  备选：三源都做成可写；否掉——web-search 副本跑不起来，写配置等于假旋钮。
- **D2 白名单只做出站门禁**：与 MCP 工具语义一致，执行点在 `channel.allowed`。
  备选：接收也过滤；本轮不做（会改变「一条不漏」的现有语义），留 `DV-FLOW-007`。
- **D3 世界区块 = 频道侧聚合**：不读心流池、不做 TTL、`pending` 只读 `lastSeenAt`。
  备选：只做时间窗；保留了时间窗，`pending` 作为可选窗口（心流默认关着，读不到就降级）。
- **D4 实时刷新 = 可见时 2.5s 轮询**：备选 SSE；否掉——长连接生命周期/断开处理不值。
- **D5 写入口归属**：QQ 写唯一真相文件；B站 走 `orchestrator.settings` 的公开接口；
  写前备份 + 原子写；`unknown` 字段拒绝而不是静默忽略。
- **D6 面板重写**：新增两个分区必然重排页签，顺手还 `DV-UI-040` 的债，移除 LEGACY 豁免。

## 3. 发现（未做，已进 TODOLIST）

- `DV-PLUGIN-003`：surfchannel 的 web-search MCP 副本缺 `safe-fetch.js` / `web-search.js`、
  读包根 config；profile 没挂任何 MCP；`mcp-qq.mjs` 仍指向已退役桥接的 3100。面板如实标
  「未接线 / 未注册」，不做假开关。
- `DV-FLOW-007`：白名单是否也管「收」，待主人拍板。

## 4. 未验证 / 已知缺口

- **真机**：需要主人外部终端 `npm run stop && npm start` + Ctrl+F5；本轮**没有重启**，
  所以六页外观、窄栏/深色/A厨皮肤、真实点击保存与备份文件都还没在浏览器里看过。
- **真实 QQ 消息进世界区块**：本机没有生效的网关配置（`snowluma` 段只存在于只读的
  `plugins/surfcore/config.json`），接收端从未连过；世界区块只用写入的 fixture 验证过。
- **探活**：没有真实 SnowLuma 可连；只验了成功/不可达/426 三种假应答。
- **`qq-tools.test.mjs`**：需要 `spawn` MCP server，本机沙箱 `EPERM`，未能运行；
  本轮未改 `mcp-qq.mjs`。
- **根仓全量 `npm test`**：本机沙箱会 `spawn` 失败，未跑；只跑与改动面匹配的文件。
- **来源实例写 B站 开关**：用假 `orchestrator.settings` 验的 CAS 与合并；真实
  Superagent 的 `save('source:surfchannel')` 要到重启后才能点一次确认。
- 世界区块每 3 秒轮询在真实大房间文件上的开销未测（尾读 64KB 起，理论上远小于全量）。
