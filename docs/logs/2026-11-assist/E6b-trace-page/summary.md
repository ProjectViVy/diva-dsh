# E6b · 追溯页（一条记录怎么来的、怎么执行的）— 交付摘要

## 做了什么

1. **追溯面板 `TracePanel`**：契约 §7 的投影照原样画——`node`（这条记录）、`上游：这条是怎么来的`、
   `下游：怎么执行的`；链的顺序完全按宿主给的 `upstream` / `downstream` 顺序，页面不重排。
2. **三个入口**（都不新增页签）：
   - 工作页目标详情头 → 「追溯」（`{type:'goal', id}`）；
   - 任务页每一行 → 「追溯」（`{type:'schedule', id}`），只读的记录（已取消/已完成/已错过）也留这一个入口；
   - 悄悄话每条 → 「追溯」（`{type:'whisper', id}`），接的是 E5b 留的 `data-trace-id` 位置。
3. **页签内的详情面板**：`DailyPage` 加 `trace` state。面板压在当前页上面（`.dl-ctx-page[data-hidden]`
   把原页藏起来，组件不卸载），`← 返回` 关掉、回到原来那一页。页签仍是四个——没有第五个「追溯」。
4. **降级显式**：`degraded:true` 或 `missing` 非空时，顶部列出「这条链有断点」，并逐条点名
   「这张工单的记录找不到了」/「这个目标的记录找不到了」，带上已知的 label 与 id；
   已有字段照常显示，不报错、不空白。`degraded:true` 但 `missing` 为空时照实说
   「宿主标了降级，但没说缺哪几处」，不编引用。
5. **`state:'unknown'` 不猜**：照词表画「未知」；词表里没有的状态词原样画（例如 `sideways`），
   既不猜成成功、也不猜成可重试。
6. **恢复操作复用既有入口**：只有 `type==='ticket' && state==='failed_retryable'` 的引用给「重试」，
   走 `POST /orchestrator/api/tickets/:id/retry`，带 `x-orchestrator-request: 1`；
   没有可用动作就不摆按钮，不新造接口。成功后写「已重新派发这张工单，等下一次执行。」并重读追溯；
   失败把 `code：message` 落在那条引用上。
7. **三态分开**：读取中 / 读取失败（带 code）/ 就绪；契约不符（缺 `node`、`upstream`/`downstream`/
   `missing` 不是数组、缺 `degraded`）按**失败**算，不画半条链。

## 命令与数字

| 检查 | 结果 |
| --- | --- |
| `node --check plugins/dsh-daily/client.js` | exit 0 |
| `node --check tests/daily-client.test.mjs` | exit 0 |
| `node --test tests/daily-client.test.mjs` | **108 tests / 104 pass / 0 fail / 4 skipped，exit 0**（E5b 基线 98/94/0/4） |
| 日常插件批量 8 个测试文件 | **188 / 184 / 0 / 4，exit 0**（E5b 基线 178/174/0/4，+10 是本轮追溯用例） |
| 变异 W1–W7（`.artifacts/assist-epic/e6b-mutation.ps1`） | 7 条全红；还原后 104/0，exit 0 |
| E5b 变异 S1–S7 复跑 | 7 条仍全红，还原后 104/0 |
| E4b 变异 W1–W6 复跑 | 6 条仍全红，还原后 104/0 |

变异清单（每条只剪一处）：

| # | 剪掉的弦 | 结果 |
| --- | --- | --- |
| W1 | 降级块不画（missing 不显式列出） | 102/2 |
| W2 | 认不出的状态猜成「成功」 | 102/2 |
| W3 | 终局失败也给重试键 | 103/1 |
| W4 | 缺 `degraded` 不按契约不符失败 | 102/2 |
| W5 | 重试不带 `x-orchestrator-request` 头 | 103/1 |
| W6 | 重试失败当成功 | 103/1 |
| W7 | 任务行不摆追溯入口 | 102/2 |

## 为什么不是第五个页签（Lead 要求写的论证）

- **入口是「从任意一条打开」**（契约 §8 页面归属），不是「先切页再找」：追溯的起点永远是
  某个目标/安排/悄悄话，独立页签反而要求用户先记住 id 再切过去。
- 右栏宽度只有几百像素，四个页签已经占了整行；第五个页签会把每个标签挤到折行。
- 面板复用当前页的位置关系（返回即回到原页，原页组件不卸载），比"新页签 + 返回按钮回到上一步"
  少一个状态、也少一次误操作。
- 代价：面板打开时原页不可见（`display:none`）。如果将来要「边看链边点原记录」，
  再把面板改成右侧抽屉即可，宿主接口不变。

## 契约 / 语义上的判断（请 Lead 过一眼）

1. **`/trace` 的响应我要 `ok:true` 加五个键**（`node/upstream/downstream/missing/degraded`），
   缺一个按失败算。§8 的 GET 形状一节没列 `/trace`，但 §7 冻了五个字段；E3 宿主落地时请照这个形状。
2. **重试口是核对过的上游真实路由**：`superagent/src/app/http.ts` 的 `POST tickets/:id/retry` 回
   `{retried:true}`（不是 `{ok:true}`），失败抛 `UserError('notRetryable')`。页面因此两种成功形状都认，
   失败优先读 `code`、其次 `error`。
3. **状态词表的边界**：把 §9 的执行态（waiting/running/succeeded/failed_retryable/failed_terminal）
   与安排态（scheduled/paused/cancelled/missed）都做了显示映射；词表外的词原样显示。
   重试按钮只认 `failed_retryable`，不从其它状态推。

## 未验证

- **真实浏览器视觉未核对**：面板排版、480px 折行、长链滚动都没看过（需要刷新/重启 3082，本轮未动）。
- **端到端未跑**：`/dsh-assistant/api/trace` 还不存在（E3 宿主），链的形状是按契约模拟的；
  重试口核对的是上游源码，没有在本机对真实工单点过一次（点了会真的改用户工单，不该由我私下做）。
- **入口的「执行记录」位置**：契约 §8 说入口还包括「执行记录上的入口」，但执行记录页属于
  E4/E5 之外的宿主投影，本页目前只有三个数据页入口；等执行记录页落地再接。
- `npm test` 全量未由我跑，沿用 Lead 的基线。

## 回滚

改动只在 `plugins/dsh-daily/client.js` 与 `tests/daily-client.test.mjs`（子模块 `plugins/dsh-daily`，
父仓只看到指针），加本目录四份文档。回滚 = 还原这两个文件；无数据迁移、无新依赖、未提交。
