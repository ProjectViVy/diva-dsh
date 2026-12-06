# 发布说明 v0.0.1（设计稿）

**没有需要部署的东西。** 本轮只新增文档，不改代码、不改配置、不重启。

## 变更清单

新增：

```
docs/heartflow/README.md
docs/heartflow/design.md
docs/heartflow/surfchannel.md
docs/heartflow/讨论稿-架构设计.md          （复制自附件，未改）
docs/heartflow/讨论稿-DivaDSH实施方案.md    （复制自附件，未改）
docs/logs/2026-12-heartflow/v0.0.1-design/{summary,verification,acceptance,release}.md
```

修改：`TODOLIST.md`（新增 DV-FLOW-001 条目）

**未修改**：任何 `.js` / `.mjs` / `.ts`、任何配置、任何 submodule 指针。

## 部署

无。

## 回滚

```bash
rm -rf docs/heartflow docs/logs/2026-12-heartflow
```

原始两份讨论稿仍在 `.artifacts/dsh-home/attachments/` 下，删了也能找回。

## 提交

**未提交**，等主人确认文档内容。提交时一次一件事：

```
docs(heartflow): land the design set and archive the original drafts
```
