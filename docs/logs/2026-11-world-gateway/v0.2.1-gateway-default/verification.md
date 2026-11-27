# v0.2.1 验证记录

只写**真跑过**的。没跑过的单列在最后一节。

## 1. 套件

| 范围 | 命令 | 结果 |
| --- | --- | --- |
| 语音 + 识别（本轮改动面） | `node --test --test-timeout=120000 tests/voice-*.test.mjs tests/asr-*.test.mjs` | **336 / 333 pass / 0 fail / 3 skipped** |
| 全量 | `node --test --test-timeout=180000 tests/*.test.mjs` | **1501 / 1490 pass / 1 fail / 10 skipped** |
| 网关侧 ASR 能力（上一版就有的） | `plugins/capability-hub` → `node --test tests/asr.test.mjs` | 13 / 13 |
| 网关识别引擎（上一版就有的） | `node --test tests/asr-gateway-engine.test.mjs` | 8 / 8 |
| 面板文案（上一版就有的） | `node --test tests/voice-settings-client.test.mjs` | 22 / 22 |

**那 1 个失败与本轮无关**：`tests/memory-plugin.test.mjs` →「Bilibili network refresh does not
block unrelated memory writes」，断言「内存写入应当早于网络返回」。单跑该文件 **234 / 234 全过**；
只有全量并行时才翻转，属负载下的时序抖动。本轮没有碰 `plugins/memory*` 的任何一个文件。

**那 3 个 skipped** 是需要真模型 / 真 key 的 e2e（`DSH_ASR_E2E=1` 才跑），不是跳过失败。

## 2. 本轮新增的测试（都要么抓过真 bug、要么钉住主人选定的行为）

| 文件 | 用例 | 钉住什么 |
| --- | --- | --- |
| `tests/voice-gateway-inprocess.test.mjs` | 世界网关缺凭据时自动回退到本地语音包，并把回退记进 rules | A 策略的主路径：回退只发一次请求、目标是本机 8765、`result.fallback` 与 `rules().fallback` 都有 |
| 同上 | 回退也失败时，两边的原文都要在错误里 | 不把两次失败压成一句「未知错误」 |
| 同上 | 自检问进程内服务，而不是往自己身上发 HTTP | `selfCheck` 的服务那一步不再 401（这条分支原先没测） |
| `tests/asr-service.test.mjs` | 世界网关不可用时落到已就绪的本地引擎 | `fallback:{from:'gateway', to:'sensevoice'}`；且**回退结果不写缓存**（第二次仍先问网关） |
| 同上 | 本地引擎没就绪就不算备胎 | `ready!==true` 的引擎 `calls===0`，如实报网关错误，不偷偷下模型 |
| 同上 | 音频本身有问题时不换引擎 | `ASR_AUDIO_INVALID` 不触发回退 |
| 同上 | 配置里写的引擎不存在时退回第一个已注册的 | 网关插件没装时不把「未知引擎」摔给用户 |

另外更新了 4 个测试夹具与 1 个断言（不是放宽，是默认值真的变了）：
`tests/asr-service` / `asr-http` / `asr-audio-normalize` / `asr-sensevoice-e2e` / `asr-mount`
显式钉住本地引擎（它们验的是本地那条路）；`tests/asr-store-audio.test.mjs` 的默认值断言改成
`gateway`；`tests/voice-plugin.test.mjs` 的 `make()` 显式钉住 `route=local`，并把一处
`assert.throws` 改成 `await assert.rejects`（`synthesize` 现在是 async 包装，校验错误以 rejection 表达）。

## 3. 本轮的三个真 bug（测试抓到的，不是推演）

1. **回退把音色吃掉了**：第一版用 `routeVoice: fallback` 回退，结果显式传入的 `voice`
   被换路时的默认音色覆盖（`tests/voice-plugin.test.mjs` 「an explicitly requested voice is not
   combined with the default character」红）。改成只传 `routeOverride`，不改音色。
2. **缓存键里的冒号**：`${engineId}:${fingerprint}` 在 Windows 上是非法文件名 →
   `rename EINVAL`，识别直接失败（`asr-service` 三个用例红）。改成 `-`。
3. **`saveRules` 遇到空网关地址就报错**：默认线路变成 dashscope 后，没填地址的配置一保存就抛
   「世界网关地址无效」（16 个语音用例红）。改成「进程内供给时地址可以空，填了才校验」。

另有一个我自己写错后立刻被 `--check` 抓到的：`synthesizeCore` 里引用了不存在的 `internalOptions`
（参数是解构出来的 `routeOverride`）。

## 4. `setup-capability-hub` 自动接凭据（在本机实测，用的是临时 home）

不碰真凭据文件，用 `DSH_HOME` 指向 `%LOCALAPPDATA%\diva-dsh-tmp\setupcheck*` 跑了三次：

| 场景 | 输出 | 文件结果 |
| --- | --- | --- |
| 有 `refs:` 段、没有这一项 | `凭据 DASHSCOPE_API_KEY 已写入（来自环境变量）` | 追加在 `refs:` 最后一项之后，前面没有空行 |
| 再跑一次（已有同名） | `凭据未写入（已有同名凭据，未覆盖）` | 文件内容逐字未变 |
| 完全没有 `refs:` 段 | `凭据 DASHSCOPE_API_KEY 已写入` | 末尾新增 `refs:` + 一项 |

用完把两个临时 home 删掉了；`DSH_HOME` / `DASHSCOPE_API_KEY` 环境变量已清掉。

## 5. 没验证的（不要在别处说成验过）

- **3082 真面板**：本会话没有重启宿主，面板里的新标签与新提示**没人看过**。要主人重启后自己看一眼。
- **真 key 的「回退」路径**：隔离实例验过的是「网关成功」；「网关失败 → 本机接管」这一跳只用假
  hub 验过，没在真机上制造一次缺 key 来做。
- **真 key 的自检**：`selfCheck` 的进程内分支只有单测，真机上没点过「自检」。
- **`npm run setup` 全链路**：只单独跑了 `scripts/setup-capability-hub.mjs`，没跑整个 `npm run setup`。
- **别人机器上的首装体验**：本机 `$DSH_HOME` 里早就有 key 与配置，无法在这里复现「全新用户第一次装」。
