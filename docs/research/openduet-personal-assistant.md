# 从 OpenDuet 到 DIVA：个人助手能力研究与决策依据

2026-11-24。本次研究回答两个问题：哪些行为值得借鉴，哪些地方 DIVA 已有自己的答案。功能契约与验收见[个人助手设计](../personal-assistant-design.md)。

## 用户原话与决策效力

以下三段为当次对话逐字摘录，保留原大小写、措辞和不确定语气。

> 要分为主动式和被动式能力。主动式，指的是agent主动获取的信息，比如说，自主上网搜索；被动式，指的是agent被动接收的信息，某个通知触发，例如说收到了某个邮件。怎么去理清楚这些事情？

> 我们现在的核心目标是要开发自己的个人助手应用，我现在在梳理功能清单。还是要梳理一下：首先分为几块，一是每日简报。每日简报里面，会自动根据用户的偏好，生成推荐的信息卡片，和需要注意的事情。二是用户提到让agent注意的事情，例如说用户提醒agent要定期做一些事情，设立了某个目标，然后agent就会自己安排时间段来做，或者是定期提醒用户  三是洞察用户的能力，比如说首次会了解一下用户的桌面等文件夹，然后探索用户的工作区，邮件之类的，进而更了解用户。这一块可能通过技能和定期的任务触发，比如说第一次见到。4是轮询获取的最新的消息，比如说slack，teams，或者是邮件的内容。最后一个可能是用户自己没有意识到的，agent自己提醒用户的事情，或者是agent希望自己拥有的能力。

> 工作执行和交付，这个应该都有了。然后任务状态和异常处理的话，应该基础设施也有，待洞察。权限审批和安全边界，暂时先不考虑，或者说现在基础设施也有。用户反馈与记忆控制，目前我们做的更加强大。成果和过程的可追溯性，也待设计。

“应该都有了”是本轮规划的复用前提；“待洞察”进入实证调查；“待设计”单列后续设计。五项是功能清单。把哪项先做、首接哪个账户、何时中断用户，均属于设计建议。旧文还记录了 Today / 任务 / 悄悄话的用户原话，以及悄悄话依赖心流、野兔的条件。本轮补齐该功能的产品定义，开放时间沿用原条件。[日常页早期决策](daily-page-integration.md)

## 样本和取证方法

OpenDuet 使用同级研究工作区 `learn-assistant/OpenDuet/.ua/knowledge-graph.json` 和 `meta.json`。UA 元数据记录提交 `b32ec102d5ca9a872f09620e30076134c7b99621`、322 个已分析文件；读取图得 1,496 个节点、3,866 条边。按 `file:openbot/server/src/…` 定位 brief、responsibilities、proactive 节点，再看固定提交的实现、前端调用和示例配置。图的范围小于整个仓库，对缺失能力的判断限于所审入口。下表链接固定到取证版本。

DIVA 取根仓 `75a103f` 加 2026-11-24 当时工作树。每日作业、连接器原型和部分文档含尚未提交的本地工作。以下是静态证据与已有验收记录，本次未连接真实个人账号、运行两个系统或读取用户邮箱及桌面内容。

## 同一个用户需求在两边如何落地

| 场景 | OpenDuet 的证据与边界 | 对 DIVA 的判断 |
| --- | --- | --- |
| 每日打开助手 | 非首日第一次打开 Chat，按人、Bot 与当地日期认领当天简报。工具抽取近期 Gmail（上限 50 封）和当天 Calendar，排序需要处理与可等待事项，记录数据源可用性。[界面触发](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/app/src/components/shell/morning-brief.tsx) · [简报工具](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/server/src/openduet/brief.ts) | 借鉴分流和来源缺失提示。DIVA 已定定时作业、可配置主题、手动触发；偏好驱动的公开资讯推荐属于 DIVA 目标。 |
| 交办长期目标 | Responsibility 存 instruction、successCriteria、订阅、进度，单次运行可等待、失败、跳过。持久入站去重且同事务排队。Routine 单列定时、错过时段及连续失败语义。[类型](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/server/src/responsibilities/types.ts) · [持久化](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/server/src/responsibilities/store.ts) · [例行作业](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/docs/routines.md) | 借鉴长期事项与运行分开。已查路径没有为目标自动寻找空闲日程的证明；该能力单列为 DIVA 的产品要求。 |
| 初次相遇 | first-day 技能用近期邮件与本周日历了解用户工作，允许纠正。另有公开网页研究技能，是否能执行取决于实际工具连接。[技能定义](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/examples/openduet/skills.yaml) · [默认助手](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/examples/openduet/agents.yaml) | 用户自己的桌面和工作区是 DIVA 的明确来源。OpenDuet 的 Bot 工作空间与用户电脑分开；该初见流程未证明会遍历用户桌面。DIVA 的 Laputa 初见回答的是人格与使命，适合保留独立入口。 |
| 外部消息到达 | 已登记 webhook、GitHub、Linear、Sentry、PagerDuty、email、Slack。Slack 可按频道、提及等匹配。邮件入口经 SES/SNS 到触发器专属地址。该注册表未列 Teams。[种类](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/server/src/responsibilities/triggers.ts) · [Slack](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/server/src/responsibilities/slack.ts) · [邮件](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/server/src/responsibilities/email.ts) | 个人邮箱轮询、专属地址收件、聊天渠道三者分别验收。DIVA 的 Slack/Teams/邮件是需求举例，不能从连接器页面推断已经连通。 |
| 用户未交办的机会 | 主动研究运行读取增量，建议可进入 check-in，由用户启动任务或隐藏；运行工具受限，一次最多 5 条建议。界面开启时设为 60 分钟，API 省略间隔默认 240 分钟。[引擎](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/server/src/proactive/engine.ts) · [限制](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/server/src/proactive/types.ts) · [前端](https://github.com/CopilotKit/OpenDuet/blob/b32ec102d5ca9a872f09620e30076134c7b99621/openbot/app/src/lib/proactive.ts) | 借鉴「提出行动 → 用户接受 → 执行」与空轮次静默。DIVA 还覆盖「我缺何种能力」，已有 Wake 准入、Evolution 提案及发布。阈值和打扰时机要按自己的场景验。 |

## DIVA 现状与缺口

| 已核对的入口 | 静态事实 | 应补或应验证 |
| --- | --- | --- |
| [作业](../../plugins/dsh-daily/job.js)、[六路采集](../../plugins/dsh-daily/sources.js)、[宿主路由](../../plugins/dsh-daily/index.js) | 默认注意扫描间隔 15 分钟；TODOLIST、工单、提案、日程、会话 todo、会话 goal 六路，goal 默认关。digest 有配置/读模型，手动执行仍回 501；扫描会重写空 digest。 | 接实际推荐编辑与可用素材；扫描和编辑交错时保留两个分区。用失败来源和没有更新分别验收。 |
| [连接器宿主](../../plugins/dsh-connectors/index.js)、[入站桥](../../plugins/dsh-surfcore-adapter/src/ingress.mjs)、[游标](../../plugins/dsh-surfcore-adapter/src/cursor.mjs) | 连接器原型宿主为空，UI 具有演示数据；SurfCore 有实际入站适配和游标实现可作范例。 | 每个 provider 分列展示、只读连接、轮询、推送和已验证账户范围；首个真实来源端到端验收后再报接通。 |
| [Schedule 补丁](../../patches/superagent-schedule.patch)、[Ticket 操作](../../superagent/src/core/tickets.ts)、[Effect 补丁](../../patches/superagent-effects.patch) | 有定时槽与去重、工单和重试入口、外部副作用与回执。固定间隔和文本能发起处理。 | 验证一次实际失败如何恢复、同槽重试是否重复送达、产物归属何处。持久目标、跨次进度和自主选时仍有产品契约待接。 |
| [Laputa 初见](../../plugins/dsh-laputa/src/onboarding.ts)、[总体架构 §9–10](../architecture.md)、[记忆插件](../../plugins/memory) | 人格问答、活跃记忆与长期知识索引各有所有者；用户已有更强反馈与记忆控制是本轮决策。 | 本轮建设重点是哪些工作区/邮件线索进入已有流程，以及更正后简报如何变化。 |
| [日常页](../../plugins/dsh-daily/client.js)、[Evolution](../../plugins/dsh-evolution)、[持续进化](../../plugins/dsh-continual-harness)、[总体架构 §12–13](../architecture.md) | 悄悄话保留占位；已有主动候选转 Wake、Policy 处理和进化记录。 | 在用户目标外发现有用线索；把缺少能力的重复案例归并成候选；决定何时沉默、何时建议。成果与过程的用户追溯视图单独设计。 |

## 待洞察的三个实证问题

1. 对一个成功工单、一个等待用户的工单和一个失败后重试的工单，逐项记录底层状态、可恢复动作、回执和最终产物。先验证能否区分等待与失败，再决定任务页上的词。
2. 用同一封测试邮件分别走拉取、推送和重放，查明哪层持久收件、哪层记录决策、哪个回执证明已提醒。丢失哪一个引用会妨碍用户追溯，写进专门设计。
3. 用「收录但未打扰」「建议被忽略」「能力缺口被采纳」三个样本观察反馈落到哪个既有所有者。以用户下一次实际收到的卡片验证效果。

旧[助手差距盘点](assistant-agent-gap.md)回答的是横向特性覆盖；其中百分比和当时的 P0 排序仅作历史参考。当前取舍按本页原话、设计中的五项功能及其验收场景执行。
