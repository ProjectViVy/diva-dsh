# 发布说明 v0.0.1

## 生效方式

**必须重启**（宿主 `dsh-assistant` 增加了路由动作，客户端也要新 bundle）：

```powershell
npm run stop
npm run setup:components
npm start
```

然后浏览器 `Ctrl+F5` 硬刷新 3082。只硬刷不重启时：「为你推荐」和新版任务卡能看到（若 bundle 已重建），但「立即运行」会收到 404/400，并按失败显示——不会静默。

## 回滚

- 只撤这个变更：`git -C plugins/dsh-daily checkout -- client.js README.md`、`git -C plugins/dsh-assistant checkout -- index.js README.md scheduler/scheduler.js`，再撤根仓四处（契约 / setup 脚本 / 两个测试文件）。
- 无数据迁移：`runNow` 不写盘、不新增字段；停用后旧数据照常读。
- 重启一次回到旧界面/旧接口。

## 影响面

| 面 | 变化 |
| --- | --- |
| 任务页 UI | 表格 → 卡片（状态 / 下次·上次·计划·类型 / 描述 / 管理）；空态、排序、筛选、详情保留 |
| 新增入口 | 任务列表下的「为你推荐」7 条（静态；点击只填左栏输入框） |
| 新增动作 | `POST /dsh-assistant/api/schedules {action:'runNow', id, expectedVersion}`；服务 `assistantScheduler.runNow` |
| 契约 | `docs/personal-assistant-contract.md` §4 / §8 / §9 同步（`run`、`remove` 标为 owner 追加） |
| 数据 | 无 schema 变化、无迁移；`runNow` 不预写状态 |
| 模型可见面 | 不变（`assistant_schedule` 仍是 5 个动作；`runNow` 只给面板用） |
| 依赖 | 无新增 |

## 已知限制

- **提醒类不能手动运行**：DSH 原生投递是单一路径，面板不摆这个键（详情写原因）。要「现在提醒一次」目前用「改期」或让 Diva 直接说话。
- **周期安排立即运行后，原定那次仍会跑**：`resolveDue` 的既有语义（从 `now` 重算下一次会落回原来的未来时刻），卡片「下次执行」照实显示，所以可能连跑两次。
- **派工结果可能迟到**：路由等派工队列排空再回包，但真实 Superagent 侧建工单是异步的；卡片上的 `上次执行` 若显示「已触发，但宿主没回投递结果」，以 `/state` 的 `lastRun/delivery` 为准。

## 提交建议（未提交）

用户没有要求提交，当前改动都留在工作树：

- `plugins/dsh-daily`：`README.md`、`client.js`
- `plugins/dsh-assistant`：`README.md`、`index.js`、`scheduler/scheduler.js`
- 根仓：`TODOLIST.md`、`docs/personal-assistant-contract.md`、`scripts/setup-dsh-assistant.mjs`、`tests/assistant-scheduler.test.mjs`、`tests/daily-client.test.mjs`、`docs/logs/2026-12-daily-task-partition/`，以及两个子模块指针
- 提交时别把同仓别人的未提交改动带上：`plugins/dsh-daily` 的 `index.js/package.json/board.js`、根仓的 `AGENTS.md`/`scripts/assist-board-instance.mjs`/`docs/daily-work-board.md` 等
