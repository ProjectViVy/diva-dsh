# 人格按会话激活 · 发布记录

- 版本：v0.1.0-survey
- 日期：2026-12-12
- 类型：只读调研（不构成实施授权）

## 改动范围（只有文档）

| 路径 | 动作 |
| --- | --- |
| `docs/research/persona-engage-mode.md` | 新建（主报告） |
| `docs/logs/2026-12-persona-engage/v0.1.0-survey/{summary,verification,acceptance,release}.md` | 新建 |
| `TODOLIST.md` | L0 决策闸门新增 DV-IDENT-001（指回本报告） |

**没有改**：代码、配置、profile、依赖、submodule；`.artifacts/` 下运行态未写；没有重启宿主、没有跑构建/测试。

## 回滚

删掉主报告、本日志目录，并移除 TODOLIST 条目即可；没有迁移、没有写入宿主状态。

## 结论摘要

能做，且不用改 DSH、不用改 profile、不用新插件包：人格本来就是「每 Agent 一份、每轮重算」的 provider，关掉 = 返回空文本。锁用 DSH 现成的 `blank`（没跑过一轮）。推荐 laputa 自持按会话开关（方案 B），不推荐新建 preset（要复制 137 行组合）。记忆与人格本就是两个 provider，`mempalace` 不受影响。唯一必须处理的是老会话迁移，否则本会话下一轮会中途掉人格。等主人拍 D1–D8。

## 已知风险

- 按钮贴标题右侧没有原生插槽，DOM 注入是唯一忠实路线，耦合 DSH 类名（皮肤已经这么干，但那是纯装饰，带状态的按钮是第一次）。
- 「已开始」的宿主判据读的是 DSH 测试用例里的语义（`turn/start`），未在真实会话上逐例比对。
- 客户端能否直接对空会话 POST 我们的路由、冷启动 hero 是否有 sessionId，都只有契约层证据，真机未跑。
- 老会话按 `cutover` 兜底是行为约定，不是 DSH 记录的权威状态；若将来有人手工改 `engagement.json`，两者可能不一致（本方案接受：关是安全方向）。
