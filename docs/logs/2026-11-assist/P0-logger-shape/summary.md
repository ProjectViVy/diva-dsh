# P0 修复：logger 形状错位导致宿主致命退出

## 现象

host-orchestration 在隔离真宿主（3094）抓到：

```
dsh: fatal load failure: TypeError: this.log is not a function
    at plugins/dsh-assistant/work/goals.js:559:30
```

触发路径：`POST /api/goals` → `POST /api/schedules` 带 `goalId` → 到期派工 → 目标 reconcile → 宿主整进程退出。

## 根因

`scheduler/index.js` 把 Cordis logger 适配成 `(level, message) => void` 函数；但 `work/index.js` 与 `whisper/index.js` 传的是 logger **对象**，`goals.js`/`whispers.js` 又直接 `this.log(...)`，于是 `this.log` 是对象。测试假件传的是函数，比真件「更友好」，没抓到。

## 修法

1. `work/goals.js`、`whisper/whispers.js` 各加 `normalizeLog`：函数直接用；对象按 `log[level] ?? log.info`；日志自身抛错也吞掉。
2. `index.js` 的 `apply()` 只做一次适配：`const log = (level, message) => (logger?.[level] ?? logger?.info ?? noop)(message)`，`registerAssistantWork`/`registerAssistantWhisper` 传 `log`；两个模块改读 `options.log`（工厂兼容旧 `logger`）。
3. 两个 `start()` 的 interval 回调整体 try/catch；`.catch` 里再调 log 也包住。
4. 回归测试用真实形状：`log: {info,warn,error}` 构造服务 + reconcile + 后台轮询（含 logger 自身抛错）；work/whisper 两个文件各一条。

## 验证

- `node --test tests/assistant-work.test.mjs tests/assistant-whisper.test.mjs` → **40/40 pass**。
- `.artifacts/assist-epic/p0-logger-probe.mjs` → `✔ logger 对象构造 + reconcile + 后台轮询（含 logger 自身抛错）均未致命`。
- `node --check` 五个改动文件全过。
- 交 host-orchestration 复跑 `node scripts/assist-e7-rehearsal.mjs --only=goalChain`。

## 未验证

- 修复前真正 fatal 的隔离宿主复现（用 host-orchestration 的 3094 脚本复验）；本轮用探针 + 单测覆盖同一调用路径。
- 助手六件套在修复当时是 106/109，红的三条在 `assistant-contract.test.mjs` 的槽位投影（`missedSlot`、内部字段不投影），与 host-orchestration 同期改 `scheduler/armFor` 的中间态一致，不是 logger 修复引入；等其落盘后复跑。
