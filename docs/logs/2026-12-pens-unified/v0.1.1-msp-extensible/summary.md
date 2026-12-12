# PENS 单口方案 · v0.1.1：MSP 可扩展前提下的修订

- 日期：2026-12-12 (Asia/Shanghai)
- owner：lead ｜ 性质：只读调研修订（**零代码/配置/profile 改动**）
- 触发：主人 2026-12-12 01:1x「MSP 协议我们在维护，所以的话想要什么我们可以加。」

## 前提变化

v0.1.0 的 D9 推荐「不扩 MSP 协议」，依据是「MSP 是第三方协议、fork 成本归我们」（`pen-two-channel-standard.md` §5.6）。主人确认 MSP 由我们维护后，这条依据消失；D9 改为「分批扩，但只扩传输级原语」。

## 修订内容（写进报告 §12 与相关小节）

1. **原则**：可以加，但只加传输级原语；能力语义仍归 PENS。能加 ≠ 该加——协议是公共层，每一笔都由第三方应用承担。
2. **扩展清单**：
   - **E1 安全**（P0）：HELLO 认证 token、manifest `auth`/`grants`、tool `actionClass`、错误码 `unauthenticated/denied`、声明文件只放 `token_ref`。`none` 模式保底；`patterns:["msp/auth"]` 协商。
   - **E2 任务正式化**（P1）：`task_start/task_state/task_cancel/input_required` + artifact 引用，五态与 MCP Tasks 对齐；dsh-msp 的启发式句柄退役。
   - **E3 流式/二进制分帧**（P2，按需）：`stream_open/data/end/cancel`，JSON 头 + 二进制体；只在接第三方 AV 节点时做。
   - **E4 资源/技能清单**（P2，可延后）：manifest `resources[]`/`skills[]` + `resource_list/read`，只服务内容、不做安装。
   - **E5 信号订阅与 payload schema**（P2，可延后）：`subscribe/unsubscribe` + `payloadSchema`。
3. **明确不加**：UI/渲染、技能安装/版本、人格/记忆、中心 broker、每应用动作集。
4. **兼容与版本**：新 pattern 即新能力，`manifest.patterns` 声明；不改旧 pattern 语义；旧 `none` 模式保留；新 revision + 兼容声明。
5. **对方案的影响**：D2 不变；P0 加 E1 规格；P1 加 E1 落地 + E2；E3/E4 按需。「PENS 单口」不变。
6. **新增决策**：D12 扩展批次（E1→E2→按需）、D13 扩展落点（改上游 vs fork）、D14 流式音频（先本地 WS）。

## 证据

- `dsh-msp/lib/msp.js` 的 `minimalManifest()`：`patterns`、`patternMetadata`、`resources`、`prompts` 字段已存在（扩展槽）；`tools: []`。
- `dsh-msp/lib/msp.js` 分派 `default: /* 其它类型：忽略 */` → 新帧类型向后兼容。
- `pen-two-channel-standard.md` §5.6 的「三个前提」中「MSP 安全模型转 ✅」正是 E1 要解决的事。
- MSP 官网「Every layer is extensible」与「trust equal to reachability」并列——扩展该先修信任。

## 下一步

等主人拍 D1–D14（可只回「按推荐来」= D9② D12① D13① D14①）。拍板前不写扩展实现，也不改上游 spec。
