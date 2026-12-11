# 验证记录

| 样本 | 版本 | Any@5 | All@5 | Precision@5 |
| --- | --- | ---: | ---: | ---: |
| 86 道开发题 | pi-mempalace | 82/86 | 78/86 | 28.84% |
| 86 道开发题 | Diva 旧搜索 | 78/86 | 63/86 | 24.19% |
| 86 道开发题 | Diva 主动搜索 | 83/86 | 78/86 | 29.07% |
| 30 道留出题 | pi-mempalace | 30/30 | 28/30 | 29.33% |
| 30 道留出题 | Diva 旧搜索 | 27/30 | 22/30 | 24.00% |
| 30 道留出题 | Diva 主动搜索 | 30/30 | 28/30 | 30.00% |

回放对保存的索引副本调用实际 `MemoryStore.search`。敏感过滤启用和关闭时，两组的指标一致。逐题结果在 `.artifacts/eval/active-search-replay-Ovns4J/`，复跑入口在 `.artifacts/eval/replay-active-search.mjs`。

- 主动搜索回归先失败、实现后通过。LongMemEval 单独执行 5/5 通过。隔离 Harness 的本地 smoke 通过，其中包含 ActMem 归档出箱和实际 Agent 工具调用。
- 首轮 MemPalace 和 LongMemEval 联跑报告 34 项失败。用插件 HEAD 的搜索代码对照，同一批失败也出现，包含 Windows 清理 SQLite 临时目录的 EPERM、主题规范化和备份路径断言。最终联跑仍有失败，包含同期改动删除了 `src/recall/render.mjs` 后旧测试的导入错误。日志位于 `.artifacts/eval/active-search-final-focused.log`。
- MemPalace 审计在提取面板 CSS 时中止，搜索相关检查此前通过。同期房间目录改动使预览检查报红，旧代码也在 CSS 提取处中止。
- 根仓 `npm test` 一直未输出汇总，随后用单测超时和强制退出参数复跑，得到 1,997 通过、125 失败、62 取消、8 跳过。失败包含 ActMem Recap 缺少 `src/temp.mjs` 及组件路径和权限错误。日志位于 `.artifacts/eval/active-search-npm-bounded.log`。
- 第一版首批 10 题均已评分，答对 4 题，旧版同批答对 8 题。拒答题两版 1/1。四道退步题的正确片段在实际 Agent 查询的向量 Top‑20 中，工具仅给出同来源另一段。第一版在第二批停止，证据在 `.artifacts/eval/pilot100-active-search-7892/`。
- 同来源片段补齐后，重放四道题的真实工具调用，正确片段全部出现在工具正文。核对脚本为 `.artifacts/eval/locate-missing-search-excerpts.mjs`。
- 修正版使用原 100 道题、OpenDesign 和本机 7892 代理复跑。十批均完成且退出码为 0。共 100/100 题已评分，81 道正确，96 道由工具返回至少一个标注来源会话，0 道关键词回退和 0 道运行失败。双方均可评分的 98 题中，旧版 68/98，修正版 79/98，16 道由错变对，5 道由对变错。
- 拒答全样本为 13/14。同题可评分的 13 道拒答题中，旧版 13/13，修正版 12/13。完整分项和交集见 `.artifacts/eval/pilot100-active-search-excerpts-7892/report.md` 和同目录的 `paired-core.json`。
- 正式宿主启动尚待验收。工作树中有同期 ActMem、归档元数据和工具描述改动。配对分数表示两次运行的差异，单独验证排序影响时应采用固定源码。
- 19 道错题的会话与片段证据见 [错因复核](failure-analysis.md)。
