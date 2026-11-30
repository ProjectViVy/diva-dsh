# 验收清单 — DV-MEM-006

重启 3082 后逐项打勾。

## A. 工具清单

- [ ] **A1** `npm run stop && npm start`
- [ ] **A2** 用 Inspect 核对模型侧工具清单只剩 4 个记忆工具：
  ```
  memory_search / memory_browse / memory_fact / memory_diary
  ```
  （`cordis_inspect_query` → `Tool.listTools`，或直接问模型「你现在有哪些记忆工具」）
- [ ] **A3** 老名字**不在**清单里：`memory_recall`、`knowledge_add`、`memory_taxonomy`、
  `memory_check_duplicate`、`memory_diary_read` 等

## B. 分派真的能用

- [ ] **B1** 让模型记录一条事实（应走 `memory_fact action:"add"`），确认返回带 `#id, r1`
- [ ] **B2** 紧接着让它**读回来**（应走 `memory_fact action:"query"`）——
  这是本轮重点修复的「只写不读」问题
- [ ] **B3** 让它查一次库状态（应走 `memory_browse action:"status"`），确认有总量与后端信息
- [ ] **B4** 故意传错误 action（例如让它用 `memory_recall`），确认得到
  `INVALID_ARGS ... unknown action "memory_recall"` 并列出候选，而不是静默成功

## C. 提示词一致性

- [ ] **C1** 系统提示里的记忆段落说的是 4 个工具 + action
  （旧版会逐字列 `memory_recall, memory_graph, knowledge_query, ...`）
  ```sh
  grep -rn "memory_recall\|knowledge_query" plugins/dsh-mempalace/src/index.mjs
  ```
  期望：无输出

## D. 面板不受影响

- [ ] **D1** 左栏「记忆宫殿」面板照常打开，概览/记忆/搜索/知识图谱/宫殿图/日记/设置各页可用
  （面板走 HTTP，不依赖工具名）

## 回滚

```sh
git checkout -- plugins/dsh-mempalace tests/mempalace.test.mjs tests/mempalace-knowledge.test.mjs
```

或从备份恢复：`/tmp/tools.mjs.bak-dv-mem-006`
