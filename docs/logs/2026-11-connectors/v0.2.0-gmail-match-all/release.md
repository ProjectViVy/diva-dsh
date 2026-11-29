# 发布与回滚：v0.2.0 Gmail 不过滤模式

## 交付物

| 文件 | 变化 |
| --- | --- |
| `plugins/dsh-connectors/gmail-source.js` | +`matchAll` 字段、三选一校验、`scope()` 放行、准入行标签、开关声明、描述补文 |
| `plugins/dsh-connectors/google-mail-tools.js` | `gmail_watch_status` 说明补 `matchAll=true` 用法 |
| `tests/gmail-watch.test.mjs` | 3 → 7 项 |
| `docs/logs/2026-11-connectors/v0.2.0-gmail-match-all/` | 本四件套 |

没有新增文件、没有新依赖、没有改数据库结构（`messages` / `gmail_outbox` 表原样）；`client.js` 未改。
工作区未提交 git（按约定）。

## 生效方式

**要重启一次宿主**：`gmail-source.js` 是插件代码，DSH 宿主启动时加载。

```
npm run stop
npm start
npm run status      # 记下新端口，面板地址会变
```

影响：主人的面板断一次，会话与配置不丢（状态都在 `.artifacts/dsh-home`）。
**不需要**重建 Superagent 前端：来源设置的表单是按插件下发的 `fields` 渲染的，重启后自动多出这个开关。
**不需要**改任何 settings 数据：字段默认 `false`，老配置加载后行为不变。

## 建议保存的配置（由 lead 用 `orchestrator_settings_save` 执行）

```json
{"source:gmail": {"enabled": true, "config": {
  "pollSeconds": 300,
  "observeNewMail": true,
  "matchAll": true,
  "subjectContains": "",
  "fromAddress": ""
}}}
```

配套的准入仍要 `policy.sources.gmail.admission["new-mail"].unaddressedUnlisted`… 以 `orchestrator_read` 读到的键名为准，
目标是把「新邮件 → 名单外、未点名」设成 `inferred`，否则派发会被准入挡掉（这部分不在本轮改动内）。

保存后 `config.matchAll` 会以显式布尔值落盘；再改回 `false` 并填回过滤条件，即恢复旧模式。

## 回滚

`plugins/dsh-connectors/` 与 `tests/gmail-watch.test.mjs` 都**没有被根仓库跟踪**（`git ls-files` 为空），
所以回滚不能靠 `git checkout`。用本轮留下的反向补丁（锚点校验，命中数不对就中止）：

```
node .artifacts/connectors-matchall-revert.mjs
```

改动后的文件副本另存在 `.artifacts/connectors-matchall-backup/`（含测试文件），需要手工对比时用。
测试文件回滚：删掉 `matchAll` 开头三项与 `no-filter polling…` 一项即可；使用前先跑一次
`node --test tests/gmail-watch.test.mjs` 确认旧代码下是 3 通过 / 4 失败。

两个方向都实测过：回滚后 3/4 失败，重新应用后 7/7 通过（见 verification.md 第 4 节）。回滚完 `npm run stop && npm start`。

若已保存过 `matchAll: true`，回滚后该配置键在旧 schema 里是未知字段，`registry` 会让来源解析失败并回落到默认配置
（即 Gmail 监控变为停用）；**回滚前先把它改回 `false`** 或整块删掉。
