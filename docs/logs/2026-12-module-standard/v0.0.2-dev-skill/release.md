# 发布：v0.0.2-dev-skill

## 改动清单

| 文件 | 改动 |
| --- | --- |
| `skills/vivy-module-dev/SKILL.md` | 新增：VIVY 模块开发技能（骨架 + 12 项规格 + token 块 + 三态 + 侧栏分组与 order 区间 + checklist + MSP 反例） |
| `scripts/lib/skills.mjs` | `PROJECT_SKILLS` 增加 `'vivy-module-dev'` |
| `tests/dream-skill-install.test.mjs` | 新增一例：清单里每个技能必须在盘上、frontmatter `name` 与目录一致、带 `description` 与 `author` 标记 |
| `docs/research/vivy-module-ui-and-sidebar-standard.md` | D1 拍板记录（载体=技能）+ §0/§3 措辞同步 |

## 生效路径

- 安装：`npm run setup:components` 会遍历 `PROJECT_SKILLS` 把技能装进 `$DSH_HOME/skills/<name>/SKILL.md`
  （**只拷 SKILL.md**）。本轮已用 `installProjectSkill` 单独装好，**无需重启**；新会话自动可见。
- 仓库侧：技能源文件在 `skills/vivy-module-dev/SKILL.md`；改它之后重跑 `npm run setup:components` 才会更新已装副本
  （安装器认 `author: diva-dsh` 标记，用户自建的同名技能会被保留并报错）。

## 回滚

```
rm -rf .artifacts/dsh-home/skills/vivy-module-dev
git checkout -- scripts/lib/skills.mjs tests/dream-skill-install.test.mjs
rm -rf skills/vivy-module-dev
```

（`skills/vivy-module-dev/` 与日志目录是新文件，`git clean` 前先确认没有别的未跟踪文件。）

## 提交建议

一次提交，英文 Conventional Commit：

```
feat(skills): add vivy-module-dev panel and sidebar standard
```

按 `AGENTS.md` §6 **未自动提交**。注意根仓与 `plugins/dsh-vivy-studio` 是两个 git 仓；
本次改动都在根仓（`skills/`、`scripts/`、`tests/`、`docs/`），不涉及子模块指针。
