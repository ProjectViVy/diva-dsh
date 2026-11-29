# 验证记录 v0.2.0

> 只写事实：命令、预期、实际。调研类任务的「验证」= 来源可回到原文 + 本机事实可复现。

## 外部来源（抓取日期 2026-11-21）

| # | 来源 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `web_search`（DeepSeek 检索） | 用于查二手对比 | **不可用**：`DeepSeek search has no API key for "DEEPSEEK_API_KEY"`。改为官方文档 + GitHub API |
| 2 | https://raw.githubusercontent.com/electron/electron/main/docs/tutorial/custom-window-styles.md | 拿到透明窗限制原文 | 拿到原文，6 条限制（不可点穿 #1335、不可缩放、CSS blur 不作用于下层、DevTools 打开失效、Windows 不能双击最大化 PR #28207、macOS 无原生阴影） |
| 3 | https://raw.githubusercontent.com/electron/electron/main/docs/api/base-window.md | 核实 `setAlwaysOnTop` 的 level 平台 | 原文：`level` string (optional) _macOS_ _Windows_；`floating`～`status` 在任务栏下，`pop-up-menu` 以上在任务栏上 |
| 4 | https://releases.electronjs.org/release?channel=stable | 当前稳定版与 Chromium 版本 | 45.4.1 / Chromium 156.0.8078.100 / Node 24.22.3，2026-11-19 发布 |
| 5 | https://v2.tauri.app/reference/webview-versions/ | WebView2 依赖与更新策略 | 原文：WebView2「can update itself, you are guaranteed a relatively recent chromium build」；Windows 11 预装，旧系统由安装器装 |
| 6 | https://api.github.com/repos/tauri-apps/tauri/releases/latest | Tauri 当前版本 | `tauri-cli-v2.12.6` |
| 7 | https://api.github.com/repos/tauri-apps/tauri/issues/15947 | 透明置顶桌宠窗故障 | open，2026-08-30；报告者描述的形态：1440×900 透明/置顶/无装饰窗 + PixiJS 透明画布 + 频繁切换 `set_ignore_cursor_events()`；Windows 10 出现桌面壁纸/透明区变黑 |
| 8 | https://api.github.com/repos/tauri-apps/tauri/issues/16341 | Windows 11 长期透明窗变黑 | open，2026-10-20；报告者注明「未在本地复现」 |
| 9 | GitHub 检索 `repo:tauri-apps/tauri transparent window in:title state:open` | 同类 issue 数量 | 8 条（含 #13906 透明窗 resize 错位，2026-11-18 open） |
| 10 | GitHub 检索 `repo:electron/electron transparent window in:title state:open` | 反向核对 | total=2（#55099 Wayland 黑块、#38021 MAS/AMD 变红）；Windows 无对应 open |
| 11 | https://v2.tauri.app/learn/window-customization/、https://v2.tauri.app/reference/config/ | Tauri 窗口定制/配置 | 确认无边框、透明、多窗口、窗口命令与权限模型；页面较长被截断，未逐项取证 |

## 本机事实（可复现）

| # | 命令/读取 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `(Get-CimInstance Win32_OperatingSystem).Caption/.Version` | 系统版本 | `Microsoft Windows Server 2025 Standard` / `10.0.26100` |
| 2 | WebView2 Runtime 版本（注册表/Application 目录） | 是否可用及版本 | `147.0.3912.72` |
| 3 | `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` 版本 | Edge 版本 | `147.0.3912.72` |
| 4 | `chrome.exe` 版本 | Chrome 版本 | `158.0.8127.36` |
| 5 | `node -v` / `npm -v` | 工具链版本 | `v24.14.1` / `11.11.0` |
| 6 | `deepseek-harness/apps/desktop/package.json` | 本仓是否有 Electron 链路 | electron `^44.7.0`、electron-builder `^26.17.0`、electron-updater `^6.8.9`、`main: lib/main.js` |
| 7 | `.workspace/Open-LLM-VTuber-Web/src/main/window-manager.ts:56-78,187-241` | 是否有 window/pet 双模式参照 | 有：`transparent: true`、`frame: false`、`setAlwaysOnTop(true,'screen-saver')`、`setIgnoreMouseEvents(true,{forward:true})`、`setSkipTaskbar(true)`、`setFocusable(false)`、跨多显示器 `screen.getAllDisplays()` 求虚拟屏 |
| 8 | `stage-app/stage/stage.mjs:186-196` | Live2D 依赖与加载顺序 | Cubism Core → PIXI → cubism4 包，缺 Core 明确抛错 |
| 9 | `stage-app/vendor/README.md` | Cubism Core 许可 | 「专有许可，不随本仓库分发。按 Live2D 授权条款自行下载」 |
| 10 | `.workspace/Hanami/package.json` + `node_modules/@pixiv/three-vrm/package.json` | VRM 运行时版本 | `^3.1.0`，实际安装 `3.5.5`，MIT |
| 11 | `.workspace/Hanami/client/src/scene/vrmStage.ts:879` | 透明画布是否可行 | `new WebGLRenderer({ alpha: true, antialias: true })`，透明底由 CSS 承担 |

## 跑不了的验证

| 项 | 原因 | 何时补 |
| --- | --- | --- |
| Electron/Tauri 透明窗真机表现 | 本轮是只读调研，未写 demo、未装依赖 | 拍板 D1 后 M0 最小壳 demo |
| 60fps / CPU-GPU 占用 / 常驻内存 / 装包体积 | 同上 | M0，D8 六个数字 |
| 唤醒延迟（热键→窗可交互） | 同上 | M0 |
| 独占全屏游戏之上能否显示 | 需要真游戏做对照 | M0 之后 |
| Cubism 授权条款细节 | 需读 Live2D 官方条款页，本轮未做 | 实施前 |

## 反向核对

- 对「Electron 透明窗也有坑」的传闻做了反向检索：Electron 仓标题含 `transparent window` 的 open issue 只有 2 条（Wayland、MAS/AMD），与 Tauri 仓 8 条形成对照。这只作信号，不作结论。
- 对「Tauri 更省」也做了反向核对：省的是体积/内存（官方定位 + 系统 webview），代价是 Windows 合成故障与 Chromium 版本不可锁定；报告里两者都写了，没有只挑有利的一边。

## 第二轮补充取证（Tauri 深挖 + 备选与底座 SDK）

> 同一任务的两路并行取证，2026-11-21 完成；未运行任何构建。下表只记「预期 vs 实际」，完整来源清单在 `docs/research/pens-app-shell.md` §7。

| # | 目标 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | Tauri 版本基线 | 有明确 stable 版本 | **tauri 2.12.7**（crates.io，2026-11-18）；CLI 2.12.6；3.0.0-alpha.6 为预发布 |
| 2 | Windows 透明实现方式 | 官方/源码可查 | tao 源码：`DwmEnableBlurBehindWindow` + 空 blur 区域 hack；2.12 才有 `no_redirection_bitmap`（PR #15410，merged 2026-07-03） |
| 3 | 唤醒（show）是否干净 | 期望无白闪 | **#15490**：`transparent:true`+`decorations:false` 每次 `show()` 白闪，2.11.2 / wry 0.55.1 / Win10 26220 复现，以 duplicate 关闭（修复状态未确认） |
| 4 | 置顶是否可分级 | 期望有 level | **否**：只有 bool（`always_on_top` / `setAlwaysOnTop(boolean)`），无 level/z-order；`visibleOnAllWorkspaces` 在 Windows 明确 Unsupported |
| 5 | 隐藏窗节流能否关 | 期望可关 | **否**：`backgroundThrottling` 官方标注 Linux/Windows/Android Unsupported |
| 6 | 子窗口权限模型 | 期望按窗口声明 | capability 按窗口 `label`；`core:window:default` 只含 getter，create/show/hide/set-focus/start-dragging/set-ignore-cursor-events/set-always-on-top 需单独 allow；运行时新 label 不在 capability 内则前端调不动窗口 API |
| 7 | Tauri v2 是否有同类先例 | 期望有 | **有**：Utsuwa（VRM+three.js，overlay 全套窗口能力；NSIS x64 ≈63 MiB）、Meuxe（Live2D+VRM，2.11 mini widget）；Amica 是 v1.8、AIRI 桌面端是 Electron，不能给 v2 背书 |
| 8 | NW.js 能否用 | 期望能 | **不能**：0.120.0（Chromium 157）活跃，但穿透官方 experimental 且必须 `--disable-gpu` → 与 WebGL 冲突 |
| 9 | Wails v3 能力 | 期望可用 | 能力齐全（AlwaysOnTop/Frameless/BackgroundType/IgnoreMouseEvents/多窗口/托盘），但 `IgnoreMouseEvents` 是整窗开关、无 forward、无按区域命中；且需 Go 工具链 |
| 10 | Neutralino / Ultralight | 期望可用 | 均不可用：Neutralino 无多窗口/穿透 API + Win 透明命中 bug #1482 open；Ultralight 功能页未列 WebGL、2024-04 后停更、商业授权 |
| 11 | Qt / CEF | 期望可评估 | Qt 6.12.0 能力够但许可（LGPLv3/GPLv3）+ 分发 `QtWebEngineProcess`；CEF 当前版本**未核实**（cef-builds 索引陈旧），信息缺口即否决 |
| 12 | Unity / Godot / Unreal | 期望能跑双底座 | Unity 是 VRM+Live2D **官方** SDK 唯一交集（UniVRM 0.131.4 / Cubism R6_1），但透明/置顶/穿透靠第三方 `UniWindowController`；Godot 4.7.2 有逐像素透明但**无官方 Live2D SDK**；Unreal Cubism 仍 R1 beta2 |
| 13 | WebGL 门槛 | 期望浏览器语义 | three r163 起不再支持 WebGL1（当前 three 0.187.0）→ 任何壳必须给真实 WebGL2 |
| 14 | Live2D 许可 | 期望「用户自备即可」 | **更严**：Core EULA v2.1 §1.5 把「可加载任意数量模型的应用」定义为 Expandable Application，许可页单列 A 类单独申请；审批条件/费用**未取到** |
| 15 | Live2D 渲染栈现状 | 期望在维护 | **停更**：pixi-live2d-display npm 最新 0.4.0（2022-09-04）、最后 push 2024-08-20、锁 PixiJS 6；未找到可核实的官方后继 |
| 16 | 本仓 Live2D 栈实际版本 | 期望可查 | `stage-app/vendor/pixi.min.js` 内 `VERSION="6.5.10"`；`vendor/cubism4.min.js` 内 `0.4.0` |
| 17 | 原生名作是否解决透明窗 | 期望是 | VSeeFace（Unity，仅 VRM0）的「透明」是 **OBS Game Capture 的 Allow transparency**，不是窗口 alpha；VTube Studio 只做 Live2D，引擎无官方明文 |

### 第二轮后仍未核实

1. Tauri 2.12.7 + `noRedirectionBitmap` 是否真的消除 #15947/#16341/#15490 的故障（无人给结论）。
2. 高频切换穿透是否**必然**触发黑区（#15947 的根因是报告者假设）。
3. Tauri / Wails 的 `ignore_cursor_events` 是否完全不转发鼠标事件（官方文档未找到明说，报告中标为推断）。
4. Live2D Expandable Application 的审批条件、费用、免费额度。
5. Qt/Godot/Unity 的点击穿透实际行为（全部只在文档/源码层，未实测）。
6. CEF 当前版本基线。

## 第三轮补充取证（Electron 深挖）

> 同一任务的第三路并行取证，2026-11-21 完成；按 v45.4.1 tag 的 docs 与源码逐条对读。行号级来源见报告 §7。

| # | 目标 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | 透明窗 Windows 前提 | 期望只是 `transparent:true` | **还有 `frame:false`**：官方原文「On Windows, does not work unless the window is frameless」 |
| 2 | 透明窗能否缩放 | 文档说不可以 | **文档与代码冲突**：v45.4.1 文档仍写不可缩放（源码 `transparent()` 强制 `thick_frame_=false`），但 PR #49428（2026-03-16，39–42 分支）已修 win32 无边框透明窗手拖缩放，#48554 同日关闭 → **v45 只能实测** |
| 3 | Electron 有没有 Windows 透明窗未闭合问题 | 上轮检索（标题含 `transparent window`）只有 2 条非 Windows | **有**：electron#40515（部分机器透明失效、黑/灰底、与硬件加速相关，2023-11 开、45 评论、**open**）；#51662（Win11 焦点丢失白圈，以缺复现模板关闭，结论未定）→ **上一轮结论需要修正** |
| 4 | `setAlwaysOnTop` level 在 Windows 的真实语义 | 文档说「floating～status 在任务栏下，pop-up-menu 以上在任务栏上」 | 文档对，但源码看只映射 `behind_task_bar_` 一个布尔量：**`screen-saver` 不比 `floating` 更高，也没有覆盖独占全屏的保证** |
| 5 | `setIgnoreMouseEvents(forward)` 的限制 | 期望只有平台支持差异 | 官方 NOTE：**前台是提权窗口（管理员/安装器/任务管理器）时 forward 暂时失效（UIPI）**；窗口有焦点时仍收键盘事件 |
| 6 | 隐藏窗口是否仍渲染 | 期望要自己开 | 官方：`win.hide()` 即 `hidden`，`backgroundThrottling` 默认 true 会节流；要托盘常驻仍渲染必须显式 `backgroundThrottling:false`；`paintWhenInitiallyHidden:false` 会让 `ready-to-show` 永不触发 |
| 7 | 热键唤醒后能否拿到焦点 | 期望能 | **受 Win32 前台锁约束**（`SetForegroundWindow` 不能强抢），Electron 无绕过 API → 列为 M0 必测 |
| 8 | 关 GPU 是否只是慢 | 期望只是慢 | **会破坏功能**：#48064，Chromium 139 起软件模式走 DXGI/DCOMP，透明窗点击穿透失效（非官方支持行为，issue 已关闭） |
| 9 | 安全默认值与本地模型文件 | 期望可以直接读 | 默认 `contextIsolation:true` + `sandbox:true`；sandbox 下 preload 只能 `require('electron')`；官方不推荐 `file://`（等于全盘可读），建议自定义协议 `protocol.handle`（25+） |
| 10 | Electron 侧有无「独立唤醒子窗」先例 | 期望有 | **没有**：Open-LLM-VTuber 是单窗换模式；hermes-avatar 是销毁/重建窗口（Electron 44.7.0 + three-vrm 3.5.5，tray 模式销毁省 VRAM）；live2d-kanban 的第二窗口只是悬浮球 → **D3 更该选单窗双模式** |
| 11 | 打包体积有无数 | 期望有实测 | Open-LLM-VTuber-Web v1.2.0 NSIS setup.exe **96.4MB**、dmg **165.2MB**（Electron 31，不含 3D 依赖）；Electron 官方不给发行体积/内存基线 |
| 12 | 托盘/自启/热键边角 | 期望无坑 | 托盘 `guid` 在 Windows 与签名或 exe 路径绑定（换路径要换 GUID）；`openAsHidden` 在 Electron 44 移除；`globalShortcut.register()` 被占用时静默失败、返回 bool |

### 第三轮后仍未核实

1. v45 上「透明 + 用户可缩放」是否真的可用（文档 vs PR #49428 冲突）。
2. `screen-saver` 相对 `floating` 在 Win11 是否有任何可观察差异（源码层只有任务栏上/下）。
3. 能否盖住全屏独占游戏（官方零说明，需真游戏实测）。
4. 多窗口各自 WebGL 的实际上限与同时 60fps 的稳定性。
5. 热键唤醒后能否稳定拿到键盘焦点（前台锁下有推断、无实测）。
6. `backgroundThrottling:false` 下隐藏窗 3D 的实际帧率与功耗。
7. `globalShortcut` 在独占全屏/提权窗口前台时是否失效。

