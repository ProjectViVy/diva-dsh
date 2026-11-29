# v0.2.0 PENS 独立应用外壳选型（Electron / Tauri / 其他）

- 状态：调研完成，**待主人拍板**（没有写任何实现代码）
- 范围：新增 `docs/research/pens-app-shell.md`；本日志四件套；`TODOLIST.md` 登记 DV-PENS-002
- 验证：三轮取证（Electron 深挖 / Tauri 深挖 / 备选壳体与底座 SDK），官方文档、源码、registry、release 页 60+ 处 + GitHub API 检索 4 项 + 本机 8 处代码与版本实读，逐条见 `verification.md`
- 未验证：**没有任何 demo 实测**——透明合成、唤醒延迟、60fps 帧率、常驻内存、安装包体积、独占全屏覆盖全部未量；**唤醒后能否拿到键盘焦点**未测（受 Win32 前台锁约束）；「透明+可缩放」文档与代码冲突未测；Live2D「Expandable Application」许可条款未问官方；pixi-live2d-display 无官方后继是负面结论
- 下一步：主人拍板 §6 的 D1–D10；拍板后先做 M0 最小壳 demo，用 D8 的七个数字决定是否切 Tauri
- 回滚：纯文档，删 `docs/research/pens-app-shell.md` 与本文档目录即可；无代码副作用

## 改了什么

1. 新增调研报告 `docs/research/pens-app-shell.md`：结论先行 + 口径 + 现状盘点 + 7 类候选（Electron / Tauri / NW.js / Wails / Neutralino·Ultralight / Qt·CEF / Unity·Godot·Unreal）+ 13 项能力矩阵 + 12 个卡点 + 10 条决策清单 + 参考来源（含访问日期）。
2. `TODOLIST.md` 增加 DV-PENS-002（决策闸门，waiting-user）。

## 影响面

- 用户可见：多了一份能直接拍板的选型报告；没有动任何运行中的东西。
- 依赖方：无。`stage-app`、`plugins/dsh-live2d`、3082 实例都没碰，不需要重启。
- 后续：若 D1 = Electron，实施时应复用 `deepseek-harness/apps/desktop` 的打包/签名/更新链路，而不是新造一套。

## 未验证

- 报告里所有「性能/体积/内存」都是量级或他人产物，不是本项目实测；`§0` 第 10 条已写明要先量 M0 七个数字（含唤醒后焦点）。
- Tauri 的 issue 是**别人仓库里的生产故障报告**（#16341 报告者自己注明未本地复现），不是我复现的；用它做「风险」判断合理，但不能当「必然发生」。
- **Electron 侧也有未闭合问题**：electron#40515（部分机器透明窗失效，open）；上一轮「Electron 只有 2 条非 Windows issue」的结论，本轮已修正。
- **「透明窗不可缩放」文档与代码冲突**：PR #49428 已修，但 v45.4.1 文档没改；本报告按「需实测」处理。
- **唤醒≠拿到焦点**：Win32 前台锁是 OS 行为，Electron/Tauri 都没有绕过 API；「唤醒后直接打字」只能实测，可能退化成「要点一下」。
- **Live2D 许可没问官方**：EULA §1.5 的 Expandable Application 定义读到了，但审批条件/费用/免费额度没读到——D9 需要你拍板或让我去问。
- **「Tauri/Wails 穿透时收不到 hover」是推断**：官方文档里没找到 forward 参数，不等于明确说「不支持」。
- 独占全屏游戏之上能否显示、透明窗在 AMD/Intel 不同驱动下的表现，都未测。
- pixi-live2d-display「无官方后继」是负面结论（本轮检索未找到），不排除存在未检索到的替代品。

## 备注

- 与 `pens-design.md` §16 的关系：那一节判的是 **HUD**（靠帧流 + 叠加 + 穿透），结论已是 Electron；本轮判的是**角色窗**（靠 WebGL + 透明 + 输入 + 多窗口），判据不同、结论相同。§16 里「screen-saver 层级盖全屏游戏」当时是 macOS 语义，本轮核实：Electron 的 `level` 参数在 Windows 上也有语义（`floating`～`status` 在任务栏下，`pop-up-menu` 以上在任务栏上），但独占全屏仍属未测。
- 这份报告没有把「听说 Electron 透明窗也有一堆坑」当结论：Electron 侧同名 open issue 只有 2 条（Wayland、MAS/AMD），而它的官方限制是**写在文档里的确定行为**——确定行为可以设计规避，随机的合成故障不行。这是本轮判断的核心依据。
