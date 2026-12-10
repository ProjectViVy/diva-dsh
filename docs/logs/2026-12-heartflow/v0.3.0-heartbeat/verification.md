# 验证 v0.3.0（阶段 C）

> 每条都是实际跑过的命令与输出。

## 一、心流用例

```
$ node --test tests/heartflow-*.test.mjs
ℹ tests 157
ℹ pass 157
ℹ fail 0
```

分布（阶段 A 69 + 阶段 B 40 + 阶段 C 48）：

```
tests/heartflow-decide.test.mjs    16
tests/heartflow-entry.test.mjs     15
tests/heartflow-gate.test.mjs      17   ← 新增
tests/heartflow-ledger.test.mjs    13
tests/heartflow-measure.test.mjs   24
tests/heartflow-pool.test.mjs      25
tests/heartflow-prompt.test.mjs    16
tests/heartflow-state.test.mjs     14   ← 新增
tests/heartflow-tick.test.mjs      17   ← 新增（含 2 例 hostStatus）
```

## 二、全量回归

```
$ npm test
ℹ tests 1976
ℹ suites 10
ℹ pass 1969
ℹ fail 0
ℹ skipped 7
```

（阶段 B 交付时 1928；本轮 +48 = 1976。）

## 三、加 `dsh.bundle` 立刻触发的那条断言

这是接线真正生效的证据——`tests/component-setup.test.mjs` 有一句
「有 `dsh.bundle` 的插件必须被默认注册」：

```
$ node --test tests/component-setup.test.mjs
✖ default registration includes every local plugin bundle
ℹ pass 7 / fail 1
```

**测试是对的，所以改的是 `componentPackages()` 而不是测试。** 加一行之后：

```
$ node --test tests/component-setup.test.mjs tests/component-boundaries.test.mjs
ℹ tests 10
ℹ pass 10
ℹ fail 0
```

## 四、宿主仍未被改动

```
$ P=.artifacts/dsh-home/profiles/superagent-local
$ grep -c heartflow "$P/package.json"
0
$ ls "$P/node_modules/" | grep heartflow
[no link]
$ npm run status | grep '"url"'
  "url": "http://127.0.0.1:3082"
```

`npm run setup` **没跑**，3082 **没停**。代码在，profile 里看不到它。

## 五、闸门的边界行为（手跑一遍确认语义）

```
$ node --input-type=module -e "...gateTick 等..."
day 2026-12-07
backoff 0..9: 60,60,60,120,120,300,300,900,900
quiet 14:00? false
quiet 00:30? true
quiet 09:00? false
gate ok:      {"run":true,"intervalMs":60000}
gate busy:    {"skip":"busy"}
gate interval:{"skip":"interval"}
gate cap:     {"skip":"daily-cap"}
nextTick in quiet (23:40): 2026/12/8 08:30:00
```

三处值得注意：

1. **退避封顶**：第 9 次及以后仍 900s，不会变成「一小时一次」——心跳停太久就不是活着。
2. **安静时段跨午夜**：00:30 判为安静、09:00 判为不安静，边界 08:30 本身不算安静。
3. **下一拍越过安静时段**：23:40 起跳落在 23:41（安静中）→ 推到次日 08:30。

## 六、写总结时抓到并修掉的 bug

初版取宿主状态用了 `currentSelection().sessionId`，而那个对象里根本没有 `sessionId`：

```
$ sed -n '66,73p' deepseek-harness/packages/core/agent-default-model/src/index.ts
  currentSelection(): ModelSelection {
    const reasoningEffort = this.config.reasoningEffort.get()
    return selection({
      provider: this.config.provider.get(), model: this.config.model.get(),
      ...reasoningEffort === undefined ? {} : { reasoningEffort },
    })
  }
```

后果：`agentStatus` 恒为 `undefined`，忙闲闸门**从未生效**——用户说话时心跳照样跳、照样花钱。

**为什么 15 个 `tick` 用例没抓到**：它们都直接注入 `agentStatus`，绕过了取状态那段代码。
替身测试验证了下游，没验证上游。

修法见 `hostStatus()`；补 2 个用例：

```
$ node --test tests/heartflow-tick.test.mjs
ℹ tests 17
ℹ pass 17
ℹ fail 0
```

## 七、未验证（逐条列出）

1. **心跳从未真实跳过。** 157 个用例全是注入替身：真实时钟、真实模型、真实投递一次没跑。
2. `deliver()` 的主会话解析（`orchestrator-` 前缀 + 无 `parentSession`）未在真宿主确认。
3. `modelAsk()` 的 `llm.stream()` 参数形状照 `dsh-actmem-recap` 抄的，未实跑。
4. `hostStatus()` 的语义选择（任一 agent 在跑即算忙）未经真机验证——子代理跑算不算「用户忙」？
   保守取值，但可能需要放宽。
5. §2.1 参数表（60s / N=3 / 96 次）仍是设计值。
6. `state.json` 跨天归零只按本地日键，跨时区未验。
