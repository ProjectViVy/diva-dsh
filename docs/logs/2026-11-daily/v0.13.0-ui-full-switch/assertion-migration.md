# S10 · 断言迁移清单（结构定位 → 钩子 / 母版属性）

只列**真的改过**的断言。判据由 `tests/daily-client.test.mjs` 末尾的
`断言审查：结构定位不用 byClass，改用钩子或母版属性` 把关：它扫本文件源码，出现
`byClass(nodes, '<结构类名>')` 就红。迁移前基线 20 处：

```
actual: [ 'sec × 2', 'sec-group × 1', 'panel × 1', 'tab × 15', 'dlg-shell × 1' ]
```

迁移后 `[]`（该用例转绿）。`genui` 内部类（`.dl-g-*` / `.dl-spec` / `.dl-chip` /
`.dl-assist-*` / `.crow-title` / `.fold-btn` 等）不在契约里、也不在这次审查表里，
按计划「不在迁移范围」处理。

| # | 用例 / 位置 | 原断言 | 现断言 | 为什么改 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 1 | `Today 骨架：stage-bar + 一个 pane-stack…`（`tests:422`） | `byClass(nodes, 'tab').length === 4` | `tabsOf(nodes).length === 4`（`props['data-tab']` 是字符串） | 页签的结构键是母版自带的 `data-tab`（母版 2285-2291），`class="tab"` 只是样式钩子 | `TABS` 渲染时 `'data-tab': item.id`（`client.js:8678`） |
| 2 | 同上（`tests:423`） | `byClass(nodes, 'tab').map(textOf)` | `tabsOf(nodes).map(textOf)` | 同上：顺序与文案断言不变，只换定位方式 | 同上 |
| 3 | 任务 / 悄悄话页签点击组（`tests:1578`、`1602`、`1638`、`1646`、`1811`、`1824`、`3031`） | `byClass(nodes, 'tab').find(...)` × 7 | `tabsOf(nodes).find(...)` | 点击目标靠 `data-tab` 找，换皮肤改类名不用跟着改 | `data-tab` 是母版属性 |
| 4 | `today 页签键盘/顺序`（`tests:1665`、`1673`） | `byClass(nodes, 'tab')` 遍历与 `props.id` 顺序 | `tabsOf(nodes)` | 同上 | 同上 |
| 5 | 选中态断言（`tests:3056`、`3085`） | `byClass(nodes, 'tab').find(data-active)` | `tabsOf(nodes).find(data-active)` | 同上 | 同上 |
| 6 | 悄悄话徽标（`tests:3565`、`3573`） | `byClass(nodes, 'tab')` 里找「悄悄话」 | `tabsOf(nodes)` 里找 | 同上 | 同上 |
| 7 | `月历对话框：三段壳`（`tests:3662-3664`） | `byClass(nodes, 'dlg-shell' / 'dlg-head' / 'dlg-foot')` | 从 `data-dl="dialog"` 的子树里 `withClass(...)` 找三段壳 | 浮层的结构键是 `data-dl="dialog"`；`dlg-*` 是壳内的分段类 | `DailyDialog` 挂 `'data-dl': 'dialog'` |
| 8 | `个人助手：八节都换成 sec + panel…`（`tests:4869-4872`） | `byClass(nodes, 'sec') === 8`、`byClass(nodes,'panel') >= 8` | `byHook(nodes,'sec') === 8`；按 `group-*` id 取组，组内 `withClass(inner,'sec'/'panel')` | 一节一个钩子（`data-dl="sec"`），`.sec` 是头行类名；`panel` 没有钩子，退一步在「组」内部按类成员找 | `SecGroup` 渲染 `data-dl="sec"`；组只带 `id="group-*"` |
| 9 | 同上（`tests:4875-4883`） | `byClass(nodes,'sec')` 全等 + `byClass(nodes,'sec-group')` 计数 | `byHook(nodes,'sec')` 的每个都带 `.sec` 类；`secGroupsOf(nodes)` 数 8 组 | `.sec-group` 只带 id，结构身份给 id；钩子挂在头行 | 同上 |

## 未改动（计划明确排除）

- **纯函数与行为断言**：`todaySpec` / `briefOf` / `scheduleRowsOf` / `goalCommand` /
  `whisperCommand` / `traceOf` 全族、`validateSpec` 限额、`splitUiFences`、折叠记忆、
  发送与 `requestId`——一行没动。
- **genui 内部类**：`.dl-spec` / `.dl-g-*`（root/title/timeline/table/stat/steps/divider/badge）、
  `.dl-chip`、`.dl-assist-*`——它们是渲染器内部的私有类，没有钩子也没有对外契约。
- **交互辅助类**：`fold-btn` / `crow-title` / `crow-meta` / `composer` / `desk` / `chat` /
  `ledger` / `bub bub--typing`——这些是「带这个类的元素」的成员判定（`withClass` 或
  `byClass` 非审查表内），不属于「结构全等定位」。要迁移得先有对应钩子，属后续 Story。

## 丢弃的用例（4 条，S10 决定不再保留「跳过」）

`FREE_HTML_UI` 自 2026-11-15 深夜起是**硬编码 `false`**（`client.js:4008`），所以
`{ skip: !uiOn }` 的四条永远不跑，`{ skip: uiOn }` 的两条永远跑——「跳过」在这里不是
待办，是永久假绿：

| 用例 | 原 skip | 处理 |
| --- | --- | --- |
| 打开开关时 html 围栏渲成沙箱 iframe：只给 allow-scripts，srcdoc 里断网 | `!uiOn` | 删。等的是「打开时」的渲染路径，flag 恒 false 不可达。**CSP 只剩 `<meta>` 标签存在这一层**：`sandbox='allow-scripts'` 与 `connect-src 'none'` **未覆盖**（`卡片文档注入主题变量` 不断言它们） |
| worker 写了今天那一页：右栏渲成沙箱 iframe，不摆空态 | `!uiOn` | 删。断言的标题条文案（「worker 写的 HTML」）随停用一起删了，用例本身已对不上现码 |
| 今天还没人写（404）：只给一句空态，不再摆示例卡 | `!uiOn` | 删。同上：断言「自由 HTML 通道开着，今天没有 HTML」这句已不存在；404 空态由 Today 空态用例覆盖 |
| 宿主连不上（fetch 抛错）：不炸、不空白，仍是安静的空态 | `!uiOn` | 删。**与现行失败态用例重复**：它断言的「记录没读到 / 不冒充没梳理 / 无示例数据」字符串都还在（`client.js:4866`、`8045`），offline 场景已被 `tests:1291-1310` 覆盖——理由不是文案消失 |
| 停用期间 html 围栏当成原文：不长 iframe，字一个不丢 | `uiOn` | **去掉 skip**，现在就跑（停用态就是真行为） |
| 结构化链路：一次请求、worker 卡进简报时间线、不长得像 iframe | `uiOn` | **去掉 skip**，现在就跑 |

另加一条钉子 `自由 HTML 通道当前是停用态：恢复要连用例一起恢复（S10 钉住）`：
`FREE_HTML_UI` 若被改回 `true`，这条会红并提示把被删的四条一起恢复——避免「悄悄打开功能、
测试却还在假装停用」。
## 复审修复（2026-11-27）：审查器有盲区，补 3 行 + 收紧工具

第一版审查器只认「首参固定写 nodes」的那一种写法，首参换成 closed / after 就绕过去——所以「迁移后 []」
是匹配器口径的产物，不是事实。工具已改成**任意首参**（命中即报行号，并带「扫不到东西就自己红」的反自欺），
以下三处随之迁完：

| # | 用例 / 位置 | 原断言 | 现断言 | 为什么改 | 证据 |
| --- | --- | --- | --- | --- | --- |
| 10 | 对话框壳：关着也留壳…（tests:3602） | byClass(closed, 'dlg-shell') | withClass(closed, 'dlg-shell') | 首参不是 nodes，旧审查器扫不到；壳的定位改用「成员判定」 | 变异 A → 审查器红 |
| 11 | 追溯以对话框打开…（tests:4634） | byClass(after, 'tab') | tabsOf(after) | 同上；页签身份用母版 data-tab | 同上 |
| 12 | 同上（tests:4662） | byClass(closed, 'tab') | tabsOf(closed) | 同上 | 同上 |

审查器现状（tests:5476 起）：正则 `byClass(任意首参, 名)` 全量扫，命中 STRUCTURAL 表内的类名就按行号报出来；
另加一条反自欺断言——扫描器若一条都没扫到，先红，而不是无声地报空数组。

### 口径更正（S10 复审第二轮）

- **丢弃表 §46（`打开开关时 html 围栏渲成沙箱 iframe`）**：原写「CSP / `:root` 变量的覆盖仍在」**过宽**。
  现状是只断言 `<meta>` 标签存在；`sandbox='allow-scripts'` 与 `connect-src 'none'` **已无断言、未覆盖**。
- **丢弃表 §49（`宿主连不上`）**：原写「标题条同样不存在」**不实**。它断言的三件事（记录没读到 / 不冒充没梳理 /
  无示例数据）字符串都还在（`client.js:4866`、`8045`），offline 场景也已由 `tests:1291-1310` 覆盖；
  **删的理由是与现行失败态用例重复，不是文案消失**。
