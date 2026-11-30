# 发布记录 — DV-MEM-007

## 新增

| 项 | 内容 |
| --- | --- |
| 模型工具 | `memory_card_recall` / `memory_card_remember` / `memory_card_forget` / `memory_card_propose_pin` |
| 组件 IPC | `POST /actmem/pin`、`GET /actmem/proposals`、`POST /actmem/propose-pin`、`POST /actmem/decide-pin` |
| 状态文件 | `$DSH_HOME/memory/data/pending-pins.json`（不存在即视为空） |
| 服务方法 | `pendingPins()` / `proposePin()` / `decidePin()`（+ `api.actmem` 门面） |

## 权限边界（这是本次最重要的性质）

- 模型**没有任何**直达 pin 的工具
- `/actmem/pin` 这条 IPC 存在，但只服务于人的裁决（`decidePin`）
- 提案只是排队：`proposePin` 不触碰记忆卡
- 已裁决的提案不可翻转

## 不改动的部分

- 记忆卡 schema：**无变化**，不需要迁移
- `anchors` 配额：保持 5
- 记忆宫殿（mempalace）那 4 个工具：完全不受影响，两套是不同层
- DSH 上游、SurfCore 子模块：未触碰

## 内部重构（行为不变）

`service.mjs` 里 `action()` 的实现体抽成 `runManualAction()`：

```js
// 之前
action(a, p) { return serial(async () => { /* 全部内联 */ }) }
// 之后
action(a, p) { return serial(() => runManualAction(a, p)) }
```

**为什么**：`decidePin` 已经在 `serial()` 队列内，若再调 `api.action('pin')`
就会在队列内等自己 → 死锁。抽取是唯一不引入第二条队列的解法。
对外行为完全一致（同样的 processPending / 备份 / 幂等恢复流程）。

## 数据兼容

- `pending-pins.json` 首次运行自动创建
- 损坏时降级为空（不让插件起不来，也不重放历史批准）
- 无 schema 版本迁移

## 未提交

按仓库纪律，等主人说提交才提交。
