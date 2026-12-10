# 验证：工作页看板（DV-UI-032）

## 1. 静态检查

```
node --check plugins/dsh-daily/board.js        → 0
node --check plugins/dsh-daily/index.js        → 0
node --check plugins/dsh-daily/client.js       → 0
node --check scripts/lib/isolated-host.mjs     → 0
node --check scripts/assist-board-instance.mjs → 0
```

## 2. 自动化

| 套件 | 结果 |
| --- | --- |
| `tests/daily-board.test.mjs`（新） | **15 / 15 pass** |
| `tests/daily-client.test.mjs` | **83 tests / 79 pass / 4 skip / 0 fail**（新增 11 例） |
| daily 全套 + 模块规范 + 侧栏门禁 | **232 tests / 228 pass / 4 skip / 0 fail** |
| assistant 六套（契约/调度/任务/目标/追溯/悄悄话） | **128 / 128 pass** |

- 先红后绿：`daily-board` 与客户端看板用例都是先写失败用例再实现；`添加分区` 用例在加了「看板头快捷入口」后先红（两个同名按钮），改成按 `ancestorClass` 定位后绿。
- 反向验证：`node --test tests/daily-client.test.mjs` 在 CSS 注释误带反引号时确实炸过（`ReferenceError: stack is not defined`），修正后恢复绿；证明测试能抓到整模块加载失败。

**全量 `npm test` 的限制（如实记录）**

- `npm test` 在本机沙箱里跑不起来：`npm.ps1` 自身用命名管道取 node 路径被拒（`Access to the path '\\.\pipe\LOCAL\...'`），随后默认的逐文件隔离会 `spawn EPERM`。
- 改用 `node --test --test-isolation=none tests/*.test.mjs` 单进程全量：进程无输出、无子进程、CPU 长时间 <1s，挂住（疑似某个非 daily 插件测试留下未 `unref` 的定时器），已终止。
- 因此按「改动面 + 相邻门禁」分包实跑：daily 全套、模块规范门禁、assistant 六套全绿；仓库已知的 `dev-startup`×2 / `ownership-boundaries` 基线失败本次未复测。

## 3. 真机（隔离看板实例 3097，非用户 3082）

- `node scripts/assist-board-instance.mjs --fresh`：自检 `跳过 bundle=0；/dsh-daily/api/today=200；/dsh-assistant/api/state=200 adapter=dsh`；播种 2 goals / 5 schedules / 2 whispers。
- 工作页：目标胶囊、四列（待办/进行中/持久化/已完成）、卡片、看板头「添加分区 / 目标详情」、顶部「＋ 新目标」；源码与 DOM 均无「工单未接入 / 执行回执未接入 / 工单与执行未接入」。
- 加卡：待办列 0→1，看板头「1 张卡片」；重新打开页面后卡片仍在（`$DSH_HOME/daily/boards/goal_….json` 已落盘）。
- 新建目标：表单填「验证新建目标链路 + 看板出现并自动选中」→ 创建成功；目标数 2→3，新目标被选中，看板自动种子四列，页顶出现「目标已创建」。
- 添加分区：看板头「＋ 添加分区」→ 输入「本周」→ 新列出现在末尾，分区数 4→5，看板头提示「左右滚动看全部 5 个分区」。
- 目标详情：「目标详情」→ 详情栈（成功条件 0/1、推进/暂停、进度、关联安排、最近运行），「← 看板」返回。
- 截图（`evidence/`）：`work-1440.png`（全窗）、`work-stage-1440.png`（工作页裁切）、`work-1024.png`（单栏/台账全宽）、`work-new-goal.png`（弹窗）、`work-new-goal-created.png`（创建后）、`work-card-editor.png`（卡片编辑器）、`work-add-column.png`（加分区后）、`work-goal-detail.png`（目标详情）。
- 环境噪声（与工作页无关）：隔离实例聊天里的 worker EPERM（沙箱临时目录）、控制台 `[deepseek-account]` 403、外壳 10px 时间戳。

## 4. 隔离实例脚本顺手修复（验收工具，不是产品改动）

| 文件 | 问题 | 处理 |
| --- | --- | --- |
| `scripts/lib/isolated-host.mjs` | 复制 profile 时对悬空链接 `dsh-live2d` 建 junction，Windows 报 ENOENT | 解析后目标不存在就跳过，并打印一行 |
| `scripts/assist-board-instance.mjs` | 播种段缺 `goalsApi` / `schedules` / `whispersApi` 三个定义，脚本一跑就 ReferenceError | 补成契约 §8 的 POST 包装 |

两处都只服务隔离验收；未改主仓产品行为，未提交。

## 5. 独立评审与处理

两个独立子代理只读评审（视觉 + UX）。结论一致：**方向成立，修完可交付**；一共 16 条（1 blocker / 6 major / 9 minor）。处理如下。

### 已修（这一轮）

| 来源 | 问题 | 处理 |
| --- | --- | --- |
| 视觉 #1（blocker） | 窄右栏里「已完成」列永远在视野外，滚动条几乎不可见 | 列区左右各加常显的滚动把手（`‹`/`›`，到端点自动隐藏），保留横向滚动；删掉「左右滚动看全部 N 个分区」这句布局说明 |
| 视觉 #3（major） | 卡片编辑器保存像禁用、删除与移列同权、箭头折行 | 保存改珊瑚主按钮；保存/取消一行；移列与删除另起一行；删除改危险文字，确认态单独一块 |
| 视觉 #4（major） | 列头「1 + …」读不懂，加卡入口重复 | 列头只留「标题 + 张数 + 编辑」；删掉列头 `+`/`⋯`；加卡只保留列底通栏按钮；「编辑」换成可见文字 |
| 视觉 #5（minor） | 布局说明书混在元信息里 | 已删 |
| 视觉 #7（minor） | 卡片备注 11.5px + 最浅灰 | 改 12px + `--dl-ink-2` |
| 视觉 #8（minor） | 空表单「创建目标」仍是满色珊瑚 | 空表单禁用，并加 `.wk-create:disabled` 降饱和；弹窗居中保留（与现有日历/⌘K 弹窗一致） |
| UX #1（major） | 卡片进「已完成」≠目标完成，界面没解释 | 看板底部常驻一句「卡片进『已完成』只代表这张卡做完；目标完成仍要在『目标详情』里逐条勾满成功条件」 |
| UX #2（major） | 切换目标时把就地编辑草稿带到另一块看板（默认四列 id 相同，会写错板） | 切目标/重读看板时清空加卡、卡片编辑、列编辑、拖拽、确认态；新增回归用例「切目标清掉就地编辑草稿」 |
| UX #3（major） | 键盘打开卡片编辑器后焦点丢失、Esc 关不掉 | 标题框 `#card-editor-title` 自动聚焦；编辑器 `onKeyDown` 处理 Esc；关闭后焦点还给原卡片 |
| UX #4（minor） | 删列无确认、卡片确认态混在保存行 | 删列也两步确认；卡片确认态独立一块（回显标题 + 真的删除 + 取消删除） |
| UX #5（minor） | 「持久化」只有悬停解释 | 列头常驻小字「长期、反复做」 |
| UX #6（minor） | 移到「已完成」成本高（编辑器保存后关闭、目标列在屏外） | 移列成功后保持编辑器打开，可连按；并把卡片滚进视野（拖拽边缘自动滚动未做，记为限制） |
| UX #7（minor） | 12 列 / 200 卡只有悬停解释 | 到上限时按钮文字直接写「已满 12 个分区」/「已满 200 张卡片」 |
| UX #8（minor） | 读失败时头卡还写「看板读取中…」；冲突提示不在视口/不播报 | 失败时头卡写「看板没读到」；note 加 `role=status` `aria-live=polite`；409 同时把错误条落在看板头下方 |
| UX 补充 | 新建目标后短暂空白 | `selectedGoal` 还没回来时摆列形骨架，不留白 |
| UX 补充 | 卡片只像拖拽，不像可点开 | 卡片加 `title="点开编辑；拖动可换列"` |

### 未修 / 接受（已记录）

- 视觉 #2：目标名/状态在胶囊与头卡各出现一次、顶部三条横线——只删了提示句，结构保留：胶囊是导航，头卡是当前看板上下文；再压缩得改动整体页头，留作下一轮。
- 视觉 #6：看板列只有内容高度，下面留白多——Trello 式列本来就是内容高度；不硬拉满整屏。
- 视觉 #8 的弹窗横向居中：与现有日历/⌘K/追溯弹窗一致，未单独锚到右栏。
- UX #8 的「失败提示贴着正在编辑的卡片」：目前落在看板头下方/顶部 status，卡片编辑器旁没有独立错误条；保存失败时编辑器保持打开，错误可在看板头看到。
- 拖拽到列区边缘不自动横向滚动：靠两侧滚动把手先滚过去，或改用「← 移列 / 移列 →」。
- 真机拖拽手感未自动化，需主人手验。

最终截图已按这一轮修改重拍（`work-1440 / work-stage-1440 / work-1024 / work-new-goal / work-new-goal-created / work-card-editor / work-add-column / work-goal-detail`）。

## 6. 首次 live 验收失败诊断（2026-12-09 18:51）

**现象**：主人在 3082 工作页看到「没读到 / 读取失败（bad_response）/ 没有这个操作」。

**结论：不是数据残留，是宿主没重启；不需要迁移。**

证据：

| 项 | 值 |
| --- | --- |
| 3082 监听进程 | PID **19972**，启动时间 **2026-12-09 11:08:48** |
| `/boards` 路由落盘时间 | `plugins/dsh-daily/index.js` 于 **12:41** 加入路由（profile 里是同一 symlink，不是副本） |
| live `$DSH_HOME/daily/boards/` | **不存在 / 空**，没有旧看板数据 |
| 客户端 | 已是新版（所以显示新的看板失败块，而不是旧列表） |
| 旧宿主对 `/dsh-daily/api/boards` | 落到前缀 handler 的 404「没有这个操作」，响应无 `code`，客户端归成 `bad_response` |

**处理**：在 GUI 外的终端执行 `npm run restart`（或 `npm run stop && npm start`），再 Ctrl+F5。不要在会话内的工具里执行——当前会话就跑在这个宿主里，停机会把命令一起杀掉，`start` 起不来。若 `npm run stop` 报找不到进程，先 `npm run status` 确认 PID，再 `npm run restart`。

**结果**：主人已于 **18:53:53** 重启（新 PID **13768**）。带本机会话实测 `GET /dsh-daily/api/boards?goalId=goal_probe` → **200**，返回种子四列 `待办 / 进行中 / 持久化 / 已完成`、`persisted:false`。live 路由已活，无数据需要迁移；剩下 UI 验收与真机拖拽手感。


