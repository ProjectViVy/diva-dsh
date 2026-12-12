# 验证（DV-WG-002）

机器：Windows，项目根 `C:\Users\Administrator\Desktop\diva-dsh`；Node 直跑（`node --test` 在本机沙箱会 EPERM）。

## 1. 世界网关测试

```sh
node tests/registry.test.mjs        # 10 / 10
node tests/candidates.test.mjs      # 6 / 6
node tests/catalog.test.mjs         # 6 / 6
node tests/http-decision.test.mjs   # 5 / 5
node tests/http-tts.test.mjs        # 7 / 7
node tests/http-catalog.test.mjs    # 4 / 4
node tests/client-render.test.mjs   # 5 / 5
node tests/speak.test.mjs           # 12 / 12
node tests/asr.test.mjs             # 13 / 13
```

合计 **68 / 68**。

新增覆盖：

| 用例 | 断言 |
| --- | --- |
| 决策版块白名单 | `kind: dashscope` / `minimax` 保存被拒；`typesafe` 带出 `https://api.typesafe.ai`、`jev-latest`、`TYPESAFE_API_KEY`；切回千问带出 `decision-model-preview` |
| System One 请求形状 | 端点 `/v1/systemone`、`Bearer`、body `{model, state, questions}`、响应 `answers`/`usage` |
| `/decision` 路由 | 200 转发；409 未启用；502 缺凭据（消息含 `TYPESAFE_API_KEY`）；400 空 state / 空 questions；401 → 「鉴权失败」；缺 `answers` → 502；qwen 无适配器 → 501 |
| catalog 回归 | 决策候选现在两家（千问 + TypeSafe），登记表倒掉时预制表仍在 |

## 2. 记忆卡三套（判定器接入网关）

```sh
node tests/actmem-recap-decide.test.mjs   # 10 / 10
node tests/actmem-recap-cards.test.mjs    # 9 / 9
node tests/actmem-recap.test.mjs          # 29 / 29
```

合计 **48 / 48**。新增：网关先答时 `source: 'gateway'` 且不再调 chat 模型；网关抛错时回退 chat 模型（`source: 'model'`）。

## 3. 语法

`node --check`：`decide.mjs`、`adapters/typesafe-system-one.mjs`、`http.mjs`、`index.mjs`、`client.js`、`scripts/probe-decision.mjs`，0 错误。

## 4. 真 key 实测

`node plugins/capability-hub/scripts/probe-decision.mjs`：5 例中文，4 例方向正确，1 例误判（「好了」），
记录在 `docs/research/jev-decision-model.md` §5.1。凭据读取自 `$DSH_HOME/.credentials.yaml` 的 `TYPESAFE_API_KEY`，输出未打印 key。

## 5. 重启后验收（2026-12-12 10:0x）

| 检查 | 结果 |
| --- | --- |
| 宿主重启 | ✅ pid 5072，`2026-12-12 09:57:34` 启动，3082 在听 |
| 凭据 | ✅ `.credentials.yaml` 的 `refs` 里有 `TYPESAFE_API_KEY`（值不打印） |
| 宿主同一份代码直连 TypeSafe | ✅ `createRegistry` + `createDecide` + 真凭据：`slot kind=typesafe model=jev-latest` → `choice=skip confidence=1 model=jev-1.14.0`，484–2194ms |
| 决策插槽 | ✅ **已切到 TypeSafe**：主人 10:06:51 在面板保存，`registry.json` 落盘为 `kind: typesafe / baseURL: https://api.typesafe.ai / model: jev-latest / authRef: TYPESAFE_API_KEY / enabled: true` |
| 面板下拉 | ✅ 主人能在下拉里选到 TypeSafe 并保存——旧版没有这个接入点，说明新 `client.js` 已加载 |
| 回退路径（真机） | ✅ turn 10（10:04:40 判定，早于 10:06:51 的切换）：插槽还是千问 → 网关 501 → 回退普通模型，`decisions.jsonl` 记 `source: "model"`，卡照常写成（`#6afebp`） |
| 审计缺口 | ⚠️ `fallback` 为 false，审计里看不出「网关失败后才回退」——`source: "model"` 同时覆盖「没接网关」与「网关失败回退」，下一步补 `gateway: <code>` 字段 |
| `decisions.jsonl` | ✅ 已出现第一行（turn 10，`source: "model"`）；`source: "gateway"` 待下一轮 |

补充发现：**判定对 state 内容敏感**——同样的「盘点一下TODOLIST里面有什么」，带 assistant 回复时判 `new`，只给 user 时判 `skip`。
集成时 state 必须带本轮回复与上一张卡摘要，不能只给用户这一句。

## 5.1 真机事故：判定成功但写卡失败（2026-12-12 10:10，turn 12）

| 现场 | 事实 |
| --- | --- |
| 判定 | 成功：`decision:"new"`、`source:"gateway"`、`confidence:0.42`（`decisions.jsonl` 有记录） |
| 写卡 | 失败：`failures.jsonl` 记 `模型调用失败：Connection error.`（上游网络抖动） |
| 卡 | 没写（`cards.jsonl` 没有 turn 12） |
| 界面 | 一直显示「记忆卡写入中…」，45 秒后静默——用户误以为 skip 生效了 |
| raw | 正常（turn 12 的原话已留） |

修复：判定成卡但写卡失败时，也往 `cards.jsonl` 写一条 `{failed:true, why}` 终态标记；界面显示
「本轮未生成记忆卡，下一轮会补」，不再假装还在写。覆盖游标不前移，材料由下一张卡综合。
新增测试：`actmem-recap` 的「a failed card write leaves a terminal marker instead of endless writing」、
`actmem-recap-cards` 的失败标记读写用例。

## 6. 未验证

- 重启后设置页「决策模型」版块是否只列两家、切 TypeSafe 是否带出默认值、保存后 `registry.json` 是否落盘（需浏览器 + 一次面板保存）。
- 宿主进程内 `capabilityHub.decide` 的实际调用（要插槽切到 typesafe）。
- `decisions.jsonl` 里 `source: "gateway"` 的真实出现。
- 千问 `decision-model-preview` 的调用形状（仍是 501）。
