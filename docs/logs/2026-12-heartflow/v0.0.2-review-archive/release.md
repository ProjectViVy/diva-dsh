# 发布说明 v0.0.2（复审归档）

**没有需要部署的东西。** 只新增/修改文档。

## 变更清单

新增：

```
docs/heartflow/复审-综合架构设计.md            36,032 字节，原样归档
docs/logs/2026-12-heartflow/v0.0.2-review-archive/{summary,verification,acceptance,release}.md
```

修改：

```
docs/heartflow/README.md    目录表 +1 行；新增「关于复审文档」一节
```

**未修改**：`design.md`、`surfchannel.md`、`讨论稿-*.md`、任何代码、任何配置、任何 submodule 指针。

## 部署

无。

## 回滚

```bash
rm -rf docs/logs/2026-12-heartflow/v0.0.2-review-archive
git checkout -- docs/heartflow/README.md
rm docs/heartflow/复审-综合架构设计.md
```

原件仍在 `.artifacts/dsh-home/attachments/v1/files/74/` 下。

## 提交

**未提交**，等主人确认。

建议拆两笔（README 的复审结论是独立一件事，虽然本轮一起做的）：

```
docs(heartflow): archive the third-party architecture review
docs(heartflow): record which review findings we accept and which we reject
```

或者合一笔：

```
docs(heartflow): archive the architecture review and triage its findings
```
