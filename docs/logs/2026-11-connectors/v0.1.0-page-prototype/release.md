# 发布与回滚说明

## 改动清单

- 新建插件目录：`plugins/dsh-connectors/`（`package.json`、`cordis.patch.yml`、`index.js`、`client.js`、`README.md`、`.gitignore`）
- 修改接线与侧栏分组：`plugins/dsh-vivy-studio/sidebar-core.js`、`scripts/lib/component-setup.mjs`
- 测试与记录：`tests/connectors-client.test.mjs`、`tests/vivy-sidebar-core.test.mjs`、`TODOLIST.md`、`docs/logs/2026-11-connectors/v0.1.0-page-prototype/`

## 回滚方式

1. 从 `.artifacts/dsh-home/profiles/superagent-local/` 移除 `dsh-connectors`（或停止服务后还原 `scripts/lib/component-setup.mjs` 并重跑 `npm run setup:components` / 移除 profile 中的依赖行与 bundle 项）。
2. 还原 `plugins/dsh-vivy-studio/sidebar-core.js` 与 `tests/vivy-sidebar-core.test.mjs`。
3. 删除或移走 `plugins/dsh-connectors/` 与 `tests/connectors-client.test.mjs`。

## 后续提示

- 根仓库与子仓库均未执行 `git commit` / `git push`，保持待用户确认提交状态。
