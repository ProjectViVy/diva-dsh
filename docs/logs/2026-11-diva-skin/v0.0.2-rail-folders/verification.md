# v0.0.2 收起态文件夹 · 验证

## 1. 自动化测试

| 套件 | 结果 |
| --- | --- |
| `tests/vivy-skin-css.test.mjs` | 11 / 11 |
| `tests/vivy-sidebar-core.test.mjs` | 20 / 20（其中 10 条是新增，跑的是**真脚本** + jsdom） |
| **`npm test` 全量** | **1658 项 / 1649 通过 / 0 失败 / 9 跳过**，exit 0（基线 1646 项 1637 过；本轮 +12） |

`vivy-skin-css` 新增两条：rail 标题**不再** `display:none`（这是本次的病根，锁死防止回退）、
卡片是 shell 浮层（`position:fixed` / overlay 底 / elevation / z-index < 1100 / 可滚动）。

`vivy-sidebar-core` 新增 10 条，全部用 jsdom 跑 `sidebar-core.js` 本体（不是正则扫源码），
按 nav 的实测宽度决定宽/rail 两种布局：

| 断言 | 验的是什么 |
| --- | --- |
| rail 标题留下、成员退场、每个标题成为文件夹 | `aria-haspopup` / `aria-controls` / `aria-expanded=false`，三个子元素仍在 |
| 点开一个文件夹只有一张卡，且只列自己的成员 | `VIVY心核` 恰好 7 条，工具面板不得混入 |
| 另一个文件夹接管而不是叠第二张 | 同时只存在 1 个 `.diva-core-pop`；再点同一个 → 收起 |
| 卡里的成员走 shell 自己的行按钮 | 给那一行挂监听数点击次数，实测 1 次 |
| Esc 关闭并把焦点还给文件夹 | `document.activeElement.dataset.divaHead === 'core'` |
| rail 开卡不写宽版的偏好 | `localStorage` 里没有 `dsh.vivy.sidebar.core.v1` |
| 宽版仍是手风琴 | `aria-haspopup` 不存在、成员 `display:none`、偏好写入 `collapsed` |
| **rail pass 不碰卡片** | 连做 3 次与宽度无关的 DOM 变更，卡还在（这条钉的是 bug #1） |
| **宽度变宽时藏卡但保留选择** | `data-diva-hidden="true"`，退回 rail 后原样回来且 `aria-expanded=true` |
| resize 只重新摆放不关闭 | 扫源码：resize 监听里不得出现 `popOpen = null` |

## 2. 真实宿主进程（隔离实例 3099）

profile `rail-verify`，**从真实 `profiles/superagent-local` 复制** `package.json` 与 `cordis.patch.yml`，
只改两处：端口 `3082 → 3099`、superagent `stateDir` 指向实例自己的目录（否则抢锁）。
`node_modules` 全部软链回真实 profile。26 个 bundle 全部加载。
**3082 全程未动**：验证前后 `curl http://127.0.0.1:3082/` 都是 `401`（未认证 = 活着）。

## 3. 真 Chrome：`verify-skin.mjs` 121 断言全过

```
exit=0
ok=121  fail=0
```

rail 相关新增断言（全部实测，不是推断）：

| 断言 | 实测 |
| --- | --- |
| 两个标题留作文件夹，成员退出列 | `rail true/true`、`headers flex/flex`、`members none/none` |
| 文件夹是 shell 的 36px 控件、字形居中 | `36x36px, glyph 16px, label none, chevron none, centred true` ×2 |
| 文件夹声明它会打开东西 | `true/diva-group-pop` ×2 |
| 未点之前屏幕上没有卡 | `null` |
| 点开心核 → 右侧出现它的成员 | 7 条，无工具面板 |
| 卡在 rail 右侧且在窗口内 | `left 52` vs 文件夹右缘 `46`；`right 228 / 1440`；上下都在窗口内 |
| 卡是 shell 浮层、在 shell 菜单之下 | `fixed`、`z 900`、`heading VIVY心核` |
| 打开的文件夹自己说开着 | `aria-expanded=true` |
| 点工具 → 卡被接管而不是叠一张 | `VIVY工具`，1 张卡 |
| 只有一张卡能开 | `1` |
| Esc 关闭 + 焦点回文件夹 | 通过 |
| 点外部关闭 | 通过 |
| rail 开卡不动宽版偏好 | 通过 |
| **点成员 → 面板真的开了、卡收起** | 截图为「上下文洞察」面板；`aria-current` 落在该行 |

顺带重新过了一遍宽版：标题仍是面板行（32px/同内距/同字形位置）、成员内缩、手风琴开合与存储、
刷新后收起态回得来——这些原有断言全部仍然通过。

## 4. 截图

| 文件 | 内容 |
| --- | --- |
| `evidence/before-rail-jumble.png` | **改前**：rail 下 11 个无标注字形挤成一列（病根现场） |
| `evidence/rail-core-card-diva.png` | diva：心核文件夹打开，右侧列出 7 个面板 |
| `evidence/rail-tools-card-diva.png` | diva：工具文件夹打开，`上下文洞察` / `小组件` |
| `evidence/rail-picked-panel.png` | 点成员之后：真的进了「上下文洞察」面板，卡已收起 |

## 5. 两个中途抓到的真 bug 的证据

1. **卡一开就没**：jsdom 单测当时全绿，真 Chrome 里点开即消失。逐层给每条
   `popOpen = null` 打标后拿到序列 `core <- toggle` → `null <- clear`，
   并确认那次 clear 发生在 `rail=true` 的一次 pass 里——根因是宽版 pass 里 `open` 恒为 null，
   该分支无条件清状态。修复后新增的「rail pass 不碰卡片」用例本可以拦住它，
   已实测：把修复退回去，该用例转红。
2. **脚本跑两遍**：`window.__inst` 计数为 2 而 `<script data-plugin="dsh-vivy-studio">` 只有 1 个标签，
   栈显示第二份来自 `verify-skin.mjs` 的 `page.evaluate` 注入。修在两头（测试不再重复注入；脚本加单实例保护）。
