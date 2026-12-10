# 发布 v0.3.0（阶段 C）

## 文件清单

### 插件仓 `vivy-dsh/dsh-heartflow`（`dca44d4`，已推送）

| 文件 | 行数 | 说明 |
| --- | --- | --- |
| `index.js` | 273 | 装配：时钟 + 闸门 + 决策 + 分发；含 `hostStatus()` 与 `deliver()` |
| `cordis.patch.yml` | 29 | `enabled: false`，每个参数都带注释与依据 |
| `src/flow/gate.mjs` | 147 | 免费闸门 + 退避 + 安静时段 + 下一拍计算 |
| `src/flow/state.mjs` | 125 | 计数、连续 idle、失败分账、原子读写 |
| `package.json` | — | `main` / `exports` / `dsh.bundle`，版本 0.3.0 |
| `README.md` | — | 定位段（心跳 / 不借别人时钟 / 不走 Ticket）+ 模块表 |

### 根仓

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-heartflow` | submodule 指针 `882b4cb` → `dca44d4` |
| `tests/heartflow-gate.test.mjs` | 新增 17 例 |
| `tests/heartflow-state.test.mjs` | 新增 14 例 |
| `tests/heartflow-tick.test.mjs` | 新增 17 例（含 2 例 `hostStatus`） |
| `scripts/lib/component-setup.mjs` | `componentPackages()` 加一行 |
| `docs/heartflow/design.md` | 新增 §5「世界池是唯一的入口」、章节顺延、规则 6 更新为 11 处定时器、模块状态 |
| `docs/heartflow/README.md` | D14–D17 |
| `TODOLIST.md` | 阶段 C 交付 + 架构冲突裁决结论 |
| `docs/logs/2026-12-heartflow/v0.3.0-heartbeat/` | 本目录四件套 |

## 提交拆分建议

两笔：

```sh
# 1
git add plugins/dsh-heartflow scripts/lib/component-setup.mjs \
        tests/heartflow-gate.test.mjs tests/heartflow-state.test.mjs tests/heartflow-tick.test.mjs
git commit -m "feat(heartflow): add the heartbeat with an independent clock and a free gate"

# 2
git add docs/heartflow/design.md docs/heartflow/README.md TODOLIST.md \
        docs/logs/2026-12-heartflow/v0.3.0-heartbeat
git commit -m "docs(heartflow): record the heartbeat design and the resolved architecture question"
```

插件仓提交已推送（`dca44d4`）。

## 不要 stage 的东西

```
 m plugins/dsh-laputa
 m plugins/dsh-skin-manager
 M scripts/surfcore-loader.mjs
 M tests/surfcore-integration.test.mjs
?? docs/logs/2026-12-dsh-home-bleed/
?? docs/logs/2026-12-evolution-dream-queue/v0.0.6-test-home-isolation/
?? docs/logs/2026-12-skin-appearance-removal/
?? tests/skin-manager-appearance.test.mjs
```

## 回滚

```sh
cd plugins/dsh-heartflow && git revert dca44d4
git checkout -- scripts/lib/component-setup.mjs docs/heartflow/design.md docs/heartflow/README.md TODOLIST.md
rm tests/heartflow-{gate,state,tick}.test.mjs
rm -rf docs/logs/2026-12-heartflow/v0.3.0-heartbeat
```

## 风险提示

1. **`componentPackages()` 改了但 profile 没动。** 下次有人跑 `npm run setup` 就会把它装进去。
   装进去也不会跳（`enabled: false`），所以这个中间态是安全的。
2. **`.gitmodules` 没变**，所以不会触发 desktop-electron CI（上一批已经触发过一次）。
3. **`hostStatus()` 取「任一 agent 在跑即忙」**。这在多子代理并发时会频繁判定忙，
   心跳可能长时间不跳。**这是保守方向**，真机跑过再决定要不要放宽。
4. **没有动 `docs/architecture.md`**。不变量 5 的措辞仍是旧的，与 D17 在文字上还不一致。
   这是**已知未完成项**，不是遗漏——它该单独一笔并请你过目。

## 版本

`0.3.0`：心跳本体落地。语义上它是「她可以自己跳了」，但**默认闭着眼**：

- 装上了不跳（`enabled: false`）
- 真开了也要先看十几拍再放大

下一个版本（`0.4.0`）应该是**第一次真机心跳**：真时钟、真模型、真投递，以及把
§2.1 那八个设计参数换成实测值。
