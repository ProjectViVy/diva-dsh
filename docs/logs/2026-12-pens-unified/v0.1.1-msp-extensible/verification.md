# v0.1.1 验证

只读修订，未改代码/配置/profile；未跑测试；未连任何 MSP 节点。

## 本次核对

| # | 操作 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | 读 `dsh-msp/lib/msp.js` 的 `minimalManifest()` | 有扩展槽 | `version:0`、`patterns:["msp/request-reply","msp/publish-subscribe"]`、`patternMetadata:{}`、`tools:[]`、`resources:[]`、`prompts:[]`、`signals:[{path,description}]`、`clientCapabilities` |
| 2 | 读同文件帧分派 `default` 分支 | 未知 type 可忽略 | `default: /* 其它类型：忽略 */ return;` → 新帧类型向后兼容 |
| 3 | 读同文件 manifest 消费点 | 只有 `tools[]` 被消费 | 早前轮次已核：`index.js:333-341,357-367`；`resources/prompts/signals` 无消费（读码） |
| 4 | 复核 `pen-two-channel-standard.md` §5.6 升级前提 | 与 E1/E2 对应 | 三前提：安全模型 ✅、真实 DSH 适配器、我们跑通一次；E1 正是第一条 |
| 5 | 复核报告改动处 | §0.6/§7/K2/D9/§12 一致 | 已就地改；「按推荐来」行改为 D9② D12① D13① D14① |

## 未做

- 未改上游 MSP 仓库（无本地 checkout）；未读 MSP 规格原文（本机无 spec 副本）。
- 未估算 E1/E2 工作量（无实现、无测量）。
- 未验证旧客户端遇新帧的实际行为（读码结论：忽略；未跑）。

## 未核实

1. MSP 规格 revision 的正式发布流程（谁能发、兼容声明怎么写）——主人说「我们在维护」，但具体仓库/权限未核。
2. `dsh-msp` 是否也在我们维护范围（决定 E1/E2 客户端侧改动归谁）——未问。
