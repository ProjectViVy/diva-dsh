# DV-MEM-010 摘要回卡 + facts 分区：把 recap 三份产物各归其位

- 状态：代码与测试完成；**需重启 3082 载入新代码**
- 日期：2026-12-02
- owner：lead
- Scope：`plugins/memory/src/card-engine.mjs`、`plugins/dsh-actmem-recap/{src/index.mjs,README.md,cordis.patch.yml}`、`tests/{memory-card-briefs,actmem-recap,assistant-scheduler}.test.mjs`、`TODOLIST.md`、本日志目录
- 来源：主人 2026-12-02「让摘要重新进卡退役重新进宫吧。因为实际上这已经长期管用了，实测好用」＋对 facts 给出 A（独立模块）/ B（直接进卡）两案

## 先说清上一轮错在哪

11-30 的决策 **D-a** 把摘要移出卡，理由是容量：

```
单条摘要 ≈236 字 × recent 8 个位 = 1888 字 / 预算 2200 字 → 只剩 312 字
```

这个算式本身没错，**错在它默认摘要必须独占 recent**，以及配套那句「摘要仍完整写进
`recaps.jsonl` 与 MemPalace 归档」。

后者从未成立：记忆宫殿是**只读归档**，`POST /memories` 从 11-08 导入起就不存在，正文只能由
ActMem 经内部接口写。摘要进宫殿的唯一通道是「**先进卡 → 变模糊 → 退役 → archive-out 投递**」。
摘要既然不进卡，就永远不退役，也就永远进不了宫。

于是从 11-30 到 12-02，新生成的摘要只存在于 `recaps.jsonl`——写下来了，但没有任何读取路径
（`/recap` 只有 `last`）。**老摘要之所以还在宫殿里，是因为它们在 D-a 之前就进了卡**，
用旧机制兜住了新机制的窟窿，所以三天没人发现。

## 决策

| 项 | 决定 | 依据 |
| --- | --- | --- |
| 摘要 | `card.writeSummaries` 默认改回 `true` | 退役进宫「实测长期管用」 |
| 摘要渲染 | 独立 section「最近的归队简报」，限 **3** 条，priority 32 | 不与 facts 抢 `recent` 名额 |
| facts | 仍在 `recent`，名额 **8 → 10** | 一次 4–5 条，8 位两轮就满 |
| facts 是否独立模块 | **否** | temp 式账本无衰减/退役/归档 → 会重现「写进去没人读得到」 |
| 是否第二张卡 | **否** | 双份维护 + 双份预算；衰减差异已由 `importance`（45 / 60+）覆盖 |

## 改了什么

1. **`card-engine.mjs`**
   - 新增 `isRecapBrief()`：`tags` 含 `recap` 且不含 `fact`、未退役、未模糊 → 简报
   - `sectionize()` 在 `recent` 入队前先分流简报，并**不受 `recentDays` 限制**
   - `renderMemoryCard()` 的 `limits` 加 `briefs`（full 9999 / bili 1 / qq 3），qq 的 `recent` 8→10
   - `calls` 在 `recent` 之后插入「最近的归队简报」，priority 32（预算裁剪时先掉 facts 行）
2. **`dsh-actmem-recap`**
   - `writeSummaries: false → true`，注释块重写为「为什么归档只有退役这一条路」
   - README：D-a 那段改成现在的分工表；「还没做的」里「不写 mempalace」改为准确表述
   - `cordis.patch.yml` 注释同步
3. **修掉三处错误表述**：源码注释、README、TODOLIST 的 DV-MEM-008 条目（加更正指针，不重写历史日志）
4. **测试**：新增 `tests/memory-card-briefs.test.mjs`（7 例）；`actmem-recap.test.mjs` 两条用例去掉显式
   `writeSummaries: true`，改成验默认值
5. **顺带修一个与本任务无关的日期腐坏**：`tests/assistant-scheduler.test.mjs` 的
   `upsertBody()` 写死 `at: '2026-12-01T01:00:00.000Z'`，过零点后「at 必须在未来」的校验
   必然 400，套件每天都会红。改为按当前时间推一天（见 verification）。

## 未做

- 不改衰减阶梯、退役条件、归档契约
- 不建第二张卡 / facts 独立模块 / 第二个记忆写入口
- 不加 `/recap list`（本轮只修「写进去没人读」，读取出口另立条目）
- 不重写 `docs/logs/` 历史

## 下一步

重启 3082 → 按 `acceptance.md` 过 A1–A5。
