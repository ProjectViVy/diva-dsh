# 交付

## 改动

| 文件 | 改动 |
| --- | --- |
| `skills/diva-dream/SKILL.md` | 新增 `## Tool surface (verify, then report)`、`## Write boundary`；`## Boundaries` 顺延 |
| `docs/research/autodream-session-type.md` | 第 90 行把过时的 `patches/superagent-dream.patch` 引用改为 `dream-session.mjs` 的真实常量 |
| `$DSH_HOME/skills/diva-dream/SKILL.md` | 用 `installProjectSkill` 安装，与源码逐字节一致 |
| `docs/logs/2026-12-dream-frozen-empty/v0.0.2-skill-boundaries/` | 本交付记录 |

## 生效

- 技能正文：运行时读盘，下一轮精炼即生效；`knownSkills()` 60 秒缓存只影响 catalog 的 `description`，本次未改 `description`。
- 研究稿：纯文档，无运行时影响。

## 回滚

- 技能：`git checkout -- skills/diva-dream/SKILL.md`，然后重跑一次 `installProjectSkill`（或 `npm run setup:components`）把旧正文装回 `$DSH_HOME`。
- 研究稿：`git checkout -- docs/research/autodream-session-type.md`。

## 未提交

本轮改动未提交，按仓库规矩等主人确认。
