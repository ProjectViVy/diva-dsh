# 发布与回滚：DV-MEM-010

## 影响面

| 面 | 变化 |
| --- | --- |
| 用户可见行为 | 记忆卡（注入给我自己的那段）多一个「最近的归队简报」板块，最多 3 条；「最近记得的」从 8 条变 10 条 |
| 注入体积 | 真实卡实测 884 → **1605 字**，预算 2200，余量 595 |
| 数据 | 不迁移、不删除、不改写。老摘要自动按 tags 归入新板块；退役账本与宫殿不动 |
| 依赖方 | 只依赖 `plugins/memory` 的渲染层；recap 插件仍走 `/actmem/add` |
| 重启要求 | **有**：`plugins/memory` 与 `plugins/dsh-actmem-recap` 都是常驻进程，不重启等于没改 |

## 上线步骤

1. `npm run stop`
2. `npm start`
3. `npm run status` 确认端口与 `memory-card-prompt-qq.md` 被重写（文件 mtime 变化、内容含 `## 最近的归队简报`）
4. 触发一次 `/recap`，看 `$DSH_HOME/actmem-recap/recaps.jsonl` 最新记录的 `cardStored` 为 `true`

## 回滚

三层，按代价从低到高：

1. **只关摘要写卡**（不改代码）：在 profile 的 recap 配置里设 `card.writeSummaries: false`。
   回到 11-30 之后的行为：摘要只进 `recaps.jsonl`，facts 照常进卡。注意这时「简报」板块会空，
   卡片渲染自动省略空板块，不会留下空标题。
2. **回滚渲染分区**：`git revert` 本轮 `plugins/memory` 的提交即可；卡数据无需回滚——
   `briefs` 只是渲染时的分组，记录本身没被改写。
3. **回滚全部**：两个子仓各 revert 一个提交 + 根仓 revert（TODOLIST/日志/测试）。

## 已知残余风险

- **摘要尾部被截**：`recordLine` 对 vivid 只渲染前 200 字，摘要里的「下一步：…」可能被截掉。
  全文仍在 `recaps.jsonl` 与 `/recap last`；本轮不为省字改渲染器。
- **facts 产量**：一次 4–5 条，`recent` 10 位两轮就满；这是既有节奏，不是本轮引入的。
  若真成问题，应做「跨 recap 的 facts 归并」，属新工作。
- **简报 may 挤占预算**：3 条 × 200 字是上限估算；真实卡实测 1605/2200，还有余量，
  但长期积累到 3 条满额 + 其他板块变长时要复测。
