# 发布记录 v0.4.0

## 推送

- 仓库：`ProjectViVy/pens`
- 提交：`b41adc1 refactor: move the panel to the repository root`
- 合并：`main` 由 `8208303` fast-forward 到 `b41adc1`，已推送
- 试验分支：`try/ui-at-root` 已删除（本地与远端）
- 改动：8 文件、+62/−16，其中 6 条是 rename（5 个 100%、README→docs/UI.md 86%）

## 没有发布的东西

- 没有 tag、没有 Release、没有版本号变化（`package.json` 仍 `0.1.0`）。
- 没有构建产物、没有 `node_modules`（根 `.gitignore` 已挡 `node_modules/`、`dist/`）。
- 没有资产、没有密钥。

## 回滚

```
git -C .workspace/pens revert b41adc1
```

## 后续（等主人）

- 根 `README.md` 与 D-009 是否需要再平滑（例如 runtime 出现时的 `core/` 约定）。
- 面板与 `apps/stage-app/` 的连接仍未做，需要单开条目。
