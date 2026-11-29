# 结论

task-8（E3b）完成：`plugins/dsh-daily/client.js` 里定下**个人助手页面接入格式**（五段：传输 /
三态读取 / 骨架 / 投影 / 动作），`TasksView` 从占位改成正页——数据读 `/dsh-assistant/api/state`，
动作 POST `/dsh-assistant/api/schedules`，三态分开、不可用按钮不渲染、失败把 `code/message`
落在行上。接入格式写进 [integration.md](integration.md)，E4/E5/E6 照抄。

**没做**：不加缓存、不建假数据模块、不代理路由、不动 `plugins/dsh-assistant/**` 与 `index.js`
路由、不重启 3082、不提交 git。

# 交付物

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-daily/client.js` | +「个人助手 · 任务页」一段（`ASSIST_API` / `assistCall` / `useAssistPage` / `AssistFrame` / `SCHEDULE_STATUS` / `scheduleRowsOf` / `scheduleActionsOf` / `isoFromLocalInput` / `localInputValue` / `scheduleCommand` / `fetchScheduleState` / `runScheduleAction` / `renderScheduleRow` / `TasksView`）；删掉占位 `TasksView` 与 `EMPTY_TASKS`；CSS 加 `.dl-sched-*` 与 680px 断点一条；文件头注释补一句任务页的例外 |
| `tests/daily-client.test.mjs` | `internals` 补暴露 10 个新符号；改 3 条占位期断言；新增 9 条任务页用例；`flatten()` 展开函数组件时补 `children`（真 React 语义） |
| `docs/logs/2026-11-assist/E3b-task-page/integration.md` | 接入格式定稿（页签/传输/读取/投影/骨架/动作/矩阵/打桩/E4-E6 清单/契约缺口） |
| 同目录 `summary.md` `verification.md` `acceptance.md` | 四件套 |
| `.artifacts/assist-epic/e3b-mutation.ps1` + `e3b-mutation.json` | 5 例变异检查与结果（本机缓存，不入库） |

# 三个关键决定（附依据）

1. **每页自包含组件，不把数据提到 `DailyPage`**。理由：钩子顺序稳定（页签切换只挂/卸一个组件），
   E4/E5/E6 加页 = 一个段 + 一行 `TABS` + 一行 `h(...)`，不牵动 Today；`DailyPage` 不再膨胀。
   备选（数据提到父级）：多一页多一组 hook 与 action state，父组件成本随页数线性涨，放弃。
2. **改期只对 `rule.type === 'at'` 渲染**。周期安排的下一次由规则决定；用 `upsert` 把周期改成
   单次会悄悄改掉语义，宁可先不摆按钮（契约 §9「状态不支持的不渲染」同理）。
3. **契约不符按失败算，不按空算**（`schedules` 不是数组 → `bad_response`）。空态只能来自宿主
   明确返回的空列表，否则「没有安排」会在宿主出问题时骗人。

# 与契约的缺口（页面没改 API，等 Lead 补文档）

- §9 词表是条目执行态，Scheduler 记录只有 `active/paused/cancelled/completed`；本页用记录状态 +
  中文词，动作矩阵由 §4 推。请在契约补一行映射，或明确两套词的适用范围。
- POST 信封（`{action, id, expectedVersion, at?, input?}`）与 E1 `dispatchCommand` 一致，但契约
  §8 只写了 `POST(upsert|pause|resume|cancel)`，建议补一行。
- 关联目标暂时只显示 `goalId`（`/api/goals` 属 E4）；E4 落地后按 id 查标题，接口不变。

# 下一步

- E4/E5/E6 按 integration.md §9 清单接页；每页至少覆盖 integration.md §8 的六类断言。
- E1 真适配器落地后，一起真机验一次：`adapter:'dsh'` 的 upsert 带 `sessionId` 往返、面板观感、
  3082 重启后的真实读取（需 Lead 点头）。
