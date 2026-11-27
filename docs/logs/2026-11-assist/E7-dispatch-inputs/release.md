# E7 派工闭环：发布说明

## 改了什么

| 文件 | 作用 |
| --- | --- |
| `plugins/dsh-assistant/dispatch/inputs.js`（新） | 本机受信输入客户端：组请求体、取 subjectId、400/不可用分类 |
| `plugins/dsh-assistant/dispatch/index.js` | 主路径换成 inputs；`triggerId` 用宿主返回值；`duplicate` → `delivery.status='duplicate'`；失败 → `fallback/blocked` |
| `plugins/dsh-assistant/whisper/index.js` | 工厂把 `dispatch` / `receive` 一起往下传（静默回退 bug 的修点） |
| `plugins/dsh-assistant/whisper/whispers.js` | 主路径用 `dispatch`；400 的原始码保留在 blocked 原因里 |
| `plugins/dsh-assistant/work/goals.js` | reconcile 用 `delivery.triggerId` |
| `plugins/dsh-assistant/trace/index.js` | 五键单出口；trigger 引用宿主 triggerId；`missing` 按 Ref[] 输出 |
| `tests/assistant-{task,trace,whisper,work}.test.mjs` | 按新契约改断言 / 补用例（见下「断言改动」） |
| `scripts/lib/isolated-host.mjs`（新） | 隔离实例起停、profile 复制、登录、清目录锁；看板与验收共用 |
| `scripts/assist-board-instance.mjs` | 改为复用上面的模块（`--stop` 已验） |
| `scripts/assist-e7-inputs.mjs`（新） | `--focus=whisper|goal` 的隔离验收入口 |

## 上线影响

- 入站通道与错误码都在冻结契约内；不新增路由，不改页面文件。
- 行为变化（对使用者可见的部分）：
  - 之前「派工成功」但宿主没有工单的假象消失：现在要么真落工单，要么如实 `blocked` 并给出原因；
  - 安排页 / 追溯页上的触发 ID 变成宿主的 32 位十六进制，重启后仍然稳定。
- 数据兼容：老的 `assistant:<slot>` 触发 ID 不再产生；历史记录里已有的旧 ID 仍能显示，追溯按「查不到就降级」处理。

## 回滚方式

按模块回滚，不用整插件回退：

1. `git checkout -- plugins/dsh-assistant/dispatch/ plugins/dsh-assistant/whisper/index.js plugins/dsh-assistant/whisper/whispers.js plugins/dsh-assistant/work/goals.js plugins/dsh-assistant/trace/index.js tests/assistant-{task,trace,whisper,work}.test.mjs`；
2. 重启宿主（`npm run stop && npm start`）即可回到 `context.receive` 的旧路径——代价是**派工重新变回不产生工单**（`not_human` → `ignore`）。所以回滚只应作为「派工把宿主压垮」的应急手段，不应长期停留。
3. 隔离实例侧无残留：脚本收尾会停进程并删 `<home>/state/<profile>.lock`；`.artifacts/dsh-e7-inputs-home`、`.artifacts/dsh-board-home` 只是本机缓存，可直接删除重建。

## 已知限制 / 两条宿主侧观察

1. **一趟 Eval pass 只评一条 trigger**：两条派工同时排队时，另一条会长时间没有决策行。验收分两次跑就是为此；不是通道缺陷。
2. **`GET /orchestrator/api/tickets` 偶发空 `items`**（Eval 忙时）：我方已改成「非 200 直接抛错」，不再把请求失败当「0 张工单」。
3. Eval 是 LLM 判断，空泛指令会被判 `ignore`；验收样本必须是能落到本仓库文件的具体指令。
4. **真宿主（3082）未跑**：主人窗口里验；本轮所有结论只覆盖隔离实例 3098。

## 未提交

本轮所有改动均未 `git commit`（按仓库规则，等主人/Lead 决定）。

## 相关产物

- 证据：`.artifacts/assist-epic/e7-dispatch-inputs.json`、`e7-dispatch-whisper.json`、`e7-dispatch-goal.json`
- 运行日志：`.artifacts/assist-epic/e7-inputs-{whisper,whisper2,whisper3,goal,run1..run9}.log.txt`、`.artifacts/assist-epic/e7-all-t{1..4}.txt`
- 宿主日志：`.artifacts/assist-epic/e7-inputs-host.log`（token 已脱敏，未入库）
