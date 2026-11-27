# E3 发布说明

## 变更性质

- **新增**：`dispatch/{index,window,session,tool}.js`；`tests/assistant-task.test.mjs`。
- **修改**：`scheduler/domain.js`（`scheduleState` + 投影加字段）、`scheduler/scheduler.js`
  （`graceMs`、`settleReminder`、`nextRunAfterConsume`、windows 选窗、`resolveDue` 证据参数、
  `list()` 投影传时钟修正）、`scheduler/adapters/{dsh,memory}.js`（`observe`/`fire`）、
  `index.js`（派工订阅、源注册、工具、页面会话回落）、`README.md`（投递路径/展示态/会话归属/选窗）。
- **测试**：E1 的两个文件做了两处必要更新（kind 路由、假 scope 补 `effect`），见 `verification.md`。

## 兼容性

- 服务名、路由前缀、信封字段、错误码词表**未变**；`status` 仍是存储态 → E3b 页面无需改动。
- 新增投影字段与 `assistant` 源；源在 Superagent 设置页里可见，健康条目 `assistant`。
- config 新增可选 `graceMs`（默认 5 分钟，只影响提醒兜底判定）。

## 生效条件

- 需要**重启宿主**才生效，且真实 profile `superagent-local` 尚未注册插件：
  `npm run stop && npm run setup:dsh-assistant && npm start`。
- **3082 是 lead 与主人正在用的宿主，本卡不重启它**；由 lead 统一安排窗口。
- 隔离实例验证已在 3092 完成并关闭（`node .artifacts/assist-epic/e3-isolated-host.mjs`，exit 0）。

## 回滚

- 插件级：`node scripts/setup-dsh-assistant.mjs --remove`（还原本地 profile 的注册行）。
- 代码级：本轮改动全在未跟踪/工作区，未提交 git；丢弃工作区即回滚。
- 存储级：`$DSH_HOME/assistant/schedules.json` 是唯一落盘状态；删掉即回到空库（会丢安排）。

## 已知限制

- 提醒的真实到点投递未在真宿主跑到；兜底路径只在单元测试里触发。
- 自主排期的忙碌块由调用方每次带上（E4 接日历后改）。
- `assistantWhisper` / `assistantTrace` 未实现（E5/E6）。
