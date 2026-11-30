# DV-MEM-006 记忆工具合并：14 → 4（action 分派）

- 状态：代码与测试完成，**需重启 3082 载入新代码**
- 日期：2026-11-30
- Scope：`plugins/dsh-mempalace/src/{tools.mjs,index.mjs}`、`plugins/dsh-mempalace/README.md`、`tests/{mempalace,mempalace-knowledge}.test.mjs`
- 前置：DV-MEM-005（已验收，`scope:'local'` 已生效）

## 为什么合并

不是省 token，是消歧义。实测 58 个会话 14571 次工具调用：

| 工具 | 调用次数 |
| --- | --- |
| `knowledge_add` | 57 |
| `memory_search` | 14 |
| `memory_recall` / `memory_status` / `knowledge_invalidate` | 各 6 |
| `knowledge_timeline` | 4 |
| `memory_graph` / `memory_list_rooms` / `memory_diary_read` | 各 2 |
| `memory_taxonomy` | 1 |
| `memory_tunnel` / `memory_check_duplicate` / **`knowledge_query`** | **各 0** |

两个信号：
1. 记忆工具只占总调用的 **0.7%**，58 个会话里 15 个用过；
2. **`knowledge_add` 写了 57 次，对称读回 `knowledge_query` 一次都没用过** ——
   加了事实从不按实体读回来。合并时把它写成 `memory_fact action:"query"` 的
   默认读回路径，并在描述里点明「用它可以重新读回你刚记录的事实」。

## 合并映射

| 新工具 | 合并自 | action |
| --- | --- | --- |
| `memory_search` | `memory_search`, `memory_recall` | `search` / `recall` |
| `memory_browse` | `memory_status`, `memory_taxonomy`, `memory_list_rooms`, `memory_graph`, `memory_tunnel`, `memory_check_duplicate` | `status` / `taxonomy` / `rooms` / `graph` / `tunnel` / `duplicate` |
| `memory_fact` | `knowledge_add`, `knowledge_query`, `knowledge_invalidate`, `knowledge_timeline`, `knowledge_status` | `add` / `query` / `invalidate` / `timeline` / `status` |
| `memory_diary` | `memory_diary_read` | —（无 action，本身只有一件事） |

**注：原计划是 5 个（`memory_duplicate` / `memory_diary` 各自独立），实际做成 4 个**，
把 `duplicate` 并入 `browse`（它同样是「看」这个语义），`diary` 保留独立
（它读的是另一份数据，action 只有一个没有分派价值）。

## 已做

1. `createTools()` 重写为 4 个定义，参数改为 `action` 枚举 + 各 action 相关字段
2. 新增 `requireAction(args, allowed)`：未知 action 报 `INVALID_ARGS` 并列出候选
   （照 `qq-tool-restrict.mjs` 的教训——静默失效是最糟的失败模式）
3. `index.mjs` 的 `POLICY` 系统提示文本同步改名（**这处最容易漏**：它是模型实际
   读到的工具说明，不同步会出现「提示词教模型调一个不存在的工具」）
4. README 工具表按 action 重排，并记录合并理由与数据

## 验证

- `npm test`：**1781 项 1774 过 0 失败 7 跳过**（阶段 A 结束时是 1778/1771，本轮 +3 用例）
- `tests/mempalace.test.mjs` 27/27（新增 3 条分派测试）
- `tests/mempalace-knowledge.test.mjs` 14/14
- schema 成本：**1861 → 1276 tokens**（−585）
- 新增测试覆盖：
  - `browse` 每个 action 真的分派到对应 service 方法（逐个断言调用序列）
  - `fact` 每个 action 同样，且未知 action 必须报错
  - 老工具名作为 action 传入必须报错
  - 老 14 个工具的**能力一个都没丢**（按能力名核对，不是按工具名）

## 未验证 / 遗留

- 3082 真机：需重启后确认模型看到的是 4 个工具
- 本仓库内有 3 处文档仍使用旧工具名（历史记录，未改）：
  - `docs/architecture.md:316`（2026-11-04 的历史落地记录，属历史事实，不回改）
  - `docs/research/*.md`（调研报告，引用当时的工具名）
  - `docs/superpowers/plans/**`（已完成的计划档，不回改）
- 面板（`client.js`）不引用工具名，无需改

## 下一步

阶段 C：记忆卡工具（`memory_card_recall` / `remember` / `forget` 常驻 3 个 +
维护类按 `when` 条件准入）。需要先定 `when` 判据（`agentPreset` 白名单）。
