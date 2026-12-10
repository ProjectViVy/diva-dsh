# 验证记录 · DV-UI-034

## 1. 改前基线

```
node --test --test-isolation=none tests/daily-client.test.mjs
tests 83 / pass 79 / fail 0 / skipped 4
```

`--test-isolation=none` 是因为本机沙箱下 test runner 默认 spawn 子进程会 EPERM；同一进程内跑不影响用例语义。

## 2. 改后自动化

```
node --check plugins/dsh-daily/client.js
→ exit 0

node --test --test-isolation=none tests/daily-client.test.mjs
tests 89 / pass 85 / fail 0 / skipped 4
```

说明：08:40 首跑时是 **86 / 82 / 4 / 0**；之后并行会话 DV-UI-033（悄悄话搬家）把 3 条悄悄话用例加进同一文件，最终 **89 / 85 / 4 / 0**。本轮新增的 3 例在两次运行里都全绿。

新增 3 例：

1. `卡片视图排序：持久化 → 进行中 → 自定义 → 待办 → 已完成；同档保持原顺序`
   - `cardsOrderOf` 的 kind 排序、空看板、同 kind 稳定性；
   - `isFoldableColumn` 只认 todo / done。
2. `工作页：卡片视图纵向大卡按持久化/进行中/待办/已完成排，待办与已完成可收起`
   - 点 `#btn-work-view-cards` 后 `aria-pressed`、localStorage、重排后的 `data-col` 顺序；
   - 五张卡都带 `wk-card--lg`；
   - 只有待办/已完成有收起键；点收起 → `dl.work.fold.col_todo=1`、列体 `hidden=true`；再点展开 → `0`；
   - 切回看板 → 存储列序、无大卡类、无收起键。
3. `工作页：卡片视图偏好与收起状态刷新后还在；「移列 →」按屏幕上看到的顺序走`
   - 预置 `dl.work.view=cards`、`dl.work.fold.col_done=1` 后挂载，视图与收起都恢复；
   - 在卡片视图把「持久化」的卡点「移列 →」，POST 的归属是「进行中」而不是存储序里的下一列「已完成」。

```
node --test --test-isolation=none tests/daily-board.test.mjs tests/daily-board-tool.test.mjs tests/vivy-module-standard.test.mjs
tests 47 / pass 47 / fail 0
```

## 2.1 并行会话说明（已收口）

08:48 复跑时曾出现 1 条失败：

```
✖ 悄悄话页接的是真数据，不是占位
  AssertionError: 缺 whisper-pane
  at tests/daily-client.test.mjs:1674
```

原因不是本轮改动：并行会话 **DV-UI-033（owner `session-b5687d07…`）** 正把 `WhisperView` 从「日常 › 悄悄话」搬到「个人助手」，那一刻代码已写进 `client.js`、旧断言还没同步。之后对方的测试同步完成，08:52 复跑回到 **89 / 85 / 4 / 0**，本轮 3 例始终全绿。两边改的是同一文件的不同区域（看板 vs 悄悄话），没有互相覆盖。

## 3. 静态渲染证据

真宿主有登录门（`http://127.0.0.1:3082` 直连回 401），不能把 launch token 写进会话，所以按下面方式取证：

- `evidence/board-view.mjs`：用假 `window` / `document` / 假 React 直接跑插件源码里的 `WorkView`，假 fetch 摆 1 个目标、5 个分区、8 张卡；CSS 从源码里的 `APP_CSS + SKIN_CSS` 原样抽出。
- `oil_ui_shoot` 截静态页：

| 文件 | 视口 | 内容 | 报告 |
| --- | --- | --- | --- |
| `evidence/board-cards.png` | 900×1200 | 卡片视图，持久化/进行中/本周/待办/已完成，全展开 | 无控制台错误、无横向溢出 |
| `evidence/board-cards-folded.png` | 900×1200 | 待办与已完成收起，只留列头与张数 | 同上 |
| `evidence/board-cards-600.png` | 600×1200 | 窄栏卡片视图，头卡动作折行、卡片不溢出 | 同上 |
| `evidence/board-board.png` | 1300×1000 | 看板视图，切回后保持横向列与存储列序 | 同上 |

`evidence/*-report.json` 是 shoot 的原始报告（`problems` 均为空；小板文字 lint 例外与本次无关）。

## 4. 未验证 / 已知取舍

- **未在真宿主点过**：3082 的登录门挡住截图通道；客户端改动只需 Ctrl+F5，不需要重启宿主。
- **未测真机跨刷新**：单测覆盖了 localStorage 读回，但浏览器实际持久化未手验。
- **自定义分区位置**：卡片视图把 `custom` 放在「进行中」之后、「待办」之前。理由是需求只点名持久化/进行中/未开始/已完成，自定义分区属于同一条活跃工作带；若主人希望自定义落到更后面，改 `WORK_CARD_KIND_RANK` 一处即可。
- **默认展开**：需求说「已完成和未开始允许收缩」，所以默认仍展开，由主人按需收起并记住。
- **深色**：只截了浅色；深色沿用同一组 `--dl-*` 变量，卡片用的是既有 paper 层级。
