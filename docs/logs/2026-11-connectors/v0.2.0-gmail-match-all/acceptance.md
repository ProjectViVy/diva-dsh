# 验收：Gmail 不过滤模式（matchAll）

主人原话（2026-11-24 17:4x）：「得改 dsh-connectors 加个不过滤的模式…改吧，加不过滤模式，暂时切换到这个模式。」
范围：`plugins/dsh-connectors` 的 Gmail 来源；不改 settings 数据、不碰 `connectors/google.sqlite`、不重启 3082。

| 验收点 | 结果 | 证据 |
| --- | --- | --- |
| 不填主题、不填发件人也能启用监控 | 通过（单测） | `matchAll lets observation start without any filter…`：`{observeNewMail:true, matchAll:true}` 解析成功，任意标题/发件人均 `observed: true` |
| 三选一校验 | 通过（单测） | 空配置 / 只有空白（`'   '`）/ `matchAll:false` → 仍拒绝；`matchAll:true` / 有主题 / 有发件人 → 均通过 |
| 老配置行为不变 | 通过（单测） | `{pollSeconds:60, observeNewMail:true, subjectContains, fromAddress}` 解析结果与旧形状一致（`matchAll` 补成 `false`），主题/发件人过滤仍分别生效，空过滤仍被拒 |
| 只取新增（水位） | 通过（单测） | 第二次同步的 `/history` 请求带 `startHistoryId=100`、`historyTypes=messageAdded`、`labelId=INBOX`，且**没有** `q` 参数；基线 `/messages?q=after:…` 只出现一次 |
| 按消息 ID 去重 | 通过（单测） | 同一封 `m-1` 在连续两次 history 窗口里重复出现，`receive` 只被调用一次，`status().gmail.added === 0`，outbox 不重发 |
| 面板能出现开关 | 通过（代码契约） | 开关来自 `gmailSourceKind.fields` 的 `type:'switch'`；`superagent` 的 `settingsView` 直接透传 `fields`，`SourceField` 对 switch 有通用渲染，非 advanced 字段显示在设置卡主区 |
| 不改查询语句 | 通过 | `google-assistant.js` / `google-connection.js` 零改动（git diff 只有两个插件文件 + 测试） |
| 不写家目录、不动 3082 | 保持 | 本轮只跑 `node --test` 与 `npm test`，没有起停任何服务 |

## 重启后请主人/lead 验的四步

1. 来源设置里出现「不过滤：所有新邮件都送交规则评估」开关，打开并保存不报错（不再要求主题/发件人）。
2. `gmail_watch_status` 读到 `config.matchAll === true`，`policy` 里准入行标签显示「所有新邮件（不过滤）」。
3. 来一封新邮件后，状态里的「最近成功」推进，且同一封只出现一次（不会每次轮询重复上报）。
4. 关掉开关、填回主题或发件人，行为回到旧的过滤模式。

## 未验证

- 真实 Gmail 账号端到端（需要主人账号授权与真实新邮件）：上表 1–4 需在重启后按真实邮件确认。
- `matchAll` 与准入 `inferred` 组合后的实际派发频率与 worker 提示词表现：不在本轮范围。
