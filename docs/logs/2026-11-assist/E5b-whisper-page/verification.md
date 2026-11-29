# E5b · 验证记录

环境：Windows，`pwsh`，Node v24.14.1，仓库 `C:\Users\Administrator\Desktop\diva-dsh`。
所有命令在仓库根跑；`plugins/dsh-daily` 是子模块，改动只在其内两个文件。

## 1. 语法

```text
$ node --check plugins/dsh-daily/client.js
client check: 0

$ node --check tests/daily-client.test.mjs
test check: 0
```

## 2. 单测（改动面）

```text
$ node --test tests/daily-client.test.mjs
ℹ tests 98
ℹ pass 94
ℹ fail 0
ℹ skipped 4
exit 0
```

4 条 skip 是 E2/E3b 之前就有的（需要真实宿主/浏览器），不是本轮新增。

E4b 收工时这个文件是 89 条；本轮 +9 条悄悄话用例 → 98：

| 用例 | 管住什么 |
| --- | --- |
| 悄悄话页：三态与契约不符 | loading/failed/empty 三种脸色；失败带 `code`；缺 `whispers` 数组算失败不算空 |
| 悄悄话页：每条画全 + 受阻原因 + 无依据 | 类型/标题/正文/状态/时间/工单号；`blockedReason` 原文；空依据说「这条没有依据」 |
| 悄悄话页：依据展开/收起 | 默认不画来源，点开画来源/ref/时间/引文，再点收起 |
| 悄悄话页：接受幂等 | POST 体 `{action:'accept',id,idempotencyKey:'whisper_mail@v3'}`；刷新后重点仍是同一个键 |
| 悄悄话页：`duplicate:true` | 说「已经派过同一张工单」，不说又派了一次 |
| 悄悄话页：忽略一次 / 永久 | `scope:'once'` 与 `scope:'always'` 各发各的，文案分开 |
| 悄悄话页：动作矩阵 | 受阻不给接受；accepted/ignored 没有任何动作 |
| 悄悄话页：动作被拒 | 503 时 `code：message` 落在那一行，不报成功 |
| 悄悄话页纯函数 | 投影白名单、半条记录、无 ref 的依据不算依据、幂等键、动作矩阵、命令体 |

改写的旧用例（事实变了，断言跟着变）：

| 旧 | 新 |
| --- | --- |
| 「悄悄话页是占位：说清还没做、为什么现在不做」 | 「悄悄话页不再是占位：没有宿主就说读不到，不摆演示建议」（断言 `宿主没有响应`、无 `dl-g-card`） |
| 「交互：切标签会换页」里悄悄话断言 `dl-g-card` 一张 | 断言 `dl-sched-state` 一个、`dl-g-card` 零 |
| 「四个 tab 各自渲染」把悄悄话归 spec 组 | 悄悄话归数据页组（和任务/工作一样断言 `dl-sched-state`、无 `dl-g-root`） |
| 任务页 4 行夹具 / 目标 4 条夹具 | 6 行（补「已到期」「已错过」）/ 5 条（补「恢复后保留原因」） |

## 3. 回归（日常插件批量）

```text
$ node --test tests/daily-briefing-worker.test.mjs tests/daily-preference.test.mjs \
    tests/daily-job.test.mjs tests/daily-sources.test.mjs tests/daily-today.test.mjs \
    tests/daily-client.test.mjs tests/user-insight.test.mjs tests/user-insight-tool.test.mjs
ℹ tests 178
ℹ pass 174
ℹ fail 0
ℹ skipped 4
batch exit: 0
```

基线（E4b 收工时）168/164/0/4；差额 +10 全部是本轮悄悄话用例，其它文件零变化。

## 4. 变异检查

脚本：`.artifacts/assist-epic/e5b-mutation.ps1`（读 `e5b-mutations.json`；每条改
`client.js` 一处 → 跑单测 → 立刻从备份还原）。锚点是纯文本 `find/with`，还原用
`Copy-Item`，跑完断言基线仍是 94/0。

```text
BASE pass=94 fail=0 exit=0
S1 killed pass=93 fail=1 exit=1  duplicate 当成功（重复接受报「已接受」）
S2 killed pass=91 fail=3 exit=1  幂等键不稳定（每次点击都不一样）
S3 killed pass=92 fail=2 exit=1  忽略不带 scope（once/always 不区分）
S4 killed pass=92 fail=2 exit=1  缺 whispers 数组当空（不按契约不符失败）
S5 killed pass=93 fail=1 exit=1  受阻原因不上屏（泛化成没原因）
S6 killed pass=93 fail=1 exit=1  没有依据时不说（吞掉异常记录）
S7 killed pass=92 fail=2 exit=1  受阻的条目也给接受键
FINAL pass=94 fail=0 exit=0
SUMMARY killed=7 survived=0
```

E4b 的 W1–W6 复跑（因为本轮改了 `goalActionsOf` 的 blocked 分支与安排态派生，
必须确认旧断言仍有效）：

```text
base: pass 94 fail 0 exit 0
W1 完成闸门失效 → pass 92 fail 2 exit 1
W2 完成时丢掉勾选 → pass 93 fail 1 exit 1
W3 缺 goals 键就判失败 → pass 93 fail 1 exit 1
W4 互跳只切页、不落点 → pass 93 fail 1 exit 1
W5 动作失败不上屏 → pass 93 fail 1 exit 1
W6 投影接受半条记录 → pass 93 fail 1 exit 1
restored: pass 94 fail 0 exit 0
```

## 5. 没跑 / 跑不了的

- 真实浏览器：需要重启或刷新用户正在用的 3082 实例（本轮被要求不动它），所以悄悄话页
  在真 DOM 里的排版、480px 折行、依据展开后的高度都没核对。
- 端到端：`/dsh-assistant/api/whispers` 路由还没实现（E5 宿主），只有页面层用模拟响应
  验证了信封、幂等键与 `duplicate` 语义；真实"先登记幂等键再派工"未验。
- 全量 `npm test`：未由我跑。
