# AutoDream v2（做梦）

> 状态：v0.0.1 已实现并自测（2026-12-04），待重启验收。
> 代码：`plugins/dsh-evolution/src/{dream.mjs,dream-prompt.mjs}`、`plugins/dsh-laputa/{internal.mjs,src/{domain.ts,candidates.ts}}`、`plugins/dsh-evolution/src/{index.mjs,http.mjs,client.js}`。
> 历史：[autodream.md](autodream.md) 是 2026-12-03 退役的旧实现，仅作设计记录。

## 它是什么

一条**只做梦**的短链：触发时间点沿用旧 AutoDream，触发之后不再开会话、不给工具，只收集**主人说过的话**，带着**人格文件**做**一次**模型调用，产出至多一条人格提案。

模仿的是人的梦：白天听到的话，睡着之后慢慢沉进「我是谁」里。大多数梦什么都不会改。

## 触发（与退役前完全一致）

| 项 | 值 |
|---|---|
| 起点 | `appReady.onReady`（本宿主没有 `ready` 事件），过一次 `sessionPersistence.identity` 守卫 |
| 节拍 | `setInterval` **15 分钟**，`unref`，effect 持有（插件 reload 自动拆除） |
| 冷却 | **出了提案**（`dreamed`）之后 **12 小时** |
| 空冷却 | 做梦后「确实没什么可改」或 `skipped` 走 **2 小时**；不占 12 小时窗口（账本里 completed 与 empty 同时写，判定时以 empty 为准） |
| 失败退避 | 12h → 24h → 48h …，封顶 168h |
| 门槛 | ≥1 个新会话、≥5 条新主人原话、且其中至少一条带信号（纠正 / 偏好 / **关于你们俩**——谁该是谁、怎么相处、想往哪去、怕什么） |

判定顺序：`disabled` → `cooldown_empty` → 退避 → `cooldown` → `insufficient_sessions` → `insufficient_evidence` → `insufficient_signal` → `eligible`。

**廉价前置**：每 15 分钟先只读账本，判 `disabled / cooldown / cooldown_empty`；命中就直接返回，不扫会话。只有过冷却才 `sessionPersistence.flush()` 并扫描。

## 一次做梦的五步

1. **收集**：遍历 `workspaceRegistry` 的会话，只取 `user/message` 且 `source.kind === 'user'`、`seq >= inheritedEventCount`（跳过 fork 继承副本）、`seq > cursors[sessionId]`。单条截 800 字符。
2. **定界**：上限 6 个会话 / 300 条 / 24k 字符；按「会话里最早的新消息」排序，积压按顺序排空；超出的标 `truncated` 并记余量。
3. **读人格**：`callComponent laputa /baseline` → `{revision, draftDigest, files}`。进程内 IPC，**不进模型上下文**。
4. **一次调用**：`ctx.llm.stream`，模型取 `agentDefaultModel.currentSelection()`（夜里用的那个默认模型）。**无 session、无 tools、无 prefix**；120 秒上限。
5. **校验 → 进候选池**：代码校验三条（下节），通过后 `callComponent laputa /candidates/stage`，只写候选目录。

## 上下文里只有两样东西

- 六份人格文件全文（`MISSION` / `REDLINE` 标注「只读，不得改写」）。
- 主人原话，按会话分组、带日期与序号。

**不发**：助手回答、工具调用/结果、思考、技能目录、TODOLIST、记忆卡、历史梦。

## 三条不变量（在代码里，不在提示词里）

1. **只追加一行**（2026-12-05 改）：提案是在四个文件之一的末尾加一条 `- …` 记录，**不重写**。代码用 `files[file] + '\n- ' + sentence + '\n'` 生成候选正文；已有正文一个字都不动，`sentence` 与原文重复直接判 `no-change`。
2. **字段白名单**：只能提案 `IDENTITY.MD` / `RELATIONSHIP.MD` / `DREAM.MD` / `DARK.MD`。`MISSION.MD`（主人交给这个角色的任务）与 `REDLINE.MD`（主人划下的硬边界）永不进候选——校验落在 `PersonaCandidates.stage`（所有者侧），生产者写错也绕不过。
3. **quote 逐字**：必须带一句主人原话，去空白后逐字出现在本次输入里，长度 ≥4。
4. **批准只有人**：`stage()` 只写候选目录；落盘只在 `POST /dsh-laputa/api/candidate/decide`（本机 + 同源 + 会话校验 + `candidateDigest` 一致 + `confirm:true`）。没有自动批准、没有超时应用、stage 失败不回落直写。

**一次梦最多一条提案**：批准是人做的，12 小时一次给四条只会变噪声；第二个字段留给下一次。

## 输出契约

```json
{"dream":"两三句，第一人称","propose":false,"reason":"缺哪条证据"}
{"dream":"…","propose":true,"field":"IDENTITY|RELATIONSHIP|DREAM|DARK","quote":"主人原话，逐字（≤200 字）","sentence":"往文件末尾追加的那一行（1–2 句，≤300 字）","why":"一句"}
```

`dream` 必填：即使什么都没改也要有。这是「没动作也看得见」的载体。

## 账本

`$DSH_HOME/evolution/dream/<subjectId>/dream.json`（旧 `manifest.json` 原样只读保留；`archiveStats` 只认 `manifest.json`，不会误读）。

```json
{"version":1,"config":{...},"cursors":{"<sessionId>":1234},"runs":[…],
 "lastCompletedAt":"…","lastEmptyAt":"…","lastFailedAt":"…","consecutiveFailures":0,
 "lastCheck":{"at":"…","eligible":false,"reason":"cooldown"}}
```

- `cursors` 只在 `dreamed` / `empty` 时推进；失败不推进（退避后重试同一批）；最多 200 个会话。
- `runs` 最多 200 条，`dream` 截 1200 字符。
- **存量迁移**：v2 首次启用时账本是空的（旧 `manifest.json` 只有 consumed 事件，没有按会话的游标），
  会把整段历史当新材料。用 `node plugins/dsh-evolution/scripts/seed-cursors.mjs --before <ISO>` 把切点之前的
  原话标成已读（默认 dry-run，`--apply` 先备份再写，`--revert` 恢复）。
- 原子写：进程内 promise 队列 + tmp/rename。**不做旧实现的 pid 目录锁**——旧实现要锁是因为有第二个写者（Dream Session）；这条链只有一个。

## 提示词：可编辑、有版本、占位符校验

- 文件 `…/dream/<subject>/prompt.md`，缺省用内置默认（`dream-prompt.mjs`）。
- 三个占位符必须齐全：`{{persona}}`（六份文件）、`{{turns}}`（主人原话）、`{{schema}}`（输出契约）。保存前校验非空、≤16 KiB、占位符齐全。
- 每次保存留 `versions/<ISO>-<digest12>.md`，保留 20 个；可载入历史版本；「恢复默认」= 删自定义文件（四秒二次确认）。

## 路由与面板

| 路由 | 方法 | 用途 |
|---|---|---|
| `/dsh-evolution/api/dream` | GET | gate、config、runs（近 20 条）、prompt 元信息 |
| `/dsh-evolution/api/dream/run` | POST | 手动做一次梦（跳过冷却与门槛，仍需材料） |
| `/dsh-evolution/api/dream/config` | POST | 白名单改 7 个数值/开关 |
| `/dsh-evolution/api/dream/prompt` | GET/POST | 读 / 存 / 恢复 / 载入历史版本 |

面板里两条链各占一个 tab：**「AutoDream」**放人格链——顶部「最近的梦」（gate 原因 + 做过的梦 +「现在做一次梦」按钮）、「做梦提示词」、页脚的旧请求归档；**「白日梦」**只放能力那一侧——continual-harness 的自动精炼门、最近精炼、已发布技能，不读也不碰人格链（2026-12-05 拆开：合并在一页时人格链被读成能力进化的一部分）。

## 失败模式

| 情形 | 行为 |
|---|---|
| 人格未初始化/未启用 | `skipped: persona_unavailable`（走短冷却，不空转） |
| 没有可用模型 | `skipped: no_model` |
| 模型报错/超时 | `failed` + 退避 |
| 一批原话里没有纠正/偏好信号 | 不调模型：该批 cursors 记账后跳过，不进冷却；否则每个检查点都会重扫同一批、链停在原地 |
| 非 JSON / 字段越界 / quote 不逐字 / 无变化 | `failed`，无候选 |
| 模型说「不用改」 | `empty`，叙述存档，2h 短冷却 |
| stage 冲突（基线被手改） | `failed: PERSONA_REVISION_CONFLICT`，无候选 |
| Laputa 不可用 | `failed: component_unavailable` |
| 账本写失败 | 只 warn |
| 插件 reload | 定时器随 effect 拆除；`identity` 守卫防重复注册 |

## 与旧 AutoDream 的关系

**只复用触发与 gate，不复用执行器。** `plugins/dsh-evolution/retired/autodream/`（62 KB：launcher、preset 会话、`dream_refine` 工具、冻结快照、plan 校验、watcher）保持归档，不参与运行——那套依赖「会话实例活着」，resume 必丢（DV-EVO-007）。

## 关掉它

`POST /dsh-evolution/api/dream/config {"enabled": false}`，或改 `dream.json` 的 `config.enabled`。关掉只停这条链，不影响技能进化，也不影响已经发布的人格版本。
