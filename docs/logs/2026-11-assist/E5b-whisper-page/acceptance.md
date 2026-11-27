# E5b · 验收对照

对应任务：task-11（悄悄话页，E5b）。

| 要求 | 做法 | 证据 |
| --- | --- | --- |
| 悄悄话页从占位改真实消息流 | 删掉 `WHISPER_CARDS` 与 spec 占位；`WhisperView` 读 `GET /api/whispers`，列表 + 每条固定操作区，正文自由 | 「悄悄话页不再是占位」；「每条画类型、标题、正文、状态、时间」 |
| 每条显示类型/标题/正文/依据/状态/时间 | `renderWhisperRow`；依据 `sourceType+ref+时间+引文` | 「每条画…」逐字段断言（含 5 条记录各画一条） |
| 操作：接受 / 忽略（一次 / 永久）/ 查看依据 | `whisperActionsOf` 决定按钮，`whisperCommand` 组 POST；依据按钮展开/收起 | 「依据默认收起…」；「忽略一次 / 永久忽略发不同 scope」 |
| 接受带幂等键，同一条记录内稳定 | `idempotencyKeyOf = id + '@v' + version`，跟随记录不随机 | 「接受带稳定的幂等键」两次 POST 体完全相同；纯函数断言两次调用同键 |
| `duplicate:true` 显示「已经派过同一张工单」 | `runWhisperAction` 把 `duplicate` 原样带回，页面分文案 | 「`duplicate:true` 时照实说…」断言有该句、没有「已接受，派出的工单」 |
| 成功或失败都 `refresh()` | `submit()` 末尾无条件 `refresh()` | 「动作被拒时不改口…」动作后重新 GET；接受用例断言刷新后还能找到同一条 |
| `blocked` 显示 `blockedReason` 原文 | 「受阻原因：」+ 原文；宿主没给就明说没给 | 「每条画…」断言 `受阻原因：Gmail 还没连接：缺授权` |
| 依据可展开/收起；缺 evidence 说「这条没有依据」 | 展开是组件 state（不持久化）；`evidence.length===0` 时该句常显 | 「依据默认收起…」；「每条画…」断言 accepted 那条有该句 |
| 数据 `GET /api/whispers`，动作 `POST /api/whispers {...}` | `fetchWhisperState` / `whisperCommand` 只用契约 §8 的路径与信封 | 用例断言 URL、method、body |
| 沿用 E3b/E4b 接入格式与词表 | `assistCall`/`useAssistPage`/`AssistFrame`/白名单投影/动作返回 `{ok,code,message}` 原样复用 | 代码结构；integration.md |
| 三态分开，无假数据，空态「还没有悄悄话」 | 三态由 `AssistFrame`；空只由宿主空数组触发；无示例消息 | 「三态…」断言 loading/failed/empty 各自文案；空态断言 |
| 页面测试覆盖：三态 / 依据展开 / 接受幂等重复回执 / 忽略一次与永久 / blocked 原因 / 空态 | 9 条新用例 + 3 条旧用例改写 | `node --test tests/daily-client.test.mjs` → 98/94/0/4，exit 0 |
| `node --check` 通过 | — | client.js 与测试文件都 exit 0 |
| daily-client 既有 89 条不回归 | 89 条全部保留（3 条按新事实改写断言，语义更强） | 98/94/0/4；批量 178/174/0/4 |
| 未提交 git | 未 `git commit`；未动 `plugins/dsh-assistant/**`、`plugins/dsh-evolution/**`、`index.js` 路由 | `git status`：子模块指针 + 测试文件 + 本目录文档 |

## 本轮顺带对齐的三条冻结项（Lead 已定）

| 冻结项 | 页面做法 | 证据 |
| --- | --- | --- |
| `blocked` 目标允许恢复，回 `active`，`blockedReason` 留作历史 | `goalActionsOf(blocked) → ['resume']`；详情按状态换标签「卡住的原因：」/「上次卡住的原因：」 | 「工作页：暂停与恢复…」断言恢复键 + `{action:'resume',id:'goal_blocked',expectedVersion:1}` + 恢复后仍显示原因；纯函数断言 |
| `missedSlot` 进 §4 投影，页面直接显示「错过的槽位」 | `scheduleRowsOf` 收 `missedSlot`；`scheduleStateOf` 用它派生 `missed`，任务行显示原文 | 纯函数断言 `missedSlot` 进投影；「任务页：每条…」断言出现「已错过」 |
| `active` 且已过 `nextRunAt` → `scheduled + overdue`，显示「已到期，等待投递」，不用 `running` | `scheduleOverdueOf(row)`；任务行加 `.dl-sched-overdue` 一行 | 夹具新增「交水电费」（2020 的 `nextRunAt`）；渲染断言（见 verification 的用例表） |

## 偏差（需 Lead 认一下）

1. **悄悄话动作矩阵是本页定的**（§9 只冻结了安排态/执行态）。`blocked` 只给忽略、
   不给接受；`accepted/ignored` 只读。已经写进 integration.md §4 与 summary，
   如果要改由页面还是宿主决定，请裁决。
2. **`missed` 与"还活着的周期安排"并存时的读法**：有未来 `nextRunAt` 就按 `scheduled`
   渲染并另起一行显示「错过的槽位」；只有没有未来槽位时才落 `missed`（只读）。
   理由：不因为"曾经错过一次"把还能暂停/取消的记录锁死。请裁决后写进 §9。
3. **任务页/工作页夹具从 4→6、4→5 条**：为覆盖 `overdue` / `missed` / "恢复后保留原因"
   三个新分支。属测试夹具扩充，产品代码无对应变化。
