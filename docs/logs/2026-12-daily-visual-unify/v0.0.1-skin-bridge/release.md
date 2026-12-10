# 交付清单：DV-UI-035 日常面板跟随 diva 皮肤

## 文件

| 文件 | 状态 | 说明 |
| --- | --- | --- |
| `plugins/dsh-daily/client.js` | 改 | token 桥 + diva 专属层 + 三处图标名 + 一处 `<Sprite/>` + 文件头注释 |
| `tests/daily-client.test.mjs` | 改 | 新增 sprite 回归用例（1 例） |
| `plugins/dsh-daily/README.md` | 改 | 视觉那一节改成 token 桥 + diva 层，链到设计文档 |
| `docs/daily-skin-alignment.md` | 新 | 设计文档：机制、映射表、对比度实测、手绘层范围、图标根因 |
| `docs/design/diva-daily-ui/shell-check.html` | 改 | 注入 diva token 块（亮/深） |
| `docs/design/diva-daily-ui/full-check.html` | 改 | 同上 |
| `docs/design/diva-daily-ui/skin-preview.html` | 改 | 同上 + 重新生成的 CSS（`preview.mjs`） |
| `docs/logs/2026-12-daily-visual-unify/` | 新 | summary / verification / acceptance / release + 改前改后截图 |
| `TODOLIST.md` | 改 | 新增 DV-UI-035 条目 |

## 不是本次改动

- 没有动 `plugins/dsh-assistant`、`board.js`、`board-tool.js`、`index.js`、宿主路由、数据文件。
- 没有动上游三仓（`deepseek-harness/`、`superagent/`、`plugins/surfcore/`）。
- 没有改任何 `--dsw-*` 的定义（面板只读宿主的 token）。

## 提交时注意

- `plugins/dsh-daily` 是 submodule：根仓库会看到子模块指针脏。
  **只 stage 本次改的子模块指针**，别把并行会话留下的其它改动顺手带上（`submodule-pointer-discipline`）。
- 子模块内提交信息建议：`feat(daily): follow the diva skin and fix three sprite icon names`。
- `.artifacts/backups/daily-visual-unify-20261210-085234/` 是改前备份（改前 client.js / tests / README），不入库。

## 回滚

```powershell
git -C plugins/dsh-daily checkout -- client.js tests/../  # 以 submodule 内的仓库为准
# 或从备份恢复：
Copy-Item .artifacts/backups/daily-visual-unify-20261210-085234/client.js.bak plugins/dsh-daily/client.js
Copy-Item .artifacts/backups/daily-visual-unify-20261210-085234/daily-client.test.mjs.bak tests/daily-client.test.mjs
```

注意：备份是 08:52 的版本，**不含**并行会话 DV-UI-033（悄悄话搬迁）之后的任何改动以外的内容——它们是同一份文件，回滚会一起覆盖；要只撤本轮，用 `git -C plugins/dsh-daily diff` 逐段还原更稳。
