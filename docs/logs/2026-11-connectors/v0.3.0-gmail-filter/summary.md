# v0.3.0 dsh-connectors：邮件筛选加回来，并给它一个人工入口

## 一句话

Gmail 来源的筛选从「只有一个 `matchAll` 开关 + 两个单值输入框」扩成三态（只收匹配 / 收全部但排除噪声 / 真不过滤），
个人助手页多了一个「邮件筛选」：写一句自然语言、点「更新筛选」，宿调用**一轮**模型把偏好变成包含/排除条件，
按当前 revision 写回 `source:gmail`；Superagent「来源 → Gmail」的字段自动填好，可继续手改，也能一键「改回不过滤」。

主人原话（2026-11-25 20:3x）：「之前我们把邮件等事件过滤器关了，看看能不能把这个过滤器加回来，并且加个可以人工配置的入口。」
两处配置：① 个人助手页写自然语言、点更新生成方案并写到 Superagent 配置页；② Superagent 内的字段就是单轮 LLM 处理后的推荐信息。
偏好默认句（主人 21:0x 给）：「评估对用户高价值的，忽略任何营销和社交媒体通知。」

## 方案与依据（多·快·好·省）

**最简方案**：筛选语义仍住在它本来住的 `gmail-source.js`（`scope()` 决定 `observed`），不新增查询路径、不新增存储、
不新增依赖、不碰上游三仓；生成器与它共用同一份 `gmailSourceKind.schema`，所以「生成出来能保存」是结构保证，不是靠 prompt 约定。

- 配置扩成列表 + 排除 + 偏好原文，全在 `source:gmail` 一个块里 → 单一所有者、一份 revision，两处入口读写同一份数据，不需要第二份真相。
- 生成放在 `dsh-connectors`（它拥有 Gmail 语义与校验），页面放在 `dsh-daily` 的个人助手页（主人指定的落点，页面已有请求与错误展示口径）。
- 模型只跑一轮，`maxTokens 800`、30s 超时；偏好是配置文本、不是指令；邮件正文从不进这条链路。

**备选一（更省）**：只把现有两个单值字段做成一个编辑框。省约 200 行，但表达不了「忽略营销和社交媒体通知」——这次的核心诉求就是它，所以不选。
**备选二**：生成逻辑搬进 Superagent 面板（要在上游 UI 加按钮）。要动只读的上游或加补丁，成本高于收益，所以不选。

**关键判据**：「高价值 / 重要」这类价值判断**不**转成关键词白名单——白名单必然漏信。所以主人这句偏好会被生成成
`exclude-only`（收全部、只排噪声），价值判断留给已经存在的准入与评估阶段，生成器在 `warnings` 里明写这件事。

## 配置形状与语义

`source:gmail` 的 `config`（v0.3.0）：

| 键 | 形状 | 说明 |
| --- | --- | --- |
| `pollSeconds` / `observeNewMail` / `matchAll` | 原样 | `matchAll` 仍是「不按包含条件筛选」，**但排除条件始终生效** |
| `subjectAny` / `fromAny` | `[{text}]` / `[{address}]` | 包含条件：维度内任一命中；两个维度都填时须同时满足 |
| `excludeSubjectAny` / `excludeFromAny` | 同上 | 排除条件：命中即 `observed:false`，两种模式都生效 |
| `filterPreference` | 文本 ≤1000 字 | 偏好原文；缺省是主人那句默认句 |
| `filterUpdatedAt` / `filterReason` / `filterWarnings` | ISO 串 / ≤500 字 / ≤5×200 字 | 上次生成的时间、模型理由、警告（页面回读用） |
| `subjectContains` / `fromAddress` | 旧键，仍接受 | 读时折进 `subjectAny` / `fromAny`，保存后不再出现；旧配置行为不变 |

`fromAny` / `excludeFromAny`：写 `a@b.com` 只命中该地址，写 `b.com` 命中该域名下所有发件人。
上限：每列表 12 条、关键词 100 字、地址 254 字且必须是邮箱或域名；同一条关键词不能既包含又排除。
启用监控仍要求 `matchAll:true` 或至少一条包含条件（只有排除 + `matchAll:false` 会被拒）。

准入行标签三态：「所有新邮件（不过滤）」/「所有新邮件（排除 N 条）」/「匹配的新邮件」。`gmail_watch_status` 多返回 `filterMode`。

## 接口与数据流

```
个人助手页 ──GET  /dsh-connectors/api/google/mail-filter──▶ 读 source:gmail 的块（偏好/模式/条件/revision）
   │  textarea（自然语言）
   └─POST {preference} ─────────────────────────────────▶ 单轮 LLM → 清洗 → merge → settings.save(revision,'panel')
                                                              └─ 冲突 409，不盲目重试
POST {reset:true} ──────────────────────────────────────▶ 清空四个列表 + matchAll:true（保留偏好原文）
```

失败码：`preference_required`(400)、`conflict`(409)、`preference_too_vague` / `plan_unusable`(422)、
`model_failed` / `model_timeout` / `plan_invalid`(502)、`no_model` / `llm_unavailable` / `source_missing`(503)。
偏好太笼统时模型必须回 `mode:none` + `questions`，宿主 422 且**一个字节都不写**。

## 改了什么

- `plugins/dsh-connectors/gmail-source.js`：配置 v2（允许键、列表校验与上限、旧键折叠、偏好默认值）、`scope()` 排除/包含判定、
  `fields` 四个 `rows` + 偏好 `text`、`policy.rows()` 三态标签、`description`/`explicit` 文案、`gmailWatchStatus` 带 `filterMode`、导出 `filterMode`/`validSender`/`filterLimits`/`defaultFilterPreference`。
- `plugins/dsh-connectors/mail-filter.js`（新增，约 330 行）：`planSystemPrompt`、`buildPlanRequest`、`parseFilterPlan`、
  `mergeFilterPlan`、`generateFilterPlan`、`createMailFilterHandler`（HTTP 无关，便于单测）、`FilterError`。
- `plugins/dsh-connectors/index.js`：`GET/POST /dsh-connectors/api/google/mail-filter`（沿用既有本机/来源/CSRF 校验），
  读 64 KiB 上限的 JSON 体，`orchestrator.settings.block/save` + `llm.stream` + `agentDefaultModel.currentSelection()`，服务缺失时结构化 503。
- `plugins/dsh-connectors/google-mail-tools.js`：`gmail_watch_status` 说明改成新键与三态语义。
- `plugins/dsh-connectors/README.md`：三种形态、两个入口、接口与失败码。
- `plugins/dsh-connectors/client.js`：连接器卡里那句指向改为「筛选与轮询在 Superagent 来源，偏好可在个人助手写」。
- `plugins/dsh-daily/client.js`：`MailFilterCard`（偏好文本域、更新筛选、改回不过滤、当前模式与条件、模型理由/警告、错误原样带回），
  挂在「了解用户」与「每日任务」之间；不改 daily 配置、不存第二份真相。
- `tests/gmail-watch.test.mjs`：7 → 10 项；`tests/gmail-filter-plan.test.mjs`：新增 18 项；
  `tests/daily-client.test.mjs`：+6 项（含段落清单加「邮件筛选」）。

## 还没做 / 未验证

1. **没跑通全量 `npm test`**：本机沙箱下 `node --test` 要 spawn 子进程 → `spawn EPERM`；改用 `--test-isolation=none` 单进程分批时，
   `source-runtime`（EPERM / symlink）与 `user-insight`（挂住）挡住；这两处导入的文件本轮都没改。改动面的测试逐个文件全绿，见 verification.md。
2. **重启后才生效**：`gmail-source.js`、`index.js`、`mail-filter.js` 与 `client.js` 都是宿主/客户端插件代码；重启会中断当前会话，由主人执行。
3. **没有真实模型的生成结果**：单测用假 stream 覆盖解析、清洗、合并、错误映射；默认偏好句真实会生成哪几条条件，
   要等重启后在页面上跑一次才知道，合理性与误杀风险由「改回不过滤」和 Superagent 卡片手工删条目兜住。
4. **没动准入与评估**：`policy.sources.gmail.admission["new-mail"].unlistedUnaddressed` 与 `eval.mode` 原样；
   「高价值交给评估阶段」这句话成立与否，取决于后面这些规则，不在本轮范围。
5. **没做「从最近邮件里挑发件人」**：生成只读主人写的偏好，不读邮箱内容；所以发件人条件只会来自偏好里点名的地址/域名。
