# verification — diva 插件顶部栏兼容

全部命令在仓库根目录执行；浏览器证据在本目录 `evidence/`。

## 1. 自动化测试

| 命令 | 结果 |
| --- | --- |
| `npm test` | **1646 项 / 1637 过 / 0 失败 / 9 跳过**，exit 0（改动前基线 1646/1637/0/9，与本轮一致） |
| `node --test tests/surfcore-integration.test.mjs` | 25 / 25（含「面板适配器接受 CRLF、拒绝不兼容客户端」） |
| `node --test tests/vivy-skin-css.test.mjs tests/vivy-sidebar-core.test.mjs` | 19 / 19 |
| `node --test tests/evolution*.test.mjs tests/dream-evolution.test.mjs tests/laputa-panel.test.mjs` | 130 / 130 |
| `node --test tests/mempalace-*.test.mjs tests/memory-archive-outbox.test.mjs` | 40 / 40 |
| `node --check` 五个改动过的 `client.js` | 全部通过 |

没有测试断言旧的蓝色渐变字面量（已核对 `tests/` 与各插件测试），所以这些改动不需要改测试。

## 2. 逐像素测量（1440×900，diva 皮肤）

取顶栏左侧固定点 `x=320`，`y=6`（顶栏内、避开文字）：

| 面板 | 改前 RGB | 改后 RGB | diva 纸面 `--dsw-alias-bg-base` |
| --- | --- | --- | --- |
| 记忆宫殿 `dsh-mempalace` | (235,239,248) 冷蓝 | (252,236,234) 暖 | (255,253,250) |
| 人格 `dsh-laputa` | (246,240,246) 冷紫 | (252,236,234) 暖 | (255,253,250) |
| 进化 `dsh-evolution` | (235,239,248) 冷蓝 | (252,236,234) 暖 | (255,253,250) |
| 记忆卡片 `dsh-memory` | (235,239,248) 冷蓝 | (252,236,234) 暖 | (255,253,250) |
| 我看到了 `dsh-see-now` | (235,239,248) 冷蓝 | (252,236,234) 暖 | (255,253,250) |
| SurfCore（隔离实例） | (232,238,248) 冷蓝 | (252,236,234) 暖 | (255,253,250) |
| 上下文洞察 `dsh-context`（隔离实例） | (241,243,245) 冷灰 | (255,253,250) 纸面 | (255,253,250) |

测量脚本：`artifacts/diva-topbar/px.mjs`（ffmpeg 解 RGBA 后取点）。截图逐张人工看过。
`evidence/` 里留三组代表图（顶栏裁切、`.jpg`）：`before-mempalace` / `after-mempalace`（五个插件同类，取其一）、
`before-surfcore` / `after-surfcore`、`before-context` / `after-context`。全尺寸原图在 `artifacts/diva-topbar/`（本机缓存，不入库）。

## 3. 真面板 vs 隔离实例

- 五个插件面板（`client.js` 由服务端按文件下发）：**在真实 3082 实例上**改前/改后各截一次（五个面板都截了，`evidence/` 留一份代表图）。
- `theme.css` 与 SurfCore 适配器：在进程启动时读取/生成，不能热更，因此在**隔离实例**验证：
  - `.artifacts/diva-verify-home`，profile `diva-verify`，端口 3093，独立 `DSH_HOME`，`preferences.json` 预置 `activeId: "diva"`；
  - 复制真实 profile 的 26 个 bundle 与 `node_modules` 链接，只把端口 3082→3093；
  - 验证后实例已停、端口已释放、隔离 home 已删（`rm -rf .artifacts/diva-verify-home`，属 `.gitignore` 内的缓存，不涉及仓库内容）；
  - 全程未停 3082：验证前后 `curl http://127.0.0.1:3082/` 都是 401（需要在跑的认证），证明真面板没被碰。

隔离实例里另外确认：注入后的文档含 `data-dsh-skin', "diva"`，且主题样式表里带新加的 `.lc-ov-page` 规则。

## 4. 未验证（照实列出）

- **3082 重启后的观感**：本轮改了启动期注入的 CSS 与生成文件，重启前真面板仍是旧样式。主人 `npm run stop && npm start` 后需再看一眼。
- **深色皮肤与四个 oh-dsh 调色板**：只逐像素验了 diva。改动方向是「读品牌 token」，理论上六个皮肤都跟随，但没有逐个截图。深色下 `color-mix` 的 10%/5% 透明度是否够看，未量。
- **窄窗**：1440×900 单一视口，未测 <1080px 的顶栏换行。
- **SurfCore 隔离实例的一个 404**：`/dsh-surfcore/api/memory-card`——隔离 profile 没带那份运行时数据，与本次改动无关，真面板上没有这条错误。
- **`npm run setup:surfcore` 未在停服状态下跑**：它要求先 `npm run stop`。本轮改用直接调用 `ensureSurfcoreAdapter(process.cwd())` 重新生成，已确认生成文件里是新规则；正式流程仍以 `npm run setup:surfcore` 为准。
