# v0.3.0 验收

## A. 主人手动验收（5 分钟）

前置（本机只做一次，不入库）：

```powershell
cd C:\Users\Administrator\Desktop\diva-dsh
mklink /J desktop-shell\pens\apps\diva-vidol\node_modules C:\Users\Administrator\Desktop\diva-stage-vrm\node_modules
mklink /J desktop-shell\pens\apps\diva-vidol\public\assets       .workspace\pens\apps\diva-vidol\public\assets
mklink /J desktop-shell\pens\apps\diva-vidol\public\environments .workspace\pens\apps\diva-vidol\public\environments
mklink /J desktop-shell\pens\apps\diva-vidol\public\vrma         .workspace\pens\apps\diva-vidol\public\vrma
```

启动面板（管理员 shell 要 `--no-sandbox`）：

```powershell
& C:\Users\Administrator\Desktop\diva-dsh\deepseek-harness\apps\desktop\.desktop-build\targets\win-x64\electron\electron.exe desktop-shell\pens --no-sandbox
```

步骤与判据：

| # | 操作 | 通过判据 |
| --- | --- | --- |
| A1 | 面板 → 数字人 → 点 DivaVidol | toast 写「显示模式已打开」；窗口出现 VRM（首次编译最多 4 分钟） |
| A2 | 看窗口 | **没有**心形菜单、聊天记录、输入框、右侧操作条、设置；右上角有状态点 |
| A3 | 另开终端：`cd desktop-shell\pens; node tools/stage-send.mjs hold 30` | 出现字幕「显示总线连接正常…」；状态从「待机」变「说着」；嘴持续开合 |
| A4 | `node tools/stage-send.mjs stop` | 字幕消失、嘴闭上、状态回「待机」 |
| A5 | 关掉 DivaVidol 与面板窗口 | Electron 退出；`%LOCALAPPDATA%\pens\stage-bus.json` 消失 |
| A6 | 正常模式：浏览器打开面板应用地址（不带 `#display=1`） | 心形菜单、输入框、工具栏都在（未被改动） |
| A7 | 错令牌：`$env:PENS_STAGE_URL='<总线url>'; $env:PENS_STAGE_TOKEN='wrong'; node tools/stage-send.mjs state idle` | 报 `HTTP 401 unauthorized`，舞台无变化 |
| A8 | 看证据图 | `artifacts/pens-stage/{baseline,hold,electron-vidol,normal-mode}.png` |

## B. 自动化（已跑）

| 检查 | 结果 |
| --- | --- |
| `node --test tools/tests/stage-bus.test.mjs` | 10/10 |
| `npx vitest run src/features/Stage/displayLink.test.ts` | 11/11 |
| `npx tsc --noEmit` | 0 报错 |
| Next dev 编译 | 页面 200；两次截图无控制台错误 |
| CDP 真机接线 | `openVidol()` 返回带 hash 的 URL；DivaVidol target 存在 |
| 停止 / 错令牌 / 关窗清理 | 均符合预期 |

## C. 已知边界（不算失败）

- DivaVidol 依赖与资产不在仓库里，必须按前置做 junction 或自行 `npm install --legacy-peer-deps` + 放资产。
- 舞台不出声：听声音仍归 DIVA（下一轮音频宿主）。
- 只关面板、不关 DivaVidol 时 Electron 不退出（既有 `window-all-closed` 语义）。
- 场景默认是网格地面，不是教室房间（房间/资产加载是 DivaVidol 自身行为，本轮未动）。
