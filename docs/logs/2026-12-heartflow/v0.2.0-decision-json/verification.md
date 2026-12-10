# 验证 v0.2.0（阶段 B）

> 每条都是实际跑过的命令与输出。没有输出的结论不写在这里。

## 一、纯函数测试

```
$ node --test tests/heartflow-*.test.mjs
ℹ tests 109
ℹ pass 109
ℹ fail 0
```

分文件（阶段 A 69 + 本轮 40）：

```
tests/heartflow-decide.test.mjs   16
tests/heartflow-entry.test.mjs    15
tests/heartflow-ledger.test.mjs   13
tests/heartflow-pool.test.mjs     25
tests/heartflow-prompt.test.mjs   16   ← 新增
tests/heartflow-measure.test.mjs  24   ← 新增
```

## 二、全量回归

```
$ npm test
ℹ tests 1928
ℹ suites 10
ℹ pass 1921
ℹ fail 0
ℹ skipped 7
```

（阶段 A 交付时是 1888；本轮 +40 例 = 1928。7 个跳过含 Windows-only 用例，与本次无关。）

## 三、真实模型测量

```
$ node plugins/dsh-heartflow/scripts/measure-decision.mjs \
    --reps 3 --ladder 512,1024,2048 \
    --out docs/logs/2026-12-heartflow/v0.2.0-decision-json/evidence/runs.json
模型 deepseek-v4.1-flash @ https://amr-link.open-design.ai
凭据 OPENDESIGN_API_KEY：长度 39，sha256 前 12 位 7b23385a129a
计划 45 次调用（5 情境 × 3 档 max_tokens × 3 次），并发 1
...
合法 45/45 = 100.0%
失败分类 {}
选择分布 {"free_turn":30,"idle":15}
延迟 p50=2050ms p95=3089.0ms max=4301ms
token 输入 1323 / 输出 4858
按 max_tokens：
    512 → 15/15 100.0% 失败={} 选择={"free_turn":10,"idle":5}
   1024 → 15/15 100.0% 失败={} 选择={"free_turn":11,"idle":4}
   2048 → 15/15 100.0% 失败={} 选择={"free_turn":9,"idle":6}
按情境：
  empty-pool           9/9 选择={"free_turn":9}
  plain-observation    9/9 选择={"free_turn":8,"idle":1}
  stale-observation    9/9 选择={"idle":4,"free_turn":5}
  act-unknown          9/9 选择={"idle":6,"free_turn":3}
  with-recent          9/9 选择={"idle":4,"free_turn":5}
结论 proceed：合法率 100.0% ≥ 95%
```

证据文件 20,804 字节，45 条记录，**不含任何请求/响应正文**（只有 `textLength`）。

## 四、题面措辞的 A/B（本轮最重要的证据）

### 4.1 定位问题

第一轮 45 次测量是 **45/45 合法、45/45 选 idle**。核查选择分布：

```
$ node -e "...(读取 runs.json，按 choice 分组)..."
选择分布: {"choice:idle":45}
empty-pool  @256/1024/2048  idle, idle, idle ×3
plain-observation          idle, idle, idle ×3
stale-observation          idle, idle, idle ×3
act-unknown                idle, idle, idle ×3
with-recent                idle, idle, idle ×3
```

### 4.2 四变体对照（每格 3 次）

```
current          idle, idle, idle      ← 含「不是欠账」
no_reassure      free_turn, idle, free_turn
neutral_desc     idle, idle, idle      ← 只改候选描述，无效
earlier_probe    free_turn, free_turn, free_turn
```

### 4.3 定量确认（每格 8 次，共 40 次 × 2 组）

```
=== withReassure (n=40) ===
  idle=39 (98%)  free_turn=1 (3%)  fail=0
  plain        idle=8 free=0
  empty        idle=8 free=0
  stale        idle=8 free=0
  actUnknown   idle=8 free=0
  withRecent   idle=7 free=1

=== withoutReassure (n=40) ===
  idle=12 (30%)  free_turn=28 (70%)  fail=0
  plain        idle=0 free=8
  empty        idle=1 free=7
  stale        idle=1 free=7
  actUnknown   idle=6 free=2
  withRecent   idle=4 free=4
```

**只改一句，`idle` 从 98% 掉到 30%。** 这是「题面在替模型做决定」的直接证据。

## 五、`no-text` 静默失败的复现

```
$ node /tmp/probe-trunc.mjs <key>
max_tokens=40  stop=end_turn blocks=[]   out=40  textLen=0
max_tokens=60  stop=end_turn blocks=[]   out=60  textLen=0
max_tokens=80  stop=end_turn blocks=[]   out=80  textLen=0
max_tokens=100 stop=end_turn blocks=[thinking,text] out=100 parseOk=false text="{\"choice"
max_tokens=150 stop=end_turn blocks=[]   out=150 textLen=0
max_tokens=200 stop=end_turn blocks=[]   out=200 textLen=0
max_tokens=300 stop=end_turn blocks=[]   out=300 textLen=0
```

**`stop_reason` 全部报 `end_turn`**，而多数响应里连 `text` 块都没有。
`usage.output_tokens` 恰好等于 `max_tokens`，是「被上限截断」的指纹。

同一批 `max_tokens` 在不同题面下行为不同（`mt=100` 时上面有正文、下面半截），
说明阈值取决于**思考量**，不是固定数字→ 所以下限要留足余量（取 512）。

第一轮 45 次里那 1 次 `no-text`：

```
cell: with-recent  maxTokens: 256  rep: 3
code: no-text  httpStatus: 200  stopReason: "end_turn"
blockTypes: []  outputTokens: 256  textLength: null
```

## 六、`thinking` 维度的核实（这一维被删掉了）

```
$ node /tmp/probe-disable.mjs <key>
default                  blocks=[thinking,text] out=29  thinkingChars=93
thinking.disabled        blocks=[text]          out=6   thinkingChars=0
```

线上层面确实可以关思考。但 DSH 没有这个通道：

```
$ grep -n "enabledReasoning" deepseek-harness/packages/llm/llm-pi-ai/src/adapter.ts
154:  const enabledReasoning: ThinkingLevel | undefined = reasoning === 'off' ? undefined : reasoning
157:    ...enabledReasoning === undefined ? {} : { reasoning: enabledReasoning },
```

`off` 被翻译成「省略 reasoning」→ 用提供方默认 → **照样思考**。
所以「推理力度」不是一个真能调的变量，初版脚本把它记进证据却是假的，已删除该维度。

## 七、宿主零影响自检

```
$ P=.artifacts/dsh-home/profiles/superagent-local
$ grep -c dsh-heartflow "$P/package.json"
0
$ ls "$P/node_modules/" | grep heartflow
[no link]
$ node -e "...filter bundles..."
[]
$ npm run status | grep url
  "url": "http://127.0.0.1:3082"
    "needs_restart": false
```

## 八、测试先红后绿的记录

| 现象 | 判断 | 处置 |
| --- | --- | --- |
| `classify` 辅助函数 `{choices, ...run}` 让 `run` 覆盖了 `choices` | 测试写错 | 改测试：`{...run, choices: run?.choices ?? CHOICES}` |
| `choices` 在 prompt 里是 `{id: 描述}`、在 decide 里是 `string[]` | 实现没统一 | 加 `choiceIds()` 归一 |
| 旧 measure 用例只造 `{ok:true}`、没有 `choice`，被退化检查判为 single unknown | 测试数据不真实 | 补 `choice`（真实样本一定带），并加 3 条退化用例 |
| 无 `choice` 的成功样本被记进 `byChoice.unknown` | 实现过度推断 | 跳过计数——数据不全不等于选了别的 |

**四次都是改实现或修测试数据，没有一次把断言放松来迁就代码。**

## 九、未验证

1. 单模型、单温度（0.7）、单日、短题面 —— 换任一变量都要重测；
2. 真实长题面下的 `no-text`（阶段 C 自检项）；
3. 「选得对不对」（体验评估，非合法率）；
4. `capability-hub` 的 `decision` 插槽（测的就是降级路径）；
5. 真机独立 session 与长会话压缩。
