# 交付 — v0.0.6

## 改动清单

| 文件 | 变更 |
| --- | --- |
| `plugins/dsh-laputa/tests/isolate-home.ts` | 新建：每个测试文件把 `DSH_HOME` 指向 `mkdtemp` 临时目录，退出时删除 |
| `plugins/dsh-laputa/vitest.config.ts` | 加 `setupFiles: ['tests/isolate-home.ts']` |

生产代码未改。无新增依赖。

## 生效方式

测试侧改动**立即可用**，重跑 laputa 测试即生效，无需重启。

但**已经失效的运行时 token 不会自动恢复**——那是宿主内存里的状态，只能靠重启：

```
npm run stop && npm start
```

重启后 laputa 会重新 `registerComponentInternal`，把 `runtime.json` 写成当前宿主持有的 token。

## 重启后建议的复验

1. 探一次 token：
   ```
   curl -s -X POST http://127.0.0.1:3082/dsh-laputa/internal/baseline \
     -H "x-component-token: $(node -p 'require("./.artifacts/dsh-home/laputa/runtime.json").token')" \
     -H 'content-type: application/json' -d '{}'
   ```
   期望 200，返回 `{revision: ...}`。
2. 面板点「现在做一次梦」，期望不再出现 `component_unavailable`。
3. 重启后**再跑一次** laputa 测试，确认 `runtime.json` 依旧不被改动（防回归）。

## 回滚

删除 `tests/isolate-home.ts`，移除 `vitest.config.ts` 的 `setupFiles` 一行。
