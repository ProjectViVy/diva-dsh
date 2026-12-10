# 白日梦修复：`llm` 未定义、失败不可见、`minTurns` 是死条件

## 现象

2026-12-03 05:25，主人问「白日梦功能：是否可以跑？跑过了没？为啥我看 ui 上面一次都没有跑起来？」

核查结果：**从未跑过一次窗口**。

| 证据 | 状态 |
| --- | --- |
| `$DSH_HOME/evolution/daydream/` | 目录不存在，journal 从未写盘 |
| 03:35 重启的启动日志（`.artifacts/vivy-dsh-superagent-local-20261202-193501-21736.log`） | 全文搜 `daydream` 零命中 |
| 面板「进化 → 白日梦」 | 今日 0 / 60，最近窗口「还没有窗口」 |

## 根因（三层叠加）

1. **模型服务取错**：`plugins/dsh-evolution/src/daydream.mjs:168` 的 `ask()` 直接调用裸 `llm.stream(...)`，
   全文件没有 `llm` 的定义或 import。用探针绕过测试桩走真实路径，实测：

   ```text
   THREW: ReferenceError | llm is not defined
   ```

2. **失败不留痕**：`startDaydreamSchedule` 的 `.catch` 只 `logger.warn(...)`，不写 journal；
   而面板读的是 journal。「从未触发 / 跳过 / 失败」在 UI 上完全同形，所以连失败都看不见。

3. **`minTurns` 永不成立**：`user/message` 分支每轮把 `counter.turns` 清零，`turn/end` 每次只 `+1`，
   所以每轮结束时 `turns` 恒为 1，`settings.minTurns`（默认 3）永远不满足。
   设计文档 §4 写的是「累计用户轮 ≥ 3」，实现与设计不符；唯一实际入口变成「单轮 ≥10 次工具调用」。

测试为什么没拦住：`daydream.test.mjs` 所有 `runWindow` 用例都注入了 `ask` 桩；fixture 里的 `ctx.llm`
从未被代码读取。真实 `ask()` 一次都没有被测过。

## 修复（v0.0.1）

| 位置 | 改动 |
| --- | --- |
| `daydream.mjs` `ask()` | 改为 `ctx.get('llm')`（`ctx.get` 不存在时回退 `ctx.llm`，兼容测试）；缺失时抛 `DAYDREAM_NO_LLM`，不再 `ReferenceError` |
| `daydream.mjs` 调度器 `.catch` | 失败写一条 `verdict: 'failed'` 窗口（含 `reason`），`record` 自身失败只再 warn 一次；失败后清零计数避免原地重试 |
| `daydream.mjs` `user/message` | 只清 `tools`，不再清 `turns`；用户轮跨轮累计，窗口跑完（成功或失败）才清零 |
| `client.js` 空态文案 | 「正常聊到 3 轮对话或 10 次工具调用、停手 90 秒后这里会出现第一条」 |
| `tests/daydream.test.mjs` | 8 → 11 例：真实 `ask` 路径（有/无服务）、失败落盘、3 轮触发 |

不改 `inject`（保持「模型服务缺失只让白日梦降级、不拖垮进化插件」的原设计）；不改任何默认参数。

## 行为变化

- 修复后窗口会**真实调用模型**：默认「3 个用户轮 或 单轮 10 次工具调用」触发一次，90 秒节流、60 个/天上限。
- 失败窗口计入每日窗口配额：模型长期不可用时最多 60 条失败记录/天，有界。
- 插件重载 / 用户中断导致的 abort 也会以 `failed` 记一笔（文档 §4 原本承诺的行为由此落地）。

## 未做

- AutoDream 未动；UI 组件未动（`DAYDREAM_VERDICTS.failed` 与 `reason` 渲染本来就是现成的）。
- 未提交 git（未获明确指示）。
