# v0.2.1 世界网关成为 diva 的默认语音能力（A 策略：网关优先，失败回退本地）

主人 2026-11-19 00:41：「之后看看能不能将这个世界网关语音包作为 diva 默认的，这样就不用一启动
然后发现没有语音输入输出能力了，其他用户一进来就能够启用 diva 的语音能力。」

两条路摆出来之后，主人选了 **A**（网关优先 + 失败自动回退本地），而不是 B（纯网关、没 key 就明说
不可用）。本目录就是 A 的实现与验证。

## 一句话结论

发货默认值从「本地包 + 本地模型」改成「世界网关」：`route=dashscope`、`asr.engine=gateway`，
一次都不下载东西，**填一把自己的百炼 key 就有声音**；网关不可用（缺 key / 没就绪 / 上游报错）时
自动回退到本地语音包或本地识别引擎，**并在结果、审计、日志、面板上写明「这次是回退来的」**。
代码与测试完成，**要重启 3082 一次才进运行期**。

## 为什么是 A，不是 B

- B 更「诚实」，但对新用户等于：装完 → 进来 → 一句话也说不出、一个字也听不到 → 才知道要填 key。
  主人的原话正是「一启动然后发现没有语音输入输出能力」——B 没解决这个痛点。
- A 的代价是「用户可能听不出是谁在说」。这个代价用**可见性**抵掉：合成结果的 `fallback`
  字段、`rules()` 里最近一次回退、面板总览的黄色提示、审计行的 `fallbackFrom`。
- 回退只在「换一条路可能有用」时发生（网关类错误）。音频本身坏了、限流、超时**不换路**——
  换引擎修不好这些，只会让用户多等一次。

## 做了什么

1. **默认值（`plugins/voice/src/service.mjs`、`plugins/asr/src/store.mjs`）**
   `normalizeRoute()` 的兜底从 `local` 改为 `dashscope`；`ASR_DEFAULTS.engine` 从 `sensevoice`
   改为 `gateway`。旧配置里写了的照旧生效——这是**只影响没写过这些字段的配置**。
2. **合成回退（`synthesizeWithFallback`）**
   dashscope 失败 → `classifyVoiceError` → 可重试类（`voice.upstream-gateway` /
   `voice.upstream-auth` / `voice.service-down` / `voice.upstream-network` / `voice.engine-failed`）
   且另一条路地址不同 → 用 `routeOverride` 走本地再合成一次；成功则返回
   `{...result, fallback:{from,to,reason}}` 并记 `lastFallback`（`rules()` 带出去）。
   两边都失败时抛「本地失败原文（世界网关也失败：网关原文）」——两句原文都留着。
   **只换线路不换音色**：显式传入的 `character`/`voice` 在回退后仍然生效（第一版这里踩过坑，
   回退把 `voice` 吃掉了，`tests/voice-plugin.test.mjs` 抓到）。
3. **识别回退（`plugins/asr/src/service.mjs`）**
   新增 `GATEWAY_CODES`（`ASR_GATEWAY_*`）+ `pickReadyBackup()`：网关类失败时找第一个
   **`status().ready === true`** 的其他引擎再试一次；没下载模型的引擎不算备胎（不会为了兜底
   去下一份 400 MB 的模型）。返回体带 `fallback:{from,to,reason}`，审计行带 `fallbackFrom`。
   回退来的结果**不写缓存**，也不返回 `cacheKey`——本机的文本不能被当成网关的缓存。
4. **缓存键带上引擎**：`${engineId}-${fingerprint}`。换了引擎就该重新识别；顺带发现冒号在
   Windows 上是非法文件名字符（`rename EINVAL`），用 `-`。
5. **「配置的引擎不存在」不再摔给用户**：默认引擎是世界网关，而网关插件没装/没启用时它根本不会
   注册。`activeEngine()` 现在退回第一个已注册的引擎并记一条 warn，面板如实显示实际是谁在做。
6. **面板（`plugins/voice/src/client.js`）**
   总览合成卡新增「网关已就绪 / 未就绪」标签；未就绪时顶部alert写明缺什么、以及「在那之前会回退到
   本地语音包」；最近一次回退单独一条 alert。识别卡在网关引擎未就绪时同样给出可照做的提示。
7. **`npm run setup:capability-hub` 读环境变量**：有 `DASHSCOPE_API_KEY` 且凭据库里**还没有**同名项
   就写进去（有则绝不覆盖，只打印「已有，未覆盖」），没 key 就打印「填 key 即用」。写凭据只动
   `refs:` 段那一小块简单映射，不认识的结构直接放弃并交给人工——宁可没有自动接线，也不改坏别人的
   凭据文件。
8. **自检（`selfCheck`）不再对网关发 HTTP**：网关在进程内时问 `hub.status('tts')`，而不是请求自己的
   `/v1/health`（服务端请求没有浏览器会话，必 401）。

## 取舍（更少 / 更快 / 更好 / 更省）

- **只加一个参数，不加一条链路**：回退复用 `synthesizeCore`，只多一个 `routeOverride`；没有为回退
  另写一套合成逻辑。
- **判据放在「已经存在的分类器」里**：`classifyVoiceError` 加了一条「缺少凭据 → voice.upstream-gateway」，
  这样回退白名单不用改（原本就有 `voice.upstream-gateway`）。
- **不为回退做预热/预下载**：`ready !== true` 就不当备胎。宁可这次失败，也不在用户按麦克风时偷偷下
  400 MB。
- **不给面板加轮询**：网关状态仍是 3 秒 TTL 快照，面板拿的是 `rules()` 里算好的结果。
