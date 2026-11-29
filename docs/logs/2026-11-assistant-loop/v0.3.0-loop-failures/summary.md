# v0.3.0 例行作业的失败：不连坐、可追、可看见

- 状态：已交付（代码 + 测试），**未重启、未构建**，面板观感未验证
- 范围：新增 `patches/superagent-schedule-failure.patch`（1 个新补丁，改 4 个源文件 + 2 个测试）、`plugins/dsh-evolution/src/{dream.mjs,client.js}`、`plugins/dsh-evolution/tests/dream.test.mjs`、`tests/source-runtime.test.mjs`、`patches/superagent-patches.json`
- 验证：根 `npm test` 1659 项 / 1650 过 / 0 失败 / 9 跳过（基线 1658/1649，+1）；`dsh-evolution` 单测 33/33；补丁链 15 个全干净应用；新补丁的 `schedule.spec` 15/15、`passes.spec` 6/6
- 未验证：宿主重启后的真实面板观感；一条真实 Schedule 规则的端到端（建规则 → 等 slot → 看到 `layer:'schedule'` 的 trigger）；构建产物 `lib/` 是否已含新补丁
- 下一步：`DV-OPS-021` / `DV-OPS-022`，等用户 `npm run build:bundle && npm run restart`
- 回滚：`patches/superagent-patches.json` 删掉 `superagent-schedule-failure.patch` 一行并删除该补丁文件；`plugins/dsh-evolution` 三个文件 `git checkout`

## 改了什么

### 1. Schedule 的失败不再连坐

**改之前**（`passes.ts:pumpOnce`）：`this.host.schedule.due()` 在 `engine.evaluateDue()` 之前、**没有 try/finally**。`Schedules.due` 里只要有一条规则的 `inputs.submit` 抛错（补丁自己的测试就断言它会 throw），异常穿出 `pumpOnce`，**`evaluateDue()` 不执行**——本轮的 Eval 全部不跑。而且一条规则抛错会中断 for 循环，**后面的规则即使到了 slot 也不执行**。

**改之后**分两层：

- `Schedules.due` 内部**逐条 try/catch**：一条规则失败只记录该规则，不影响后面的规则。
- `passes.ts` 外层再包一层 `catch → schedule.unexpected(error)`：万一有异常逃出 `due()`（例如 Settings 读坏），**evaluateDue 仍然执行**，且异常被上报到 health 而不是静默吞掉。

### 2. Schedule 的失败可追、可看见

新增有界失败记录，复用 KV，不建新表（无 migration）：

```
kv: 'schedule-failures' = { <ruleId>: { at, message, consecutive } }
```

- 每条规则只留**最后一次失败 + 连续次数**，不存历史。上限天然等于规则数（≤20）。
- 某条规则成功提交后，清掉它自己的记录。
- 连续失败达到 **3** 次（复用 `effects.ts` 的 `FAILURES_BEFORE_ERROR`）时，`Schedules` 通过 `HealthBoard` 把 `schedule` 这个 health entry 置为 `error`。`overview.ts:79` 的 `problems` 数组会自动把它聚合成 `runtime-error` 上墙，**没有改 overview**。
- 阈值用 3 而不是参考实现 OpenBot 的 10：同一进程里 `Effects` 已经在用 3，两个「连续几次算坏」不同会让面板读数自相矛盾。这是对参考报告 R2 的收敛（报告原文建议抄 OpenBot 全套，这里只抄语义不抄数字）。

### 3. AutoDream 的失败落盘

**改之前**：`startDreamSchedule` 的 tick 是 `dream.maintain().then(check).catch(error => warn('maintenance', error))`——`maintain()` 抛错只进 `ctx.logger.warn`，**不落盘**。所以「11-18 之后连续两轮 blocked」只能手动翻 `manifest.json` 才能发现。

**改之后**：

- 新增 `checked()`：一次 tick 内依次 `maintain()` → `startup()` → `clearFailure()`，任何一步抛错就 `recordFailure(error)` 再 rethrow。
- `recordFailure` 写 `state.lastMaintenanceError = { at, message, consecutive }`（与 Schedule 同一形状）。
- `clearFailure` 在一次成功检查后清掉该字段。
- `startup()` 从 return 对象里的匿名方法提成具名函数（`checked` 需要调用它），行为不变：仍写 `lastCheck.reason='startup_failed'`。
- 面板「启动检查」卡在 `lastMaintenanceError` 存在时多一行 `role="alert"`，连续 ≥3 次时再加一句提示；**健康时不多占任何空间**（符合 `superagent/docs/000-philosophy.md` 的「A panel that shows only what needs a person」）。

## 影响面

- **用户可见行为**：面板「进化 → AutoDream」在检查连续失败时会多一行红字；「设置 → 定时」在规则连续失败 3 次后，设置在 Superagent 面板顶部的问题列表里出现一条。
- **数据**：新增两个 KV 记录（`schedule-failures` 单条记录、`evolution` journal 的 `lastMaintenanceError` 字段）。**都是可选字段/新增键**，journal 版本仍是 1，旧 manifest 可直接读。
- **性能**：Schedule 每 2 秒一次的 pass 多了一次 KV 读（失败记录）与一次 health 写（内存）。失败记录只在失败时写库。
- **依赖方**：无新增依赖。
- **重启要求**：**需要**。补丁改动的是 superagent 构建产物，必须 `npm run build:bundle` 重新编译、`npm run restart` 才生效。

## 未验证

1. **没构建、没重启**。按计划默认由用户决定何时生效；本轮只改代码与补丁、跑测试。
2. **面板观感未验证**。那行红字的实际样式、在深色皮肤与窄窗下的表现，需要重启后肉眼看。
3. **一条真实 Schedule 规则的端到端没跑**。建规则 → 等 slot 翻转 → 看到 `layer:'schedule'` 的 trigger，这条链路只有单测覆盖，没有真机。
4. **`superagent/` 的完整测试有既有失败**：在探针里跑 `vitest run` 得到 100 个失败（`cards/class-docs/environment/policy/runtime` 五个文件），**基线同样 100 个失败**，改动前后失败文件与数量完全一致，确认与本轮无关。根 `npm test` 全绿是因为它不跑 superagent 自己的 vitest。
5. **`DREAM_FAILURES_BEFORE_ERROR` 常量定义了但面板没有引用它**——`client.js` 里写的是字面量 ≥3。这是有意为之：客户端 bundle 不该 import 服务端模块。两边都写 3，但没有测试把两者绑在一起，将来改一处会漂移。这是一处已知道、未修的小债，记在这里。
