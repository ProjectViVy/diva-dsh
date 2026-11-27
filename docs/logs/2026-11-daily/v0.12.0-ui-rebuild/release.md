# 交付 — W0+W1

## 改动文件

| 文件 | 改动 | 行数变化 |
| --- | --- | --- |
| `plugins/dsh-daily/client.js` | CSS 常量重写（token/字号/裸值/toast 定位/940 与 680 断点）、新增控件 CSS、深色块、三个内部组件 | 4,881 → 5,061 |
| `docs/design/diva-daily-ui/skin-preview.html` | 新建：样式预览页（从 `client.js` 抽 CSS 注入，含浅/深切换与四态样例） | 新建 |
| `docs/design/diva-daily-ui/preview-shots/**` | 新建：8 张截图（1440/1280/900/680 × 亮/暗） | 新建 |
| `docs/design/diva-daily-ui/README.md` | 追加预览页与生成方式 | 编辑 |
| `docs/logs/2026-11-daily/v0.12.0-ui-rebuild/` | 新建四件套 | 新建 |
| `TODOLIST.md` | DV-UI-024 状态推进到 doing | 编辑 |

## 未改

- JSX 结构、`tests/daily-client.test.mjs`、宿主路由、左栏会话接线、vendored genui 渲染器、外壳 `theme.css`。
- 其他插件与上游三仓。

## 生效方式

- `client.js` 是客户端插件：**硬刷新浏览器（Ctrl+F5）即可**，不需要 `npm run stop/start`。
- 本轮不含宿主改动；W2 的 `/days` 路由要等收尾的统一重启才生效。

## 回滚

```
git checkout -- plugins/dsh-daily/client.js
rm -rf docs/design/diva-daily-ui   # 预览页与截图是可再生成的证据，删掉无影响
```

无数据迁移、无配置变更、无依赖变化。

## 交接

- 下一个工作包 W3（Today 全量）从这里接着改 `client.js`，`Dialog`/`ToastHost`/`Segmented`/`pushToast` 已就位，直接接线即可。
- `skin-preview.html` 的 CSS 由脚本注入，改完 `client.js` 后重跑同一段注入命令即可刷新预览（见 `docs/design/diva-daily-ui/README.md`）。
