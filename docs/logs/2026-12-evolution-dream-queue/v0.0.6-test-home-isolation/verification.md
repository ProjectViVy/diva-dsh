# 验证记录 — v0.0.6

## 1. 报错归属（定位阶段）

用当前 `runtime.json` 的 token 直接打两个组件的内部通道：

```
== laputa http://127.0.0.1:3082 -> HTTP 401 (6ms)
{"ok":false,"code":"COMPONENT_AUTH","error":"内部调用认证失败","hint":"检查插件是否已启用并重试"}
== evolution http://127.0.0.1:3082 -> HTTP 400 (1ms)
{"ok":false,"code":"COMPONENT_REQUEST_FAILED","error":"Unknown evolution component operation",...}
```

`evolution` 返回 400 说明**已过鉴权**（只是路径不对），`laputa` 401 说明 token 不匹配。结论：不是通道整体坏，是 laputa 单点。

## 2. 污染时间线（证据）

```
$ stat -f "%Sm %N" .artifacts/dsh-home/*/runtime.json
2026-12-05 13:49:08 asr/runtime.json
2026-12-05 13:49:08 evolution/runtime.json
2026-12-05 13:49:08 harness/runtime.json
2026-12-06 18:05:28 laputa/runtime.json      ← 唯一例外
2026-12-05 13:49:08 memory/runtime.json
2026-12-05 13:49:08 mempalace/runtime.json
2026-12-05 13:49:09 surfcore-adapter/runtime.json
2026-12-05 13:49:08 voice/runtime.json
```

宿主进程 14877（`127.0.0.1:3082` LISTEN）启动于 2026-12-05 05:49，之后未重启。npm 日志 `.artifacts/npm-cache/_logs/2026-12-06T10_05_26_806Z-debug-0.log`（UTC 10:05:26 = 北京 18:05:26）记录 `cwd=plugins/dsh-laputa`、`npm exec -- vitest run`，18:05:28 文件被重写。

## 3. 隔离复现（未污染真实目录）

用临时 home 跑整套 laputa 测试：

```
$ DSH_HOME=/tmp/laputa-suite-probe ./node_modules/.bin/vitest run
 Test Files  17 passed (17)
      Tests  290 passed (290)

$ find /tmp/laputa-suite-probe -type f
/tmp/laputa-suite-probe/laputa/runtime.json      ← 污染源确认
```

## 4. 修复后验证（关键）

修复前记录真实文件指纹：

```
$ shasum -a 256 .artifacts/dsh-home/laputa/runtime.json
5816356d864df8974acaf5f143318608d3defa7f5c4f96ea3e8cb52318518601
$ stat -f "%Sm" -t "%Y-%m-%d %H:%M:%S" ...
2026-12-06 18:05:28
```

**故意在 shell 已导出真实 `DSH_HOME` 的情况下**跑完整套件：

```
$ echo $DSH_HOME
/Users/mastwet-macmini/Desktop/dsh-superagent-template/.artifacts/dsh-home
$ ./node_modules/.bin/vitest run
 Test Files  17 passed (17)
      Tests  290 passed (290)
```

修复后复核：

```
$ shasum -a 256 .artifacts/dsh-home/laputa/runtime.json
5816356d864df8974acaf5f143318608d3defa7f5c4f96ea3e8cb52318518601   ← 一致
$ stat -f "%Sm" ...
2026-12-06 18:05:28                                                  ← 未变
$ diff /tmp/laputa-runtime.before.json .artifacts/dsh-home/laputa/runtime.json
（无输出）
```

真实目录未被触碰。

## 5. 临时目录清理

```
$ ls -d /tmp/dsh-laputa-test-* | wc -l
0
```

`isolate-home.ts` 的 `process.on('exit')` 清理生效。

## 6. 静态检查

```
$ npm run lint
src/revision.ts:1009:75: warning unicorn(no-new-array): ...   ← 既有，与本次无关
$ npx tsc --noEmit -p tsconfig.json
（无输出，exit=0）
```

## 7. 修复后仍 401（预期）

修复只作用于测试侧，不改变已在运行宿主的内存状态：

```
HTTP 401 {"ok":false,"code":"COMPONENT_AUTH","error":"内部调用认证失败",...}
```

**必须重启 3082** 才能让 laputa 重新注册并写回正确 token。主人选择自己操作。

## 未验证

- 重启后真实 autodream 链路（能否成功产出提案）
- laputa 面板侧无回归
- 重启后 `laputa/runtime.json` 是否即宿主当前 token（预期是，需重启后复探一次）
