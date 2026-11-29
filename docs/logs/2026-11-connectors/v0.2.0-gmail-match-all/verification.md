# 验证记录：Gmail 不过滤模式（matchAll）

## 1. 目标文件（四个新用例）

```
node --test tests/gmail-watch.test.mjs
ℹ tests 7   ℹ pass 7   ℹ fail 0   ℹ skipped 0
```

原 3 项（旧配置默认值、过滤准入、轮询间隔与暂停）全部保留通过；新增 4 项：

| 新用例 | 断言要点 |
| --- | --- |
| `matchAll lets observation start without any filter and admits every mail` | `{observeNewMail:true, matchAll:true}` 解析成功；任意标题/发件人 `scope().observed === true`；准入行标签变「所有新邮件（不过滤）」且 `unlistedUnaddressed === true`；填了主题的配置标签仍是「匹配的新邮件」 |
| `exactly one of matchAll, subject keyword or sender address is required to enable watching` | 空配置、只有空白 `'   '`、`matchAll:false` 都仍被拒；`matchAll:true` / 主题 / 发件人任一即可；监控关闭时空过滤仍合法；`matchAll:'yes'` 与未知字段仍被拒 |
| `old configs without matchAll keep their shape, filters and rejection` | 老形状 `{pollSeconds, observeNewMail, subjectContains, fromAddress}` 解析后等于原值 + `matchAll:false`；主题/发件人过滤仍分别生效；老的空过滤拒绝路径不变 |
| `no-filter polling only reads new history and never re-reports the same message id` | 见下 |

第四个用例用假 fetch 跑真实 `createGoogleConnection`，压的是「水位 + 去重」：

- 第一次同步：只调一次 `/profile` + 一次 `/messages?q=after:<now-7d>&labelIds=INBOX&maxResults=50`（基线只落库不派发，`receive` 调用 0 次）。
- 第二次同步：只发 `/history?startHistoryId=100&historyTypes=messageAdded&labelId=INBOX`，**没有 `q` 参数**（证明不过滤模式没有引入全文重扫），拿到 `m-1` → `receive` 1 次、`meta.subject` 正确、`scope().observed === true`。
- 第三次同步：同一封 `m-1` 又出现在历史里 → `receive` 仍 1 次、`status().gmail.added === 0`；`/history` 的 `startHistoryId` 已推进到 `101`；基线那条 `/messages?q=` 全程只出现 1 次。

## 2. 相关文件（连接器整体）

```
node --test tests/connectors-client.test.mjs tests/google-connection.test.mjs \
              tests/google-assistant.test.mjs tests/google-mail-tools.test.mjs tests/gmail-watch.test.mjs
ℹ tests 20   ℹ pass 20   ℹ fail 0   ℹ skipped 0
```

## 3. 全量

```
npm test
ℹ tests 1566   ℹ pass 1556   ℹ fail 0   ℹ skipped 10   (exit 0)
```

- 任务书基线是 1472 / 1462 / 10。本轮实际 1566 / 1556 / 10：**+94 项，0 失败**。
  其中 **+4 是本轮新增**（gmail-watch 3 → 7）；其余 +90 来自本轮之前就已落在工作树里的其他任务
  （`git status tests/`：11 个已修改、7 个未跟踪的测试文件不是本轮动的；`tests/` 现有 99 个测试文件）。
  本轮没有删除或跳过任何既有用例，也没有新增失败。
- 我改之前没有单独跑过一次全量（lead 的 1472 是唯一基线），所以「无新增失败」的依据是：本轮 4 个新用例全绿 + 全量 0 失败 + 没有触碰其他测试文件。

## 4. 回滚可逆性（实测）

`node .artifacts/connectors-matchall-revert.mjs` 把两个插件文件恢复到加字段之前 → `tests/gmail-watch.test.mjs` 立刻 **3 通过 / 4 失败**（正是新增的四项）；
再跑 `node .artifacts/connectors-matchall-patch.mjs` 回到当前状态 → **7 通过 / 0 失败**。
所以 release.md 里的回滚命令是走过的，不是推测。（改动后的文件副本在 `.artifacts/connectors-matchall-backup/`。）

## 5. 面板开关的验证方式（未跑真面板）

开关不是前端硬编码的，而是插件声明：

- `gmailSourceKind.fields` 里 `{ key: 'matchAll', type: 'switch' }`；
- `superagent/src/app/views/settings.ts:33` 把 `fields: kind?.fields ?? []` 直接放进设置视图；
- `superagent/src/client/settings-kit.tsx:239` 对 `case 'switch'` 有通用渲染；
- `superagent/src/client/source.tsx:50` 渲染非 advanced 字段（我的开关没标 advanced）。

所以面板不用重建、只等宿主重启后重新拉设置。**真面板没验**：3082 是不能动的，重启留给 lead。

## 6. 没做的验证

- 真实 Gmail 账号端到端（真实新邮件 → 历史水位 → 推断评估 → worker 处理）：需要主人账号与真实邮件，留给重启后按 acceptance.md 验。
- 保存路径 `orchestrator_settings_save` 的实测：本轮按约定没有改 settings 数据，只保证 schema 会接受 `matchAll`（保存与加载都走同一个 `parseConfig`）。
- 面板中开关的实际像素位置与文案：没截图。
