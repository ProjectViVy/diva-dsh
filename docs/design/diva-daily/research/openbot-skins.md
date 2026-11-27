# OpenDots / OpenDuet 皮肤 · 可执行风格 brief

给「日常」单页当素材；值取自 `.workspace/OpenBot`，未确认处已标。

## 1. 皮肤系统契约

一个皮肤只能改五件事：

1. `:root[data-skin="<id>"]` 下的 token：覆盖 shadcn 变量与自有 `--<skin>-*`；**明暗成对**，测试强制。
2. 字体族、字号阶梯、字距、`font-feature-settings`。
3. **整个壳**：`Frame` 替换 `/_authed/_app` 外层，`children` 仍是原页面。
4. `/s/<key>` 自有屏（`screens`），只读既有数据。
5. `botLook: "orb" | "face"`。

不能改：路由表、接口（"a skin adds no endpoint"）、产品名（`brand.yaml`）、页面组件与数据流、登录引导、`_authed` 层的命令面板/对话框/通知（在 Frame 外）、默认皮肤的 dot-matrix 空态（统一设 0）、Home 的 orb 场（`skin !== DEFAULT_SKIN` 直接 return null）。

隔离：默认皮肤**删属性**而非写自己，规则永不命中默认；首帧前读同一 localStorage key 防闪，账号偏好随后覆盖；每条规则必须含 `[data-skin]`；改页面只准用 `data-slot` 钩子（15 个被测试锁死）。

**结论：两个皮肤都没改页面，而是另造一个壳，再用 CSS 染色**——"能演出"的根。

## 2. OpenDots

不是点阵纹理。Dots 是它对 Bot 的称呼（一行一个圆头像＝一个 dot）；OpenBot 的 dot-matrix 空态被系统关掉，它也没启用。它的语言是**紧凑桌面三栏壳**。

- 壳：48px 图标轨 + 220px 侧栏 + 64px 顶栏 + 右栏 `clamp(390px,40vw,660px)`（≤1100px 变浮层，影 `-8px 0 28px #20263418`）。
- 色（浅）：画布 `#fff`、侧栏 `#f9f9f9`、轨 `#f5f5f5`、字 `#333641`、墨 `#242424`、选中 `#eeeff7`/`#596aa9`、青绿 `#438c81`·`#3d7e75`、橄榄标签 `#edf1e7`/`#526249`、线 `#e7e7e7`。
- 字：系统栈、14px 基准；标签 10px/600、行 12–13px、标题 34px/550/`-0.04em`、眉标 10px 字距 1.5px。
- 圆角 `--radius: .5625rem`(9px)；气泡 17/17/5/17；composer 22px；影几乎为零（`0 3px 14px #00000006`）。
- 动效只有 `transition-colors`（时长未声明，按 Tailwind 默认推定，未确认）；reduced-motion 下 chrome 全静。

签名四招：① 一栏一用途，两个侧栏都 ≤220px；② 30px 圆头像当行首锚，行 42px/12px，读成"一串点"；③ 眉标 + 34px 标题 + 12px 一句说明的三层页头；④ `:has()` 让空会话显示 64px 人物 Hero，有消息即消失。

改写过：Frame、己方气泡（青绿实底）、Bot 纯文本无气泡、composer 22px 卡、`conversation-header` 去边、`detail-pane` 56px 头、≤972px 列 16px、routines/memories 两屏；Settings 与 Admin 布局未动。

## 3. OpenDuet

壳是**一条居中的手机列**：430px（开详情或电脑 830px，其余不限），浮动玻璃 header（46px 圆盘×2 + 62px orb）+ 底部 `236×64` 玻璃胶囊 tab（`bottom:22px`，下方留 86px）。

- 色：面 `#f6f6f8`、卡 `#fff`、墨 `#18181b`；唯一强调紫 `#6430ab`（+`#f0ebfa`）；四状态 完成 `#147a3a`／要人 `#a34a06`／进行中 `#1d4ed8`／失败 `#b91c1c`，各带 soft 底。
- 字：Inter + `cv11`/`ss03`；五级 rem 阶梯 24/18/17/15/13px。
- 圆角 14px；按钮全胶囊；可点 ≥44px、行 ≥48px；玻璃 `blur(22px) saturate(180%)`@80%，`@supports` 回退。

签名五招：① **Orb 就是麦克风**——按球即触发 composer 的听写，不为它新开会话；球随 listening/thinking/idle 变，球下 24px 玻璃胶囊写"在做什么"；② 用 24px 大词 Active / Up next 代替 tab，吸顶 + 上下渐变遮罩；③ 玻璃只罩 header 与 tab bar，内容永远落在实底；④ 按压 `scale-95` 120ms + 3px `accent/40` 焦点环，每个动效类必须在同一 class 串里写 `motion-reduce:`；⑤ 手工补两个 Tabler 图标保同网格同重量。

改写过：Frame + `/s/tasks` + 抽屉；CSS 把按钮抬成胶囊、控件 44px、页面 h1 变 `sr-only` 交玻璃胶囊、隐藏自带返回条、composer 列 12px。页面组件一个没改。

## 4. 哲学差别

- **OpenDots 赌"密度即信任"**：演出全在结构里（三栏、大标题、紧字距、零阴影），动效近乎零，像一天开八小时的工具。
- **OpenDuet 赌"在场即关系"**：压成一条手机宽，玻璃加一颗会呼吸的球，"跟她说话"成了唯一动作。

## 5. 可迁移到「日常」的五招

1. **壳／页分层**：外层固定 grid（头／主列／右列），演出只在壳的三处；数据区自己 `overflow-y:auto`。代价：`100dvh` 与内滚双滚动、移动端回弹。
2. **玻璃只做一条浮条**：`backdrop-filter: blur(22px) saturate(180%)` + 80% 底，`@supports` 回退。代价：合成层常驻、弱机掉帧；下方留 86px；正文需 ≥4.5:1。
3. **一点强调色只标四格**：未读点／计数／焦点环／进行中，其余灰阶。代价：状态一多即歧义，须配图标或字。
4. **唯一会动的是"她"的呼吸点**：CSS 变量驱动 3.5% 缩放 4s，处理中加速；或 canvas 点阵（按 dpr）。代价：常驻 rAF 耗电，须 `prefers-reduced-motion` 与 `visibilitychange` 暂停。
5. **两行行语法**：主行 13px + 副行 11–12px 灰，行高 42–52px。代价：一屏降到 9–11 条，密集列表要能折叠副行。

## 6. 不要照搬的三件事

1. **三件套导航壳**（48+220+64+右栏）：它成立因 OpenBot 有十多个真实目的地；单页照搬＝三个空栏加一条被挤窄的主列。
2. **430px 手机列 + 底部浮条**：服务"只跟她说话"；你的右半有四个页签的密集列表，装不下，浮条还压尾部。
3. **整套四状态语义色**：那是 OpenBot 的状态词表，换品牌既撞色又语义错位；只借"状态色只出现在状态上"。

## 7. 证据清单

1. `app/src/skins/types.ts` — 能力面与「不加接口」。
2. `app/src/skins/store.ts` — `data-skin` 写入与清除。
3. `app/src/skins/skins.css` — 关点阵、672px 列。
4. `app/tests/skins.test.ts` — 强制 `[data-skin]`、明暗成对。
5. `app/tests/skin-slots.test.tsx` — 15 个钩子契约。
6. `app/src/routes/_authed/_app.tsx` — Frame 只换壳。
7. `app/src/routes/_authed/_app/s/$screen.tsx` — 唯一新屏位，缺屏回首页。
8. `app/src/components/home/home-field.tsx` — 皮肤没有 orb 场。
9. `app/src/skins/opendots/skin.css`、`frame.tsx`、`sidebar.tsx` — 实值、三栏、行语法。
10. `app/src/skins/openduet/skin.css`、`frame.tsx`、`places.ts` — 玻璃、列宽、44px。
11. `app/src/skins/openduet/header.tsx`、`orb-dictation.ts`、`tasks-screen.tsx` — orb 即麦克风、大词切换。
