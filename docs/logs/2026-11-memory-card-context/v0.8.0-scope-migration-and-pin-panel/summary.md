# DV-MEM-009 历史简报迁到 local + 面板「待确认常驻」+ 写卡补会话锚点

- 状态：迁移已执行并验证；面板与锚点代码完成、测试通过，**面板需重启 3082 + 硬刷新才可见**
- 日期：2026-11-30
- Scope：`plugins/memory/scripts/migrate-scope.mjs`（新建）、`plugins/memory/src/{tools.mjs,http.mjs,client.js}`、`tests/{memory-card-tools,memory-plugin}.test.mjs`
- 来源：主人 2026-11-30 四项决策「1、59 条历史简报，做所有的迁移。2、面板要做 3、全局肯定要修 4、你先不管。」

## 一、59 条历史简报：迁完了

判据只有一条，不猜内容：`scope === 'qq'` 且 `conversationKey` 为空。

理由是**可证明的不可达**，不是「看着像简报」：QQ 会话渲染时一定带着 key（`group:<id>` / `private:<id>`），空 key 的记录在 QQ 侧永远匹配不上；而 `local` 只放行自己那份记录。两边都不收，就是谁都看不到。

```
迁移前  scope: {"qq":60,"local":3}
迁移后  scope: {"local":62,"qq":1}
```

剩下的那 1 条 `qq` 记录绑在 `private:1136523089` 上，本来就该留在 QQ 语境里，没动它。

验证不是看条数，而是看**渲染**：

| 文件 | 迁移前 | 迁移后 |
| --- | --- | --- |
| `memory-card-prompt-qq.md` | 1420 B | **4133 B** |
| `memory-card-prompt-bili.md` | 0 B | 0 B（正确：`local` 绝不进 B 站上下文） |

**要如实说的**：59 条现在「有资格」被渲染，但注入有字数预算，单次空 key 会话只放得下 12 条。所以它们按新近度轮换出现，不会一次全塞进提示词——迁移解决的是「永远看不到」，不是「一次看全」。

审计信息写进 `card.meta.scopeMigration`（含时间、条数、59 个 recordId），不写进记录本身：`normalizeRecord` 是字段白名单，自定义字段会在下次读盘时被静默丢掉。

## 二、迁移是怎么保证可回滚的

`plugins/memory/scripts/migrate-scope.mjs`，复用插件自己的 `loadMemoryCard` / `saveMemoryCardOutputs`：

- 写盘前先整份备份到 `memory/backups/`（沿用既有命名），**这一步失败就不动数据**
- 派生文件（`memory-card.md`、两份 prompt）用同一套原子写重写，不留一半新一半旧
- 幂等：再跑一次命中 0 条，直接返回
- `--dry-run` 只报数；`--revert <备份>` 回滚，且**回滚前也先留一份现场**

## 三、面板「待确认常驻」

原来批准只能靠 agent 读 `pendingPins()` 再转述，等于人在环但没入口。现在：

- 新增两条面板路由：`GET /actmem/proposals`、`POST /actmem/decide-pin`
- `记忆卡` 页多一张「常驻提案」卡：待批数 / 已常驻 N/5、理由、`recordId`、是否超 30 天、批准 / 拒绝
- 常驻位满 5 时「批准」按钮置灰（配额不变，仍是 5）
- 面板**不能造提案**：只能列出和裁决，提案仍只由模型的 `memory_card_propose_pin` 入队
- `decidedBy` 固定写 `panel`，与「模型自批」在账本上可分辨

## 四、顺手补上的一个真漏洞

排查迁移时发现：卡里 63 条记录，**零条 `session:` 锚点**。

根因：`tools.mjs` 的 `execute(args)` 只接一个形参。DSH 实际调用是 `execute(args, exec)`，`exec.agent.id` 就是 `session-<uuid>`。没接这个参数 → 模型写的每条卡都退化成 `manual:<hash>`（内容哈希），「来自哪次对话」这条信息**从来没被记下来，事后补不回来**。

这直接打穿了 DV-MEM-003 那条不变式（所有 ActMem 都能索引回原会话）。已改为 `execute(args, exec)` + `sessionIdOf(exec)`，形状不合法的 id 一律丢掉（不抛错、也不编假锚点）。

## 未验证

- 面板观感：**本轮没有重启 3082**（按仓库规则不自行停服），只做了语法与路由单测
- 真机下「批准」一次后，卡里 `pinned` 变 true、账本状态变 approved 的端到端：单测覆盖了逻辑，但没在真实面板上点过
- 迁移脚本本身没有独立单测：它是一次性数据操作，用「真跑 + 备份 + dry-run + revert」保证，而不是断言
- 历史 59 条没有 `session:` 锚点，且**永远补不上**——写它们时还没记这个东西，属于信息从未存在
