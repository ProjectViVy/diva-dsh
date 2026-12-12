# PENS 显示总线 + DivaVidol 实际接线 · 汇总（v0.3.0）

- 日期：2026-12-12 (Asia/Shanghai)
- owner：lead ｜ 性质：实现（PENS 子模块 + 根仓日志）
- 触发：主人 2026-12-12「做。可以同步修改 PENS 侧的源代码，将那个 vidol 实际接线接进来。」
- 依据：`docs/research/pens-audio-bus-msp.md` v0.2.0（显示走 MSP STAGE、音频归 DIVA）

## 做成了什么

1. **PENS 主进程多了一条显示总线**（`stage-bus.cjs`）：只绑 `127.0.0.1`、一次性令牌、SSE 下发、POST 注入、限速/校验/发现文件；不依赖 Electron，可单测。
2. **面板 → DivaVidol 的真实接线**：`vidol:open` 现在给窗口地址的 **hash** 带上 `display=1`、总线地址与令牌（不进服务端日志）；`PENS_VIDOL_DIR` 可覆盖应用目录（本机用源项目依赖验证）。
3. **DivaVidol 显示模式**：hash 带 `display=1` 时隐藏心形菜单、聊天记录、输入框、操作条、设置；`StageLink` 连 SSE，把 `state/perform/speech/mouth/caption/stop` 落到 VRM。
4. **口型入口**：`Model.setMouthProvider(fn)`，每帧向外部时间轴要 0..1；没有外部时保持原有本地 `_lipSync` 行为不变。
5. **发送器**：`tools/stage-send.mjs`（state / caption / perform / speech / mouth / hold / demo / stop / health）与 `tools/dev-bus.mjs`（不起面板单独起总线）。
6. **测试**：总线 10 条（鉴权、hello、广播、坏包、限速、health、发现文件、close）；显示桥纯函数 11 条。

## 关键取舍

- **传输先本地 SSE**：不加依赖（`node:http` + `EventSource`），事件 schema 与 v0.2.0 的 `msp/stage` 逐字段一致；下一轮 MSP stage 节点只做 signal→publish 的翻译。
- **令牌放 hash**：页面请求日志看不到令牌；仍在本机地址栏可见（短时会话），后续 MSP 节点改走发现文件。
- **口型包络按音频时钟排**：`epoch → performance.now()` 一次换算，扣 `output_latency_ms`；批到 200ms；后连上的页面用「收到第一块时补时间轴」兜底。
- **舞台不出声、不采集**：这条线只传显示；音频仍在 DIVA（v0.2.0）。

## 改动文件（`desktop-shell/pens` 子模块）

新增：`stage-bus.cjs`、`tools/{stage-send.mjs,dev-bus.mjs,tests/stage-bus.test.mjs}`、`apps/diva-vidol/src/features/Stage/{displayLink.ts,StageLink.tsx,displayLink.test.ts}`、`apps/diva-vidol/src/layout/StageChrome.tsx`
修改：`main.cjs`、`vidol-window.cjs`、`vidol-session.cjs`、`index.html`、`apps/diva-vidol/src/features/Stage/index.tsx`、`apps/diva-vidol/src/libs/vrmViewer/model.ts`、`apps/diva-vidol/src/app/(stage)/layout.tsx`

## 验证（结果）

- `node --test tools/tests/stage-bus.test.mjs` → **10/10**
- `npx vitest run src/features/Stage/displayLink.test.ts` → **11/11**
- `npx tsc --noEmit` → **0 报错**
- 真实面板：CDP 调 `window.pens.openVidol()` → `{ok:true, url:"http://127.0.0.1:9124/#display=1&pensStage=…&pensToken=…"}`（30s）
- 真机截图：显示模式无 UI、字幕与「说着」状态、口型开合、停止后回「待机」且字幕清空
- 错令牌 → HTTP 401；关掉全部窗口 → 发现文件删除、Electron 退出

## 未验证 / 下一轮

- 真实 DIVA/MSP 发送路径（本轮用发送器代替）；MSP stage 节点。
- DIVA 音频宿主、音画同步精度（本机未量）、蓝牙输出延迟。
- 长时间运行、模型切换、多窗口；舞台房间/背景在本机是默认网格地面（资产可用但默认房间未加载）。
- 面板「只关面板、应用窗还开着」时 Electron 不会退（既有 `window-all-closed` 语义），要关应用窗或退出整个面板。

## 下一步（等主人验收）

面板打开「数字人 → DivaVidol」→ 跑 `node tools/stage-send.mjs hold 30` 看字幕/口型；过了把 DV-PENS-012 改 done，再进 MSP stage 节点与 DIVA 音频宿主。
