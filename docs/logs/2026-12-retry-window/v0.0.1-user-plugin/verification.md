# 验证

## 命令与结果

| 命令 | 结果 |
| --- | --- |
| `node user-plugins/dsh-retry-window/test.mjs` | **9 / 9 过**（见下） |
| `npm run setup:user-plugins -- --check` | 结构检查 **就绪**；报 `dsh-retry-window: 未注册 —— npm run stop && npm run setup:user-plugins`（`--check` 的预期退出码 1） |

自检覆盖的 9 条：

| 场景 | 期望 | 结果 |
| --- | --- | --- |
| 没有 resolved provider 策略 | 交回宿主，不等待 | 过 |
| `mode: always` | 交回宿主（本来就无限重试） | 过 |
| 失败码 `AUTH`（不可重试） | 交回宿主 | 过 |
| `maxRetries: 0`（provider 关掉重试） | 交回宿主 | 过 |
| 已记重试 0 / 1 / 4 次（预算 5） | 交回宿主 | 过 |
| 已记重试 5 次 | 等 `waitMs` 后返回 `{kind:'retry'}`，warn 一次、info 一次 | 过（实测等待 ≥25ms，配置 30ms） |
| 等待中 turn 被取消 | 返回 `undefined`、不重跑、立即返回 | 过（5s 等待在 20ms 取消后立即结束） |
| 传入已取消的 signal | 不进入等待 | 过 |
| `waitMs` 为 0 / 负数 / NaN / Infinity / 字符串 | 加载时抛错 | 过 |

## 源码级证据（为什么相信它在真机上会命中）

| 假设 | 证据 |
| --- | --- |
| 事件是 waterfall，监听从 payload 拿 turn/step/provider/failure/retryPolicy/signal | [runtime-types.ts:390](<deepseek-harness/packages/core/agent/src/runtime-types.ts:390>) |
| 返回 `{kind:'retry'}` 会让循环 `continue` 重跑同一 step | [agent.ts:554-569](<deepseek-harness/packages/core/agent-loop/src/agent.ts:554>) |
| `llm/retry` 事件带 turn/step/provider/retry，且等待前就已落盘 | [llm-retry/src/index.ts:160-185](<deepseek-harness/packages/llm/llm-retry/src/index.ts:160>) |
| 预算用尽后执行器把决定交给下游 | [llm-retry/src/index.ts:220](<deepseek-harness/packages/llm/llm-retry/src/index.ts:220>)、[212-214](<deepseek-harness/packages/llm/llm-retry/src/index.ts:212>) |
| 取消会在 waterfall 之后立刻生效（`signal.throwIfAborted()`） | [agent.ts:565](<deepseek-harness/packages/core/agent-loop/src/agent.ts:565>) |
| 默认策略就是 5 次、本 profile 未覆盖 | [retry-policy.ts:21](<deepseek-harness/packages/llm/llm/src/retry-policy.ts:21>)；profile patch 无 `retryPolicy` |

## 未被测试覆盖

1. **没有真机跑过「连续 6 次失败」**。要造这个场景得让上游真的挂掉或指向坏 baseURL，会动主人的配置，本轮不做。注册后第一次真实上游抖动时，用日志验证。
2. **没有执行注册**。`setup:user-plugins` 要求面板停止，而重启由主人执行（见 `TODOLIST` 的约定），所以本轮只到「结构就绪、未注册」。
3. 极端情况：从中断会话/session fork 继承来的历史里若已有同 turn/step/provider 的 `llm/retry`，计数会偏高，可能提前进入 20 秒窗口。只影响「第几次开始慢」，不影响正确性。
4. `assistant/attempt` 每次失败都会追加一条；长时间挂起时会话事件会持续增长。这是宿主既有行为（自带 5 次重试也这样），本轮未改。
