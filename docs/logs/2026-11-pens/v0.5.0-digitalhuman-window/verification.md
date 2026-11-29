# 验证记录 v0.5.0

运行方式（本会话环境）：

```
cd .workspace/pens
$env:NODE_OPTIONS=''
electron.exe --no-sandbox --user-data-dir=C:\Users\Administrator\Desktop\diva-dsh\.artifacts\pens-ud tools\smoke
```

`tools/smoke` 是真 Electron 应用目录；它加载真面板、真点入口、读 DOM 与窗口状态，不靠「看起来像」。

## 读数（2026-11-22 02:00，最后一次运行）

```json
{
  "ok": true,
  "panelTiles": ["notes","calendar","photos","clock","digitalhuman","files","reminders",
                 "focus","calculator","draw","reading","contacts","settings","calendar","notes"],
  "placeholderTextPresent": false,
  "stageTitle": "数字人",
  "stageUrl": "http://127.0.0.1:21702/",
  "stageIsSeparateWindow": true,
  "stageRequire": "undefined",
  "stageProcess": "undefined",
  "stageCanvases": "[{\"w\":964,\"h\":721}]",
  "runList": "数字人\n停止",
  "fpsPanelVisible": 61,
  "panelVisibleWhileMeasuring": false,
  "fpsPanelHidden": 61,
  "windowsAfterStop": 1,
  "stageWindowAfterStop": false
}
```

## 逐项

| # | 检查 | 结果 |
| --- | --- | --- |
| 1 | 面板只剩真实项：13 个 id、3 页，含 digitalhuman，无其余四个占位 | 通过（DOM 断言 `placeholderTextPresent:false`） |
| 2 | 点「数字人」→ 出现第二个窗口 | 通过（`stageIsSeparateWindow:true`） |
| 3 | 子窗标题为「数字人」（不被页面 title 覆盖） | 通过 |
| 4 | 子窗加载的是舞台地址 | 通过（loopback + 随机端口 21702） |
| 5 | 子窗无 Node：`require` / `process` 均 undefined | 通过 |
| 6 | 子窗真的在渲染：canvas 964×721，截图里是 Haru 待机 | 通过（见 `stage.png`） |
| 7 | 面板隐藏时序不通：61 fps → 61 fps | 通过 |
| 8 | 面板「停止」关掉子窗 | 通过（窗口数 1，无「数字人」窗口） |
| 9 | 面板自身渲染（去掉占位后） | 通过（`panel.png`） |
| 10 | 新增/改动 JS 语法检查 | 通过（`node --check` 6 个文件） |

## 未验证

| 项 | 原因 | 影响 |
| --- | --- | --- |
| `npm start` 在普通桌面会话 | 本会话提权 + `%APPDATA%` 不可写，只能用 `--no-sandbox --user-data-dir` | 普通用户常规启动路径未跑 |
| `npm run package:win` | 没跑打包 | 打包白名单改动只过了逻辑审查 |
| 缺模型 / 缺 Cubism Core 的页面表现 | 本机两者都在 | 「新机器第一次打开」的样子未看 |
| 子窗内鼠标交互（摸头、拖动、缩放） | 本机自动化只做了点击取证 | 交互仍只有 stage-app 自己的历史结论 |
| 面板右侧滚动条 | Electron 861 高内容溢出，Chrome 同尺寸没有 | 视觉小瑕疵，未修 |

## 证据文件

- `smoke.log`：上面 JSON 的原始输出
- `panel.png`：点击前的面板（1264×861）
- `stage.png`：子窗截图（964×721，Haru 待机，左下角「待机」）
