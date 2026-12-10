# Hermes Agent 的 background review 怎么做 —— 与我们 AutoDream / 白日梦的对照

- 状态：只读调研结论（未改任何产品代码）
- 日期：2026-12-03
- 调研对象：`NousResearch/hermes-agent`，本地副本 `.workspace/hermes-agent/`（`.gitignore` 已排除，不参与构建）
- 缘起：DV-EVO-007（Dream 会话 resume 后丢失 `dream_refine` 与工具隔离）；姊妹篇 [prime-agent-refine.md](prime-agent-refine.md) 回答「权威放在哪」，本文回答「隔离怎么施加」

## 0. 结论

1. **背景审查是父 agent 的 fork，不是一个会话。** 同一 session id、同一条 prompt-cache 前缀（`build_cache_parity_fork`），跑在后台线程，一次性、跑完释放（`agent/background_review.py:1286-1305`、`:1212-1216`）。用户看不到它、也不能「继续」它——**resume 失忆这一故障类型在它的架构里没有位置**。

2. **它有工具白名单，但白名单是「分发时安装的临时状态」。** 白名单 = `skills`（必要时 + `memory`）工具集 + 只读文件工具 `read_file`/`search_files` + 配置里的 `extra_tools`（`background_review.py:1212-1252`）；它在**每次 spawn 时从配置和触发条件重新推导**，通过 `set_thread_tool_whitelist` 装在当前线程上（`:1300-1301`）。**对外宣告的 `tools[]` 保持与父会话逐字节一致**（为了 prompt cache），限制只发生在分发侧。

3. **真正的隔离靠三道，都不依赖会话生命周期**：① 白名单（线程级、可重推导）；② 来源标记 `background_review`（ContextVar）驱动的守卫——删除守卫、读后写守卫、preflight（`tools/skill_manager_guards.py`、`tools/skill_provenance.py`）；③ 可选的写审批门（打开时**任何** skills 写入都 staged 等人批，`approval/write_approval.py:204-219`）。

4. **触发是计数器，不是钟点**：技能审阅按「距上次技能审阅的工具迭代数 ≥ N」，记忆审阅按「用户轮数 ≥ N」（`agent/review_signals.py:33-50`）；cron / 子 agent 直接跳过；父会话忙时进 idle 队列（`agent/review_idle_queue.py`）；用户发新话立即打断在跑的审阅（`cancel_background_review_for_live_turn`）。

5. **预算是「迭代上限 + 输入 token 上限」双封顶**：`_REVIEW_MAX_ITERATIONS = 16`（`background_review.py:249`）+ 输入预算（上下文 75%、上限 600k）；可路由到便宜模型（`auxiliary.background_review.{provider,model}`）。

6. **一条反面教训，正好写在注释里**：早期 deny 了 `read_file`/`search_files`，模型没法按「读后写」守卫的要求重新加载 SKILL.md，于是某部署两天内 **142 次 denial + 204 次读后写拒绝**，几乎没补丁落地（`background_review.py:1224-1239`）。修法是把只读文件工具加入白名单，**只 deny 写工具**。→ 一句话：**收紧写入，别收紧读取。**

7. **对我们的直接含义**：我们的 `tools.restrict` 与它的白名单做法几乎一模一样——差别只在**施加时机**。它是「每次 spawn 现算的线程级限制」，我们是「启动时一次性钉在长寿命 agent 上的 scope effect」。改法不是换限制方式，而是**换施加时机**（这正是方案 C）。

## 1. 完整链路（读代码得到）

```
轮次结束（agent/turn_finalizer.py:635-645 的 _spawn_background_review）
  → 判定：计数器到点 / 不是 cron、不是子 agent / auxiliary.background_review.enabled
  → 父会话忙 → 进 idle 队列，稍后再起（review_idle_queue.py）
  → 后台线程：build_cache_parity_fork(parent, max_iterations=16)
      同 session id、同工具 schema、同系统提示词（缓存一致）
  → set_thread_tool_whitelist(skills [+memory] + read_file/search_files + extra_tools)
  → 跑一段提示词（技能审阅 / 记忆审阅 / 合并审阅三选一，background_review.py:467-631）
  → 写入走 skill_manage / memory 工具：
      read-before-write 守卫要求「本次审阅内重新 skill_view 过」
      删除守卫拦未审阅的删除
      写审批门（若开启）把 skills 写入 staged 成人批
  → 收尾：汇总动作、按 task=background_review 记用量、释放 fork 客户端
```

用户视角：一轮对话结束后，过一会儿收到一条「已更新技能 X」的通知；没有新会话出现在列表里。

## 2. 三方对照

| 维度 | Hermes background review | prime-agent refine | 我们（白日梦 / AutoDream） |
| --- | --- | --- | --- |
| 精炼体 | 父 agent 的 fork（后台线程） | 宿主拥有的短命子会话 | 白日梦：无会话直调；AutoDream：独立顶层会话 |
| 工具面 | 线程级白名单，**每次 spawn 现算** | 全工具面（不限制） | `tools.restrict`，**启动时一次性钉住** ← 问题所在 |
| 权威边界 | 白名单 + origin 守卫 + 可选写审批 | 父会话提交点（子会话只产出 JSON） | 域工具 + journal 授权；白日梦另有冻结条目比对 |
| 材料 | 父会话上下文（缓存复用） | 本会话轨迹 tail，可读全史 | 白日梦：窗口 tail；AutoDream：跨会话冻结快照 |
| 触发 | 计数器（工具迭代 / 用户轮） | compaction + 轮次边界 | 白日梦：≥10 工具调用或 ≥3 轮 + 90s；AutoDream：12h + 新证据 |
| 预算 | 16 次迭代 + 输入 token 上限 | 32k 输出上限 | 白日梦：≤2 次调用 / 1.5k 输出；AutoDream：步数上限 + 2h |
| 生效 | 直接写（或 staged 等人批） | 父会话自动应用 + 回滚快照 | **一律人批**（进化审批面板） |
| 可恢复性风险 | 无（fork 不落盘为会话） | 无（短期子会话、状态在磁盘） | 白日梦无；AutoDream **有** ← DV-EVO-007 |

## 3. 可直接借鉴的三条

1. **限制在分发时现算，不钉在长寿命对象上**（`set_thread_tool_whitelist`）。对应到我们：把 `register(dream_refine)` + `restrict` 从 launcher 闭包搬进 `dsh-autodream` preset 的一行插件，每次建/恢复会话都重新声明（方案 C 的最小形态）。
2. **「收紧写入，别收紧读取」**（他们的 denial storm 教训）。我们 dream 会话本来就没有 shell/文件工具，这条主要约束白日梦的未来演化：别为了"安全"把只读核对也砍掉，否则模型只能猜。
3. **双封顶预算**：迭代上限 + 输入 token 上限，并且可路由到便宜模型。我们的 AutoDream 目前只有步数/墙钟，没有输入 token 上限；白日梦有输出上限但没输入上限（实际受 `maxInputBytes` 间接约束）。

## 4. 不建议照搬

- **fork 复用父会话上下文**：他们审的是「刚发生的这段」，缓存复用是巨大优势；我们审的是跨会话冻结材料，材料不在上下文里，硬套 fork 只会更贵。
- **直接写入（不人批）**：Hermes 默认让审查直接改技能库，我们要求人工批准。这是产品选择，不跟。
- **同 session id 共享**：他们靠 `_release_fork_clients` 精细地只放客户端不放 session；DSH 侧没有等价语义，强行做会碰坏会话生命周期。

## 5. 未验证 / 限制

- 只读源码，**没有安装、没有跑** hermes-agent；「用户看不到 review」「通知文案」来自代码与 locales 文件，未在实例上观察。
- 未深入 `agent/curator.py`（技能库整理器）与 `tools/skill_manager_guards.py` 的全部守卫分支，只读了与「隔离/授权」直接相关的部分。
- 触发阈值 N 的实际默认值未逐一核对（在 config 默认里，未展开）。

## 6. 证据索引

| 结论 | 位置 |
| --- | --- |
| 审查是 fork、缓存一致、线程级白名单 | `.workspace/hermes-agent/agent/background_review.py:1286-1305` |
| 白名单构成与「只 deny 写工具」的理由 | 同上 `:1212-1252` |
| 迭代上限 16 | 同上 `:249` |
| 三类审阅提示词 | 同上 `:467-631` |
| 触发计数器 | `.workspace/hermes-agent/agent/review_signals.py:33-50` |
| 轮次结束触发 | `.workspace/hermes-agent/agent/turn_finalizer.py:635-645` |
| 写审批门（skills 一律 staged） | `.workspace/hermes-agent/approval/write_approval.py:204-219` |
| cron 跳过审查 | `.workspace/hermes-agent/cron/scheduler.py:2403` |
