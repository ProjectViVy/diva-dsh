# DV-MEM-008 recap 契约加 facts[]：卡装事实，不装流水账

- 状态：代码、测试完成；需重启 3082 载入新代码
- 日期：2026-11-30
- Scope：`plugins/dsh-actmem-recap/src/{parse.mjs,prompt.mjs,index.mjs,remember.mjs}`、`plugins/dsh-actmem-recap/{cordis.patch.yml,README.md}`、`tests/{actmem-recap-facts,actmem-recap}.test.mjs`
- 来源：主人 2026-11-30「你说 recap 带一个 facts，啥意思」（追问后认可）

## 先说那个容量矛盾

实测：

```
单条 recap 摘要 ≈ 236 字
recent 板块 = 8 个位
8 × 236 = 1888 字 ／ 注入预算 2200 字 → 只剩 312 字
```

**摘要与事实都进卡，fact 就没有位置。** 现场卡里 58 条 recap 把「最近记得的」
全部占满，就是这个状态。

所以采纳 **D-a**：**摘要不再进卡**，卡只收 facts。

- 摘要仍完整写 `recaps.jsonl` 与 MemPalace 归档
- `/recap last` 照旧可看
- 想恢复旧行为：`card.writeSummaries: true`

## 契约

```jsonc
{"summary": "...", "next_action": "...",
 "facts": [{"text": "...", "importance": 60, "source_turn": 3}]}
```

`parse.mjs` 新增导出：`DEFAULT_MAX_FACTS = 5`、`FACT_MAX_CHARS = 200`、
`FACT_DEFAULT_IMPORTANCE = 60`、`normalizeFact()`。

## 防编造：`source_turn` 是主闸门

**给不出「这条来自第几轮用户原话」的 fact 直接丢弃。**

理由：模型最擅长把「他可能想要 X」写成「他要求 X」。而能不能指出出处，是
「观察到」与「推测出来」之间最便宜的分界线。这和 DV-MEM-003 的溯源锚点是同一条
思路的两端 —— 一条管**写到哪个会话**，一条管**来自哪一轮**。

提示词里也写死了：

> 只写用户**明说或确认过**的事。推测、建议、你自己的判断，一律不写。
> 每条必须给 source_turn：它是从第几轮用户原话里来的。**给不出轮次就不要写这条。**

并明确「进度不属于 facts」：

> 不要写"本轮做了什么""做到第几步""测试过了没有"这类进度——那些属于 summary。

## 宽容原则

`facts` 全程**坏一条丢一条，绝不让整份简报失败**。

理由：一份丢了 facts 的简报仍然有用；一份因为 facts 格式错误整份作废的简报，
等于这一轮对话没人接手。实测覆盖：`facts` 缺失/非数组/坏条目/超长/超量，
全部降级而不抛错。

## 已做

1. `parse.mjs`：`facts` 进 `ALLOWED_KEYS`；`normalizeFact()` 校验 text / importance / source_turn
2. `prompt.mjs`：输出契约加 `facts`，并新增一整段防编造说明
3. `remember.mjs`：新增 `rememberFacts()` 与 `factTitle()`，逐条写卡并带 `session:` 锚点
4. `index.mjs`：`run()` 里 facts 逐条进卡；`writeSummaries=false` 时摘要跳过写卡
5. 配置：`card.writeSummaries` / `maxFacts` / `factImportance`，含校验
6. 文档：README 与 `cordis.patch.yml` 说明新行为与容量理由

## 验证

```
npm test
tests 1828 ｜ pass 1821 ｜ fail 0 ｜ skipped 7
```

对照上一轮（DV-MEM-003）：1816 / 1809 / 0 / 7 → **+12 用例，0 回归**

`tests/actmem-recap-facts.test.mjs` **12/12**，其中两条是**真组件 IPC + 真记忆服务**
的端到端：
- 两条 fact → 两条独立卡片记录，各自带 `session:<id>`、`tags:['fact','recap']`、轮次标题
- 重复写同一 fact → 不重复入卡（`skipped`，不算失败）

## 改到的旧测试（都是预期内的契约变更）

| 测试 | 原因 | 处理 |
| --- | --- | --- |
| `parseRecap` 返回形状 | 多了 `facts` 字段 | 断言补 `facts: []` |
| `a recap lands in the decaying card…` | 摘要默认不进卡了 | 显式 `writeSummaries: true`，保住这条路径的覆盖 |
| `an unreachable memory component…` | 同上（它测的是写卡失败降级） | 同上 |
| `normalizeCardConfig` 夹具 | 缺新字段会报错 | 补 `writeSummaries` / `maxFacts` / `factImportance` |

**注意**：前两条不是「放宽断言」，而是把那两条测试原本要验证的东西**显式保留**下来
（它们验的是摘要写卡路径，那条路径仍存在，只是不再默认走）。

## 未验证

- 3082 真机：重启后没有新 recap，所以还没有真实 facts 进卡
- 模型实际会不会滥用 `source_turn`（写个轮次但不真的来自那轮）—— 提示词拦不住时
  只能靠事后抽查；这是本设计**已知的剩余风险**
- 卡上「最近记得的」在 summary 退出后会空出来多少，需要真实跑几天才知道

## 下一步

- 重启验证
- 观察：卡是否真的变成「事实卡」而不是变成空卡
