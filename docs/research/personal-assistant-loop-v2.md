# 个人助手闭环 v2：接线清单、配置面与每日作业

- 状态：2026-11-23 用户已按推荐确认 §8 的 D1–D12；一期作业与配置面已实现，真宿主体验待验收。以下 §2–§7 为实施前快照。[一期记录](../logs/2026-11-assistant-loop/v0.3.0-wiring-and-config/summary.md)
- 2026-11-24 接续：每日内部扫描是五项个人助手功能的起点。推荐编辑与跨日交办等目标设计及验收详见[现行设计](../personal-assistant-design.md)。
- 日期：2026-11-23（Asia/Shanghai）
- 触发（用户原话，2026-11-23 16:41）：*「个人助手闭环好像是不是有一些没有完善的地方？接上的话，具体有哪些工作？我的建议，接线得做，配置得齐全，例如个人助手板块的配置应该在 vivy 工具中做一个专门的版块来管理个人助手配置，例如说每天触发的任务，可以手动编辑偏好之类。我们现在就做个人助手闭环，先不写代码，先调研，综合看看。」*
- 前置：[personal-assistant-loop.md](personal-assistant-loop.md)（2026-11-15，下称 v1）、[daily-page-integration.md](daily-page-integration.md)（2026-11-14）
- 关系：**v1 的结论没有被推翻，但它的「现状」部分已经过期**（右栏宿主半身与 Today 卡在 11-15 之后落地了），并且 v1 没有回答本次的两个问题——「配置在哪、怎么齐」「接线到底有哪几件活」。

---

## 0. 先说结论

1. **要接的东西是四块，不是一块**：①作业宿主（谁在什么时候跑）②产物契约（跑完写哪、写什么形状）③右栏的呈现与状态（两类内容怎么分开画、失败怎么看得见）④配置面板（VIVY工具 → 个人助手）与它的存储。v1 只回答了①的载体和②的一半，③④基本没碰。
2. **不需要新造系统，也不需要新开插件**。最省的是把作业放进现有 `dsh-daily`（宿主半身已经有路由、校验与历史读取），配置存 `$DSH_HOME/daily/config.json`，产物写 `$DSH_HOME/daily/<date>.json` 并与 `today/<date>.json` 合并下发；新插件是备选，不是默认。
3. **右栏「一条真数据都没有」这句话已经过期，但「每天真的有人梳理」仍然不成立**：宿主路由与 Today 渲染已落地，`today/` 里最后一笔是 2026-11-16 23:51 手写的 11 张卡，此后 7 天没有任何新数据；仓库里**没有任何代码**会写 `today/*.json`——只有 worker 提示词要求模型在工单收工时手写。也就是说，右栏现在是「有窗口、没生产线」。
4. **配置要做的不是一张表单，是四组东西**：任务（时刻/频率/开关/错过策略）、内容偏好（兴趣主题、条数、语言）、数据源（五源勾选与阈值）、运行时状态（上次运行、失败次数、自动停用）。其中「运行时状态」不能和用户配置混在一个文件里，否则每次跑完都要改动用户可能正在编辑的文件。
5. **一期可以零模型上线**：规则扫描 + 产物 + 右栏分组 + 配置面板 + 手动「立即跑一次」。模型只在二期的「想了解」里出现，一天最多一次。v1 的这条判断仍然成立，而且现在多了一条证据：11-16 之后右栏空置 7 天，说明「没有生产线」是主要矛盾，不是「模型不够好」。另外，五源今天实测下来**真正非空的只有 TODOLIST（3 条 waiting-user）与少量 todo 未完成**——第一版产出稀疏是正常的，空态必须能区分「没跑 / 跑了没东西 / 跑挂了」三种。
6. **左栏记忆的缺口今天仍在，而且「量涨了、粒度没变」**：recap 契约仍只有 `summary/next_action`（无 facts），默认 `deliver:'store'` 不进上下文、只写卡；本机卡 80 条**全部带 `recap` 标签**，实际注入的 qq 版是 12 条 / 2073 字，全是从对话里总结的「工作笔记」，没有一条偏好或事实。另一处判断要修正：记忆卡的「呈现变体」不是「加一个 daily 分支」就能解决——`cardInjection.platform` 是**全局单选**，加了 `daily` 也只是把全部会话的口吻换掉，要让日常页用自己的口吻必须按会话选择变体。这条影响 D10。

---

## 1. 口径与限制

| 项 | 说明 |
| --- | --- |
| 「个人助手闭环」 | 左栏聊天跨会话有记忆、能按需读回；右栏由后台作业定期产出「你需要注意的」与「你每天想了解的」；两者都有可编辑的配置面与可看见的运行状态 |
| 「接线」 | 让上面四块之间真的有数据流动：作业被触发 → 产物落盘 → 宿主下发 → 右栏渲染 → 配置改了立即生效 |
| 「配置齐全」 | 用户能在界面上改：触发时刻/频率/开关、内容偏好、数据源、失败策略；改完不需要重启、不需要手改 JSON |
| 方法 | 只读本仓源码、测试、`.artifacts/dsh-home` 本机状态，外加只读接口实测（`/orchestrator/api/tickets` 200、进化 proposals 401、sqlite `readOnly` 可读）；四路子代理全部回报，只接受带 `文件:行号` 或本机实测输出的证据（逐条命令与输出见本轮 `verification.md`） |
| 本轮没做 | 没有改任何代码/配置/依赖，没有启动或重启宿主，没有调 3082 的实时接口（私网地址被 `web_fetch` 拒绝），没有跑测试（沙箱内 `node --test` 起子进程被拒） |
| 外部资料 | 沿用 v1 已抓取的四家（OpenMuse / OpenDots / OpenBot / Khoj）结论与 URL，本轮不重新抓取；本轮所有新证据均来自本仓 |

---

## 2. 现状盘点（2026-11-23 复核）

### 2.1 右栏：窗口有了，生产线没有

| 设施 | 今天的事实 | 证据 |
| --- | --- | --- |
| 宿主半身 | 已落地：`GET /dsh-daily/api/today?date=YYYY-MM-DD` 一条路由，一次下发 `{ok,date,cards,html,history}`；本机 host 校验、同源校验、会话校验、日期正则、`basename` 防穿越、512 KB 上限、坏 JSON 当空数组 | `plugins/dsh-daily/index.js:34,231-272` |
| 卡契约 | `cards[]` 只认 `title`（≤200）/`body`（≤2000）/`nodes`（≤40 节点、≤6 层、单串 ≤2000）；**额外键在宿主与客户端都被丢掉** | `index.js:146-173`；`plugins/dsh-daily/client.js:2443-2455` |
| 历史 | 扫 `today/*.json`，只留比今天早、真有卡的日期，倒序 ≤14 天 | `index.js:198-225` |
| Today 渲染 | 日期分区头（divider）+ 标题/正文/节点平铺；有刷新键，但刷新只**重读文件**，不触发任何作业 | `client.js:2296-2334,2371-2394,2471-2487` |
| 空态与失败 | 今天没卡 → 一句「今天还没有要注意的事情哦！」；fetch 失败也落到同一副默认空数据，**看不出是「没跑」还是「跑挂了」** | `client.js:2298-2334,2354,2391` |
| 任务 / 悄悄话 | 任务页空态、悄悄话占位；无数据源 | `client.js:2337-2346,2396-2416` |
| 产物现状 | `$DSH_HOME/today/` 只有 3 个文件（2 个 json + 1 个旧 html）；最新 `2026-11-16.json` 写于 11-16 23:51，**此后 7 天无新数据** | 本机目录实测；`index.js:36-37` |

**关键判断**：右栏现在是一条「读文件」的通道。缺的不是窗口，是**写文件的人**。仓库里没有任何代码写 `today/*.json`——全仓 grep 只在插件自身、测试、文档里出现这个路径。

### 2.2 左栏记忆：数据层够用，可感知层与呈现层仍有缺口

| 设施 | 今天的事实 | 证据 |
| --- | --- | --- |
| 记忆卡 | 本机 80 条（11-15 调研时 31 条），以 runtime context 常驻注入 master 与 worker；`order: 130`，内容哈希缓存 | `plugins/memory/src/card-prompt.mjs:26,32,140-148`；`$DSH_HOME/memory/data/memory-card.json` 实测 `records=80`、`updatedAt` 2026-11-23 08:38 |
| 呈现变体 | `PLATFORMS = ['qq','bili']`，且 `cardInjection.platform` 是**全局单选**（不是按会话） | `card-prompt.mjs:36,40,47-54,89-98` |
| recap | 门槛：≥3 轮、距上次 ≥2 轮、≥30 分钟；契约只有 `{summary, next_action}`，未知字段直接报错；写卡 `scope:qq`、`importance:45`、tags `['recap']`、不带 `owner`；默认 `deliver:'store'`——**不注入上下文，只写卡** | `plugins/dsh-actmem-recap/src/index.mjs:30-32,46,48-64,104-121,159-182`；`src/parse.mjs:20,46-47`；`src/prompt.mjs:22-40` |
| recap 规模 | 本机 `$DSH_HOME/actmem-recap/recaps.jsonl` 82 条（全 `auto`，`cardStored` 80/2），涉及 24 个 session（orchestrator 6 条），最后一条 2026-11-22 21:40；字段 `at/summary/nextAction/trigger/sessionId/turn/usage…`，**没有事实级字段** | 本机实测 |
| 卡的内容构成 | 80 条记录**全部带 `recap` 标签**（0 条 owner/偏好/事实）；实际注入的 qq 版 12 条 / 2073 字，两节（最近记得的 / 正在模糊的事）；bili 版是 0 字节空文件 | `$DSH_HOME/memory/data/memory-card.json`、`memory-card-prompt-qq.md` 本机实测 |
| 每轮召回 | `dsh-mempalace` 从 `system-prompt/assemble` 瀑布追加 top-4（cosine ≥0.4、单条 ≤600 字、1.2 s 超时） | `plugins/dsh-mempalace/src/index.mjs:100-113`；`src/config.mjs:28-33` |
| 「何时该用」 | 它的 POLICY 是 `systemPrompt.section`（order 510），master 的 `complete:true` 会整段吞掉；召回进了上下文，但没有使用说明 | `dsh-mempalace/src/index.mjs:101-105`；v1 §3.1 的同一判断 |
| 左栏绑哪条会话 | 日常页左栏按 id 前缀/标题认 **master** 会话（`sessions.retain`），消息走同一条 master | `client.js:1379-1390,2008-2040,2110,2142-2143` |

### 2.3 调度与作业：三条路，各自有语义代价

| 路 | 语义 | 证据 | 对「个人助手作业」的含义 |
| --- | --- | --- | --- |
| 插件定时器（AutoDream 范式） | `appReady.onReady` → `setInterval(15min)` → 命中才起隔离会话；定时器归 effect 所有，插件重载即撤 | `plugins/dsh-evolution/src/dream.mjs:14,509-525` | **最合用**：不占左栏、不动会话、失败隔离；但失败语义要自己写 |
| DSH `schedule` | 归属某条会话，到期恢复那条会话、以 user 消息注入；最小 60 s | `deepseek-harness/packages/schedule/schedule/src/runtime.ts`（v1 §3.2 已核） | 挂 master 会往左栏插消息；reset 掉会话后任务全废 |
| superagent `everyMinutes` | 固定速率、无 cron；产物走工单输入 | `patches/superagent-schedule.patch:130-170,349-360` | 产物进工单，右栏读不到；不适合「给人看」 |

补丁是 build-only（`scripts/lib/source.mjs:212-250` 应用 → 构建 → 还原），工作树里没有 `superagent/src/app/schedule.ts`；schema 默认 `rules: []`，本机 profile 的 `cordis.patch.yml` 没有 schedule 段。也就是说：**「每天几点」这种能力今天一条都没有接上**，不是配置问题。

### 2.4 配置面：现在没有任何「个人助手」配置入口

- 侧栏分组是 `dsh-vivy-studio` 的 DOM 增强：`VIVY心核` 与 `VIVY工具` 两组，`VIVY工具` 的成员由**可访问名白名单**决定，当前只有 `上下文洞察 / Context Insights`（`plugins/dsh-vivy-studio/sidebar-core.js:36-54,88-99`）。**新面板要进 VIVY工具，必须改这份白名单**（连同 README 与 `tests/vivy-sidebar-core.test.mjs` 的断言）。
- 面板注册走 `sidebar.panellist`，例子：日常（`order: -5`，`plugins/dsh-daily/client.js:2572-2577`）、记忆宫殿（order 13）、人格（14）、进化（15）。
- 设置页有两个现成挂点：`settings.section`（root 级列表，id/order/导航）与 `settings.general.item`（通用设置里的一行）（`deepseek-harness/packages/client/ui-settings/src/client/contract/slots.ts:15,57,92`）。本仓在用的 section：皮肤 5、人格 6、语音 7、世界网关 9（`dsh-skin-manager/src/client.js:737-740`、`dsh-laputa/src/client.js:865-868`、`voice/src/client.js:1595-1600`、`capability-hub/src/client.js:391-393`）。
- 本仓已有的「配置存储」范式（都可直接照抄）：
  - `plugins/dsh-evolution/src/dream.mjs:39-83`：`$DSH_HOME/<域>/<subject>/manifest.json`，目录锁写 pid + `tmp → fsync → rename`，进程内串行化（**最完整的一份，推荐照抄**）；
  - `plugins/voice/src/service.mjs:93,290-291`：`$DSH_HOME/voice/config.json`，临时文件 `flag:'wx'` + `renameSync` 原子替换；
  - `plugins/dsh-vivy-tone`：`$DSH_HOME/vivy-tone/tone.md` 原子写；
  - `plugins/dsh-evolution`：状态落 `$DSH_HOME/evolution/`，面板读接口走 HTTP。
- **结论**：配置不应该是 profile 的 `cordis.patch.yml`（改了要重启，且面板写 profile 等于绕过插件边界）；应该是「插件自己的 `$DSH_HOME` 目录 + HTTP 读写 + 面板」。

### 2.5 五源读法（2026-11-23 16:5x 只读实测）

| 源 | 怎么读 | 判定 | 今天实际 |
| --- | --- | --- | --- |
| TODOLIST NOW | 解析 `TODOLIST.md` 的 `## NOW` 块（`:9`–`:34`，下个 `## 活跃` 在 `:35`）：`- [ ] **标题** \`sev-PX\`` + 缩进 `状态:` 行 + `下一步：`/`日志：` | 状态值 `waiting-user/doing/done/blocked/todo`；标题自带 `sev-P1..3`；自由文本、无 schema | **3 条 waiting-user**（`:11` DV-VOICE-004+005、`:16` DV-UI-022、`:25` DV-ASSIST-001）→ 非空 |
| 工单 | 优先 HTTP `GET /orchestrator/api/tickets?state=person`，带请求头 `x-orchestrator-request: 1`（实测 200、`{"items":[],"total":0}`；缺头 403，`superagent/src/app/http.ts:75-78`）；工程侧可 `better-sqlite3` `{readonly,fileMustExist}` 读 `orchestrator.sqlite` 表 `ticket` | `stage.action = delivery/answer/review/blocked/failed`（`superagent/src/core/stage.ts:5`）；报告态 `progress/waiting/ready/blocked/failed/dropped`（`core/model.ts:216`） | person 0 / open 0；库里唯一 1 条已 ended（11-12）→ **空** |
| 进化待审批 | 只读 `evolution.db` 表 `proposal`（`dsh-evolution/src/records.mjs:329`）；待审批 = `proposed/validated` 的头版本（`:1734`）。HTTP `/dsh-evolution/api/proposals` 要面板会话，裸请求 401 | `state: proposed/validating/validated/rejected/published/superseded/rolled_back`（`:50-58`） | proposal/publication/evidence/validation 全 0 → **空**；401 必须算「读不到」，不能算「没有」 |
| schedule 提醒 | 读 `storages/schedule.json`（storage domain `schedule` v1，`packages/schedule/schedule/src/storage.ts:57-58`）：`tasks.<id> = {sessionId, record{title,prompt,scheduledAt,…}, status, lastDelivery, deliveryHistory}` | `status === 'active'` 且 `scheduledAt` 将到；时间为 RFC3339 UTC 毫秒 | 1 条任务但 `inactive`（11-19 已投递）→ **active 0** |
| goal / todo | 原始日志 `session.v4.jsonl.zstd` 读不了；读投影 `storages/session_projcache/sessions/<id>.json` 的 `record.rows.goal.val.current` 与 `record.rows.todos.val[]` | goal `phase: active/paused/blocked/complete`（`goal/types.ts:45-49`）；todo `pending/in_progress/completed`（`:25`） | goal：3 个 session 有 current，**全 complete**；todo：6 个 session 有列表、4 个仍有未完成（单会话 6–10 条）→ 只取 in_progress/当前轮未完成 |

这四条是扫描器必须吃进去的设计约束（不是实现细节）：

1. **幂等键要带会话**：goal/todo 的 `key` 必须是 `goal:<sessionId>:<id>`，否则跨会话撞车；`source` 收窄成枚举 `todolist|ticket|proposal|schedule|goal|todo`，`id`/`sessionId` 独立成字段。
2. **每条要带证据**：`evidence`（`文件:行号` 或 `表名+id`）+ `severity`（TODOLIST 的 `sev-P1..3`）；没有 `evidence`，「接受即派活」无法验收（openmuse Ideas 的形状要求的也是这个）。
3. **「空」与「读不到」是两件事**：proposal 的 0 与 401 要分开显示；投影缓存是 write-behind（session 创建/turn-end/dispose 才检查点），进行中的 todo 可能滞后一步——滞后要标出来，不能当 0。
4. **时间与隐私**：schedule 是 UTC 毫秒、sqlite 是 ISO Z、投影是 epoch ms、TODOLIST 是本地无时区字符串——统一到 Asia/Shanghai 再比；ticket 的 `prompt`、TODOLIST 的 `Scope` 含真实路径与对话原文，进产物要截断（≤120 字）、**不进模型**。另外 `ReadAllBytes` 遇 Windows 锁要 `FileShare.ReadWrite`，不要递归扫 `.artifacts`（里面有个 34 MB 的 manifest）。

---

## 3. 缺口清单（「不完善的地方」逐条）

| 编号 | 缺口 | 证据 | 影响 |
| --- | --- | --- | --- |
| **G1** | **没有产出侧**：仓库里没有任何代码写 `today/*.json`；只有 worker 提示词要求模型在工单收工时手写 | `patches/superagent-worker-today.patch:15-23`；全仓 grep 无写者 | 「每天主动梳理」没有载体；右栏只能等某张工单收工 |
| **G2** | **两类内容没有地方放语义**：卡只有 `title/body/nodes`，`kind/source/severity/evidence/action/why/url` 全被丢弃；五源里只有 TODOLIST 自带 `sev-P1..3`，其余源的证据要扫描器自己带 | `index.js:167-170`；`client.js:2443-2455` | 「注意」与「想了解」无法区分、排序、过滤；也画不出「来源 + 为什么 + 去哪」；没有 `evidence` 就无法验收「接受即派活」 |
| **G3** | **没有运行状态**：无 `ranAt / lastError / consecutiveFailures`，失败与「今天没卡」同一个空态 | `client.js:2298-2334` | 用户无法判断「是没跑、跑挂了、还是真没事」 |
| **G4** | **没有手动触发**：刷新键只重读文件；宿主只有 GET | `client.js:2471-2487`；`index.js:252-264` | 想「现在就跑一次」只能重启或手改文件 |
| **G5** | **没有配置面**：时刻、频率、开关、兴趣、数据源一个都没有入口 | 全仓无 `daily/config`；VIVY工具白名单只有上下文洞察 | 用户无法调，也就无法把「每天几次、几点、关注什么」交给他 |
| **G6** | **载体未定且 v1 推荐的没落地**：v1 推荐 Y2（插件 check-in），9 天过去没有任何实现 | v1 §4.2；`TODOLIST.md` DV-UI-014 | 这是本轮的「做还是不做」的总开关 |
| **G7** | **左栏是否提示未定**：右栏之外没有「她主动说一句」的落点 | `client.js` 左栏只渲染会话消息 | 「简报好了」要不要出现在聊天里，是产品决定 |
| **G8** | **记忆没有事实级条目**：recap 契约仍只有 summary/next_action | `parse.mjs:20,46-47`；`prompt.mjs:22-40` | 只记得「那阵子在干什么」，记不住「你偏好什么、决定了什么」 |
| **G9** | **「何时该用记忆」缺失**：POLICY section 被 `complete` 吞掉 | `dsh-mempalace/src/index.mjs:101-105` | 召回送进来了，但模型不主动用；表现为「不问她就不提」 |
| **G10** | **记忆呈现变体是全局单选**：`platform` 配置只有一个值 | `card-prompt.mjs:40,51,89-98` | v1 的 D9「加一个 daily 分支」**不够**：想让日常页有单独口吻，得按会话/agent 选变体 |
| **G11** | **历史只记录「有卡的日子」**：两次运行之间的差异、失败、耗时都丢了 | `index.js:202-225` | 无法回答「上周三为什么没出简报」；也没法做趋势 |
| **G12** | **测试与可观测缺口**：调度 0 覆盖；刷新键、失败态无测试；没有作业审计 | 本仓 `tests/` grep 无 schedule；`tests/daily-client.test.mjs` 无刷新用例 | 作业是「没人看得见的后台进程」，没有失败测试就等于没有失败语义 |
| **G13** | **记忆里没有「偏好与事实」**：卡 80 条全是 recap 工作笔记，0 条 owner/偏好/事实；注入文本两节全是任务语境 | 本机 `memory-card.json`、`memory-card-prompt-qq.md` 实测 | 「记住他说过的事」目前只做到「记住我们在干什么」；偏好类信息进不来也读不回 |

附带发现（文档与代码不一致，不影响本轮结论）：

- `TODOLIST.md` DV-UI-022 写「worker 提示词仍只教 title/body」，但补丁的 v2 已经教 `nodes`（`patches/superagent-worker-today.patch:17-18`，产物 `superagent/lib/index.js:3259-3267` 可搜到）。真正没接的是**触发**——worker 只在工单收工时写，不是每天写。
- `plugins/dsh-daily/package.json:7` 的描述仍写「只有界面 / 今天 这周 记录」，与实际不符。

---

## 4. 接线工作分解（用户问的「具体有哪些工作」）

按依赖顺序，W 编号在 §8 的决策里被引用。量级是粗估（依据：本仓同类改动，如 Today v2 的宿主+客户端+测试约 1 人日）。

| 编号 | 工作 | 做什么 | 依赖 | 量级 |
| --- | --- | --- | --- | --- |
| **W1** | 产物契约 v1 | 新增 `$DSH_HOME/daily/<date>.json`：`{ranAt, attention[], digest[], warnings[], error?}`；`attention` 项含 `key/title/why/action/source{type,id?,sessionId?}/severity/evidence/since/due?`，`digest` 项含 `title/summary/why/url/source`。宿主 `/today` 同时读它并按 `kind` 合并进 `cards`（或新增 `/brief` 字段），**不改 worker 的 `today/*.json`** | D3 | 0.3 人日 |
| **W2** | 作业运行时 | `dsh-daily` 宿主半加：`appReady.onReady` + 每分钟 tick（到点判定、错过跳过、单飞锁）→ 执行扫描 → 原子写产物 + `state.json`；`GET /api/status`、`POST /api/run`（手动跑一次） | W1、D2 | 0.5 人日 |
| **W3** | 规则扫描器 | 五源只读（读法见 §2.5）：TODOLIST 解析 NOW 块；工单走 HTTP `/orchestrator/api/tickets?state=person`（失败回落 readonly sqlite）；提案读 `evolution.db`；schedule 读 `storages/schedule.json`；goal/todo 读投影 → `attention[]`；幂等键带 sessionId；坏源只跳过该源，`warnings[]` 里区分「读不到」与「没有」；零模型 | W1、D4 | 0.7 人日 |
| **W4** | 每日编辑（二期） | 到达 `digestAt` 且当天未跑过 → 读兴趣主题 + 源清单 → 一次 LLM → `digest[]`；预算上限、超时、失败一次说一次 | W2、D5、D6 | 0.7 人日 |
| **W5** | 右栏呈现与状态 | Today 内分「需要注意 / 想了解」两区（或独立「助手」页）；每区空态与失败态分开；标题条显示「上次运行 / 下次 / 连续失败」；保留手动刷新 | W1、W2 | 0.5 人日 |
| **W6** | 配置面板 | VIVY工具 → 「个人助手」面板：总览 / 每日任务 / 偏好 / 数据源 / 高级；`GET+PUT /dsh-daily/api/config`、`POST /api/run`；保存即生效；改 `sidebar-core.js` 的 TOOL 白名单 + README + 测试 | W2、D9、D11 | 0.8 人日 |
| **W7** | 记忆面补齐（可选，单独一期） | recap 契约加 `facts[]`（只收用户明说/确认过的事）；给 master 补一段「何时该用记忆」的 context；若拍 D10 才做按会话变体 | D10 | 0.6 人日 |
| **W8** | 接线与验证 | 不需要新插件就不改 profile；补测试（扫描器、tick 判定、路由鉴权、面板渲染、失败语义）；隔离实例 3083 + 真 Chrome 截图；本机 `npm run stop && npm start` 由你执行 | 全部 | 0.6 人日 |

**一期（W1+W2+W3+W5+W6+W8）≈ 3.4 人日；二期（W4）≈ +0.7；W7 另算 0.6。** 一期做完，右栏第一次有「每天自动产出」的真数据，且用户能在 VIVY工具 里改时刻和偏好。

---

## 5. 配置面设计（用户核心诉求）

### 5.1 位置：VIVY工具 一枚面板，配置与状态同页

- **主入口（按你的要求）**：VIVY工具 → 「个人助手」（新 `sidebar.panellist` + 同 key 的 `main` 页，`label: () => '个人助手'`，`order: 17`，排在「进化 15 / 我看到了 16」之后）。它既是「配」的地方（任务、时刻、兴趣、数据源、失败策略），也是「用」的地方（今天的状态、立即跑一次、最近产物）。理由：个人助手是每天要看一眼的东西，配置和状态分两处会让人来回跳。
- **需要同步改的地方**：`plugins/dsh-vivy-studio/sidebar-core.js:54` 的 `TOOL` 正则同时加中英 label（`个人助手|assistant`）；`README.md` 的分组成员说明；`tests/vivy-sidebar-core.test.mjs` 的断言。**漏改的后果**：面板被折进 `VIVY心核`（`sidebar-core.js:99`：不匹配即归心核）。
- **备选（不推荐同时做）**：`settings.section` 独占一节（id `assistant`、order 10–14，参考皮肤 5 / 人格 6 / 语音 7 / 世界网关 9）。原生、不用碰侧栏白名单，但每次看「今天跑没跑」要进设置两级。
- **硬约束**：两处**只能选一个**做配置编辑器，另一个最多放一行跳转；否则就是两份真相。

### 5.2 存储：配置与状态分文件，产物一天一个

```
$DSH_HOME/daily/config.json    ← 用户配置（面板写；原子替换）
$DSH_HOME/daily/state.json     ← 运行时状态（作业写：lastRunAt、lastError、consecutiveFailures、lastDigestAt）
$DSH_HOME/daily/<date>.json    ← 当天产物（W1 的契约）
```

- 做法照本仓最完整的一份：`plugins/dsh-evolution/src/dream.mjs:39-83`（目录锁写 pid + `tmp → fsync → rename`，进程内串行化）；次选 `plugins/dsh-vivy-tone/src/tone.mjs:76-83`（`.<file>.tmp` + `renameSync`）。权限按 `voice/config.json` 的 `0o600`。
- 分开的理由：作业每跑一次都会更新状态；如果状态和配置同文件，写状态就会有覆盖用户刚保存配置的窗口（读-改-写竞态）。
- `today/` 目录仍只由 worker 手写、dsh-daily 只读消费；作业的产物写 `daily/`，两个写者永不碰同一个文件（D3）。

### 5.3 配置项（默认值即推荐值）

| 组 | 字段 | 默认 | 范围/校验 | 生效时机 |
| --- | --- | --- | --- | --- |
| 总览 | `enabled` | `true` | boolean | 立即（关掉后下一次 tick 不再跑） |
| 每日任务 | `attention.everyMinutes` | `15` | 5–240，且 ≥ 一次扫描的最长耗时 | 下次 tick |
| | `digest.at` | `08:30` | `HH:mm`（本地时区） | 下一次到点 |
| | `digest.days` | `每天` | 每天 / 工作日 | 下一次到点 |
| | `missed` | `skip` | `skip`（错过不补跑）/ `run-on-start`（启动后补一次） | 下次判定 |
| 内容偏好 | `preferences.topics` | 空（首次需填 3–5 条） | 每条 ≤40 字，最多 8 条 | 下次 digest |
| | `preferences.maxItems` | `8` | 3–20 | 下次 digest |
| | `preferences.language` | `zh` | `zh` / `en` | 下次 digest |
| | `preferences.length` | `short` | `short`（每条 ≤80 字）/ `normal`（≤160 字） | 下次 digest |
| 数据源 | `sources.todolist` | `true` | boolean | 下次扫描 |
| | `sources.tickets` | `true` | boolean | 下次扫描 |
| | `sources.proposals` | `true` | boolean | 下次扫描 |
| | `sources.schedules` | `true` | boolean | 下次扫描 |
| | `sources.goals` | `false` | boolean（goal/todo 默认关：噪音大） | 下次扫描 |
| 失败 | `failure.maxConsecutive` | `3` | 1–10；达到后自动 `paused` 并在面板明说 | 失败后 |
| 保留 | `retentionDays` | `30` | 1–365；清理只删 `daily/*.json` 与旧产物 | 每天 |
| 高级 | 产物目录 / 模型覆盖 / 预算 | 留空=跟随默认 | 只读展示 + 覆盖 | 下次运行 |

五源的具体读法、今天是否为空、以及每条的「证据」要求见 §2.5。goal/todo 默认关不是保守：今天 goal 三个全 `complete`，todo 单会话 6–10 条——全量放进「注意」就是噪音。

### 5.4 面板页面（五块 + 一块只读）

1. **总览**：开关、状态徽标（正常/暂停/失败）、上次运行 / 下次到点 / 连续失败次数、「立即跑一次」（POST `/run`）。
2. **每日任务**：扫描频率、digest 时刻与日子、错过策略。
3. **偏好**：兴趣主题（可增删，3–5 条起）、条数、语言、长度。
4. **数据源**：五源开关 + 一行说明「这些都不需要模型」。
5. **高级**：保留天数、产物目录、最近 7 天产物列表（可点开看当天原始 JSON 摘要）。
6. **记忆（只读展示，不在这里改）**：卡片条数、最近 recap 时间、召回开关——只显示，改仍去「记忆卡片 / 记忆宫殿」面板，避免两份真相。

### 5.5 生效与失败语义

- 保存即生效：面板 PUT 成功后写 `config.json`，作业下次 tick 读盘（内存缓存 + mtime 失效）。
- 保存校验：`at` 必须 `HH:mm`、`topics` 非空才允许开 digest、`everyMinutes` 不得小于一次扫描实测耗时 ×2。
- 作业失败：写 `state.json` 的 `lastError` 与 `consecutiveFailures`，**不重试**；连续达到 `failure.maxConsecutive` 自动 `paused`，面板顶部红条说明「连续 3 次失败，已停用；查看原因 / 重新启用」。
- 手动跑不受 `paused` 限制（人明确要求）。
- 产物原子写：临时文件 `flag:'wx'` + `rename`；失败时不写半截文件。

---

## 6. 候选方案对比（最简 + 备选 + 依据）

| 决策点 | 推荐 | 备选 | 依据 |
| --- | --- | --- | --- |
| 载体 | **A1 放进 `dsh-daily`** | A2 新插件 `dsh-assistant`；A3 扩 `dsh-evolution` 的 dream | A1 复用已有宿主路由/校验/历史/前端，少一个子模块与一套接线；A2 隔离更干净但多一次 profile/OT 成本，且右栏仍要读它；A3 的语义是「进化」，塞日常梳理会让两件事的失败语义互相污染 |
| 产物 | **B2 独立 `daily/<date>.json`，宿主合并下发** | B1 扩 `today/<date>.json` 让作业与 worker 同写；B3 每类一个文件 | B1 两个写者同文件，必须定义读-改-写协议，且 worker 是模型手写，容易覆盖；B2 写者单一、失败独立、回滚就是删一天的文件，右栏只需多读一个字段 |
| 配置 UI | **C1 自建 VIVY工具面板（推，按你的要求）** | C2 `settings.section` 独占一节；C3 只做 `settings.general.item` 一行 | 个人助手是「每天要看一眼」的东西，状态与「立即跑一次」必须和配置同屏；C2 原生但要多进两级，C3 只够一个开关。代价：C1 要改侧栏白名单（TOOL + README + 测试），C2 不用 |
| 调度判定 | **T1 每分钟 tick + 到点判定（状态文件记 lastRunAt）** | T2 `setInterval(24h)`；T3 用 DSH schedule | T2 重启后漂移、错过语义不可控；T3 会往左栏插消息且 reset 后全废 |
| 记忆面 | **E1 本期只做 W1/W2/W3/W5/W6+W8，记忆面单独一期** | E2 与记忆面一起做 | 一期先让「每天有产出」成立；记忆 facts 是契约改动，混做会让面板与记忆两条线的验收互相拖 |
| 手动触发 | **F1 面板按钮 + `POST /api/run`** | F2 只靠刷新重读 | 「立即跑一次」是调试和信任的关键；没有它，用户只能等 15 分钟 |

---

## 7. 卡点

- **K1 五源只读的并发与锁**：两个 sqlite 已用 `better-sqlite3 {readonly:true,fileMustExist:true}` 实测可读（宿主正在写 WAL）；但 Windows 文件锁要 `FileShare.ReadWrite`，**不要先复制库**（会脱离 WAL）。扫描器必须只读、读不到就跳过、绝不写源。
- **K2 工单/审批类数据源的形状会变，而且「读不到」要单独算**：`person/*` 的判定在 `superagent/src/core/stage.ts:5`（不在 `sessions.ts`），补丁升级可能改；进化 proposals 的 HTTP 要面板会话（裸请求 401）——**401 与「0 条」必须分开显示**；goal/todo 投影是 write-behind，进行中的一步可能滞后，滞后要标出来。
- **K3 兴趣主题与外部抓取**：本机 `web_search` 没有 key（v1 实测），「想了解」只能抓指定源（RSS/官方页面/GitHub）——所以第一版是「源清单 + 抓取」，不是「自由搜索」。这项要在配置面板里明说。
- **K4 成本**：recap 已经每 30 分钟一次隔离调用（本机 82 条）；再叠加每天一次 digest 是合理的，但「每 15 分钟跑一次模型」不行。规则扫描必须零模型，这是硬约束。
- **K5 产物与 worker 的 `today.json` 语义分离**：worker 写的是「今天发生了什么」，作业写的是「今天要注意什么/想了解什么」——两套内容不要混进同一批卡，否则历史会一边有复盘一边有建议，读的人分不清。
- **K6 左栏污染**：作业不能往 master 会话里插消息（v1 的 K8）；「简报好了」若要做，只能是右栏一行或面板徽标，且可关。
- **K7 面板与侧栏分组的耦合**：`VIVY工具` 是 DOM 白名单，改正则要同步 README 与测试；漏改的后果是面板被折进 `VIVY心核`（用户会看见它跑到别处去）。
- **K8 状态文件与配置文件的权限**：两个文件都含运行时信息，不写密钥；按 `voice/config.json` 的 `0o600` 惯例。
- **K9 重启后补跑**：宿主重启时若已过 `digestAt` 且当天没跑，按 `missed` 决定补不补；默认 `skip`（与 OpenBot 一致）。

---

## 8. 一期决策记录（2026-11-23 已确认）

| 编号 | 问题 | 选项 | 推荐 | 影响面 |
| --- | --- | --- | --- | --- |
| **D1** | 做不做、分几期 | 一期零模型+配置 / 一次做完 / 先只做配置面板 | **一期零模型+配置；二期加 digest** | 本轮全部工作 |
| **D2** | 作业载体 | A1 `dsh-daily` / A2 新插件 / A3 扩 dream | **A1** | 少一个子模块；复用宿主路由与右栏 |
| **D3** | 产物落点 | B2 `daily/<date>.json` + 合并 / B1 扩 today / B3 分文件 | **B2** | 与 worker 的 `today.json` 解耦 |
| **D4** | 「注意」扫哪些源 | 五源全开 / 只 TODOLIST+工单 / 五源但 goal 默认关 | **五源，goal 默认关** | 噪音与价值 |
| **D5** | digest 频率与时刻 | 每天 1 次可配 / 每天 2 次 / 每周 | **每天 1 次、时刻可配、错过跳过** | 成本与体验 |
| **D6** | 兴趣从哪来 | 手填 3–5 条 / 从对话学 / 两者 | **先手填；学留二期** | 需要可编辑入口（面板已含） |
| **D7** | 失败语义 | 重试 N 次 / 说一次+连败停用 / 静默 | **说一次、连败停用** | 不刷屏、不静默烧钱 |
| **D8** | 左栏提示 | 只右栏 / 右栏+面板徽标 / 右栏+左栏一行 | **右栏+面板徽标（一期）；左栏一行二期再定** | 左栏是否被主动说话占用 |
| **D9** | 配置生效 | 保存即生效（下次 tick） / 保存后重启生效 | **保存即生效** | 面板 PUT 的正确性 |
| **D10** | 记忆面本期做不做 | 本期不做 / 只做 facts / facts+何时该用+按会话变体 | **本期不做；下一期按 X1 做 facts + 何时该用**（变体另议，见 G10） | 左栏可感知层 |
| **D11** | 面板位置与命名 | C1 VIVY工具「个人助手」 / C2 `settings.section` 专区 / C3 两处都做 | **C1（按你的要求）；order 17，TOOL 白名单中英都加；两处只能选一个编辑器，C2 只留一行跳转** | 侧栏改白名单；漏改会被折进心核 |
| **D12** | 面板上的只读记忆块 | 做 / 不做 | **做（只读三行）** | 用户能一眼看到记忆在不在跑 |

一期选择及六路只读源的最终范围以实施记录为准。二期推荐编辑见 DV-ASSIST-004。

---

## 9. 拍板后的验证计划（本轮不做）

| 层 | 验什么 | 怎么验 | 通过标准 |
| --- | --- | --- | --- |
| 单元 | 扫描器五源夹具；幂等键（含 sessionId）；坏源跳过；「读不到」与「0 条」分开；时间统一到 Asia/Shanghai | `node --test tests/daily-job.test.mjs`（新增） | 每条源一条用例；401 与空各自一条；坏源不炸整轮 |
| 单元 | tick 判定：未到点/到点/错过/暂停/连败停用/手动跑 | 同上，注入假时钟 | 六种状态各一条 |
| 单元 | 配置读写：默认值、越界拒绝、原子写、mtime 失效 | 同上 | 写坏配置不覆盖好配置 |
| 单元 | 路由：`GET status`、`POST run`、`PUT config` 的本机/同源/会话校验 | 宿主路由测试（照 `tests/daily-today.test.mjs` 的写法） | 跨站 403；非本机 403 |
| 客户端 | 两区分组、空态、失败态、徽标、刷新 | jsdom 用例（照 `tests/daily-client.test.mjs`） | 失败与没跑在 DOM 上可区分 |
| 集成 | 隔离实例（独立 `DSH_HOME`，3083）+ 真 Chrome：手动跑一次 → 产物 → 右栏出现；改时刻 → 下次时间变化；连续失败 → 红条与停用 | `npm run stop` 不动 3082，用独立 home 起 3083；截图存档 | 三张截图 + 页面错误 0 |
| 验收 | 你在 3082 上重启后看：VIVY工具 有「个人助手」；面板能保存；右栏有「需要注意」；点「立即跑一次」30 秒内出结果 | 需你执行 `npm run stop && npm start` | 见 `acceptance.md` |

---

## 10. 未核实

- **五源今天的实际状态**：已实测（§2.5：TODOLIST 3 条、工单 0、提案 0、schedule active 0、goal 全 complete、todo 4 个会话有未完成）。但**扫描器还没写**，所以「跑起来究竟产出几条」是推断——尤其 todo 的取舍（in_progress 全取，还是只取当前轮未完成）要落成可测规则，否则第一版就会刷屏。
- **sqlite 只读的长时间并发**：单次只读已实测可用（readonly + WAL）；但「宿主 checkpoint 时读到半截」与「多进程长连接」没有复现，施工时仍按「读失败就跳过并记 warning」写。
- **工单状态枚举的稳定性**：`person/*` 来自 `superagent/src/core/stage.ts:5`，补丁升级后是否变，未核。
- **goal/todo 投影的滞后窗口**：write-behind 在 session 创建/turn-end/dispose 检查点；一轮进行中最多滞后多久未测。
- **「错过」跨重启的真实行为**：本仓 `schedule` 的「只补最近一次」只有上游注释与 spec，未真机复现（v1 已记，本轮不重复）。
- **面板在 rail（36px）宽度下的布局**：与上下文洞察同一套侧栏，理论上同样折叠；未做视觉验证。
- **记忆 facts 的提示词效果**：X1 的「只写用户明说的事」是否能约束住模型，没做 A/B；v1 已列为首个验证点。

---

## 11. 参考

- v1 外部四家（2026-11-15）：OpenBot Routines / Automatic learning、Letta Sleep-time Compute、Khoj Automations、本地 OpenMuse / OpenDots（只读源码）。URL 见 [personal-assistant-loop.md](personal-assistant-loop.md) §7。
- 本仓证据（本轮实测/源码，按出现顺序）：`plugins/dsh-daily/index.js`、`plugins/dsh-daily/client.js`、`plugins/memory/src/card-prompt.mjs`、`plugins/memory/src/service.mjs`（指纹与变体）、`plugins/dsh-actmem-recap/src/{index,parse,prompt,remember}.mjs`、`plugins/dsh-mempalace/src/{index,config}.mjs`、`src/recall/{inject,render}.mjs`、`plugins/dsh-evolution/src/dream.mjs`（定时器与 journal 原子写）、`plugins/dsh-vivy-studio/sidebar-core.js`、`deepseek-harness/packages/client/ui-settings/src/client/contract/slots.ts`、`patches/superagent-worker-today.patch`、`patches/superagent-schedule.patch`、`scripts/lib/source.mjs:212-250`（补丁 build-only）、`$DSH_HOME/{today,memory/data,actmem-recap,memory/config.json,mempalace/config.json}` 本机状态。
