# 验证记录 — DV-MEM-006

## 1. 合并前后对比

```
合并前: 14 个工具，约 1861 tokens
合并后:  4 个工具，约 1276 tokens
净省:               585 tokens
```

token 估算口径：`JSON.stringify({name, description, parameters})` 字符数按
ASCII/3.6 + CJK/1.05 折算（本仓工具描述几乎全为 ASCII，误差小）。

## 2. 工具清单（运行时实测，`createTools({})`）

```
memory_search  [search|recall]
memory_browse  [status|taxonomy|rooms|graph|tunnel|duplicate]
memory_fact    [add|query|invalidate|timeline|status]
memory_diary   (无 action)
```

## 3. 测试改动

### 改的断言（不是放宽，是跟着契约走）

| 文件 | 改动 |
| --- | --- |
| `tests/mempalace.test.mjs:214` | `name: 'memory_diary_read'` → `name: 'memory_diary'` |
| `tests/mempalace.test.mjs:233` | 14 个名字的 deepEqual → 4 个 |
| `tests/mempalace.test.mjs:251` | `execute({}, {})` 仍须报错（`action` 变必填）；补 `action:'nope'` 与缺 `query` 两条 |
| `tests/mempalace-knowledge.test.mjs:226` | `knowledge_add/knowledge_invalidate` → `memory_fact` + `action` |

### 新增（3 条）

1. `memory_browse dispatches every action to its own service call`
   —— 逐 action 断言调用序列。**写这条时抓到我自己的一个想当然**：`status`
   内部也会调 `palace()` 统计隧道数，所以 `palace` 在序列里出现两次；断言据此修正。
2. `memory_fact dispatches every action and never swallows an unknown one`
   —— 五个 action 全部分派；`action:'delete'` 必须报错且列出候选；
   老名字 `memory_recall` 当作 action 传入也必须报错。
3. `the merged surface keeps every capability the retired tools had`
   —— **按能力名**核对（而非按工具名），确保 12 项能力一个都没丢；同时断言
   12 个老工具名不再作为工具出现。

## 4. 结果

```
npm test
tests 1781 ｜ pass 1774 ｜ fail 0 ｜ skipped 7
```

对照：
- 本次开工前（阶段 A 完成时）：1778 / 1771 / 0 / 7
- 本轮：**+3 用例，0 回归**

单文件：
- `tests/mempalace.test.mjs` 27/27
- `tests/mempalace-knowledge.test.mjs` 14/14
- `tests/mempalace-retire.test.mjs` / `mempalace-recall` / `mempalace-archive` 全过

## 5. 容易漏的一处

`plugins/dsh-mempalace/src/index.mjs` 的 `POLICY` 常量为系统提示文本，
旧版逐字列出了 `memory_recall, memory_status, memory_graph, memory_tunnel,
knowledge_query, knowledge_status, knowledge_timeline, memory_list_rooms,
memory_taxonomy, memory_diary_read`。

改名后若不同步，模型会被提示词教去调一批**已经不存在的工具**——这类不一致
不报错、只表现为「工具调用失败」或「模型不调记忆」，很难从日志看出来。
已同步改写为 4 个工具 + 各自 action。

## 6. 未验证

- **3082 真机**：需重启后确认模型侧工具清单变成 4 个。
  可用 `cordis_inspect_query` 的 `Tool.listTools` 核对。
- 合并后模型是否真的更少「挑错工具」：需要几轮真实使用观察。
  若发现模型仍然只调 `memory_fact add` 不调 `query`，说明描述还需加强，
  这是可测量的下一步指标。
