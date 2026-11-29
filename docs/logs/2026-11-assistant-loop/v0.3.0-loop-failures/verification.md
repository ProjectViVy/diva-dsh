# verification · v0.3.0

> 本轮有代码改动。逐条给命令与真实输出，可复现。
> 环境：macOS，`/Users/mastwet-macmini/Desktop/dsh-superagent-template`，2026-11-21 04:3x–04:5x。

## 1. 基线（改之前）

```bash
node --test tests/*.test.mjs
```

实际：
```
ℹ tests 1658
ℹ pass 1649
ℹ fail 0
ℹ cancelled 0
ℹ skipped 9
ℹ duration_ms 7509.742542
```
与 `TODOLIST` 里 `DV-UI-026` 记的基线（1646/1637，本轮 +12 后为 1658/1649）一致。

## 2. 补丁链完整性（改之前 + 改之后各一次）

改之前，14 个补丁按清单顺序应用：

```bash
rsync -a --exclude node_modules --exclude lib --exclude .git superagent/ /tmp/sa-probe/
cd /tmp/sa-probe && git init -q . && git add -A && git commit -qm base
# 按 patches/superagent-patches.json 顺序
```

实际：**14 个全部 `OK`**，无失败。

改之后，15 个补丁（含新增的 `superagent-schedule-failure.patch`）：

```bash
python3 -c "import json;print('\n'.join(json.load(open('patches/superagent-patches.json'))['patches']))" \
  | while read p; do git apply "$ROOT/patches/$p" && echo "  OK  $p" || echo "  FAIL $p"; done
```

实际：**15 个全部 `OK`**，包括新增的那个。`superagent/` 本身全程 `git status --porcelain` 为空（补丁在构建期临时应用、之后还原，见 `scripts/lib/source.mjs:213` 的 `withTemporaryPatch`）。

## 3. 类型检查（新补丁的源文件）

```bash
cd <patched tree> && ./node_modules/.bin/tsc --noEmit 2>&1 | grep '^src/'
```

实际分两阶段：

- 初版 `schedule.ts` 用了 `store.keys(...)`，而 `SchedulesHost` 只声明 `get/set/delete` → **4 个 `src/` 报错**（`keys` 不存在 + 3 处隐式 any）。
- 改设计为**单条 KV 记录**（不再需要 `keys`）后重测：**`src/` 报错 0 个**。

`tests/` 目录有大量既有 `any` 报错，与本轮无关（基线同样存在）。

## 4. Schedule 与 Passes 的单测

```bash
cd <patched tree> && ./node_modules/.bin/vitest run tests/schedule.spec.ts tests/passes.spec.ts
```

实际：
```
✓ tests/passes.spec.ts (6 tests) 4ms
✓ tests/schedule.spec.ts (15 tests) 4ms
Test Files  2 passed (2)
     Tests  21 passed (21)
```

其中**新增的关键回归测试**（`tests/passes.spec.ts`）：

```ts
it('still runs the due evaluations when a Schedule rule throws, so one broken rule cannot stall the pass', async () => {
  const h = passes()
  h.schedule.due.mockImplementation(() => { throw new Error('unavailable') })
  h.schedule.unexpected.mockImplementation(() => {})
  await h.passes.pump()
  expect(h.engine.evaluateDue).toHaveBeenCalled()
  expect(h.schedule.unexpected).toHaveBeenCalledWith(expect.any(Error))
})
```
**这条是本次最重要的测试**：它锁定「due 抛错时 evaluateDue 仍执行」，防止以后有人把调用顺序或 try/catch 改回去。

`tests/schedule.spec.ts` 新增三条：

- `records a failing rule, clears it when the rule fires, and reports health only after three consecutive failures` —— 验证 `consecutive` 累加、3 次才 `state:'error'`、成功后复位。
- `keeps the other rules running when one rule fails` —— 只让 `hourly` 抛错，断言 `daily` 仍然提交、且只有 `hourly` 被记录为失败。
- 改写了原有的 `leaves the slot unwritten when the input is refused`：从 `expect(...).toThrow('unavailable')` 改为 `not.toThrow()`，因为新语义下拒绝不再抛出。**这条是行为变更的直接证据**。

## 5. dsh-evolution 单测

```bash
node --test plugins/dsh-evolution/tests/
```

改之前：无独立基线记录（见 §7 说明）。改之后：
```
ℹ tests 33
ℹ pass 33
ℹ fail 0
ℹ duration_ms 880.215125
```

新增测试：

```js
test('a scheduled check that throws is journaled with a consecutive count, and a passing check clears it', ...)
```
注入一个每次抛错的 `scan`，断言 `lastMaintenanceError.consecutive` 从 1 累到 2，成功一次后字段消失。

改写测试：`the schedule settles stale runs and checks eligibility once per real persistence identity` → `the schedule runs one checked pass per real persistence identity`。原因：tick 现在调 `dream.checked()` 而不是 `dream.maintain().then(dream.startup)`，mock 需要跟着变；**断言的行为没变**（同一 persistence identity 只装一个 timer、reload 不重复装）。

调试中遇到并修掉的两个真问题：
1. `checked()` 引用 `startup` 时报 `ReferenceError: startup is not defined`——`startup` 原是 return 对象里的匿名方法，改成具名函数后解决。
2. 用 `launch` 注入失败时会因 `reused` 复用 `status:'failed'` 的请求而不重复抛错——这其实是正确语义（失败不重试），改用每次都执行的 `scan` 作为失败源。

## 6. 根全量

```bash
node --test tests/*.test.mjs
```

改之后：
```
ℹ tests 1659
ℹ pass 1650
ℹ fail 0
ℹ cancelled 0
ℹ skipped 9
ℹ duration_ms 7104.260333
```

基线 1658/1649 → 现在 1659/1650，**+1 条、0 失败**。

中途一次失败及处置：`tests/source-runtime.test.mjs:408` 有一份硬编码的补丁清单（`fourteen patches`），新增第 15 个补丁后 `deepStrictEqual` 失败。已同步更新该断言与标题。这是本轮**唯一一次由我方引入的测试失败**，已修复。

## 7. superagent 完整 vitest 的既有失败（不是本轮引入）

在探针里跑 `vitest run` 得到 100 个失败。为确认归属，对**未改动的补丁基线**跑同一命令：

| | 基线（14 补丁） | 本轮（15 补丁） |
| --- | --- | --- |
| Test Files | 5 failed \| 59 passed (64) | 5 failed \| 59 passed (64) |
| Tests | 100 failed \| 1174 passed (1274) | 100 failed \| 1177 passed (1277) |
| 失败文件 | `cards / class-docs / environment / policy / runtime` | **完全相同** |

失败数一致、失败文件一致，通过的多了 3 条（新增的 schedule 用例）。其中一个失败原因已查：`tests/cards.spec.ts:116` 断言 `workerPrompt.length < 1000`，实际 1734——这是**探针环境的产物**（`prompts/` 复制后内容与真实 checkout 不同），不是代码问题。真实的 `superagent/` 从不跑这份 vitest（根 `npm test` 只跑 `tests/*.test.mjs`）。

**这条要如实写明**：我无法断言 superagent 自己的测试套件是健康的，只能说「本轮改动未让它变差」。

## 跑不了的验证（写明原因）

| 想验证 | 为什么没做 |
| --- | --- |
| `npm run build:bundle` | 会重写 `superagent/lib/`，按计划默认由用户决定何时构建 |
| `npm run restart` | 会中断 3082 上正在跑的会话 |
| 面板红字的实际观感 | 需重启后在浏览器里肉眼看，我无法代看 |
| 一条真实 Schedule 规则的端到端 | 同上；且需要等一个 slot 翻转（最短 1 分钟） |
| `DREAM_FAILURES_BEFORE_ERROR` 与面板字面量的一致性 | 客户端 bundle 不便 import 服务端模块，两边各写 3，无测试绑定（已记入 summary 的债务） |
