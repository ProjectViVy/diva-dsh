# 验证 v0.0.2（复审归档）

本轮无代码。验证方式是**把复审的每条指正对着源码核一遍**，区分「成立」与「不成立」。

## 一、C1：`purpose.select` 用评分替模型选目的（成立）

```
$ git -C plugins/surfcore show e0c591e:kernel/purpose/index.js | grep -n "score"
163:          const score = g.confidence * (0.6 + drive) * (g.need === 'share' ? 1.1 : 1);
164:          return { g, score };
166:        .sort((a, b) => b.score - a.score);
```

结论：成立。这是规则评分排序，与 D1「做什么完全由模型决定」冲突。

**影响**：v0.0.1 的 `design.md` §7 模块形状写「`src/flow/purpose.mjs ← kernel/purpose/（305 行）`」，
这是错的。应缩小为**只吸收数据结构**（驱动向量、目标假设账本、观察账本、闭环反馈的字段形状），
不搬 `select` / `fire` / `planNextFire`。

## 二、C5：双写未定义（成立）

`design.md` §3.1 只列了布局：

```
world/            append-only 切片
acts.jsonl        长期动作事实账本
state.json        统计
```

未定义：同一动作写两处时的去重键、写入先后、崩溃恢复顺序、重复 id 处理。成立。

## 三、C7：闸门措辞歧义（成立）

`design.md` §2 原文第 ① ② 步：

```
├─② 免费闸门：安静时段？今日次数满？最小间隔未到？  否 → 丢弃
```

三个条件连问，`否` 指向不明。应改为「任一禁止条件成立即跳过」。成立。

## 四、C9：observe 示例与字段表矛盾（成立）

`design.md` §3.2 的示例实际内容：

```json
{ "id": "cam:1765000080000:7", ..., "kind": "observe", ..., "result": "ok" }
```

而同一节的字段表写：

```
| `result` | 仅 `act`：`ok` / `failed` / `unknown` |
```

示例带 `result`、字段表说仅 act 用。自相矛盾，成立。

## 五、C11：参数口径未定（成立）

`design.md` §2 规则 5 只写「连续 N 拍 `idle` → 60s → 2m → 5m → 15m」，N 未定；
日上限、最小间隔、`idle` 计数在选中还是执行后重置，均未写。成立。

## 六、C6：`turn-guard` 与闭包并列（不成立）

```
$ git -C plugins/surfcore show e0c591e:kernel/attention/turn-guard.js | grep -n "export function"
24:export function createTurnGuard({ windowMs, maxPerWindow, minGapMs, now = () => Date.now() } = {}) {
```

参数只有 `windowMs` / `maxPerWindow` / `minGapMs` / `now` —— **纯时间节流，零语义判断**。可放心吸收。

对比 `closure/index.js` 确有语义词表：

```
17:const CLOSING_RE = /(晚安|拜拜|bye+|先这样|回头聊|明天见|睡了|下线|溜了|吃饭去了)/i;
60:  if (CLOSING_RE.test(String(text))) return { close: true, reason: 'explicit-farewell', ... }
```

结论：`closure` 有冲突风险（成立），`turn-guard` 无（复审误判）。

## 七、C2：补「最小活动版本」（不成立，撞红线）

```
$ grep -rn "activityVersion\|turnSeq\|generation" packages/core/agent/src/runtime-types.ts
（无输出）

$ grep -n "readonly status" packages/core/agent/src/runtime-types.ts
201:    readonly status: AgentStatus
```

```
$ grep -rn "export type AgentStatus" packages/core/agent/src/runtime-types.ts
136:export type AgentStatus = 'idle' | 'running'
```

结论：`Agent` 只暴露 `status` 两态，**没有任何版本/序号字段**。
复审建议的「在宿主入口补最小活动版本及认领」必须改上游 DSH 或写 `patches/`，撞红线 1（上游只读）。
现状只有两条可选项：接受排队语义（当前设计），或接受这个窗口。

## 八、§14：MIT 快照的表述（不成立）

复审称「仓库验证记录称它早于非商业许可证切换」，语气像传闻。实际是：

```
$ git -C plugins/surfcore merge-base --is-ancestor e0c591e upstream/dev && echo "是 dev 祖先"
是 dev 祖先
```

且四个目标模块在两快照间逐字节相同（v0.0.1 的 `verification.md` §2 已记录）。
这是可复现的事实，不应降级。

## 九、§11 考古引用的文件确实存在

```
kernel/nexus/ring/driver.js                          626 行
kernel/nexus/ring/index.js                           906 行
kernel/nexus/ring/plan-purpose.js                    138 行
kernel/nexus/ring/plan-stages.js                      26 行
kernel/nexus/integration/practice-authorization.mjs   73 行
kernel/reflex/policy.js                               53 行
```

启示：上游 `dev` 那些看起来吓人的子系统，**单个都很小，大的是它们的组合**。
又一次印证「不采纳整体、只挑需要的」。

## 十、归档完整性

```
$ wc -c docs/heartflow/复审-综合架构设计.md
   36032 docs/heartflow/复审-综合架构设计.md
```

与附件原件字节数一致（36,032），未修改。

## 未验证

- 复审 §11 对 `nexus/ring` 状态机语义的描述（只核了文件存在与行数，未逐行读 626+906 行）
- 复审四幅 Mermaid 未渲染验证（它自己也声明了）
