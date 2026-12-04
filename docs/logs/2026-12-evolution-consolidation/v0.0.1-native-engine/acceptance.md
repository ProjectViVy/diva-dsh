# 验收（C1，重启后由主人执行）

前置：`npm run stop && npm start`（重启由主人执行），刷新面板。

## G1 — 第一次真正产出

| # | 步骤 | 期望 |
| --- | --- | --- |
| G1.1 | **新开一个空白会话**（不要用长会话，材料太杂） | — |
| G1.2 | 在会话里做一次真实小活（比如让模型改一个文件、跑一次测试） | 产生若干轮对话与工具调用 |
| G1.3 | 说「精炼一下这次会话」，或直接 `/refine` | 返回 `status/scope/refinement/applied/rejected/summary`，不报 `invalid-request` |
| G1.4 | 若产出 skill 编辑 | 结果里出现 `human-approval-required` 与 candidateId；面板「待批」能看到该候选，且带会话归因 |
| G1.5 | 在面板批准它 | skill 变 live（`harness/skill-owner/owner-state.json` 出现该 skillId，版本 +1） |

## G2 — 落盘与生效

| # | 检查 | 期望 |
| --- | --- | --- |
| G2.1 | `.artifacts/dsh-home/harness/sessions/<sessionKey>/harness_state.json` | 出现（会话本地 store） |
| G2.2 | 同目录 `refinements.jsonl` | 有提交记录 |
| G2.3 | 该轮 token | `cacheReadTokens > 0`（Route A 吃到缓存）；若为 0，记录日志里的 `harness refine planning route:` 行 |
| G2.4 | 同一会话下一轮 | 上下文出现 `[harness digest]` 块；问模型「你刚学到了什么」能答出来 |

## G3 — 自动 gate（可选，稍后验证）

把 `cordis.patch.yml` 的 `turnInterval` 临时改成 `2`，重启，在一个会话里连续跑 2 轮以上：

- 期望 `reviews.jsonl` 出现一条判定记录；
- 期望没有重复触发（20 分钟冷却）。

## 失败时的处置

| 现象 | 先看什么 |
| --- | --- |
| `invalid-request` / `invalid-proposal` | 结果里的 message；对应 `coordinator.ts` 的 staging 分支 |
| `planning-failed: complete is not a function` | `index.ts` 里 `completeFor` 的写法（应为 `agent => completeViaAgent(...)`） |
| 候选被拒 `Existing filesystem skill must be…` | 目标 skill 不是 harness 拥有的，换一个新建 id |
| 完全没有反应 | 日志 `harness refine planning route` 是否出现；`autoRefine.enabled` 是否为 true |

回退：`coordinator: dream` + 重启（C3 之前该桥仍然存在）。
