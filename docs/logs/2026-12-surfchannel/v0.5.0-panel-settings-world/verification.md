# 验证 · v0.5.0 surfchannel 面板设置 + 世界区块

> 采集时间：2026-12-12 00:45–01:05（Asia/Shanghai）。
> 本机沙箱里 `node --test` 会 `spawn` EPERM，所以按既有做法**逐文件直跑**；
> 命令与输出都是真实执行结果。

## 1. 语法

```
node --check plugins/dsh-surfchannel/index.js
node --check plugins/dsh-surfchannel/client.js
node --check plugins/dsh-surfchannel/src/panel/sources.mjs
node --check plugins/dsh-surfchannel/src/panel/world.mjs
node --check plugins/dsh-surfchannel/src/channel/log.mjs
node --check plugins/dsh-surfchannel/src/channel/allow.mjs
node --check plugins/dsh-surfchannel/src/channel/qq-core.mjs
node --check plugins/dsh-surfchannel/src/egress/egress.mjs
node --check plugins/dsh-surfchannel/src/util/files.mjs
node --check plugins/dsh-surfchannel/src/align/store.mjs
node --check plugins/dsh-surfchannel/scripts/patch-snowluma-sdk.mjs
→ CHECK ALL 0
```

## 2. 插件测试（`plugins/dsh-surfchannel`）

```
$ node tests/channel-log.test.mjs        → tests 24 / pass 24 / fail 0
$ node tests/egress.test.mjs             → tests 14 / pass 14 / fail 0
$ node tests/panel-settings.test.mjs     → tests 14 / pass 14 / fail 0
$ node tests/panel-api.test.mjs          → tests 17 / pass 17 / fail 0
$ node tests/world-preview.test.mjs      → tests 14 / pass 14 / fail 0
$ node tests/qq-core.test.mjs            → tests 22 / pass 22 / fail 0
$ node tests/gate.test.mjs               → tests  9 / pass  9 / fail 0
$ node tests/watch-and-align.test.mjs    → tests  8 / pass  8 / fail 0
```

合计 **122 项通过 / 0 失败**（不含被沙箱挡掉的 `qq-tools`）。

### 2.1 被沙箱挡掉的

```
$ node tests/qq-tools.test.mjs
✖ MCP 握手后暴露的工具集合与搬迁前逐字相同
✖ balanced profile 仍隐藏 5 个被取代的二手取数工具
  Error: spawn EPERM (node:child_process, listTools)
```

这两个用例要 spawn MCP server；本机沙箱禁止子进程的 stdio 管道，属环境限制，
不是断言失败。本轮**没有改** `src/qq/mcp-qq.mjs`。

## 3. 根仓测试

```
$ node tests/surfchannel-client.test.mjs         → tests 6 / pass 6 / fail 0
$ node tests/surfchannel-world-contract.test.mjs → tests 6 / pass 6 / fail 0
$ node tests/vivy-module-standard.test.mjs        → tests 10 / pass 10 / fail 0
$ node tests/vivy-sidebar-core.test.mjs           → tests 29 / pass 29 / fail 0
```

`surfchannel-world-contract` 用同一批事实同时喂两边：
`projectFact` ≡ `entryFromFact`、`describeEntryLine` ≡ `describeEntry.label + body`、
`renderSnapshot` ≡ `pool.render`（同预算）、预算常量 ≡ `POOL_DEFAULTS.maxRenderChars`、
空正文两边都拒绝。第 1 组用例覆盖：私聊 / atMe / 无 messageId / 无 at / 前后空格 /
2500 字长文 / 空 senderName。另有一条「到达顺序与观测时刻相反」的用例：
心流按 `at` 渲染，聚合快照也必须按 `at` 排序（这是断线补收时的真实形态）。

## 4. 真实 DSH_HOME 冒烟（只读，不写）

用 `.artifacts/surfchannel-smoke.mjs` 以真实 `$DSH_HOME` 装配插件并请求端点（不落盘）：

```
SETTINGS status 200
  root = ...\artifacts\dsh-home\surfchannel
  qq:   state=unconfigured, writable=true,  fields=8, facts=3
  bili: state=unconfigured, writable=false, fields=1, facts=3   ← 没有 Superagent 设置替身，按设计降级
  web:  state=unwired
  tools: available=false, agents=0, items=9
WORLD status 200  window=24h available=true totals.facts=0 snapshot=""
  windows: pending=false, 15m/1h/24h/all=true
BAD WINDOW 400 unknown_window
```

说明：该脚本用的是最小假 orchestrator，所以 `sourceInstance.available=false`、
B站 不可写；真实宿主里 `orchestrator.settings` 存在（重启后可在面板点）。
`agents=0` 是因为这是独立进程，没有宿主会话。

## 5. 反向验证（每条都先红后绿）

| 变异 | 命令 | 结果 |
| --- | --- | --- |
| `readQqSource` 把 token 值塞回字段 | `node tests/panel-settings.test.mjs` | **2 红**（GET 不泄露 / 保存响应不回显），恢复 14/14 |
| 出站 `channel.allowed` 对 QQ 恒返回 true | `node tests/egress.test.mjs` | **3 红**（清单内/外、deny、现读文件），恢复 14/14 |
| `recent` 改成取最旧 N 条 | `node tests/channel-log.test.mjs` | **1 红**（「必须取尾部」），恢复 24/24 |
| 世界页切页不 `clearInterval` | `node tests/surfchannel-client.test.mjs` | **1 红**（「切走必须清定时器」），恢复 6/6 |
| 快照预算 400 → 500 | `node tests/surfchannel-world-contract.test.mjs` | **1 红**（预算与心流不一致），恢复 5/5 |

变异都是临时改动、跑完立刻恢复；恢复后的绿跑见 §2–§3。

## 6. 未验证

1. **真机六页**：没有重启宿主，浏览器里没看过新面板（外观、窄栏、深色 / A厨）。
2. **真实保存与备份文件**：浏览器点击没跑过；只验了 handler + 临时目录。
3. **真实 QQ 消息进世界区块**：本机无生效网关配置，接收端从未连过。
4. **真实探活**：没有可连的 SnowLuma；只验了假应答。
5. **真实 `orchestrator.settings.save`**：只验了同形假体；重启后点一次 B站 开关才算。
6. **3 秒轮询在几百 MB 房间文件上的开销**：未测；尾读窗口从 64KB 起，不扫全量。
7. **`npm test` 全量**：沙箱 spawn 限制，未跑。
