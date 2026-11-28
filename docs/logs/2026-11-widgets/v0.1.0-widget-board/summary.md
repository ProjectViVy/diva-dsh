# v0.1.0 小组件板：从「日常-任务」到一块可插卡片的板

- 状态：已交付（**要重启 3082 一次**才会出现左栏那一栏）
- 范围：新插件 `plugins/dsh-widgets`（独立子模块）、`plugins/dsh-daily/client.js`（删任务页签）、
  `plugins/dsh-vivy-studio/sidebar-core.js`（工具分组白名单）、`scripts/lib/component-setup.mjs`、
  `.gitmodules`、测试三份 + 两处既有测试
- 验证：`npm test` 1646 项 1637 通过 0 失败 9 跳过；小组件三份测试 44/44；真实隔离实例 3099
  上真 Chrome 截图 + 端到端事件打通 3082 真编排器（见 verification.md）
- 未验证：3082 重启后主人面板里的观感；窄窗 <720px；深色皮肤下的对比度；在真实 DSH 里
  用「添加小组件」表单现场新建一个（只在测试里走过同一套 HTTP）
- 下一步：`npm run stop && npm start` → Ctrl+F5 → 左栏 VIVY工具 → 小组件
- 回滚：`git checkout -- plugins/dsh-daily/client.js plugins/dsh-vivy-studio/sidebar-core.js
  scripts/lib/component-setup.mjs tests/daily-client.test.mjs tests/vivy-sidebar-core.test.mjs`；
  删 `plugins/dsh-widgets` 与 `.gitmodules` 末节、`git rm --cached plugins/dsh-widgets`，
  再 `npm run setup:components` 撤掉 profile 依赖

## 主人要的是什么

> 「将左侧栏进入的日常-任务板块更改为，小组件。然后，在 vivy 工具栏目开发一个功能，
> 叫做：小组件。……本身小组件要独立建仓库，……以 iframe 的方式来进行组织。小组件本身
> 要完全插件化，而且卡片和卡片之间要进行一些 ui 上面的考虑，例如有大中小，彼此之间的
> 排布会错落有致。小组件要做原生的 dsh-superagent 兼容，例如触发了一个番茄钟，要有
> 能够回调 superagent 的渠道。」

两条追问后定下的边界：

1. **日常里的「任务」只删掉**，小组件**只**存在于 `VIVY工具 → 小组件`（不占日常右栏）。
2. **独立仓直接按 `github.com/vivy-dsh/dsh-widgets` 写 .gitmodules + gitlink**。

## 做了什么

### 一个插件，N 个静态小组件

`plugins/dsh-widgets/` 是独立仓库（子模块）。一个小件 = `widgets/<id>/` 下一个目录：
`widget.json`（清单）+ `index.html`（内容）。**加一个小组件 = 加一个目录**，不装插件、
不重启、不重新构建。

这不是偷懒，是这套宿主逼出来的唯一形状：DSH 的浏览器端是**构建期产物**
（`docs/research/agent-ui-widgets-port.md` 结论 3 已经点明「运行时下发组件代码与构建期
client bundle 直接冲突」）。所以下发的不能是 React 组件，只能是**沙箱 iframe 的 srcdoc
字符串**——于是「完全插件化」落在了文件层，而不是编译层。

### 大中小是版面事实

三档 = 三列栅格里的 **1 / 2 / 3 格**（`s` 1 格、`m` 2 格、`l` 3 格）。选三列不是四列，
因为 `1+2=3`：小卡与中卡正好拼满一行，大卡独占一行，默认那三张第一次打开就严丝合缝。
再加 `grid-auto-flow: row dense` 兜底用户调过尺寸之后的空隙。

**这是截图逼出来的改动**：第一版用四列（1/2/4），截图里时钟右边空了 3 格——一块有洞的板
谈不上「错落有致」。同时把两处 10px/10.5px 的标签提到 11px（截图工具的可读性检查报了）。

### 框里能做什么，不能做什么

`sandbox="allow-scripts"`（**不给** `allow-same-origin`）+ CSP `default-src 'none';
connect-src 'none'`。框里：

- 能画、能跑脚本、能存状态（`dsw.save` 走宿主写盘）、能发事件（`dsw.emit`）；
- 拿不到宿主 DOM（`parent.document` → SecurityError）、拿不到同源 cookie、
  没有 localStorage（SecurityError）、发不出任何网络请求（CSP）。

这四条都在真 Chrome 里用一个临时「沙箱探针」小组件逐条实测过（截图 `07-sandbox.png`），
不是从属性推导的。

### 回 Superagent 的通道

小组件里 `dsw.emit(kind, text, eventId)` → 宿主 `POST /orchestrator/api/inputs`。

写的是 Superagent 的 **Input**（`layer: 'wake'`、`human: false`），不是一条 prompt：
建 Trigger 不建 Ticket，`dedupeKey = widget:<id>:<事件 id>` 保证同一个事件重发多少次只记
一条，要不要接活由编排器自己的 Policy 决定。小组件不该能绕过她直接往主会话塞话。

**为什么必须宿主代发**：编排器的管理 API 要求 `x-orchestrator-request: 1` 且只认 loopback
`Host`，浏览器的 `fetch` 带不上这些头（`Host` 是禁改头）。这个补头动作只能在宿主进程里做。

## 最简方案 + 一个备选

**采用**：单插件 + 静态文件 + 沙箱 iframe + Input 回编排器。

**备选（弃用）**：每个小组件一个 DSH 插件，各自注册 `sidebar.panellist` 或左栏卡片槽位。
弃用理由：装一个小组件要重启宿主、要动 profile 依赖、要维护 N 份 `cordis.patch.yml`；
而 DSH 没有任何「运行时注册 React 组件」的通道，这条路的终点仍然是打包再重启。

**依据**：内容放文件层 → 新增零重启；桥只暴露三个函数 → 能力边界可一眼读完；事件走
已有的 `inputs` 路由 → 不新增宿主契约、不改 Superagent。

## 三处「没有做」的决定

1. **小组件不能自己联网**。想做联网的事就 `emit` 交给编排器，由她去取——那是有权限、
   有记录的地方。所以右上角的「添加小组件」表单里贴的是一个纯前端 HTML，不是脚本引擎。
2. **内置小组件删不掉，只能隐藏**。删掉之后升级插件又会回来，「删了又出现」比不让删更烦。
3. **日常右栏的任务空态一起删了**。那句「她接下任务之后，这里会列出来」从 11-15 起就
   没有数据源能兑现；留着它是给下一个人「顺手接回去」的诱饵。要接任务数据源，新的落点
   是小组件里的一块。
