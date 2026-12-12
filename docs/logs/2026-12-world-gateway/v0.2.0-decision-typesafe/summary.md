# 世界网关决策模型：只接千问 + TypeSafe

日期：2026-12-12 ｜ 条目：DV-WG-002 ｜ 状态：实现 + 68 例测试 + 真 key 实测完成，待重启 + Ctrl+F5 验收

## 为什么要做

主人 04:2x：「世界网关本身就有一个决策模型。世界网关的决策模型版块只允许两个特殊的供应商：通义千问和 typesafe」，
并给出 TypeSafe 的 System One 文档与密钥。

查完代码的现状：`decision` 只是六个插槽之一，能填、能存，但**没有任何调用面**（`invoke` 只开了 `tts`/`asr`），
接入点下拉还是全局六类（别家也能选进 decision），`candidates` 里只有千问 Token Plan 一家。

## 做了什么

| 改点 | 落点 |
| --- | --- |
| 新增接入点 `typesafe` | `src/capabilities.mjs`（`KINDS`、`KIND_BASE = https://api.typesafe.ai`） |
| 决策版块白名单 | `CAPABILITY_SPECS.decision.allowedKinds = ['qwen-token-plan', 'typesafe']`；`src/registry.mjs` 保存时拒绝别家；`src/client.js` 下拉只列两家 |
| 预制候选 | `src/candidates.mjs`：`typesafe` → `jev-latest`、`jev-1.14`；列表接口 `GET https://api.typesafe.ai/v1/models` |
| TypeSafe 适配器 | `src/adapters/typesafe-system-one.mjs`：`POST {baseURL}/v1/systemone`、Bearer、`{model, state, questions}` → `{model, answers, usage}` |
| 决策调用面 | `src/decide.mjs`（`createDecide`）+ `src/http.mjs` 的 `POST /decision` + `src/index.mjs` 的 `capabilityHub.decide` |
| 记忆卡判定器 | `plugins/dsh-actmem-recap/src/decide.mjs` 优先走 `capabilityHub.decide('decision', …)`；网关没接/失败回退普通模型；审计写 `source: gateway|model` 与 `confidence` |
| 实测脚本 | `scripts/probe-decision.mjs`（读本地凭据，不打印 key） |
| 凭据 | `TYPESAFE_API_KEY` 写入 `$DSH_HOME/.credentials.yaml`（走 DSH 的 credentials 服务，不入库） |

## 实测（真 key，2026-12-12）

TypeSafe `jev-latest` → 实际 `jev-1.14.0`，延迟 233–441ms，单次 415–484 input tokens：

| 用例 | 判定 | confidence |
| --- | --- | --- |
| 你好 | skip | 0.12 |
| 嗯 | skip | 1.00 |
| **好了**（上一轮在等重启） | **skip（误判）** | 0.70 |
| 盘点 TODOLIST | new | 0.12 |
| 不要放心流，用 actmem 决策器 | new | 0.20 |

结论：方向基本可用；**短确认 + 上文在等动作**（「好了」）需要本地兜底，不能单靠模型。
完整记录见 `docs/research/jev-decision-model.md` §5.1。

## 取舍

- **白名单放服务端**：面板过滤只是 UI，registry 保存时也拒绝——别家接进来协议对不上，不留「永远 501」的插槽。
- **千问不猜端点**：`decision-model-preview` 的调用形状没有验证过，`createDecide` 如实返回 `501 NO_ADAPTER`，
  没有照抄 TypeSafe 的路径去赌。
- **网关优先、失败回退**：判定器不硬依赖网关——网关挂了记忆卡照常写，只是换普通模型判。
- **key 不进代码**：走 credentials 服务；实测脚本从凭据文件读，输出不打印 key。

## 没做

- 千问 `decision-model-preview` 的适配器（形状未验证）。
- 面板上的「测试连接」按钮（本轮没加，实测走脚本）。
- 世界网关 decision 的 HTTP 鉴权之外的限流（沿用本机 + 会话校验 + 同源）。
