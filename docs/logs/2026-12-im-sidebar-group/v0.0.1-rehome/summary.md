# v0.0.1 把第三方 `IM机器人` 挪进「VIVY工具」：按图标类认行、搬到工具块尾部、再写声明

> **同日被 `v0.0.2-placement` 取代，两者都没上过真机。** 本版解决的是「IM 归哪一组」；
> 主人 18:38 追加了「新行不许野在底部」，而本版依赖的「位置边界」判据正是野行的来源，
> 于是判据与放置一起重做。留着这篇只作决策记录，代码以 v0.0.2 为准。

- 状态：已交付（实现 + 侧栏门禁 28/28 + 两条反向验证）；**待主人外部终端重启 + Ctrl+F5**
- 范围：`plugins/dsh-vivy-studio/sidebar-core.js`、`plugins/dsh-vivy-studio/README.md`、`tests/vivy-sidebar-core.test.mjs`
- 验证：`vivy-sidebar-core` **28/28**（+2 例）；`vivy-module-standard` **10/10**；`node --check` 两文件 0；两条反向验证按预期变红后恢复（见 `verification.md`）
- 未验证：3082 真机位置与收组、窄栏卡片排序、英文/俄文界面下的真机标签
- 下一步：主人在**外部终端** `npm run restart` → Ctrl+F5 → 按 `acceptance.md` A1–A5 验收
- 回滚：`git -C plugins/dsh-vivy-studio checkout -- sidebar-core.js README.md` + `git checkout -- tests/vivy-sidebar-core.test.mjs`；本条是纯增量（一个常量、一个函数、一行调用），回退不影响既有的声明 / 白名单 / 位置边界三层判据

## 需求

主人 17:56：「你帮我移动到VIVY工具分组吧」——指上游 `@xmanrui/dsh-im` 自带的左栏行 `IM机器人`（面板 id `xmanrui-dsh-im`）。上游把这一行注册在 `sidebar.panellist`，`order: 10`、`label: 'IM机器人'`（`third-party/dsh-im/plugin-src/client/plugin-page.js:65-70`）；标签随界面语言变（`i18n.js:158` → `IM bots`，另有俄语包）。

## 根因：`order` 落在心核区间，而块是「连续后缀」

`sidebar-core.js` 的判据顺序是「声明 → 结构 → 标签白名单 → 位置边界」。前三层里，这一行：
- 没有 `data-vivy-group` 声明（上游不知道我们有分组，它也不能知道）；
- 标签 `IM机器人` 不在 `TOOL` 白名单里（也不该在：见下）；
- 位置由上游的 `order: 10` 决定 —— 心核区间（10–16），它排在 `自动化任务` 之后、`记忆卡片`（12）之前。

第四层「位置边界」是 `boundary = base.indexOf("tools")`：**从第一个工具成员往下，所有行都算工具**。所以「把它按标签标成 tools、位置不动」不是把它挪进工具，而是把工具块起点提到列表第 4 行 —— `记忆卡片`、`记忆宫殿`、`人格`、`进化`、`我看到了` 会一起被吞进工具。反过来说，只搬位置不写声明，它落在工具块里也能被位置规则收进去；但一旦这个装里**没有别的工具**（没有边界），它就退回心核了。

## 形状：`MARKS` + `rehome()`

```js
const MARKS = [["dim-sidebarIcon", "tools"]]
const rehome = (nav, rows) => { /* 命中图标类 → 先搬到成员列表末尾（`更多` 之前）→ 再写 data-vivy-group */ }
```

- `sync()` 开头先 `rehome`，返回「有没有搬」；搬过就重读一次行列表，再交给既有的三层判据与块规则。位置一旦到了工具块内，`baseGroupOf`（读到我们写的声明）与位置边界给出的答案一致，后面一行都不用改。
- 认**图标类**不认标签：标签会本地化（中 / 英 / 俄三套），`dim-sidebarIcon` 不会（`lib/client.js` 里随包发布，`plugin-page.js` 的 `ImSidebarIcon`）。
- 幂等由「下一个兄弟是不是 `更多`」守住 —— 和头部、常驻行两处迁移用的是同一条理由：已经就位的节点再 insert 一次仍会留下 remove+insert 记录，nav 观察者会响应自己的编辑。
- 插件将来改了图标类：表失效 → 这一行退回心核（它 `order` 本来就在那儿）→ **归错组，但块不会裂**。

## 影响面

- **用户可见**：左栏 `IM机器人` 从「VIVY心核」移到「VIVY工具」末尾（`MSP` 之后、`更多` 之前）；窄栏文件夹卡片里同样排在工具末尾。
- **数据 / 配置 / 依赖**：无。没有新的接口、没有新的存储；未动 `third-party/dsh-im`（submodule 保持干净）。
- **重启要求**：**有**。`plugins/dsh-vivy-studio/index.js:48` 在插件加载时 `readFileSync('sidebar-core.js')` 并注入 index —— 内存里是旧内容，Ctrl+F5 拿不到新脚本，必须重启宿主。

## 为什么不去改 dsh-im 的 order（备选方案的取舍）

更「干净」的做法是把 `plugin-src/client/plugin-page.js` 的 `order: 10` 改成 19，重建 `lib/client.js`。没选它：
1. `third-party/pins.json` 记的就是「pin 在上游发布点 `c4b1aa1`（v5.12.0），fork 无自有提交」——改一行就作废这条锚，还得把「本条 tag 是上游发布点」的解释改成「fork 补丁」；
2. AGENTS §1 对第三方的落点写着「不要把构建产物 `lib/` 提交进子模块」，而 dsh-im 的客户端是 1.9 MB 的 esbuild 产物；
3. 每次跟上游升级都要重打这个补丁，而我们的接入层本来就是给第三方面板套分组的地方。

「移动一行 React 渲染的节点」不是新机制：常驻行迁移（`nav.insertBefore(row, first)`）已经在生产里跑了两个版本。
