# v0.2.1 影响面与回滚

## 改了哪些文件

**`plugins/voice`（独立仓）**

| 文件 | 改动 |
| --- | --- |
| `src/service.mjs` | `normalizeRoute()` 兜底 `local → dashscope`；新增 `gatewayHealth`/`gatewayHealthSnapshot()`（3 秒 TTL，`hub.status('tts')`，永不抛）；`synthesizeCore()` 增加 `routeOverride` 参数并把 `detectHub()`/`inProcess` 判据提上来；新增 `synthesizeWithFallback()` + `lastFallback`；`rules()` 增加 `gateway`/`fallback`；`saveRules()` 允许网关地址为空（进程内供给）；`selfCheck()` 的服务一步在进程内改问 `hub.status('tts')` |
| `src/voice-diagnostics.js` | `pickFallbackRoute()`：`other` 兜底改成 `primary === 'local' ? 'cloud' : 'local'`（dashscope 也回退到本地）；`classifyVoiceError()` 新增「缺少凭据 → `voice.upstream-gateway`」 |
| `src/index.mjs` | `createVoiceService({ …, logger: ctx.logger })` |
| `src/client.js` | 总览合成卡：网关就绪标签 + 未就绪 alert + 最近一次回退 alert；识别卡：网关未就绪 alert |

**`plugins/asr`（独立仓）**

| 文件 | 改动 |
| --- | --- |
| `src/store.mjs` | `ASR_DEFAULTS.engine`：`sensevoice → gateway` |
| `src/service.mjs` | `activeEngine()`：配置的引擎不在注册表里时退回第一个已注册的引擎并 warn；`GATEWAY_CODES` + `pickReadyBackup()`；`transcribe()` 网关类失败时回退到已就绪的本地引擎，返回 `fallback`，回退结果不写缓存；缓存键加引擎前缀（`-` 分隔，Windows 文件名安全） |

**根仓**

| 文件 | 改动 |
| --- | --- |
| `scripts/setup-capability-hub.mjs` | 新增 `ensureRef()`：`DASHSCOPE_API_KEY` 有且未记录时写进 `refs:`（原子替换、0600、已存在绝不覆盖）；输出按「写了 / 没写」分两句 |
| `tests/voice-gateway-inprocess.test.mjs` | +3 用例 |
| `tests/asr-service.test.mjs` | +4 用例；夹具钉住本地引擎 |
| `tests/{asr-http,asr-audio-normalize,asr-sensevoice-e2e,asr-mount,asr-store-audio,voice-plugin}.test.mjs` | 默认值变化导致的夹具/断言更新（见 verification.md） |

**没动的**：`plugins/capability-hub`（本轮零改动）、任何上游 submodule、任何凭据文件。

## 谁会被影响

- **没在配置里写过 `voice.tts.route` 的老用户**：下次启动合成线路变成「世界网关」。有 key 就无缝；
  没 key 会被回退到本地包并看到黄色提示。**这确实是行为变化**，写在这里而不是藏在 diff 里。
- **没写过 `asr.engine` 的老用户**：识别线路变成世界网关，没 key 时回退到本地引擎（前提是模型已下载）。
- **写过这两项的**：完全不受影响（`normalizeRoute`/`normalizeAsr` 只兜底不覆盖）。

## 怎么回滚

单项回滚，不用回退版本：

```jsonc
// $DSH_HOME/voice/config.json
{ "voice": { "tts": { "route": "local" } } }

// $DSH_HOME/asr/config.json
{ "asr": { "engine": "sensevoice" } }
```

面板里同样能改：语音页「合成」选「本地语音包」/「识别」选「SenseVoice」。改完不用重启，
`rules()` 每次请求都会重读配置。

代码级回滚：本轮改动集中在两个插件仓与一个脚本，`git -C plugins/voice log`、
`git -C plugins/asr log` 各回一个 commit 即可；根仓的 `tests/` 与
`scripts/setup-capability-hub.mjs` 一起回。

## 生效条件

插件是常驻进程，**改了代码必须重启宿主**：`npm run stop && npm start`。
本轮结束时 3082 上跑的是旧代码。
