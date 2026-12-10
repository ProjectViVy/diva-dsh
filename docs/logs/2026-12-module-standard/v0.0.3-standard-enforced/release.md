# 发布：v0.0.3-standard-enforced

## 改动清单

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-vivy-studio/sidebar-core.js`（子模块） | 分组判据升级：图标声明 > 结构（`aria-haspopup=menu` / 无取消固定按钮）> 标签白名单 > 位置边界（工具块连续后缀）；非法声明忽略 |
| `tests/vivy-sidebar-core.test.mjs` | fixture 改线上形态（Menu 形态的 `更多`、无取消固定按钮的 `插件`）；+5 例；既有用例按新语义更新 |
| `scripts/new-panel.mjs`（新） | 面板脚手架：六文件、强制 order 区间、图标带 `data-vivy-group`、打印剩余接线 |
| `tests/new-panel.test.mjs`（新） | 10 例：生成完整性、order 边界拒绝、目录拒绝、声明属性、LF/UTF-8/单尾换行 |
| `tests/vivy-module-standard.test.mjs`（新） | 门禁 10 例：注册↔REGISTRY 双向对账、order 区间、标签/声明与白名单一致、`LEGACY` 冻结 + 新面板骨架、失败文案自检 |
| `AGENTS.md` | §1 新增「模块 UI / 左栏分组」落点行；§7 新增规则 `module-standard` |
| `skills/vivy-module-dev/SKILL.md` | §4 四级判据 + 声明写法 + order 区间 + 必做三件事；§5 加脚手架与门禁；开头「四条落地手段」 |
| `docs/research/vivy-module-ui-and-sidebar-standard.md` | D2–D7 标记已实施；D8 仍是待拍板 |

## 生效路径

- **侧栏判据**：`index.js` 在启动时 `readFileSync` `sidebar-core.js` → **必须重启** `npm run stop && npm start`，然后 Ctrl+F5。
- **技能**：已用 `installProjectSkill` 装进 `$DSH_HOME/skills/vivy-module-dev/`（本会话目录已见，无需重启）。
  改动技能源文件后重跑 `npm run setup:components` 才会更新已装副本。
- **AGENTS.md**：下次会话注入生效（本会话已热更）。
- **脚手架 / 门禁**：纯仓库文件；`npm test` 会自动收集 `tests/*.test.mjs`。

## 回滚

```
git -C plugins/dsh-vivy-studio checkout -- sidebar-core.js
git checkout -- tests/vivy-sidebar-core.test.mjs AGENTS.md docs/research/vivy-module-ui-and-sidebar-standard.md
rm scripts/new-panel.mjs tests/new-panel.test.mjs tests/vivy-module-standard.test.mjs
rm -rf skills/vivy-module-dev .artifacts/dsh-home/skills/vivy-module-dev
# scripts/lib/skills.mjs 的 PROJECT_SKILLS 去掉 'vivy-module-dev'
npm run stop && npm start
```

## 提交建议

两个 git 仓各一次提交（根仓 + `plugins/dsh-vivy-studio` 子模块）：

```
feat(vivy-studio): declaration, structure and position rules for sidebar groups
feat(scripts): panel scaffold and module standard gates
```

按 `AGENTS.md` §6 **未自动提交**。
