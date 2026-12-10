# DV-UI-032 交付摘要：工作页改成每目标一块 Trello 看板

## 用户决定（2026-12-09）

- 12:0x–12:1x：「日常 → 工作」分类成待办 / 进行中 / 持久化 / 已完成，改成 Trello 看板样式，支持添加分区；每个目标对应一块看板，默认四列；支持设定新目标；理解为 epic 和 story；现在的占位符全面退役。
- 12:1x（计划确认）：**目标 = 看板（epic）**，工作页顶部目标切换器，看板四列放故事卡。
- 12:36：现在就一起改 `client.js`，保留 DV-UI-030 月历改动与 DV-UI-031 任务页改动。

## 改了什么

| 件 | 改动 |
| --- | --- |
| `plugins/dsh-daily/board.js`（新） | 看板域：四列种子、白名单校验、按目标一文件 `$DSH_HOME/daily/boards/<goalId>.json`、整板 CAS（`expectedVersion`）、按文件串行队列、原子写 |
| `plugins/dsh-daily/index.js` | 新增 `GET/POST /dsh-daily/api/boards`；POST 体上限 512 KB；400/409/503 映射；守卫沿用既有 host / same-origin / connection |
| `plugins/dsh-daily/client.js` | `assistCall` 抽成 `apiCall` + `dailyCall`；看板投影与 6 个纯函数；工作页整段重写：目标胶囊、看板头卡、横向列区、卡片编辑器、列编辑器、添加分区、新建目标弹窗、原生 DnD + 按钮路径、列形骨架与失败块；退役旧列表 / 工单 / 执行·回执占位 |
| `plugins/dsh-daily/package.json` | `files` 加 `board.js` |
| `tests/daily-board.test.mjs`（新） | 15 例：种子/校验/保存/409/种子不写盘/坏文件/并发/路由/503 |
| `tests/daily-client.test.mjs` | +11 例：投影、纯函数、四列渲染、占位符退役、新目标、加分区、卡片编辑、DnD 移动、409 重读、看板失败块、切目标清草稿（回归用例） |
| `plugins/dsh-daily/README.md` | 工作页行为、文件表、HTTP 表、`board.js`、验证命令 |
| `docs/personal-assistant-contract.md` §8 | 工作页页面归属改为「每个目标一块看板 + 目标详情；看板数据在 daily 目录，不进 GoalRecord」 |
| `docs/daily-work-board.md`（新） | 设计文档：决定、两层语义、数据归属与取舍、schema/上限、接口、失败语义、非目标 |
| `docs/superpowers/plans/2026-12-09-daily-work-kanban.md`（新） | 实施计划 |

## 关键不变量

1. **目标引擎零改动**：`plugins/dsh-assistant`、`goals.json`、`GoalRecord`、`assistant_goal` 工具都没碰；新建目标仍走 `POST /dsh-assistant/api/goals`。
2. **两套词分开**：目标的 `active/paused/done/blocked` 与卡片的四列互不影响；把卡拖进「已完成」不会完成目标，完成目标仍要逐条勾满成功条件。
3. **读不到就报读不到**：看板文件坏 / 缺字段 / 超 1 MB → 失败块 + 重试，不摆空四列；文件不存在才是种子。
4. **保存是整板 CAS**：撞版本回 409，页面提示后重读；同文件并发只成功一次。
5. **占位符退役**：「工单 / 执行 · 回执」两节、「工单与执行未接入」、`#work-running-count` 已从源码与 DOM 清掉。

## 评审后整改（2026-12-09 下午）

两个独立子代理（视觉 + UX）只读评审，结论「方向成立，修完可交付」，共 16 条（1 blocker / 6 major / 9 minor）。已修：列区左右滚动把手（不再靠一行提示）、卡片编辑器主次（保存主按钮/移列与删除分行/删除危险色+独立确认）、列头去掉「1 + …」改「标题 + 张数 + 编辑」、卡片备注对比度、空表单禁用主按钮；切目标清空就地编辑草稿（防写错看板，带回归用例）、键盘焦点/Esc/焦点归还、删列两步确认、持久化列常驻「长期、反复做」、移列后编辑器保持打开并滚进视野、上限改可见文案、「看板没读到」与 `role=status`。未修并记录：顶部胶囊/头卡重复目标名、看板不铺满高度、弹窗视口居中、失败提示不贴卡片、拖拽边缘不自动滚动。详见 `verification.md` §5。

## 未做 / 限制

- 看板不进 `GoalRecord` / `assistant_goal` 工具 / 模型上下文；模型不能从聊天改卡片。
- 卡片只有标题 + 备注；没有截止、负责人、标签、附件、评论、检查清单。
- 没有目标删除、看板删除、归档、撤销；卡片删除只有二次确认。
- 新建目标不会自动创建调度/工单；目标完成不会自动把卡挪到已完成。
- 真机拖拽手感需手动确认（自动化只覆盖事件处理与按钮路径）。
- 顶部目标名/状态在胶囊与头卡各出现一次；看板列只有内容高度、下方留白多；新建目标弹窗按视口居中（与现有弹窗一致）。
