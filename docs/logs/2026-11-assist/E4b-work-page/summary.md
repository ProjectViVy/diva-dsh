# E4b · 工作页（目标）与本页互跳 — 交付摘要

## 做了什么

1. **新增「工作」页签**（`TABS` 由 3 变 4：Today / 工作 / 任务 / 悄悄话）。页面 `WorkView`
   与任务页并列，同一个 `DailyPage` 里切，不开路由、不开窗口。
2. **列表**：原话、状态徽标、截止（没填就说「没有截止」）、进度摘要（`进度 N 条 · 最近：…`）、
   下次检查、最近成果引用（优先 `progress[].artifactRef`，退 `ticketId`，再退 `lastRun`）。
3. **详情**：成功条件逐条勾选、进度时间线（时间 + 说明 + 工单/产物引用）、关联安排
   （按 `goalId` 在 `/state.schedules` 里反查，显示安排态与下次时间）、最近运行。
4. **完成闸门**：勾满才出现「完成」，POST 带 `satisfied`；没勾满写「还差 N 条才能完成：
   「…」「…」」；成功条件为空则明说不能标完成。
5. **动作**：暂停 / 恢复 / 完成 / 推进（推进要一句说明，空说明只报错不发）。动作成功后
   一律重读；失败把 `code + message` 落在那个目标上，不改口说成功。
6. **互跳**：`DailyPage` 加 `focus: {tab,id}`；工作页详情里的安排 → 任务页并把那一行
   高亮（`.dl-focus`，有 DOM 时滚进视野）；任务行的关联目标 → 工作页并直接打开该目标详情。
7. **安排态词表对齐契约 §9**：`scheduleStateOf` + `SCHEDULE_STATE`（scheduled/paused/
   cancelled/succeeded/missed/unknown），任务页与工作页共用；动作从状态推。
8. **测试基建修正**：假 React 的钩子槽改为**按组件隔离**（`storeOf/enter/runEffects`）。
   之前用全局下标，父组件不变、子组件换页时会把上一页的 state 读成这一页的——
   互跳用例正好踩中；改完 E3b 的 78 条原样全绿。

## 命令与数字

| 检查 | 结果 |
| --- | --- |
| `node --check plugins/dsh-daily/client.js` | exit 0 |
| `node --check tests/daily-client.test.mjs` | exit 0 |
| `node --test tests/daily-client.test.mjs` | **89 tests / 85 pass / 0 fail / 4 skipped，exit 0**（E3b 基线 78/74/0/4） |
| 日常插件批量 8 个测试文件 | **168 / 164 / 0 / 4，exit 0**（基线 158/154/0/4，+10 是本轮） |
| 变异 W1–W6（`.artifacts/assist-epic/e4b-mutation.ps1`） | 6 条全红；还原后 85/0，exit 0 |

变异清单（每条都让测试变红，证明断言真的在管这件事）：

| # | 剪掉的弦 | 结果 |
| --- | --- | --- |
| W1 | 完成闸门失效（没勾满也给「完成」） | 83/2 |
| W2 | 完成时不带 `satisfied` | 84/1 |
| W3 | 缺 `goals` 键就判失败（不宽容旧 `/state`） | 84/1 |
| W4 | 互跳只切页、不落点 | 84/1 |
| W5 | 动作失败不上屏 | 84/1 |
| W6 | 投影接受半条记录（没有 id 也画） | 84/1 |

## 契约冲突 / 建议 Lead 冻结的条目

1. **§8 的字段枚举没写 `satisfied` / `note`**：§5 说 `complete(cmd)` 可带
   `satisfied: string[]`，但 §8 冻结的信封是 `{action, id?, expectedVersion?, at?, input?}`。
   我按「goals 的 complete/advance 额外带 `satisfied` / `note`」实现，建议 §8 补一句，
   否则 E4 宿主实现者可能只认 `input`。
2. **目标动作矩阵未冻结**（§9 只冻结了安排态与执行态）：本页定为
   `active → 推进/暂停/完成`、`paused → 恢复`、`done/blocked → 无`。建议写进契约，
   或明确「由页面自定」。
3. **`blocked` 的语义**：是否允许 `resume` 现在没定义，页面选择不给任何动作、只显示
   `blockedReason`。建议契约写清楚。
4. **`missed` 安排态到不了页面**：需要 `missedSlot`，而 §4 的 `projectRecord` 没投影它。
   建议投影补 `missedSlot`，或让宿主直接给 `state`，别让页面从 `status` 猜。
5. **`/state` 的 `goals` 缺失按空**是 Lead 的过渡约定；E4 宿主落地后应改回「缺就是失败」。

## 未验证

- **真实浏览器视觉未核对**：工作页排版、480px 折行、`.dl-focus` 的滚动定位都只过了
  假 DOM；需要刷新/重启用户当前 3082 实例才能看真画面。本轮未重启用户的实例。
- **端到端未跑**：`/api/goals` 路由还不存在（E4 宿主），HTTP 信封是按契约模拟的；
  `satisfied`/`note` 的真实落库行为要等宿主上线后再对一次。
- `npm test` 全量未由我跑，沿用 Lead 的基线；本轮只跑上面那份日常插件批量。
- 工作页暂无「刷新后保持选中目标」：`openId` 是组件 state，切页签再回来会回列表
  （互跳落点由 `focus` 重新给，不受影响）。这是有意的（页面不存真相），未做持久化。

## 回滚

只改了两个文件：`plugins/dsh-daily/client.js`、`tests/daily-client.test.mjs`
（`plugins/dsh-daily` 是子模块，父仓只看到指针）。回滚 = 还原这两个文件；
无数据迁移、无新依赖、未提交。
