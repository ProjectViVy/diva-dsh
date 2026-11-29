# 交付清单 · v0.11.0

## 新增文件（4）

| 路径 | 行数 | 说明 |
| --- | --- | --- |
| `docs/research/diva-daily-ui/apply-to-daily.md` | ~300 | **主交付**：结论 / 对照表 / 逐模块应用表 / 三期路线 / 卡点 K1–K10 / 决策 D1–D11 / 验收计划 / 未验证 |
| `docs/research/diva-daily-ui/prototype-inventory.md` | 727 | 原型逐段盘点（外壳、token、四 stage、四 dialog、渲染数据模型、演示成分、状态矩阵、行号地图） |
| `docs/research/diva-daily-ui/current-inventory.md` | 517 | 现状盘点（入口注册、五页骨架、样式来源、13 条路由、字段对应、12 条差距） |
| `docs/logs/2026-11-daily/v0.11.0-ui-apply-research/*` | — | summary / verification / acceptance / release 四件套 |
| `docs/research/diva-daily-ui/schedule.md` | ~150 | **执行排期**（追加交付，2026-11-26 02:4x）：批次/日历/工作项 W1–W12/依赖图/截断规则/任务板对应表 |
| 任务板 8 条（task-3 … task-10） | — | W-P0（可立即开工）、W-HOST-48H、W-HOST-DAY（并行）、W-P1-TODAY、W-P1-REST、W-P1-POLISH（含唯一重启窗口）、W-P2-A、W-P2-B；按 `blocked_by` 串行 |

## 修改文件（1）

- `TODOLIST.md`：`## L0 决策闸门` 新增一条（waiting-user，等 D1–D11 拍板）。

## 没有改动

- 任何 `plugins/**`、`scripts/**`、`tests/**`、`patches/**`；
- 任何宿主配置、`.artifacts/` 数据、submodule 指针；
- 没有 `git commit`（按仓规，主人说提交才提交）。

## 分工

- Lead：口径、任务拆分、现场抽样（页面注册 / Today 现状 / 视觉归属 / 深色触发）、报告与决策清单、TODOLIST 与日志。
- 子代理 `proto-inventory`（task-1）：原型 5502 行逐段盘点 + 渲染数据模型反推。
- 子代理 `current-inventory`（task-2）：现有前端 4881 行 + 宿主数据面盘点。

## 下游可接的活

1. P0 换皮（0.5–1 天，纯 CSS，不动测试）。
2. P1 骨架（3–5 天，动 5 个 View + 测试）。
3. 拍板后的独立小单：48h 窗口（D4）、新闻合并（D2）、任务表（D3）、月历聚合（K6）。
