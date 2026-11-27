# v0.2.0 dsh-connectors：Gmail「不过滤」监控模式（matchAll）

## 一句话

Gmail 来源新增显式开关 `matchAll`：打开后不填主题关键词、不填发件人，也能启用监控，所有新邮件都送交规则评估。
轮询仍走原来的增量通道（Gmail history 游标），只取上次水位之后的新邮件，并按消息 ID 去重，不会每轮重扫全库、也不会重复上报同一封。
老配置（没有这个字段）行为完全不变。

主人原话（2026-11-24 17:4x）：「得改 dsh-connectors 加个不过滤的模式…改吧，加不过滤模式，暂时切换到这个模式。」

## 方案与依据（多·快·好·省）

**最简方案**：只加一个配置字段，不动轮询与存储。
① 配置多一个布尔 `matchAll`（默认 `false`）；
② 校验从「必须有主题或发件人」改成「`matchAll === true` 或主题非空或发件人非空」三选一（`gmail-source.js` 的 `parseConfig`）；
③ 匹配函数 `scope()` 在 `matchAll` 为真时直接放行；
④ 面板靠 `fields` 数组声明式渲染 —— 加一条 `type: 'switch'` 就在来源设置里出现开关，`superagent` 的 `SourceField` 本来就支持 switch，**不用改前端、不用重建 superagent**。

**备选（未采用）**：`mode: 'all' | 'filtered'` 枚举字段。语义更分明，但要给老配置做迁移（缺字段时推断成 filtered）、面板换成下拉、`settings-history` 的差异展示也要跟着改；对于一个「先切过去用」的开关没有收益。

**依据**：过滤条件**从来不在 Gmail 查询里**（`syncInbox` 走 history API，过滤发生在 `scope()` 的准入判断），所以「不过滤」本质上只是放开校验与放行匹配，不需要新的查询路径、不需要新表、不需要全库扫描。

## 新字段与行为

`source:gmail` 的 `config.matchAll`（布尔，默认 `false`）：

| 场景 | 结果 |
| --- | --- |
| `observeNewMail: true` + `matchAll: true`，无主题无发件人 | 允许保存，所有 INBOX 新邮件都进评估 |
| `observeNewMail: true` + 主题或发件人非空，`matchAll` 缺省/`false` | 与以前一致：两个条件同时满足才进评估 |
| `observeNewMail: false` | 与以前一致：允许空过滤（来源停用状态） |
| 老配置（配置文件里没有 `matchAll` 键） | 解析成 `false`，校验、匹配、查询全部沿用旧行为 |
| `matchAll` 同时填了主题/发件人 | 以 `matchAll` 为准，过滤条件被忽略 |

校验在 `plugins/dsh-connectors/gmail-source.js` 的 `parseConfig()`（即 `gmailSourceKind.schema`，保存与加载都经过它）：
`observeNewMail && !matchAll && !subject && !from` 才拒绝；新错误文案「启用 Gmail 监控前请填写主题关键词、发件人邮箱，或打开「不过滤」」。

## 查询与去重（本轮没改，确认已满足要求）

- **查询**：`google-assistant.js` 的 `syncInbox(cursor, commit)` 用 Gmail history API
  `GET /gmail/v1/users/me/history?startHistoryId=<上次游标>&historyTypes=messageAdded&labelId=INBOX`，
  逐页消费 `messagesAdded`，只取**自上次水位之后**新进 INBOX 的邮件；游标 `historyId` 每次同步后写进 `state` 表。
  首次或游标失效（404）才走 `baseline()`：`q=after:<epoch 7 天前>&labelIds=INBOX&maxResults=50`，且 `backfill: true` —— 只落库、不派发。
  过滤条件（主题/发件人）不在这个查询里，所以「不过滤」也不会让查询变宽，更不会全库重扫。
- **去重**：三层，都按消息 ID。
  ① history 游标保证只取增量；同一页内还有 `seen` Set 防重。
  ② `messages(account, id)` 主键 `INSERT OR IGNORE`，`capture()` 用 `saved.changes` 判断是否新消息 —— 重复邮件 `changes = 0`，不会进 outbox。
  ③ `gmail_outbox(account, id)` 主键 `INSERT OR IGNORE`，派发成功才删；trigger id = `sha256(gmail, account, messageId)`。

## 改了什么

- `plugins/dsh-connectors/gmail-source.js`
  - `parseConfig`：允许键加 `matchAll`、类型校验、三选一校验、返回对象带 `matchAll`。
  - `fields`：新增 `matchAll` 开关（`type: 'switch'`，非 advanced，hint 说明会忽略两个过滤条件且不会重复上报）；两个过滤字段的 hint 补「打开不过滤时忽略此项」。
  - `scope()`：`matchAll === true` 时主题/发件人一律视为匹配。
  - `policy.rows()`：不过滤时准入行标签改成「所有新邮件（不过滤）」；`description` 补一句两种模式。
- `plugins/dsh-connectors/google-mail-tools.js`：`gmail_watch_status` 的工具说明补 `config.matchAll=true` 的用法，后续会话的 agent 知道有这个开关。
- `tests/gmail-watch.test.mjs`：3 → 7 项（新增四组断言，见 verification.md）。

`client.js` 没有这个设置（它只是「技能与连接器」的目录页），所以没动。

## 还没做 / 未验证

1. **保存与切换由 lead 用 `orchestrator_settings_save` 做**：本轮没碰 settings 数据、没碰 `connectors/google.sqlite`。
2. **要重启一次宿主才生效**（插件是常驻进程）；面板前端不用重建，重启后来源设置里就会多出这个开关。
3. 未用真实 Gmail 账号跑「不过滤 + 真实新邮件 → 推断评估 → worker」的端到端：本地单测用假 fetch 验证了增量与去重，真实账号链路等重启后按 acceptance.md 验。
