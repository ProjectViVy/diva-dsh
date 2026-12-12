# v0.3.0 验证

实现轮。所有命令均在本机实际执行；未提交 git。

## 1. 总线单测

```
cd desktop-shell/pens
node --test tools/tests/stage-bus.test.mjs
```

预期：10 条全绿。
实际：`tests 10 / pass 10 / fail 0`（鉴权、hello、广播、坏包、speech 校验、坏 JSON/大 body、限速 429、health、发现文件写入/清理、close 幂等）。

## 2. 显示桥纯函数测试

```
cd desktop-shell/pens/apps/diva-vidol
npx vitest run src/features/Stage/displayLink.test.ts
```

预期：全绿。
实际：`11 tests passed`（首轮 1 条用例期望写错：追加块在 cutoff 之后被清空；修正用例后全绿——是测试写错，不是实现错）。

## 3. 类型检查

```
cd desktop-shell/pens/apps/diva-vidol
npx tsc --noEmit --pretty false
```

实际：无 TypeScript 报错（只有 npm 的 4 条无关 warning）。

## 4. 页面编译 + 显示模式（无 Electron）

```
node node_modules/next/dist/bin/next dev -p 3100 -H 127.0.0.1
node tools/dev-bus.mjs
```

- `GET http://127.0.0.1:3100/` → 200（76,528 字节），Next 首次编译通过。
- `oil_ui_shoot` 打开 `http://127.0.0.1:3100/#display=1&pensStage=…&pensToken=…`：
  - 截图 `artifacts/pens-stage/baseline.png`：VRM 正常渲染，无聊天/输入/心形菜单，右上角绿点 +「待机」。
  - 跑 `node tools/stage-send.mjs hold 90` 后再截 `artifacts/pens-stage/hold.png`：字幕出现、状态「说着」、口型有开合。
  - 两次截图 `domHints` 都是「没有控制台错误、横向溢出或加载失败的图片」。

## 5. 真实面板接线（Electron + CDP）

```
electron.exe desktop-shell/pens --no-sandbox --user-data-dir=… --remote-debugging-port=9222
```

- 启动后 `%LOCALAPPDATA%\pens\stage-bus.json` 出现：`{pid:20076, port:56655, token:…}`。
- CDP `Runtime.evaluate("window.pens.openVidol()")`，awaitPromise：
  - 30s 返回 `{ok:true, url:"http://127.0.0.1:9124/#display=1&pensStage=http%3A%2F%2F127.0.0.1%3A56655&pensToken=55b3…"}`。
  - CDP target 列表出现 DivaVidol（URL 带 hash）与 PENS 面板。
- 对真实 DivaVidol 窗口 `Page.captureScreenshot`：`artifacts/pens-stage/electron-vidol.png`（1184×801）显示字幕、绿点「说着」、口型开合、无 UI chrome。

## 6. 失败路径

- 错令牌：`PENS_STAGE_URL=http://127.0.0.1:56655 PENS_STAGE_TOKEN=wrong-token node tools/stage-send.mjs state idle` → 退出码 1，`[stage-send] state 被拒绝（HTTP 401）：unauthorized`。
- `stop`：发送后截图（`electron-vidol.png` 覆盖）字幕清空、状态「待机」、口型归零、回到中性。
- 关窗清理：关掉面板与 DivaVidol 两个 target 后，发现文件 `stage-bus.json` 消失，Electron 进程退出，9222 端口关闭。

## 7. 正常模式回归

`oil_ui_shoot http://127.0.0.1:9124/`（无 hash）：心形菜单、右侧工具栏、输入框「说点什么…」、麦克风按钮都在 → 普通模式未被破坏。

## 8. 环境准备（本机、不入库）

```
mklink /J desktop-shell\pens\apps\diva-vidol\node_modules C:\Users\Administrator\Desktop\diva-stage-vrm\node_modules
mklink /J desktop-shell\pens\apps\diva-vidol\public\assets       .workspace\pens\apps\diva-vidol\public\assets
mklink /J desktop-shell\pens\apps\diva-vidol\public\environments .workspace\pens\apps\diva-vidol\public\environments
mklink /J desktop-shell\pens\apps\diva-vidol\public\vrma         .workspace\pens\apps\diva-vidol\public\vrma
```

`node_modules`、`public/assets|environments|vrma`、`.next` 都在 `apps/diva-vidol/.gitignore` 里；子模块 `git status` 只有源码改动。

## 9. 备注

- `job_kill` 对 `node tools/stage-send.mjs hold` 只结束了 pwsh 包装，node 子进程仍在（Windows 下的已知工具差异）；验证里用 `Stop-Process` 结束，不是产品问题。
- 只关面板窗口、DivaVidol 还开着时 Electron 不退出（`window-all-closed` 只在所有窗口关闭时触发）——既有行为，本轮未改。
- 未测：真实 MSP/DIVA 路径、音画同步数值、长时运行、模型/房间切换。
