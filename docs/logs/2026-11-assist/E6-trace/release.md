# E6 发布说明

## 变更性质

- **新增**：`plugins/dsh-assistant/trace/upstream.js`（只读面板客户端）、`trace/index.js`（五段拼装 + 服务 + 降级规则）、
  `tests/assistant-trace.test.mjs`（10 项）。
- **修改**：`plugins/dsh-assistant/index.js`（新增 `// === E6 trace begin/end ===` 装配段 + `/dsh-assistant/api/trace`
  分支在既有 `/dsh-assistant/api` handler 内）、`README.md`（追溯章节）。
- **未触碰**：`scheduler/**`、`dispatch/**`、`work/**`、`plugins/dsh-daily/**`。

## 兼容性

- 纯新增：只读入口 + 服务名，不改任何既有响应字段、信封或错误码。
- 老记录不需要迁移：没有 `delivery.triggerId` 的安排返回 `degraded` + `missing:['dispatch'|'trigger']`，照常可读。
- 面板 API 护栏不变：宿主内用回环 + `x-orchestrator-request: 1` 读，不引入新凭据、不绕过护栏、不加白名单。

## 生效条件

- 需要重启宿主才生效（与其他插件一致）。**3082 是 lead 与主人正在用的宿主，本卡未重启它**。
- 隔离实例验证：3093（`node .artifacts/assist-epic/e6-isolated-host.mjs`，exit 0，已关）。

## 回滚

- 代码级：删除 `plugins/dsh-assistant/trace/` 与 `index.js` 的 E6 段、删 `tests/assistant-trace.test.mjs`（全在未跟踪工作区，未提交 git）。
- 无存储变更，无需数据回滚。

## 已知限制

- 目标/悄悄话两段等 E4/E5（现在 `degraded`）。
- 面板没有 `effect`/`outbox` 读接口，永远列在 `missing`（读不到 ≠ 没有）。
- 真实工单全链未在真宿主验证（E7 场景 2 会覆盖）。
