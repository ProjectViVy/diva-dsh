# v0.1.1 发布记录

- 版本：v0.1.1-msp-extensible
- 日期：2026-12-12
- 类型：调研修订（不构成实施授权）

## 改动范围（文档）

| 路径 | 动作 |
| --- | --- |
| `docs/research/pens-unified-interface.md` | 就地修订：头部加 v0.1.1 说明；§0.6 改为「可扩但只扩传输级原语」；§7 P0/P1 加 E1/E2；§8 K2 加条件；§9 D9 改写 + 新增 D12–D14；新增 §12（E1–E5、不加清单、兼容与版本、维护形态） |
| `docs/logs/2026-12-pens-unified/v0.1.1-msp-extensible/{summary,verification,acceptance,release}.md` | 新建 |
| `TODOLIST.md` | DV-PENS-011：标题 D1–D14、结论⑥、下一步与推荐、验收、日志路径同步 |

**没有改**：代码、配置、profile、依赖、submodule、上游 MSP 仓库。

## 回滚

删除 `v0.1.1-msp-extensible/`，把报告恢复为 v0.1.0 的对应小节，TODOLIST 改回 v0.1.0 文本即可；无状态迁移。

## 结论

MSP 可扩展 → 只加传输级原语：E1 安全（P0）、E2 任务（P1）、E3 流与 E4 资源按需；UI/安装/人格/中心 broker 不加。「PENS 单口」不变：扩展让本机管子更能干，不让 agent 多看见一个东西。
