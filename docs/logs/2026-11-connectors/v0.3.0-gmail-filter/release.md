# 发布与回滚：v0.3.0 邮件筛选与人工入口

## 交付物

| 文件 | 变化 |
| --- | --- |
| `plugins/dsh-connectors/gmail-source.js` | 配置 v2（列表/排除/偏好）、`scope()` 三态判定、四个 rows 字段 + 偏好文本域、准入行三态标签、导出 `filterMode`/`validSender`/`filterLimits`/`defaultFilterPreference` |
| `plugins/dsh-connectors/mail-filter.js` | **新增**：prompt、解析清洗、合并、单轮生成、HTTP 无关的门面、`FilterError` |
| `plugins/dsh-connectors/index.js` | 新增 `GET/POST /dsh-connectors/api/google/mail-filter`，接 `orchestrator.settings` 与 `llm`/`agentDefaultModel` |
| `plugins/dsh-connectors/google-mail-tools.js` | `gmail_watch_status` 工具说明改成新键与三态语义 |
| `plugins/dsh-connectors/README.md` | 三种形态、两个入口、接口与失败码 |
| `plugins/dsh-connectors/client.js` | 一句指向文案（同类页面不新增请求） |
| `plugins/dsh-daily/client.js` | 新增 `MailFilterCard` 并挂到个人助手页；`MAIL_FILTER_API` / `MAIL_FILTER_MODE` |
| `tests/gmail-watch.test.mjs` | 7 → 10 项 |
| `tests/gmail-filter-plan.test.mjs` | **新增** 18 项 |
| `tests/daily-client.test.mjs` | +6 项 |
| `TODOLIST.md` | 新增 `DV-CON-002` |
| `docs/logs/2026-11-connectors/v0.3.0-gmail-filter/` | 本四件套 |

没有新依赖、没有改数据库结构、没有改 `superagent/` 与 `deepseek-harness/`；工作区未提交 git（按约定）。

## 生效方式

**要重启一次宿主**：`gmail-source.js` / `index.js` / `mail-filter.js` 是宿主插件代码，`client.js` 是客户端插件代码。

```
npm run stop
npm start
npm run status      # 端口可能变，面板地址以它为准
```

重启会中断当前会话，配置与会话状态都在 `.artifacts/dsh-home`，不丢。
**不需要**重建 Superagent 前端：来源卡的表单按插件下发的 `fields` 渲染，重启后自动多出四个条件字段。
**不需要**迁移 settings：老配置的 `subjectContains` / `fromAddress` 读时折叠，新键缺省安全。

## 本轮要落的配置（由生成器写，不由人肉写）

重启后，在「个人助手 → 邮件筛选」点一次「更新筛选」，生成的形状预期是：

```json
{"source:gmail": {"enabled": true, "config": {
  "pollSeconds": 60,
  "observeNewMail": true,
  "matchAll": true,
  "subjectAny": [],
  "fromAny": [],
  "excludeSubjectAny": ["促销", "..."],
  "excludeFromAny": ["twitter.com", "..."],
  "filterPreference": "评估对用户高价值的，忽略任何营销和社交媒体通知。",
  "filterUpdatedAt": "2026-11-25T…Z",
  "filterReason": "…",
  "filterWarnings": ["…"]
}}}
```

条件以模型实际输出为准：保存前会走 `gmailSourceKind.schema`，不合法就整次不写。
想手工改：`orchestrator_read` 读 `settings/source:gmail` 拿 revision，`orchestrator_settings_save` 写回。

## 回滚

`plugins/dsh-connectors/` 与相应测试文件都**没有被根仓库跟踪**，且本轮会话里 `git` 不可用（`dubious ownership` + 沙箱拒绝 pipe），
所以没有自动反向补丁。改动前的原文备份在：

```
.artifacts/connectors-filter-backup/
├─ gmail-source.js        ← 拷回 plugins/dsh-connectors/
├─ index.js               ← 拷回 plugins/dsh-connectors/
├─ google-mail-tools.js   ← 拷回 plugins/dsh-connectors/
├─ gmail-watch.test.mjs   ← 拷回 tests/
└─ NOTES.md               ← 另外三处（mail-filter.js / 两个 client.js / README）的反向改法
```

**回滚顺序**：

1. 先把 `source:gmail` 的配置改回旧形状，再回滚代码：
   ```json
   {"source:gmail": {"enabled": true, "config": {
     "pollSeconds": 60, "observeNewMail": true, "matchAll": true, "subjectContains": "", "fromAddress": ""}}}
   ```
   否则旧 schema 会把新键当未知字段，来源解析失败回落到默认配置（等于停用监控）。
2. 拷回上面四份文件，按 `NOTES.md` 反向改另外几处，删掉新增的 `mail-filter.js` 与 `tests/gmail-filter-plan.test.mjs`。
3. `npm run stop && npm start`。

回滚后 `tests/gmail-watch.test.mjs` 应回到 7 项通过（旧基线），`tests/daily-client.test.mjs` 里「邮件筛选」六项会失败（用例还在、功能没了）——一并删掉那六项。
