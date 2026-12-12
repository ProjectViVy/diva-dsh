# 验证

## 跑过的

| 命令 | 结果 |
| --- | --- |
| `node --check`（`plugins/dsh-daily/{client,board,board-tool}.js`、`tests/daily-client.test.mjs`） | 全 0 |
| `node tests/daily-board.test.mjs` | **16 / 16 pass**（新增「schema 2 落盘前清空 cards」） |
| `node tests/daily-board-tool.test.mjs` | **22 / 22 pass**（纯函数一段重写 + 删分区守卫） |
| `node tests/daily-client.test.mjs` | **110 项 / 106 pass / 4 skip / 0 fail**（工作页 17 条重写/新增） |
| `node tests/vivy-module-standard.test.mjs` | 10 / 10 pass |

`daily-board` 覆盖：种子四列、白名单、上限、种子读取不落盘、首次/更新/409、坏文件不覆盖、串行、路由、`DSH_HOME` 缺失；新增一条钉 schema 2 的写盘形状（调用方就算带了 `cards`，落盘也是空数组，读回来也空）。

`daily-board-tool` 覆盖：`applyCardCommand` 四个动作（列 id / 标题解析、agent 档默认、`focus`、空标题与错列不打服务、服务缺失 `dependency_missing`）；`applyBoardCommand` 只认布局命令且明确拒绝 `card_*`；列增改删与边界；`mutateBoard` 三条（首次落盘、版本递增 + 拒绝不推版本、坏文件不覆盖）；与 `saveBoard` 共用版本号；`listGoals` / `listBoards`（假服务算条数）；绑定只给顶层会话；`column_remove` 守卫；`goal_create`。

`daily-client` 工作页部分覆盖：条目白名单（非工作侧 / `dismissed` / `closed` 不进）、归列三条分支（`column` 优先、状态兜底、列被删落回待办、持久化只进 persistent 列、`unplaced` 计数）、`layoutOf` 只发列、非空列不可删；页面级——目标胶囊 + 四列 + 三张卡来自两份库、加分区只发列、卡片编辑发 `/todos` `update`（带 `expectedVersion`）、拖拽发 `move`（带 `column` 与 `status`）且计数跟着变、持久化不可拖且删除是 `close`、持久化列加卡缺 instruction 不打服务、布局撞版本重读、卡片撞版本关编辑器 + 重读、看板读不到摆失败块、`/state` 缺 `todos` 按失败、切目标清草稿、卡片视图排序与收起、屏幕序「移列 →」。

## 反向验证

1. `saveColumns` 改成直接发投影后的列（去掉 `layoutOf`）→ `daily-client` 的「添加分区」红：`cards` 里是 `todo_…`，不是 `card_…`，看板保存被按形状不当挡下，新列不出现。说明「保存必须是布局」不只是约定，形状上也被挡住。
2. `columnOfCard` 的持久化分支改成 `return undefined` → **6 条红**：归列、四列看板（找不到持久化那条）、拖拽后计数、持久化不可拖、持久化加卡、卡片视图五张大卡。

两次都已恢复回原状并重跑全绿（110/106/4/0），复现命令是「改一处 → `node tests/daily-client.test.mjs`」。

## 没跑

- 根全量 `npm test`：`node --test` 撞 Windows 沙箱命名管道（EPERM），按既有做法单文件直跑。
- 真机：宿主仍是旧进程。

## 未验证

1. 3082 真机：旧进程没有 schema 2 与投影所需的新页面，重启后才生效；重启前工作页会因 `/state` 缺 `todos` 显示失败块（预期）。
2. 旧 schema 1 看板文件的迁移手感（`daily/boards/` 现为空，没有真实旧板可试）。
3. 页脚「N 条长期条目没处放」在窄栏里的观感。
4. 持久化卡片在长列表里的辨识度（标题下那行是 instruction，长度可达 2000）。
