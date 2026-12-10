# 验证：`daily_board` 工具面（DV-UI-033）

## 1. 静态检查

```
node --check plugins/dsh-daily/board.js        → 0
node --check plugins/dsh-daily/board-tool.js   → 0
node --check plugins/dsh-daily/index.js        → 0
```

## 2. 自动化

| 套件 | 结果 |
| --- | --- |
| `tests/daily-board-tool.test.mjs`（新） | **22 / 22 pass** |
| `tests/daily-board.test.mjs` | **15 / 15 pass** |
| daily 全套 + `vivy-module-standard` + `vivy-sidebar-core` | **243 tests / 239 pass / 4 skip / 0 fail** |

命令（2026-12-10 08:3x，lead 亲自跑）：

```powershell
node --test tests/daily-board-tool.test.mjs tests/daily-board.test.mjs
node --test (Get-ChildItem tests/daily-*.test.mjs).FullName tests/vivy-module-standard.test.mjs tests/vivy-sidebar-core.test.mjs
```

`daily-board-tool` 覆盖到的：

- **纯命令 12 例**：加卡（按 id / 按标题 / 位置 / 越界 / 满 200）、改卡（标题、备注、空改动、未知卡）、移卡（跨列、落位、同列前挪、未知卡 / 未知列）、删卡、加分区（末尾 / 插队 / 满 12）、改分区名、删分区（空列可删 / 非空拒 / 最后一列拒）、未知动作。
- **落盘 4 例**：种子起步写 `version:1` + 焦点回包；第二次改动 `version:2`、坏命令不推版本；坏看板文件 `dependency_missing` 且文件字节不变；工具先改 `version:2` 后网页拿 `expectedVersion:1` 保存 → `version_conflict`，移动留在盘上。
- **概况 2 例**：`listGoals` 无文件＝空列表、坏 JSON 明确报错、坏 id 跳过；`listBoards` 未落盘目标给种子概况、落盘后给列与张数。
- **绑定 4 例**：`isManageableAgent` 六种输入；已有会话即时挂上 / 子代理不挂 / `agent/created` 追加 / `agent/disposed` 收回 / `dispose` 摘干净；未绑定会话 `execute` 抛「仅用户可见的会话」；端到端 `list → card_add → read` 落同一份看板；`apply()` 的注入链为 `webServer/connection → agents` 且工具真的挂上。

## 3. 反向验证（先红后绿，记录在案）

| 弄坏什么 | 应该红在哪 | 结果 |
| --- | --- | --- |
| `card_update` 的 `title` 传 `required:true` | `card_update` 用例（只改备注被拒） | 红 → 修 → 绿 |
| `execute` 内 `const root = rootOf(root)` | 工具端到端用例（TDZ） | 红 → 修 → 绿 |
| 测试 `withScene` 不等 async | `mutateBoard` 坏文件 / `listBoards` 两例 | 红 → 修 → 绿 |

## 4. 未验证（要重启才可能验）

| 项 | 为什么现在验不了 | 怎么验 |
| --- | --- | --- |
| 工具出现在主会话工具表 | 宿主仍是旧代码（进程启动于 2026-12-09 18:53，工具代码 12-10 08:xx 才落盘） | `npm run stop && npm start` 后看工具列表里有 `daily_board` |
| 一句话加卡 / 移列 / 删分区 | 同上 | 聊天里说「把 X 加到进行中」→ 刷新工作页 |
| 工具改完页面可见时机 | 页面不自动刷新（非目标） | 切目标或 Ctrl+F5 后确认卡片在 |
| 网页与工具并发保存 | 需要两个真入口同时动 | 页面开着改卡 + 聊天里移另一张 → 页面保存应 409 后重读，两边改动都在 |

## 5. 已知限制（不是待修项，已写进非目标）

- 没有实时推送：工具改完页面要切目标或硬刷新。
- 工具不建目标、不改目标状态、不写 `GoalRecord` / 记忆 / 人格。
- 列本身不能整体重排（只能插到第几位）；卡片没有截止/标签/负责人。
