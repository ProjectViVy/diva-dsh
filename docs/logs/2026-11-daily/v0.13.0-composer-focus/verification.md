# 验证 · v0.13.0 日常左栏输入条聚焦

## 1. 根因（读代码 + 量像素两路对得上）

样式表里三条规则互相打架（`plugins/dsh-daily/client.js`，改动前行号）：

```css
.dl-composer-pill:focus-within{border-color:var(--dl-accent);box-shadow:0 0 0 3px rgb(228 96 62/.14)}  /* 外层：红边框 + 红光晕 */
.dl-input{...;outline:none;...}                                                                          /* 0,1,0 */
.dl :focus-visible{outline:2px solid var(--dl-accent);outline-offset:2px;border-radius:6px}               /* 0,2,0，赢 */
```

`.dl :focus-visible` 的 (0,2,0) 高于 `.dl-input` 的 (0,1,0)，所以 `outline:none` 从来没生效过；
焦点一进 `textarea`，内层立刻多一个 2px 珊瑚红实线框，外层胶囊同时变红加光晕 → 视觉上是「两个红框」。

## 2. 真 Chrome 像素量算（3 倍裁切，`oil_ui_shoot` selector `.dl-composer`）

证据图（同位置 6 倍放大）：`img/focus-before-zoom.png` / `img/focus-after-zoom.png`；
未放大原图：`img/focus-before-3x.png` / `img/focus-after-3x.png`。

改动前（`img/focus-before-3x.png`，水平扫过输入条中线）：

| CSS x | rgb | 说明 |
| --- | --- | --- |
| 17.0–19.7 | 251,233,228 | 外层光晕（红调） |
| **20.0** | **228,96,62** | 外层胶囊边框 = 珊瑚红 |
| 21.0 | 255,255,255 | 两层之间的空隙 |
| **31.0–32.7** | **228,96,62** | 内层 textarea 的 2px outline = 同一个珊瑚红 |

→ 两条实心红线，中间夹 10px 白缝，正是「内外两个框」。

改动后（`img/focus-after-3x.png`，同位置扫描）：

| CSS x | rgb | 说明 |
| --- | --- | --- |
| 17.0–19.7 | 253,241,238 → 247,235,232 | 中性淡光渐变（无红） |
| **20.0** | **110,107,102** | 唯一的边框 |
| 21.0 起 | 255,255,255 | 内部干净，**31px 处那条线没有了** |

对比度（相对纸面 `#ffffff`）：边框 **5.31:1**（远超 3:1 的非文本 UI 指示下限）；
淡光 ≈1.15:1（纯装饰，不承担指示）。改动 Intermediate 版（`color-mix` 42% 珊瑚）量到
`230,173,156` = 1.9:1，不够当唯一指示，所以最终换成墨色。

## 3. 空闲态没被牵连

`shots/daily-composer-idle.png`（不聚焦，未入库）：边框仍是 `231,229,224`（`--dl-rule`），无光晕。
改动只挂在 `:focus-within` 与 `.dl-input:focus-visible` 上。

## 4. 自动化测试

```
node --test tests/daily-client.test.mjs
ℹ tests 59  ℹ pass 55  ℹ fail 0  ℹ skipped 4

node --test tests/daily-today.test.mjs tests/daily-client.test.mjs
ℹ tests 80  ℹ pass 76  ℹ fail 0  ℹ skipped 4

npm test
ℹ tests 1602  ℹ suites 10  ℹ pass 1593  ℹ fail 0  ℹ skipped 9   exit 0
```

新增回归用例「输入条聚焦只画一层，且颜色不是珊瑚红」断言三条契约：
内层 `outline:none`、胶囊聚焦用 `--dl-ink-2` 而非 `--dl-accent`/`rgb(228 96 62/.14)`、
通用 `.dl :focus-visible` 仍在。

**它确实会红**：把两条规则改回旧值后单跑，该用例报
`✖ 输入条聚焦只画一层，且颜色不是珊瑚红 … ℹ fail 1`；恢复后重新全绿（已实测，见本轮会话）。

## 5. 生效方式

服务端按 `rev` 热加载 `plugins/dsh-daily/client.js`：改动后请求
`/plugins/??dsh-daily/client.js&rev=…`，`rev` 由 `4e65519d1631` 变为新值，内容已含新规则。
**没有重启 3082**，也不需要重启；浏览器端生效需刷新页面（普通刷新即可，插件 JS 带 rev 参数）。

## 6. 未验证

- 窄窗 <1080px 下的观感（本次只在 1440×900 量）。
- 其他 skin：daily 自带固定浅色调色板（`--dl-*` 自成一套，不读 `--dsw-*`），理论上不随 skin 变，但没有逐 skin 截图。
- 用键盘 Tab 进入输入框的观感：`:focus-visible` 两条规则以点击路径实测，Tab 路径未单独截图（规则相同，风险低）。
