# 验收 · v0.4.0 频道收窄为「数据库 + 召回接口」

本轮的验收分两段：**代码契约**（现在就能验，全部已过）与**真实链路**（需要主机重启 + QQ 网关，未做）。

## A. 代码契约（已验）

| # | 验收项 | 命令 | 预期 | 实际 |
| --- | --- | --- | --- | --- |
| A1 | 频道只剩三个出口，没有状态读写 | `node -e "import('./plugins/dsh-surfchannel/src/channel/qq-core.mjs').then(m=>console.log(Object.keys(m).sort()))"` | 6 个：`consoleBase/createReceiver/createSender/isAllowed/normalizeEvent/readQqConfig` | ✅ |
| A2 | 源码里搜不到 `createStateStore` / `social-v2` | `grep -rn "createStateStore\|social-v2" plugins/dsh-surfchannel/src plugins/dsh-surfchannel/index.js` | 只命中注释里的「曾经有」说明 | ✅ |
| A3 | 落盘一条不漏，游标不重叠不遗漏 | `node --test plugins/dsh-surfchannel/tests/channel-log.test.mjs` | 20/20 | ✅ |
| A4 | `recvAt` 跨房间全局唯一 | 同上，「跨房间同毫秒写入」用例 | pass | ✅ |
| A5 | `limit` 溢出时 `more: true` 且游标只到最后一条 | 同上，「分拍取完不重叠、不遗漏」 | pass | ✅ |
| A6 | `factsSince` 是纯读（调用前后字节数不变） | 同上，同名用例 | pass | ✅ |
| A7 | 宿主只暴露 `factsSince` + `rooms`，没有 `append` | `node --test plugins/dsh-surfchannel/tests/panel-api.test.mjs` | 13/13 | ✅ |
| A8 | 面板只回计数不回正文 | 同上，「QQ 房间只回计数」 | pass | ✅ |
| A9 | 心流 `lastSeenAt` 存在且 `applyTick` 不碰它 | `node --test tests/heartflow-state.test.mjs` | 17/17 | ✅ |
| A10 | 游标四条规则（空不推 / more 只到最后一条 / 只增不退 / 单条坏不拖垮） | `node --test tests/heartflow-channel.test.mjs` | 17/17 | ✅ |
| A11 | 端到端：消息 → 库 → 三拍 → 世界池，无重复无遗漏 | 见 `summary.md`「验证」表的联调脚本 | 3 条全入池 | ✅ |
| A12 | `@snowluma/sdk` 真的能 import（未打补丁的版本会 `ERR_MODULE_NOT_FOUND`） | `tests/qq-core.test.mjs` 的「接收器订阅的是 SDK 真正会 emit 的 event」 | pass | ✅ |

## B. 真实链路（未做，需要主机重启）

前置：主人执行 `npm run stop && npm start`（**不能在会话内做**，会杀掉本会话）。

| # | 验收项 | 怎么验 | 状态 |
| --- | --- | --- | --- |
| B1 | 插件激活无 `failed to import` | 启动日志 | ⬜ 未做 |
| B2 | 未配 QQ 网关时只 warn 不抛 | 启动日志应有「未配置 QQ 网关（…/qq/config.json 里没有 snowluma 段），只落盘不接收」 | ⬜ 未做 |
| B3 | 面板 `/dsh-surfchannel/api/qq` 回 200 且 `conversations: []`、`fileExists: false` | 浏览器或 curl | ⬜ 未做 |
| B4 | 面板不白屏、四个标签可切换 | 截图 | ⬜ 未做 |
| B5 | 配好 SnowLuma 后，群里发一条 → `rooms/*.jsonl` 多一行 | `ls -la $DSH_HOME/surfchannel/rooms/` | ⬜ 未做（**SnowLuma 网关本机没在跑**） |
| B6 | 心流挂进 profile 并 `enabled: true` 后，那一拍的世界快照里出现那条消息 | 心流日志「频道 N 条入池」 | ⬜ 未做（心流**未挂 profile**） |

## 明确不验（说明原因）

- **不验「发了之后对方收到」**：`createSender` 的出站逻辑本轮未改，且已有 3 条测试守着地址校验与 CQ 转义。
- **不验 B站 链路**：`credentials.json` 从未存在过，与本轮改动无关。
- **不验 `ingress.mjs`**：本轮没动它，且它至今零测试（已记进 `summary.md` 缺口）。
