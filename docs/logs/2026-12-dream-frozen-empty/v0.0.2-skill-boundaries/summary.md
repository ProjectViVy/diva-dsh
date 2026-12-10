# diva-dream 技能补「工具面判据」与「写边界」

## 触发

2026-12-03 03:41 的手动精炼（`dream_fd207c06` / `run_2b6786b1`）读完 300 条证据后，提出一个目标为 `diva-dream` 的 skill 候选，想补两件事，被 `planDefect` 拒绝：

```
Candidate #0 (skill:diva-dream) targets a user-owned skill;
a Dream may only create a new name or change a harness-owned skill
```

**拒绝是对的**：baseline 里 `diva-dream` 的 `owner` 是 `user`，Dream 只能新建名字或改 harness-owned（当时只有 `diva-research-to-decision`）。也就是说，这个缺口 Dream 自己补不了——只能由人写，这正是把「权限挡住」和「内容该做」分开的关键。

## 缺口（原文只有一句）

`skills/diva-dream/SKILL.md` 原先只有第 11–13 行一句：

> Your Session works through one tool, `dream_refine`; it has no shell, no file tools and no network.

缺两样东西：

1. **工具面判据**：看到不该有的工具时怎么办。原句只说了「有什么」，没说「多出来就是配置错、必须报」，也没有判据让执行器自己发现 `tools.restrict()` 没生效。
2. **写边界**：哪些路径可写、哪些永不可写。原 `## Boundaries` 只说「不要直接改 live 资源」，没有把「这个会话没有任何可写路径」说清，也没有点名 `owner: user` 的技能不能改。

## 改动

| 文件 | 改动 |
| --- | --- |
| `skills/diva-dream/SKILL.md` | 新增 `## Tool surface (verify, then report)`（84 行起）与 `## Write boundary`（95 行起），放在 `## Boundaries` 之前 |
| `docs/research/autodream-session-type.md` | 第 90 行：把已不存在的 `patches/superagent-dream.patch` 引用改成 `plugins/dsh-evolution/src/dream-session.mjs` 的真实值 |

### Tool surface 一节写了什么

- 本会话应当只看到 `skill` 与 `dream_refine` 两个工具；
- 出现 shell（`pwsh`/`bash`）、文件工具（`read`/`write`/`edit`/`glob`/`grep`）、MCP、子代理或 web → **按配置缺陷上报并停止**，不许拿多出来的工具「绕过护栏」；
- `dream_refine` 缺失是同一个缺陷的另一面。

### Write boundary 一节写了什么

- 只读会话：没有文件工具、没有 shell、**没有任何可写路径**；唯一的「写」是 plan → `execute` 暂存，且不碰工作树；
- 允许：新名字的技能候选，或 baseline 标为 harness-owned 的技能；给 Laputa 的人格提案；
- 按设计拒绝：baseline 标 `owner: user` 的技能（改计划，不要拿同名重试）、live 技能、人格修订与指针、决定、已发布版本；
- 永不：仓库源码、`config.json`、`.artifacts/`、凭据、会话日志；
- 需要改这个名单之外的东西 = 给主人的产品决策，不是本会话的任务。

## 为什么按 evolution 的真实值写，不按转述写

那次精炼的结论里有一句「执行器侧已经收了 `DREAM_TOOLS = ['skill','dream_refine']`，补丁 check 退出码 0」。核对后：

- `patches/` 现有 17 个补丁里**没有** `superagent-dream.patch`，该引用已过时（本次一并更正研究稿）；
- evolution 侧的真实定义在 [dream-session.mjs:17-19](<plugins/dsh-evolution/src/dream-session.mjs:17>)：全局工具 `DREAM_TOOLS = ['skill']`，`dream_refine` 在会话 scope 内注册（`tools.restrict()` 只作用于全局工具），权限 `DREAM_PERMISSION = 'read-only'`。

所以技能里写的是「可见工具恰好两个」，不是照抄那串常量。

## 生效方式

技能正文是运行时从 `$DSH_HOME/skills/<name>/SKILL.md` 读的，不需要重启。`knownSkills()` 的 60 秒缓存只影响 baseline catalog 的 `description`，本次没改 `description`。
