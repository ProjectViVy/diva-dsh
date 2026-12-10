# VIVY 模块开发规范（UI 排版 SOP + 侧栏分组）：调研与拍板清单

- 日期：2026-12-03（Asia/Shanghai）
- 类型：只读调研，**未改任何代码/配置**；本文只给结论、证据与待拍板项
- 触发：主人「在仓库里加一个开发规范，指导如何开发 vivy 的模块」＋两条标准——① 参考记忆卡片/记忆宫殿/人格的排版，形成标准化前端 SOP（「现在的 MSP 就是乱的」）；② 侧栏怎么设计、怎么分组全部区分好，给示例，「不能再由模型自己写」
- 证据口径：仓库源码 + 本机运行中的面板（3082）+ 三个只读子代理的盘点；每条结论标证据路径，推断与未核实单列

## 0. 结论

**能做，而且不需要发明新东西——三份参考面板已经把答案抄了 8 遍。**

1. **UI 侧**：`memory` / `dsh-mempalace` / `dsh-laputa` 三个面板是**同一套骨架的三份复制**：同一容器、同一页面头（kicker / h1 19px / sub）、同一标签页、同一张卡片、同一字号阶梯，只换了类名前缀。同一套 token 映射块至少被 **8 个插件**复制（asr、capability-hub、dsh-evolution、dsh-laputa、dsh-mempalace、dsh-vivy-tone、memory、voice）。所以「SOP」不是新约定，而是**把既成事实写下来并配一个脚手架 + 一条门禁**。MSP 是唯一完全没进这套骨架的面板（纯 inline style、无页面头、无标签页、不限宽、分区套卡片双层盒子）。
2. **侧栏侧**：分组是运行时 DOM 增强，判据是「标签白名单 + 插件 order + 注册顺序」三件互相独立的事，**只要 order 与标签打架就会出现今天 MSP 那种故障**。更麻烦的是：`KEEP`/`TOOL` 只写 zh/en，而 shell 提供 8 种界面语言、`dsh-context` 自带 8 种标签翻译 → **同一类 bug 在非中英界面下原样存在，还没修**。
3. **「不能再由模型自己写」的落点有三个，价格递增**：① 技能化 SOP（`skills/vivy-module-dev`，让模型照抄骨架）+ 脚手架；② 侧栏判据从「标签」升级为「声明 + 位置边界」（结构上不可能再出现孤行）；③ 门禁测试（仓内插件漏登记就红）。**建议三条一起上，但 ② 必须先做**，因为它是唯一能保证「随便装个第三方面板也不会破」的一层。
4. **MSP 本体要不要按 SOP 重写，需要主人拍板**（它现在是 npm 第三方包，改不了 UI；要么收编成子模块重写，要么只保证侧栏归组）。

推荐落地顺序：**侧栏判据升级（低成本、止血） → 规范文档 + 脚手架 → 门禁 → MSP 视拍板决定**。

## 1. 调查口径与限制

- 「模块」= 在 `main` 槽位注册一个整页面板、并在 `sidebar.panellist` 注册左栏入口的本仓插件（`plugins/*`）。`third-party/`、`user-plugins/`、npm 第三方（`dsh-msp`、`dsh-context`）**不在强制范围**，但侧栏归组必须对它们成立。
- 「UI 标准」只约束**结构与规格**（骨架、字号、间距、控件高度、三态、token 来源），不约束内容与业务布局。
- 未核实项：非中英界面下的分组故障（语言是 Host 级用户设置，改它会动到主人的全局偏好，本轮没有实测，只做机制推断）；`verify-skin.mjs` 全量活体未跑；子代理对活体 occupant 的复查超时，但本会话 01:2x 已用 `cordis_inspect_query` client `Slots.listSubTree` 拿到实表（见 §2.2），以此为准。
- 只读纪律：本轮只写 `docs/`、`docs/logs/`、`TODOLIST.md`。

## 2. 现状盘点

### 2.1 三份参考面板 = 一套骨架（可固化）

证据：`plugins/memory/src/client.js`（M）、`plugins/dsh-mempalace/src/client.js`（P）、`plugins/dsh-laputa/src/client.js`（L）；三个面板的真实像素见附录 A 截图。

| 项 | 三者共同的规格 | 证据 |
| --- | --- | --- |
| 容器 | `height:100%` + flex column + `overflow:hidden` + 13.5px/1.55 + 系统字体栈 | M:8、P:35、L:12 |
| 内容列 | `max-width:1060px;margin:0 auto`；滚动体 `padding:14px 20px 26px` + `scrollbar-gutter:stable` | M:34-35、P:68-69、L:35-36 |
| 页面头 | kicker 10.5/700 + h1 19/660 + sub 12/max 660，右侧状态点簇，底边 1px 渐变 | M:12-19、P:39-45、L:15-21 |
| 分页 | `role=tablist` + `role=tab`，激活态 `.on`（底边 2px 品牌色），roving tabIndex + 方向键 | M:28-33/403-408、P:62-67/1015-1026、L:30-34/481-494 |
| 卡片 | `padding:13px 15px 15px`、`radius 12`、`bg-layer-1`、`border-l2`、标题 14/660、说明 12 | M:36-40、P:70-74、L:37-39 |
| 控件 | 输入/下拉 31px 高、12.5px、radius 8、focus 3px 品牌光晕（不是 outline） | M:68-72、P:88-93 |
| 按钮 | 31px、12px、primary/danger/quiet 三变体 | M:73-81、P:94-102、L:50-56 |
| 三态 | 空态 dashed 居中；错误条 `role=alert`；**加载态无统一类**（三份各写各的） | M:99/700、P:121/1012、L:45/779 |
| token | 12 变量映射层（line/line-strong/brand/ok/warn/bad/fg/fg2/fg3/bg/bg1/bg2），值=`var(--dsw-*)`+fallback，三份逐字一致 | M:8、P:35、L:12 |
| 字号阶梯 | 19 / 14 / 13.5 / 12.5 / 12 / 11.5 / 11 / 10.5 | 同上 |
| 断点 | 统一 `@media(max-width:760px)`：头纵向、按钮 30px | M:103、P:145、L:100 |

**已存在的事实标准**：`dsh-evolution` 也复用了同一容器与 `h1{19px/660}`（`plugins/dsh-evolution/src/client.js:61,69`）。即这套骨架已被复制 **8 次**，只是从未成文。

**各写各的部分（SOP 必须拍板或明确允许差异）**：类名前缀（`mp-`/`mz-`/`lp-`…）、tab 是否横向滚动、卡片标题右侧能否放动作、按钮高度（31px vs padding 撑高）、空态样式（dashed 框 vs 纯文本）、toast 位置（顶部 fixed vs 底部胶囊）。

### 2.2 MSP 的偏差（「乱」的具体定义）

证据：`.workspace/dsh-msp-recovery/dsh-msp/lib/client.js`（X，npm 0.5.0 的恢复版）+ 本机面板截图（附录 A）。

1. 样式载体不是 CSS，是 JS 对象直接进 `style`（X:54、73-115）→ 皮肤、主题、宿主都无法覆盖，也抓不到类名做门禁。
2. 没有页面头：只有一行 `S.header` + 16/600 标题，缺 kicker、缺 19px h1、缺右侧状态/动作区、缺底边（X:79-81、566-571）。
3. 没有标签页：整页长滚动 6 个 section（X:514-703），全文件无 `tablist`。
4. 容器不限宽、不是 flex 骨架：`overflowY:auto` + `padding:18px 22px 40px`（X:75）→ 页面头跟着内容滚走。
5. 分区套卡片双层盒子：`section` 用 `bg-layer-2`、内层 `card` 用 `bg-layer-3`（X:85、97-101）；参考面板只有一层卡片。
6. 标题阶梯缺档：只有 16/13/12/11，无 19/14/13.5/11.5；分区标题 12px 灰 + 字距（X:87）。
7. 控件无统一规格：两套输入样式（X:251-253、295-298），全文件 `focus/outline` 命中 0 次。
8. 三态各写各的：加载=裸文案、空态=「（空）」、错误=红边 section（X:524、697、513-521）。
9. 状态点自造：8px 纯色块，无文字无外环（X:103-106）。
10. token 前缀没落进容器（`V` 在模块作用域），强调色用 `--dsw-alias-state-business-primary`，与三面板统一的 `brand-primary` 不同源。

### 2.3 侧栏分组：判据与真实注册表

判据（`plugins/dsh-vivy-studio/sidebar-core.js`）：

- `KEEP`(66) 常驻行：`插件/自动化任务/日常/更多`，**靠可访问名匹配**；
- `TAIL`(69)：`更多` 不参与搬移；
- `TOOL`(92) 工具白名单，其余非常驻行归心核；
- 脚本**读不到 order**，只能看 React 排好的行位置（`ui-sidebar/index.ts:57-62` 按 order 升序，同值按注册顺序）。

一行要「正确归位」需同时满足：标签命中且每种界面语言都命中、**所有心核成员 order < 所有工具成员 order**、order 撞车时靠注册顺序、行是 nav 直接子节点且已固定。

线上真实注册表（本会话 01:2x 用 `cordis_inspect_query` client `Slots.listSubTree` root=`sidebar.panellist` 取得，与源码核对一致）：

| registrant | id | order | 标签 | 归组 |
| --- | --- | --- | --- | --- |
| dsh-daily | daily | -5 | 日常 | 常驻 |
| ui-plugin-manager | plugins | 0 | 插件（t） | 常驻（不可取消固定） |
| surfcore 适配器 | surfcore | 10 | SurfCore | 心核 |
| dsh-superagent | dsh-superagent | 10 | Superagent（t） | 心核 |
| ui-schedule | schedules | 10 | 自动化任务（t） | 常驻 |
| memory | memory | 12 | 记忆卡片 | 心核 |
| dsh-mempalace | mempalace | 13 | 记忆宫殿 | 心核 |
| dsh-laputa | laputa | 14 | 人格 | 心核 |
| dsh-evolution | evolution | 15 | 进化 | 心核 |
| dsh-see-now | see-now | 16 | 我看到了 | 心核 |
| dsh-daily | assistant | 17 | 个人助手 | 工具 |
| dsh-connectors | connectors | 18 | 技能与连接器（t） | 工具 |
| dsh-context | dsh-context | 20 | 上下文洞察（t，8 语言） | 工具（仅 zh/en 命中） |
| dsh-msp | dsh-msp | 40 | MSP | 工具（2026-12-03 补） |

**失败面（触发条件 → 用户所见）**：

| # | 触发 | 现象 | 状态 |
| --- | --- | --- | --- |
| 1 | 第三方面板 order 排在工具之后（如 MSP 40） | 收工具留孤行；收心核它连带消失 | 今天已修（把它加进白名单） |
| 2 | **界面语言非 zh/en**：`上下文洞察`→8 种译名，`插件`→Complementos、`更多`→その他/Más | 同一类故障：工具行被判心核、`更多`/`插件` 被折进组 | **未修，机制确定、未实测**（语言是 Host 级偏好，改它会影响主人全局设置） |
| 3 | 新工具 order 低于某个心核成员 | 两组行交错，收一组时表头下留着另一组行 | 未修 |
| 4 | 取消固定唯一成员后重装/重固定 | 整组默认收起（`localStorage` 保留），像「面板不见了」 | 既有行为 |
| 5 | 上游 DOM 变更（0.2.2 把裸按钮包成 `panelEntry`） | 一行都收不到 → 分组静默消失 | 已修过一次（v0.0.3） |
| 6 | 重复标签 / 标签撞白名单 | 无法区分归属 | 无防护 |
| 7 | 窄栏阈值 80px 与 shell 列宽变化 | 判错 rail，成员被 `display:none` 或反之 | 有校验，脆弱 |

### 2.4 现有规范与门禁（写下来的 vs 真正强制的）

- **没有** UI SOP、DESIGN.md、token 文档、插件 README 模板。唯一成文的 token/皮肤说明在 `plugins/dsh-vivy-studio/README.md`（112 个 `--dsw-*` 由皮肤定义，`check-tokens.mjs` 守覆盖）；唯一成文的侧栏规则在 `README.md` 的「按标签 / 按 order」一段（今天补的）。
- 真正强制的门禁：`tests/component-setup.test.mjs`（`package.json` 派生「必须登记」——现成范式）、`tests/vivy-sidebar-core.test.mjs`（21 例，jsdom 真跑脚本）、`tests/vivy-skin-css.test.mjs`（11 例，读 `theme.css` 文本）、`verify-skin.mjs`（活体 121 断言，不在 `npm test` 里）。
- **没有任何检查阻止「新面板没登记分组」**；也没有检查阻止「新面板不按骨架写」。
- `plugins/_shared` 是 **host 侧 Node 契约层**（fs/crypto），无 client 出口；各面板的 client 是**手写 `window.__ModuleLoader__` bundle，无 bundler** → 跨仓共享 JS 组件不现实（见 §3 候选 B/C）。

## 3. 候选方案

### 3.1 UI 侧

| 方案 | 怎么接 | 代价 | 风险 |
| --- | --- | --- | --- |
| **A 规范文档（SOP）** | `docs/design/` 一篇：骨架图 + 12 项规格表 + token 映射块 + 字号/间距阶梯 + 三态 + 反例 + checklist；`AGENTS.md` 只加一行链接 | 半天 | 无强制力，模型仍可能不读 |
| **B 皮肤注入全局骨架 CSS**（`.dv-card` 等） | `dsh-vivy-studio` 额外注入一份 panel-kit 样式，插件只写结构类名 | 1 天 | 皮肤被关/换皮肤时面板排版塌陷；把面板观感绑进皮肤 |
| **C 新 `dsh-ui-kit` 子模块** | 独立包导出 React 组件 | 2-3 天 | 手写 bundle 无 bundler，跨包 `require` 不在 ModuleLoader 白名单；必须每插件复制或引入全局注册表 |
| **D 脚手架 `scripts/new-panel.mjs`** | 生成 client 骨架（页面头/标签页/卡片/token 块/侧栏声明）+ 测试桩 | 0.5-1 天 | 骨架需随 SOP 演进维护 |
| **E 门禁测试** | 文本断言：注册了 `sidebar.panellist` 的仓内插件，其 client 必须含骨架标记（页面头/卡片/`tablist` 或显式「单页面板」标记） | 0.5 天 | 文本断言弱、可绕过；需豁免清单 |

**推荐：A + D + E**（B 否决：把产品观感绑进皮肤、第三方也不受益；C 否决：无 bundler，成本最高）。token 层不做运行时共享，**以「可整段复制的映射块」形式写进 SOP**——这是 8 个插件已经在做的事，规范只是把它固定下来。

**2026-12-03 拍板（D1）**：A 的载体定为**技能** `skills/vivy-module-dev/SKILL.md`（不进 `docs/design/`）。理由：技能 description 会进每个会话的能力目录，模型碰到「加面板 / 改面板 / 侧栏入口」时会被要求先读，而 docs 里的规范没人强制读。**数字与骨架只写在技能里**，本报告保留缘由、候选与反例，不复制执行面——两份文件各有各的职责。

### 3.2 侧栏侧

| 方案 | 怎么接 | 代价 | 第三方 |
| --- | --- | --- | --- |
| **A 只把白名单整理成表** | `GROUP_BY_LABEL` 表 + 注释成规范 | 30 行 | 需每次手动加名字 |
| **B 注册时声明 group** | 需要上游 `ui-slots`/`ui-sidebar` 保留不透明字段并在行 DOM 上暴露 id | 改上游，走 `patches/`，升级要重校 | 上游改完可（语言无关） |
| **C1 位置边界定组** | 用已知工具标签找到**工具块第一行**作边界，其后非常驻成员全算工具；找不到则全归心核 | ~10-15 行 | **自动覆盖**：order 再乱也不会孤行/连带消失；错只剩「语义归错组」 |
| **C2 结构判定常驻行** | `更多`=`button[aria-haspopup=menu]`、`插件`=无取消固定按钮 | ~6 行 | 语言无关，消掉失败面 2 的一半 |
| **C3 图标声明** | 插件在自己的图标 `<svg data-vivy-group="tools">` 上声明；脚本优先读声明，白名单兜底 | 每插件 1 行 + 脚本 ~10 行 | 仓内可控；npm 第三方改不了 |
| **D 门禁** | 新增 `tests/vivy-sidebar-registry.test.mjs`：扫仓内 `sidebar.panellist` 注册，label 必须在 KEEP/工具表/区间规则内 | 0.5 天 | 覆盖不到 npm 第三方与运行时新装 |

**推荐：C1 + C2 + C3 + A（表保留作语义说明）+ D**。理由：C1 把「结构性故障」降级为「语义错组」，是唯一不碰上游、不改第三方就能止血的一层；C2 让常驻行判断语言无关；C3 给仓内新面板一个**声明面**（「不能再由模型自己写」的抓手）；A 只是人可读的意图表；D 防止仓内遗忘。B 建议单独立项（一次性 upstream patch），不作为本轮止血手段。

## 4. 卡点

- **K1** 分组判据依赖**界面语言**：zh/en 之外的 6 种语言下同型 bug 仍在（未实测，机制确定）。要彻底解决，必须让判据与语言无关（C1/C2/C3）或拿到行 DOM 的 panel id（B）。
- **K2** 插件的 `order` 与「分组意图」是两处独立信息，没有任何机制把它们绑在一起；`order` 撞车（10 有三个）还会让表头切点依赖注册顺序。
- **K3** 跨仓共享前端组件代价高（手写 bundle、无 bundler）→ 只能走「文档 + 复制 + 门禁」。
- **K4** 第三方面板（`dsh-msp`、`dsh-context`）不受规范约束，MSP 的「乱」在它的包里；要按 SOP 重写只能收编。
- **K5** `verify-skin.mjs` 不在 `npm test` 里（要真浏览器），侧栏的活体不变量目前只能人工跑。

## 5. 决策清单（不拍板不实施）

| # | 决策 | 选项 | 推荐 | 影响面 |
| --- | --- | --- | --- | --- |
| **D1** | 规范放哪 | ① 一篇 `docs/design/vivy-module-standard.md` ② 两篇分开 ③ 放 `skills/` 成一个技能 | **③ 已拍板（2026-12-03）：`skills/vivy-module-dev/SKILL.md` 是执行面**（description 进会话目录即触发词），`docs/` 只放缘由与决策记录 | 技能文件 + `scripts/lib/skills.mjs` 的 `PROJECT_SKILLS` 一行 + 一条安装门禁；模型碰到模块开发会被要求先读 |
| **D2** | UI 骨架怎么分发 | ① 文档 + 可复制 token/骨架块 ② 皮肤注入全局 `.dv-*` ③ 新 ui-kit 包 | **① 已实施**：骨架与 token 块写在 `vivy-module-dev` 技能里，由 `scripts/new-panel.mjs` 生成 | ②③ 维持否决（皮肤耦合 / 无 bundler） |
| **D3** | 是否上脚手架 | ① 上 `scripts/new-panel.mjs` ② 只文档 | **① 已实施（2026-12-03）**：生成六个文件、强制 order 区间、`--group` 决定声明属性 | 新面板从生成的骨架开始改，不再手写排版；`tests/new-panel.test.mjs` 10 例 |
| **D4** | 是否上门禁 | ① 上（文本断言 + 豁免清单）② 不上 | **① 已实施**：`tests/vivy-module-standard.test.mjs`（注册登记 + 骨架冻结清单） | 10 例；LEGACY 冻结现有 7 个面板，新面板必须有骨架标记 |
| **D5** | 侧栏判据升级到哪一层 | ① 只补白名单 ② C1 位置边界 ③ C2 结构判定 ④ C3 图标声明 ⑤ 上游 patch | **②+③+④ 已实施（2026-12-03）**：声明 > 结构 > 标签 > 位置延伸；⑤ 仍待上游给行 DOM 一个 panel id | `sidebar-core.js` +103 行；`tests/vivy-sidebar-core.test.mjs` 26 例（新增 5 例：未知面板归位、西语常驻行、窄栏回落、声明优先、非法声明） |
| **D6** | order 区间规范 | 心核 10–16 / 工具 17–29 / ≥30 必须声明 | **已采纳并落地**：技能 §4 + 脚手架强制 + 门禁断言（`ORDER_EXEMPT` 只留 MSP 一条带理由的例外） | 约束未来插件的 order 选择 |
| **D7** | 侧栏门禁 | 新增注册登记检查 | **已实施**：并入 `tests/vivy-module-standard.test.mjs` 第 1 组（源码 ↔ REGISTRY 双向对账） | 仓内插件漏登记即红；第三方面板靠 D5 的位置边界兜底 |
| **D8** | MSP 本体怎么办 | ① 只保侧栏，UI 不动（记入已知偏差）② 收编成 `third-party/dsh-msp` 子模块并按 SOP 重写面板（1–2 天）③ 保留 npm，另做外壳适配 | **待拍板**：① 是当前状态（侧栏已正确归组，面板仍是第三方 inline-style 写法） | ②涉及新子模块 + `componentPackages()` + 面板重写 + 重启验收 |

## 6. 参考（仓库内）

- 参考面板：`plugins/memory/src/client.js:8-103`、`plugins/dsh-mempalace/src/client.js:35-145`、`plugins/dsh-laputa/src/client.js:12-100`
- 偏差对照：`.workspace/dsh-msp-recovery/dsh-msp/lib/client.js:54-115,514-703`
- 侧栏脚本：`plugins/dsh-vivy-studio/sidebar-core.js:47-152`
- 皮肤与 token：`plugins/dsh-vivy-studio/{README.md,theme.css,check-tokens.mjs}`、`plugins/dsh-skin-manager/README.md:30-66`
- 门禁范式：`tests/component-setup.test.mjs:10`、`tests/vivy-sidebar-core.test.mjs`、`tests/vivy-skin-css.test.mjs`、`plugins/dsh-vivy-studio/verify-skin.mjs`
- 共享层定位：`plugins/_shared/README.md:1-8`
- 今天的同型修复：`docs/logs/2026-12-sidebar-msp/v0.0.1-msp-tools-member/`

## 附录 A：三个参考面板与 MSP 的真机截图

见 `docs/logs/2026-12-module-standard/v0.0.1-research/evidence/`：
`panel-memory.png`、`panel-mempalace.png`、`panel-laputa.png`、`panel-msp.png`（2026-12-03 02:0x，3082 真实面板，1440×900）。
