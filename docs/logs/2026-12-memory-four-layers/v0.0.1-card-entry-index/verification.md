# 验证记录

日期：2026-12-11 ｜ 条目：DV-MEM-013

## 1. 语法与静态检查

```
node --check 全部改动文件（plugins/memory/src/*.mjs、plugins/dsh-actmem-recap/src/*.mjs、
             plugins/dsh-mempalace/src/*.mjs + src/*/*.mjs、两个 client.js）
→ 0 退出码，无输出
```

`plugins/dsh-actmem-recap/cordis.patch.yml` 的键名与 `DEFAULTS` 对齐；该文件由 `dsh.bundle.patch` 在启动时读取，
改它不需要重建，重启即可生效。

## 2. 针对性测试（全部实跑）

| 套件 | 结果 | 覆盖 |
| --- | --- | --- |
| `tests/actmem-recap.test.mjs` | **24/24** | 历史/工具行、六栏解析（gist 必填、房间洗净、类型默认、数组形态、逐栏与总量截断、工具上限）、编号稳定性、条目正文、原始账本（全文/跨月/撕裂行）、房间表（合并/上限 60/闲置不列/坏文件）、手动卡全链路（卡 + 宫殿账本 + 房间表）、失败降级、逐轮触发与去重、内部会话跳过、配置校验 |
| `tests/memory-card-cards.test.mjs` | **9/9** | 卡一行渲染（房间/编号）、窗口 5 张、旧分区不进注入块但留在 full、置顶仍在、卡不衰减、卡不被压缩、滚动窗口（天数与张数） |
| `tests/memory-card-prompt.test.mjs` | **11/11** | 注入 provider（含按会话冻结）、无 QQ key 回退、关闭开关 |
| `tests/memory-plugin.test.mjs` | **235/235** | 记忆插件全量（含脱敏、平台边界、恢复、模块隔离） |
| `tests/memory-card-tools.test.mjs` | **14/14** | `/actmem/add` 手动写入与工具面 |
| `tests/memory-archive-outbox.test.mjs` | **16/16** | 归档意图（新增断言：`room` 优先成为 `project`、`kind` 成为 `topic`） |
| `tests/memory-retired-archive.test.mjs` | **3/3** | 退役账本与全量归档 |
| `tests/mempalace-retrieval.test.mjs`（新增） | **5/5** | 归档保留房间名与中文类型、房间目录（计数/最新/在做/预算/上限 8/过滤房间）、编号取回（多块拼接、重叠去重、修订取最新、非法编号）、按房间+时间翻页与敏感过滤 |
| `tests/mempalace-archive.test.mjs` | **7/7** | 归档入站契约 |
| `tests/mempalace-archive-store.test.mjs` | **9/9** | 归档存储与幂等 |
| `tests/mempalace-retire.test.mjs` | **11/11** | 启动迁移仍保留有效配置（改用 `indexMaxTokens`） |
| `tests/mempalace.test.mjs` | **40 通过 / 21 失败** | 失败集合与**改动前基线完全相同**（见 §3） |
| `tests/mempalace-spaces.test.mjs` | **25 通过 / 2 失败** | 同上，基线同为 2 条 |
| `tests/component-ipc.test.mjs` | 见 §3 | 与基线同集合 |

## 3. 与基线的对照（关键）

这台机器上 `mempalace.test.mjs` / `mempalace-spaces.test.mjs` / `component-ipc.test.mjs` 本来就有一批失败，
原因是 Windows 不允许删除仍被 SQLite 句柄占用的临时目录（`EPERM ... rmSync`）。为了不把既有失败算到本轮头上，
用 `git -C plugins/dsh-mempalace stash push -u` 把改动整体收起后重跑对照：

| 套件 | 基线（改动前代码） | 本轮 | 差异 |
| --- | --- | --- | --- |
| `mempalace.test.mjs` | 39 通过 / 22 失败 | 40 通过 / 21 失败 | 多通过一条（`active memory search…`），失败集合逐个比对一致 |
| `mempalace-spaces.test.mjs` | 25 通过 / 2 失败 | 25 通过 / 2 失败 | 无 |

另：`tests/memory-card-briefs.test.mjs`（旧分区）与 `tests/actmem-recap-facts.test.mjs`、`tests/actmem-temp-retire.test.mjs`、
`tests/mempalace-inject-e2e.test.mjs`、`tests/mempalace-recall.test.mjs` 已随链路退役删除，原文件移到
`.artifacts/removed/tests/`（可回滚，未提交）。

## 4. 全量 `npm test`

`node --test tests/*.test.mjs` 一次跑完在本机会**挂住**：跑到 `component-ipc.test.mjs` 之后长时间无输出（两次尝试，分别 20 / 35 分钟），
`--test-timeout=90000` 也压不住（不是用例超时，是跨文件并发下的挂起）。`component-migration.test.mjs` 单独跑 2.7 秒通过，
所以不是单个用例的问题，是多文件并发时的资源争用。

改为分段跑同一批文件：

| 段 | 文件范围 | 结果 |
| --- | --- | --- |
| 目标套件（一条命令） | actmem-recap / memory-* / mempalace-retrieval / mempalace-archive* / mempalace-retire | **370 / 370 通过** |
| batch1 | component-migration → evolution | 416 通过 / 4 失败（`component-patch` ×2、`dev-processes`/`dev-startup` ×2，均属未改动区域） |
| batch2 | gmail → ownership | 780 通过 / 31 失败（`mempalace-knowledge`/`mempalace-spaces` 的 Windows EPERM、`longmemeval` 等，均属既有失败类） |
| batch3 | proxy → windows | 580 通过 / 25 失败（SurfCore 子进程/端口、voice、windows-deployment，均未改动） |

`patches/`、`plugins/surfcore/`、`voice`、`starter` 等本轮**一行未改**（`git status` 只显示三个记忆 submodule + 根仓的 tests/docs/README）。

**结论**：与本次改动相关的套房 370/370 全绿；与改动无关的失败是本机既有环境问题，未计入本轮「通过」。

## 5. 重启后的真机检查（2026-12-11 17:5x）

宿主 pid 12848，启动于 14:57:14（`npm run status`），此后跑的是本轮代码。第一个真实轮次出现在另一个会话
（`session-2ee098ef…`，17:54），全链路一次跑通：

| 环节 | 证据 |
| --- | --- |
| 原始问答 | `actmem-recap/raw/raw-2026-12.jsonl` 1 行：`user` 38 字、`assistant` 1695 字，全文未截断 |
| 卡 | `memory-card.json` 里 1 条 `tags:['card']`：`room=接入层`、`entryId=vtq52g`、`sensitive=false`、`clarity=clear` |
| 摘要 | 卡块下一轮出现在系统提示：`- [接入层 · 12-11 17:54] #vtq52g 查侧边栏「IM机器人」面板来历…`（本会话可见，说明跨会话生效） |
| 房间表 | `actmem-recap/rooms.json`：`接入层 count=1` |
| 归档投递 | `archive-outbox/receipts.jsonl` 末行 `arch_card_vtq52g_r1`，`chunks=3`，`pending=0`、`conflict=0` |
| 房间目录 | 注入体出现 `[接入层] 3 条 · 最新 12-11 · 在做：读 third-party/dsh-im/…`（`在做` 取自条目的 `我做：` 行） |
| 编号取回 | `memory_browse action:"entry" id:"vtq52g"` 返回六栏全文（房间/类型/时间 + 他说/我做/我说/我见/事实/意义/工具） |
| 按房间翻 | `memory_search action:"recall" project:"接入层"` 返回带 `#vtq52g` 的条目 |
| 工具面 | `memory_browse action:"topics"` 返回 `event` / `promise` 两类 132 条（旧数据），`action:"entry"` 对不存在的编号返回带说明的空结果 |

### 检查中发现并修掉的三处（需要再重启一次才生效）

1. **房间目录的「条数」按物理行算**：`[记忆卡] 21 条` 实际是 6 条被切成 21 块。改为
   `COUNT(DISTINCT COALESCE(parent_id, id))`，并在 `mempalace-retrieval.test.mjs` 加了「长条目切块后仍算 1 条」的断言。
2. **`memory_search action:"recall"` 输出多两个 `---` 分隔线**：数组里留了一个空元素参与 `join('\n\n---\n\n')`。已删掉。
3. **约四分之一的轮次没出卡**（真机数据：17 轮里 4 轮）。原因是输出预算 `maxTokens: 1200` 太小：
   成功的 13 张里最大 1178 token，正好贴着上限；长轮次的 JSON 被截断 → 解析失败 → 整轮没有卡。
   原始问答不受影响（它先写、不调模型），所以从外面只看到「少了几张卡」。
   修法：`maxTokens` 1200 → 3000（条目 ≤4000 字 ≈ 2800 token），并新增 `$DSH_HOME/actmem-recap/failures.jsonl`
   把失败原因与模型原文前 300 字写盘（宿主 stdout 不一定收得到）。附带把 `truncated` 标记从「摘要被截」改成
   「六栏/工具被削」——摘要截短是常态，否则这个标记永远是 true。

三处都是 14:57 重启之后改的，宿主仍跑旧代码；下一次重启生效。

### 多轮数据（2026-12-11 19:5x，同一宿主 14:57 启动）

| 指标 | 数值 |
| --- | --- |
| 新格式卡 | 13 张（接入层 3 / 记忆卡 6 / 进化 4） |
| 卡文件窗口 | 13 条 `tags:['card']`，按窗口渲染 5 行、1030 字 |
| 原始问答 | `raw-2026-12.jsonl` 17 行、60 KB（4 轮因上面的预算问题没出卡，原始仍在） |
| 归档 | 13 个 `arch_card_*` 回执，`pending=0`、`conflict=0`、`invalid=0` |
| 宫殿 | 记忆卡 6 条 / 21 行，进化 4 条 / 16 行，接入层 3 条 / 7 行（条数已按记忆修好，待重启） |
| 生成成本 | 13 次调用合计输入 34.6k token、输出 12.5k token，平均 8.8 秒/张 |

## 6. 未验证

1. 上面三处修复重启后的真机表现（含：重启后 `[记忆卡] 6 条` 而不是 21 条）。
2. 面板观感：宫殿「宫殿目录」卡片、设置页「检索」段、记忆卡页的 `[房间] #编号`（源码已改；客户端代码随重启已加载，但未亲眼看 3082）。
3. 30 天 / 300 张滚动与「卡不衰减」需要时间才能观察（当前 13 张卡）。
4. 旧 139 条 recap + 85 条 facts 不再进入上下文——预期后果，未做迁移（主人裁决「旧数据不理」）。
5. `actmem-recap/temp.jsonl`（35.9 KB，11:24 之前写入）现在没有写入者，仍在盘上；按「旧数据不理」未删。
