# 验收清单（重启 + Ctrl+F5 后）

前置：外部终端 `npm run restart`，浏览器 **Ctrl+F5**。

## A1 决策版块只列两家

1. 设置 → 世界网关 → 「决策模型」卡片。
2. 期望：「接入点」下拉只有 **千问 · Token Plan** 与 **TypeSafe · Jev（System One）** 两项，
   没有百炼 / 硅基流动 / MiniMax / 模思。
3. 切到 TypeSafe：期望基址自动变成 `https://api.typesafe.ai`、模型 `jev-latest`、凭据引用 `TYPESAFE_API_KEY`。
4. 保存，回到页面：期望值还在（重启后仍在）。

## A2 凭据已就位

1. 期望凭据行显示 `TYPESAFE_API_KEY` 已配置（不显示值）。
2. 没配的话在面板里填一次（本地凭据文件里已经写入，重启后应直接显示已配置）。

## A3 决策一次

1. 在「决策模型」里确认已启用（开关打开），保存。
2. 让我（或自己）POST `/dsh-capability-hub/api/decision`：
   ```json
   { "state": { "user": "你好" },
     "questions": { "triage": { "type": "choice", "instructions": "这一轮要不要单独成卡？", "criteria": { "skip": "寒暄", "new": "有信息" } } } }
   ```
3. 期望：`{ ok: true, model: "jev-1.14.0", answers: { triage: { choice: "skip", confidence, probabilities } } }`。

## A4 记忆卡判定走网关

1. 随便说一句话（有内容的），等回答结束。
2. 看 `$DSH_HOME/actmem-recap/decisions.jsonl` 最新一条：期望 `"source": "gateway"`，
   并带 `confidence`；`decision` 是 `skip` 或 `new`。
3. 期望该出卡时照常出卡（网关判定为 `new`）。

## A5 网关失败时回退

1. 把决策插槽关掉（或清掉 `TYPESAFE_API_KEY`），重启。
2. 再说一句有内容的话。
3. 期望：仍然出卡；`decisions.jsonl` 记 `"source": "model"`，不因为网关没接就停摆。

## A6 写卡失败时的终态

1. 若某一轮判定成卡、但写卡模型调用失败（上游抖动，例如 `Connection error.`），界面不该一直「写入中」。
2. 期望：该轮显示「本轮未生成记忆卡，下一轮会补」；`cards.jsonl` 有该轮 `{failed:true, why}`；
   `failures.jsonl` 记原因；覆盖游标不前移，下一轮的卡里能看到这轮的材料。
3. 真机已出现一次（2026-12-12 turn 12），修复待重启生效。

## 失败时怎么查

- 面板下拉出现四家：`client.js` 没刷新（Ctrl+F5）或宿主没重启。
- `decision` 返回 501：插槽 kind 还是 `qwen-token-plan`（千问协议未实现）。
- 返回 502 且提及 `TYPESAFE_API_KEY`：凭据没读到，检查 `$DSH_HOME/.credentials.yaml` 的 `refs`。
- `decisions.jsonl` 里一直是 `source: "model"`：`capabilityHub` 没注入（宿主没重启）或插槽没启用。
