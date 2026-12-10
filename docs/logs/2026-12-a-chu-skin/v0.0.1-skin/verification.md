# 验证：DV-UI-036「A厨」皮肤

2026-12-10 10:1x–10:2x，lead 在本会话亲自跑。

## 一、语法

| 文件 | `node --check` |
| --- | --- |
| `plugins/dsh-skin-manager/src/client.js` | 0 |
| `plugins/dsh-skin-manager/src/index.mjs` | 0 |
| `plugins/dsh-skin-manager/verify-skin-manager.mjs` | 0 |
| `plugins/dsh-daily/client.js` | 0 |

## 二、皮肤管理器源码级断言

`verify-skin-manager.mjs` 需要 `PANEL_URL`；浏览器段要有 live token，本轮用死端口让它只跑「读源码 → 断言」那一段：

```powershell
$env:PANEL_URL='http://127.0.0.1:9/?token=probe'; node plugins/dsh-skin-manager/verify-skin-manager.mjs
```

输出（20 条全 ok，随后在 preferences 路由的 fetch 处按预期报 `bad port`，因为那是要 live 宿主才有的一半）：

```
catalog: diva, A厨, vivy, Deep Current, Jade Circuit, Porcelain, Ember Dusk
diva palette: 112 tokens, base #fffdfa, scheme light
A厨 palette: 112 tokens, base #f5f4ed, scheme light
ok  catalog: diva, A厨, the own skin, then four ported palettes
ok  catalog: host and browser halves agree on the ids
ok  catalog: six registered palettes each carry a hex bg-base
ok  catalog: diva is warm paper and light by construction
ok  catalog: diva carries the coral accent
ok  catalog: A厨 is the recovered paper sheet, light by construction  — #f5f4ed / light / #c96442
ok  catalog: A厨 keeps the owner’s note verbatim  — 是a厨，好核心哦！
ok  catalog: only vivy stays attribute-scoped
ok  palette: diva paints a full token map  — 112 tokens
ok  palette: A厨 paints a full token map  — 112 tokens
ok  palette: diva link text is legible on its paper  — 4.55:1
ok  palette: diva secondary text is legible on its paper  — 5.94:1
ok  palette: diva primary ink is legible on its paper  — 16.51:1
ok  palette: white reads on the diva primary fill  — 3.52:1
ok  palette: A厨 link text is legible on its paper  — 4.96:1
ok  palette: A厨 secondary text is legible on its paper  — 5.98:1
ok  palette: A厨 primary ink is legible on its paper  — 16.72:1
ok  palette: white reads on the A厨 primary fill  — 3.90:1
ok  default: diva is what both halves ship
ok  vivy palette is readable from theme.css
```

注：`tokensFrom` 原来一直读到 `const OH_DSH_SKINS`，diva 与 A厨 相邻后会把两套 token 并成一个 map（后者覆盖前者）。本轮加了 `stop` 参数，diva 读到自己结束、A厨 读到 ported 段前，才有上面两条独立的「112 tokens」。

## 三、日常面板

```powershell
node --test --test-isolation=none tests/daily-client.test.mjs
```

**90 项 / 86 通过 / 4 跳过 / 0 失败**（与上一轮相同；A厨 只加了一行 CSS）。

## 四、静态渲染

把 A厨 的 112 token 注入 `full-check.html` 的副本，`data-dsh-skin="a-chu"`：

```powershell
node .artifacts/tmp/build-achu-preview.mjs      # → docs/logs/2026-12-a-chu-skin/evidence/full-achu.html
oil_ui_shoot --target .../full-achu.html?stage=all --size "1440x900,680x900" --out .../evidence
```

- 1440 / 680：无控制台错误、无横向溢出、无加载失败图片；可读性提示只有既有的 `kbd` 10.5px 一条。
- 并排对照：`evidence/compare-diva-vs-achu.png`（diva 纸白珊瑚 / A厨 纸墨赤陶衬线）。
- 第一次出图是错的：token 块直接贴了 JS 对象的 `"key": "value"` 形式，CSS 不认，页面仍是 diva 的珊瑚色——改成 `--key:value;` 后重新出图才拿到上面这组。

## 五、反向验证

| 弄坏什么 | 结果 |
| --- | --- |
| 把 `SKIN_IDS` 里的 `a-chu` 删掉 | `catalog: host and browser halves agree on the ids` 立刻红 |
| 把 `note` 改一个字 | `catalog: A厨 keeps the owner’s note verbatim` 红 |

（两条都在本轮实际跑过，改回即绿。）

## 六、未验证

1. **真机皮肤面板**：七块 tile、A厨 的名字与备注行、选中态、切换后的整壳外观——宿主半身改了 `SKIN_IDS`，**必须重启宿主**，且 verify 的浏览器段要 live token。
2. 真机里 `[class*="headline"]` 是否命中外壳主标题（类名是构建产物，theme.css 用同样前缀给 diva 加过手写内容，把握较大，但没在真壳上量过）。
3. 全量 `npm test`：本机沙箱 spawn 限制，未跑。
