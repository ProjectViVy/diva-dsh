# 验证（实际跑过，命令与数字原样）

环境：Windows / Node（仓库自带），工作副本 `C:\Users\Administrator\Desktop\diva-dsh`。

## 1. 语法

```
node --check plugins/dsh-daily/client.js     → exit 0（无输出）
```

## 2. 页面测试（文件级）

```
node --test tests/daily-client.test.mjs
ℹ tests 78  ℹ pass 74  ℹ fail 0  ℹ skipped 4  → exit 0
```

（4 条 skip 是既有的 iframe/Today 卡用例，此前就 skip。）

## 3. 本批全量（daily + insight）

```
node --test tests/daily-briefing-worker.test.mjs tests/daily-preference.test.mjs \
  tests/daily-job.test.mjs tests/daily-sources.test.mjs tests/daily-today.test.mjs \
  tests/daily-client.test.mjs tests/user-insight.test.mjs tests/user-insight-tool.test.mjs
ℹ tests 158  ℹ pass 154  ℹ fail 0  ℹ skipped 4  → exit 0
```

基线（task-8 开工前，E2 交付时同一条命令）：**149 / 145 / 0 / 4，exit 0**。
本次 +9 条，全部来自任务页；既有用例零回归（改写的 3 条是占位期断言，按新行为重写）。

## 4. 变异检查（`.artifacts/assist-epic/e3b-mutation.ps1`）

每例只改 `client.js` 一处、跑同一个测试文件、立刻还原：

| 变异 | pass | fail |
| --- | --- | --- |
| 基线 | 74 | 0 |
| M1 把 HTTP 失败当成功 | 72 | 2 |
| M2 暂停的周期安排也给改期按钮 | 72 | 2 |
| M3 动作失败不上屏 | 73 | 1 |
| M4 契约不符（没有 schedules 数组）当空 | 73 | 1 |
| M5 失败态伪装成空态 | 72 | 2 |
| 还原后 | 74 | 0 |

五例全部必红，说明三态分离、状态矩阵、失败上屏这三根弦都有测试咬住；还原后 `exit 0`。

## 5. 覆盖到的行为（用例名对应）

- 三态分开：`任务页三态分开：读取中 / 宿主没响应 / 还没有安排`
- 投影字段：标题 / 下次时间（`clockLabel` 本地时刻）/ 时区 / 状态词 / 关联目标 / `adapter`
- 不渲染不支持的动作：已取消、已完成无按钮；周期暂停只有恢复/取消；无 disabled 按钮
- 动作分发：`{action:'pause',id,expectedVersion}`、`resume` 周期不带 `at`、`upsert` 回传原字段 +
  新 `at` + 有 `sessionId` 才带 `adapter`
- 失败不吞：409 `version_conflict` 的 `code` 与 `message` 落在那一行，且不说成功
- 输错时间不派动作
- `assistCall` 无宿主时 `no_host`，不抛

## 6. 未验证（写清楚，不猜）

- 未重启 3082，未在真宿主里看这一页（视觉、真实点击、滚动）。
- 未跑 `adapter:'dsh'` 的真实 upsert（需要 E1 适配器 + 真会话；本页按 `projectRecord` 如实回传
  `adapter.sessionId`，仅 mock 覆盖）。
- 全量 `npm test` 未复跑（沿用 Lead 的基线）；本次只跑本批 8 个文件。
- 未跑 `node --check tests/daily-client.test.mjs`（测试由 `node --test` 直接加载，已通过）。
