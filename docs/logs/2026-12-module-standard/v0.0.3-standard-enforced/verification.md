# 验证：v0.0.3-standard-enforced

运行环境：Windows，工作区 `C:\Users\Administrator\Desktop\diva-dsh`，沙箱 `workspace-write`。
`node --test` 不可用（为每个文件 spawn 子进程被拒为 `spawn EPERM`），因此**直接执行测试文件**。

## 1. 测试（5 个文件，全绿）

```
node tests/vivy-sidebar-core.test.mjs       → 26 pass / 0 fail   （基线 21，+5）
node tests/vivy-skin-css.test.mjs           → 11 pass / 0 fail   （未改动，回归）
node tests/vivy-module-standard.test.mjs    → 10 pass / 0 fail   （新）
node tests/new-panel.test.mjs               → 10 pass / 0 fail   （新）
node tests/dream-skill-install.test.mjs     →  3 pass / 0 fail   （技能安装 + 清单门禁）
node --check plugins/dsh-vivy-studio/sidebar-core.js
node --check tests/vivy-sidebar-core.test.mjs
node --check scripts/new-panel.mjs
node --check tests/new-panel.test.mjs
node --check tests/vivy-module-standard.test.mjs
```

新增的 5 条侧栏用例（都在 `tests/vivy-sidebar-core.test.mjs`）：
`an unknown panel sorted behind the tools folds with them instead of standing alone` ·
`localised labels keep the launcher in the tail and the plugins row resident` ·
`narrow rail: without unpin controls the whitelist still keeps the resident rows` ·
`a declaration outranks the label, and the position rule lands last` ·
`a declaration naming a group that does not exist is ignored`。

fixture 也改成线上形态（`更多` 走 Menu 形态、`插件` 无取消固定按钮、其它行有），
否则「结构判定」根本测不到。

## 2. 门禁有牙（三次故意失败，全部还原）

- 把 `evolution` 在 REGISTRY 里的 group 改成 `tools` → 2 条红：
  `order=15 却在 17–29 之外` / `被登记为 tools，但没命中 TOOL 白名单`，exit 1；
- 删掉 `assistant` 那一条 REGISTRY → 红：`源码里注册了 sidebar.panellist（id=assistant…），REGISTRY 里没有这一条`，exit 1；
- 图标声明单测：`data-vivy-group="vibes"` 必须被忽略（非法值当没写）。

## 3. 真实 Chrome 取证（当前源码 + 真实 `theme.css`）

fixture 由 `.artifacts/sidebar-probe/make-fixture.mjs` 从**当前源码**拼出，行序同线上并**额外加入一个
既不在 `TOOL`、order 又排在 MSP 之后的 `新面板`**：

| 图 | 状态 | 结果 |
| --- | --- | --- |
| `evidence/sidebar-open-with-unknown-panel.png` | 展开 | `新面板` 落在工具块内（`MSP` 之后、`更多` 之前） |
| `evidence/sidebar-tools-collapsed.png` | 收 `VIVY工具` | 四个工具行 + `新面板` 一起折叠，**没有孤行**；心核成员不动 |

（截图是 228px 宽的侧栏裁切，1440×900 视口。）

## 4. 脚手架实测

```
node scripts/new-panel.mjs preview-panel --title "预览面板" --group tools --dir <tmp>
→ id=preview-panel order=21 group=tools 前缀=pp-
→ 六个文件；生成的 src/client.js 含 --pp-* token 块、h1 页面头、role=tablist、pp-card、max-width:1060px、
  'data-vivy-group': 'tools'、main + sidebar.panellist 两处注册
```

`--order` 越界（core 17 / tools 16 / tools 30）与已存在目录都被拒绝（由 `tests/new-panel.test.mjs` 断言）。

## 5. 没验的

- **端内真实像素**：3082 仍是启动时缓存的旧 `sidebar-core.js`；新行为要重启后按 `acceptance.md` 看。
- **非中英界面实测**：未切语言（语言是 Host 级偏好，会影响主人其它会话）。
- **声明面在真实插件上的落点**：只有生成器与单测，没有把某个现有面板改成声明式再跑真机。
- **`npm test` 全量**：沙箱拒绝 spawn；只跑上面 5 个文件。
- **`verify-skin.mjs` 活体全量**：缺 Playwright chromium。
