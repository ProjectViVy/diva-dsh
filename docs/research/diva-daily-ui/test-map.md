# 断言地图 · 日常面板四页改造（`tests/daily-client.test.mjs`）

> 用途：改 `plugins/dsh-daily/client.js` 前判断「哪些断言会被打穿、哪些能整段复用、按什么顺序改测试」。
> 快照：`tests/daily-client.test.mjs` **3458 行 / 165515 字节 / `sha256` 前 16 位 `2C2D4A78FE31EABD` / mtime 2026-11-26 04:50:06**。
> **本文所有行号都属于这个快照。** 这个文件在本轮改造中已被改过多次（3444→3458 行）；若 sha 变了，按「测试名」grep 定位，断言原文通常不变。
> `plugins/dsh-daily/client.js` 仍在被编辑，所以本文只把 client.js 当「符号」引用，**不引用它的行号**。
> 本文只写这一个文件；没有改 `client.js`、`tests/**` 或其它任何文件（实跑输出留在 `.artifacts/daily-client-baseline*.txt`，可随时删）。

---

## 0. 结论摘要（先看这九行）

1. **规模**：117 个 `test()`、727 条 `assert.*`（`equal` 319 / `ok` 280 / `deepEqual` 119 / `match` 5），运行 `node --test tests/daily-client.test.mjs`。
2. **断言靠什么**：**文本**（260 处 `.includes(`、104 处 `textOf(`）并列**精确类名**（97 处 `byClass`，`className === 'x y'` 全等比较），其次是**下标取第 0/1 个**、`deepEqual` 整段 spec、以及「记录了哪些 fetch」。
3. **最脆的三类模式**：① 给元素**多加一个类名**就归零（§1.3-a）；② 文本断言等价于「这段有没有被渲染」——默认折叠 / 常驻 dialog / 换成分区组件都可能双向打穿（§1.3-b）；③ **多一次请求、多一个 query 参数、改一次 spec 结构**就被逐字比较（§1.3-c）。
4. **当前基线是绿的**：`tests 117 / pass 113 / fail 0 / skipped 4`（`FREE_HTML_UI=false` 时 673、1241、1263、1286 跳过）。注意：**这是刚被改过的绿**——04:50 那轮把 1073、1389、1455、1568 四条 Today 用例改写成了新契约（`dl-failed`、三分区空态、spec 根）。地图现在的主要用途变成「别把这些刚立好的契约改坏」。
5. **改造 ③（折叠分区）只要「默认展开」就能零改测试过**；改造 ⑥ 目前**几乎不会**打穿测试，唯一硬风险是 ⌘K 的全局键盘监听会把整个文件炸掉（§2.6）。
6. **仍必须与代码同一提交的 4 组**：追溯改 dialog、悄悄话两步忽略、任务表格化（换容器/加类名时）、任何类名 token 变更。其余可以晚一轮。
7. **不需要动的**：约 62 条 test 完全与四页 DOM 无关（§3），包含全部纯函数（`todaySpec`/`briefSpec`/`goalRowsOf`/`whisperRowsOf`/`traceOf`…）、左栏对话、genui 渲染器、个人助手面板。
8. **三条铁律**：不加类名 token（要加就同提交改 `byClass` 断言）；不默认折叠、不让 dialog 常驻渲染、不用 `useState(() => …)`（除非先扩假 React）；改 URL/加请求就同提交改 `asked` 与正则。
9. **测试文件的隐藏机关**在 125–127 行：它用**逐字字符串锚点**把 `internals` 补进导出。**不要改 `return { apply, inject, name: 'dsh-daily' };` 这一行的任何字符**，否则补丁静默失效、`mod.internals` 全 undefined，117 条一起崩（§3.3）。

---

## 1. 总览

### 1.1 这个文件怎么跑、跑出什么

```powershell
node --test tests/daily-client.test.mjs
```

- 假宿主：`window.__ModuleLoader__` 抓 factory（19–31 行），假 `document`（31 行）；假 React 只有 `createElement / useState / useCallback / useMemo / useRef / useEffect / useSyncExternalStore`（84–116 行）。
- 假渲染：`render()`（316–329）→ `paint()`（332–338）→ `flatten()`（344–366）把函数组件就地展开成扁平节点数组。**effect 最多跑 4 轮**，所以「一次 `await settle()` 能让状态落地」是很多用例的隐含前提。
- `settle()` = `setTimeout 0`（341 行）。
- 基线统计（最新实跑，`.artifacts/daily-client-baseline3.txt`）：

| 指标 | 值 |
| --- | --- |
| tests / pass / fail / skipped | 117 / **113** / **0** / 4 |
| 断言行 | 727（`assert.equal` 319、`assert.ok` 280、`assert.deepEqual` 119、`assert.match` 5，其余 `doesNotThrow` 等） |
| `byClass` 精确类名匹配 | 97 处 |
| `withClass` 类成员匹配 | 9 处 |
| `whole(...)` / `.includes(` | 57 处 / 260 处 |
| `textOf(` | 104 处 |

`skip` 声明 6 处（673、694、944、1241、1263、1286 行），`uiOn` 为 false 时 `skip: !uiOn` 的 4 条真跳过（673、1241、1263、1286），`skip: uiOn` 的 2 条（694、944）会跑——**944 最容易被误判成「已跳过、不用管」**。

**改造期间那轮 11 红 → 5 红 → 全绿的经过**：04:44 快照 102/11/4（惰性 `useState` 与假 React 冲突 + Today 首读并发一次 `/status`）；之后实现改回非惰性 `useState`，6 条转绿；04:50 测试侧把 4 条 Today 用例改写成新契约，剩下的 5 条也转绿。**结论：现在红过的那些位置都是「已经谈定的契约」，不是待修 bug。**

### 1.2 断言的五种形态（决定了它们各自怕什么）

| 形态 | 例子（行号） | 怕什么 |
| --- | --- | --- |
| **文本存在** `whole(nodes).includes('…')` | 1408、1462、3353 | 这段没被渲染（折叠、失败态顶替、条件分支变了） |
| **文本缺失** `!all.includes('…')` | 424–429、1275–1277、1398–1404、2186、2520 | 新 UI 里**新增**了这些词（尤其「示例」「日常」「主会话」） |
| **精确类名** `byClass(nodes,'x')` = `className === 'x'` | 389–393、964、1407、1741、3355–3356 | 给同一元素加第二个类名 token、或换容器 |
| **下标/顺序** `[0]`、`filter(...)[1]`、`deepEqual([...])` | 2109、420、2963、991–999、1110–1115 | 插入/重排兄弟节点 |
| **行为记录** `asked`（fetch 数组）、`harness.sends` | 957–958、1256–1257、1778、2072 | 多一次请求、改 query、改调用顺序 |

另外两类「隐性断言」同样致命：

- **handler 约定**：`click()`（381–385）只调 `element.props.onClick?.()`、**不传事件**；`check()`（2007–2011）只调 `onChange?.()`、**不传事件**。任何写成 `onChange={(e) => …e.target…}` 的自定义控件在测试里会立刻 `Cannot read properties of undefined`。
- **假 React 限制**：`useState` **不支持惰性初始化**——测试 86–94 行 `if (!(index in entry.hooks)) entry.hooks[index] = initial;` 会把 `() => …` 这个函数本身存成 state。写作初期 client.js 有两处 `useState(() => …)`（`FoldSec` 折叠状态、`DailyPage` 的 `date`），实测连锁打穿 6 条 Today 用例；现已改回非惰性——**别再加回来**，除非先把测试的假 React 补上初始化函数支持。假 React 也没有 `useLayoutEffect / useId / useReducer / memo / Fragment / forwardRef / useTransition`。

### 1.3 最容易被打穿的三种模式（各举一个具体例子）

**(a) 精确类名 + 下标：多一个 class token 就归零。**
`byClass` 的定义（368 行）是 `node.props?.className === className`，**字符串全等**，不是「包含」：

```js
// 368 行
const byClass = (nodes, className) => nodes.filter((node) => node.props?.className === className);
```

于是：

- 392 行 `assert.equal(byClass(nodes, 'dl-tab').length, 4);` —— 页签只要写成 `'dl-tab dl-tab--today'`，13 处（392、393、1418、1441、1465、1472、1575、1584、2253、2278、2303、2955、2974）全红。
- 1407 行 `assert.equal(byClass(nodes, 'dl-g-divider dl-g-divider--labeled').length, 1, '今天那块的分区头还在');` —— 分区头多挂一个类名，6 处（964、991、1020、1066、1407、3355）一起红。
- 420 行 `assert.equal(byClass(nodes, 'dl-input dl-input--area')[0].props.placeholder, '和她说点什么…');` —— 输入框类名任意变动，4 处（420、440、476、1361）红。

**(b) 文本断言 = 「这段必须真被渲染出来」。**
`whole(nodes)` 只拼接**当前这棵假树**里的文本，所以「默认折叠」「failed 态顶替」「dialog 常驻但隐藏」都会让 `includes` 变 false：

- 3348/3349 行 `assert.ok(all.includes('需要注意'));` / `…('想了解')` + 3355/3356 行 `…'dl-g-divider dl-g-divider--labeled').length, 1` / `…'dl-g-card').length, 1` —— 三个新分区如果默认折叠，或 48 小时区改用 `card`/`divider` 节点，这条用例 7 个断言同时红。
- 1041 行 `assert.equal(byClass(nodes, 'dl-skel-card').length, 0, '读完骨架退场');` —— 骨架必须先算「读完了」才可能归零（04:44 那轮正是被惰性 `useState` 卡住而红）。
- 2973 行 `assert.ok(!textOf(nodes).includes('上游：这条是怎么来的'), '面板收起');` —— 只要追溯面板改成**常驻挂载的 `<dialog>`**（子节点无条件渲染），这条立刻红，而且会把追溯文本**泄漏进所有** `whole(nodes)` 断言。

**(c) 请求次数 / URL 形状 / spec 深比较。**
- 957 行 `assert.equal(asked.length, 1, '两条链路共用一次请求');` + 958 行 `assert.match(asked[0], /^\/dsh-daily\/api\/today\?date=\d{4}-\d{2}-\d{2}$/, '按今天问，日期写成 YYYY-MM-DD');` —— `stubToday`（1232–1239）会记录**所有** fetch。04:44 那轮因为 Today 并发读了一次 `/dsh-daily/api/status`，`asked.length` 变 2、**944 就是这样红的**（现已恢复单请求）；同理加 `&span=48h` 会让 958/1256 的正则失配。
- 1778 行 `assert.equal(asked.filter((entry) => entry.url === '/dsh-assistant/api/state').length, 2, '成功后要重新读');`、2072 行 `…length, 1, '一次读拿全'` —— 动作后重读次数被计数。
- 1110 行 `assert.deepEqual(spec.items[0], { type: 'divider', label: '11 月 15 日' });`、1139–1158 行整段 `deepEqual(spec.items[1], {type:'card',title:…,items:[…]})` —— `todaySpec` 的输出结构被逐字段钉死；往 `items` 里插一个 `col`/`row` 包装层就会红。

---

## 2. 按六项改造分节

图例：**风险** = 打穿概率 × 打穿面（高 = 同一条用例里多点崩或波及别页；中 = 单点、可预期；低 = 一般不会红，除非顺手加类名/文本）。**「现状」** 指 04:50 快照实跑：全部绿，只有 4 条跳过；标「已改」的是 04:50 刚按新契约重写过的用例，**再动它们等于重新议一次契约**。

### 2.1 ① Today 加日期导航（前/后/今天）、当日计数、上次梳理时间、三按钮

**结论：靠「文本 + spec 结构」而非新类名撑着，风险集中在一处——请求数与 URL；其余是纯新增，只要不动类名和 spec 形状就基本不改测试。**

| 受影响 test（行号） | 会被打穿的点（断言原文） | 现状 | 风险 | 最小改法 |
| --- | --- | --- | --- | --- |
| 944 结构化链路（944–973） | 957 `asked.length, 1, '两条链路共用一次请求'`；958 URL 正则；963–966 `deepEqual(byClass(...,'dl-g-divider dl-g-divider--labeled').map(textOf), [dayHeading(stamp(0), new Date())], '今天一块，分区头是日期')`；968 `'结构化卡片'` | 绿 | 高 | `asked` 改成过滤 `/dsh-daily/api/today` 后再数；URL 里**不要加参数**（要加就同提交改 958 与 1256）；分区头仍用 `divider`，别换自定义元素 |
| 975 历史倒序（975–1003） | 991 `byClass(nodes,'dl-g-divider dl-g-divider--labeled')`；993–997 `deepEqual(heads, [今天, 昨天, 前天])`；999 `deepEqual(cards, ['今天的'+'一件', …])` | 绿 | 高 | 历史仍走 `todaySpec`（或等价 divider + card 输出）；不要把历史折叠进新容器 |
| 1005 今天没卡（1005–1025） | 1019 `TODAY_EMPTY_TEXT`；1020 divider 计 2（今天+昨天）；1021 cards | 绿 | 高 | 空态句仍要真渲染；divider 数量随分区数变 |
| 1027 读盘骨架（1027–1046） | 1036 `byClass(first,'dl-skel-card').length, 3`；1037 `!whole(first).includes(TODAY_EMPTY_TEXT)`；1041 归零；1042 空态 | 绿 | 中 | 骨架保持**恰好 3 张**且类名不变；`loading` 定义不要与折叠态耦合 |
| 1073 宿主连不上（1073–1091） | 1082 `byClass(nodes,'dl-failed').length, 1, '失败要单独说一块，不混进空态'`；1084 `whole(failed).includes('offline'), '把原因原样带出来，不吞'`；1085 重试按钮是 `dl-btn dl-btn--secondary dl-btn--compact` 且文本 `'重新读一次'`；1087 `!whole(nodes).includes(TODAY_EMPTY_TEXT), '不许拿「今天没事」冒充失败'` | **已改** | **高** | 这是 04:50 新立的失败契约：**`dl-failed` 一块 + 原因原样 + `重新读一次` + 绝不出空态句**。重写 Today 时这三件事必须原样保留 |
| 1389 Today 空态（1389–1414） | 1398–1404 退场词表；1405 `byClass(nodes,'dl-g-badge').length, 0, '不借徽标给分区'`；1406 `'今天还没有梳理过'`；1407 `'未来 48 小时没有到期的安排'`；1408 `TODAY_EMPTY_TEXT`；1409 `dl-g-card` 0；1410 divider 1 | **已改** | 高 | 三块分区各自说一句实话；**不要给分区加 `dl-g-badge`**（1405 是 0）、不要摆卡（1409） |
| 1455 切标签（1455–1506） | 1462 `whole(nodes).includes('今天还没有梳理过'), 'Today 页说清还没扫过'` | **已改** | 高 | 无 fetch 时 Today 的默认脸 = 三分区空态，不再是 `TODAY_EMPTY_TEXT` 独占 |
| 1568 四 tab（1568–1699） | 1580 `byClass(nodes,'dl-g-root').length > 0, '${label} 页应由 spec 渲染'`；1581 `dl-panel` 0；1582 `dl-chip` 0；1589 其他三页 `dl-g-root` 0 | **已改** | 高 | Today 必须由 spec 渲染（`dl-g-root`）；**其他三页不许有 `dl-g-root`**（1589） |
| 3321 Today 两区（3321–3360） | 3348 `'需要注意'`；3349 `'想了解'`；3353 `'HTTP 403'`（`'读不到的源要说出来'`）；3354 `'要人'`；3355 divider 1（`'brief 不借按天分区头'`）；3356 card 1 | 绿 | 高 | 见 §2.4 |
| 3362 没扫过（3362–3376） | 3370 `'今天还没有梳理过'`；3371 `'梳理一次'`；3372 `TODAY_EMPTY_TEXT` | 绿 | 中 | **保留按钮文案「梳理一次」**（三按钮改造时最容易顺手改名） |
| 3378 扫过但空（3378–3397） | 3392 `'今天没有需要注意的事'`；3393 `!includes('今天还没有梳理过')` | 绿 | 中 | 两句话必须保持可区分 |

**建议**：

- 日期导航按钮用独立类名（如 `dl-daybar-step`，client.js 现已有该 CSS），**不要复用 `dl-tab`**；「回到今天」按钮用文字即可，**别新增页签**。
- 首次进入**不要预取前后两天**（957/1256 直接红）；切换日期只改 `date` state、由同一个 effect 重取。
- 「上次梳理」可放 `dl-daybar-meta`（纯 span，client.js 现在就是这么写的 `'上次梳理 ' + clockLabel(...)`）；不要引入 `dl-g-divider`。
- 三按钮：`梳理一次` / `生成简报` / `问 Diva`（+ 现有 `刷新`）都不需要改 3362–3376，只要**不要**在 424–429、1275–1277、1398–1404 的「已退场词」表里撞词。

### 2.2 ② `fetchToday` 不再吞异常，新增 failed 态（loading / failed / ready）

**结论：契约已经在 04:50 落进测试（1073 那条），绿着。现在要做的不是「改测试」，而是「别让重写把 `dl-failed` 三件套改掉」。**

| 受影响 test（行号） | 会被打穿的点 | 现状 | 风险 | 最小改法 |
| --- | --- | --- | --- | --- |
| 1073 宿主连不上（1073–1091） | 1081 `iframe` 0；1082 `dl-failed` 计 1；1084 含 `'offline'`；1085 `dl-btn …` + `'重新读一次'`；1087 `!TODAY_EMPTY_TEXT` | 已改（绿） | **高** | 失败块用 `.dl-failed`（必须是这个类名），原因文本**原样**放进去（不许替换成「比较抱歉」这类套话），重试按钮的类名与文案保持，且失败时**不渲染空态句** |
| 1389 Today 空态（1389–1414） | 1405–1410（badge 0 / 三句话 / card 0 / divider 1） | 已改（绿） | **高** | 失败语义与「真有数据但为空」必须长得不一样：空 = 三句实话；失败 = `dl-failed` + 重试 |
| 1455 切标签（1455–1506） | 1462 `'今天还没有梳理过'` | 已改（绿） | 高 | 与 1389 保持同一张脸 |
| 1568 四 tab（1568–1699） | 1580 `dl-g-root` > 0 | 已改（绿） | 中 | 即使 `loading` 也要有 spec 根（骨架在 spec 里），failed 也一样 |
| 1027 骨架（1027–1046） | 1036 三张 `dl-skel-card`；1041 归零；1042 空态 | 绿 | 中 | 明确「loading 只在首读且 data===null」；failed 不显示骨架 |
| 1263 404 空态（跳过中） | 1273 `'自由 HTML 通道开着，今天没有 HTML'`；1274 空态句；1278 `['个人助手']`；1279 `dl-g-stat` 0；1280 `img` 0 | 跳（`uiOn=false`） | 低（当前） | `FREE_HTML_UI` 一旦回 `true` 就会跑；届时它和 1073 是同一件事的两条链路，别只改一条 |
| 1286 宿主连不上（跳过中） | 1296 空态句；1297 `!'示例数据'` | 跳（`uiOn=false`） | 低（当前） | 同上，且它与 1073 的新契约**互相矛盾**（一个要 `dl-failed`，一个要安静空态）；开关一翻转就要先统一语义 |

**为什么 04:44 那轮 11 红里有 6 条能一次修好（记录成因，避免重犯）**：

1. **惰性 `useState` 与假 React 不兼容**：当时 client.js 有 `useState(() => readDayFold(id))`（`FoldSec`）与 `useState(() => todayKey())`（`DailyPage` 的 `date`）。测试的 `useState`（86–94 行）不执行初始化函数，把函数本身当值：
   - `folded` 变成函数 → 真值 → `folded ? null : 分区体` → **所有分区体都不渲染** → divider/card/badge/空态句/`dl-g-root` 全部消失。
   - `date` 变成函数 → `isToday` 永远 false → 只读横幅常驻。
   **实测**：改回非惰性后 944/975/1005/1027/1048/1178 六条立刻转绿（含 1041「骨架退场」）。**现状**：client.js 已无 `useState(() =>`，假 React 仍未支持——要加惰性初始化就先扩测试 86–94 行。
2. **Today 首读曾并发一次 `/dsh-daily/api/status`**（给「今天值得看」取 `userInsight.items`）：`stubToday` 记录全部 fetch，957 的 `asked.length, 1` 会变 2。现快照下 944 绿（说明这条读已被推迟/去掉）。真要恢复并发，同提交改成：
   ```js
   const todayCalls = asked.filter((url) => String(url).startsWith('/dsh-daily/api/today'));
   assert.equal(todayCalls.length, 1, '两条链路共用一次请求');
   ```
   同时保留 958 的正则（所以 URL 不要加参数）；更省事的做法是让「今天值得看」复用今天已有的请求结果，或懒到用户展开该分区再取。

### 2.3 ③ Today 分区改成可折叠容器（`.dl-sec` / `.dl-sec-head`，键 `dl.day.collapse.<section>`）

**结论：这是六项里最便宜的改造——新类名没有任何断言，「默认展开 + 折叠只隐藏分区体」就能零改测试过。唯一硬约束是默认值，以及别用惰性 `useState`（见 §2.2 第 1 点）。**

| 受影响 test（行号） | 会被打穿的点 | 现状 | 风险 | 最小改法 |
| --- | --- | --- | --- | --- |
| 962、998、1021（卡文本）/ 3348–3353（brief 文本） | 全部是 `includes`；分区体不渲染就全红 | 绿 | **高（若默认折叠）** | **默认展开**：`readDayFold` 取不到键必须返回 `false`；不要把「上次折叠过」当默认 |
| 964、991、1020、1066、1407、3355（divider 计数） | 分区体外的 divider 计数不能变 | 绿 | 中 | 不要给 `.dl-sec-head` 里再放 `divider` 节点；分区头用自己的 `dl-sec-title` 即可（测试不认识它，所以安全） |
| 1178 带 nodes 的卡（1178–1229） | 1213 `cards, 2`；1219 `dl-g-chart-row` 2；1225 旧格式卡 `'旧格式卡还是标题加两行字。'` | 绿 | 中 | 「worker 的卡」这一区必须仍在默认展开状态 |
| 3321 / 3362 / 3378 | 文本 + 3353（warnings） | 绿 | 中 | 见 §2.4 |
| 3226 个人助手样式（3226–3246，对照） | 3231 `styles.length, 1`；3233 `'.dl-assist'` | 绿 | 低（别波及） | 折叠加的 CSS 写成同一条 `<style data-plugin="dsh-daily">` 里的规则即可；**不要**给助手面板再加一个 `<style>` |

**建议**：

- 键名沿用 `dl.day.collapse.<section>`（client.js 已用 `DAY_FOLD_KEY = 'dl.day.collapse.'`）；与左栏折叠键 `dsh-daily/fold/<sessionId>`（测试 585、592 行）**不同前缀**，不会互相污染，但两者共用测试里的同一个 `stored` Map（18、26–29 行），`reset()`（231–253）会 `stored.clear()`。
- 任何**新写的折叠交互用例**必须先 `reset()`；387、1416 这两条现有用例**不调用** `reset()`，会继承上一条的 localStorage（1455、1568 调了）。
- `FoldSec` 的开关按钮文案（`收起`/`展开`）现在没有被断言——可以用；别把 `'收起依据'`（2465 那条悄悄话用例）与分区折叠混在同一段文本断言里。
- 折叠状态**不要**参与 `loading` 计算：1027/1036 的骨架数量与折叠无关。

### 2.4 ④ 「需要注意」+ 新增「未来 48 小时」（按 `due` 分拣）+「今天值得看」（digest + `/status` 的 `userInsight.items` 合并）+「问 Diva」（预填 composer）

**结论：文本断言 + 「不许借 divider/card」的计数断言是主战场。1389 已经把「未来 48 小时没有到期的安排」这句钉进去了；「问 Diva」建议直接复用现有 `deliverUiPick`，那样 1353–1392 完全不用动。**

| 受影响 test（行号） | 会被打穿的点 | 现状 | 风险 | 最小改法 |
| --- | --- | --- | --- | --- |
| 3321 Today 两区（3321–3360） | 3348 `'需要注意'`、3349 `'想了解'`、3350 标题、3351 `'状态：waiting-user'`、3352 `'TODOLIST.md:11'`、**3353 `'HTTP 403'`（`'读不到的源要说出来'`）**、3354 `'要人'`、3355 divider 1、3356 card 1 | 绿 | **高** | ① `brief.warnings` 那一行（「有 N 个源没读到：source（reason）」）必须在某个分区里渲染出来；② 三个新分区**只能用 row/text/badge/link**，不许用 `divider`/`card`，否则 3355/3356 计数失配 |
| 1389 空态三分区（1389–1414） | 1406 `'今天还没有梳理过'`；1407 `'未来 48 小时没有到期的安排'`；1408 `TODAY_EMPTY_TEXT` | 绿 | 中 | 48h 区在「没扫过」时也要自报一句，别整块消失 |
| 3362 没扫过（3362–3376） | 3370/3371/3372 | 绿 | 中 | brief `null` 的说明仍要出现；48h 区不要抢走主行动 |
| 3378 扫过但空（3378–3397） | 3392 `'今天没有需要注意的事'`；3393 `!'今天还没有梳理过'` | 绿 | 中 | 两态文案保持互斥 |
| 3414 briefSpec 空推荐（3414–3427） | `JSON.stringify(briefSpec(brief))` 里含 `'今天没有值得推荐的（搜索 0 条、邮件 0 条）'`、`'主题：AI'`、`!includes('没有找到合适的推荐')` | 绿 | 低 | 只要 `briefSpec` 仍存在且这两句还在就过；若把 briefSpec 拆掉，同提交删/改这条 |
| 3451 briefSpec 无产物（3451–3457） | `briefSpec(null)` 的 JSON 含 `'需要注意'`、`'今天还没有梳理过'`、`!'TODOLIST.md:'` | 绿 | 低 | 同上；**标题仍是「需要注意」四个字**（3348 也依赖它） |
| 3399 briefOf（3399–3412）、3428 briefOf 白名单（3428–3449） | 纯函数：`basis.kind/text`、`digestStats`、半条 attention/warning 丢弃 | 绿 | 低 | 若给 `briefOf` 加 `userInsight` 合并字段，**不要动这两条**，另写新函数（它被四处共用） |

**48 小时分拣 & `/status` 合并的具体坑**：

- `stubToday`（1232–1239）对**所有 URL** 返回同一份 today 回包 → `fetchAssistantStatus` 会拿到 `{ok:true,date,cards,...}`，没有 `status.userInsight` → 必须走 `?.` 容错，否则 944/975/1005/… 全挂。
- `stubTraceApi`（2682–2700）只给 `/dsh-daily/api/today` 兜底，`/dsh-daily/api/status` 会 404 → `requestJson` 返回 `null` → insight 空数组，不能把 Today 拖成 failed；2945 那条用例整页挂载时会走到。
- 现成 fixture 的 attention 项（3331–3338）**没有 `due` 字段**：按 `due` 分拣时「无 due」的项必须留在「需要注意」（不能因为分不出 48h 就丢掉），否则 3350–3354 全红。
- 「今天值得看」若把 digest 和 insight 混排，注意 3355/3356 的计数：`insight` 项用 `.dl-insight`（新类，无断言，安全），digest 用 `link/text`，都别借 `card`。
- 「问 Diva」：**复用 `deliverUiPick`**（client.js `onAsk: (text) => deliverUiPick(text)`），不要 `setUiPickSink` 第二次注册——它是单槽（1381–1387 专门测了「没有接收端时安静丢弃」）。1348–1370 断言输入框 `dl-input dl-input--area` 的 `value` 与「不自动发送」，只要走同一条链路就继续绿。

### 2.5 ⑤ 工作条件勾选 / 任务表格化 + 行内动作 / 追溯改 dialog / 悄悄话三区 + 两步忽略

四件事分开算，风险差别很大：**追溯 dialog 与两步忽略是「必须同提交改测试」**，任务是「保类名就能少改」，工作页是最稳的。

#### 5a. 工作页：目标详情 / 成功条件勾选

| 受影响 test（行号） | 会被打穿的点 | 现状 | 风险 | 最小改法 |
| --- | --- | --- | --- | --- |
| 2075 详情（2075–2090） | 2082 `'成功条件（2 条）'`；2083 `deepEqual(byClass(detail,'dl-goal-criterion').map(textOf), [...])`；2084 `'dl-goal-progress-row'` 计 2；2087 `'dl-goal-schedule-row'` 计 1；2089 最近运行 | 绿 | 中 | 三个类名全等保留；条件行不要加第二个 token |
| 2092 完成闸门（2092–2123） | 2098/2107 无「完成」键；2099 `'还差 2 条才能完成'`；2100 `'「每周五出一份评审摘要」'`；**2102–2103 `detail.filter(n => n.props?.type === 'checkbox')` 计 2**；2106 `'还差 1 条'`；2112–2113 完成键；2117–2122 POST body `{action:'complete',id,expectedVersion,satisfied:[...]}` | 绿 | **高** | 条件仍是**真 `<input type="checkbox">`**（数量=条数）；`check()`（2007–2011）**不带事件**，onChange 不能读 `e.target`；顺序须与 `successCriteria` 一致（2109 取 `[1]`） |
| 2125 动作矩阵（2125–2175） | 2131 `deepEqual(goalActions(detail).map(textOf), ['推进','暂停'])`；2138/2151/2156/2170 都靠点文本 `'← 目标'` 返回；2142 `['恢复']`；2155 0；2160 `['恢复']`；2161 `'卡住的原因：等旧盘接上'`；2174 `'上次卡住的原因：等旧盘接上'` | 绿 | 高 | `.dl-goal-action` 类（按 token 匹配，可加别的类）+ 这四个文案别改；返回键文本必须**恰好**是 `← 目标` |
| 2177 动作被拒（2177–2187） | 2185 `'操作没成功（version_conflict）：版本对不上，重读一次'` | 绿 | 中 | 错误句式保留（悄悄话/任务用的是同一句式的变体） |
| 2189 推进（2189–2213） | 2195 `'推进'`；2198 `'记下'`；2201 `'写一句这次推进了什么'`；2205 `input` 且 `props.type === 'text'`；2210–2212 body | 绿 | 中 | 说明输入框保持 `type:'text'`、按钮文案不变 |
| 2262 互跳（2262–2285） | 2271 `find(n => textOf(n) === '打开任务页')`；2278 `data-active==='true'`；2280–2282 行 `dl-sched-item` + `dl-focus` 同时出现且只有 1 条；2284 文本 | 绿 | 中 | 详情里那个链接**文本要恰好是「打开任务页」**；聚焦行两个类都在（测试用 split，可加别的类） |
| 2287 互跳回来（2287–2308） | 2296 `flattenTree(row).find(n => textOf(n) === 'goal_review')`；2305 `byClass(nodes,'dl-goal-detail').length, 1`；2306 `'成功条件（2 条）'` | 绿 | 高 | 关联目标要渲染成**独立可点元素、文本恰好是 `goal_review`**；别把它并进 `'关联目标：goal_review'` 的整段 span（`textOf` 就不等于 id 了）。若工作详情也改 dialog，`dl-goal-detail` 仍须计数 1 |

#### 5b. 任务页：表格化 + 行内动作

| 受影响 test（行号） | 会被打穿的点 | 现状 | 风险 | 最小改法 |
| --- | --- | --- | --- | --- |
| 1700 三态（1700–1734） | 1706 `'dl-sched-list'` 计 0（读取中）；1713 `'宿主没有响应'`；1714 `'unreachable'`；1716 `'重试'`；1729 `'还没有任何安排'`；1731 list 计 0 | 绿 | 中 | AssistFrame 的三态不要换；空/失败都要没有列表节点 |
| 1736 行内容（1736–1752） | **1741 `scheduleItems(nodes).length, 6`，而 `scheduleItems = byClass(nodes,'dl-sched-item')`（1694 行）**；1744 时区；1745 `'关联目标：goal_review'`；1749 `'调度实现：memory'`；1750 `'dl-sched-list'` 计 1 | 绿 | **高** | 表格行的 `className` **必须恰好**是 `dl-sched-item`（只在聚焦时追加 ` dl-focus`，现在就是这么写的）；`ul.dl-sched-list` 若换 `table`，同提交改 1706/1731/1750 |
| 1754 动作矩阵（1754–1766） | 1759–1762 `deepEqual(labelsIn(...), ['改期','暂停','取消'] / ['恢复','取消'] / [])`；**1764 `flattenTree(row).some(n => n.props?.disabled !== undefined) === false`** | 绿 | 高 | 行内只渲染该状态允许的按钮（不能渲染成 disabled）；表格里**别给行内任何元素加 `disabled` 属性**（含排序控件） |
| 1768 暂停（1768–1781） | 1777 body；1778 state 重读计 2；1779 `'暂停已提交：把评审材料发给评委'` | 绿 | 中 | 动作仍 POST `/dsh-assistant/api/schedules` 后重读；提示句式保留 |
| 1783 失败（1783–1799） | 1794 code；1795 message；1796 `'操作没成功'`；1797 `!'暂停已提交'` | 绿 | 中 | 错误落在行内；失败时**不能**同时出成功句（1797） |
| 1801 改期（1801–1828） | 1808 `input` + `props.type === 'datetime-local'`；1810 `localInputValue(...)`；1813 `find(n => textOf(n) === '确定')`；1816–1826 upsert body（含 goalId、不带 adapter） | 绿 | **高** | 表格行内展开表单时仍要有这个 input 与**唯一**的「确定」；`localInputValue` 初值逻辑别改 |
| 1830 时间不完整（1830–1844） | 1841 `postOf(asked), undefined`；1842 `'时间没填完整'` | 绿 | 中 | 校验失败不发 POST、错误落行 |
| 2601、2627 state 优先（2601–2645） | 2639 `'已错过'`；2640 `!'已到期'`；2641 `'已到期，等待投递'` | 绿 | 低 | 状态词与 wording 不动 |
| 1416 演示任务退场（1416–1432） | 1429 `'dl-g-seg-opt'` 0；1430 `'dl-g-card'` 0；1431 `'正在读取'` | 绿 | 中 | 这条**靠时序**：点页签后只重绘一次、不 `await settle`，所以 TasksView 首帧必须还是 loading。若表格化让首帧同步出数据（比如先渲染表头行），1431 会红 |

#### 5c. 追溯：整页覆盖层 → dialog

| 受影响 test（行号） | 会被打穿的点 | 现状 | 风险 | 最小改法 |
| --- | --- | --- | --- | --- |
| **2945 压在页签里（2945–2975）** | 2955 `'dl-tab')` 计 4；2963 `byClass(nodes,'dl-ctx-page')[0]`；**2964 `page.props['data-hidden'], 'true', '打开追溯时把页藏起来'`**；2965 `'上游：这条是怎么来的'`；**2968 `click(withClass(nodes,'dl-assist-back')[0])`**；2972 `data-hidden, 'false'`；2973 `!textOf(nodes).includes('上游：这条是怎么来的')`；2974 tabs 4 | 绿 | **高（必须同提交改）** | 三选一：① 保留 `dl-ctx-page` + `data-hidden` 外壳（最省事，dialog 只换里层）；② 断言改成 `<dialog open>`/`role=dialog` + 关闭按钮；③ 保留 `dl-assist-back` 作为关闭按钮的类。**注意 Dialog 子节点无条件渲染**（client.js `Dialog` 直接 `createElement('dialog', {open})`，假树里 children 永远在），所以「关掉后文本消失」必须靠**条件挂载**（`trace === null ? null : h(TracePanel…)`）实现 |
| 2720–2745（三态） | 2725 `'正在读取…'`（`dl-sched-state` 文本全等）；2734 code；2744 `'degraded'` | 绿 | 中 | 面板继续用 `AssistFrame` 或复制它的 `dl-sched-state`/`data-tone` 契约（十余处断言依赖，如 2017、2049、2418、2725、2743） |
| 2747–2840（内容/降级/重试） | 2756 URL；2757–2765 文案；2766 `'dl-trace-degraded'` 0；2778–2784；2795–2796；2814–2818；2830 `'dl-trace-retry'` 计 1；2836 请求头 `x-orchestrator-request`；2837 成功句；2838 trace 重读 ≥2 | 绿 | 中 | 只换外壳、不换内部类名与文案；`withClass` 按 token，加类安全 |
| 2891 三入口（2891–2943） | 2906 `'dl-sched-trace'` 计 6；2908 `{type:'schedule'}`；2924 `'dl-goal-trace'`；2926 `{type:'goal'}`；2940 `'dl-whisper-trace'` 计 5；2942 `{type:'whisper'}` | 绿 | 中 | 三个 Trace 入口类名与回调契约（`onOpenTrace({type,id})`）不变；表格化后仍每条一行入口 |

#### 5d. 悄悄话：三区 + 两步忽略

| 受影响 test（行号） | 会被打穿的点 | 现状 | 风险 | 最小改法 |
| --- | --- | --- | --- | --- |
| 2441 每条内容（2441–2463） | 2445 `whisperItems(nodes).length, 5`（`dl-whisper-item`）；2448 `'发现'`；2449 `'新的'`；2451 `'提出：'`；2455 `'受阻'`；2456 `'受阻原因：Gmail 还没连接：缺授权'`；2459 `'已接受'`；2460 `'工单：tkt_9'`；2461 `'这条没有依据'`；2462 `'已忽略'` | 绿 | **高（若分区默认折叠/隐藏已处理）** | 三区（她注意到的 / 她按什么写 / 最近处理）里**每条仍要渲染成 `dl-whisper-item`**，已接受/已忽略不能默认收进折叠区；否则 2445/2459/2462/2545/2546 一起红 |
| 2465 依据折叠（2465–2490） | 2470 默认 0 行；2474 `'查看依据（2 条）'`；2480 2 行；2481 `'Gmail'`；2482 `'msg_18f2c9'`；2483 `'「麻烦周三前确认评审时间」'`；2488 再点收起 | 绿 | 低 | 类名 `dl-whisper-evidence-row` / `dl-whisper-evidence-toggle` 与文案不动即可 |
| 2491 接受幂等（2491–2511） | 2500 body `{action:'accept',id:'whisper_mail',idempotencyKey:'whisper_mail@v3'}`；2501 `'已接受，派出的工单：tkt_9'`；2509 第二次同键 | 绿 | 低 | 幂等键逻辑不碰 |
| 2512 duplicate（2512–2521） | 2519 `'已经派过同一张工单：tkt_9'`；2520 `!'已接受，派出的工单'` | 绿 | 低 | 文案保留 |
| **2523 两步忽略（2523–2543）** | 2528 `find(textOf === '忽略一次')`；2531–2533 body `{action:'ignore',…,scope:'once'}`；2534 `'已忽略这一条'`；2536 `find(textOf === '永久忽略')`；2539–2541 `scope:'always'`；2542 `'已永久忽略'` | 绿 | **高（必须同提交改）** | 两步化后：第一步按钮文案/第二次确认按钮文案、body 最终仍是 `scope:'once'|'always'`；把 2528/2536 的定位改成两步（先点「忽略」再点「这一次/以后都别推」），2534/2542 的提示句保留 |
| **2545 受阻只给忽略（2545–2553）** | 2550 `deepEqual(blocked, ['忽略一次','永久忽略'], '受阻只给忽略')`；2551 `deepEqual(whisperButtons(周报模板), [], '已接受没有动作')`；2552 `…晚上别排会议…, []` | 绿 | **高** | 若第一步改成一个「忽略」按钮，2550 的数组要跟着变；2551/2552 要求已决条目**一个 `.dl-whisper-action` 都不渲染** |
| 2555 动作被拒（2555–2565） | 2562 `'操作没成功（unavailable）：宿主没接上'`；2563 `!'已接受，派出的工单'` | 绿 | 中 | 错误落条目内 |

### 2.6 ⑥ 新增 ⌘K 面板 + ≤680 单栏分段器

**结论：测试里**没有任何**对 ⌘K、`matchMedia`、`dl-pane-*`、`data-pane` 的断言，所以「加」本身不会红；风险全部来自**新代码触碰假宿主缺失的 API**，以及新面板把文本泄漏进 `whole()`。**

| 受影响 test（行号） | 会被打穿的点 | 现状 | 风险 | 最小改法 |
| --- | --- | --- | --- | --- |
| **整个文件（117 条）** | 假 `window`（19–30）只有 `__ModuleLoader__` / `localStorage`，**没有 `addEventListener`、`matchMedia`、`ResizeObserver`**；假 `document`（31）只有 `head.appendChild` / `createElement`，没有 `addEventListener`（1316 那条用例临时补了 `querySelector`） | 绿 | **极高（一崩全崩）** | ⌘K 监听必须写成 `if (typeof document !== 'undefined' && typeof document.addEventListener === 'function')`；同理 `window.matchMedia`、`ResizeObserver`；`useEffect` 里不要无条件 `document.querySelector`（现成的 `TasksView` 就做了这类守卫，照抄） |
| 387 整页两栏（387–394） | 389 `byClass(nodes,'dl-app')[0]`；390 `'dl-chat'`；391 `'dl-ctx'`；392 `'dl-tab'` 计 4；393 `deepEqual(...map(textOf), ['Today','工作','任务','悄悄话'])` | 绿 | 中 | 分段器状态写**属性** `data-pane="chat|ctx"`（CSS 已就绪），**不要**给 `dl-app` 加类名 token；页签仍是 4 个、文案不变 |
| 2955 / 2974 | `'dl-tab'` 计 4 | 绿 | 中 | ⌘K 不要变成第 5 个页签 |
| 1455 / 1568 / 2262 / 2287 | `goto()`（2251–2260）/`byClass(nodes,'dl-tab').find(textOf === label)` 按**文本**找页签 | 绿 | 低 | 页签 label 别改 |
| 1275–1277、1398–1404 | 「已退场词」缺省断言（`示例数据`、`快速打开`、`身体信号`…） | 绿 | 低 | ⌘K 面板的空态/提示里别出现这些词 |
| 3348–3356 等 `whole()` 计数 | 若 ⌘K 用 `Dialog` 且**常驻挂载**，它的文本会进入每一棵假树 | 绿 | 中 | ⌘K 面板默认**不挂载**（`open ? createEl(Dialog…) : null`） |
| 940/680 断点 | 纯 CSS（client.js 有 `@media (max-width:940px)` / `(max-width:680px)`），测试不跑布局 | — | 低 | 单栏分段器不写 JS 监听也能工作；真要 JS 判断，走带守卫的 `matchMedia` |

**建议**：⌘K 第一版**只做「切页 + 打开追溯 + 触发一次梳理」**（这三件事在测试里都有稳定内部接口：`setTab`/`openTrace`/`scanNow`），别在第一版接入「跨页数据检索」——那需要新的数据依赖，会额外碰今天只发一次的请求（957）。

---

## 3. 可以不动就过的部分（改 UI 时不该变红）

### 3.1 完全与四页 DOM 无关（约 62 条，建议整段复用）

**注册与接线（5 条）：** 135、140、280、286、294（只断 `captured.id`、`inject`、注册数量/顺序/label/order；只要不新增槽位就绿）。

**左栏对话（11 条）：** 410、432、443、470、503、522、563、581、595、609、626。注意 410–430 里有 4 条「缺席」断言：`!all.includes('日常')`（422）、`!all.includes('主会话')`（423）、以及 424–429 的退场气泡表——**改 Today 页头时别把「日常」或「主会话」写进右栏**，否则这几条会替 Today 背锅。

**自由 HTML / dsh-ui 围栏（11 条，含 2 条当前跳过）：** 655、673（跳）、694、708、727、745、760、789、808、842、860、874。

**genui 渲染器（4 条）：** 886（table/chart/steps/timeline/code/link）、1507（限额）、1531（字段清洗）、1551（坏节点不连坐）。

**主题与卡片投递（6 条）：** 1303、1316、1322、1348、1372、1381。1348 依赖 `render()` 的完整页面（`dl-input dl-input--area`），只要左栏输入条不动就绿；它也是「问 Diva」最该复用的现成链路。

**纯函数（今天就能整段保留）：**

| 函数 | test（行号） |
| --- | --- |
| `dayHeading` | 1093 |
| `todaySpec` / `cardsOf` | 1103、1119、1161 |
| `briefOf` / `emptyDigestText` / `briefSpec` | 3399、3428、3451（`briefSpec` 若保留则 3414 也留） |
| `scheduleRowsOf` / `scheduleActionsOf` / `scheduleCommand` / `isoFromLocalInput` | 1846 |
| `scheduleStateOf` / `scheduleOverdueOf` | 2601 |
| `goalRowsOf` / `goalActionsOf` / `goalCommand` | 2215 |
| `whisperRowsOf` / `evidenceOf` / `idempotencyKeyOf` / `whisperActionsOf` / `whisperCommand` | 2566 |
| `traceOf` / `traceRefOf` / `traceRetryableOf` / `traceStateOf` / `traceMissingTextOf` / `traceDegradedOf` | 2857 |
| `foldThread` / `textBlocks` / `mainSessionId` / `splitUiFences` / `splitDshUiFences` / `parseSpecFence` / `validateSpec` / `renderSpec` / `uiDocument` / `uiThemeVars` / `uiPickText` | 626、655、727、745、760、886、1303、1316、1322、1348、1372、1507、1531、1551 |

**接口层（2 条，半条纯函数）：** 1887（`assistCall` 无宿主回 `no_host`）、2035 的 2036–2039 与 2052–2055（`goalRowsOf` 契约 + `fetchWorkState` failed 形状）。注意 2035 后半（2044 `'还没有目标'`、2050 `data-tone==='bad'` 里找 `'schedules'`）走的是 AssistFrame，改三态时会被波及。

**个人助手面板（11 条）：** 3086、3106、3127、3166、3188、3213、3226、3248、3272、3293、3308。唯一要留意的是 3231 `styles.length, 1`：**别把助手的 CSS 拆成两个 `<style>`**，也别给助手页根节点换 `.dl`。

### 3.2 这类断言「改字才红，改结构不红」（可放心重排）

`withClass`（9 处，如 2766、2784、2796、2818、2829、2850、2968）按类名 token 匹配，加类安全；`textOf(item)` + `includes`（任务行、悄悄话条目、目标行）对**内部顺序不敏感**；`data-tone` / `data-active` / `data-hidden` / `data-folded` 都是属性，不参与 `byClass`。

### 3.3 三处「共享设施」，改任何一页都要先看

1. **`AssistFrame` 的三态契约**：`.dl-sched-state` + `data-tone`（bad/empty）+ `'正在读取…'`（**注意是全等文本，带省略号**，2017/2418/2725 三处 `textOf(...) === '正在读取…'`）。四个页面的失败/空态断言都挂在这上面。
2. **`stub*` 系列只挂它认识的 URL**：`stubScheduleApi`（1655–1670）/`stubWorkApi`（1961–1976）/`stubWhisperApi`（2368–2383）/`stubTraceApi`（2682–2700）对未知 URL 返回 404。给对应页加新请求时，要么在 stub 里补一条，要么保证新请求允许 404。
3. **`INTERNALS` 字符串与 `ANCHOR`**（125–127 行）：
   ```js
   // 125 行：源码里逐字找这一句
   const ANCHOR = "return { apply, inject, name: 'dsh-daily' };";
   // 126 行：替换成带 internals 的导出（一长串名字）
   ```
   新写的纯函数/纯组件（`FoldSec`、`fetchToday`、`shiftDay`、`attentionSplit`、`digestNodes`、`Dialog`、`Segmented`…）要写单元测试，就**加进第 126 行那串名字**；`fetchToday` 目前**不在**里面（所以现在无法直接断它的返回形状）。**绝对不要动 125 行那句的字符**——改了之后 `patched = source`，`mod.internals` 变成 `undefined`，第一次 `mod.internals.xxx` 就抛，117 条一起红且报错看不出根因。

### 3.4 假 React / 假宿主的能力边界（新代码别越界）

| 能力 | 有没有 | 越界后果 |
| --- | --- | --- |
| `useState / useCallback / useMemo / useRef / useEffect / useSyncExternalStore` | 有（84–116） | — |
| `useState(() => …)` 惰性初始化 | **没有**（89 行原样存函数） | 状态变成函数：折叠恒真、日期失真；04:44 实测连锁红 6 条（现已改回非惰性） |
| `useLayoutEffect / useId / useReducer / memo / Fragment / forwardRef` | 没有 | `undefined is not a function` |
| `document.addEventListener` / `window.addEventListener` / `matchMedia` / `ResizeObserver` | 没有 | effect 里抛错，整条用例炸（可能整个文件） |
| `ref.current` 真被挂上 DOM 节点 | 没有（`useRef` 只给 `{current: initial}`） | `Dialog` 的 `showModal`/焦点归位在测试里永不执行；断言不能依赖它 |
| onClick/onChange 收到事件对象 | **不会**（381–385、2007–2011） | handler 里 `e.target.value` 立刻抛 |

---

## 4. 建议的改测试顺序

### 4.1 仍必须与代码同一提交（否则主分支必红、且红得看不出因果）

| 批次 | 代码改动 | 同提交要改的测试（行号） | 为什么不能拆 |
| --- | --- | --- | --- |
| **T1** | 追溯改 dialog | 2945（2955–2974） | 只要 Dialog 常驻挂载，2973 立刻红且所有 `whole()` 断言开始泄漏文本；反过来只改测试会让 2963/2972 失去意义 |
| **T2** | 悄悄话两步忽略 | 2523（2528–2542）、2545（2550） | 按钮个数与 scope 请求体是同一件事，拆开改必然有一次红 |
| **T3** | 任务表格化（仅当换容器/加类名） | 1694/1741/1750（`dl-sched-item`/`dl-sched-list`）、1808/1813（表单与「确定」） | 保类名 = 不用改；换 `<table>` = 这几处必须同改 |
| **T4** | 任何 `byClass` 目标的类名 token 变更 | §1.3-a 的 3 组（392/1407/420 及其 13/6/4 个落点） | 全等匹配，加一个 token 就归零 |
| **T5** | 若再写惰性 `useState` | 86–94（工具函数本身） | 04:44 那轮 11 红里有 6 条是这个原因，别重犯 |

### 4.2 可以晚一轮（不影响先跑通）

- **964、991–999**：只有当你把「按天分区」从 `divider` 换成自定义分区头时才要动；否则 `todaySpec` 纯函数与渲染断言都留。
- **3355/3356**：只有当新分区借用了 `divider`/`card` 才要动（改成 `dl-sec` 的话不用动）。
- **3414 / 3451**：`briefSpec` 若保留就留着；若决定退休 `briefSpec`（新 UI 直接用分区组件），这两条同批删掉，别留成永远红。
- **1416/1434** 之后的新用例（折叠持久化、⌘K、48h 分拣、两步忽略的取消路径）：**只加不改**。

### 4.3 建议的验收节奏

```powershell
# 1) 每批只跑本文件，记录「pass/fail/skipped」三元组，别只看 exit code
node --test tests/daily-client.test.mjs
# 2) 单条定位（改哪条就像下面这样单跑，别靠整页猜）
node --test --test-name-pattern="读盘途中" tests/daily-client.test.mjs
```
- 目标基线：**113 pass + 4 skip + 0 fail**（`FREE_HTML_UI=false`）；若开关回 `true`，673/1241/1263/1286 会跑、694/944 会跳，验收要写清开关状态。
- 当前就是这条基线（04:5x 实测）；**改完任何一处再跑，红了要能说出是 §2 哪一行被违反**，而不是「大概是样式问题」。

### 4.4 「只加不改」的新测试最少清单

1. `FoldSec`：默认展开、点一次收起、`localStorage` 里键名正确、刷新后保持（用 `reset()` + `stored` 断言）。
2. `fetchToday`：三种返回形状（`{data,error}`），failed 不覆盖已有 `data`。
3. `attentionSplit`（按 `due` 分 48h）：无 `due`、坏 `due`、正好 48h 边界。
4. `digest + userInsight` 合并：`/status` 404、`userInsight.items` 非数组、空数组。
5. 两步忽略：第一次只展开确认、第二次才 POST，`scope` 正确；取消不 POST。
6. ⌘K：`document.addEventListener` 不存在时不抛；打开/关闭不新增 `dl-tab`。

---

## 5. 未确认 / 本文没覆盖

1. **`tests/daily-client.test.mjs` 正在被同步修改**：本文以 04:50、`sha 2C2D4A78` 为准（3458 行）；写这份地图的十几分钟里它从 3444 涨到 3458，行号整体平移了 5～14 行。**引用前用 sha 核对一次**；对不上就按测试名 grep。
2. **`client.js` 行号不可靠**：写作期间一直在被编辑，本文只按符号引用。需要「当前实现 vs 断言」的逐行对照，应在代码冻结后另做一次。
3. **宿主侧 48h 窗口**（`job.js` 的 schedules 源 24h→48h、`sources.js` 到期判定）不在本文件覆盖，相关断言在 `tests/daily-sources.test.mjs` / `tests/daily-today.test.mjs`，需另做一张地图。
4. **真浏览器行为**：本文件是假 React、不跑 CSS/布局/真实滚动，`@media (max-width:680px)`、`.dl-dialog` 的 `::backdrop`、`showModal`、焦点归位都无法在这里验证；须在 `npm run stop && npm start` 后人工/截图验。
5. **两条互相矛盾的跳过用例**：1286（安静空态）与 1073（`dl-failed` + 重试）对「宿主连不上」给了两种期待，只是 1286 现在被 `uiOn=false` 跳着；`FREE_HTML_UI` 一旦翻转，必须先统一语义再放开。
6. **未核到的图像/性能类断言**：本文件不断言渲染耗时、不跑截图比对；「好看不好看」这类问题这里查不出来。
