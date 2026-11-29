# E6b · 验证记录

环境：Windows，`pwsh`，Node v24.14.1，仓库 `C:\Users\Administrator\Desktop\diva-dsh`。
命令都在仓库根跑；`plugins/dsh-daily` 是子模块，改动只在其内两个文件。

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
ℹ tests 108
ℹ pass 104
ℹ fail 0
ℹ skipped 4
exit 0
```

4 条 skip 是 E2 起就有的（需要真实宿主/浏览器），不是本轮新增。

E5b 收工时这个文件是 98 条；本轮 +10 条追溯用例 → 108：

| 用例 | 管住什么 |
| --- | --- |
| 三态与契约不符 | 读取中 / 失败带 code / 缺 `degraded` 按失败算，不画半条链 |
| 完整链 | 节点标题与 id、上游两条、下游工单与回执、执行态词表、没有断点就不摆断点块 |
| degraded | 「这条链有断点」+ 逐条点名「这张工单/这个目标的记录找不到了」+ 已有字段照常 |
| degraded 但 missing 空 | 照实说「没说缺哪几处」，不编引用 |
| unknown 不猜 | `unknown` 画「未知」、词表外的词画原词、不显示重试键 |
| 重试入口 | 只有 `failed_retryable` 有键；POST 到 `/orchestrator/api/tickets/tkt_9/retry` 且带 `x-orchestrator-request: 1`；成功后重读追溯 |
| 重试被拒 | `notRetryable` 落在那一行，不报成功 |
| 纯函数 | `traceOf` 白名单与五键校验、半条引用、重试条件、状态词、缺口文案单位 |
| 三入口 | 任务行 6 个、目标详情 1 个、悄悄话 5 个入口，type/id 各自对 |
| 面板在页签里 | 页签仍 4 个；打开时 `dl-ctx-page[data-hidden]`；按 type/id 去问；返回后页面回来 |

## 3. 回归（日常插件批量）

```text
$ node --test tests/daily-briefing-worker.test.mjs tests/daily-preference.test.mjs \
    tests/daily-job.test.mjs tests/daily-sources.test.mjs tests/daily-today.test.mjs \
    tests/daily-client.test.mjs tests/user-insight.test.mjs tests/user-insight-tool.test.mjs
ℹ tests 188
ℹ pass 184
ℹ fail 0
ℹ skipped 4
batch exit: 0
```

基线（E5b 收工时）178/174/0/4；差额 +10 全部是本轮追溯用例，其它文件零变化。

## 4. 变异检查

脚本：`.artifacts/assist-epic/e6b-mutation.ps1`（读 `e6b-mutations.json`；每条改 `client.js` 一处 →
跑单测 → 立刻从备份还原）。锚点是纯文本 `find/with`，跑完断言基线仍是 104/0。

```text
BASE pass=104 fail=0 exit=0
W1 killed pass=102 fail=2 exit=1  降级块不画（missing 不显式列出）
W2 killed pass=102 fail=2 exit=1  认不出的状态猜成「成功」
W3 killed pass=103 fail=1 exit=1  终局失败也给重试键
W4 killed pass=102 fail=2 exit=1  缺 degraded 不按契约不符失败
W5 killed pass=103 fail=1 exit=1  重试不带 x-orchestrator-request 头
W6 killed pass=103 fail=1 exit=1  重试失败当成功
W7 killed pass=102 fail=2 exit=1  任务行不摆追溯入口
FINAL pass=104 fail=0 exit=0
SUMMARY killed=7 survived=0
```

前两轮的变异也复跑过（本轮动了 `AssistFrame` 头部、任务行动作行、悄悄话动作行，
必须确认旧断言没被改软）：

```text
E5b S1–S7: 7 条全 killed，FINAL pass=104 fail=0
E4b W1–W6: 6 条全 killed，restored pass=104 fail=0
```

## 5. 上游路由核对（只读）

重试口不是新造的，读了上游源码确认：

```text
superagent/src/app/http.ts:193
  'POST tickets/:id/retry': ({ params }) => { const id = ticket(params.id); runtime.engine.retryTicket(id); return { retried: true } }
superagent/src/core/tickets.ts:168
  retry(ticketId) { const ticket = this.require(ticketId); ... if (!canRetry(ticket) || !latest) throw new UserError('notRetryable'); ... }
```

页面因此认 `{retried:true}` 与 `{ok:true}` 两种成功形状；失败优先读 `code`、其次 `error`、再退 HTTP 状态。

## 6. 没跑 / 跑不了的

- 真实浏览器：需要重启或刷新用户正在用的 3082 实例（本轮被要求不动它），所以追溯面板的排版、
  480px 折行、长链滚动都没核对。
- 端到端：`/dsh-assistant/api/trace` 还没实现（E3 宿主），页面只用模拟响应验证了投影、降级与三态。
- 真实重试：没有对用户真实工单点过一次重试（那会真的改用户工单）；只验证了请求形状、头、以及
  成功/失败两种回执的显示。
- 全量 `npm test`：未由我跑。
