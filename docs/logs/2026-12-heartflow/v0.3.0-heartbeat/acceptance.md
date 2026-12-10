# 验收 v0.3.0（阶段 C）

> 本批**没有注册进 profile**（按你的意思「自己找时间重启」）。所以验收分两层：
> ①现在就能验的（代码与测试）；②等你重启后才验的（真机心跳）。

## 前置

- 现在：不需要重启、不需要 setup
- 之后：`npm run stop && npm run setup && npm start`

## 步骤

### 1. 跑测试（现在就能验）

```sh
node --test tests/heartflow-*.test.mjs   # 期望 157/157
npm test                                  # 期望 fail 0
```

实测：

### 2. 看三处语义（现在）

打开 `plugins/dsh-heartflow/src/flow/gate.mjs`，确认这三条你认同：

| 行为 | 我的取值 | 你觉得？ |
| --- | --- | --- |
| 退避封顶 | 第 9 次 idle 后永远 15m，不会更长 | |
| 0 长安静窗口 | 视为「不安静」（否则心跳永远不跳） | |
| 取不到宿主状态 | 当作「不忙」，照跳 | |

**最需要你确认的是第三条**：取不到状态时宁可跳、不要停。我这么选是因为「停」不可恢复（要人介入），
而「跳」最多多花一次调用。但如果你觉得宁可停，这里要翻过来。

实测：

### 3. 看那个被修掉的 bug（现在）

`summary.md` 末尾记了一个真 bug：初版用 `currentSelection().sessionId` 取宿主状态，而那个对象里
没有这个字段，导致忙闲闸门**从未生效**。15 个用例全绿也没抓到，因为它们都直接注入状态。

要确认的：**你能接受「替身测试可能漏掉上游」这种盲区吗？** 我的应对是补了一条直接调 `hostStatus`
的用例，但更彻底的做法是真机跑一遍。这次没有别的手段能替。

实测：

### 4. 自己重启载入（你有空时）

```sh
npm run stop
npm run setup
npm start
```

载入后**插件仍然是 `enabled: false`**，所以它不会自己跳。你要看到的是：

```sh
# ①启动日志里有这一行（说明插件被载入但没启用）
#    dsh-heartflow: 未启用（enabled: false），心跳未启动

# ②面板正常、端口正常
npm run status
```

**如果没看到那行日志**，说明插件没被注册（`componentPackages()` 改了但 setup 没生效），
把 `git log --oneline -3 scripts/lib/component-setup.mjs` 的输出给我。

实测：

### 5. 要真正跳起来（可选，建议先别急）

把 profile 的 `cordis.patch.yml` 里 `heartflow.enabled` 改成 `true`。**但请先读下面这节。**

## 真正开跳之前，请先接受这四件事

我说在前面，因为开了之后就是真花钱、真有副作用：

1. **每拍一次模型调用。** 实测 p50 2.0s、约 108 输出 token。60s 一拍跑一天 ≈ 1400 次调用。
   日上限 96 次是设计值，但它只管「决策次数」，不管每次多贵。
2. **`free_turn` 会真的往主会话投递消息。** v0.2 的实测里 `free_turn` 占 67%，也就是大约
   每三拍有两次会主动开口。**这个比例是你在群里会直接感受到的**，可能需要先把候选表调成
   只有 `idle` + 一个本地动作，或者把初始间隔拉长。
3. **`deliver()` 的主会话解析没在真机验过。** 找不到会话时它会抛错、记 `failed(deliver)`，不会乱发——
   但你要看第一次的日志确认它找到了谁。
4. **安静时段按宿主本地时区。** 跨时区行为未验。

**我的建议**：第一次开跳时把 `backoffAfter` 调成 1、`maxDecisionsPerDay` 调成 6，
让它一小时左右才跳一次，先看十几拍的行为再放大。这比一上来就跑满一天安全得多。

实测：

## 通过标准

1. 步骤 1 全绿；
2. 步骤 2 三条你认同（尤其第三条）；
3. 步骤 4 重启后看到「未启用」那行日志，面板正常；
4. 你接受步骤 5 那四件事，或已决定先调保守参数。

## 不通过怎么办

```sh
cd plugins/dsh-heartflow && git revert dca44d4
# 根仓
git checkout -- scripts/lib/component-setup.mjs docs/heartflow/design.md TODOLIST.md
rm tests/heartflow-{gate,state,tick}.test.mjs
rm -rf docs/logs/2026-12-heartflow/v0.3.0-heartbeat
```

## 还剩一件没做的

`docs/architecture.md` §17 不变量 5 的措辞还没改（区分「自主行为」与「对外执行」）。
那是架构正家的文档，我留给你过目后再动——它不属于本批，也不该混在本批的提交里。
