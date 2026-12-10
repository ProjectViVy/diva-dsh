# DV-UI-037 修订摘要：关于她改成「头像 + 名字 + 选择器，一次只开一栏」

## 需求（主人 2026-12-10 10:42）

> 目前日常版块的关于她，是三个板块并排。实际上这个排布有问题，应该是，有一个选择框位于diva头像和名字下方，切换哪个版块就切换到哪里。

两问已拍板：**默认栏 = 任务**（三栏里唯一有真数据的那栏）／**形态 = 分段控件**（复用窄栏「对话 / 台账」那套 `.segmented`，只把两列换成三列）。不做「记住上次」的隐藏状态，每次进来落默认栏。

## 改了什么

| 件 | 改动 |
| --- | --- |
| `plugins/dsh-daily/client.js` | ① `.about-grid` 三列栅格退役 → `.about-body` 单栏叠放；② 新增 `.segmented.about-switch`（三列）与选中态 `[aria-selected="true"]`（和 `.segmented` 的 `[aria-pressed="true"]` 同一条规则管）；③ `.about-col[hidden]` 自己让位（母版把全局 `[hidden]` 收窄成 `.dl[hidden]`）；④ `AboutView` 改成 `useState` 选择器 + 三块 tabpanel 常驻 `hidden`；⑤ 新增 `ABOUT_SECTIONS` / `ABOUT_DEFAULT`；⑥ `focus.tab === 'task'` 进来时 selection 自动跟到「任务」；⑦ 删掉 ≤760 那条「三栏堆一列」的容器查询；⑧ 测试探针补两个常量。 |
| `tests/daily-client.test.mjs` | ① 原「三栏骨架」用例改成「选择器 + 三项顺序 + 只选中一项」；② 新增「默认只开任务、点哪栏开哪栏、三块不销毁」；③ 新增「停在日记时带 `focus.tab=task` 进来会回到任务」；④ 渲染探针抽成 `drainPage` / `renderWith`，`render` 行为不变（单组件渲染走 `createElement`，避免和根组件共用 `root#s#0` 的 hook 槽）。 |
| `plugins/dsh-daily/README.md` | 关于她一节改成分选择器版；补「默认任务」与 focus 跟随；`关于她 › 任务` 的「这一列」改「这一栏」。 |
| `docs/design/diva-daily-ui/full-check.html` | 关于她摆拍段换成 hero + 选择器 + 三块 panel；新增 `?about=whisper\|task\|diary` 与点击切栏；CSS 由 `preview.mjs` 同步（三页）。 |
| `docs/logs/2026-12-daily-about-life/evidence/switch/` | 亮色任务 / 亮色悄悄话 / 亮色日记 / 深色任务 / 680 窄栏 + 联系表。 |
| `TODOLIST.md` | DV-UI-037 条目加本轮修订行。 |

## 形状

- 档案带 `.about-hero`：80px 笑脸头像 → 名字 `Diva` → **一排选择器**（`role="tablist"`，三项固定 **悄悄话 → 任务 → 日记**）。
- 选择器下面 `.about-body`：三块 `.about-col` 同位置叠放，非当前块 `hidden`；`about-tab-*` ↔ `about-col-*` 是 tablist / tabpanel 的配对。
- 默认「任务」（`ABOUT_DEFAULT`）：打开就能看见排程、详情与推荐；悄悄话与日记仍是「占位徽标 + 一句真话」。
- 三块常驻、只切显隐 —— 与页面级四页同一套做法：切栏不重建组件，任务不重跑 `/state` 读取。

## 关键不变量

- 不碰宿主路由、`index.js`、`board.js`、assistant 插件、数据结构；无新工具、无新存储、无 schema 变更；不取任何新数据。
- 现有关键词位与钩子保留：`data-about`（whisper / task / diary 顺序不变）、`#about-pane`、`#task-detail-view`、`#task-list-view`、`#task-summary`。
- 视觉全部复用现有 token，不新造配色；亮 / 深 / 窄三种都跟皮肤走。
- 占位不放假数据：两栏占位卡仍是「占位」徽标 + 一句真话。

## 验证（详见 verification.md）

`node --check` 0；`daily-client` **98 项 / 94 通过 / 4 跳过 / 0 失败**（改前 98/94/4/0，新增 1 例、改写 1 例）；daily 五套合计 **171 项 / 167 通过 / 4 跳过 / 0 失败**；`preview.mjs` 三页 CSS 一致（137857 字节）；静态渲染 1440 亮 / 深 / 680 窄 + 三栏各一张，无控制台错误、无横向溢出。

## 未验证

- 真机 3082 的观感与点按（纯客户端改动，**Ctrl+F5 即生效，不用重启宿主**），本轮没有真机截图（宿主登录门 401 与 DV-UI-035 同因）。
- 选择器没有实现 ← → 方向键轮转（与页面级四页签同口径，都靠鼠标 / Tab）。这是有意的取舍，不是漏做；要加就两处一起加。
- 真机「工作页点任务卡 → 关于她」的自动切栏（单测覆盖了 effect，没有真机走一遍）。

## 并行（必须知道）

同一个 `plugins/dsh-daily/client.js` 在本轮 10:4x–10:5x 被另一个会话连续改写（档案带加发丝线、头像 80px、占位徽标、生活页计数等）。本轮只做定点编辑，没有覆盖他们的改动；期间他们的中间版本在 `SKIN_CSS` 注释里用了两个反引号，提前闭合模板字符串导致文件**一度不可解析**，本轮顺手改成不加反引号的写法（见 verification §3）。两边都没提交，落盘时谁最后写谁的版本胜出，**合并前请重跑本文件的验收命令**。
