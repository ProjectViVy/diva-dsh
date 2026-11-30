# DV-MEM-005 归队简报落位与投递修复

- 状态：代码与测试完成，**需重启 3082 载入新代码**
- 日期：2026-11-30
- Scope：`plugins/memory/src/{card-engine.mjs,card-prompt.mjs,service.mjs}`、`plugins/dsh-actmem-recap/src/{index.mjs,remember.mjs}`、`plugins/dsh-actmem-recap/{README.md,cordis.patch.yml}`、`tests/{memory-context-isolation,memory-card-prompt,actmem-recap}.test.mjs`
- 来源：主人 2026-11-30「1.归档简报不能放在 qq 板块而是普通写入板块。而且 qq 那条链路是要有大更新的 这些应该全都是非常明确的 bug」

## 两个 bug 的根因

### Bug A：归队简报在私聊渲染中被排除，实际落成了「qq 板块」

归队简报的条目形态是 `scope:'qq'`, `source:'manual'`, `conversationKey:''`。它命中
`card-engine.mjs` 私聊分支的 `record.source === 'manual'` → 无条件 `return false`。

实测（改造前，用真实卡数据）：

| 渲染模式 | 可见记录数 | 归队简报可见 |
| --- | --- | --- |
| 私聊 `private:1136523089` | 1 | ❌ |
| 群聊 `group:123456` | 55 | ✅ |
| 无 key | 0 | ❌ |

即：简报只在群聊里看得到，私聊完全看不到；写对了、落错了板块。

### Bug B：`memory-card-prompt-qq.md` 恒为 0 字节

`cardPromptConversationKey` 只从 `plugins/surfcore/state/sessions.json` 反查会话 key，
该文件当时只有 1 条映射（`private:1136523089`）。非 QQ 会话拿不到 key →
`card-prompt.mjs` 的 `isQqConversationKey('')` 为假 → 直接返回空串。

写入链路一直是通的（2026-11-30 01:17 仍成功写入第 56 条，`cardStored: true`）；
断的是读取侧。这解释了「卡里明明有 57 条记录，注入文件却是 0 字节」。

## 已做

1. **新增 `scope:'local'`**（本机可见、绝不外发）
   - `scope`/`platform` 白名单接受 `local`（`normalizeRecord`、`addManualMemory`）
   - B 站分支显式 `return false`：`local` 连「可公开回忆」都不算
   - `sectionize` 把 `local` 放进「最近记得的」，不进 `biliModule`/`qqModule`
2. **`filterMemoryRecords` 的隔离语义**（本轮抓到并修掉一个真 bug）
   - 无 key 时放行「不绑会话的 `local`」，其余一律不放行
   - 有 key 时 `local` 按自己的 key 隔离
   - **回归**：第一版把 `local` 判断放在群分支的 `source === 'manual'` 之后，
     导致「绑了 101 的 local 记录」能出现在 202 的会话里——被新增测试当场抓到，已改为优先判定
3. **recap 默认 scope 改为 `local`**（`DEFAULTS.card.scope`）；`qq` 仍可显式配置
4. **`cardInjection.genericFallback`（默认 `true`）**：无 key 时以 `conversationKey:''`
   渲染而非直接返回空串；显式设 `false` 可恢复旧行为
5. README / `cordis.patch.yml` 中「scope 只能是 qq」整段按新语义重写

## 验证

- `npm test`：**1778 项 1771 过 0 失败 7 跳过**（基线 1763 过，本轮 +8 项用例）
- `tests/memory-context-isolation.test.mjs` 8/8（新增 4 条 local 可见性）
- `tests/memory-card-prompt.test.mjs` 11/11（新增 2 条回退行为）
- `tests/actmem-recap.test.mjs` 39/39（新增 2 条 scope 契约）
- 用真实卡数据端到端渲染：无 key 会话 1953 字、含归队简报 ✅、小节为
  `## 最近记得的 | ## 正在模糊的事`；B 站渲染 0 条 ✅

## 未验证（重启后必须过）

- 3082 真机：`memory-card-prompt-qq.md` 是否仍为 0 字节（本会话跑的是旧进程）
- 现有 57 条历史 recap 的 `scope` 仍是 `qq`，**不会自动变成 `local`**；
  新语义只对重启后新写入的简报生效。历史条目是否需要一次性迁移，待主人决定
- QQ 链路（`sessions.json` 只有 1 条映射）按主人说法「要在大更新里做」，本轮不动

## 下一步

重启 3082 → 确认注入文件非空 → 决定历史 recap 是否迁移到 `local`。
