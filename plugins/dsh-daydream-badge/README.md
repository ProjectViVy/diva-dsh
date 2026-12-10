# dsh-daydream-badge

聊天每轮回复底部的一行小字（与用量行同座：`conversation.chat.turnTail`，order 15）。
它只说进化（Evolution）**已经发生过**的事，不写任何东西、不跳转、不点击。

```
3 候选待批        已精炼 · 3 分钟前 +2 / -1        白日梦：无事可记
```

## 状态与优先级

同一时刻只显示一条，自上而下取第一个成立的：

| 顺序 | 条件 | 文案 | 点击 |
| --- | --- | --- | --- |
| 1 | `GET /dsh-evolution/api/approvals` 的 `items` 里 `kind === 'skill'` 的数量 > 0 | `N 候选待批` | 不可点击；批准仍去「进化 → 审批」 |
| 2 | 最近一次 refinement 的 `committedAt` 在 10 分钟内，且 `sessionKey` 等于当前会话 | `已精炼 · <相对时间>`，`applied`/`rejected` 非零时附 `+a / -r` | 不可点击 |
| 3 | `gate.lastAt` 在 10 分钟内：`lastVerdict` 为 `rejected` → `白日梦：无事可记`；为 `approved` → `白日梦：已产出` | 同上 | 不可点击；`title` 带 `lastReason` |
| 4 | 以上都不成立 | 不渲染（返回 `null`，不占位） | — |

`v1` 只按时间窗判断，不做「第几轮被审到」的精确映射：判定与提交各自带时间戳，
把判定硬套到某一轮就等于猜。

## 数据来源

同源、只读，不需要额外鉴权；两个接口都属于 `dsh-evolution`，本插件不新增路由。

| 数据 | 接口 | 用到的字段 |
| --- | --- | --- |
| 门（gate）与精炼历史 | `GET /dsh-evolution/api/daydream` | `gate.{lastVerdict,lastAt,lastReason}`、`refinements[].{sessionKey,committedAt,applied,rejected,summary}` |
| 待批候选 | `GET /dsh-evolution/api/approvals` | `items[]` 里 `kind === 'skill'` 的条数 |

- 两次读取并发进行，任一次失败就整条不显示（静默，不报错）。
- 所有挂载中的轮次尾部共享一份 3 秒缓存，同一路径的并发读取会加入已在途的请求，
  所以一轮结束不会各自打一次接口；失败不缓存，下一次挂载重试。
- 进化插件缺失或还没起来时，标签就是不出现，聊天页面不受影响。

## 安装 / 卸载

本插件是主仓插件，注册走 `componentPackages()`（`npm run setup:components`）：

```sh
npm run stop
npm run setup:user-plugins     # 先清掉旧 user-plugins/daydream-badge 的残留 link
npm run setup:components       # 再登记 plugins/dsh-daydream-badge
npm start
```

顺序很重要：旧实现从 `user-plugins/` 退役后，profile 里仍留着指向已消失目录的
`dsh-daydream-badge` link，`setup:components` 会把它当成「同名但指向别处」而拒绝；
`setup:user-plugins` 负责清理这条残留。

卸载：`npm run stop && npm run setup:components` 不再包含它（或
`dsh plugin --profile superagent-local remove dsh-daydream-badge`）。

## 边界

- 页面上只有一条静态的文字行，没有内联样式对象：样式是一张按 id 安装一次的
  样式表（`dsh-daydream-badge-css`），随插件 fiber 一起移除。
- 只用 `data-daydream-badge` 一个属性暴露状态（`candidates` / `refined` / `gate`），
  给测试用，不暴露内部结构。
- 替代已退役的 `user-plugins/daydream-badge`（读的是旧窗口引擎的 `/daydream` 语义）。
