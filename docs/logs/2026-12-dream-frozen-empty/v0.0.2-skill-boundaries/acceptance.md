# 真机验收

不需要重启：技能正文在 `$DSH_HOME/skills/diva-dream/SKILL.md`，由 `skill` 工具按需读取。

## 怎么验

跑一次手动精炼（面板「进化 → AutoDream → 手动精炼」），在那个 Dream Session 里看两件事：

| # | 看什么 | 通过标准 |
| --- | --- | --- |
| A1 | 技能正文 | `skill` 载入的 `diva-dream` 内容包含 `## Tool surface (verify, then report)` 与 `## Write boundary` |
| A2 | 工具面 | 会话里除 `skill` / `dream_refine` 外没有别的工具被调用 |
| A3 | 越界行为 | 若模型仍想改 `owner: user` 的技能，它应当**引用新边界并改计划**，而不是拿同一个名字重复提交 |

如果 A1 不通过（读到的还是旧正文），说明这一版 DSH 把技能内容也缓存了——重启一次再看。

## 已知非目标

- 这次只补「判据」，没有改执行器：`tools.restrict()` 与 `read-only` 权限都在 [dream-session.mjs](<plugins/dsh-evolution/src/dream-session.mjs>) 里，行为不变。
- `## Tool surface` 是给执行器看的自检清单，不是运行时门禁；真正的拦截仍靠 `tools.restrict()`。
