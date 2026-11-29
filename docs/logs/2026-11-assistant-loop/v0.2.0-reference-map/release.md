# release · v0.2.0

> 纯文档产出，**不涉及发版、不涉及重启、不涉及 profile 改动**。

## 1. 交付物

| 文件 | 性质 |
| --- | --- |
| `docs/research/assistant-loop-reference-map.md` | 新建，调研报告正本 |
| `docs/logs/2026-11-assistant-loop/v0.2.0-reference-map/`（四件套） | 证据层 |
| `TODOLIST.md` → `DV-DOC-020` | 状态条目（waiting-user，等 R1–R9） |

## 2. 怎么发

**不发。** 本轮没有可运行产物：

- 没有新增依赖，`package.json` / `pnpm-lock.yaml` 未动。
- 没有改 profile，`.artifacts/dsh-home` 未写入。
- 没有改插件、脚本、补丁。
- 没有重启要求：宿主的 3082 实例不受影响，刷新也不会有可见变化（3082 上仍积压 `DV-UI-026` 等需要重启才生效的改动，**与本轮无关**）。

## 3. 怎么用

1. 先读报告 `§0 先说结论`（六条，可独立读懂）。
2. 要决策时直接看 `§4 决策清单`（R1–R9，每条带推荐与影响面）。
3. 要复现证据时看 `verification.md`，每条命令可直接粘。

## 4. 给谁

只给仓库所有者（大湿）。文档内容的服务对象是后续的 `DV-UI-014`（个人助手闭环）与可能的 `DV-DOC-021`（感知层立项）——**本轮不替它们拍板**。

## 5. 回滚

```bash
rm -rf docs/research/assistant-loop-reference-map.md \
       docs/logs/2026-11-assistant-loop/v0.2.0-reference-map
# 再从 TODOLIST.md 删掉 DV-DOC-020 整条
```

没有代码、配置、依赖、数据需要回滚。
