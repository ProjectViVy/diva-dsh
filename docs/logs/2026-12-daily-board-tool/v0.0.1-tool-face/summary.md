# DV-UI-033 交付摘要：工作看板可被 agent 管理（`daily_board`）

## 需求与判据（主人 2026-12-10 08:00）

原话：「在你的日常->工作版块里面现在是已经能按照看板进行排序，请确保所有功能可用，agent可管理。」

- 「所有功能可用」＝工作页既有动作（切目标、四列、加/改/移/删卡、加/改/删分区、新建目标、目标详情、失败块）在真机上都能用；
- 「agent 可管理」＝聊天里的 agent 能直接改这块看板。DV-UI-032 当时把这条写成明确的非目标（`docs/daily-work-board.md` §8 原文「让模型从聊天改卡片」），本轮补的就是它。

## 改了什么

| 件 | 改动 |
| --- | --- |
| `plugins/dsh-daily/board.js` | 新增 `mutateBoard(root, goalId, mutate)`：在同一把文件队列里读-改-写；文件不存在以种子四列起步（首次写 `version:1`）；`mutate` 返回 `unchanged` 时不写盘；坏文件照旧 `dependency_missing`，不覆盖 |
| `plugins/dsh-daily/board-tool.js`（新） | `daily_board` 工具面：`applyBoardCommand`（纯命令：九动作）、`listGoals` / `listBoards`（只读 `assistant/goals.json` 拿 goalId）、`isManageableAgent`（顶层会话判据）、`bindBoardTool`（会话建/销时挂、摘） |
| `plugins/dsh-daily/index.js` | 在 `webServer/connection` 注入下再 `inject(['agents'])` 挂工具；没有 `agents` 就不挂，不炸装配 |
| `plugins/dsh-daily/package.json` | `files` 加 `board-tool.js` |
| `tests/daily-board-tool.test.mjs`（新） | **22 例**：纯命令 12 例、`mutateBoard` 与网页 CAS 4 例、目标/概况 2 例、绑定与工具 execute 3 例、插件装配 1 例 |
| `tests/daily-board.test.mjs` | 无行为改动（注入假件仍只吃 `webServer/connection`） |
| `plugins/dsh-daily/README.md` | 新增「工具面：`daily_board`」小节；文件表加 `board-tool.js`；验证命令加新套件 |
| `docs/daily-work-board.md` | 新增 §5b 工具面（三个决定）；§8 非目标改写；标题状态与验收挂钩更新 |
| `docs/personal-assistant-contract.md` §8 | 工作页归属补一句「主会话另可经 `daily_board` 工具按动作改同一份数据」 |

## 关键不变量

1. **一套看板规则**：工具只调 `board.js`，不自己拼路径、不自己写 JSON；12 列 / 200 卡、标题上限、非空列与最后一列不可删，与网页同一条路。
2. **不覆盖网页的版本**：`mutateBoard` 与 `saveBoard` 共用 `withFileLock` 的同一把锁，读到的最新版 → 改一格 → 版本 +1；网页拿旧版本保存照旧 409 后重读，数据不丢。
3. **只给用户可见的顶层会话**：`parentSession` / `origin:'subagent'` / `delegationDepth` 三者任一命中就不绑；`agent/disposed` 立刻摘掉。
4. **不扩权**：工具不建目标、不改目标状态、不写 `GoalRecord`、不碰记忆与人格；`goalId` 只从只读的 `assistant/goals.json` 与 `list` 回包来。
5. **坏数据不被覆盖**：看板文件坏 / 超 1 MB / schema 不认识 → `dependency_missing`，一个字节都不写。

## 本轮自己踩到并修掉的（都留下用例）

| 问题 | 症状 | 修法 |
| --- | --- | --- |
| `card_update` 把 `title` 当必填 | 只改备注的命令被拒「卡片标题不能为空」 | 只在给了 `title` 时校验；`title`/`note` 全缺才报错 |
| `execute` 里 `const root = rootOf(root)` | 变量遮蔽自己 → `Cannot access 'root' before initialization` | 改名 `value` |
| 测试的 `withScene` 不等 async | 临时目录在断言前被删，`mutateBoard` 退回种子、`listBoards` 空 | 改成 await 版 |

## 未做 / 限制

- 工具改完**页面不自动刷新**：要切一下目标或硬刷新工作页才看得到（非目标已写进 `docs/daily-work-board.md` §8）。
- 没有「实时推送」「撤销」「跨看板移动」；工具不停留在 `position` 以外的排序细节（列间顺序只能插位，不能重排列本身）。
- 新建目标仍只能走页面「＋ 新目标」或 `POST /dsh-assistant/api/goals`；`assistant_goal` 工具仍只绑 `orchestrator-` 主会话，本会话看不到它，这是既有设计，本轮没动。
