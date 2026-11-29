# 移植母版（只读）

`daily-workbench-v1.html` —— 主人给的「diva. 日常助手工作台」高保真原型，**本目录下唯一文件，等于母版**。给智能体团队移植时的唯一参照物。

| 项 | 值 |
| --- | --- |
| 来源 | `.artifacts/dsh-home/attachments/v1/files/28/28c01433…/index.html`（沙箱附件，会被清理，故另存于此） |
| 大小 | 210,672 字节 |
| 行数 | 5,502 |
| sha256 | `28c01433ba507697d6953946429ca0fc81afac19919574a3604b7512c956c27d` |
| `<title>` | `diva. 日常助手工作台` |
| 拷贝校验 | `Get-FileHash` 源与副本一致；首行 `<!DOCTYPE html>`、末行 `</html>` |
| 保存于 | 2026-11-26 03:3x |

**用途**：视觉与结构的移植母版（配色、排版尺度、组件形态、四页骨架、四个 dialog、Cmd+K、toast、深色 token、响应式断点）。
**不是**：字段来源、接口契约、数据形状的依据——那部分是演示数据，以 `plugins/dsh-daily/client.js` 与宿主路由为准（见 `docs/research/diva-daily-ui/coverage-matrix.md`）。

---

## 给移植团队的六条硬规矩

1. **只抄 `.dl` 作用域内的规则。** 母版自带 global reset 与 `.od-*` 体系；整段搬进 `client.js` 会污染宿主侧栏。搬之前把选择器逐个加 `.dl`（或 `.dl-` 前缀类）限定。
2. **本文件只读，不许改。** 要改设计就改 `client.js`——母版改了就失去「同一参照物」的作用。若确需新版本，另存 `daily-workbench-v2.html` 并在上表补一行来源。
3. **母版里的数据全是演示。** 「今天」三块不读数据（`renderTodayNeedsLive` 4173 / `renderTodayNextLive` 4352 / `renderTodayBriefLive` 4393），日期靠 `TODAY_ISO='2026-11-25'`（2732）与内存 `dayArchive`（2734）。任何字段名、任何计数都不可信。
4. **字体走系统回退。** 母版的 Anthropic Serif/Sans 不可分发；中文标题用 600 字重，正文用系统栈。
5. **断点要重算。** 母版按整页视口定 960/639（`2002`/`2026`）；我们嵌在宿主主区，实际更窄，取 940/680 并补 ≤680 单栏。
6. **母版没有 loading 与错误态。** 状态族（loading/failed/empty/ready）以现有 `client.js` 为准，母版只提供「有数据」的样子。

## 关键锚点（行号以本文件为准；母版一旦被替换需重算）

| 内容 | 位置 |
| --- | --- |
| CSS 总区 | `8-2043` |
| token（亮色） | `8-166` |
| token（暗色） | `167-199` |
| 布局/外壳 | `~200-380`；断点 `2002`（960）、`2026`（639） |
| `.btn` 七变体 | `381-388` |
| `.badge` 六态 | `575-593` |
| 月历弹窗 | `2612-2642`（CSS `1709-1923`、渲染 `3782-3970`） |
| Cmd+K 弹窗 | `2645-2662`（逻辑 `5165-5294`） |
| 六路配置弹窗 | `2665-2707` |
| toast | `3490-3496` |
| Today 三块（写死） | `4173` / `4352` / `4393` |
| 左栏对话（340ms 定时器，非流式） | `5441-5468` |

## 预览页（`skin-preview.html`）

`skin-preview.html` 是**验证纸墨用的样式预览页**，不是真实面板、不含真实数据：它把 `client.js` 的 CSS 常量原样注入，再摆一套样例 DOM（对话栏 + 台账 + 四态样例 + 分段器 + toast），右上角可切浅/深色，`?theme=dark` 直接进深色。

改完 `client.js` 后，一条命令刷新预览（抽 CSS 常量 → 覆盖最后一个 `<style>` 块，含 `--dl-canvas` 与花括号配平校验，校验不过就不写文件）：

```powershell
node docs/design/diva-daily-ui/preview.mjs
```

只看是否同步、不写文件：

```powershell
node docs/design/diva-daily-ui/preview.mjs --check
```

截图（每期交付都要出这四张）：

```powershell
oil_ui_shoot --target docs/design/diva-daily-ui/skin-preview.html --size "1440x900,900x700,680x900" --out docs/design/diva-daily-ui/preview-shots
```

已出图：`preview-shots/v2/page-1440x900.png`、`v2/page-900x700.png`、`v3-680.png`、`v2-dark/page-1440x900.png`、`v2-dark/page-680x900.png`。

## 相关文档

- 逐段盘点：`docs/research/diva-daily-ui/prototype-inventory.md`（727 行，含每个 stage 的字段反推）
- 应用分析：`docs/research/diva-daily-ui/apply-to-daily.md`
- 开发计划（已拍板）：`docs/research/diva-daily-ui/coverage-matrix.md` §5 + 本仓 `TODOLIST.md` 的 `DV-UI-024`
- 实施进度与证据：`docs/logs/2026-11-daily/v0.12.0-ui-rebuild/`
- 现状实现：`plugins/dsh-daily/client.js`（5,061 行，CSS 在 `126-~660`）
