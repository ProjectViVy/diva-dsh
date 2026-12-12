# 验证（DV-MEM-015）

机器：Windows，项目根 `C:\Users\Administrator\Desktop\diva-dsh`；Node 直跑（本机 `node --test` 受沙箱 spawn 限制）。

## 1. 测试

```sh
node tests/actmem-recap-decide.test.mjs   # 8 / 8
node tests/actmem-recap-cards.test.mjs    # 9 / 9
node tests/actmem-recap.test.mjs          # 29 / 29
```

覆盖：

| 文件 | 覆盖点 |
| --- | --- |
| decide | 解析（fence / 空 / 非 JSON / 未知值 / 多余键）；prompt 带轮次、状态、上一张卡；判定失败回退 new；模型调用异常回退 new；`aborted` 不调模型直接 skip；配置边界 |
| cards | 墓碑写入/去重/缺字段拒绝；读模型放行 skip 行；`/card?turn` 精确命中墓碑；`/cards` 含墓碑 |
| 整体 | `thisTurnExchange` 按轮取（打断轮取自己的原话 + `interrupted: true`）；兼容无 `turn/start` 的旧会话；**打断轮不写卡、raw 记自己那轮、墓碑、recaps `trigger:'skip'`、decisions 记 `turn-not-completed`**；**判定解析失败回退 new 并照常写卡**；**skip 后不再调写卡模型、不写卡、不写宫殿条目** |

语法：`node --check` 覆盖 `decide.mjs`、`index.mjs`、`cards.mjs`、`raw.mjs`、`prompt.mjs`、`client.js`，全部 0 错误。

## 2. 反向验证（证明测试有牙）

| 故意改坏 | 结果 |
| --- | --- |
| `allowSkip` 写死 `false`（关掉分诊） | 3 红：打断 skip、回退 new、skip 不写卡 |
| `captureRaw` 退回 `recentExchanges(visibleCells)` | 「打断轮不写卡但 raw 记自己那轮」红 |
| 恢复两处 | 29 / 29 绿 |

## 3. 已经核过的既有事实

- `turn/end` 的 `reason.kind` 取值：`completed` / `aborted`（`reason.kind` 为 `user`）/ `interrupted` / `error` / `forked`；
  `assistant/message` 带 `turn` 与 `interrupted?: true`（`packages/core/session/src/types.ts`）。
- 现场证据：当前会话日志 seq 210 `turn/end turn=4 reason={"kind":"aborted","reason":{"kind":"user"}}`，
  seq 208 `assistant/message interrupted=true`；`recaps.jsonl` turn 4 卡确实写成过；raw turn 4 记成了 turn 3 原文（本次修掉）。

## 4. 未验证

- **真机看界面**：重启 + Ctrl+F5 后，skip 轮是否静默、正常卡是否照旧（客户端模块由 profile roster 加载，必须重启）。
- **判定质量**：普通模型对「你好 / 好了 / 对」这类中文短句的判定是否靠谱；`decisions.jsonl` 里 skip/new 的比例与回退率。
- **打断轮的下一张卡**：下一张卡的 gist 是否真的把被打断轮的原话综合进去（prompt 已要求，但要看真模型输出）。
- `decide.enabled: false` 关闭分诊后回到「每轮一张卡」的回归（配置路径，未真机跑）。
