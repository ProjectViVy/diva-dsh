# 验收（task-8 / E3b）

## 验收条目逐条

| 要求（task-8 原文） | 结果 | 证据 |
| --- | --- | --- |
| 页面接入骨架定格式，写进 `docs/logs/2026-11-assist/E3b-task-page/integration.md` | ✅ | integration.md §1–§10；代码里五段集中在 `client.js` 一个段头注释下 |
| `TasksView` 从宿主投影读真实数据，列出标题 / 下一次时间 / 时区 / 状态 / 关联目标 | ✅ | `fetchScheduleState` + `scheduleRowsOf`；用例「标题、下次时间、时区、状态、关联目标都来自宿主投影」 |
| 按 §9 词表渲染可用动作（改期/暂停/恢复/取消），不支持的**不渲染** | ✅（映射见 integration.md §7） | 用例「状态不支持的按钮不渲染」：已取消/已完成 0 个按钮、周期暂停只有恢复/取消、不出现 disabled |
| 动作 POST `/dsh-assistant/api/schedules`，失败显示 `code/message` 不吞 | ✅ | 用例「暂停 → POST」与「动作失败不吞 code/message」；409 的 code 与 message 原文落在行上 |
| 三态分开（loading / 失败 / 空），失败分「宿主没响应」与 `code+message` | ✅ | 用例「任务页三态分开」四段断言 |
| 不给假数据、不演示数据 | ✅ | 删掉 `EMPTY_TASKS` 占位；空态文案「还没有任何安排…」只在宿主返回空列表时出现；用例断言读取中/失败都不冒充空态 |
| 不动 `plugins/dsh-assistant/**`、不动 `index.js` 路由 | ✅ | `git status`：dsh-assistant 与 dsh-daily/index.js 本轮无新改动（index.js 只有 E2 的 job 装配） |
| jsdom 页面测试（mock fetch）覆盖三态 + 动作分发 + 不可用按钮 | ✅（等价实现） | 仓库没有 jsdom（无 `devDependencies`，`jsdom not installed`）；沿用 `tests/daily-client.test.mjs` 既有假 React 页挂载器 + `window.fetch` mock，覆盖同一行为面，理由写进 integration.md §8 |
| `node --check` | ✅ | `node --check plugins/dsh-daily/client.js` → exit 0 |
| daily-client 既有用例不回归 | ✅ | 74 pass / 0 fail（4 skip 为原有）；本批 158/154/0/4 exit 0，基线 149/145/0/4 |
| 未提交 git | ✅ | 没有 `git add/commit` |

## 用户看得见的行为

- 进「日常 → 任务」：先「正在读取…」；宿主没起/接口 404 → 「宿主没有响应」+「重试」；
  没有安排 → 「还没有任何安排。她接下任务之后，这里会按下次时间列出来。」三种情况不会互相冒充。
- 有安排时每条：标题、状态徽标（已安排/已暂停/已取消/已完成/未知状态）、下次时间（本地时刻）、
  时区、关联目标 id、按状态给出 2–3 个按钮。
- 点「暂停」：立刻禁用该页按钮，成功给「暂停已提交：<标题>」并重读；失败在那一行写
  「操作没成功（version_conflict）：记录版本是 4，命令期望 3」，同时重读拿到最新 version。
- 点「改期」（仅单次安排）：出现本地时间输入框，确定后按 `upsert` 回传整条输入；时间没填完整
  只报「时间没填完整」，不发请求。
- 点「恢复」：周期安排直接恢复；单次安排先问「恢复到什么时候」，再带新 `at`。

## 回滚

- 代码：还原 `plugins/dsh-daily/client.js` 到上一版（任务页段 + CSS + 文件头注释），
  `TasksView` 会回到占位 —— 但 `EMPTY_TASKS` 已删，需同时还原该常量与三条改写过的测试。
  更省事的回滚点：`git checkout -- plugins/dsh-daily/client.js tests/daily-client.test.mjs`，
  docs 四件套是新增目录，留着不影响运行。
- 数据/配置：无。页面只读，动作产生的状态在 `$DSH_HOME/assistant/schedules.json`，由宿主负责。

## 风险与已知限制

1. 真机未验（未重启 3082）：视觉、真实点击、`adapter:'dsh'` 的 upsert 往返都还没在浏览器里看过。
2. `dsh-assistant` 插件未启用/未注册时，页面显示「读取失败（not_found）」——如实，但用户可能会以为
   是页面坏了；等宿主默认启用后自然消失（`scripts/setup-dsh-assistant.mjs` 由 host-orchestration 负责）。
3. 改期只覆盖单次规则：周期安排的「改期」需要 rule 编辑器，属后续工单。
4. 关联目标显示 id 而非标题：等 E4 的 `/api/goals`。
