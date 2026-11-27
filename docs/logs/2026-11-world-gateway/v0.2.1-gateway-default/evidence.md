# v0.2.1 证据

命令与输出都来自本机（`C:\Users\Administrator\Desktop\diva-dsh`，2026-11-21 16:3x–17:2x）。
日志原件在 `.artifacts/gw-verify/`（不进库）。

## 1. 语音 + 识别套件

```
$ node --test --test-timeout=120000 tests/voice-*.test.mjs tests/asr-*.test.mjs
ℹ tests 336
ℹ pass 333
ℹ fail 0
ℹ skipped 3
```

skipped 三项是 e2e：`the real SenseVoice engine loads the model and transcribes speech`
（要 `DSH_ASR_E2E=1` 与已下载模型）等。

## 2. 全量

```
$ node --test --test-timeout=180000 tests/*.test.mjs
ℹ tests 1501
ℹ pass 1490
ℹ fail 1
ℹ skipped 10
✖ Bilibili network refresh does not block unrelated memory writes (750ms)
  AssertionError: memory writes should finish before the network responds
  at tests/memory-plugin.test.mjs:2426
```

单跑该文件（证明与本轮无关）：

```
$ node --test --test-timeout=120000 tests/memory-plugin.test.mjs
ℹ tests 234
ℹ pass 234
ℹ fail 0
```

## 3. 世界网关进程内那组（含本轮新增 3 条）

```
$ node --test --test-timeout=60000 tests/voice-gateway-inprocess.test.mjs
ℹ tests 9
ℹ pass 9
ℹ fail 0
```

新增的用例名：`世界网关缺凭据时自动回退到本地语音包，并把回退记进 rules`、
`回退也失败时，两边的原文都要在错误里`、`自检问进程内服务，而不是往自己身上发 HTTP`。

回退断言里的关键一行（证明回退真的打到本机语音包，而不是又打回网关）：

```js
assert.match(seen[0], /^http:\/\/127\.0\.0\.1:8765\/v1\/speak\/file$/, '回退目标必须是本机语音包，不是网关')
```

## 4. 识别回退那组

```
$ node --test --test-timeout=120000 tests/asr-service.test.mjs tests/asr-store-audio.test.mjs
ℹ tests 29
ℹ pass 29
ℹ fail 0
```

新增的用例名：`世界网关不可用时落到已就绪的本地引擎，结果标明是回退来的`、
`本地引擎没就绪就不算备胎：如实报网关的错误`、`音频本身有问题时不换引擎：换一条路也修不好这段音频`、
`配置里写的引擎不存在时，退回第一个已注册的引擎而不是报未知引擎`。

「回退结果不写缓存」那一条的断言：

```js
const second = await service.transcribe({ audio: silentWave().toString('base64') })
assert.equal(second.cached, false)
assert.equal(gateway.state.calls, 2)
```

## 5. `setup-capability-hub` 的三个场景（临时 home，凭据脱敏）

```
$ $env:DSH_HOME=<tmp>; $env:DASHSCOPE_API_KEY=sk-ws-FAKE…
voice-dashscope: 已接线 → http://127.0.0.1:3082/dsh-capability-hub/api
capability-hub: tts 插槽已启用（dashscope / qwen3-tts-flash）
capability-hub: asr 插槽已启用（dashscope / qwen-audio-3.0-asr-flash）
capability-hub: 凭据 DASHSCOPE_API_KEY 已写入（来自环境变量）
```

写出的文件（脱敏后）：

```yaml
version: 1
refs:
  OPENDESIGN_API_KEY: sk-***
  DASHSCOPE_API_KEY: 'sk-***'
```

第二次跑同一目录：

```
capability-hub: 凭据未写入（已有同名凭据，未覆盖）
```

没有 `refs:` 段的文件：

```yaml
version: 1
records: {}
refs:
  DASHSCOPE_API_KEY: 'sk-***'
```

## 6. 语法闸

改动过的每个文件都过了 `node --check`：
`plugins/voice/src/{service.mjs,voice-diagnostics.js,index.mjs,client.js}`、
`plugins/asr/src/{service.mjs,store.mjs}`、`scripts/setup-capability-hub.mjs`，以及 8 个测试文件
（`voice-plugin`、`voice-gateway-inprocess`、`asr-service`、`asr-store-audio`、`asr-http`、
`asr-audio-normalize`、`asr-sensevoice-e2e`、`asr-mount`）。
