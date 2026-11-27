# 发布 · v0.13.1 任务安排加「删除」

## 影响面

| 路径 | 改动 | 生效方式 |
| --- | --- | --- |
| `plugins/dsh-assistant/scheduler/scheduler.js` | 新增 `remove()` | **宿主重启** |
| `plugins/dsh-assistant/index.js` | 门面色名单 `remove`、降级门面 `remove` | **宿主重启** |
| `plugins/dsh-assistant/README.md` | 服务表补一行 | 文档，即时 |
| `plugins/dsh-daily/client.js` | 动作矩阵 + 删除键两步确认 + 提交后回列表 | **宿主重启**（`client.js` 在 boot 时组合） |
| `tests/{assistant-contract,assistant-scheduler,daily-client}.test.mjs` | +6 条断言、+4 条契约用例 | — |
| `.artifacts/dsh-home/assistant/schedules.json` | 摘掉两条测试记录 | 即时（每次读文件） |

`client.js` 416606B `21e3edaa23b5ae6f`；`index.js` 18893B `d9965a7b8f2febab`；`scheduler.js` 36898B `9cbe5bf987724afb`。

## 重启步骤

```powershell
npm run stop
npm start
```

重启会打断当前会话（这是预期，不是故障）。重启后 `client.js` 会以新哈希组合进宿主，页面**还要刷一次**才拿到新 bundle。

## 回滚

1. 代码：`git checkout -- plugins/dsh-assistant plugins/dsh-daily/client.js tests/`（本仓这三处未提交，回滚即回到 v0.13.0 收口时的字节）。
2. 数据：备份在 `.artifacts/sdd/daily-full-switch/schedules-backup-2026-11-27T02-44-48-190Z.json`（含被摘掉的两条 `cancelled` 记录）；把 `items` 拼回 `schedules.json` 即可复原。**注意**：那两条的底层 DSH 任务在取消时已经卸掉了，复原记录不会让它重新跑。
3. 客户端单文件：`.artifacts/sdd/daily-full-switch/S12/client.before-remove.js`。

## 已知限制 / 遗留

- **删除不可恢复**（设计如此）。取消才是可回头的那个；两步确认就是为它加的护栏。
- 删除只作用于「安排」（任务页）；目标、悄悄话、卡片的删除不在本单。
- 调度器没有批量删除、没有「恢复到某个时刻」之外的批量动作。
- 契约 §9 的矩阵从「三态三动作」变成「五态四动作」，模块文档字符串已同步；**如果以后有人只改页面不改契约注释，测试会红**（矩阵用例按四态逐一断言）。
- `memory` 适配器档真机未跑（只有替身）。
- 深色下 `btn--danger` 的新观感未截图（v0.13.0 深色图里没有这个键）。
- 全仓测试本轮 1891 / 1885 / 0 / 6 跳过；上一轮那条 `memory-actmem` 红是时序型 flaky，本轮未复现，**不代表修好了**。
