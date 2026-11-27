# 验证记录 v0.6.1

环境同前：提权 shell + `%APPDATA%` 不可写，Electron 一律
`--no-sandbox --user-data-dir=…\.artifacts\pens-ud`。

## 1. 面板 → DivaVidol 端到端（`tools/smoke-vidol`）

```
electron --no-sandbox --user-data-dir=… tools/smoke-vidol
exit=0
```

```json
{"ok":true,
 "panelTitle":"DIVA-OLV",
 "bootSeconds":25,
 "title":"DivaVidol",
 "url":"http://127.0.0.1:31799/",
 "isSeparateWindow":true,
 "require":"undefined","process":"undefined",
 "canvases":"[{\"w\":1184,\"h\":801}]",
 "shot":484342,
 "runList":"DivaVidol\n停止",
 "windowsAfterStop":1,"vidolWindowAfterStop":false}
```

- 25 秒从点击到出画面（冷启动编译）。
- 子窗里有 1184×801 的 canvas，截图为真舞台（见 `vidol-vrm.png`）。
- `require` / `process` 均 undefined。
- 面板「停止」关窗，窗口数回到 1。

## 2. 页面内容（独立探测，dev server 热态）

```
body=舞台 设置 场景 动漫教室 31.15 m² · 55 座 公寓户型 17.94 m² · 28 座 温馨阁楼 3.34 m² · 6 座
日本教室 75.13 m² · 62 座 低多边形餐厅 46.21 m² · 29 座 乡村卧室 1.67 m² · 5 座
小咖啡馆 51.35 m² · 21 座 空舞台 收起房间，只留人物 对话记录 占位 还没聊过。…
```

七个场景全部读出，说明 `public/environments` 与 `public/assets` 被正确加载。
`stage-probe.png` 是热态截图（1184×775）：教室里站着 VRM 角色，底部「说点什么…」输入框。

## 3. 开发服务器日志（`next dev -p 3211`）

```
✓ Ready in 1343ms
○ Compiling / ...
✓ Compiled / in 21.2s (17711 modules)
GET / 200 in 21584ms
Watchpack Error (initial scan): EINVAL: lstat 'C:\pagefile.sys'
```

编译无错误；Watchpack 去扫 `C:\` 根，是噪音。

## 4. 已知噪声（不是故障）

| 现象 | 判断依据 |
| --- | --- |
| 冷启动那次 Next dev 徽标「1 error」 | 热态探测 `portals=0`、无 console error、服务器日志无编译错误 |
| `ERR_CACHE_MISS` × HarmonySans 字体 | 请求 `registry.npmmirror.com`，本机网络失败；只影响字体 |
| Watchpack `EINVAL lstat 'C:\pagefile.sys'` | 开发服务器扫描噪音，页面无影响 |

## 未验证

- 普通桌面 `npm start`；`npm run package:win`。
- 舞台互动（摸头 / 换场景 / 换动作 / 语音 / 换角色）没逐个点。
- 生产构建。
- 换机器从零复现依赖（junction 是本机取巧）。
