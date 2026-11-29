# Agent Memory 接线缺口与表示层方案

> 需求原文（主人 2026-11-21）：
> ①「现在的 actmem 会记录来源的索引吗」
> ②「我觉得尽可能少吧……让这个过程只记录 sessionid，然后关键是 dsh 在搜索的时候能够快速找到这个会话的全量历史记录我们就算成功了」
> ③「顶层索引层我觉得全灌确实得再想想……wiki 的话，我在想是不是得做到我之前说的 obsidian 接入那边会比较好，我们之前 diva research 是不是有这个内容？」
> ④「其实我们要做的事情就是改一下线就可以了是吧？真正要加的缺了的功能，应该只有 wiki?」
>
> 结论时间：2026-11-21（Asia/Shanghai） · 方法：读源码定位约束 + 查运行时真实数据，**未改任何代码、未改任何配置、未写任何记忆**。

---

## 0. 结论

1. **外部参照值得抄的不是「四层」，而是「dreaming 用 transcript 校验记忆」这一条闭环**。四层（Transcripts → Memory Notes → Representations → Injected Context）只是这条闭环的工程化结果。
2. **我方 dreaming 的骨架比 Anthropic 那篇更硬**（冻结快照、事件级 digest、单飞门、只提候选不落地、人审门），但**做梦只能产出 skill / persona 两类候选**，改不了记忆、改不了知识（`dream.mjs:197`）。外部最核心的那件事——「用原始对话纠正记错的记忆」——在我们这里**没有结构路径**。
3. **「只缺 wiki」不成立**。缺口按性质分三类：
   - **纯改线**：sessionId 溯源（4 行）、记忆写入判据换一句提示；
   - **看着像改线、其实缺零件**：dream 扩到 actmem / mempalace —— 发布通道有（`OWNERS.versionedWrite: true`），但**全仓没有任何东西产出 4 项 checks**，接过去会卡在 validation；
   - **真新增**：wiki 表示层、顶层索引层、（半件）可执行验证环。
4. **wiki 应该长在 notes 域，Obsidian 只当渲染器**。DIVA 侧 2026-11-10/11 已有三份研究与定稿方案，但**代码至今为 0**（M0 都没开工）。wiki 与那份方案不是同一件事：那份方案写的是「人的笔记只读可检索」，wiki 是「agent 自己写和维护的表示层」——形态一样，写者、可变性、边界完全不同。
5. **顶层索引层不需要发明新格式**。notes 方案里的 `path + heading + 行号` 已是样板；索引只需两种同构指针：`session:<id>`（指向全量 transcript）与 `note:<path>#<heading>`（指向笔记/wiki 段落）。**命中即定位**。
6. **产率为 0 尚未定因**，但已实测：8 次自动请求只 1 次 settled 且 0 候选。在查清之前，任何「加表示层」的动作都可能是在维护一个空目录。

---

## 1. 外部参照（原文）

- **一手来源**：Anthropic, *The components of agent memory*, 2026-11-06, Lance Martin（Engineering）。
  <https://www.anthropic.com/research/components-of-agent-memory>
- **二手引子**（中文阶段性总结，本次调研的起点）：@xiaogaifun（小盖），2026-11-20，帖子正文指向 X Article `2123709524993613824`。
  <https://x.com/xiaogaifun/status/2123710596139139286>
- 原文自述其「dreaming / sleep-time compute」思路来自 Letta 与 UC Berkeley 的 sleep-time compute（原文第 3 段）。

### 1.1 原文的关键实证（用于对照，数字均为原文所述）

| 实验 | 结果 |
| --- | --- |
| CL-Bench 1.0 数据库任务（每问新 session + 持久记忆目录） | 模型自我闭环程度差异极大：Sonnet 4.6 只写未验证猜测；Opus 4.7 合成单份参考文档并标注已核实/未确认；Opus 5 首次闭环（规则 + 它如何知道规则为真 + 陷阱警告）；Opus 5.5 / Sonnet 5.5 同样闭环 |
| 宝可梦红（约 1 万步时对比记忆目录） | Sonnet 3.7：413 文件 / 225 目录，1 个徽章；Fable 5：9 文件 / 2 目录 + `global.md`，4 个徽章。3.7 在 1 万步后 17 步内新建 6 文件、删 9 文件，游戏内未行动 |
| 显著性判据（原文宝可梦节） | 每回合屏幕上能读到的状态（钱、坐标）写进记忆是冗余；只有策略、计划、验证过的规则是「不写就消失」的 |
| 规则约束实验 | 「只记录失败」这条硬规则让 Opus 5 与 Opus 4.7 的记忆增益大幅下降；对强模型，自由判断优于预先固定规则 |
| dreaming 纠错（月见山独木桥） | 错误笔记「精灵中心在东边」→ 三次掉回原路 → 模型写出「我不如停下别再循环」→ 未到华蓝市；用 dreaming 对照 transcript 改正后直达 |
| Wiki 规模（Stainless 语料约 35 万文件 / 约 4.2 亿 token，25 题） | dreaming 从 2 轮扩到 128 轮：13% → 48%；wiki + 搜索 54% → 61%（纯搜索 53%，仅 wiki 最高 48%）；搜索 + wiki 每题省约 2 万 token |
| Harvey LAB 并购（24 题，过半需跨文档） | 跨文档项 wiki 87% vs 纯搜索 73%；单文档可检索任务无增益；有一次 wiki 长得比源文档还大（抽象失败，原文引博尔赫斯《论精确的科学》） |
| 顶层注入 | Claude Code 只注入 `MEMORY.md` 前 200 行 / 25KB 当索引；指令文件越长遵从度越低 |
| 并发写反例 | 多 agent 并发写同一张合同条款表互相覆盖，57 个事实只剩 41（72%）；改成「一合同一页、一写者、逐字引用」后 57/57 |

原文自承的未决问题：写入时机（在会话内抓显著性 vs 后台 dreaming 的取舍）、记忆保鲜（drift 与存疑标记）、dreaming 的算力与 cadence、表示层自身幻觉的累积。

### 1.2 对原文的两点保留

1. 「让模型判断优于硬规则」的证据只有一种规则变体（只记失败）+ 自家同代模型纵向对比，外推要打折。
2. wiki 的增益是**条件性**的：跨文档综合、需要判断/算术时显著；单文档可检索时无增益甚至反效。它省的是检索成本，不是替代检索——原文自己也说 search + wiki 最好。

---

## 2. 我方现状（四层 + dreaming 对照）

| 层 | 状态 | 证据 |
| --- | --- | --- |
| Transcripts | **有，且比原文严** | 冻结快照 + 事件级 digest + 只认已完成轮次中的真人消息与工具回执：`plugins/dsh-evolution/src/dream.mjs:89-132`；读前 `flush()`：`:112`；实测一次快照 **7,100 refs / 26 sessions** |
| Memory Notes | **形态不同** | ActMem 记忆卡按条目 + 清晰度衰减（`vivid→clear→fuzzy→trace→forgotten`，`card-engine.mjs:43`；fuzzy 7 天 / forget 60 天，`:69-71`），不是「按主题的笔记文件」。实测 **50 条：vivid 4 / clear 9 / fuzzy 37 / pinned 0** |
| Representations（wiki） | **无** | 全仓 grep 无 `wiki` / `representation` 概念（仅文档里出现 QQ 文档 URL 的 `wiki` 字样）。MemPalace 有实体三元组 + 宫殿图（实测 entities 41 / triples 32），是抽取式图谱，不是可修剪的互链页面 |
| Injected Context | **有，但是「内容」不是「索引」** | `actmem:card` 注入已开（`cardInjection.enabled=true`），实测整卡渲染 **11,493 字节**进每个会话（`plugins/memory/src/card-prompt.mjs:26-40`），无「我知道什么、去哪找」的目录层 |
| Dreaming | **骨架更硬，作用域更窄** | 门禁/冷却/单飞/超时/幂等/人审齐备（`dream.mjs:12`、`:294`、`:462-485`）；候选类型白名单只有 `skill` / `persona`（`:197`） |

Dreaming 的运行时实测（`.artifacts/dsh-home/evolution/dream/<subject>/manifest.json`）：

- 配置：`{enabled: true, cooldownHours: 24, minSessions: 5, minPrimaryEvents: 10}`
- 8 次自动请求：6 次未成 run、**1 次 completed 但 0 候选**（6 张 fact card / 46 条 coverage）、1 次 blocked（跑满 2 小时超时）
- `consumed` 46 个 ref；`evolution.db` 四张表 **evidence / proposal / validation / publication 全为 0 行**

---

## 3. 三个缺口（按严重度）

### P0-1 表示层缺失

没有「一页一主题、互相链接、可由 dreaming 修剪」的知识结构。后果是可验证的：7,100 条证据只能逐页读并抽样，未读的记为 deferred（`skills/diva-dream/SKILL.md:22-28`），**先看地图再下钻这件事不存在**。原文那组跨文档 87% vs 73%、每题省 2 万 token 的收益，我方无从获得。

### P0-2 dreaming 只能改 skill / persona

`dream.mjs:197` 硬性要求 `kind` ∈ `{skill, persona}`；而 `records.mjs:70-100` 的 `OWNERS` 里 `actmem`（checks: dedupe/relation/privacy/recall）与 `mempalace`（checks: provenance/conflict/integrity/retrieval）都是 `versionedWrite: true`。**通道修好了，没有车走。**

### P0-3 产率为 0

见 §2 实测。原因未定：可能是覆盖不足（46/7100 ≈ 0.65%），也可能是基线确实无可改。**这是下一步唯一该先做的事**（纯读）。

---

## 4. 今日新发现：溯源在传输边界被剥

### 4.1 ActMem 记的「索引」是什么

记录上的索引性字段只有四个：`source`、`sourceId`、`provenance`（`{source, at, externalId, actor?, note?}`，`plugins/_shared/contracts.mjs:24-38`）、`relations`（`related|follow-up|contradicts|merged-from`，`plugins/memory/src/actmem.mjs:3-5`），另有 `conversationKey` / `subjectId` / `revision`。

三条写入路径的实际填充：

| 路径 | sourceId | provenance.externalId |
| --- | --- | --- |
| QQ / 桌宠消息流 | 空 | feed 条目 UUID（`card-engine.mjs:1652`） |
| 手动（**含全部 recap**） | `manual:<12 位 hash(now\|text)>` | 同 sourceId（`:2470`） |
| B 站 | entry id（`:1819`） | — |

实测卡上 50 条：`source = manual 49 / qq-owner 1`；有 `conversationKey` 的 1 条；`relations` **0 条**（`contradicts` 从未使用——没有来源锚点就无法自动判冲突）。

### 4.2 recap 有 sessionId，卡片没有

- recap 自己的账本 `.artifacts/dsh-home/actmem-recap/recaps.jsonl`：**49 条，49 条都有 `sessionId`**（11 个唯一会话），`cardStored: true` 49 条，字段含 `sessionId/trigger/turn/provider/model/historyBytes/usage`（`plugins/dsh-actmem-recap/src/index.mjs:106-127`）
- 写进卡片的 body 只有 `{scope, text, title, importance, tags}`（`src/remember.mjs:75-83`）
- 记忆插件侧 `safeManualPayload('add')` 是白名单（`plugins/memory/src/service.mjs:618-624`），**多传的 `sessionId` 会被丢弃**
- `addManualMemory` 再固定 `source:'manual'`、`sourceId: manual:<hash>`（`card-engine.mjs:2466-2483`）

结论：**49 条 recap 每条都知道自己属于哪场会话，但卡片侧完全不知道**，只剩标题里的「归队简报 · 时间戳 · 第 N 轮」——`turn` 是字符串不是字段，无法 join、无法被 dreaming 校验。

### 4.3 定位链已验证（这是「只改线」那条的可行性依据）

- 全量 transcript：`$DSH_HOME/sessions/<workspace-slug>/<sessionId>/session.v4.jsonl.zstd`，slug 由 workspace 路径派生，**必须扫 `sessions/*/<sessionId>/`，不能硬编码**
- 实测：recap 的 11 个唯一 sessionId **11/11 全部命中**；11 个会话合计 41.8 MB
- 单会话实测：`session-caa7518e…` 12.2 MB → `zstd -dc` **0.10 秒** → **13,243 条事件**（198 条用户消息 / 1802 条助手消息）
- 目录里只有 44 个 session，按 id 扫一层是微秒级，**不需要新建索引表**

### 4.4 落点选择

用 `provenance.externalId = "session:<id>"`（自由文本，`contracts.mjs:34-36` 允许任意字符串），**不改 schema、不迁移**。
**不要用 `conversationKey`**：那里有 `group:\d+` / `private:\d+` 的分区语义（`card-engine.mjs:2062`、`:2039-2043`），DSH 的 `session-<uuid>` 落在这套规则之外。

---

## 5. 「只改线」到底能拿到什么

| 目标 | 需要做什么 | 性质 |
| --- | --- | --- |
| 搜索时能从记忆找到该会话全量历史 | sessionId 贯通（4 行）+ 定位链（已验证） | **纯改线** |
| 记忆写入判据更准（「不写下来会消失」） | 改一句提示 | **零代码** |
| dreaming 能改记忆 / 知识 | 放开候选类型 **+ 补齐 checks 产出方** | **改线 + 新零件** |
| 顶层省 token（索引替代全灌） | 卡从「正文」改成「主题 + 指针」 | **新能力** |
| dreaming 自验证规则 | 只读回放通道 | **新能力（半件）** |
| 表示层 / wiki | 见 §6 | **新能力（大件）** |

关于 checks 产出方这条要写清楚：`plugins/dsh-evolution/src/http.mjs:430` 有 `POST /validation` 路由，`records.mjs:226-240` 的 `assertChecksCovered` 会校验 minChecks，但**全仓没有任何调用方**（`evolution.db` validation 0 行）。所以 dream 即使放开到 actmem/mempalace，第一步也会卡在 validation 上。

---

## 6. wiki：放 notes 域，Obsidian 当渲染器

### 6.1 DIVA 侧已有研究（都是文档，代码 0）

| 文档 | 时间 | 说了什么 |
| --- | --- | --- |
| `docs/research/mempalace-obsidian-integration.md` | 2026-11-10 | 生态全景：**不存在 MemPalace 官方 Obsidian 插件**；`topic:mempalace` 77 个仓库里同时提 Obsidian 的 6 个，逐个看过的 5 个都不是插件；最省路线是「只读侧边栏插件直连后端 API」，卡点是第三方读通道（面板有 DSH 会话鉴权、无 CORS） |
| `docs/research/obsidian-mempalace-feasibility.md` | 2026-11-11 | 可行性 + 定稿：推荐 **A 独立 notes 域**（同库不同表，`project='obsidian'` 当隔离 wing）；M0 只读索引 2–2.5 人日、M1 写 1 人日、M2 可见性 1.5–2.5 人日；三步检索（`memory_search → obsidian_read`），**结果自带 `path + heading + 行号`**；`§6` 写路径安全 6 条（只 append/create、原子写、sha256 前置校验、路径白名单、create 幂等、写后单篇重建）；`§11.8` 还挂着 4 件待拍 |
| `docs/research/mnemos-deep-dive.md` | 2026-11-13 | mnemos 的笔记 schema（frontmatter + Summary/Decisions/Done/Next Steps/Problems/See Also 六段 + 首现实体 wikilink）可直接当模板；反面教训是「不要把产品耦合到宿主 hook 生命周期」 |

**现状核实**：`plugins/` 下无任何 obsidian 文件，全仓 `.mjs/.js/.ts` 无 obsidian 引用。**研究停在 2026-11-11，未落地。**

### 6.2 它不是 wiki，差在「谁写」

| | 那份 notes 方案 | Anthropic 的 wiki |
| --- | --- | --- |
| 写者 | 人写，agent 只 `append` / `create`（`§6.1` 明确禁 replace/delete） | agent 自己写和维护，由 dreaming 增量建页、合并重复、修剪 |
| 可变性 | 可变文件，`path` 主键 + `sha256` 变更检测 | 需要重写、需要删页、需要修断链 |
| 目的 | 人能搜到自己的笔记 | 给未来的 agent 当地图，降低检索成本 |

形态一样（markdown + 互链），**写者、可变性、边界完全不同**。

### 6.3 结论：wiki 属于 notes 域，Obsidian 只做投影

理由：notes 域已经有 `path` 主键 + `sha256` + `heading_path/line_start/line_end` + 索引，**wiki 页天然是 notes 的一种**；Obsidian 天然是 markdown + wikilink 的渲染器，人还能手动改。

三条必须钉死的边界：

1. **写者隔离**：人的笔记只 append/create；agent 的 wiki 放独立子目录（如 `_agent/wiki/`），只由 dreaming 写。否则修剪断链会改到人的笔记。
2. **可变性冲突**：wiki 要重写、要删页，而 `§6.1` 禁 replace/delete。建议走「新建 + 旧页标 stale」而不是开 delete，符合项目一贯的「只追加」风格。
3. **真相源**：Obsidian 是文件系统、没有账本，页面被重写旧版就没了。建议 wiki 正文**同时**进 notes 表 + `knowledge_commits` 追加账本（`plugins/dsh-mempalace/README.md:139-168`：追加式账本、四项 checks 全 true 才落账、可回滚），Obsidian 只做投影。

**前置**：wiki 走 notes 域 ⇒ **M0 是前置**（没有 notes 域就没有地方放 wiki 页）。`obsidian-mempalace-feasibility.md §11.8` 那 4 件待拍（图投影范围 / 索引触发方式 / 中文嵌入选本地多语还是先只上 trigram / M1 写是否开放）需要一并拍掉，别让 wiki 变成悬空立项。

---

## 7. 顶层索引层：不用发明新格式

现状是「整卡 11,493 字节全灌」，卡满了只能靠衰减和容量挤掉——**用遗忘来控成本，而不是用索引**。

主张：把卡的渲染从「正文」改成「主题 + 指针」，指针只需两种，且同构：

| 指针 | 指向 | 状态 |
| --- | --- | --- |
| `session:<id>` | 全量 transcript（`sessions/*/<id>/session.v4.jsonl.zstd`） | 定位链已验证（§4.3） |
| `note:<path>#<heading>` | 笔记 / wiki 页的定位段 | notes 方案已有 `path + heading + 行号` |

两者都是「命中即定位」，agent 拿到指针就能两步读到原文。这样索引层不是一个新系统，只是**卡渲染方式的改造** + 两个解析器。

---

## 8. TODO（全部未开工）

| # | 事项 | 前置 | 估工 | 验收 | 授权 |
| --- | --- | --- | --- | --- | --- |
| T1 | **查 dream 产率为 0 的原因**：读那次 6 张 fact card / 46 条 coverage，对比基线是否真的无可改 | 无 | 0.5 人日 | 给出定因结论：覆盖不足 / 基线无变更 / 其它，并说明对应处置 | 只读，可立即做 |
| T2 | **sessionId 溯源贯通**：`index.mjs` 调用处传 `sessionId` → `remember.mjs` body 加字段 → `service.mjs` 白名单放行 → `addManualMemory` 落 `provenance.externalId = session:<id>` | 无 | 0.5 人日 | 触发一次 recap，卡上该条 `externalId` 等于真实 id；用该 id 走定位链打印目录 / 事件总数 / 首条用户消息，计时 < 0.2s | **等授权** |
| T3 | **记忆写入判据换成「不写下来会不会消失」**（原文宝可梦节） | 无 | 0.5 人日 | 改提示后连续 3 个会话抽查：新增记录里没有「屏幕上本来就有」的状态类信息 | **等授权** |
| T4 | **checks 产出方**：给 actmem / mempalace 的 minChecks 提供真实检查器（`http.mjs:430` 目前零调用方） | T1 定因 | 2–3 人日 | 一条 proposal 能跑出 4 项 checks 并写成 validation 行；`publish-knowledge` 不再因缺 checks 被拒 | **等授权** |
| T5 | **dream 候选扩到 `active_memory` / `long_term_knowledge`** | T4 | 1–2 人日 | 一次 dreaming 能产出记忆/知识候选并停在人审；`planDefect` 拒绝理由可读 | **等授权** |
| T6 | **顶层索引层**：卡渲染改「主题 + 指针」，加两种指针解析器 | T2（session 指针） | 1.5–2 人日 | 卡体积显著下降；从卡上的指针能两步读到 transcript 段 / 笔记段 | **等授权** |
| T7 | **wiki（表示层）**：notes 域的 `_agent/wiki/` 子目录 + dreaming 建页/修剪 + 正文进 `knowledge_commits` | **M0 notes 域**、T4、T5 | 待 M0 后估 | dreaming 能新建/重写 wiki 页；页面可回滚；人审后可发布 | **等授权** |
| T8 | **notes 域 M0 只读索引**（既有方案，非今日新增） | `§11.8` 四项拍板 | 2–2.5 人日 | 见 `obsidian-mempalace-feasibility.md §4 M0` 验收 | **等授权** |
| T9 | **其它记忆类论文/资料横向对照**（主人 2026-11-21「待会可以看一下其他的记忆类论文」） | 无 | 持续 | 每篇产出「可抄的机制 / 不可抄的原因 / 我方对应位置」三段式 | 调研 |

排序理由：**T1 先做**——如果 dream 连候选都产不出来，T5/T7 就是给人维护一个空目录。T2 与 T1 互不依赖，可并行；T6 依赖 T2 才有东西可指。

---

## 9. 未决与风险

1. **上游许可**：`plugins/dsh-mempalace` 上游 `pi-mempalace` **没有 LICENSE 文件**（`README.md:219-221` 已记录），公开分发前需先向上游确认。
2. **中文索引**：notes 域的嵌入模型与 FTS 分词是既有硬问题（`obsidian-mempalace-feasibility.md §2 C4`、`§12`），wiki 页如果中文内容多，会继承同一问题。
3. **dreaming 产率**：原因未定；若定因为「skill 本来就没东西可改」，T5 就从可选变主线。
4. **校验器的语义**：checks 是真跑（读库、比对、隐私扫描）还是模型自述，决定 T4 是 2 人日还是更多；这一条需要单独设计。
5. **顶层索引的取舍**：索引层减少注入体积，但增加一次「下钻」调用；对短会话可能不划算，需要实测再定阈值。

---

## 10. 来源清单

**外部**
- Anthropic, *The components of agent memory*, 2026-11-06 — <https://www.anthropic.com/research/components-of-agent-memory>
- @xiaogaifun 中文阶段性总结, 2026-11-20 — <https://x.com/xiaogaifun/status/2123710596139139286>

**仓库内文档**
- `docs/research/obsidian-mempalace-feasibility.md`（2026-11-11，§2 C4、§4 阶段表、§6 写路径安全、§11 定稿、§11.8 待拍四项、§12 嵌入模型）
- `docs/research/mempalace-obsidian-integration.md`（2026-11-10，生态全景与只读侧边栏路线）
- `docs/research/mnemos-deep-dive.md`（2026-11-13，笔记 schema 与 hook 耦合教训）

**代码位置**
- `plugins/dsh-evolution/src/dream.mjs:12`（门禁默认值）· `:89-132`（证据扫描）· `:112`（读前 flush）· `:177-206`（planDefect）· `:197`（候选类型白名单）· `:294`（单飞门）· `:462-485`（execute 只 staged）
- `plugins/dsh-evolution/src/records.mjs:70-100`（OWNERS）· `:226-240`（assertChecksCovered）
- `plugins/dsh-evolution/src/http.mjs:430`（`POST /validation` 路由，零调用方）
- `plugins/memory/src/card-engine.mjs:43`（清晰度序列）· `:69-71`（衰减天数）· `:1652`（feed 的 externalId）· `:2039-2043`（recordGroupId）· `:2062`（isQqConversationKey）· `:2466-2483`（addManualMemory）
- `plugins/memory/src/service.mjs:618-624`（`safeManualPayload` 白名单）
- `plugins/memory/src/card-prompt.mjs:26-40`（`actmem:card` 注入）
- `plugins/dsh-actmem-recap/src/index.mjs:106-127`（recap 记录字段）· `src/remember.mjs:75-83`（写入 body）
- `plugins/_shared/contracts.mjs:24-38`（provenance 白名单）
- `skills/diva-dream/SKILL.md:11-13`（无 shell / 文件 / 网络）· `:22-28`（分页读与 deferred）
- `plugins/dsh-mempalace/README.md:139-168`（knowledge_commits 账本）· `:219-221`（上游许可风险）

**运行时数据（2026-11-21 实测）**
- `$DSH_HOME/memory/data/memory-card.json`：50 条（vivid 4 / clear 9 / fuzzy 37 / pinned 0），渲染 11,493 字节，`cardInjection.enabled=true`
- `$DSH_HOME/actmem-recap/recaps.jsonl`：49 条，49 条含 `sessionId`，11 个唯一会话，`cardStored` 49
- `$DSH_HOME/evolution/dream/<subject>/manifest.json`：8 请求 / 1 completed（0 候选，6 fact card / 46 coverage）/ 1 blocked 超时 / consumed 46
- `$DSH_HOME/evolution/evolution.db`：evidence / proposal / validation / publication = 0 / 0 / 0 / 0
- `$DSH_HOME/mempalace/memories.db`：memories 42（actmem-archive 39 / manual-save 3）· entities 41 · triples 32 · knowledge_commits 35
- `$DSH_HOME/sessions/*/`：44 个会话目录；recap 的 11 个 sessionId 11/11 命中；单会话 12.2 MB → 13,243 事件 / `zstd -dc` 0.10 秒

---

## 11. 论文横向对照 · 01：JAM（Just-In-Time Agent Memory）

> **本节目的是资料留存，不进入近期开发计划**（主人 2026-11-21：「第二份的话，研究报告方面不加入到最近的开发计划这种」）。
> 近期计划的依据是 §1 那份（Anthropic《The components of agent memory》）；本节只回答「它说了什么、和我们哪里不同」，不产出排期。

> 主人 2026-11-21 指定阅读：<https://arxiv.org/abs/2609.34385>
> Bingyu Yan, Chaofan Li, Hongjin Qian, Shuqi Lu, Chaozhuo Li, Zheng Liu（北京智源 / 北大 / 港理工）
> arXiv:2609.34385v1 [cs.CL]，2026-09-28 提交；代码 <https://github.com/VectorSpaceLab/general-agentic-memory>
> 阅读范围：全文（PDF 正文 + 附录 A–D，含 Table 1–12）

### 11.1 它主张什么

把 agent memory 从 **AOT（Ahead-of-Time，请求到达前先压缩）** 改成 **JIT（Just-In-Time，运行时按请求构造上下文）**。原文对 AOT 的批评是：请求无关的预压缩会**丢掉细粒度信息与跨会话依赖**，当证据分散在一段长且不断演进的历史里（而不是单个可检索段落）时，固定的检索/摘要管线拼不出这个请求需要的上下文。

JAM 的双组件：

- **Memorizer（离线）**：为每个 session 生成一条 memo `µᵢ`（轻量描述符），把**原始 session 原文原封不动存成 source file**，再按 memo 语义分组进层级目录；每个目录用子文件/子目录的 memo 合成一份 **README** 作为导航摘要。
- **Researcher（在线）**：迭代的 think → explore → reflect。三个工具：`open(p)` 读路径下的 README 与目录列表、`search(κ)` 用 **BM25 + 稠密向量**在候选路径上混合检索、`browse(p, κ)` 读具体路径并抽取与 query 相关的片段。每轮做**充分性自评**，够了就 `Finalize` 出带来源溯源的上下文，不够继续；预算 20 轮，耗尽则用已收集证据尽力作答。

训练侧：**Memory-Gym**（9 类任务 × 6 领域，28,276 候选 → 保留 16,794，接受率 0.59）+ 两段式优化（verified-trajectory SFT → Hint-guided GRPO，奖励是**来源召回** Recall(Eτ, Eᵠ)）。

### 11.2 关键数字（原文表）

| 项 | 数字 | 位置 |
| --- | --- | --- |
| JAM（Qwen3.5-4B）LoCoMo 总体 F1 | **52.09** | Table 1 |
| AOT 类基线同 backbone | A-MEM 41.17 · Mem0 32.10 · MemoryOS 31.67 · LightMem 32.97 | Table 1 |
| 训练型基线 | MemAgent-14B 46.13（JAM 用 4B 胜出） | Table 1 |
| LME / NarrativeQA / HotpotQA | 65.20 / 45.72 / 58.69（56k 64.56 · 112k 59.28 · 224k 58.69） | Table 1 |
| 去掉 Memorizer（仅扁平原文库） | F1 52.09 → **49.06** | Table 4 |
| 去掉 Researcher（只留记忆构建） | F1 52.09 → **43.30**（最大跌幅） | Table 4 |
| 去掉 BM25 / 去掉稠密 | 45.90 / 50.86 | Table 4 |
| 层级工作区 vs 扁平原文库（同原文、同 Researcher） | 离线 36,924 token / 79.53 s；在线 token 8,174.29 → **6,720.61**；时延 17.11 → **13.81 s**；轮数 3.57 → **3.16**；F1 49.06 → **52.09** | Table 8 |
| 轮数分布（预算 20） | LoCoMo 中位 **3**、P90 4、≤5 轮占 95.58%、耗尽 0%；HotpotQA 中位 6、P90 14、耗尽 4.70% | Table 9 |
| 跨域迁移（LongCodeQA，未见过代码域） | 未训练 54.08 → SFT 65.67 → SFT+RL **75.54** | Table 3 |
| Memorizer 换更大 backbone | 4B 52.09 / 122B-A10B **51.30** / GPT-5.5 52.62（构建成本更高，收益不稳定） | Table 12 |

### 11.3 可抄的机制

1. **原文是唯一真相，压缩只做导航**。Memorizer 不重写历史，只加 `memo` 与 `README`。这条直接回答了我们文档 §6.3 争的那件事：**知识页会和原文竞争真相，导航摘要不会**。
2. **层级 = 目录 + 每级 README**，README 由子项 memo 合成。它就是我们 §7 想做的「主题 + 指针」的具体形态，且有量化收益：同一份原文，多这一层，F1 +3 分、在线 token −18%、时延 −19%、轮数 −0.41。
3. **三个工具的分工**：`open`（看目录/README，解决「该往哪走」）、`search`（混合检索，解决「候选在哪」）、`browse`（按路径取相关段，解决「只要这一段」）。我们现在只有 equivalents of `search`（mempalace 语义 + FTS5）与「读整份 transcript」，**缺 `open` 与 `browse`**。
4. **充分性自评 + 显式预算**。20 轮是上限不是成本，中位只跑 3 轮、耗尽 <5%。这比我们「一次 recall 注入、好坏都认」的设计稳得多。
5. **离线构建只花一次，且允许小模型**。79.53 秒 / 3.7 万 token 一次成型；换 122B 反而掉分（51.30），说明导航层不需要强模型。这对我们是好消息：dreaming 不必升级模型。

### 11.4 不可抄 / 抄不动的原因

1. **SFT + Hint-guided GRPO**：我们不是训练方，模型是第三方 API（deepseek / minimax 等），没有策略权重的梯度通路。能抄的是**结构**（工作区 + 三工具 + 自评 + 预算），不是训练。
2. **BM25 + BGE-M3 双检索**：我们两个都是弱项——FTS5 用 `unicode61` 不切中文（`obsidian-mempalace-feasibility.md §2 C4`），嵌入是英文 `all-MiniLM-L6-v2`。而论文 ablation 显示去掉任一路都要掉分（45.90 / 50.86）。**在补齐中文检索之前，JAM 的召回水平我们复现不了。**
3. **每个 workspace 79.53 秒重建**：我们是 7,100 refs / 26 sessions 的持续流，且现有 dreaming 已经出现「跑满 2 小时超时」（§2）。规模问题不在同一量级，照抄构建流程会直接撞上超时。
4. **20 轮迭代的在线成本**：论文在线 13.81 s/query 是单机 GPU 上小模型的数；我们用 API，一轮就是一次网络往返 + token 计费。轮数预算必须重新定（我估 3 轮以内才现实）。

### 11.5 它改了我们哪三条结论

**① 「只缺 wiki」→ 优先级要下调 wiki，上调运行时研究。**
论文最大的 ablation 不是 Memorizer（−3.03）而是 Researcher（−8.79）：**运行时主动研究比记忆构建更值钱**。我们的运行时有 `mempalace:recall`（四信号打分一次性注入）与记忆卡注入，**没有任何迭代探查**。这比「缺一个 wiki」更根本。

**② wiki 的形态应该降级为「导航层」。**
我们 §6 讨论的「agent 自己写知识页」，在 JAM 的证据下属于**风险更高的 AOT**：知识页一旦与原文不一致，未来会话读到的就是错的那份（Anthropic 那篇自己也用 dreaming 去纠错，正说明它会错）。JAM 的 README 不承载语义结论、只承载「这里有什么、在哪」，错也不会被当成事实。**建议：wiki 先只做「memo + README 导航」，知识页延后到有 dreaming 纠错 + 账本回滚之后再议。**

**③ 顶层索引层从「改造卡渲染」升级为「工作区三层 + 三工具」。**
原本想的「卡里放指针」只是消费侧；JAM 说明生产侧要先把历史组织成可导航结构。落到我们：
- 第一层：`sessions/*/<id>/…` 原文（已有，不改）
- 第二层：每 session 一条 memo（可由 recap 直接产出——**recap 已经是 memo 了，49 条现成**）
- 第三层：README（按项目/主题目录，由 memo 合成）
- 工具：`open` / `search` / `browse` 三件，`search` 复用 mempalace，`open` 与 `browse` 要新写

这一条最省：**第二层其实已经存在，只是没被当成导航层用**。

### 11.6 对 §8 TODO 的修订建议

| # | 原状态 | 修订 |
| --- | --- | --- |
| T7 wiki | 待 M0 后估 | **降级**：先做 memo + README 导航（可复用 recap），知识页延后 |
| T6 顶层索引 | 卡渲染改「主题 + 指针」 | **拆成两件**：T6a 消费侧指针（不变）；T6b 生产侧工作区三层 + `open`/`browse` 工具 |
| 新增 T10 | — | **运行时研究循环**：recall 命中后允许主动 `open`/`browse`，带充分性判据与轮数预算（建议 ≤3 轮，因 API 成本） |
| 新增 T11 | — | **中文检索补齐**（trigram FTS + 多语嵌入），是 T10 的前置——否则 browse 找不到东西 |
| T1 | 查 dream 产率 0 | 不变，仍先做 |
| T2 | sessionId 接线 | 不变，且**因第二层需要 memo→session 的指针而更必要** |

一句话总结这篇对我们的意义：**它没有否定「提前整理」，但把整理物从「知识」改成了「导航」，并且把主战场从「整理」挪到了「运行时研究」。我们缺的那块，比 wiki 更靠前。**

### 11.7 与 Anthropic 那篇是冲突还是互补（主人 2026-11-21 追问）

**结论：不冲突。三处表面冲突都能用两边自己的数据化解，真正的分歧只有一处——「表示层能不能承载语义结论」。**

#### 先看轴线：它们回答的不是同一个问题

| | Anthropic《The components of agent memory》 | JAM |
| --- | --- | --- |
| 问题 | 一个 agent 的记忆应当**由哪几层组成**，以及模型能否自己判断显著性 | **何时**构造某个请求的上下文：请求前 vs 请求时 |
| 结构 | Transcripts → Memory Notes → Representations → Injected Context | 原文 source files + memo + 目录 README ⇄ Researcher 三工具 |
| 结论落点 | 四层分工；顶层要小；dreaming 负责纠错与晋升 | 上下文应按请求构造；预压缩只做导航 |

**结构上两者几乎同构**：JAM 的 `source files` = Anthropic 的 Transcripts；`memo` = Memory Notes；`README` = Representations；`Finalize` 产出的上下文 = Injected Context。差别只在**消费方式**：Anthropic 把一个小的顶层预注入每次会话，JAM 一次都不预注入，全部运行时导航。

#### 三处表面冲突

**① 「wiki 有增益」 vs 「预压缩会丢细粒度信息」**
化解：Anthropic 自己的数据就是「表示层不能单独用」——仅 wiki 最高 **48%**，仅搜索 **53%**，wiki + 搜索 **61%**；原文还明写「把 transcript search 当作 Claude 记忆的地基也是合理的」。JAM 从不主张丢掉表示层，它的消融是「同样的原文，去掉层级与 README，掉 3.03 分」。两句话合起来是同一个结论：**原文 + 导航层 + 运行时检索，三者缺一不可。**

**② 「离线把活干完，在线便宜」 vs 「在线按需花算力」**
化解：这是成本结构的选择，不是对错。JAM 在线 13.81 s/query 明显慢于一次性系统（LightMem 0.22 s、Mem0 0.20 s），但 F1 高 15–19 分；它的离线构建反而更贵（79.53 s / 3.7 万 token）。Anthropic 的场景是编码助手（请求类型高度重复，预注入的规则能反复复用），JAM 的场景是长历史问答（请求发散、证据分散）。**场景决定 AOT/JIT 的分界线，不是优劣。**

**③ 「模型越强越会判断显著性」 vs 「不预测，全保留」**
化解：这是对不确定性的两种下注。Anthropic 赌模型的判断力（写笔记 = 对未来需求下注），JAM 拒绝下注（保留全部原文，把「什么相关」推迟到请求到来时判定）。两者都成立，但**赔率不同**：Anthropic 的路线在判断错时会产生「被信任的错误记忆」，JAM 的路线把成本推给在线算力。

#### 一处实质分歧：表示层能不能承载语义结论

- **Anthropic**：可以。Memory Notes 与 wiki 都承载「我知道什么」，并且**明确需要 dreaming 去对照 transcript 纠错**（原文用月见山独木桥的例子演示：错误笔记导致三次掉回原路）。
- **JAM**：不承载。README 只写「这里有什么、在哪」，语义结论留给请求时从证据现推。

**判断依据是纠错回路是否存在**：
- 有可靠纠错（transcript 校验 + 人审 + 可回滚账本）→ Anthropic 路线更优，省在线算力
- 没有 → JAM 路线更稳，因为错误不会被固化成「事实」

我方现状：**纠错回路不存在**（dream 产率 0、checks 产出方缺失、`contradicts` 关系零使用）。所以短期内选 JAM 的保守路线是对的；但**不能因此把 wiki 砍掉**——等 dreaming 能纠正、账本能回滚之后，知识页的收益（Anthropic 那组 61% vs 53%）才拿得到。

#### 方法论提醒（两边证据强度不同）

- **Anthropic**：自家产品内部评测（Stainless 语料、Harvey LAB、宝可梦红），工程细节丰富（注入预算、晋升规则、纠错流程），但没有与 AOT/JIT 之外的强基线横比，样本不可复现。
- **JAM**：公开 benchmark（LoCoMo / LongMemEval / NarrativeQA / HotpotQA）+ 公开基线 + 完整消融，可比性强；但 backbone 是自训的 Qwen3.5-4B，训练数据是合成的 Memory-Gym，跨域只验了 LongCodeQA 一个。

所以：**机制对比信 JAM，工程细节信 Anthropic，两者不能互相否定。**

#### 对 §11.5 / §11.6 的补充

§11.5 的「wiki 降级为导航层」保持不变，但补一条边界：**这是排序调整，不是砍掉**。正确顺序是「导航层（memo + README，recap 现成）→ 运行时研究循环 → 纠错回路就绪 → 再上知识页」。

### 11.8 追问：JAM 是不是一种新压缩方法？要不要改 harness？（主人 2026-11-21）

#### 不是新压缩方法

JAM 的两个"压缩"算子都是最普通的：

| 步骤 | 做法 | 是否有新意 |
| --- | --- | --- |
| session → memo `µᵢ` | 普通 LLM 摘要，"该 session 的关键信息" | 无 |
| 子项 memo → 目录 README | 把子文件名与子 memo 拼成一段导航 | 无 |
| 原文 | **一个字不改，全部保留为 source file** | 这才是关键动作 |

论文自己交代 Memorizer **是冻结的、不参与训练**（§3.2「keeping the Memorizer fixed」），并且换更强 backbone 没有稳定收益（Table 12：4B 52.09 / 122B-A10B 51.30 / GPT-5.5 52.62，构建成本反而更高）。**结论：memo 质量不是瓶颈。**

所以它新的不是"压缩"，而是两件事：**① 把"什么相关"的判断从压缩时推迟到请求时；② 训练检索/探索行为（Memory-Gym + SFT + GRPO）。**

#### 我们自己已有的压缩，比它更全（但解决的是另一个问题）

`deepseek-harness/packages/compaction/` 是一整套可插拔的上下文压缩子系统：

- `compaction`：契约层（把旧历史压成一条摘要消息，最近历史保留，被遮蔽内容仍留在 session log，可确定性重放）
- `compaction-basic`：自动摘要后端（token 压力触发 / 上下文溢出后压缩重试 / `/compact` 手动）
- `compaction-tool-result-pruner`：超预算工具输出替换为「头部 + middle pruned + 尾部」，不调模型
- `compaction-image-offload`：图像卸载
- `command-compact`：`/compact` 命令

两者不是同一件事：**compaction 解决"这一轮塞不下"，JAM 解决"这个请求该看哪几段历史"**。前者是窗口内、在线、有损但可重放；后者是跨会话、磁盘上、保留原文。

#### 要不要改 harness 本身：不用改内核

已核实的 DSH 现状（`deepseek-harness/packages/core/agent-loop/src/agent.ts`）：

- 循环是原生的：step → 解析工具集（`tools.resolve`）→ 并行工具调用（`maxParallelToolCalls` 可配）→ 下一步
- 扩展点是 waterfall，不是内核代码：`agent/pre-step`（`:302`，可替换/追加本次 step 的 messages）、`agent/request`（`:636`，可改模型与参数）、`agent/request-error`（`:554`），另有 `session/event` 监听（`:370`）
- 工具注册走 `ctx.tools.register`（MCP 桥接也是同一条，见 DV-DOC-019 的核实）

所以落地只缺三件，**没有一件需要 fork 内核**：

| 缺什么 | 在哪做 | 性质 |
| --- | --- | --- |
| `open` / `browse` 工具（`search` 复用 mempalace） | 插件层 `ctx.tools.register` | 新代码，不改内核 |
| 工作区：memo 层 + README 层 | memo 可直接复用 recap（49 条现成）；README 按项目/主题目录合成 | 新代码，跑在 cron/dream 里 |
| 「先导航再回答」+ 充分性判断 + 轮数预算 | 提示词（模型自发）或在 `agent/pre-step` 挂一个研究阶段 | 前者零成本，后者是插件钩子 |

**唯一抄不到的是训练**：JAM 的跨域迁移收益（LongCodeQA 未训练 54.08 → SFT 65.67 → SFT+RL 75.54）来自策略优化，我们用 API 模型没有这条通路。只能靠工具设计 + 提示 + 预算逼近，达不到论文数字。

**代价要先说清**：从"瀑布里注入一段 recall"改成"模型自己跑几轮工具"，在线变慢（论文 13.81 s/query，一次性系统 0.2–0.5 s）。所以不能全局开，应按请求类型分流：闲聊/高频重复 → 继续注入；低频深挖 → 走导航。

---

## 12. 近期开发计划（只做记忆系统，依据第一份报告）

> 主人 2026-11-21 两条决定：
> ①「范围太大了，我更倾向你把工作量聚焦于记忆系统上面」
> ②「其实我觉得主要还是我给你的第一份研究报告里面的内容，第二份的话，研究报告方面不加入到最近的开发计划这种」
>
> 因此：**计划依据 = §1（Anthropic《The components of agent memory》）；§11（JAM）只作资料留存，不产出排期。**

### 12.1 依据映射（报告要求 → 我方现状 → 动作）

| 报告要求 | 我方现状 | 动作 |
| --- | --- | --- |
| Transcripts 是可校验的地基，dreaming 用它纠正记忆 | 有冻结快照与事件 digest，但**记忆不指向 transcript**（recap 的 sessionId 在边界被剥） | **T2** |
| Memory 是对未来需求的预测；判据应是「不写下来会消失」 | 只有 importance / 衰减，缺这条判据 | **T3** |
| 记忆笔记由模型自己判断显著性（强模型不应被硬规则绑定） | 卡的写入是被动接收，不是我判断后写 | T3 附带（提示层） |
| Dreaming 必须能纠正记错的记忆 | 骨架齐全，但候选类型只有 `skill` / `persona`（`dream.mjs:197`） | **T5**（前置 T4） |
| 发布要有检查与人审 | OWNERS 声明了四项 checks，**全仓无产出方**（`http.mjs:430` 零调用方） | **T4** |
| 第三层 Representations（wiki） | 缺 | **T7**（属记忆系统，但落点不在近期） |
| 第四层注入必须小、带索引（MEMORY.md 前 200 行 / 25KB） | 整卡 11,493 字节全灌 | **T6**（低优先） |
| 系统要有可观测的产率与失败 | 8 次请求 1 次 settled 且 0 候选，且 `insight` 与 baseline 都不落盘 | **T1 / T1a** |

### 12.2 排期

| 优先 | 事项 | 归属 | 估工 | 授权 |
| --- | --- | --- | --- | --- |
| P0 | **T2** sessionId 溯源（recap → 卡，`provenance.externalId = session:<id>`） | recap + memory | 0.5 人日 | 等授权 |
| P0 | **T1a** 产率可观测：`factCards.insight` 摘要与 baseline 摘要写进 run（有界） | evolution | 0.5 人日 | 等授权 |
| P0 | **T1-杠杆①** 改 `skills/diva-dream/SKILL.md` 覆盖要求（按会话读用户消息 + 关键工具结果，不靠均匀抽样） | skills（零代码） | 0.5 人日 | 等授权 |
| P1 | **T3** 写入判据换成「不写下来会不会消失」 | memory（提示层） | 0.5 人日 | 等授权 |
| P1 | **T4** actmem / mempalace 的 checks 产出方 | evolution + 两个 owner | 2–3 人日 | 等授权 |
| P1 | **T5** dream 候选扩到 `active_memory` / `long_term_knowledge` | evolution + 两个 owner | 1–2 人日 | T4 之后 |
| P2 | **T7** Representations（wiki）长在记忆系统内 | mempalace / memory | 待 T4+T5 后估 | 后置 |
| P2 | **T6** 注入收敛（卡 → 主题 + 指针，顶层变小） | memory（渲染层） | 1.5–2 人日 | 低优先 |
| 独立 | **T11** 中文检索补齐（trigram FTS + 多语嵌入） | mempalace | 1–2 人日 | 等授权 |

说明：T7 留在计划里，因为 Representations 是报告四层中的第三层，属记忆系统；但**它的落点（Obsidian / notes 域）不在近期计划**，见 §12.3。

### 12.3 明确不做（近期）

| 不做的事 | 来源 | 理由 |
| --- | --- | --- |
| 层级工作区 + `open` / `browse` 三工具 | §11 JAM | 研究资料，不进计划 |
| 目录 README 合成导航 | §11 JAM | 同上 |
| 运行时研究循环（`agent/pre-step` 挂研究阶段） | §11 JAM | 属 agent 循环，超出记忆系统 |
| notes 域 M0 / Obsidian 接入 | `obsidian-mempalace-feasibility.md` | 属笔记域工程，另有 2–2.5 人日 |
| compaction 相关改造 | `deepseek-harness/packages/compaction` | DSH 已有成套实现 |

### 12.4 收敛后的闭环

```
写：记忆卡（判据：不写会不会消失）+ provenance.externalId = session:<id>
错：dreaming 对着冻结 transcript 校验 → 候选（actmem / mempalace）
门：T4 的四项 checks 通过才允许发布；人审在面板
记：mempalace 追加账本，可回滚
找：中文可检索；命中带 session 指针
```

一句话：**先让记忆「写得准、找得到、错了能改」，表示层（wiki）等这条闭环自己会走之后再谈。**
