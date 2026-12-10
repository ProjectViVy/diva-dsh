# 验收 v0.2.0（阶段 B）

> 本阶段同样**不改变宿主行为**。验收分两块：①看数字与结论是否可信；②自己复现一次。
>
> 本阶段有件**需要你判断**的事，在第 4 节——那句被我删掉的安慰话。

## 前置

- 不需要重启、不需要 `npm run setup`
- 需要 `$DSH_HOME/.credentials.yaml` 里有 `OPENDESIGN_API_KEY`（实测用的是它）
- 跑完整测量约 2–3 分钟、45 次调用、约 4.8k 输出 token

## 步骤

### 1. 跑测试

```sh
node --test tests/heartflow-*.test.mjs   # 期望 109/109
npm test                                  # 期望 fail 0
```

实测：

### 2. 看测量结论

打开 [`docs/heartflow/measurement.md`](../../../heartflow/measurement.md)，重点三处：

- §2 最终结果表：45/45、67:33、p50 2.05s
- §3 `max_tokens` 下限 512 的依据
- §6「这份结论的边界」——**这节比结论更重要**，它列了 5 条没被证明的东西

实测：

### 3. 自己复现一次

```sh
node plugins/dsh-heartflow/scripts/measure-decision.mjs --reps 1 --ladder 2048
```

期望：5 次调用、全合法、末尾打印选择分布。**如果某次出现 `no-text`，说明真实题面比夹具长、
余量不够**——那正是阶段 C 要加自检的原因。

实测：

### 4. 【需要你判断】那句被删掉的话

原本的 `system` 里有一句：

> 安静地过完这一刻是完整的选择，不是欠账；也不必每次都开口。

我写它是为了让「休息」不被当成消极。但实测（n=40，同模型同温度）：

| 题面 | `idle` | `free_turn` |
| --- | --- | --- |
| 含这句 | **98%** | 3% |
| 删掉 | **30%** | 70% |

**它把选择锁死了。** 所以我删了，并在代码注释里写明原因。

要确认的：**你希望她倾向「安静」还是「主动」？**

- 现在（删掉那句）是 67% 主动 / 33% 安静；
- 如果你觉得她应该更常自己做事，这个比例已经够高了；
- 如果你觉得她应该更安静些，**不要**用题面去压（那正是这一轮证明了的错法），
  而应该改 `design.md` §2.1 的频率参数，让「拍」本身更少。

实测：

### 5. 确认没碰宿主

```sh
P=.artifacts/dsh-home/profiles/superagent-local
grep -c dsh-heartflow "$P/package.json"          # 期望 0
ls "$P/node_modules/" | grep heartflow            # 期望无输出
npm run status                                    # 期望仍是 3082
```

实测：

### 6. 确认没碰别人的改动

```sh
git status --short
```

本阶段应只多出：

```
 M docs/heartflow/README.md
 M docs/heartflow/design.md
 M TODOLIST.md
?? plugins/dsh-heartflow/...（submodule 内，另有自己的 commit）
?? tests/heartflow-prompt.test.mjs
?? tests/heartflow-measure.test.mjs
?? docs/heartflow/measurement.md
?? docs/logs/2026-12-heartflow/v0.2.0-decision-json/
```

**不应出现**：`plugins/surfcore`、`deepseek-harness`、`superagent`、
`plugins/dsh-skin-manager`、`scripts/surfcore-loader.mjs`（工作区里别人的活）。

实测：

## 通过标准

1. 步骤 1 全绿；
2. 步骤 2 的数字与 `measurement.md` 一致；
3. 步骤 3 自己跑一次也全合法（若出现 `no-text`，如实记录——那是有效发现，不是失败）；
4. 步骤 4 你对「安静 vs 主动」的比例没有意见，或有意见但同意**不要用题面去压**；
5. 步骤 5、6 干净。

## 不通过怎么办

```sh
rm plugins/dsh-heartflow/src/flow/prompt.mjs plugins/dsh-heartflow/src/flow/measure.mjs
rm plugins/dsh-heartflow/scripts/measure-decision.mjs
rm tests/heartflow-prompt.test.mjs tests/heartflow-measure.test.mjs
git checkout -- docs/heartflow/README.md docs/heartflow/design.md TODOLIST.md
rm docs/heartflow/measurement.md
rm -rf docs/logs/2026-12-heartflow/v0.2.0-decision-json
```

## 阶段 C 开工前还差一件事

`docs/architecture.md` §17 不变量 5 写「每个自主行为都有 Superagent Ticket 和可追踪的准入依据」，
与心流「模型直接选择、不经 Ticket」（D1）在文字上冲突。这是产品契约层面的决定，我不替你定：

- **改架构文档措辞**（承认存在不经 Ticket 的自主行为），还是
- **心流改成产 Trigger 走 Superagent Policy 准入**（更符合现有架构，但多一层且与 D1 有张力）
