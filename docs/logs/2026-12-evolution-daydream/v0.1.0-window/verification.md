# 验证

| 命令 | 结果 |
| --- | --- |
| `node --test plugins/dsh-evolution/tests/*.test.mjs` | **51 项，51 过，0 失败**（白日梦新增 8 项） |
| `node --test tests/daydream-evolution.test.mjs` | 8/8 |
| `npm test`（根仓） | **1842 项，1835 过，7 跳过，0 失败** |
| `node --check` 四个改动源文件 | 全过 |

## 白日梦的 8 个用例

| 用例 | 钉住什么 |
| --- | --- |
| `windowCells keeps only real dialogue…` | 只取人话/助手正文；工具结果**只留首行且判定失败**；ref 用 `event:`+digest；已看过的轮次不再读 |
| `a no-op window costs exactly one model call…` | 1 次调用、不写 frozen、不 stage |
| `a hit is staged once…` | 2 次调用；`expectedDigest` 来自 owner；冻结的 `entryDigest` 与落库一致；**伪造 digest / 伪造 refs / 已用过的请求 / 非 staging scope 全部被拒** |
| `a skill this installation does not own…` | patch 目标不是自有技能 → 拒绝且不调 owner |
| `a change must cite refs from its own window` | 引用窗口外 ref → 拒绝 |
| `the same candidate is not produced twice in a day…` | 同 `skillId`+同 `entryDigest` 24h 内只冻一次 |
| `the daily window cap stops the schedule…` | 日上限生效，且**在花钱之前**就跳过 |
| `the schedule waits for signal, lets recap run first…` | 首个 `turn/end` 只建基线；信号不足不起；等 20 秒；起窗口后用户发言撤掉下一个待发窗口 |

## 未被测试覆盖

- 真机一次窗口（需重启，见 acceptance）。
- `ctx.llm` 的真实流式分块（测试里是打桩的 `stream`）。
- 与 recap 的真实错开（两个插件同进程、各自 effect，测试只验证了 20 秒延迟这一半）。
