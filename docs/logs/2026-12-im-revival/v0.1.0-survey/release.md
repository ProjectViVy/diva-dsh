# 影响面（v0.1.0-survey）

- 改动范围：仅 `docs/research/im-channel-revival.md`、`docs/logs/2026-12-im-revival/`、`TODOLIST.md`。
- 代码/配置/profile/依赖：**零改动**；未安装 dsh-im、未启停服务、未动 fork 分支、未改 `scripts/lib/surfcore-*`、未动子模块指针。
- 上游三仓（`deepseek-harness/`、`superagent/`、`plugins/surfcore/`）：只读，无写操作。
- 回滚：删除上述两个新目录并撤销 TODOLIST 两处编辑即可；无运行态残留。
- 后续实施需要主人拍板（D1–D5），拍板前不实施。
