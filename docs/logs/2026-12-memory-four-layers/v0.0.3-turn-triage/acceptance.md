# 验收清单（重启 + Ctrl+F5 后）

前置：外部终端 `npm run restart`（重启由主人本人执行），然后浏览器 **Ctrl+F5**。

## A1 寒暄轮不占卡

1. 在日常里说一句「你好」。
2. 等回答结束约 10 秒。
3. 期望：回答下方**不出现**记忆卡，也不出现「记忆卡写入中…」；工具条照常。
4. 查账期望（可让我查）：`$DSH_HOME/actmem-recap/decisions.jsonl` 最新一条 `decision:"skip"`；
   `cards.jsonl` 有一条该轮的 `skipped:true` 墓碑；`recaps.jsonl` 一条 `trigger:"skip"`。

## A2 有内容的轮次照常成卡

1. 说一句有实质内容的话（比如让它做一件小事）。
2. 期望：卡片照旧出现在工具条上方，可展开六栏；`recaps.jsonl` 一条 `trigger:"auto"`、`cardStored:true`。

## A3 打断的轮次

1. 让它做一件需要几秒的活，在回答中途再发一句话打断（像刚才那样）。
2. 期望：被打断的那一轮**不出现**卡；下一轮回答结束后，下一张卡的摘要里能看到被打断那句话说的事。
3. 查 raw：`$DSH_HOME/actmem-recap/raw/raw-YYYY-MM.jsonl` 里被打断轮记的是它**自己**的原话（不是上一轮的重复），
   且带 `"interrupted": true`。

## A4 回退路径

1. 查 `decisions.jsonl` 有没有 `"fallback": true` 的行（判定失败回退 new）。
2. 想人为触发：把 `decide.timeoutMs` 调到 1000（`cordis.patch.yml` 或 profile 配置），重启后说一句有内容的话——
   判定超时应回退 `new` 并照常出卡，`decisions.jsonl` 记 `"code":"判定超时"`。
3. 期望：回退时**照样出卡**，不是静默。

## A5 关闭分诊的回归

1. 配置 `decide.enabled: false`，重启。
2. 说「你好」。
3. 期望：回到旧行为——每轮一张卡（包括寒暄轮）。

## 失败时怎么查

- 该出卡却没出：先看 `decisions.jsonl` 是否把这一轮判了 `skip`；再看 `failures.jsonl` 有没有写卡失败。
- 该静默却出现「写入中」：看 `cards.jsonl` 有没有墓碑、浏览器有没有加载到新 `client.js`（必须 Ctrl+F5）。
- 判定比例不对：`decisions.jsonl` 每行有 `code` / `why` / `elapsedMs`，可直接统计 skip 率与回退率。
