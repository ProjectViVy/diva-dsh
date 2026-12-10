# 验证：DV-UI-035 日常面板跟随 diva 皮肤

所有命令由 lead 在本会话亲自跑，时间是 2026-12-10 08:5x–09:0x（Asia/Shanghai）。

## 一、静态与单测

| 命令 | 结果 |
| --- | --- |
| `node --check plugins/dsh-daily/client.js` | exit 0 |
| `node --test --test-isolation=none tests/daily-client.test.mjs` | **90 项 / 86 通过 / 4 跳过 / 0 失败**（改前同文件 89/85/4/0；新增 1 例） |
| `node --test --test-isolation=none tests/vivy-module-standard.test.mjs tests/vivy-skin-css.test.mjs tests/vivy-sidebar-core.test.mjs` | **47 / 47 通过** |

说明：本机工作区沙箱不允许子进程用命名管道收输出，`node --test`（默认每个文件一个子进程）会以 `Access to the path '\\.\pipe\...' is denied` 失败；`--test-isolation=none` 在进程内跑，是同一套断言。08:49 改前的基线同样用这条命令跑过（89/85/4/0）。

新增用例：`sprite：每个 <use href="#x"> 都有同树的 symbol，字面量也都是已知 id`
- 扫 `icon('…')` 字面量，逐个对照 `SPRITE_ICONS` 的 id；
- 扫 `SOURCE_ICON`、`CMD_ICON` 两张映射表的值；
- 渲染日常整页，断言每个 `<use href="#x">` 都有同树 `<symbol id="x">`，且 `#i-plus` / `#i-send` 真的画了；
- 断言 `AssistantShell` 里挂了 `<Sprite/>`。

## 二、静态渲染（快照页）

```powershell
node docs/design/diva-daily-ui/preview.mjs            # CSS 128137 字节 → 三张页
oil_ui_shoot --target docs/design/diva-daily-ui/full-check.html?stage=all --size "1440x900,900x700,680x900"
oil_ui_shoot --target docs/design/diva-daily-ui/full-check.html?stage=all --query theme=dark --size 1440x900
oil_ui_shoot --target docs/design/diva-daily-ui/full-check.html?stage=all&dialog=calendar --size 1440x900
```

结果（截图在 `evidence/`）：

- 三档宽度与深色：**没有控制台错误、没有横向溢出、没有加载失败的图片**。
- 可读性提示只剩既有的一条：`kbd.kbd-hint` 的「⌘K」10.5px（改前就有，不在本轮范围）。
- 深色第一版出现过 7 处「文字对比度不达标」（badge 1.25:1）：原因是预览页只注入了亮色 token，深色块照样读到亮色 token，把浅色字放在浅色底上。给预览页补了 `body[data-ds-dark-theme]` 的深色 token 后复测：对比度提示 0，深色截图见 `evidence/after/dark-1440.png`。
- 日历浮层（`evidence/after/dialog-calendar-1440.png`）：手绘边、珊瑚选中日、白卡，无溢出。

## 三、评审整改后的复测（第二轮）

第一轮独立视觉评审交了 7 条，确认并修了 5 条（详见 `summary.md`），改完后重跑：

| 命令 / 动作 | 结果 |
| --- | --- |
| `node --check plugins/dsh-daily/client.js` | exit 0 |
| `node --test --test-isolation=none tests/daily-client.test.mjs` | **90 项 / 86 通过 / 4 跳过 / 0 失败**（与第一轮相同） |
| `node docs/design/diva-daily-ui/preview.mjs` | CSS 128697 字节 → 三张页 |
| 浅色 1440 / 680、深色 1440、弹窗 | 无控制台错误、无横向溢出；深色对比度提示 0（只剩既有的 10.5px kbd 一条） |

截图（第二轮）：`evidence/after/full-1440-v2.png`、`680-v2.png`、`dark-1440-v2.png`、`zoom-head-v2.png`（楷体品牌字）；第一轮的 `evidence/after/sizes/*`、`dark-1440.png` 保留作过程记录。

两处第一轮评审提了、**确认不修**的：

- 页头/页签用中性 token 发丝线、卡片用 diva 暖线。diva 外壳本身就是这个分工（token 发丝线 + 手绘面暖线），并存是设计，不是漏。
- 预览里的弹窗没有遮罩：预览页用 `open` 属性开弹窗，浏览器不画 `::backdrop`；真宿主 `DailyDialog` 走 `showModal()`，遮罩在（`--scrim` 已接到皮肤 mask token）。真机验收时看这一条。

## 四、反向验证（测试真的会红）

| 弄坏什么 | 结果 |
| --- | --- |
| 把 `icon('i-plus')` 改回 `icon('plus')` | 新用例红：`icon('plus') 不是 sprite id`；改回即绿 |
| 去掉 `AssistantShell` 里的 `<Sprite/>` | 新用例红：`AssistantShell 没挂 <Sprite/>`；改回即绿 |

## 五、未验证

1. **3082 真宿主**：宿主进程里的 `client.js` 仍是旧文件（`npm start` 起的常驻进程；客户端改动靠 Ctrl+F5 重新拉，不用重启）。真机观感、点按、`Diva Lettering` 字体是否加载、`--diva-watercolor` 在真实面板上的水彩强度，都要主人刷新后看。
2. **皮肤切换**：vivy 皮肤与 `data-ds-dark-theme` 的组合只在预览页（注入 token）验过，没在真宿主上切过一次皮肤。
3. **全量 `npm test`**：本机沙箱 spawn 限制，未复测（与 DV-UI-031/032 同一原因）。
4. **品牌心**：`BrandHeart` 的 SVG 停点仍是赤陶色，属于有意不动的品牌画。
