# 验证记录 v0.0.1

所有命令在仓库根执行（Windows / PowerShell，工作区沙箱 `workspace-write`）。

## 1. 改动文件语法

```text
node --check plugins/dsh-evolution/src/daydream.mjs   → 通过
node --check plugins/dsh-evolution/src/client.js      → 通过
node --check plugins/dsh-evolution/tests/daydream.test.mjs → 通过
```

## 2. 白日梦插件测试（11 例）

```text
node plugins/dsh-evolution/tests/daydream.test.mjs

✔ windowCells keeps only real dialogue, caps tool output, and refs match the frozen digest
✔ a no-op window costs exactly one model call and freezes nothing
✔ a hit is staged once, and the owner can only stage the entry this window froze
✔ a skill this installation does not own is never a patch target
✔ a change must cite refs from its own window
✔ the same candidate is not produced twice in a day, and one skill has a daily ceiling
✔ the daily window cap stops the schedule before it spends a call
✔ the schedule waits for signal, lets recap run first, and cancels when the person types
✔ the real model path reads the llm service from the context, and a missing one is a named error
✔ a window that throws is recorded as failed, with the reason the panel will show
✔ three user turns below ten tool calls still open a window

ℹ tests 11
ℹ pass 11
ℹ fail 0
```

新增三例分别钉住：
- 真实 `ask` 路径经 `ctx.get('llm')` 读到服务（no-op 只 1 次调用、usage 11/4）；无服务时 `error.code === 'DAYDREAM_NO_LLM'`。
- `runWindow` 抛错时 `record` 收到 `verdict: 'failed'` 与 `reason`。
- 三轮各 1 次工具调用（<10）在 20 秒延迟后仍启动窗口。

## 3. AutoDream 回归（37 例）

```text
node plugins/dsh-evolution/tests/dream.test.mjs

ℹ tests 37
ℹ pass 37
ℹ fail 0
ℹ duration_ms 8145.675
```

## 4. 真实路径探针（修复前后对比）

探针：`.artifacts/probe/daydream-ask-probe.mjs`（临时文件，不入库）。

修复前：

```text
THREW: ReferenceError | llm is not defined
```

修复后：

```text
WITH LLM  : noop | calls 1 | usage {"input":11,"output":4}
NO LLM    : DAYDREAM_NO_LLM | daydream: no model service is available
```

## 5. 面板客户端测试（4 例）

```text
node tests/evolution-daydream-client.test.mjs
✔ the daydream page shows the heartbeat: verdicts, call counts, material size and today's budget
✔ saving sends only whitelisted fields, with seconds converted back to milliseconds
✔ a settings save failure is shown instead of silently swallowed
✔ the empty state says what to do, not just that there is nothing
ℹ pass 4  fail 0
```

该测试在本轮之前于 Windows 上 4/4 失败（`exports.DaydreamTab is not a function`）：它用字面量
`return {\n      inject:` 做字符串替换，而 `client.js` 以 CRLF 检出，锚点永不命中。本轮把锚点改为
`/return \{\r?\n      inject:/`——不修就无法验证改过的空态文案，属同一次改动的验证前置。

## 6. 未验证（必须如实记录）

| 项 | 状态 |
| --- | --- |
| 真机首次窗口落盘 | **未验证**：当前 3082 的 host（PID 17516，03:35 启动）仍加载修复前的源码，需要 `npm run stop && npm start` |
| 面板显示 failed 窗口 | **未验证**：同上，client 端也要重启 + 硬刷新 |
| 真实模型调用成功 | **未验证**：单测与探针都是桩 stream；真实 provider 的请求形状沿用 recap 的既有写法，但本轮没有发真实请求 |
| 根套件 `npm test` 全量 | **未跑**：Windows 沙箱拒绝 `node --test` 的 spawn 与管道重定向（既有环境限制）；只直接执行了相关文件 |

## 6. 沙箱边界记录

`npm run status` 与 `node ... 2>&1 | ...` 在 `workspace-write` 下报
`Access to the path '\\.\pipe\LOCAL\dotnet_*' is denied`，属已知的命名管道限制；改为直接执行
`node <file>` 即可，未使用提权重试。
