# 真机验收

一次重启后验两件事：0.2.0 的自动「继续」，以及预算是不是 10。

| # | 看什么 | 通过标准 |
| --- | --- | --- |
| A1 | 预算生效 | 上游连续失败时，会话里 `llm/retry` 事件的 `retry` 能到 10（不是停在 5） |
| A2 | 插件判据跟着走 | 日志出现 `dsh-retry-window: opendesign (...) spent all 10 retries at turn N step M; queueing an automatic "继续" in 20000ms` |
| A3 | 时间量级 | 从第一次失败到「继续」约 85 秒（10 次退避 ≈65 秒 + 等待 20 秒） |
| A4 | 取消 | 等待期间按停止：不出现 `queued an automatic "继续"`，也不会冒出那条消息 |

A1/A2 不出现不算失败：只有真的连续 11 次失败（首请求 + 10 次重试）才触发。想主动验证可以把
`waitMs` 调小、或临时把 `baseURL` 指向一个会失败的地址（改配置属于主人的决定，改完记得改回）。

## 已知非目标

- 不改退避节奏（仍是 500ms→10s 指数 + 10% 抖动），也不把「继续」做得更频繁。
- 10 次预算属于 provider，对 `opendesign` 下的所有模型（deepseek-v4.1-flash、qwen4-max）一致生效。
