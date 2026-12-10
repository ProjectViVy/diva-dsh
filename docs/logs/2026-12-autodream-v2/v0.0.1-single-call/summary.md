# AutoDream v2：触发照旧，执行换成一次纯 LLM 调用

设计正家：[docs/dream.md](../../../dream.md)。本文件只记这一版做了什么、怎么验的、还有什么没验。

## 需求（主人 08:4x–09:0x）

1. 回到老 AutoDream，但**只做人格提案**——它是老链路的单轮 LLM 简化版。
2. **触发时间点不变**。
3. 触发之后逻辑全换：只收集用户对话记录，不含任何工具；上下文只带人格信息；**模仿人类做梦**。
4. 遵循多快好省，尽可能简单。
5. 这条链必须**独立保留**，不并入 continual-harness（上一次我做错过，已全部回退）。
6. 产出只生成提案，批准必须人手动。

## 做了什么

| 部分 | 落点 |
| --- | --- |
| 触发 + gate + 证据 + 一次调用 + 校验 + 落候选 + 账本 | `plugins/dsh-evolution/src/dream.mjs`（约 470 行） |
| 提示词默认值、文件、版本、占位符校验 | `plugins/dsh-evolution/src/dream-prompt.mjs`（约 240 行） |
| 接线（`inject` 3→6、服务、调度） | `src/index.mjs` |
| 四条路由 `/dream`、`/dream/run`、`/dream/config`、`/dream/prompt` | `src/http.mjs` |
| 「最近的梦」+「做梦提示词」两张卡，页脚改成「旧实现，只读」 | `src/client.js` |
| 恢复 `POST /candidates/stage`；`/candidate/decide` 保持只走面板路由 | `plugins/dsh-laputa/internal.mjs` |
| 四字段白名单（所有者侧不变量） | `plugins/dsh-laputa/src/{domain.ts,candidates.ts}` |

**复用**：旧链的 `startDreamSchedule`（20 行）与 `dreamGate` 判定阶梯、`daydream.mjs` 的 `ask()` 60 行、`_shared/subject.mjs` 的 `resolveSubject`。
**不复用**：launcher / preset 会话 / `dream_refine` 工具 / 冻结快照 / plan 校验 / watcher —— 全部留在 `retired/autodream/`，未改动一字节。

## 三个关键取舍

1. **一次调用，不建会话。** 备选是解冻 62 KB 的旧执行器只改提示词；否决理由：那套依赖会话实例活着，resume 必丢工具（DV-EVO-007），而且换提示词等于留下 95% 无用代码。
2. **一次梦一条提案。** 批准是人做的，12 小时一次给四条只是噪声。
3. **游标按会话记 `seq`，不记已消费消息 id。** 旧账本用 `consumed: string[]`，几万条消息就成了 62 MB；按会话记一个数字，O(会话数) 且天然有界。

## 有意不做

- 不发助手回答与任何工具痕迹（主人明确要求）。
- 不做自动批准、超时应用、stage 失败回落直写。
- 不复用旧 `manifest.json` 的写路径（只读归档）。
- 不做跨会话「同一模式见两次」台账：一次梦读 6 个会话/300 条，重复性在窗口内判定。
- 不改「白日梦」tab 原有四张卡的语义。
