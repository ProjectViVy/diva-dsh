# 评测变体

对历史计数、汇总、比较和日期间隔问题，实验提示让 Agent 识别所需事实。发现缺口时，优先使用已有证据支持的实体、动作或日期改写查询。提示把 `memory_search` 调用限制在四次，日志记录实际调用次数。最终答题仍沿用原有的证据不足处理。

工作台通过 `node scripts/eval/longmemeval.mjs run --suite pilot --variant core --followup-search --dataset <题集>` 开启实验，沿用上一版 `memory_search` 和同源补读。备选是新增一个拆题重排工具。前一轮用原索引重放 Pi 查询已经找回三道错题的缺失证据，因此先测更小的提示改动。

全量结算后，`--followup-search` 仍由评测命令显式开启。正式宿主的验收待单独完成。
