# 验证：个人助手闭环 v2（只读复研）

> 只记命令、预期、实际。本轮没有改代码、没有起停服务、没有调用 3082。

## V1 本机状态探测

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1.1 | `Get-ChildItem .artifacts\dsh-home\today -File` | 今天及历史卡文件 | 3 个：`2026-11-15.json`、`2026-11-15.html`、`2026-11-16.json`（16.9 KB，写于 11-16 23:51）；**此后无新文件** |
| 1.2 | `ConvertFrom-Json` 读 `memory\data\memory-card.json` | 卡片条数与更新时间 | `records=80`，`updatedAt=2026-11-23T08:38:55Z` |
| 1.3 | `Get-Content actmem-recap\recaps.jsonl` 计数与末条 | 条数、最后时间、字段 | 82 条；最后一条 `2026-11-22T13:40:53Z`；字段 `at/sessionId/trigger/turn/provider/model/summary/nextAction/truncated/historyBytes/visibleBytes/elapsedMs/cardStored/usage`；**无 facts** |
| 1.4 | `Get-ChildItem memory\data\memory-card-prompt-qq.md` | 实际注入文本 | 2073 字符 / 12 条，两节（最近记得的 / 正在模糊的事）；`memory-card-prompt-bili.md` 为 0 字节 |
| 1.5 | `Get-ChildItem evolution -Recurse`、`state\superagent-local` | 运行中状态文件 | `evolution.db` + `-wal`（16:49 有写）、`runtime.json`；`orchestrator.sqlite` + `-wal`（16:49 有写）→ 宿主在跑，库被占用，未做 sqlite 只读探测 |
| 1.6 | `Get-ChildItem .artifacts\dsh-home\daily` | 是否有 daily/brief 目录 | 不存在（产物目录只有 `today/`） |
| 1.7 | `GET http://127.0.0.1:3082/orchestrator/api/tickets?state=person`（带 `x-orchestrator-request: 1`） | 人待办列表 | 200 `{"items":[],"total":0}`；缺头 403（`superagent/src/app/http.ts:75-78`）；`state=open` 同为 0 |
| 1.8 | 裸 `GET /dsh-evolution/api/proposals` | 进化待审批 | **401**（连接校验，`plugins/dsh-evolution/src/http.mjs:227-234`）→ 扫描器必须把「401 读不到」与「0 条」分开 |
| 1.9 | `better-sqlite3` `{readonly:true,fileMustExist:true}` 读 `state/superagent-local/orchestrator.sqlite`、`evolution/evolution.db` | 可读、不写 | 均可读；`ticket` 1 行（`ended` 2026-11-12）；`proposal/publication/evidence/validation` 全 0 |
| 1.10 | 读 `storages/schedule.json`（domain `schedule` v1） | 活跃提醒 | 1 条任务但 `status=inactive`（2026-11-19 已投递）→ active 0 |
| 1.11 | 读 `storages/session_projcache/sessions/*.json` | goal / todo | goal：3 个 session 有 `current`，`phase` 全 `complete`；todo：6 个 session 有列表、4 个仍有未完成（61b68bb4 8/8、8d94e335 10/10、b44ee186 6/6、d37d01e2 7/8） |

## V2 源码复核（关键断言 → 出处）

| # | 断言 | 出处 | 结果 |
| --- | --- | --- | --- |
| 2.1 | 右栏宿主只有一条只读路由 | `plugins/dsh-daily/index.js:34,252-264` | 只有 `GET /dsh-daily/api/today?date=`；其余 404；无 POST/PUT |
| 2.2 | 卡契约只认 title/body/nodes，额外键被丢 | `index.js:146-173`；`client.js:2443-2455` | 与预期一致 |
| 2.3 | 失败与空态不可辨 | `client.js:2298-2334,2354,2391` | 一致（`failed` 落到默认空数据） |
| 2.4 | 刷新只重读，不触发作业 | `client.js:2471-2487,2526` | 一致 |
| 2.5 | 仓库无写 `today/*.json` 的代码 | 全仓 grep `today/<日期>.json` 写入点 | 只在 worker 提示词补丁、插件自身、测试、文档；**无 writer 代码** |
| 2.6 | worker 提示词已含 nodes 规则 | `patches/superagent-worker-today.patch:15-23`；`superagent/lib/index.js:3259-3267` | 产物里可搜到六句规则；「触发链未接」指无定时发起者 |
| 2.7 | 记忆卡走 context，order 130 | `plugins/memory/src/card-prompt.mjs:26,32,140-148` | 一致 |
| 2.8 | 呈现变体只有 qq/bili 且全局单选 | `card-prompt.mjs:36,40,51,89-98`；`plugins/memory/src/service.mjs:959-967` | 一致 |
| 2.9 | recap 契约仅两字段、deliver 默认 store | `dsh-actmem-recap/src/parse.mjs:20,46-47`；`src/index.mjs:46,104-121` | 一致 |
| 2.10 | mempalace 召回是 context；POLICY 是 section（order 510） | `dsh-mempalace/src/index.mjs:100-113`；`recall/inject.mjs:138-141` | 一致；master `complete:true` 吞 section（v1 已核） |
| 2.11 | 左栏绑 master 会话 | `plugins/dsh-daily/client.js:1379-1390,2008-2040,2110,2142-2143` | 一致（`orchestrator-*` 前缀/标题） |
| 2.12 | 定时器范式 | `plugins/dsh-evolution/src/dream.mjs:14,509-526` | `appReady.onReady` + `setInterval(15min)` + effect 回收 |
| 2.13 | 原子写范式 | `dream.mjs:39-83`（锁+tmp+fsync+rename）；`dsh-vivy-tone/src/tone.mjs:76-83` | 一致 |
| 2.14 | 侧栏分组白名单 | `plugins/dsh-vivy-studio/sidebar-core.js:36-54,99` | `TOOL` 只有 `上下文洞察/context insights`；不匹配归心核 |
| 2.15 | 设置页挂点 | `deepseek-harness/packages/client/ui-settings/src/client/contract/slots.ts:15,57,92` | `settings.section`（root list）、`settings.general.item`（一行） |
| 2.16 | schedule 补丁是 build-only 且无默认规则 | `patches/superagent-schedule.patch:349-360`；`scripts/lib/source.mjs:212-250` | 一致；工作树无 `schedule.ts` |
| 2.17 | 侧栏现有 order | `dsh-daily/client.js:2572-2578`(-5)、`dsh-evolution/src/client.js:1304-1306`(15)、`dsh-see-now/client.js:1348-1353`(16) | 一致；新面板建议 17 |

## V3 子代理复核记录（只读，未写文件）

| 路 | 结果 | 并入报告位置 |
| --- | --- | --- |
| 右栏 | 已回：宿主路由、卡契约、空态/失败、历史、无 writer、无设置入口 | §2.1、§3 G1–G4、G11–G12 |
| 记忆 | 已回：卡注入 context/order 130、80 条全 recap、recap 两字段、召回 context、POLICY 被吞、左栏绑 master、四缺口未关 | §2.2、§3 G8–G10、G13、§0.6 |
| 载体与配置面 | 已回：dream 定时器与隔离会话、设置页三类挂点对比、TOOL 白名单、worker 补丁现状、两种原子写范式 | §2.3–§2.4、§4、§5、§6 |
| 数据源 | 已回（16:5x 补回）：五源读法、HTTP 暴露面（tickets 200 / proposals 401）、今日空与非空、sqlite/时间/隐私坑 | §2.5、§3 G2、§4 W1/W3、§5.3 注、§7 K1–K2、§10 已重写 |

## V4 没做的验证与原因

| 项 | 原因 |
| --- | --- |
| `npm test`、`node --test` | 沙箱内子进程管道被拒（`node --test` 报 file access denied）；且本轮零代码改动，不需要跑 |
| 调 3082 实时接口 | 子代理已用只读 GET 实测（tickets 200、proposals 401）；面板内的写操作需要登录态，本轮没有 |
| sqlite 只读查询 | 宿主正在写 WAL（`-wal` 16:49 有更新），且子代理未回；不冒险在运行中的库上做实验 |
| `git status` 核对工作树 | 沙箱内 `git.exe` 起不来（dubious ownership + 命名管道被拒）；改用「本轮只写了 4 个文档 + TODOLIST」的文件清单自证 |
