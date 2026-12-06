# desktop-branding — `agent-diva-dsh` 外置品牌与视觉覆盖层

本目录用于在不修改只读上游子模块 `deepseek-harness/` 的前提下，集中管理桌面端的品牌资产与默认视觉配置。

## 如何替换

将对应文件放入本目录后，运行 `npm run build:desktop` 即可生效（缺失的文件会自动回退到上游默认资源）：

- `brand.json`：产品名（`productName`）、应用 ID（`appId`）、默认皮肤（`defaultSkin`，默认 `"diva"`）。
- `icon-windows.png`：Windows 应用、快捷方式、安装器图标（推荐 1024×1024 透明 PNG）。
- `tray-windows.ico`：Windows 系统托盘图标（多尺寸 ICO：16/24/32/48/64/256）。
- `icon-macos.png`：macOS 应用图标（可选，1024×1024 PNG）。
- `installer/`：可选覆盖 NSIS 安装/卸载向导图片（`brand.png`、`brand-2x.png`、`brand-dark.png`、`brand-dark-2x.png`、`uninstaller-sidebar.png`），构建期临时应用并在结束时自动还原上游目录。

## 主界面主题与皮肤

主工作区的配色、橙粉渐变、手写体 `DivaWenKai`、侧栏 `DIVA` wordmark 与 `VIVY心核 / VIVY工具` 分组由 `plugins/dsh-skin-manager` + `plugins/dsh-vivy-studio` 双端提供（Web 走 `tapIndex`，Desktop 走 `dsh-vivy-studio/client.js` 自动注入），无需改动上游前端代码。
