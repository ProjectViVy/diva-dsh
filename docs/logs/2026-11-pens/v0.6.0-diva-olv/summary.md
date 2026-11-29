# v0.6.0 DIVA-OLV 改名 + DivaVidol 进数字人板块

- 状态：done（已提交并推送：`0a19c2b` `6a42311` `87764a9`，`main` = `87764a9`）
- 开始：2026-11-22 09:36 ｜ 完成：2026-11-22 11:05 ｜ owner: lead
- 目标（主人原话）：名字改为 DIVA-OLV；把 `lobe-vidol` 加进 pens 的数字人板块，取名 DivaVidol。

## 做了什么

### 一、整体改名（D-011）

| 位置 | 改动 |
| --- | --- |
| `index.html` | 标题、wordmark、桌面 aria-label、应用页 hint、设置抬头、随笔标签、画作下载名 → DIVA-OLV；`PENS` 出现次数 0 |
| `main.cjs` | 面板窗口 title `DIVA-OLV` |
| `package.json` | `name` `pens-ui` → `diva-olv`，`productName` `DIVA-OLV`，版本 `0.2.0`，描述注明「originally PENS」 |
| `package-win.cjs` | 产物 `dist/DIVA-OLV-win32-x64/`、`DIVA-OLV-Demo-Windows-x64.zip` |
| `README.md` / `docs/UI.md` / `docs/DECISIONS.md` | 抬头改名并备注原名；新增 D-011 |

没有改：仓库名 `pens`、文档里的 PEN/PENS 词汇、`window.pens` 桥名、`localStorage` 里的旧键（改了会丢已有笔记）。

### 二、DivaVidol（D-012）

| 位置 | 改动 |
| --- | --- |
| `apps/diva-vidol/` | `lobehub/lobe-vidol` `0.30.0`（`fa50051`）的 `git archive` 快照，1113 文件 / 8.5 MB，Apache-2.0 `LICENSE` 保留；新增 `IMPORT.md` 记来源与差异 |
| `app-window.cjs` | 新公共件：子窗行为统一（独立 partition、sandbox、无 preload、禁导航、固定标题、可覆盖尺寸） |
| `stage-window.cjs` | 瘦成 `registerAppIpc` 的一层封装，行为不变 |
| `vidol-session.cjs` | 随机 loopback 端口起 `next dev`；4 分钟没就绪就杀进程报错；缺依赖给明确提示，不偷偷装 |
| `vidol-window.cjs` | DivaVidol 窗口 1200×840，partition `persist:pens-vidol` |
| `preload.cjs` / `main.cjs` | 加 `openVidol` / `closeVidol` 两个 IPC；退出时 `stopVidol()` |
| `index.html` | 数字人页第二张卡 DivaVidol（星形图标），`runVidol()` 有「正在启动 / 已打开 / 没起来」三种提示 |
| `package-win.cjs` | 白名单加新模块与 `apps/diva-vidol`，排除 `node_modules`、`.next`、`.env` |
| `tools/smoke-vidol/` | 新的端到端冒烟：点卡 → 等 Next 起来 → 断言窗口/无 Node/页面内容 → 面板停止关窗 |

## 关键发现

- 依赖必须 `npm install --legacy-peer-deps`：上游锁 `antd ~5.18.3`，而现在 `@lobehub/icons` 的 peer 要 `antd ^5.23`。
- 装完还缺一个可选 peer：`@emotion/is-prop-valid`（`framer-motion` 的 optional peer）。缺它时页面能开，但 Next dev 左下角一直亮着「1 error」。已把它加进 `apps/diva-vidol/package.json` 依赖。
- 装依赖本身：2743 个包、约 1.5 GB、耗时 **57 分钟**（本机公网拉 tarball 每个 300–700 秒）。
- `next dev` 冷启动到可用约 20 秒（本机），不是首访才编译的那种几十秒。
- `next dev` 会把根路径重定向到 `/chat`，所以子窗最终 URL 是 `http://127.0.0.1:<port>/chat`。
- lobe-vidol 工作区那 1100 个「已修改」全是 CRLF 行尾差异（`git diff --ignore-all-space` 为空），用 `git archive` 取 HEAD 得到干净快照。

## 未验证

- 普通桌面（非提权、`%APPDATA%` 可写）下 `npm start`。
- `npm run package:win`：白名单改了，但没跑打包；`apps/diva-vidol` 进了包之后是否该带 `node_modules` 也没定（现在排除）。
- DivaVidol 里用真 Key 聊天、语音、角色切换；本机没有可用 Key。
- DivaVidol 的生产模式（`next build` + `next start`）没试。
- 两个应用同时开着时的内存与帧率没量。

## 回滚

`git checkout -- index.html main.cjs package.json package-win.cjs preload.cjs stage-window.cjs README.md docs/`，删 `app-window.cjs`、`vidol-*.cjs`、`tools/smoke-vidol/`、`apps/diva-vidol/`。日志四件套留档。
