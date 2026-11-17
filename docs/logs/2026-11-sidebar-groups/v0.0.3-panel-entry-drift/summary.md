# v0.0.3-panel-entry-drift 上游把面板行包进 `panelEntry`，分组脚本全线落空

- 状态：done（**待重启验收**）
- 范围：`plugins/dsh-vivy-studio/sidebar-core.js`、`theme.css`、`verify-skin.mjs`、`README.md`；`tests/vivy-sidebar-core.test.mjs`、`tests/vivy-skin-css.test.mjs`
- 验证：见 `verification.md`（插件测试 9/9 + 10/10；jsdom 行为 14/14；真实布局几何 10 项全对）
- 未验证：端内真实像素（运行中实例缓存旧 `sidebar-core.js`，本会话由它托管，未重启）；`verify-skin.mjs` 活体全量未跑
- 回滚：`git checkout -- plugins/dsh-vivy-studio tests/vivy-sidebar-core.test.mjs tests/vivy-skin-css.test.mjs`（面板重启后回到「分组头消失、面板平铺」的当前状态）

## 现象

用户报「左侧面板组织没打理好」。端内表现为 `VIVY心核` / `VIVY工具` 两个分组头整块消失、`上下文洞察` 等面板回到平铺，日志里没有任何报错。

## 根因

DSH 子模块从 `0.2.1-rc.5`（`b830ec9`）跳到 `0.2.2-rc.3`（`38a6a5c`，26607 个提交）后，上游 `5b559def7c feat(ui): customize sidebar plugin pins and More menu`（首个含此改动的 tag：`dsh-v0.2.2-rc.2`）把每个面板行包了一层：

```
0.2.1-rc.5: <nav><button class="…panelRow" aria-label="插件">…</button>…</nav>
0.2.2-rc.3: <nav><div class="…panelEntry …panelEntryWide">
              <button class="…panelRow" aria-label="插件">…</button>
              <button class="…panelUnpin" aria-label="取消固定 插件">…</button>
            </div>…</nav>
```

`sidebar-core.js` 用 `nav.querySelectorAll(":scope > button")` 找行，于是：

1. **一行都选不到** → `membersOf()` 返回空 → 脚本走「无可分组」分支，把两个分组头、`data-diva-core/tools`、`data-diva-rail`、已加的行标记全部撤掉。这是用户看到的平铺。
2. 即使修好选择器，`nameOf()` 直接读行元素的 `aria-label` 也会读到包装块上的**取消固定**按钮文案——每行现在有两个带 `aria-label` 的按钮。
3. 分组头几何（36px / `padding: 7px 8px`）对着旧行高写的；上游同时把行改成 **32px / `padding: 5px 9px` / `border-inline: 3px`**，修好选择器后头会比行高一截、图标缩进也对不齐。
4. `verify-skin.mjs` 的 `groupProbe` 用的是同一条过期选择器，所以它自己先瞎了——本该由它抓到的漂移反而没报。

## 改了什么

1. **行识别改为两种形状都认**（`sidebar-core.js`）。新增 `rowButtonOf(el)`：元素自带 `panelRow` 就用它，否则在内部找 `[class*="panelRow"]`；`rowsOf(nav)` 改读 `nav.children` 过滤。旧结构（裸按钮）仍然成立，不锁死新类名。
2. **按行自己的按钮取名**。`nameOf()` 从 `rowButtonOf(row)` 读 `aria-label`，避开取消固定按钮。
3. **分组头几何跟着 shell 的 token 走**（`theme.css`）。`min-height: 32px`、`padding: 5px calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px))`、`border-inline: var(--dsh-sidebar-paint-inset, 3px) solid transparent`、`gap: var(--dsh-sidebar-label-gap, 6px)`、`background-clip: padding-box`。这组自定义属性由 sidebar root 定义并继承下来，fallback 就是今天的值。
4. **成员缩进改为相对量**：`padding-left: calc(22px - var(--dsh-sidebar-row-padding, 12px))`。成员现在是包装块，块内的行按钮已经花掉一个 row padding，所以包装块只补差额，成员字形仍落在距 nav 左缘 22px 的位置。
5. **`verify-skin.mjs` 的探针同步**：行识别两条形状都认；新增 `residentInset` / `memberInset` / `rowPad` 等按「距 nav 左缘」测量的字段；三条相关断言从「记住的像素数」改成「跟相邻常驻行比较」，这样下回 shell 再调 padding，探针报的是真差异而不是过期常量。
6. **测试**：`tests/vivy-sidebar-core.test.mjs` 增一条「行无论是否被包装都要认出来」；`tests/vivy-skin-css.test.mjs` 的头几何断言改成钉 token 关系（并显式禁止 `min-height: 36px` / `padding: 7px` 这类硬编码），另加一条成员缩进的相对量断言。

## 影响面

- 用户可见：分组头、两个分组、独立折叠、跨刷新记忆、窄栏隐藏全部恢复；分组头从 36px 收成 32px，与新的面板行等高。
- 代码面：`sidebar-core.js` 约 +8/−4 行；`theme.css` 两条规则；`verify-skin.mjs` 探针与三条断言；README 两处措辞。
- 加载方式不变：仍是 `webServer.tapIndex` 注入的一段脚本，React 树不补丁。
- 重启要求：**是**。`index.js` 在进程启动时读 `sidebar-core.js` / `theme.css` 并缓存在内存里。
- 不涉及 DSH 本体、Superagent、SurfCore、`patches/`、`cordis.patch.yml`，不需要重跑 `npm run setup`。

## 未验证

1. **端内真实渲染**：运行中实例（PID 45497）在内存里持有旧脚本，本会话由它托管，未重启。
2. **`verify-skin.mjs` 全量**：Playwright 的 chromium 未安装（`chrome-headless-shell-1228` 缺失），走 `channel: 'chrome'` 又被沙箱拒在 Chrome 的 Crashpad 目录与 ProcessSingleton socket 上。几何结论改用两条不依赖 Playwright 的路径取证：jsdom 跑真实脚本 + oil-ui 的真实 Chrome 截图，见 `verification.md`。
3. 英文界面下 `Context Insights` 的匹配仍是源码级确认。

## 备注

- 按 `AGENTS.md` §6 **未提交**。
- 一次性取证脚本在 `.artifacts/`（`dom-diag.mjs`、`group-behaviour.mjs`、`gen-geometry2.mjs`），本地缓存不入库。几何 fixture 用 shell 的**源码 CSS**（未 hash 的类名）+ 本仓 `theme.css` + rc.3 行标记，由 oil-ui 的真实 Chrome 渲染后读 `getBoundingClientRect()`。
