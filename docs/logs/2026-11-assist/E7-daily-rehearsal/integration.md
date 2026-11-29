# E7 · 接线与契约变化

对应任务：task-15。本轮只动 `plugins/dsh-daily` 内三处投影与一处文案，不动路由形状（E2 已定）。

## 1. 变了的接口字段（都是加法，旧读法不受影响）

| 位置 | 变化 | 谁用 |
| --- | --- | --- |
| `runBriefingWorker` 返回值 | 新增 `stats{mail,web,topics}`；空结果时 `complete:false` 且多一条 `{source:'digest'}` warning | `job.js`、预演脚本 |
| `daily/<date>.json` | 新增 `digestStats{mail,web,topics}`（`daily/` 是内部产物，不进 commit） | `readBrief` |
| `readBrief` 的 digest 行 | 新增 `basis{kind,text?,id?}`（只放行这三个字段） | `/dsh-daily/api/today` → 页面 |
| `readBrief` 返回值 | 新增 `digestStats` | 页面空推荐文案 |
| `digest-state.json` | 空推荐时 `lastError` 写「空结果：搜索 N 条、邮件 M 条（本次没有生成推荐）」 | `/status`、真宿主对账 |
| `client.js` `briefOf` | 新增 `digestStats`、digest 行 `basis`；`emptyDigestText()` 新函数 | 「想了解」区 |

路由本身（`GET /today`、`POST /run`、`POST /config`、`POST /user-insight/dismiss`）**形状未变**。

## 2. 为什么「空推荐」必须显式

原来 worker 在「邮件与搜索都空」时直接 `return {digest: []}`，作业层按成功处理：`lastError:null`、
`lastCompleteAt` 前移、页面显示「没有找到合适的推荐」。三处都在撒谎——用户看到的空白既可能是
「今天确实没有值得推的」，也可能是「搜索根本没东西」，而这两种在页面上长得一样。

改法：
1. worker 早退时 `complete:false` + 一条 `digest` warning（带搜索/邮件条数），不再动游标；
2. 作业层把同一条事实写进 `digest-state.lastError`，便于对账；
3. 页面拿到 `digestStats` 就写「今天没有值得推荐的（搜索 N 条、邮件 M 条） · 主题：…」，
   没有 stats 才退回旧文案（兼容老产物）。

## 3. 为什么 `basis` 要独立于 `why`

`why` 是人读的一句话，可能被编辑模型改写；`basis` 是**确定性**依据（跟着选题走，非模型生成），
是「每条推荐有依据」这条 Epic 验收的机器可判定形态。worker 一直在写，`readBrief` 的白名单把它丢了。
现在只放行 `kind/text/id`：`kind` 决定文案（纠正 / 观察 / 关注主题），`id` 用来回指被否定的观察，
其余字段一律不投影（避免内部对象漏到页面）。

## 4. 与其它 Epic 段的关系

| 段 | 关系 |
| --- | --- |
| E2 偏好闭环 | 本轮验的就是 E2 的投影在真实例上成立（dismissed 掉主题、新主题进前 3 带 interest 依据） |
| E3 / E3b 任务页 | 第 4 段给 `state`/`overdue` 的真宿主证据；页面「宿主优先」是 E3 契约 §4 的实现 |
| E4b / E5b | 未涉及（本轮不碰工作页与悄悄话） |
| E6b 追溯页 | 未涉及 |
| host-orchestration | `/state` 缺 `missedSlot`（契约 §4 有），本轮只记录不改；补投影归他们 |
| 真宿主那一轮 | 需要 3082 重启窗口；重跑 `POST /run {kind:'digest'}`，读 `digestStats` 与 Today 的 `basis` |

## 5. 刻意没做

- 没给「公开搜索」加自造兜底（不许拿示例数据填推荐区）；
- 没改 `/today` 的响应形状（页面仍按 `brief` 读）；
- 没碰 `plugins/dsh-assistant/**`、没碰真实 home、没有 git 提交。
