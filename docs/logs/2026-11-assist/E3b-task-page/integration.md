# E3b · 个人助手页面接入格式（任务页定稿，E4/E5/E6 照抄）

状态：定稿（task-8）。页面层：`plugins/dsh-daily/client.js`。
数据层：`plugins/dsh-assistant` 的 `/dsh-assistant/api/*`（E1 已注册，形状按冻结契约 §4/§8）。
这一页是**四页里的第一页**：工作（E4 的 goals 也许另开页）、任务、悄悄话、追溯都按本文加。

> 一句话：**一页 = 一个自包含组件 = 五段**（传输 / 读取 / 骨架 / 投影 / 动作）。
> 不加缓存、不写盘、不摆假数据；空态与失败态必须长得不一样。

## 1. 页签容器

`DailyPage` 里的 `TABS` 数组管页签，切换只改组件 state，不碰路由、不碰宿主：

```js
const TABS = [
  { id: 'today', label: 'Today' },     // worker 写的卡（/dsh-daily/api/today）
  { id: 'tasks', label: '任务' },       // 本页：/dsh-assistant/api/state
  { id: 'whisper', label: '悄悄话' },   // E5：/dsh-assistant/api/whispers
];
...
tab === 'tasks' ? h(TasksView, null) : null
```

- 每个页面是**自包含组件**（自己的 `useAssistPage`、自己的动作 state），不把数据提到 `DailyPage`。
  这样 E4/E5/E6 加页只加一个文件内段落 + `TABS` 一行 + 一行 `h(...)`，不牵动 Today。
- 组件只在页签激活时挂载；切走即卸载（读取也停）。不预取其它页。
- 路由不让 dsh-daily 代理：页面直接打 `/dsh-assistant/api/*`（契约 §8 同源护栏在 dsh-assistant 里）。

## 2. 传输：`assistCall(path, body?)`

```js
const ASSIST_API = '/dsh-assistant/api';

const reply = await assistCall('/state');                  // GET
const reply = await assistCall('/schedules', { ... });     // POST JSON
```

只回两种形状，**永不抛**：

| 情况 | 返回 |
| --- | --- |
| 200 且 `body.ok === true` | `{ ok: true, status, body }` |
| 4xx/5xx 或 `body.ok !== true` | `{ ok: false, status, code, message }`（`code` 取宿主原值；缺省 `bad_response`，`message` 缺省 `HTTP <status>`） |
| 浏览器里没有 `window.fetch` | `{ ok: false, status: 0, code: 'no_host', message: '宿主没有响应：这个页面没连到宿主。' }` |
| fetch 抛（断连） | `{ ok: false, status: 0, code: 'unreachable', message: '宿主没响应或接口不可达。' }` |

所以页面里**没有 try/catch**；失败只有一种处理：把 `code` 与 `message` 原文交给 UI。

## 3. 读取：`useAssistPage(load)`

```js
const { view, refresh } = useAssistPage(fetchScheduleState);
// view = { state: 'loading'|'ready'|'failed', data, error }
```

- 挂载时读一次；`refresh()` 再读一次（内部是 attempt 计数，effect 依赖它）。
- 刷新期间若 `data` 已存在就保持 `ready`，旧内容不清空（不闪白）；首次读是 `loading`。
- `load()` 返回的 `data` **就是宿主投影**，页面不补默认值、不缓存到别处。
- `alive` 挡住竞态：连点刷新时先回来的旧结果不盖新的。

**三态语义（必须分开）**：

| 态 | 触发 | 文案 |
| --- | --- | --- |
| `loading` | 首次读取未落地 | 「正在读取…」 |
| `failed` | 没连上宿主 / `ok:false` / 契约不符（见 §4） | 「宿主没有响应」或「读取失败（`code`）」+ `code：message` + 重试 |
| `empty` | `ready` 且投影为空列表（**宿主明确说没有**） | 每页自己的空态句，如「还没有任何安排…」 |

禁止：拿空数组冒充失败；拿骨架当空态；失败页里摆假行。契约不符（应有字段没有）**一律算 failed**，
不算 empty——empty 只能来自宿主返回的空列表。

## 4. 投影：白名单取字段

```js
const rows = scheduleRowsOf(reply.body);   // null = 契约不符（按 failed 处理）
```

- 只认白名单字段，其它忽略；半条记录（缺 `id`/`title`）直接跳过，不画半个。
- 不认的枚举值映射成显式「未知」，不猜（`status: 'unknown'` + 「未知状态」，也不给动作）。
- 形状不对就回 `null`，由 `fetchScheduleState` 变成 `{state:'failed', error:{code:'bad_response',…}}`。

每个接口 → 投影函数 → 页面数据，一对一命名：
`GET /state → scheduleRowsOf()`、`GET /goals → goalRowsOf()`（E4）、`GET /whispers → whisperRowsOf()`（E5）。

## 5. 骨架：`AssistFrame`

```js
h(AssistFrame, { title:'任务', note:'调度实现：memory', view, empty: rows.length === 0, emptyText:'…', onRefresh: refresh },
  [页面自己的内容])
```

- 页头：标题 + 可选副标（本页放 `adapter`，说清用的是哪个调度实现）+ 刷新（读取中 disabled）。
- 三态由骨架统一画；页面只给 `empty` 与 `emptyText`。
- `children` 只在 `ready && !empty` 时渲染。

## 6. 动作：POST + 逐行错误，不吞

```js
assistCall('/schedules', { action:'pause', id, expectedVersion })
```

- 请求体照契约 §8：`{ action, id, expectedVersion, at?, input? }`；
  - `pause` / `cancel`：`{action, id, expectedVersion}`
  - `resume`：同上，**单次规则**才带 `at`（周期规则带 `at` 会被宿主拒：「周期规则不能指定单次时刻」）
  - `reschedule`（页面「改期」）：`{action:'upsert', input:{id, expectedVersion, kind, title, instruction, timeZone, rule:{type:'at', at}, goalId?, adapter?.sessionId?}}`
    —— 原字段整条回传（宿主 `updateRecord` 需要完整输入），`sessionId` 只在记录里有时带上（DSH 适配器必需）。
- 按钮按状态矩阵渲染（§7），**不支持的按钮不渲染**，不是 disabled 摆着。
- 动作期间：该页所有动作按钮 disabled，触发按钮显示 `…`。
- 失败：`code` 与 `message` 原文落在**那一行**（`.dl-sched-note`：「操作没成功（code）：message」），
  不说「已提交」；同时 `refresh()` 重读，避免拿着过期 `version` 反复撞 `version_conflict`。
- 成功：顶部一条「暂停已提交：<标题>」（`.dl-assist-msg`）+ `refresh()`。
- 单次时间输入：`datetime-local` 的本地值经 `isoFromLocalInput()` 转 ISO（带 `Z` 偏移）；
  空值/坏值不派动作，行上报「时间没填完整」——不在客户端编时间。

## 7. 状态与动作矩阵（Scheduler 记录状态）

| 记录 `status` | 页面词 | tone | 渲染的动作 | 依据 |
| --- | --- | --- | --- | --- |
| `active` | 已安排 | ok | 改期\*、暂停、取消 | §4：active 可 pause；`at` 规则可 upsert 改 rule |
| `paused` | 已暂停 | warn | 恢复、取消 | §4：resume 只接受 paused；周期恢复不能带 `at` |
| `cancelled` | 已取消 | danger | 无 | §4：cancelled 不可更新 |
| `completed` | 已完成 | ok | 无 | §4：completed 不可 cancel |
| 其它/未知 | 未知状态 | warn | 无 | 不猜 |

\* 改期只在 `rule.type === 'at'` 且有 `instruction`/`kind`/`timeZone` 时渲染：周期安排的下一次
由规则本身决定，改周期要改 `rule`，那是另一种交互（不摆按钮比摆一个会改错语义的按钮好）。

## 8. 测试怎么打桩（`tests/daily-client.test.mjs`）

仓库没有 jsdom 依赖（查过 `package.json` 与全部 `tests/*.mjs`），沿用本文件既有的**假 React 页
挂载器**：`paint(组件)` 画、effect 手动跑、`settle()` 等异步落地、`whole(nodes)` 取整页文字。

```js
function stubScheduleApi({ state, stateStatus, action, actionStatus })  // 只挂 /state 与 /schedules
async function openTasks()      // 挂载：paint → 跑 effect → settle → 再画
async function repaintTasks()   // 动作后：等动作落地 → 画一次登记刷新 effect → 跑 effect → 等 → 画
```

两条容易踩的坑（写进测试注释了）：

1. `paint()` 开头会清空 `pendingEffects`；**动作后的刷新 effect 必须先画一次才会登记**，
   不能先跑 effect 再画（否则刷新请求永远不发，测试假绿）。
2. `flatten()` 展开函数组件时要把 `children` 补进 props（真 React 就是这么传的），
   否则 `h(AssistFrame, props, child)` 的 child 在假宿主里丢失。

必须覆盖的断言（E4/E5/E6 每页至少这几条）：
三态分开（loading / 宿主没响应 / 空，且互不冒充）→ 投影字段到位 →
不可用按钮不渲染 → 动作 POST 体正确（含 `expectedVersion`）→ 成功后重读 →
失败把 `code/message` 显示出来且不说成功 → 契约不符按失败算。

## 9. 给 E4/E5/E6 的接入清单

1. `TABS` 加一项；`DailyPage` 加一行 `h(XxxView, null)`；组件放本文件新段落，段头注释写
   「数据来自哪个接口、三态怎么分」。
2. 写 `xxxRowsOf(body)`（白名单）与 `fetchXxxState()`（三个分支：fail / 契约不符 / ready）。
3. 动作：`xxxCommand(row, action, at?)` 拼体 + `runXxxAction()` 返回 `{ok, code, message}`；
   页面里逐行 `busy` 与 `errors`，成功/失败都 `refresh()`。
4. 样式复用 `.dl-assist-head/.dl-assist-pill/.dl-assist-msg` 与 `.dl-sched-state/.dl-sched-list`；
   新类加在本文件 CSS 的「个人助手 · 任务页」段之后，并按 680px 断点补一条。
5. 测试照 §8 打桩，别新建假数据模块、别让 GitHub/真实宿主进测试。

## 10. 契约缺口与偏差（需要 Lead 裁决/补文档，页面未改 API）

1. **§9 状态词表与记录状态不是一套**：§9 是 `scheduled/waiting/running/succeeded/failed_retryable/
   failed_terminal/cancelled/missed`（条目执行态），Scheduler 记录只有 `active/paused/cancelled/completed`。
   本页用记录状态 + 中文词（§7），动作矩阵由 §4 状态机推出。请契约补一行映射，或明确 §9 只用于
   work/ticket 条目、安排页用记录状态。
2. **POST 信封未冻结**：契约 §8 只写 `POST(upsert|pause|resume|cancel)`。页面按 E1 的
   `dispatchCommand` 用 `{action, id, expectedVersion, at?, input?}`，建议把这一行写进契约。
3. **关联目标只有 `goalId`**：`/api/goals` 归 E4，本页先显示 id；E4 落地后按 id 查标题即可，页面接口不变。
4. **改期只支持单次规则**（§7 脚注）：周期改期需要 rule 编辑器，留到后续；不是漏做。
5. **未验证**：没重启 3082、没在真宿主里看过这一页（面板观感、真实点击、`adapter: 'dsh'` 下
   upsert 带 `sessionId` 的往返）。页面逻辑与请求体由 mock 覆盖，真链路等 E1 真适配器落地后一起验。
