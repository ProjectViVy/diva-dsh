# v0.3.0 发布记录

- 版本：v0.3.0-stage-link
- 日期：2026-12-12
- 类型：实现（PENS 子模块源码 + 根仓日志）

## 改动范围

### `desktop-shell/pens`（子模块工作树，未提交）

| 文件 | 动作 |
| --- | --- |
| `stage-bus.cjs` | 新增：本地显示总线（HTTP/SSE、令牌、限速、发现文件） |
| `tools/stage-send.mjs` | 新增：发送器（state/caption/perform/speech/mouth/hold/demo/stop/health） |
| `tools/dev-bus.mjs` | 新增：不起面板单独起总线 |
| `tools/tests/stage-bus.test.mjs` | 新增：10 条单测 |
| `main.cjs` | 启动总线、传给 vidol 注册、退出关闭 |
| `vidol-window.cjs` | 打开地址追加 `#display=1&pensStage=…&pensToken=…` |
| `vidol-session.cjs` | 新增 `PENS_VIDOL_DIR` 覆盖 |
| `index.html` | 打开 DivaVidol 的 toast 改为「显示模式」 |
| `apps/diva-vidol/src/features/Stage/displayLink.ts` | 新增：解析/插值/映射纯函数 |
| `apps/diva-vidol/src/features/Stage/StageLink.tsx` | 新增：SSE 显示桥 + 字幕/状态 |
| `apps/diva-vidol/src/features/Stage/displayLink.test.ts` | 新增：11 条单测 |
| `apps/diva-vidol/src/features/Stage/index.tsx` | 显示模式：隐藏聊天/输入/操作；挂 StageLink |
| `apps/diva-vidol/src/layout/StageChrome.tsx` | 新增：显示模式不挂心形菜单 |
| `apps/diva-vidol/src/app/(stage)/layout.tsx` | 改用 StageChrome |
| `apps/diva-vidol/src/libs/vrmViewer/model.ts` | 新增 `setMouthProvider` + 外部口型优先 |

### 根仓

| 路径 | 动作 |
| --- | --- |
| `docs/logs/2026-12-pens-unified/v0.3.0-stage-link/` | 新建四件套 |
| `TODOLIST.md` | DV-PENS-012 状态/结论/下一步/未验证/日志更新 |

**没有**：提交、推送、改 `.gitmodules`、动上游三仓、动 profile/配置/依赖、动 Live2D 舞台。

## 入库注意

- 子模块 `desktop-shell/pens` 工作树脏（7 改 + 8 新），根仓 submodule 指针显示 `m`；提交时要把子模块指针算进同一件事。
- `node_modules`、`public/{assets,environments,vrma}`、`.next` 是 junction/生成物，已被 `apps/diva-vidol/.gitignore` 忽略；量产环境要按 IMPORT.md 自备。
- `artifacts/pens-stage/` 是本机验证截图（根仓 `artifacts/` 已忽略）。

## 回滚

1. 子模块：`git -C desktop-shell/pens checkout -- main.cjs vidol-window.cjs vidol-session.cjs index.html`，并删掉本轮新增的 8 个文件/目录（`stage-bus.cjs`、`tools/stage-send.mjs`、`tools/dev-bus.mjs`、`tools/tests/`、`displayLink.ts`、`StageLink.tsx`、`displayLink.test.ts`、`StageChrome.tsx`；`Stage/index.tsx`、`(stage)/layout.tsx`、`model.ts` 用 checkout 还原）。
2. 根仓：还原 `TODOLIST.md` 的 DV-PENS-012 段落，删除本日志目录。
3. 本机：删 4 个 junction、`%LOCALAPPDATA%\pens\stage-bus.json`、`artifacts/pens-stage/`；`.next` 可留（已被忽略）。

## 已知风险

- `npx tsc --noEmit` 全绿，但 Next dev 不做完整 type-check；构建前再跑一次 `next build` 更稳（本轮未跑，因为 0.7GB 级构建不在验收范围）。
- 事件 schema 目前是 v0 本地形态；MSP stage 节点接入时要逐字段对齐（已与 v0.2.0 文档对齐）。
- 令牌在 hash 里（不进服务端日志），本机地址栏可见；后续 MSP 节点走发现文件。
