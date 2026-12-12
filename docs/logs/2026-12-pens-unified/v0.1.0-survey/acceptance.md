# PENS 单口方案调研 · 验收

性质：纯文档交付。验收 = 报告能独立读懂 + 决策可拍 + 证据可追。

## A. 报告结构（读）

| # | 检查 | 通过判据 |
| --- | --- | --- |
| A1 | 打开 `docs/research/pens-unified-interface.md` | §0 八条结论可独立读懂，不需要先读别的文档 |
| A2 | §2 差异盘点 | 有「三份东西各自回答什么」与逐维度表；每条差异能对到本仓文档或官方版本 |
| A3 | §3 旧结论复核 | 每条旧结论标了「仍成立 / 部分过期 / 过期」，并给理由 |
| A4 | §5 候选 A/B/C | 三个方案都有「是什么 / 怎么接 / 代价 / 风险 / 结论」 |
| A5 | §6 推荐方案 | 架构图、四类能力、四条硬规则、逐项映射（桌宠/ASR-TTS/skills/MCP 导入）齐全 |
| A6 | §7–8 | 分期验收可观察；卡点 K1–K11 每条带证据 |
| A7 | §9 决策清单 | D1–D11 有选项 + 推荐 + 影响面；「按推荐来」可一句话回 |
| A8 | §10–11 | 参考带 URL 与访问日；未验证 8 条单列，不混进结论 |

## B. 关键主张抽查（可复核）

| # | 主张 | 复核方式 |
| --- | --- | --- |
| B1 | `dsh-msp@0.5.0` 是纯客户端 | 在 `.artifacts/dsh-home/profiles/superagent-local/node_modules/dsh-msp/lib/` 里 grep `createServer|listen(` → 零命中 |
| B2 | MSP manifest 只消费 `tools[]` | 读 `lib/index.js` 的 manifest 消费段；`resources`/`prompts`/`signals` 无消费点 |
| B3 | DSH mcp-client 不支持 tasks/apps/skills | `deepseek-harness/packages/mcp/mcp-client/README.md` 的 Known Limitations；`tools.ts` 对 `taskSupport==='required'` 抛错 |
| B4 | 桌宠窗口只有 `alwaysOnTop` | `desktop-shell/main.cjs:456-490`；全仓 grep `transparent|setIgnoreMouseEvents|globalShortcut` 无窗口 API |
| B5 | TTS 只给文件路径 | `plugins/voice/src/voice-tts.js` 的 `synthesizeToFile` 返回 `{path,durationMs,cached}` |
| B6 | 跨 harness 技能分发零代码 | `desktop-shell/pens/README.md:18,50` 自述未实现；`desktop-shell/pens/index.html` 的「安装应用」是占位 |
| B7 | MCP Skills 是 Beta 且客户端覆盖差 | <https://modelcontextprotocol.io/extensions/skills/overview> + <https://modelcontextprotocol.io/extensions/client-matrix>（访问 2026-12-12） |

## C. 主人的动作

- 只回一句「按推荐来」= D1① D2① D3① D4① D5① D6① D7① D8① D9① D10① D11①。
- 或逐条改：例如「D4 改②」「D10 改③」。
- 拍板前不该有实现代码；若看到 PENS core / MSP server / dsh-pens 插件被提前写，属违反本轮闸门。

## 未验证

同报告 §11 八条；其中 B1/B2 是读码结论（未跑节点），B4/B5/B6 是代码与文档观测，B7 是官方页（访问日 2026-12-12）。
