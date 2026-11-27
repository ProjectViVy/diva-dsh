# E6b · 验收对照

对应任务：task-12（E6b · 追溯页）。

| 要求 | 做法 | 证据 |
| --- | --- | --- |
| 追溯视图：从一条打开「怎么来的、怎么执行的」，按时间线/分区画 | `TracePanel`：节点卡 → 断点 → 「上游：这条是怎么来的」→ 「下游：怎么执行的」；顺序全按宿主给 | 「节点、上游来源、下游工单与回执按宿主给的顺序画」 |
| 入口：工作目标详情、任务行、悄悄话每条 | `openTrace({type,id})` 三个页面各自挂；任务行/目标详情/悄悄话动作区各一个「追溯」键 | 「追溯入口：任务行、工作目标详情、悄悄话每条都能打开追溯（type 各自对）」（6 / 1 / 5 个） |
| 用页签内详情面板，不新开窗口、不加顶级页签 | `DailyPage.trace` state + `.dl-ctx-page[data-hidden]` 藏原页；`← 返回` 只清 state | 「追溯面板：压在页签里（不新增顶级页签），返回后原页还在」；integration.md §5 有「为什么不是第五个页签」的论证 |
| 降级：`degraded:true` 或 `missing` 非空时把缺的引用显式列出，已有字段照常，不报错不空白 | `renderTraceDegraded` 逐条「这<单位><类型>的记录找不到了」+ label/id；节点与上下游照常画 | 「degraded 时把缺的引用逐条点名，已有字段照常显示」 |
| `degraded:true` 但 `missing` 空不编 | 文案「宿主标了降级，但没说缺哪几处」 | 「宿主标了降级但没给缺哪几处时，只说实话，不编引用」 |
| `state:'unknown'` 原样显示「未知」，不猜 | `traceStateOf` 词表映射；词表外画原词；`unknown` → 「未知」 | 「state 认不出来就画原词，unknown 就写「未知」，不猜成功失败」+ 纯函数用例 |
| 恢复操作复用既有：可重试工单给「重试」，走 `POST /orchestrator/api/tickets/:id/retry`（同源、带 `x-orchestrator-request`），不新造反口；不可重试不渲染按钮 | `traceRetryableOf` 只认 `ticket+failed_retryable`；`retryTicket` 用现有路由与头 | 「只有失败可重试的工单给「重试」，走既有 orchestrator 入口」（断言 URL、method、头）；纯函数断言 `failed_terminal`/`succeeded`/非 ticket 都不给 |
| 数据 `GET /dsh-assistant/api/trace?type&id`；三态分开；无假数据 | `fetchTrace`；三态由 `AssistFrame`；无示例链 | 三个三态用例（加载/失败/契约不符）+ 纯函数用例 |
| 页面测试覆盖：三入口 / 完整链 / degraded 与 missing / unknown 不猜 / 重试按钮只在可重试时出现 / 三态 | 10 条新用例 | `node --test tests/daily-client.test.mjs` → 108/104/0/4，exit 0 |
| `node --check` 通过 | — | client.js 与测试文件都 exit 0 |
| daily-client 既有 98 条不回归 | 98 条原样通过（本轮只在 `AssistFrame` 加了可选 `back`，三页不传即不变） | 108/104/0/4；批量 188/184/0/4 |
| 未提交 git | 未 `git commit`；未动 `plugins/dsh-assistant/**` | `git status`：子模块指针 + 测试文件 + 本目录文档 |

## 偏差（需 Lead 认一下）

1. **`AssistFrame` 加了一个可选 `back` 参数**（追溯面板的返回键）。传了才画，任务/工作/悄悄话
   三页不传，行为与文案完全不变；E4b/E5b 的变异复跑仍全红，说明旧断言没被改软。
2. **`/trace` 要求 `ok:true` + 五个键全给**，缺一个按失败算。§8 的 GET 形状清单里没有 `/trace`，
   但 §7 冻了五个字段；已在 summary 与 integration.md §2/§6 写明，请 Lead 决定是否补进 §8。
3. **重试口的成功形状是 `{retried:true}`**（我读了上游 `superagent/src/app/http.ts` 确认），
   不是 `{ok:true}`；页面两种都认。失败优先读 `code`、其次 `error`。
4. **「执行记录上的入口」没有做**：执行记录页还不存在；`openTrace` 接口已经能接，
   等执行记录落地时传 `{type:'ticket', id}` 即可（integration.md §5 记了）。
