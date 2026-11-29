# release · v0.3.0

> 本轮有代码改动，**需要构建 + 重启**才生效。我没有执行这两步，原因见 §4。

## 1. 交付物

| 文件 | 性质 |
| --- | --- |
| `patches/superagent-schedule-failure.patch` | **新建**，第 15 个补丁（`src/app/{schedule.ts,passes.ts,runtime.ts}`、`src/kv.ts`、`tests/{schedule,passes}.spec.ts`） |
| `patches/superagent-patches.json` | 清单末尾 +1 行 |
| `plugins/dsh-evolution/src/dream.mjs` | `checked()`、`recordFailure`、`clearFailure`；`startup` 提为具名函数 |
| `plugins/dsh-evolution/src/client.js` | 「启动检查」卡在连续失败时多一行 `role="alert"` |
| `plugins/dsh-evolution/tests/dream.test.mjs` | 新增 1 条、改写 1 条 |
| `tests/source-runtime.test.mjs` | 补丁清单断言 14 → 15 |
| `docs/logs/2026-11-assistant-loop/v0.3.0-loop-failures/` | 四件套 |
| `TODOLIST.md` | `DV-OPS-021`、`DV-OPS-022` |

## 2. 怎么发

```bash
npm run build:bundle     # 重新应用 15 个补丁并编译 superagent
npm run restart          # 重启 3082
```

**两步都必须做**：

- `build:bundle` 负责把补丁编进 `superagent/lib/`。只重启不构建 → 改动不生效。
- 重启负责让 `plugins/dsh-evolution` 的新代码加载。只构建不重启 → 面板那一行不出现。

`build:bundle` 内部会跑 `pnpm install --frozen-lockfile`，若 `patches/superagent-patches.json` 与补丁文件不一致会直接报错（补丁 apply 失败即抛），不会产出半成品。

## 3. 怎么验

按顺序，每条都能独立看到结果：

1. **补丁已生效**：`grep -c "schedule-failures" superagent/lib/index.js` 应 ≥ 1（构建后）。构建前是 0。
2. **失败可见（Schedule）**：临时把某条规则的 `inputs.submit` 弄坏不现实，替代验法——建一条规则后把 `paused` 打开，规则不跑也就不会失败，所以**这条只能靠单测证明**。真机验的是下面第 3 条。
3. **失败可见（AutoDream）**：把网络断开或让模型端点不可用，等一次 tick（15 分钟）或点「创建手动精炼」触发一次失败，然后看「进化 → AutoDream → 启动检查」卡是否出现红字「自动检查已连续失败 N 次」。
4. **不连坐**：这条无法从界面直接观察，靠 `passes.spec.ts` 的回归测试守住。

## 4. 为什么我没发

按计划里你确认的默认：**只改代码与补丁、跑测试，不构建不重启**。

- `build:bundle` 会重写 `superagent/lib/`（构建产物，属 submodule 内的未跟踪变化）。
- `restart` 会中断 3082 上正在跑的会话。

两步都由你挑时机执行。**在此之前，本轮改动的用户可见效果为零。**

## 5. 回滚

```bash
# 1. 补丁层
python3 - <<'PY'
import json, io
p='patches/superagent-patches.json'
d=json.load(io.open(p,encoding='utf-8'))
d['patches']=[x for x in d['patches'] if x!='superagent-schedule-failure.patch']
io.open(p,'w',encoding='utf-8').write(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
PY
rm patches/superagent-schedule-failure.patch
git checkout tests/source-runtime.test.mjs

# 2. 插件层
git -C plugins/dsh-evolution checkout src/dream.mjs src/client.js tests/dream.test.mjs

# 3. 生效
npm run build:bundle && npm run restart
```

回滚后 Schedule 会退回「失败连坐」的旧行为、AutoDream 退回「失败只进日志」——**这两个 bug 会重新回来**，不是无害回滚。
