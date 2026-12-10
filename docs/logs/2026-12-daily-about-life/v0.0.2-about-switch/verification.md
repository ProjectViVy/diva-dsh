# 验证：关于她改成选择器（v0.0.2）

跑法与命令都在这里，**本机沙箱下不能给 `node` 接管道**（`pwsh` 捕获子进程 stdio 会撞命名管道拒绝），所以测试输出一律用 `--test-reporter-destination` 写文件再读。

## 1. 语法

```
node --check plugins/dsh-daily/client.js      → 0
node --check tests/daily-client.test.mjs      → 0
```

## 2. 套件

```
node --test --test-isolation=none --test-reporter=spec \
  --test-reporter-destination=.artifacts/t10.txt tests/daily-client.test.mjs
```

- 本文件：**98 项 / 94 通过 / 0 失败 / 4 跳过**（skip 是 `FREE_HTML_UI` 开关的既有条件跳过，与本轮无关）。
- 改前（本轮动手前）：98 项 / 94 通过 / 4 跳过 / 0 失败 —— 数量相同，本轮净新增 1 例（focus 跟随）、改写 1 例（三栏骨架 → 选择器），其余是并行会话同期加的用例。
- 新增 / 改写的三条用例本身：全绿（`--test-name-pattern="关于她"` 跑了 4 条，含任务详情那条）。

```
node --test --test-isolation=none --test-reporter=spec \
  --test-reporter-destination=.artifacts/gates.txt \
  tests/daily-client.test.mjs tests/daily-board.test.mjs tests/daily-board-tool.test.mjs \
  tests/vivy-module-standard.test.mjs tests/vivy-sidebar-core.test.mjs
```

- 合计 **171 项 / 167 通过 / 0 失败 / 4 跳过**（daily 三套 + 模块规范门禁 + 侧栏门禁）。

反向验证（改坏 → 应变红 → 已恢复）：

| 改坏什么 | 结果 |
| --- | --- |
| 把 `hidden: section !== id` 改成 `hidden: false`（三块同时可见） | `--test-name-pattern="关于她"` → **5 例 / 3 过 / 2 失败**（「默认只开任务」与「focus 跟随」一起红）；恢复后 5/5 绿 |
| 把 effect 里的 `setSection('task')` 删掉（只留空 `return`） | 同上 → **5 例 / 4 过 / 1 失败**（只有「focus 跟随」红）；恢复后 5/5 绿 |

两次都只改一行、跑上面那条 `--test-name-pattern`、立刻改回来；改回后再跑整套确认 **98 / 94 / 0 / 4**。

## 3. 途中抓到的真问题（并行写入的中间态）

**现象**：10:58 那次测试整文件加载失败 —— `SyntaxError: missing ) after argument list`（`new Function` 编译 `client.js` 时）。

**根因**：`SKIN_CSS` 模板字符串里的一条注释用反引号包了 `.bub`：

```
/* 手绘边只落在「她」的气泡上。原来这条写的是 `.bub`，… */
```

反引号在模板字符串里就是结束符 —— CSS 字面量提前闭合，后面的 CSS 被当成 JS 解析。`preview.mjs` 本来有一条「抽出的 CSS 不得含反引号」的校验，但那只在有人跑它时才拦；`node --check` 这层才把它当场抓出来。

**处理**：改成不加反引号的写法（`原来这条写的是 .bub`），语义不变。**如果那一版还在写这段注释，别把反引号加回去。**

## 4. 静态渲染（设计快照 `full-check.html`）

```
node docs/design/diva-daily-ui/preview.mjs --check   → 0（3 页一致，CSS 137857 字节）
```

`oil_ui_shoot` 五张，全部「检查通过：没有控制台错误、横向溢出或加载失败的图片」：

| 图 | 地址 | 视口 |
| --- | --- | --- |
| `evidence/switch/light-task.png` | `?stage=about` | 1440×900 |
| `evidence/switch/light-whisper.png` | `?stage=about&about=whisper` | 1440×900 |
| `evidence/switch/light-diary.png` | `?stage=about&about=diary` | 1440×900 |
| `evidence/switch/dark-task.png` | `?stage=about&theme=dark` | 1440×900 |
| `evidence/switch/narrow-task.png` | `?stage=about&w=600&pane=ledger` | 680×900 |
| `evidence/switch/sheet.png` | 四张拼图 | — |

看图确认的三件事：① 选择器在头像与名字正下方、单行不掉行（680 也一行）；② 选中项抬一层、与未选中区分清楚，亮色深色都够对比；③ 三栏切换后同一位置只有一栏，任务卡在 720 列里不再被挤成 150px（改前那张 `evidence/light/about.png` 是反例）。

## 5. 没验证到的

- **真机 3082**：截图通道仍被宿主登录门回 401（与 DV-UI-035 同因），所以没有活面板截图；纯客户端改动，主人 Ctrl+F5 即可加载。
- **方向键轮转**：选择器只有鼠标 / Tab 两种操作，← → 没实现 —— 与页面级四页签同口径。
- **真机 focus 跟随**：单测覆盖了 effect，但没有在活面板上从「工作」点一次任务卡看它跳栏。
- **全量 `npm test`**：本机沙箱 spawn 限制跑不了（`node --test` 默认每文件一个子进程，管道被拒），只跑了上面两个组合。
