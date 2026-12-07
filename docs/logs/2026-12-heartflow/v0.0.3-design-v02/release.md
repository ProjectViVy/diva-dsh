# 发布说明 v0.0.3（design.md v0.2）

**没有需要部署的东西。** 只改文档。

## 变更清单

修改：

```
docs/heartflow/design.md      211 → 365 行（v0.1 → v0.2）
docs/heartflow/README.md      状态行 + 成立指正的处置列
```

新增：

```
docs/logs/2026-12-heartflow/v0.0.3-design-v02/{summary,verification,acceptance,release}.md
```

**未修改**：`surfchannel.md`、`复审-综合架构设计.md`、`讨论稿-*.md`、任何代码、任何配置、任何 submodule 指针。

## 部署

无。

## 回滚

```bash
git checkout -- docs/heartflow/design.md docs/heartflow/README.md
rm -rf docs/logs/2026-12-heartflow/v0.0.3-design-v02
```

## 提交

**未提交**，等主人确认。

这一轮和上一轮（复审归档）在磁盘上是混在一起的，但属于两件事。建议分两笔：

```
docs(heartflow): archive the third-party architecture review
docs(heartflow): apply the accepted review findings to the design
```

第一笔只含 `复审-综合架构设计.md` 与 README 的归档段落；第二笔含 `design.md` 的 v0.2 改动与 README 的处置列。
如果嫌拆起来麻烦，合一笔也行：

```
docs(heartflow): archive the architecture review and apply its findings
```
