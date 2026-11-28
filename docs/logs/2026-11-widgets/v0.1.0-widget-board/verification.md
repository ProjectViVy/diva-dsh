# v0.1.0 小组件板 · 验证

## 1. 自动化测试

| 套件 | 结果 |
| --- | --- |
| `tests/widgets-store.test.mjs` | 18 / 18 |
| `tests/widgets-client.test.mjs` | 14 / 14 |
| `tests/widgets-api.test.mjs` | 12 / 12 |
| `tests/daily-client.test.mjs` | 59 项 55 过 0 失败 4 跳过 |
| `tests/vivy-sidebar-core.test.mjs` | 通过 |
| `tests/component-setup.test.mjs` | 7 / 7（含「每个带 dsh.bundle 的插件都已登记」） |
| **`npm test` 全量** | **1646 项 / 1637 通过 / 0 失败 / 9 跳过**，exit 0 |

测试里有两处**真的抓到了 bug**，不是补测试凑数：

1. **`subjectId` 没进事件信封**。`eventEnvelope({...input, subjectId})` 一开始写成了
   `eventEnvelope(input)`，于是发出去的 Input 少了 `subjectId` 字段——Superagent 那边是
   `.strict()` 校验，整条一定 400，而面板只会显示「没送出去」。是 `widgets-api` 的
   「逐字段对上」那条断言把它拦下来的。
2. **板序在四列时凿洞**。这条是截图发现的（见 §3），改的是三列 + `dense` + 按尺寸排序，
   同时把 store/client 两侧的断言一起改了，免得以后有人改回四列。

## 2. 真实宿主进程（隔离实例 3099）

**最终那一轮用的是真实 profile 的组合**：`.artifacts/widgets-verify-home`，profile
`widgets-verify`，`package.json` 与 `cordis.patch.yml` 都从
`profiles/superagent-local` 复制，只改两处——端口 `3082 → 3099`、superagent 的 `stateDir`
指向实例自己的目录（否则会和 3082 抢锁）。`node_modules` 全部软链回真实 profile。
所以这一轮验的是「真实那 26 个 bundle 一起起来时，小组件还在不在」，不是挑出来的最小集合。

启动日志里 26 个 bundle 全部加载，`dsh web: http://127.0.0.1:3099/?token=…`。
**3082 全程未动**：验证前后都确认 `orchestrator/api/state` 返回 200。

（早前一轮用的是最小组合——只挂 `dsh-base` + `dsh-web-app` + `dsh-vivy-studio` +
`dsh-widgets`——用来先把栅格和沙箱调对；最小组合过了之后才换真实组合复核。）

```
GET /dsh-widgets/api/board  →  200
items: [['clock','s',2568,'builtin'], ['note','l',3548,'builtin'], ['pomodoro','m',6119,'builtin']]
```

三个内置小件都读到了，HTML 长度正常，顺序是「小 → 中 → 大」。

## 3. 真 Chrome 截图

由宿主 `oil_ui_shoot`（独立临时浏览器，不碰用户浏览器数据）拍摄，1440×980。

| 状态 | 截图 | 实测 |
| --- | --- | --- |
| 侧栏归类 | `.artifacts/widgets-shots/board.png` | 「小组件」落在 **VIVY工具** 分组下，与「上下文洞察」同级；日常那一行仍在分组之外 |
| 第一版四列栅格 | `.artifacts/widgets-shots/03-board.png` | **问题**：时钟（`s`）右边空 3 格；告警「文字小于 11px 3 处」（`.dshw-badge` 10px） |
| 修后三列栅格 | `.artifacts/widgets-shots/04-board.png` | 时钟 `s` 1 格 + 番茄钟 `m` 2 格 **拼满一行**，便签 `l` 3 格独占一行；无横向溢出、无 console error；可读性告警清零 |
| 沙箱探针（临时小件，已删） | `.artifacts/widgets-shots/07-sandbox.png` | `location.origin` = `null`（不透明源）／`localStorage` 拒绝 SecurityError／`document.cookie` 拒绝／`parent.document` 拒绝／`fetch` 同源与外网都被 CSP 挡（TypeError）／`dsw` 桥「有 emit/save/onState」 |
| 存储探针首次打开 | `.artifacts/widgets-shots/08-storage.png` | `onState` 收到 `null`（第一次打开，与「存了一个空对象」区分开），`dsw.save` 已发出 |
| **真实 profile 组合**（26 bundle） | `.artifacts/widgets-shots/10-final.png` | 左栏「小组件」在 **VIVY工具** 内、「上下文洞察」下方；「日常」仍在分组之外；三档栅格拼满无空洞；可读性告警 0 |
| 同一探针 F5 之后 | `.artifacts/widgets-shots/09-reload.png` | `onState` 读回 `{"probe":"written-by-iframe","at":1795017860643,"got":true}`；宿主盘上 `widgets/state/sandbox-probe.json` 是该 JSON |

探针是**临时**的：验证完就删了目录与状态文件，仓库里没有留。

## 4. 端到端：小组件事件 → 真编排器（3082）

隔离实例里没装 superagent，所以事件只能报「送不出去」。核心承诺必须用真编排器验一次：

`.artifacts/widgets-live-event.mjs` 起一个真的 HTTP 服务（真 `plugins/dsh-widgets/index.js`，
真端口），它的 `webServer.port` 指向 3082：

```
board          200  ids: clock / pomodoro / note
first  200  { ok: true, triggerId: "acbcb6bc…", outcome: "stored",
              dedupeKey: "widget:pomodoro:dshwidgets-probe-1795016968460" }
second 200  { ok: true, triggerId: "acbcb6bc…", outcome: "duplicate", 同一个 dedupeKey }
```

`stored` → `duplicate` 说明 Trigger 真的建了、去重真的生效（同 triggerId 不是新的一条）。
**只写了一条带 `dshwidgets-probe-` 前缀的探针 Input**：没改设置、没重启、没动 profile。

## 5. 删掉「任务」页签之后

- `POST/GET` 侧无关；客户端 `TABS` 从三条变两条，断言 `['Today','悄悄话']`。
- 源码里 `EMPTY_TASKS` 与 `TasksView` 一起删了；新测试断言连文案都不该留
  （`assert.ok(!JSON.stringify(mod.internals).includes('她接下任务之后'))`），防止有人「顺手接回去」。
- 侧栏分组白名单加了 `小组件` / `widgets`，`verify-skin.mjs` 两处「工具组成员」的断言同步放宽。

## 6. 没验的

- **3082 重启后的真面板**：宿主改动必须重启才生效，本轮按纪律没停 3082。不过最终的
  隔离实例 3099 用的是**同一份 profile 内容**（26 个 bundle 全在、只改端口与 stateDir），
  所以「26 个 bundle 一起起来时小组件是否还在」已经验过了；没验的是 3082 这个进程本身重启
  之后、以及主人浏览器里那一次 Ctrl+F5。
- **窄窗**：`<1180px`（两列）与 `<720px`（单列）只按 CSS 推断，没有截图。
- **深色皮肤**：所有颜色都走 `--dsw-alias-*`，理论上跟皮肤走；没有逐皮肤截图。
- **用「添加小组件」表单现场新建一个**：HTTP 路径在单测与真进程里都过了，但没在浏览器里
  真的填一次表。
- **把番茄钟真的跑满 25 分钟**：`settle()` 只在探针里间接覆盖（`firedFor` 去重靠单测 +
  代码审查），没有等满一段。
