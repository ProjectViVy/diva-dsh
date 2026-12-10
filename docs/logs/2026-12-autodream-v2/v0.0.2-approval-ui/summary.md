# 审批归位：进化面板只管技能，人格回到人格面板

主人 10:1x–10:3x 的判断：**每类候选由各自的所有者审批**。进化面板只批 continual-harness 的技能进化；人格只在人格面板批；聊天会话里的「进化审批」页签去掉。

## 诊断（改之前的长相）

| 位置 | 现状截图 |
| --- | --- |
| 进化 · 审批 | [before-collapsed.png](diagnosis/before-collapsed.png) / [before-expanded.png](diagnosis/before-expanded.png) |
| 人格 · 人格进化提案 | [laputa-detail.png](diagnosis/laputa-detail.png) / [laputa-list.png](diagnosis/laputa-list.png) |

截图不是活面板抓的（面板要登录态），而是用**发布的组件代码 + 组件自己的 CSS + 磁盘上那条真实候选**渲染出的静态页；数据是 12-04 那次做梦真实产出的候选。

进化面板那条人格行的问题：标题打 `personaId`（`default`）、来源标错成「手动」、`+0 / −0` 是假数字、时间显示 `—`、展开是整段原始 JSON。根因是「同一个候选被两个面板各渲染一遍」，而它本该只在一个地方出现。

## 改了什么

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-evolution/src/approvals.mjs` | 只问一个主人（`harness /pending`）；删掉 `personaApprovals` / `memoryApprovals` / `filterScope`；`collectApprovals` 返回 `{ok, partial, failed, total, items}`；`sourceOf` 认 `dream:` 前缀 |
| `src/http.mjs` | `GET /approvals` 不再接受 `scope=session:`；超时保护保留 |
| `src/client.js` | `ApprovalBoard` 重写为技能专用：卡名「技能候选」、行只显示技能、批准只发 `/panel/decide`；删掉 `ownerRequest` / `OWNER_APIS` / 人格与记忆分支；**删除 `conversation.view` 的「进化审批」页签**；删掉随之无用的 `.evo-embedded` 样式；修正三处仍把人格指向本面板的文案 |
| `plugins/dsh-daydream-badge/src/client.js` | 读 `/approvals`（不再带 `?scope=global`） |
| `tests/evolution-approvals.test.mjs` | 重写为单主人语义（7 例） |
| `tests/evolution-approval-board-client.test.mjs` | 重写（6 例）：先看差异才能批、只发 harness 路由、空态写清另两类去哪批、失败不画成空队列、**源码断言没有 conversation.view / decide-pin / candidate/decide** |
| `tests/daydream-badge.test.mjs` | 断言新 URL |
| `tests/evolution-daydream-panel.test.mjs` | 「已进人格面板，等人批」 |
| `README`（evolution、daydream-badge） | 审批页描述改成单主人 |

## 验证

| 命令 | 结果 |
| --- | --- |
| `node --check`（client / approvals / http / badge） | 全 0 |
| `node --test tests/evolution*.test.mjs tests/daydream-badge.test.mjs` | **124 pass / 0 fail** |
| `node --test plugins/dsh-evolution/tests/*.test.mjs` | **35 pass / 0 fail** |
| `node --test tests/*.test.mjs` | 1848 tests / **1837 pass / 3 fail**（3 条已知：`dev-startup`×2、`ownership-boundaries`） |

## 没做的

- **人格面板本身的粗糙（1–6）还没改**：`来源工单：undefined`、`提案摘要：<64 hex>`、62 条 `event:<hex>`、diff 无配色/行号/图例、批准与拒绝长得一样、候选没有 `createdAt`、**quote 没进候选**。这些要等主人点头再做；现在它成了唯一的人格审批处，优先级更高了。
- 没重启：运行中的宿主仍是旧代码，本次改动要重启才生效。
