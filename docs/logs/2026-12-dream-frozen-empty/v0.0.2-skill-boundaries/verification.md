# 验证

## 命令与结果

| 命令 | 结果 |
| --- | --- |
| `node tests/dream-skill-install.test.mjs` | **3 / 3 过**（含「each listed project skill exists and names itself」） |
| `installProjectSkill(process.cwd(), '.artifacts/dsh-home', 'diva-dream')` | 安装成功，**源码与安装副本逐字节一致，6346 字节** |
| `Select-String '^## ' .artifacts/dsh-home/skills/diva-dream/SKILL.md` | 章节：`The run` / `Ref discipline` / `The plan` / **`Tool surface (verify, then report)`** / **`Write boundary`** / `Boundaries` |

## 逐项证据

| 项 | 证据 |
| --- | --- |
| frontmatter 未被破坏 | 头 6 行仍是 `name: diva-dream` + `author: diva-dsh` + `role: evolution-workflow`；安装器靠 `author: diva-dsh` 判定可覆盖 |
| 两节落在正确位置 | `## Tool surface` 在 84 行、`## Write boundary` 在 95 行，均在 `## Boundaries`（111 行）之前 |
| 行尾一致 | 源码与 `$DSH_HOME` 副本都保持 LF（`git ls-files --eol` = `i/lf w/lf`），diff 只有 27 行新增、无整文件行尾噪声 |
| 研究稿更正 | `docs/research/autodream-session-type.md` 第 90 行不再引用 `patches/superagent-dream.patch`，改为 `dream-session.mjs` 的真实常量，并注明更正日期 |

## 未被测试覆盖

- **没有跑一次真精炼去确认执行器读到了新内容**。技能正文是运行时读盘，理论上下一轮就生效；但「执行器在被拒后是否按新边界行事」只能看真实 run。下一轮 Dream Session 里 `skill` 的输出应包含 `## Tool surface`。
- 安装器对「用户手写技能」的保护（`OWNER_MARKER` 缺失即拒绝覆盖）只靠单测覆盖，本次没有构造一个无标记的技能去撞它。
