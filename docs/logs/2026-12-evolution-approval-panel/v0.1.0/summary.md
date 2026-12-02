# v0.1.0 进化审批面板

> 2026-12-02。主人：「对话顶部、编队右侧加一个进化审批」「人格面板全局，编队右侧单会话」。
> 设计：[evolution-approval-panel.md](../../../evolution-approval-panel.md) §10 为实现落点。

## 做了什么

一个**只读聚合 + 两个挂载点**：

| 层 | 内容 |
| --- | --- |
| 聚合 | `approvals.mjs`：3 个 owner 并行取、单源 2 秒超时、`partial` 降级；统一成 `{id,kind,source,target,summary,diff,evidence,digest,requestId,stagedAt,stale,status,supersededBy}` |
| 路由 | `GET /dsh-evolution/api/approvals?scope=global\\|session:<id>`；整体失败也回 200 + 空列表 |
| 挂载 | 进化面板「进化审批」页（全局） + `conversation.view` 槽位 `id:'evolution-approvals'`、`order:40`（编队右侧，单会话） |
| owner 只读口 | harness 组件通道 `/pending`；laputa 内部通道 `/candidates`；**memory 不用改**（`GET /actmem/proposals` 本就在组件通道上） |

**写路径零改动**：批准/拒绝仍打各自 owner 的路由，`expectedBundleDigest` / `candidateDigest` 原样回传。

## 四个决定

1. **作用域按证据归属**：技能看 `evidenceRefs[].sessionId`，记忆看 `session:` 锚；**人格不参与会话过滤**——Laputa 只存 `evidenceIds`，没有 sessionId，强行归属就是造假。会话页底部显示「全局还有 M 条」。
2. **取代发生在聚合层**：owner 没有 supersede 状态，硬加要改状态机与回放；基线冲突已经保证旧候选批准时失败。UI 如实写「若仍批准，发布时会因基线变化被拒」。
3. **未展开不显示批准按钮**：批准按钮只在材料展开后出现，避免盲批。
4. **部分失败只说一句**：某源挂了显示「部分来源暂时取不到：laputa」，其余条目照常可处理——沿用 Evolution 自己的「一个域不能拖垮另一个域」。

## 影响

- 待批事项从两个二级页收到一处，会话页也能看到与自己相关的那几条。
- 没有新增任何自动发布路径；人格仍只能在人格面板批（会话页里只读）。

## 未做 / 未验证

- 记忆提案没有 TOCTOU 摘要（`pending-pins` 只有 `recordId`），A3 对它不成立——已在设计文档记为剩余缺口。
- `/approvals` 没有 HTTP 级测试；逻辑都在纯函数里，路由 12 行。
- 真机观感、徽标位置未看。
