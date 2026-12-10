# v0.4.0 频道收窄为「数据库 + 召回接口」，游标归心流

- 状态：**已交付（代码 + 测试完成；未部署，未重启，QQ 端到端未验证）**
- 日期：2026-12-08
- 拍板：主人「外部消息是先进数据库，然后召回这一拍里面发生的事情放世界，再选择可选行动。
  surfchannel 要做的事情只有这个放数据库这一步，召回提供一个接口给心流系统。」
  以及「方案 A 批准」（游标由心流自己保存，频道只提供无状态读接口）。
- 范围：
  - `plugins/dsh-surfchannel/`：`src/channel/log.mjs`（新建）、`src/channel/qq-core.mjs`（删状态层 + 修两个 bug）、
    `index.js`（provide + 启动接收 + 面板改读 rooms + 两处路径修正）、`src/egress/egress.mjs`（health 改名）、
    `package.json` + `package-lock.json`（声明 `@snowluma/sdk`）、
    `tests/{channel-log,qq-core,panel-api,watch-and-align}.test.mjs`
  - `plugins/dsh-heartflow/`：`src/flow/state.mjs`（`lastSeenAt`）、`src/world/channel.mjs`（新建）、
    `index.js`（`run()` 先召回再渲染）、`DEFAULTS.channelLimit`
  - 根仓：`tests/heartflow-channel.test.mjs`（新建）、`tests/heartflow-state.test.mjs`（+3 条）、
    `docs/heartflow/surfchannel.md`（v0.3）、`docs/heartflow/README.md`（D5）、`TODOLIST.md`

## 一句话

频道从「有状态的通道」降为「一个 append-only 日志 + 一个纯读的区间召回」。它不再记「读到哪」，
那份进度归心流的 `state.json`。

## 改了什么，以及为什么

### 1. `log.mjs`：append-only JSONL + 区间召回（新文件）

三个导出：`createChannelLog({root})` → `{append, factsSince, rooms, file}`。

**记录里有两个时刻**，这是本轮最关键的细节：

| 字段 | 含义 | 用途 |
| --- | --- | --- |
| `at` | 观测时刻（OneBot `time`，秒级） | 世界池渲染「多久以前」 |
| `recvAt` | 落盘时刻，**全局**严格递增 | 游标；召回区间 `(since, until]` |

`at` 是秒级的，同一秒两条消息 `at` 完全相同。游标若用 `at`，`at > cursor` 会永久跳过同秒的第二条；
`at >= cursor` 又要配去重集合——那又是频道记事了。所以游标只认 `recvAt`。

`recvAt = max(now, 全局上一个+1)`，**全局**不按房间。理由见下面的「踩到的两个 bug」。

`log.mjs` **只依赖 node 内置模块**。房间键校验（`canonicalRoom`）自己写了 3 行，与 `gate.mjs` 的
`canonicalV2Key` 逐字相同但刻意不 import：`gate.mjs` 里的其余部分（`createAgentGate` / `readBody`）
是给迁桥接端点用的，且它在本轮开始时还是**未跟踪文件**。让日志模块能被单独拷走、单独测试。

### 2. 删 `createStateStore` / `STATE_FILE`

它是整份 JSON 读改写 `social-v2.json`。删它的两个理由：

1. 它把「读到哪、醒过几次、要不要唤醒」一起存进状态文件 —— 那全是心流的判断；
2. 读改写有「文件坏了 → 读到空 → 写回空 → 历史永久消失」这个失效模式。append-only 没有。

`qq-core.mjs` 现在只导出 6 个：`consoleBase / createReceiver / createSender / isAllowed / normalizeEvent / readQqConfig`。
测试钉死这张表：多一个导出就要先回答「它属于频道还是心流」。

### 3. 修 `createReceiver` 两个「静默全灭」bug（本轮最容易漏的）

| # | 错 | 实际 | 后果 |
| --- | --- | --- | --- |
| 1 | `client.on('message', …)` | SDK 只 emit `open/raw/event/response/close/error` | **一条消息都收不到，日志干干净净** |
| 2 | `autoReconnect: true` | 真实选项是 `reconnect`（`true` → `{}` = 无限重试） | 我们手写的退避重连是唯一的重连，而它依赖 `'close'`——两个条件只成立一半 |

`EventEmitter` 对没人发过的事件名不报错，所以 #1 只会表现为「通道一直没消息」，
和「没人说话」长得一模一样。这是本轮最值得记的一条：**接线前必须核对事件名，不能靠猜**。

修 #2 时**顺手删掉了我们自己那段重连**：两套并存会开出两个客户端，同一条消息被写进日志两遍，
而 append-only 没法靠去重掩盖。只留 SDK 一侧。

### 4. 依赖：`@snowluma/sdk` 必须钉 `1.14.20`

它本来不在 `package.json` 也不在 `package-lock.json`——`node_modules` 里那份是 12-07 从 surfcore 手工拷来的
**已打过补丁的副本**。实测（下载官方 tarball 到 /tmp 试 import）：

```
IMPORT FAIL: ERR_MODULE_NOT_FOUND Cannot find module '.../dist/client/api-client'
```

`dist` 里 13 个文件的相对 import 缺 `.js` 扩展名，纯 Node ESM 解析不了。surfcore 用一个
`postinstall: patch-snowluma-sdk.mjs` 修它，**但这个仓库全局 `--ignore-scripts`，那个 postinstall 从来没跑过**；
surfcore 能跑只是因为有人手改过 node_modules。

处置：版本写 `^1.14.20`，lock 解析到 1.14.22——但 1.14.22 同样缺扩展名。所以**没有**引入 postinstall
（在这个仓里它不会被执行），而是靠「已装的 1.14.20 + 实测可 import」这条测试盯着：
`tests/qq-core.test.mjs` 里有一条真实 `import('@snowluma/sdk')`，装坏了当场红。

**未解决的风险**（见 summary.md）：一次干净的 `npm ci` 之后 `node_modules` 里的那份会缺补丁。

### 5. `index.js`：provide + 启动接收 + 面板

- `ctx.provide('surfchannelLog', { factsSince, rooms })` —— **只有只读方法**。
  刻意不给 `append`：写入口只有一个（WebSocket 收消息）。给了 `append`，任何插件都能往群里
  「补一条没发生过的事」，而 append-only 的日志挑不出它。测试钉死这条。
- `createReceiver({ onFact: fact => log.append(fact) })`，找不到 `snowluma` 段时**只警告不抛**。
- 面板 `/api/qq` 改读 `rooms()`：每个房间只回 `{key, count, lastIncomingAt, firstRecvAt, bytes}`，
  **不回正文**（原有断言语义保留）。
- 修两处既有不一致：`readAllowlist()` 改用 `qqConfigPath()`（原来硬编码 `<home>/surfcore/config.json`，
  在 surfcore 已退役的机器上永远 `available: false`）；`egress.mjs` 的 `health: ['surfcore']` → `['surfchannel']`。

### 5.5 顺手修掉一处测试污染工作树的既有缺陷

`tests/watch-and-align.test.mjs` 每跑一次就把 `state/alignment-brief.md` 写进**仓库根目录**。
本轮跑测试时踩到（`git status` 里多了个 `state/`）。

根因：`src/align/align.mjs:372` 的 `addLink` 会写 `QQ_ALIGNMENT_BRIEF`，而它挂在
`QQ_STATE_DIR = <QQBOT_ROOT>/state` 上；`paths.mjs` 的 `ROOT_CANDIDATES` **最后一项是 `process.cwd()`**，
且一个候选都不像 qqbot 根时退回插件根——测试从仓库根跑，`state/` 就落在那儿了。

修法只动测试（这是测试该负的责，不是产品逻辑的错）：造一个临时 qqbot 根（含 `config.json` 与
`src/bridge.js`，因为 `looksLikeQqbotRoot` 探这两个文件），设 `SURFCORE_ROOT` 指过去。
验证：修前每次跑都产 `state/`，修后 84/84 全绿且仓库根干净。

### 6. 心流：游标 + 消费端

- `state.mjs` 的 `INITIAL_STATE.lastSeenAt: 0`。**刻意不进 `applyTick`**（注释里写了理由）：
  那个函数回答「这一拍决定了什么」，游标回答「读到哪」。跳过的一拍不花 token 但可能带来了消息；
  失败的一拍什么都没决定但消息确实读进来了。
- `src/world/channel.mjs`（新文件，约 130 行）：`entryFromFact` + `recallIntoPool`。
  `entryFromFact` 的三条口径：`at` 用协议时刻（不是 `recvAt`）、`kind` 恒为 `observe`、`who` 带齐来源（D6）。
  `recallIntoPool` 的四条游标规则见 §风险。
- `index.js` 的 `run()`：**先召回、再渲染**。反过来的话这一拍看不到刚到的消息，而下一拍可能在 15 分钟后。

## 验证

| 项 | 结果 |
| --- | --- |
| surfchannel `npm test` | **84 / 84**（改前 61） |
| 根仓 `node --test tests/heartflow-*.test.mjs` | **177 / 177**（改前 157） |
| 端到端联调（真实 log + 真实 pool + recallIntoPool） | 3 条消息经 3 拍（`limit=2`）全部入池，**无重复、无遗漏**，渲染出「【群里】阿强 在「group:88123456」说：…」 |
| 根仓全量 `npm test` | 1995 / **1943 过 / 45 失败** |
| 受控对照（stash 两个子模块的改动后重跑 6 个失败文件） | **两次都是 146 / 101 过 / 45 失败，逐字相同**；6 个文件里 `surfchannel`/`heartflow` 出现 **0 次** |

45 个失败全部落在 `surfcore-runtime-transform`（46）、`surfcore-integration`（34）、
`component-patch`（4）、`surfcore-adapter`（2）、`session-memory-bridge`（2）、`component-ipc`（1），
是其他会话在途的 surfcore 拆除，与本轮无关。

## 未验证 / 已知缺口（必须一起看）

1. **QQ 端到端从未跑过。** 本机没有任何生效的 QQ 网关配置：
   `.artifacts/dsh-home/surfchannel/qq/config.json` 不存在；
   `.artifacts/dsh-home/surfcore/config.json` 只有 `platforms/updates/extensions/memoryCard`，**没有 `snowluma` 段**；
   `plugins/surfcore/config.json` 有完整 `snowluma` 段但它在只读子模块里，不是运行时配置位置。
   所以接收器实际会走「找不到配置 → warn 一行 → 不启动」。整条链是**测试级验证，不是实测**。
2. **接线完成后 QQ 消息只会进库、不会进模型**：运行中的 profile 的 bundles 里**没有 `dsh-heartflow`**，
   且心流 `enabled: false`。这是分工的必然结果，不是缺陷，但需要主人知道。
3. **`npm ci` 会让 `@snowluma/sdk` 缺 ESM 补丁**（见 §4）。有测试盯着，但测试红不等于能用。
4. **`ingress.mjs` 至今零测试**，本轮没动它。
5. **未部署**：插件与 DSH 都是常驻进程，改动要重启才生效，而 `npm run stop` 会杀掉本会话
   （踩过三次，macOS 无 `setsid`）。重启由主人执行。
