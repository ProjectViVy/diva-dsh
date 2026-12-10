# 真机验收

需要重启：插件是常驻进程，注册后 `npm run stop && npm start` 才挂载。

## 怎么验

| # | 看什么 | 通过标准 |
| --- | --- | --- |
| A1 | 插件被加载 | 面板「插件」列表里能看到 `dsh-retry-window`；`$DSH_HOME/logs/` 里没有该 bundle 的加载错误 |
| A2 | 上游真的抖动时 | 日志出现 `dsh-retry-window: <provider> (<code>) spent all 5 retries at turn N step M; retrying in 20000ms`，随后是 `re-running the failed request`，会话里该请求多一次尝试 |
| A3 | 取消 | 出现 A2 那条 warn 后立刻按停止：等待在 20 秒内结束，本轮以 `aborted` 收场，不再发请求 |
| A4 | 配错密钥（不可重试码） | `AUTH` 一类错误**不会**触发 20 秒等待，当场失败 |

A2 不出现也不能直接判失败：只有真的连续 6 次失败才会触发。想主动验证可以把 `cordis.patch.yml` 的 `waitMs` 改成更小的值，或临时换一个坏的 `baseURL` 跑一次（改配置属于主人的决定）。

## 已知非目标

- 不改自带重试策略、不改退避节奏：前 5 次仍是 500ms→10s 指数退避。
- 不给「第 6 次以后」设次数上限：上游长期不可用时这一轮会一直开着，每 20 秒一次请求，直到成功或被取消。这是主人「上游不稳定、不要动不动就断」的有意取舍。
- 不写会话日志：延长等待只在 `$DSH_HOME/logs/` 留痕，模型侧看不到。
