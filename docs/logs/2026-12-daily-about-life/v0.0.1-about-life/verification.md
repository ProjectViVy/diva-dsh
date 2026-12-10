# 验证：DV-UI-037（关于她 / 生活）

## 1. 语法

```
node --check plugins/dsh-daily/client.js      → exit 0
```

期间抓到一次真错并修掉：CSS 注释里用了反引号（`` `.kv` ``），提前闭合 `APP_CSS` 模板字符串，`node --check` 仍能过（后文变成合法但错误的 JS），测试在加载模块时报 `TypeError: "<整段 CSS>" is not a function`。修法是注释里不再用反引号。

## 2. 单元测试

| 套件 | 结果 |
| --- | --- |
| `node --test --test-isolation=none tests/daily-client.test.mjs` | **93 项 / 89 通过 / 4 跳过 / 0 失败**（改前 90 / 86 / 4 / 0） |
| `node --test --test-isolation=none tests/daily-board.test.mjs tests/daily-board-tool.test.mjs tests/daily-job.test.mjs tests/daily-sources.test.mjs tests/daily-today.test.mjs` | **97 / 97 / 0 失败** |
| `node tests/vivy-module-standard.test.mjs` | **10 / 10** |
| `node tests/vivy-sidebar-core.test.mjs` | **26 / 26** |

新增 / 改写的用例：

- 页签契约：`['Today','工作','生活','关于她']`，四个 stage 常驻（替换旧「四页」断言与点页签用例）。
- 「关于她」：默认笑脸头像（`role="img"` + aria-label）、名字、三栏顺序 `whisper/task/diary`、悄悄话指路、日记占位。
- 悄悄话不再是页签；日常不请求 `/whispers`，也不再占 `#whisper-pane` 契约。
- 「生活」：持久化 → 待办顺序；持久化 1 张、待办 2 张占位卡；卡里只有「占位」（不摆假标题）；灰条 `aria-hidden`；计数 0 条。
- 「关于她 › 任务」：点整卡打开详情（`#task-detail-view` 不再是 `hidden`）、「← 任务」返回列表。
- 旧任务分区 / 推荐 / 运行 / 读不到 / 工作看板用例继续复用（任务组件仍挂在这棵树里）。

## 3. 静态渲染（`oil_ui_shoot`）

快照页：`docs/design/diva-daily-ui/full-check.html`（CSS 由 `preview.mjs` 从 `client.js` 同步；任务卡数据是摆拍，页头已注明）。

| 组 | 视口 | 状态 | 结果 |
| --- | --- | --- | --- |
| light | 1440×900 | `?stage=about` / `?stage=life` | 无控制台错误、无横向溢出；仅既有 lint「kbd 10.5px」1 处 |
| dark | 1440×900 | 同上 + `theme=dark` | 同上 |
| narrow | 680×900 | 同上 | 无控制台错误、无横向溢出；三栏正确堆成一列 |

证据：`evidence/{light,dark,narrow}/{about,life,sheet}.png` + `report.json`。
另外用 `selector: '.about-grid'` 量到栏区宽 672px；按 `repeat(3, 1fr)` + 16px gap 即每栏 213.3px，三栏等宽（评审提的「栏距不均」不成立，是目测误差）。

## 4. 独立评审

派了一个全新的看图子代理盲审四张截图（不看实现代码），返回 9 条 + 3 条小问题。处理：

| # | 问题 | 处理 |
| --- | --- | --- |
| 1 | 页头 / 名字下是开发注记，像 demo 页 | 两行都删；名字 28px + 发丝线做成独立档案带 |
| 2 | 生活骨架条像在加载、占位语言与关于她不统一 | 改成虚线占位卡：卡内「占位」徽标 + 灰条；计数写 0 条；去掉「占位」重复 |
| 3 | 任务窄栏里删除与安全动作同形、详情独占一行 | 删除靠右 + 常态危险色（确认态整键变红）；窄栏不再给「详情」键，整卡即详情 |
| 4 | 头像/名字与栏目标题撞级 | 名字 28px、栏目标题 20px、档案带加分隔线；头像 80px |
| 5 | 三栏栏距不均 | 量宽复核：等宽 1fr + 16px，未改（见 §3） |
| 6 | 任务列在 900 处被切断、下半屏空 | 截图是视口裁切；真机 `.pane` 自身滚动，不改布局 |
| 7 | 生活两段太同构 | 持久化 1 张 / 待办 2 张，段距拉到 32px |
| 8 | 生活分区字 30px 过大 | 与关于她同档（20px） |
| 9 | 深色占位框太淡 | `body[data-ds-dark-theme]` 下把占位框描边提一档 |
| 小 | 「刷新」像第三个筛选项 / 计数与占位混槽位 / 「占位」重复四次 | 刷新靠右分开；「占位」只留在占位卡内，计数只给真数据 |

## 5. 未验证

- **真机 3082 的观感与点按**：`oil_ui_shoot` 打 `http://127.0.0.1:3082/` 仍是 401 登录门（与 DV-UI-035 同因），没有把 launch token 写进会话。需要主人 **Ctrl+F5** 后在活面板上按 `acceptance.md` 走一遍。
- 真机跨刷新、窄栏里任务详情的长页面滚动手感。
- 全量 `npm test`：本机沙箱的 spawn / 命名管道限制（`node --test` 的 worker 管道被拒），与本次改动面无关；daily 七套 + 两个门禁已单独跑过。
- 评审是看图子代理，没有跑真实浏览器交互（hover / focus / 删除两步确认的动效）。
