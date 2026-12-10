# v0.0.6 laputa 测试不再污染真实 DSH_HOME（autodream 401 的根因）

- 状态：代码、测试完成；**需重启 3082 让 laputa 重写 token**（主人自行操作）
- 范围：`plugins/dsh-laputa/vitest.config.ts`、`plugins/dsh-laputa/tests/isolate-home.ts`（新建）
- 验证：laputa 全量 **290/290**；带真实 `DSH_HOME` 跑完整套件后，真实 `runtime.json` 的 sha256 与 mtime **均未变**；临时 home 目录自动清理；`tsc` 干净；lint 仅剩一条既有警告（`src/revision.ts:1009`）
- 未验证：重启后真实 autodream 链路、面板侧无回归
- 回滚：删掉 `tests/isolate-home.ts` 与 `vitest.config.ts` 的 `setupFiles` 一行

## 现象

2026-12-07 07:08:43，主人手动触发 AutoDream：

```
失败
4 会话 / 28 条原话
手动触发
component_unavailable: 内部调用认证失败
```

「这次没有留下叙述」——因为失败发生在读 baseline 阶段，模型还没被调用。

## 根因

报错链两处对得上：

- `plugins/_shared/ipc.mjs:93` → `equalToken(req.headers['x-component-token'], token)` 不匹配，返回 401 `COMPONENT_AUTH`「内部调用认证失败」
- `plugins/dsh-evolution/src/dream.mjs:564-566` → 读 `laputa /baseline` 失败，包装为 `component_unavailable`

实测区分：`evolution` 的 token 有效（返回 400 = 已过鉴权），**只有 `laputa` 返回 401**。不是内部通道整体坏了，是 laputa 一个组件认不出自己磁盘上的令牌。

污染证据：

| 时间 | 事件 |
| --- | --- |
| 2026-12-05 13:49:08 | 宿主启动，7 个组件的 `runtime.json` 全部写于此刻 |
| 2026-12-05 05:49 | 宿主进程 14877 启动，此后**从未重启** |
| 2026-12-06 18:05:26 | npm 日志：`cwd=plugins/dsh-laputa`，`npm exec vitest run` |
| 2026-12-06 18:05:28 | 真实 `.artifacts/dsh-home/laputa/runtime.json` 被重写（其余 7 个仍是 13:49:08） |
| 2026-12-07 07:08:43 | 主人触发 autodream → 401 |

机制在 `plugins/dsh-laputa/tests/index.spec.ts:63-120`：`fakeContext` 给了**假的 `webServer: { port: 3082 }`**，但不隔离 `DSH_HOME`。`apply()` 经 `src/index.ts:125-133` 的 `registerComponentInternal` 读 `process.env.DSH_HOME`（启动器已导出为真实项目内 home），于是测试用**真实 home + 假端口 + 随机新 token** 覆盖了正在运行宿主手里的旧 token。宿主内存路由仍用旧 token → laputa 内部通道从此 401。

隔离复现：`DSH_HOME=/tmp/... vitest run` → 290/290 通过，且临时目录里生成了 `laputa/runtime.json`。evolution 的测试用 `mkdtemp` 临时 home，故未中招。

## 改了什么

1. 新增 `tests/isolate-home.ts`：每个测试文件把 `DSH_HOME` 指到 `mkdtemp` 的临时目录（目录名带 `process.pid` 防并行 worker 撞车），进程退出时删除。
2. `vitest.config.ts` 加 `setupFiles: ['tests/isolate-home.ts']`，覆盖将来所有新增 spec，不依赖每个 spec 作者自觉。

生产代码未改：`registerComponentInternal`「写文件即代表持有该 token」的假设在同机多实例共享 `DSH_HOME` 时本身有隐患，但按红线 1 与最小改动原则，本轮只在测试侧设防。

## 为什么选这个方案

- 最简：约 20 行，一处防线，不改生产逻辑，测试语义不变（290/290 保持通过）。
- 备选：只在 `index.spec.ts` 里 `beforeEach` 隔离 home——更局部，但下一个 spec 作者仍会踩，防回归能力弱。
- 依据：污染源是"测试挂了真实 home"，隔离点是 home 而不是某条用例；`setupFiles` 是 vitest 提供的既有机制，零新增依赖。
