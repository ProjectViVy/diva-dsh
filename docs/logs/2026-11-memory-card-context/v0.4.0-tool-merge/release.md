# 发布记录 — DV-MEM-006

## 破坏性变更

**12 个工具名消失**（合并进 4 个带 `action` 的工具）：

| 消失 | 替代 |
| --- | --- |
| `memory_recall` | `memory_search action:"recall"` |
| `memory_status` | `memory_browse action:"status"` |
| `memory_taxonomy` | `memory_browse action:"taxonomy"` |
| `memory_list_rooms` | `memory_browse action:"rooms"` |
| `memory_graph` | `memory_browse action:"graph"` |
| `memory_tunnel` | `memory_browse action:"tunnel"` |
| `memory_check_duplicate` | `memory_browse action:"duplicate"` |
| `knowledge_add` | `memory_fact action:"add"` |
| `knowledge_query` | `memory_fact action:"query"` |
| `knowledge_invalidate` | `memory_fact action:"invalidate"` |
| `knowledge_timeline` | `memory_fact action:"timeline"` |
| `knowledge_status` | `memory_fact action:"status"` |
| `memory_diary_read` | `memory_diary`（无 action） |

**影响面**：
- 模型侧：旧名字不再出现，提示词已同步
- HTTP 路由：**不受影响**（面板与内部 API 未改动）
- 面板 `client.js`：不引用工具名，**不受影响**
- 本仓历史文档中的旧名字保留（历史事实，不回改）

## 未改变

- 所有 service 层方法名与签名（`addTriple` / `queryEntity` / `invalidateFact` 等）
- 返回值结构 `{ text, data }`
- 只读/写入边界：记忆读取仍全部只读，知识图谱写仍显式
- 未碰 DSH 上游与 SurfCore 子模块

## 未提交

按仓库纪律，等主人说提交才提交。
