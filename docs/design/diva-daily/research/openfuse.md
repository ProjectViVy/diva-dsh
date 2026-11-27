# OpenFuse 视觉 brief

## 1. 它是什么
openfuse 是 CopilotKit 的可自托管个人 agent 模板：**一个对话 + 一台真实 agent 电脑（常驻 Chromium、可选 Linux 容器）+ 可审阅任务 + Gmail/日历/PDF**。UI 只有 `apps/mobile`（Expo/RN，iOS/安卓/web 一套代码）；`apps/server|worker|computer` 无任何 tsx/css，没有界面。

与 OpenBot：两个独立项目、无代码依赖。openfuse 只有 `packages/backends` 的 HTTP 适配器，默认关闭，文档要求「只依赖公开协议，不 import OpenBot 包」。反向的 `OpenBot/skins/openfuse` 是 OpenBot 的一层皮肤，借 openfuse 的色与尺寸（skin.css 自注）把 OpenBot 既有路由套进它的壳。谁先谁后：未确认。

## 2. 视觉实值
浅：canvas `#FCFCFC`｜card `#FFFFFF`｜secondary `#F1F2F3`｜muted `#F0F1F2`｜border `#EEEEF0`｜字 `#11191C`｜次 `#697176`｜主色 `#C8E7FF`｜accent `#1473C8`｜sky `#EDF7FD`｜focus `#C7E4F9`。
深：canvas `#0E1316`｜card `#161C20`｜`#1D2428`｜border `#232B30`｜字 `#E8EDEF`｜次 `#8D989E`｜主色 `#1F4766`｜accent `#6FB6F0`。**深色是皮肤补的，openfuse 本身无 dark。**
tint：green `#E3F3E8`｜lavender `#F0EEFA`｜orange `#FDF0DF`｜danger `#FBEFED`。
层级：canvas→纯白 card→白胶囊＋阴影 `0 2px 18px rgba(19,38,49,.07)`；**无描边，靠 1% 明度差**。
圆角：卡 23｜sheet 26｜input 19｜chip 20｜图标砖 13(42px)/18(55px)｜按钮与导航 9999/40｜气泡 22。
间距：行 13、块 19–25、页内边 17(手机)/22/42(≥900)。
字：全系统栈（SF Pro Text→Segoe UI→Roboto），无自定义字。title 23–25/600/-0.7px｜heading 16/600/-0.25｜body 15/23｜muted 14/21｜small 11/17｜label 10/700/1.4。最小 11px。
控件高：按钮 42（小 38）｜圆钮 44｜输入 45｜tab 47｜composer 62｜砖 34/42/55。
**仓库无 design/token 文件**（无 token、theme、design 命名文件），唯一数字来源是 `ui.tsx` 的 `colors` 常量与各组件内联样式。实拍 `assets/finance.png` 印证：26 圆角 sheet、23 圆角卡、hairline 分隔、淡绿 tint 块。

## 3. 壳的套路
760px 单中轴列贯穿全站。顶栏三等分：左圆菜单钮、中头像＋名(16/600/-0.4)＋11px 状态行、右铃(6px 蓝点)；高 122/146(≥900)，内缩 20，钮距顶 16。对话内边距 17，tab 页 22，≥900 均 42；≥1100 开侧板时释放列宽。
导航＝底部悬浮胶囊：≤370 宽、40 圆角、p 5、tab 高 47、图标 23/stroke 1.8、五枚纯图标、选中 `#F0F1F2`。
浮层全走 sheet：手机贴底升起（26 圆角、34×4 handle、94vh 上限），≥600 居中 790 卡片、slide→fade；遮罩 `rgba(35,48,44,.25)`。
断点 600/900/1100，另有 1180 供首页宽版插画。**桌面只放大尺寸，无侧栏、不多列。**

## 4. 对话的工艺
用户 `#C8E7FF` 16/24、助手 `#EEEEF0` 15/23，同为 22 圆角；用户右下、助手左下收成 7，padding 13×16；宽上限 85%/95%（1440 上会到 600px+，过长）。
输入条：白胶囊 r32、1px `#EEF0F2`（聚焦 `#C7E4F9`）、p 8、min-h 62、阴影 `0 4px 20px rgba(24,56,75,.06/.10)`；左「+」与右送/停各 44px 圆钮；输入 17/24，高度 44→140；附件是 sky 底 12px 小签。
状态**只用词、不用条**：发送键在回复时同位变方块（草稿保留）、运行中三颗 8px 灰点(.4/.75/.5)、排队消息以小于正文的字列在输入条上方、状态行写 `Ready to review · N approvals`｜`Needs your input`｜`Working on X…`｜`Ready when you are`。空态 28px 一句＋三条示例 pill。

## 5. 迁移到 1440「日常」的 6 招
1. **单中轴列＋三等分顶栏**：列 760–860 居中，栏高 146、内缩 20、钮距顶 16。可用。
2. **状态一行话**：名下一行 12–13px 随状态换词，不画进度。可用。
3. **气泡 22/7**：形状与色值照搬，但用户与助手列宽都封顶 620px。可用。
4. **白胶囊输入条**：62 高/r32/p 8/44 钮/17 字，桌面不放大只放宽 ≤760，停/送同位替换。可用。
5. **sheet 改居中 790 模态**（26 圆角、25% 遮罩）：所有次级面板。可用。
6. **42px tint 图标砖 +13 圆角**做行首，四色 tint 近无色。可用。
**会失效的一招：底部悬浮胶囊导航。** 拇指可达是手机逻辑；1440 上它离指针和页面顶部的动作都远，五枚无标签 23px 图标只能靠悬停猜。要保留「安静」就改左缘 64px 竖排图标或并入顶栏，别搬 40 圆角 dock。

## 6. 不要照搬的 3 件事
1. **1% 明度差的无边框白卡**（`#FFF` on `#FCFCFC`）：大屏＋亮环境下边界消失，桌面需补 `#EEEEF0` 描边或 `#F6F7F8` 底。
2. **11px 最小字号与 15/23 正文**：拇指距离的读数；桌面要 12–13 的次要字与 16 起的正文。
3. **AgentOrb 八色 mesh**（七层 conic＋blur＋saturate 1.4＋点阵，idle 5.5s 缩放 1→1.035、12s 漂移）：OpenBot 品牌资产，「安静」页面不该有持续自转的光球；要头像就用静态球或 boring-avatars。

## 7. 证据清单
1. `openfuse/README.md` — 产品定义、四 app 分工、OpenBot 标为 future adapter
2. `openfuse/docs/EXPERIENCE.md` — 官方视觉语言自述（airy canvas、灰/天蓝双气泡、大触控）
3. `openfuse/apps/mobile/src/ui.tsx` — colors 常量、Card 23、Sheet 600/790
4. `openfuse/apps/mobile/App.tsx` — 760 列、122/146 顶栏、370 胶囊、断点 900
5. `openfuse/apps/mobile/src/chat.tsx` — 气泡 22/7、composer r32、状态与排队
6. `openfuse/apps/mobile/src/screens.tsx` — 断点 1180、首页宽版插画与 39px 大标题
7. `openfuse/docs/OPENBOT-INTEGRATION.md` — 仅 HTTP 适配器、默认 disabled
8. `OpenBot/skins/openfuse/skin.css` — 浅/深双套 token、17/42、气泡与 composer 覆盖
9. `OpenBot/skins/openfuse/frame.tsx` — 三等分顶栏、五 tab 胶囊 760/370
10. `OpenBot/skins/openfuse/ui.tsx` — 五级字阶、RoundButton 44、IconTile、FuseSheet
11. `OpenBot/skins/openfuse/model.ts` — statusLine 的状态语序
12. `OpenBot/components/agents/orb/agent-orb.tsx`＋`lib/orb-palette.ts` — mesh 渲染与八色
