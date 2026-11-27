# OpenBot 默认皮肤（openbot）· 可执行风格 brief

## 1. 身份一句话

**"面板上的一列决定"**：三层明度、几乎无色、只有"要人"时才上色。原话："A screen draws with them and adds no look of its own."（`app-guidelines.md`）。它要的不是品味，是**同一支团队做过很多次同类页面**的可靠感：克制、可扫读、不出错优先于好看。

## 2. Tokens 实值

| 层 / 语义 | 浅 | 深 |
|---|---|---|
| 框架 sidebar | `oklch(0.948 0.01 251.8)` | `oklch(0.156 0.017 252)` |
| 面板 background | `oklch(0.983 0.003 247.9)` | `oklch(0.182 0.017 252)` |
| 卡 / 弹层 card·popover | `#fff` | `oklch(0.212 0.017 252)` |
| 正文 / 弱文字 | `oklch(0.108 0.042 264.7)` / `oklch(0.506 0.045 257.4)` | `oklch(0.956 0.004 252)` / `oklch(0.69 0.016 252)` |
| 静音填充 muted·secondary | `oklch(0.956 0.009 250.2)` | `oklch(0.253 0.017 252)` |
| 线 border·input | 正文色 @20% | @16%（对卡约 1.6:1） |
| 焦点 ring / 侧栏选中 | `oklch(0.644 0.167 276.1)` / 同紫 @30% | `oklch(0.713 0.151 277.7)` / @12% |
| 语义 destructive·success·warning | `.504 .178 22.9` · `.514 .1 167.2` · `.555 .163 49` | `.792 .121 16.4` · `.832 .13 170.1` · `.828 .189 84.4` |

- **圆角**：`--radius: 8px`，倍率出档——sm 4.8 / **md 6.4 控件** / **lg 8 卡与页面面板** / **xl 11.2 菜单·对话框·输入框** / 2xl 14.4。
- **字号（px，基准 15）**：11.25 · 13.125 · 15 · 16.875 · 18.75 · 22.5 · 28.125 · 33.75。控件/行/导航 13.125；标签/时间/计数 11.25；页标题 22.5/600；区块标题 15/600；卡标题 13.125/500。
- **行高**：无单位比随字号缩放（sm≈1.43、base 1.5、2xl≈1.33）；对话正文 16px/1.5。
- **阴影四档**：页内一切（面板、卡、行、输入、侧栏）**无影**；按下的控件 `shadow-xs`；贴着触发者弹出（菜单/下拉/tooltip/toast）`shadow-lg`+1px 边；盖住应用（对话框/命令面板）`shadow-2xl`+1px 边。边框只有一根线，浅 20%、深 16%，不允许有更淡的线。

## 3. 骨架套路

- **导航**：56px 图标条 + 面板（默认 **360px**，`clamp(180px+条, 360px, 40vw)`，可拖，上限 480px）。条上项 36px 方块、20px 图标、11.25px 名称；面板头 48px、标题 15/600；行 `p-2`、13.125、16px 图标，选中是整行淡紫而非描边。
- **页面壳**：栏条 56px（有返回键或侧栏开关才画），正文列 **768px** 居中，页边 `pt-12`（有栏条 `pt-8`）/ `px-4` / `pb-16`。标题→说明 8px，标题块→内容 **32px**，区块间 **48px**，区块标题→卡 16px；节奏由壳给，页面不自设。
- **行与卡**：一区块 = 标题 + **一张**卡（8 圆角、1px 边、白底）；行在同一张卡里被发丝线分开（`min-h-14`，带说明 65px），线两端内缩 16px；行 = 32px 图标砖 + 13.125 标题 + 11.25 灰字 + 右侧动作（按钮 `h-7`）。
- **密度**：768px 一列、区块 48px、行 56–65px，一屏 3–4 区块、每区块 3–8 行；比 Linear 松一档、比 Notion 紧一档。

## 4. 五条硬规则（`app-guidelines.md`）

1. 做 `bg-background`/`text-muted-foreground`/`border-border`，不做 `bg-blue-500`、`#hex`、`oklch()`；淡色＝token 加透明度（`bg-warning/10`）。
2. 做"一个 class 两套主题"，不做 `dark:` 颜色覆盖——token 自带两值。
3. 做 `rounded-md/lg/xl` 与四档阴影，不做 `rounded-[20px]`、`shadow-[…]`。
4. 做 13.125 与 11.25 两档，不做 `text-[13px]`；控件/行/导航一律 sm，标签/时间/计数一律 xs。
5. 做"卡只来自 `PageRows`/`PageCard`/`Card`"，不手搓 `rounded-lg border bg-card`；一屏一种 `Item` 变体；改数据＝独立路由 + 返回，不是对话框。

## 5. 四个可迁移招式

1. **一行一卡 + 发丝分隔**：一张白卡装一段列表，行不自成卡。证据 `page-parts.tsx`：`rounded-lg border border-border bg-card`、行 `rounded-none min-h-14`、分隔线 `mx-4`。
2. **32px 图标砖做行首锚**：每行首固定 32px 方块（16px 描边字形 + `muted-foreground` + `ring-1`），一列行读成"一列记号"而非段落。证据 `item.tsx` `size-8 … ring-1 ring-border`。
3. **三层表面靠明度，阴影只表高度**：框架比面板暗、卡比面板亮；卡永远 1px 边、永不投影。证据 `scheme.ts` 三表面注释 + `sidebar.tsx` inset `m-2 ml-0 rounded-lg border border-sidebar-border`。
4. **唯一装饰 = 低透明点阵**：全站一个装饰源，环状点阵挂在输入区背后、随输入变亮，同一图案兼任空态底纹；强度与颜色各是一个 token，可整体关 0。证据 `theme.css` `--empty-pattern` 与 `-opacity: 0.25`（深 0.15）；`home-field.tsx` 的 `fieldEnergy`（打字 1、有字 0.3）。搬用时保留"唯一"，母题换成自己的。

## 6. 不要照搬的三件事

1. **品牌色相**：`ring`/`sidebar-accent`/点阵共用 periwinkle（hue 276–281），是 CopilotKit 记号，且只许出现在焦点、选中、空态。照搬色相＝换皮；照搬"一色一义"（焦点紫、成功绿、待办琥珀、失败红、其余无色）才对。
2. **行业模块与词表**：Bots / Conversations / Routines / Memory / Skills / Apps / Computer / Approvals / Activity / Vault。那是 OpenBot 的产品语义，词与格都不搬。
3. **它的首页信息架构**：Home 是"问候 + 输入框 + 四张 Explore 卡"的居中式聊天首屏，为"开始对话"服务。工作台首屏要"今天要看的事 + 下一步动作"；点阵与间距可借，这层结构不要。

## 7. 证据清单

1. `docs/app-guidelines.md` — "The look" 13 条与色板 7 条，硬规则原文。
2. `tokens/src/scheme.ts` — 全部浅/深值与含义、三表面注释。
3. `app/src/theme.css` — 字号缩放、圆角倍率、图标线 1.75、点阵 token。
4. `app/src/lib/sidebar.ts` — 360 默认、180/480 上下限、40vw 份额。
5. `app/src/components/ui/sidebar.tsx` — 3.5rem 图标条、inset 面板、导航行尺寸。
6. `app/src/components/layout/page-parts.tsx` — 768px 列宽、全部节奏像素、分隔线内缩。
7. `app/src/components/layout/page-shell.tsx` — 56px 栏条、pt-8/pt-12。
8. `app/src/components/ui/item.tsx` — 65/56px 行、32px 图标砖、两档字号。
9. `app/src/components/home/home-field.tsx` + `lib/home-field.ts` — 唯一装饰与"打字点亮"。
10. `.claude/skills/openbot-screen-layout/SKILL.md` — 屏而非弹窗、一屏一变体、节奏不自设。
