# PENS 独立应用外壳选型：Electron 还是别的（VRM + Live2D + 可唤醒子窗口）

- 状态：调研完成，**待主人拍板**（决策清单见 §6；不拍板不实施）
- 日期：2026-11-21 (Asia/Shanghai)
- 口径：只读调研。没有写代码、没有装依赖、没有跑任何 demo；本机命令只用于读版本与读文件。
- 关联：[pens-design.md](pens-design.md) §16（桌面壳，但那是 **HUD 视角**）、`.workspace/pens/docs/DECISIONS.md`（D-005 简单主面板、D-007 舞台迁入）

---

## 0. 结论（先看这 10 条）

1. **外壳用 Electron**（v45 线；当前 stable 45.4.1，Chromium 156.0.8078.100 / Node 24.22.3，2026-11-18）。本仓已有同栈链路可直接复用：`deepseek-harness/apps/desktop` 是 Electron 44.7.0 + electron-builder 26.17 + electron-updater 6.8.9，打包、签名缓存、更新器都写好了。体积有他人实测可参照：Open-LLM-VTuber-Web（Electron 31，不含 3D 依赖）NSIS 安装包 **96.4 MB**。
2. **「完全兼容 VRM 和 Live2D」真正的闸门不是渲染，是许可**：VRM 走 `@pixiv/three-vrm` 3.5.5（MIT，peer `three>=0.137`）；Live2D 走 Cubism Core，而 Core 的专有 EULA v2.1 §1.5 把「可加载任意数量模型的应用」定义为 **Expandable Application**，Live2D 许可页把它单列为 A 类单独申请。**PENS 就是这类外壳** → 这条要单独拍板（D9），不是「用户自备 Core 就完事」。（补一句界限：5-r.5 的 **Framework** 本身按 Live2D Open Software License 开源，专有条款在 **Core** 二进制上。）
3. **Web 底座要求 WebGL2**：three r163 起不再支持 WebGL1，three-vrm 3.5.5 依赖 three（最新 0.187.0）→ 任何外壳都必须给得出真实 GPU 的 WebGL2。这一条直接砍掉「必须 `--disable-gpu` 才能穿透」的 NW.js；Electron 侧还有个反向证据：Chromium 139 起软件模式会破坏透明窗的点击穿透（#48064）。
4. **Electron 在「穿透 + 悬停恢复」这一环有独门能力，但不是免费的**：`setIgnoreMouseEvents(true, { forward: true })` 让穿透期间仍收到 `mousemove`，渲染层才能判断「指针进了角色区域 → 临时恢复可点」。Tauri / Wails 的 `ignore_cursor_events` / `IgnoreMouseEvents` 只有整窗开关、**没有 forward 语义**（本轮未找到等价官方参数，推断见 §5 K2）。代价是 Electron 自己也写了限制：**前台是提权窗口时 `forward` 会暂时失效（UIPI）**；而「热键唤醒后能不能拿到键盘焦点」受 Win32 `SetForegroundWindow` 前台锁约束，Electron 没有绕过它的 API。
5. **Tauri 2 在 Windows 的「透明 + 置顶 + 穿透切换」还没闭合**：tauri#15947（Win10 桌宠，PixiJS 透明画布，就在切换 `set_ignore_cursor_events` 时出现合成竞态，2026-08-30 起 open）、#16341（Win11 长驻透明窗变黑，2026-10-20 open）、#13906（透明窗 resize 错位，2026-11-18 open）、#15490（`transparent`+`decorations:false` 下每次 `show()` 白闪，2.11.2 复现，以 duplicate 关闭）——**正好打在「隐藏→热键唤醒」上**。且 Windows 透明实现是 DWM BlurBehind 空区域 hack，2.12 才补 `no_redirection_bitmap`（PR #15410，2026-07-03）。
   **反向核对也不能省**：Electron 同样有一条 Windows 透明窗未闭合问题——electron#40515「部分机器上透明窗直接失效（黑/灰底，与硬件加速开启相关）」，2023-11 开、45 条评论、带复现 app，**至今 open**。区别在形态：Electron 的是「特定机器/特定驱动上不透明」，Tauri 的是「透明+置顶+穿透切换时变黑」的交互型故障。
6. **但 Tauri 不是纸上方案**（上一轮我的直觉错了）：Utsuwa（VRM + three.js，Tauri v2）的 overlay 窗就是 transparent + 无边框 + alwaysOnTop + skipTaskbar + allow-set-ignore-cursor-events 全套；Meuxe（Live2D + VRM，Tauri 2.11）有 mini widget（透明 + 置顶 + skipTaskbar）。**所以问题不在「能不能做出来」，在稳定性与工程成本。**
7. **三条 Electron 官方行为必须设计进去**（不是可选项）：
   - **Windows 上透明窗必须 `frame: false`**（官方原文）；
   - **透明区本身不能点穿**，穿透要整窗 `setIgnoreMouseEvents`；
   - 「透明窗不可缩放」这条**文档与代码已经不一致**：v45.4.1 文档仍写着 `resizable:true` 可能让透明失效，但 PR #49428（2026-03-16 合并，打 39–42 分支）已修 win32 无边框透明窗的手拖缩放，**v45 上到底能不能缩放只能实测**（K1）。
8. **备选全部有硬伤**：NW.js（穿透官方 experimental 且需 `--disable-gpu`，等于放弃 WebGL）、Neutralino（无多窗口/穿透 API，Win 透明命中 bug #1482 open）、Wails v3（整窗穿透无 forward，Go 工具链）、Qt/CEF（许可与工程成本最高）、Godot（有逐像素透明但**无官方 Live2D SDK**）、Unreal（Cubism SDK 仍 R1 beta2）、Unity（VRM+Live2D 官方 SDK 唯一交集，但透明/置顶/穿透全靠第三方 Win32 插件）。
9. **还有一个底座级隐患**：stage-app 现在用的 Live2D 栈是 PIXI **6.5.10** + pixi-live2d-display **0.4.0**（vendor 内实测），而 0.4.0 停在 2022-09、仓库最后 push 2024-08、锁 PixiJS 6，没找到可替代的官方后继。这条与外壳选型无关，但会决定 Live2D 能不能长期维护（D10）。
10. **不写代码也得有数字**：拍板后先做 M0 最小壳 demo，量 7 个数（冷启、唤醒延迟、唤醒后焦点是否在窗内、透明 60fps 下的 CPU/GPU、常驻内存、安装包体积、多显示器拖动掉帧），达不到再谈换 Tauri。没这组数就下「性能够用」的结论，是猜。

---

## 1. 口径与限制

### 1.1 定义

| 词 | 本报告的定义 |
| --- | --- |
| 完全兼容 VRM | 能加载 VRM 0.x / 1.0 的 `.vrm`（glTF 2.0），表情、视线、SpringBone 可用。**不包含**「厂商原生 SDK 级」能力（例如 Unity 的 UniVRM 运行时） |
| 完全兼容 Live2D | 能加载 `.model3.json` + `.moc3` + 表情/动作/物理，走 Cubism Core。Cubism Core 为专有许可，不随仓库分发 |
| 唤醒子窗口 | 应用常驻托盘/后台 → 收到「唤醒」信号（全局热键 / 托盘 / 本地 HTTP / 语音唤醒）→ 弹出一个可交互窗口；子窗口可以是角色舞台、对话面、字幕面 |
| 完全可用 | 渲染、键鼠/触摸输入、拖动、隐藏后恢复不重启渲染、可置顶、可开关穿透、焦点不丢、多显示器可用 |

### 1.2 方法

- 官方文档原文优先，抓取日期 2026-11-21；版本号写具体（Electron 45.4.1 / Tauri 2.12.7（crates.io）/ three-vrm 3.5.5 / three 0.187.0 / Cubism Web SDK 5-r.5 / EULA v2.1 / 本机 WebView2 147.0.3912.72）。
- 仓库内证据优先：先读本仓 `stage-app/`、`deepseek-harness/apps/desktop/`，再读 `.workspace/` 的参照项目。
- GitHub issue 用 API 检索（标题 + open 状态 + 日期），只当信号，不当结论。

### 1.3 已知限制

- **`web_search` 不可用**（本机缺 `DEEPSEEK_API_KEY`），因此没有检索二手对比文章；所有外部结论都来自官方文档 / 源码 / issue / registry / release 页原文。
- **没有在 Windows 上跑过任何 Electron / Tauri demo**：性能、透明合成、独占全屏覆盖全部未实测，列进「拍板后 M0 要量的数字」。
- **Electron 文档与代码有一处已知不一致**：透明窗「不可缩放」写在 v45.4.1 文档里，但 PR #49428（2026-03-16，打 39–42 分支）已修 win32 无边框透明窗手拖缩放。本报告按「需实测」处理，不站任何一边（§5 K1）。
- **没有做 Live2D 官方许可的问询**：「Expandable Application」的审批条件、费用、免费额度，许可页正文未取到（D9 需要你或我去问官方）。
- Electron / Wails / Tauri 的「穿透时能否感知 hover」只有 Electron 有官方 `forward` 参数；另两家的否证是「官方文档里没找到」，属推断而非文档明说。
- 安装包体积 / 常驻内存没有本项目的实测数；引用的是「量级」或别人的产物（Utsuwa）并标注来源。

---

## 2. 现状盘点：本仓能直接复用什么

| 资产 | 技术栈 | 证据（实读） |
| --- | --- | --- |
| `stage-app/` | Live2D：Cubism Core + **PIXI 6.5.10** + **pixi-live2d-display 0.4.0**（vendor 内两个 bundle）；独立 HTTP 进程 + 令牌；加载顺序写死 | `stage-app/stage/stage.mjs:186-196`、`vendor/pixi.min.js` / `vendor/cubism4.min.js` 版本串 |
| `.workspace/Hanami`（花见） | React + three.js + `@pixiv/three-vrm` 3.5.5；渲染器 `new WebGLRenderer({ alpha: true, antialias: true })`（透明底由 CSS 承担） | `.workspace/Hanami/package.json`、`client/src/scene/vrmStage.ts:879` |
| `diva-stage-vrm` / `diva-live2d` | lobe-vidol 派生：Next.js 14 + `@pixiv/three-vrm` 2.1.2（历史 Web 原型） | 两个目录的 `package.json` |
| DSH 桌面壳 | Electron `^44.7.0` + electron-builder `^26.17.0` + electron-updater `^6.8.9`；已有 Windows 签名缓存、打包、上传脚本 | `deepseek-harness/apps/desktop/package.json` |
| `.workspace/Open-LLM-VTuber-Web` | Electron 31；`window` / `pet` 双模式：透明、无边框、置顶 `screen-saver`、`setIgnoreMouseEvents(forward)`、跨多显示器铺满、`skipTaskbar`、`focusable(false)` | `src/main/window-manager.ts:56-78, 187-241` |
| 本机环境 | Windows Server 2025 (10.0.26100)、WebView2 Runtime 147.0.3912.72、Edge 147、Chrome 158、Node 24.14.1 / npm 11.11.0 | 命令输出，见 `docs/logs/2026-11-pens/v0.2.0-app-shell-research/verification.md` |

两条直接可用的结论：

- **渲染代码不用重写**：stage-app 是「本地 HTTP + 令牌 + 页面」，壳只要 `loadURL`；Hanami 是同一类页面。外壳换不换，渲染层都不动。
- **窗口代码有现成参照**：Open-LLM-VTuber 的 `window-manager.ts` 几乎就是「唤醒子窗口」的参考实现（Electron 31 偏旧，且 `nodeIntegration: true` 不要照抄）。

---

## 3. 候选方案

### 3.1 Electron（推荐）

- **是什么**：自带固定版本 Chromium + Node 的桌面壳；主进程管窗口/托盘/热键，渲染进程就是普通网页。
- **怎么接**：壳只做三件事——窗口、托盘、热键；页面统一 `loadURL('http://127.0.0.1:<pens-core 端口>/')`，与浏览器打开是同一份 SPA（延续 pens-design §16.7「壳里业务代码为零」）。角色页（stage/VRM）作为 SPA 的一个路由。
- **代价**：安装包「约 100MB 量级」；常驻内存「150–300MB 量级」；两者都**待 M0 实测**。透明 + 全虚拟屏合成有持续 GPU 成本。
- **风险 / 已确认的行为**：
  - 官方限制：**Windows 上透明窗必须 `frame:false`**；透明区不能点穿；DevTools 打开时透明失效；Windows 上不能双击标题栏最大化（§5 K1/K2）。
  - 透明不是处处可靠：electron#40515（部分机器透明窗直接失效，与硬件加速开启相关，2023-11 开、45 评论、**仍 open**）；#51662（Win11 焦点丢失时透明窗外圈白块，以缺复现模板关闭，结论未定）。
  - 置顶：`setAlwaysOnTop(flag, level)` 的 `level` 官方标注 macOS+Windows，但**源码层在 Windows 只判断「任务栏之上 / 之下」**（`behind_task_bar_` 布尔量），`screen-saver` 并不比 `floating` 更高；**不提供任何覆盖独占全屏的保证**（§5 K7）。
  - 穿透：`setIgnoreMouseEvents(true,{forward:true})` 有官方 UIPI 限制——前台是提权窗口（管理员程序、安装器、任务管理器）时 `forward` 会暂时失效；窗口有焦点时仍会收到键盘事件。
  - 唤醒后的焦点：受 Win32 `SetForegroundWindow` 前台锁约束，Electron 无绕过 API（§5 K13）。
  - 隐藏态：`win.hide()` 即 `hidden`，`backgroundThrottling` 默认 `true` 会节流动画与定时器；要「托盘常驻仍渲染」必须显式关节流。另：`paintWhenInitiallyHidden:false` 会让 `ready-to-show` **永不触发**。
  - 安全默认值：`contextIsolation:true` / `sandbox:true` 是默认，且 **sandbox 下 preload 的 `require` 只能加载 `electron`**；`file://` 页面等于全盘可读，官方建议自定义协议（`protocol.handle`，25+）——「渲染层直接读本地模型文件」与默认安全模型冲突（§5 K14）。
  - 全虚拟屏透明窗的性能与多显示器 DPI（驱动相关，待测）。

- **Electron 侧的同类先例（都不是「独立唤醒子窗」）**：
  - `Open-LLM-VTuber-Web`（Electron 31）：单窗在 window/pet 两模式间切换，按 hover 组件数动态开关 ignore；
  - `hermes-avatar`（Electron 44.7.0 + `@pixiv/three-vrm` 3.5.5）：full/mini/tray 三模式，tray 模式**销毁窗口**省 VRAM，页面走本地 `http://127.0.0.1:8765`（注释说明 `file://` 会被 CORS 挡）；
  - `live2d-kanban-desktop`（Electron 22）：主窗 + 一个悬浮球第二窗口，穿透用 `setIgnoreMouseEvents(true)`（无 forward）。
  共同做法是：透明 + `frame:false` + `alwaysOnTop` + `skipTaskbar` + `hasShadow:false` + 托盘常驻 + `close → hide`。**这给了 D3 一个市场证据：单窗换模式比多窗简单，且已有三个实现都这么选。**

### 3.2 Tauri 2（备选，切换条件写死）

- **是什么**：Rust 壳 + 系统 webview（Windows 用 WebView2）。基线 **tauri 2.12.7**（crates.io，2026-11-18；CLI 2.12.6；3.0.0-alpha.6 预发布不适用）。
- **怎么接**：同一份 SPA；窗口能力用 Tauri window API + 插件（global-shortcut / autostart / single-instance）。
- **先例（不是空的）**：
  - Utsuwa（VRM + three.js，Tauri v2）：`overlay` 窗 = transparent + decorations:false + alwaysOnTop + skipTaskbar + resizable，capability 授予 `set-ignore-cursor-events` / `set-always-on-top` / `start-dragging`；NSIS x64 安装包约 **63 MiB**（v0.21.4 产物）。
  - Meuxe（Live2D + VRM，Tauri 2.11）：mini widget 由 Rust 侧 `WebviewWindowBuilder` 建，透明 + 置顶 + skipTaskbar + resizable(false)。
  - Amica 是 Tauri **v1.8**（v1 配置 schema）；AIRI 桌面端是 **Electron**（不是 Tauri）——这两个不能给 v2 背书。
- **Windows 上的硬事实与未闭合风险**：

| 项 | 事实 | 来源 |
| --- | --- | --- |
| 透明实现 | DWM `DwmEnableBlurBehindWindow` + 空 blur 区域 hack（不是 DirectComposition）；2.12 起 `no_redirection_bitmap`（`WS_EX_NOREDIRECTIONBITMAP`）压白闪 | tao 源码；PR #15410（merged 2026-07-03） |
| 唤醒白闪 | `transparent:true` + `decorations:false` 下每次 `show()` 白闪，2.11.2 / wry 0.55.1 / Win10 26220 稳定复现，issue 以 duplicate 关闭（修复状态未确认） | tauri#15490 |
| 长驻变黑 | Win11 长驻透明窗出现不透明白/黑矩形（角色仍渲染），open、needs triage、自述未本地复现 | tauri#16341 |
| 穿透切换 | 穿透 = ex-style 切换（`WS_EX_TRANSPARENT` / `WS_EX_LAYERED`），官方 issue 把这种切换列为透明合成故障的可疑触发点——**高频 toggle 是风险放大器** | tauri#15947 内对 tao 0.34.8 的分析 |
| resize 错位 | 透明窗反复 resize 后内容错位溢出，open | tauri#13906 |
| 置顶 | 只有 bool，无 level/z-order；`visibleOnAllWorkspaces` 在 Windows 明确 Unsupported | config.rs / window.ts |
| 隐藏窗节流 | `backgroundThrottling` 在 Linux/Windows/Android 官方标注 Unsupported（隐藏窗节流关不掉） | window.ts（since 2.3.0） |
| 子窗口权限 | capability 按窗口 `label`；`core:window:default` 只含 getter，`create` / `show` / `hide` / `set-focus` / `start-dragging` / `set-ignore-cursor-events` / `set-always-on-top` 都要单独 allow；**运行时新建的 label 不在任何 capability 里 → 该窗口前端调不动窗口 API** | capabilities 文档 |
| 版本锁定 | 唯一官方途径 `fixedRuntime`（+~180MB）；离线安装器 +~127MB；Evergreen 自更新且可被管理员抑制 | config.rs；MS WebView2 versioning |

- **切换/启动条件**（任一即重新评估，不凭感觉）：M0 实测安装包 > 120MB 且用户抱怨；或常驻内存 > 250MB 且压不下去；或透明窗在用户机器上出现 Electron 侧无法修复的连锁问题，而 Tauri 侧对应 issue 已关闭且 2.12+ 的 `noRedirectionBitmap` 已证明有效。

### 3.3 NW.js —— 否决

NW.js 0.120.0（Chromium 157.0.8103.39 / Node 26.12.1，2026-11-12）仍在活跃维护，透明、置顶、多窗口、托盘、全局热键都有官方 API。**但点击穿透官方标注 experimental，且必须加 `--disable-gpu`**——与 WebGL 角色渲染直接冲突，对本项目等于不可用。（另：Node 与页面同上下文，攻击面比 Electron 大。）

### 3.4 Wails v3 —— 否决

Go 后端 + 系统 WebView（Windows 仍是 WebView2）。v3.0.0（2026-10-26）已正式发布，窗口选项里有 `AlwaysOnTop` / `Frameless` / `BackgroundType`（Transparent/Translucent）/ `IgnoreMouseEvents` / `startDrag` / 多窗口 / 托盘，Windows 实现是 `WS_EX_LAYERED` + `UpdateLayeredWindow`（Transparent 走 DirectComposition）。

**短板**：`IgnoreMouseEvents` 是整窗开关，没有 forward 语义和按区域命中；「角色可点、空白穿透」要自建 Win32 命中区。加上多一套 Go 工具链、本仓零经验。**不选**。

### 3.5 Neutralino / Ultralight —— 否决

- Neutralino：系统 WebView 轻壳；有透明/置顶/无边框/`beginDrag`，**无多窗口 API、无穿透 API**；Windows 透明窗底部区域收不到鼠标的 bug #1482 仍 open（2025-11 提出，2026-03 仍在讨论）。硬需求不满足。
- Ultralight v2：自研 WebKit 派生、纯 GPU/CPU 渲染、商业定价，官方功能页未列 WebGL，仓库最后 push 2024-04-22。**无证据能跑 three-vrm / Live2D**。

### 3.6 Qt WebEngine / CEF —— 否决

- Qt 6.12.0（2026-09-30）：原生多窗口/托盘成熟，透明 `WA_TranslucentBackground`、穿透 `Qt::WindowTransparentForInput`（API 存在，本轮未逐页取证）；但 WebEngine 要额外分发 `QtWebEngineProcess` + Chromium 资源，许可是商业 / LGPLv3 / GPLv3，且 C++/QML 与 TS 前端两套栈。
- CEF 裸嵌：窗口能力全靠自己写 Win32 宿主，每个 Chromium 大版本都要跟 API；本轮连当前 CEF 版本都没核实到（官方 `cef-builds` 索引抓到的是 2022 年旧索引）——**信息缺口本身就是否决理由**。

### 3.7 Unity / Godot / Unreal —— 不推荐（除非需求变成「原生级」）

- **Unity**：唯一同时有 **官方** VRM（UniVRM 0.131.4，2026-10-19，MIT）与 **官方** Live2D（Cubism SDK for Unity R6_1，2026-10-29）的路线；但 Unity 本身**没有**透明/置顶/穿透窗口，社区标准做法是第三方 Win32 插件 `UniWindowController`（MIT，760★，2026-05-11 仍更新），多窗口还要再写原生插件。代价：包体、IL2CPP 构建链、与 agent 宿主的本地 HTTP/命名管道要另做一套。
- **Godot 4.7.2**（2026-08-18）：官方**有**逐像素透明窗（`Window.transparent` + `WINDOW_FLAG_TRANSPARENT` + 项目设置 `per_pixel_transparency/allowed`），VRM 有 `godot-vrm`（486★，2026-07-08）；但 **Live2D 没有官方 Godot SDK**（官方下载只有 Unity/Native/Web/Java/Unreal/Cocos），社区 `gd_cubism` 自 2025-04-01 停更。点击穿透未核实。
- **Unreal**：VRM4U v1.2026.11.10（UE 5.2–5.9p），Cubism SDK for Unreal 仍 **R1 beta2**（2026-09-29）；透明无边框置顶/多窗口无内建方案。工程与包体最重，路线偏早。

> 参照：两个「原生 VRM 名作」都没解决这个窗——VTube Studio 只做 Live2D（引擎未官方说明）；VSeeFace 是 Unity，只支持 VRM0，而且它的「透明」是 **OBS Game Capture 的 Allow transparency**，不是窗口本身 alpha 透明。

---

## 4. 硬需求 → 能力矩阵

> 判据：官方文档明确 + 本机有可读实现 → ✅；有 API 但有已知故障/需自己补 → ⚠️；未实测 → 标「未测」。

| # | 能力 | Electron 45.4.1 | Tauri 2.12.7 | Wails v3.1.0 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 1 | 透明无边框窗 | ✅ `transparent`（**Windows 上必须 `frame:false`**；官方限制见 K1/K2） | ⚠️ 支持，但 #15947 / #16341 / #13906 / #15490 | ⚠️ `BackgroundType`，Windows 走 DirectComposition | Electron 另有 #40515（部分机器透明失效，open） |
| 2 | 置顶 | ✅ `setAlwaysOnTop(flag, level)`；**Windows 上 level 只决定任务栏上/下** | ⚠️ bool only，无 level | ✅ `AlwaysOnTop` | 独占全屏未测（K7） |
| 3 | 点击穿透可开关 | ✅ `setIgnoreMouseEvents`，**有 `forward:true`**（前台提权窗口时失效，UIPI） | ⚠️ 整窗开关，无 forward（本轮未见官方参数） | ⚠️ 整窗 `IgnoreMouseEvents`，无 forward | 见 K2 |
| 4 | 穿透时仍能感知 hover | ✅ `forward:true` 收 mousemove | ❌ 需自建轮询/全局钩子（推断） | ❌ 同左（推断） | 决定「宠物模式」怎么做 |
| 5 | 多窗口 | ✅ `BrowserWindow`，每窗独立渲染进程 | ✅ `WebviewWindow`（+ capability label 坑） | ✅ 多窗口为一等能力 | v1 建议先单窗双模式（D3） |
| 6 | 托盘 | ✅ 内置 `Tray` | ✅ 核心 `tray-icon` feature | ✅ v3.0 发布说明 | 托盘 GUID 与 exe 路径绑定（改路径要换 GUID） |
| 7 | 全局热键 | ✅ 内置 `globalShortcut`（被占用时静默失败，`register()` 返回 bool） | ✅ 插件 | 未核实 | 唤醒信号之一（K5） |
| 8 | 开机自启 | ✅ `app.setLoginItemSettings`（`openAsHidden` 已在 Electron 44 移除） | ✅ autostart 插件 | 未核实 | — |
| 9 | 多显示器 / DPI | ⚠️ 自己算（参照 `screen.getAllDisplays()` 求虚拟屏） | ⚠️ 同 | ⚠️ 同 | — |
| 10 | WebGL2 3D 60fps | ⚠️ 未测（同 Chromium；风险在驱动/透明合成；**关 GPU 会破坏透明穿透** #48064） | ⚠️ 未测（WebView2 同血统，版本漂移） | ⚠️ 未测 | M0 量（D8） |
| 11 | 隐藏→恢复不重启渲染 | ⚠️ 需显式 `backgroundThrottling:false` 才不节流；`paintWhenInitiallyHidden:false` 会让 `ready-to-show` 永不触发；#27265（隐藏创建变不透明）v45 未核实 | ⚠️ `show()` 白闪 #15490 + 隐藏窗节流在 Windows 关不掉 | 未测 | 唤醒体验的关键（K13） |
| 12 | 打包 / 签名 / 自动更新 | ✅ 本仓已有 electron-builder + updater 链路；他人产物 96.4MB（Electron 31 无 3D） | ⚠️ 有 updater 插件，本仓无链路 | 未核实 | D7 |
| 13 | 许可 / 合规（Live2D Expandable） | 与壳无关，但先要过 D9 | 同 | 同 | K9 |
| 14 | 安全 / 本地文件访问 | ✅ 默认 `contextIsolation:true` + `sandbox:true`；**要用自定义协议**（`protocol.handle`）供模型文件，不要 `file://` | ⚠️ capability + asset protocol scope | 未核实 | K14 |
| 15 | 热键唤醒后拿到键盘焦点 | ⚠️ 受 Win32 前台锁约束，无绕过 API | 同（OS 层） | 同 | K13 |

---

## 5. 卡点（编号，能对应到候选）

| # | 卡点 | 影响 |
| --- | --- | --- |
| K1 | **透明窗「不可缩放」：文档与代码冲突**。v45.4.1 文档仍写「透明窗不可缩放，`resizable:true` 可能让透明失效」（源码层是 `transparent()` 强制 `thick_frame_ = false`），但 PR #49428（2026-03-16，打 39–42 分支）已修 win32 无边框透明窗手拖缩放，#48554 同日关闭 | 宠物窗**先按不可缩放设计**；M0 里加一项「透明+可缩放」实测，能缩放再放开 |
| K2 | **透明区不能点穿**（官方 #1335）：穿透必须整窗 `setIgnoreMouseEvents`；forward 只有 Electron 有，且**前台是提权窗口时会暂时失效（UIPI）** | 宠物模式 = 全虚拟屏透明窗 + 命中区；Electron 用 forward 收 mousemove 判定，Tauri/Wails 要自己轮询光标或全局钩子 |
| K3 | 全虚拟屏透明窗的合成成本与显存 | 多显示器是否掉帧、是否发热；备选「每屏一个窗」或「小窗跟随」 |
| K4 | VRM 与 Live2D 同窗 | 两个 WebGL 上下文/两页；v1 建议单角色底座，另一套作第二 renderer 页（three 与 Pixi 没有共享上下文的官方做法） |
| K5 | 「唤醒」信号从哪来 | 热键 / 托盘 / pens-core 本地 HTTP / 语音唤醒；壳只做窗口，信号归 core（与 pens-design §16.7 一致） |
| K6 | 穿透期间的焦点与输入语义 | 穿透时键盘焦点在别的应用；进入交互区要不要抢焦点、Esc 是否退出穿透——要有交互规范 |
| K7 | 独占全屏游戏之上是否可见 | **Electron 的 level 在 Windows 只有「任务栏上/下」一个布尔语义**（源码 `behind_task_bar_`），`screen-saver` 不比 `floating` 更高，**不提供覆盖独占全屏的保证**；Tauri 无 level。全部未实测 |
| K8 | 安全 | 不要照抄 `nodeIntegration: true`；渲染进程只经 preload 拿窗口能力，页面来源限定本地 core |
| K9 | **Live2D 许可**：可加载任意模型的壳 = Expandable Application（EULA §1.5，A 类单独申请） | 影响「PENS 能不能合法分发 Live2D 能力」；要么走申请，要么限定「只加载用户自有且已授权的模型」并写进产品边界 |
| K10 | **Live2D 渲染栈停更**：pixi-live2d-display 0.4.0（2022-09）+ PixiJS 6.5.10，最后 push 2024-08，锁 Pixi 6，无官方替代 | 长期维护风险；选项：冻结现状 / 迁到官方 Cubism Web Framework 5-r.5（自带 `CubismRenderer_WebGL`）+ 自写**集成层** / 社区 fork |
| K11 | 若选 Tauri：capability 按 label（动态窗口要预先声明）、隐藏窗节流关不掉、2.12 前的白闪 | 子窗口「完全可用」的实现要额外做权限声明与 wake 暖帧 |
| K12 | WebGL2 门槛（three r163+）；**关 GPU 反而破坏透明穿透**（electron#48064，Chromium 139 起） | 任何候选若走软件渲染/关 GPU（如 NW.js 穿透）都不可行 |
| K13 | **唤醒≠拿到键盘焦点**：Win32 `SetForegroundWindow` 有前台锁，Electron/Tauri 都没有绕过 API；另外 Electron 有焦点时穿透窗仍收键盘事件 | 「唤醒后可以直接打字」要实测；可能退化成「唤醒后需要点一下窗」——这要在验收里写清 |
| K14 | **安全默认值与本地模型文件冲突**：`sandbox:true` 下 preload 只能 `require('electron')`；官方不推荐 `file://`（等于全盘可读），要用自定义协议（`protocol.handle`）或 asset protocol | 模型/资源加载链路要按协议设计，而不是 `loadFile` 一把梭 |
| K15 | 托盘/自启的边角：Electron 托盘 `guid` 在 Windows 与签名或 exe 路径绑定（换路径要换 GUID）；`openAsHidden` 已在 44 移除；`globalShortcut` 被占用时静默失败 | 首次安装/升级路径变化时托盘图标可能建不出来；静默启动要自己实现 |

---

## 6. 决策清单（不拍板不实施）

| # | 决策 | 选项 | 推荐 | 影响面 |
| --- | --- | --- | --- | --- |
| D1 | 外壳 | Electron / Tauri / 其他 | **Electron**（v45 线，对齐 DSH 桌面壳） | 整个 app 的依赖、打包、维护 |
| D2 | 渲染归属 | 同一份 SPA（浏览器也能开）/ 壳内私有 UI | **同一份 SPA** | 壳可随时替换；换壳不换 UI |
| D3 | 子窗口形态 | 单窗双模式（window↔pet）/ 多窗（舞台+对话+字幕） | **v1 单窗双模式**，v2 再拆 | 窗口管理、焦点、显存 |
| D4 | 宠物模式交互 | 全虚拟屏 + 命中区穿透 / 固定小窗不穿透 | **全虚拟屏 + 命中区穿透**（Electron forward） | 多显示器与性能（K3） |
| D5 | 唤醒协议 | 本地 HTTP（core→app）+ 全局热键 / 宿主直接控制窗口 | **本地 HTTP + 热键**；宿主直连窗口**否决** | 边界与安全（K5/K8） |
| D6 | 角色底座顺序 | Live2D（stage-app 已跑）先 / VRM（Hanami 已跑）先 | **Live2D 先**（现成代码最多），VRM 作第二页 | 第一个可验收的 demo |
| D7 | 打包与更新 | electron-builder + NSIS + electron-updater / 其他 | **复用 DSH 桌面壳链路** | 发布、签名、自动更新 |
| D8 | M0 验收数字 | 冷启 ≤3s、唤醒 ≤300ms、唤醒后焦点是否在窗内、透明 60fps 下 CPU/GPU、常驻内存、装包体积、多显示器拖动、透明+可缩放、隐藏窗 3D 帧率 | 先量再定阈值 | 是否切 Tauri 的唯一依据 |
| D9 | **Live2D 许可路径** | ①只加载用户自有模型并写进产品边界 ②向 Live2D 申请 Expandable Application ③以 VRM 为主、Live2D 作为可选 | **先 ①，同时评估 ②**（申请条件未知，需问官方） | 能不能对外分发 Live2D 能力 |
| D10 | **Live2D 渲染栈维护** | 冻结现状（Pixi 6 + 0.4.0）/ 迁官方 Cubism Web Framework 5-r.5（自带 renderer）+ 自写集成层 / 社区 fork | **v1 冻结，v2 评估迁移** | 长期维护与升级能力 |

---

## 7. 参考（访问日期均为 2026-11-21）

### 外壳

| 来源 | 用途 |
| --- | --- |
| https://raw.githubusercontent.com/electron/electron/main/docs/tutorial/custom-window-styles.md | 透明窗官方限制原文（不可点穿 #1335、不可缩放、DevTools 失效、Windows 不能双击最大化） |
| https://raw.githubusercontent.com/electron/electron/main/docs/api/base-window.md | `setAlwaysOnTop(flag, level)`，level 标注 `macOS` `Windows`，层级与任务栏上下关系 |
| https://github.com/electron/electron/blob/v45.4.1/docs/api/structures/base-window-options.md | `transparent` 在 Windows 必须无边框；`focusable:false` 隐含 `skipTaskbar:true`；`backgroundColor` 的 `#AARRGGBB` 仅透明时有效 |
| https://github.com/electron/electron/blob/v45.4.1/shell/browser/native_window_views.cc | Windows 源码：level 只映射 `behind_task_bar_`；`transparent()` 强制 `thick_frame_=false`；`setIgnoreMouseEvents` 改 `WS_EX_TRANSPARENT|WS_EX_LAYERED` |
| https://github.com/electron/electron/pull/49428 ；https://github.com/electron/electron/issues/48554 | win32 透明窗手拖缩放修复（39–42 分支，2026-03-16），与文档「不可缩放」冲突 |
| https://github.com/electron/electron/issues/40515 | 部分机器透明窗失效（硬件加速相关，open）+ 复现 app |
| https://github.com/electron/electron/issues/48064 | Chromium 139 起关硬件加速破坏透明窗点击穿透 |
| https://github.com/electron/electron/issues/27265 ；https://github.com/electron/electron/issues/51662 | 隐藏创建变不透明（已关闭，v45 未核实）；Win11 焦点丢失白块（以缺复现模板关闭） |
| https://github.com/electron/electron/blob/v45.4.1/docs/api/browser-window.md | `setIgnoreMouseEvents` 的 forward 语义与 UIPI 限制；页面可见性/`backgroundThrottling`；`setVisibleOnAllWorkspaces` 在 Windows 是 no-op；level 取值 |
| https://github.com/electron/electron/blob/v45.4.1/docs/tutorial/security.md ；https://github.com/electron/electron/blob/v45.4.1/docs/tutorial/sandbox.md | contextIsolation/sandbox 默认值；sandbox preload 只能 require('electron')；`file://` 不推荐，用自定义协议 |
| https://github.com/electron/electron/blob/v45.4.1/docs/api/global-shortcut.md ；https://github.com/electron/electron/blob/v45.4.1/docs/api/tray.md ；https://github.com/electron/electron/blob/v45.4.1/docs/api/app.md | 热键被占用静默失败；托盘 GUID 与 exe 路径绑定；`setLoginItemSettings` 与 `openAsHidden` 移除；单实例锁 |
| https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setforegroundwindow | Win32 前台锁：用户正在别的窗口时无法强制前台 |
| https://github.com/Nurulaev/hermes-avatar | Electron 44.7.0 + three-vrm 3.5.5 的 VRM 桌宠先例（tray 模式销毁窗口、本地 HTTP 供页面） |
| https://github.com/JimHans/live2d-kanban-desktop | Electron 22 + Live2D 先例（主窗 + 悬浮球第二窗口） |
| https://github.com/Open-LLM-VTuber/Open-LLM-VTuber-Web/releases/tag/v1.2.0 | 安装包实测：NSIS setup.exe 96.4MB / dmg 165.2MB（Electron 31，不含 3D 依赖） |
| https://releases.electronjs.org/release?channel=stable | Electron 稳定版 45.4.1（Chromium 156.0.8078.100 / Node 24.22.3，2026-11-18） |
| https://v2.tauri.app/reference/webview-versions/ | WebView2 自更新、Windows 11 预装；Chromium 版本不可锁定 |
| https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/versioning | WebView2 Evergreen 更新策略、管理员可抑制更新、官方建议 feature-detect |
| https://v2.tauri.app/security/capabilities/ | capability 按窗口 label、多 capability 合并、远程页 url 规则 |
| https://v2.tauri.app/concept/size/ | Tauri 只给优化项（lto/strip/opt-level=s/codegen-units=1），不给基线数字 |
| https://github.com/tauri-apps/tauri/pull/15410 | `no_redirection_bitmap`（WS_EX_NOREDIRECTIONBITMAP）2.12 引入 |
| https://github.com/tauri-apps/tauri/issues/15490 | 透明+无边框下每次 show() 白闪 |
| https://github.com/tauri-apps/tauri/issues/15947 | Win10 桌宠透明置顶窗在切换穿透时变黑（open，2026-08-30） |
| https://github.com/tauri-apps/tauri/issues/16341 | Win11 长驻透明窗变黑（open，2026-10-20） |
| https://github.com/tauri-apps/tauri/issues/13906 | 透明窗反复 resize 内容错位（open，2026-11-18） |
| https://raw.githubusercontent.com/tauri-apps/tauri/dev/crates/tauri-utils/src/config.rs | 配置字段：transparent / always_on_top / skip_taskbar / noRedirectionBitmap / webviewInstallMode |
| https://github.com/tauri-apps/tao/blob/dev/src/platform_impl/windows/window.rs | Windows 透明走 DWM BlurBehind 空区域（tao 源码） |
| https://nwjs.io/versions.json | NW.js 0.120.0（Chromium 157.0.8103.39 / Node 26.12.1，2026-11-12） |
| https://docs.nwjs.io/References/Manifest%20Format/ | NW.js 穿透 experimental 且需 `--disable-gpu` |
| https://raw.githubusercontent.com/wailsapp/wails/v3.1.0/v3/pkg/application/webview_window_options.go | Wails v3 窗口选项（AlwaysOnTop/Frameless/BackgroundType/IgnoreMouseEvents） |
| https://raw.githubusercontent.com/neutralinojs/neutralinojs.github.io/main/docs/api/window.md | Neutralino 无多窗口/穿透 API |
| https://github.com/neutralinojs/neutralinojs/issues/1482 | Neutralino Windows 透明窗命中测试 bug（open） |
| https://ultralig.ht/ ；https://api.github.com/repos/ultralight-ux/Ultralight | Ultralight 无 WebGL 证据、2024 后停更、商业授权 |
| https://wiki.qt.io/Qt_6.12_Release ；https://www.qt.io/licensing/open-source-lgpl-obligations | Qt 6.12.0 与许可（商业/LGPLv3/GPLv3） |
| https://doc.qt.io/qt-6/qtwebengine-overview.html | QtWebEngineProcess 需随包分发 |
| https://github.com/vrm-c/UniVRM/releases/tag/v0.131.4 ；https://github.com/Live2D/CubismUnityComponents/releases/tag/5-r.6.1 | Unity 侧官方 VRM/Live2D SDK 版本 |
| https://github.com/kirurobo/UniWindowController | Unity 透明/置顶靠第三方 Win32 插件 |
| https://github.com/godotengine/godot/releases/tag/4.7.2-stable ；https://raw.githubusercontent.com/godotengine/godot/4.7.2-stable/doc/classes/Window.xml | Godot 逐像素透明窗 API |
| https://www.live2d.com/en/sdk/download/web/ | Live2D 官方 SDK 列表（无 Godot） |
| https://github.com/ruyo/VRM4U/releases/tag/v1.2026.11.10 ；https://www.live2d.com/en/sdk/download/unrealengine/ | Unreal 侧 VRM4U 与 Cubism R1 beta2 |

### 底座 SDK 与先例

| 来源 | 用途 |
| --- | --- |
| https://registry.npmjs.org/@pixiv/three-vrm/latest | three-vrm 3.5.5（2026-07-09，MIT，peer three>=0.137） |
| https://github.com/mrdoob/three.js/wiki/Migration-Guide ；https://registry.npmjs.org/three/latest | three r163 移除 WebGL1；three 0.187.0 |
| https://github.com/Live2D/CubismWebFramework/releases/tag/5-r.5 | Cubism Web SDK 5-r.5（2026-04-02） |
| https://raw.githubusercontent.com/Live2D/CubismWebFramework/5-r.5/README.md | Framework 5-r.5：兼容 Cubism 5.3；组件含 effect/id/math/model/motion/physics/**rendering**/type/utils；**不含 Core**（需从 SDK 单独下载） |
| https://raw.githubusercontent.com/Live2D/CubismWebFramework/5-r.5/src/rendering/cubismrenderer_webgl.ts | 文件头声明受 **Live2D Open Software License**（与 Core 的专有 EULA 不同）；确认官方 renderer 存在（52KB） |
| https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html | EULA v2.1（2025-02-03），§1.5 Expandable Application 定义 |
| https://www.live2d.com/en/sdk/license/expandable/ | 许可页把 Expandable Applications 单列 A 类（正文未取全） |
| https://docs.live2d.com/en/cubism-sdk-manual/platform/ | Web SDK 平台支持表 |
| https://registry.npmjs.org/pixi-live2d-display/latest ；https://api.github.com/repos/guansss/pixi-live2d-display | 0.4.0（2022-09-04）、最后 push 2024-08-20、锁 PixiJS 6 |
| https://github.com/JuiceBoxxGames/utsuwa ；https://api.github.com/repos/JuiceBoxxGames/utsuwa/releases/latest | Tauri v2 VRM overlay 先例 + NSIS x64 约 63 MiB |
| https://github.com/meet447/Meuxe/blob/main/src-tauri/src/window.rs | Tauri 2.11 Live2D+VRM mini widget 先例 |
| https://github.com/Open-LLM-VTuber-Web/... （本仓 `.workspace/Open-LLM-VTuber-Web/src/main/window-manager.ts`） | Electron window/pet 双模式参考实现（Electron 31） |
| https://www.vseeface.icu/ | VSeeFace 为 Unity、仅 VRM0、「透明」实为 OBS Game Capture |
| 本仓 `stage-app/vendor/pixi.min.js`（VERSION="6.5.10"）、`vendor/cubism4.min.js`（0.4.0） | 现有 Live2D 栈的实际版本 |
| 本仓 `deepseek-harness/apps/desktop/package.json` | 本仓 Electron 版本与打包/更新链路 |
