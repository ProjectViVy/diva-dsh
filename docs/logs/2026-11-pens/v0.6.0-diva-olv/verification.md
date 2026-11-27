# 验证记录 v0.6.0

环境：Windows 提权 shell + `%APPDATA%` 不可写，所以 Electron 一律带
`--no-sandbox --user-data-dir=C:\Users\Administrator\Desktop\diva-dsh\.artifacts\pens-ud`。

## 1. 数字人（回归，重构后用 `tools/smoke`）

```
electron --no-sandbox --user-data-dir=… tools/smoke
exit=0
```

```json
{"ok":true,
 "panelTiles":["notes","calendar","photos","clock","digitalhuman","vidol","files","reminders","focus","calculator","draw","reading","contacts","settings","calendar","notes"],
 "placeholderTextPresent":false,
 "stageTitle":"数字人","stageUrl":"http://127.0.0.1:10566/","stageIsSeparateWindow":true,
 "stageRequire":"undefined","stageProcess":"undefined",
 "stageCanvases":"[{\"w\":964,\"h\":721}]",
 "runList":"数字人\n停止","fpsPanelVisible":61,"fpsPanelHidden":61,
 "windowsAfterStop":1,"stageWindowAfterStop":false}
```

面板日志里同时读到 `panel title=DIVA-OLV`——改名生效。

## 2. DivaVidol（`tools/smoke-vidol`）

```
electron --no-sandbox --user-data-dir=… tools/smoke-vidol
exit=0
```

```json
{"ok":true,
 "panelTitle":"DIVA-OLV",
 "bootSeconds":22,
 "title":"DivaVidol",
 "url":"http://127.0.0.1:57619/chat",
 "isSeparateWindow":true,
 "require":"undefined","process":"undefined",
 "bodySample":"LobeVidol Ctrl F 莉莉娅 默认助手 哈喽，亲爱的主人！我是你的私人助理 莉莉娅…",
 "runList":"DivaVidol\n停止",
 "windowsAfterStop":1,"vidolWindowAfterStop":false}
```

- 22 秒从点击到能用（热缓存下的 `next dev`）。
- 页面真的是 DivaVidol 的聊天界面：左侧角色列表、默认角色「莉莉娅」、底部输入框、免责声明。
- 子窗 `require` / `process` 都是 `undefined`。
- 面板「停止」后窗口数回到 1，DivaVidol 窗口不在。

## 3. 面板两张卡

`panel-digitalhuman.png`：数字人页两张卡（数字人 / DivaVidol），14 个入口、3 页。

## 4. 截图

- `panel-renamed.png`：改名后的面板首页（wordmark DIVA-OLV）
- `panel-digitalhuman.png`：数字人页两张卡
- `vidol.png`：DivaVidol 子窗（1184×801）

## 5. 修掉的一个真错误

第一次跑 DivaVidol 时 Next dev 左下角一直显示「1 error」。控制台原文：

```
Module not found: Can't resolve '@emotion/is-prop-valid'
  in …/apps/diva-vidol/node_modules/framer-motion/dist/es/render/dom/utils
```

`framer-motion` 把它列成 optional peer，`--legacy-peer-deps` 不会自动装。装上之后重跑，
截图里不再有错误提示。

## 未验证

| 项 | 原因 |
| --- | --- |
| 普通桌面 `npm start` | 本会话必须 `--no-sandbox` + `--user-data-dir` |
| `npm run package:win` | 没跑；`apps/diva-vidol` 的打包策略（是否带 node_modules）未定 |
| 真 Key 聊天 / 语音 / 换角色 | 本机没有可用的模型 Key |
| 生产模式 `next build` + `next start` | 没试，当前固定走 `next dev` |
| 两个应用同时开着的内存/帧率 | 没量 |
| 面板右侧滚动条 | 老问题，未修 |
