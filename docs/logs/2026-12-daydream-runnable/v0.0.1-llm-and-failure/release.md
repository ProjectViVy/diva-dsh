# 交付 v0.0.1 白日梦可跑

## 改动清单

| 文件 | 内容 |
| --- | --- |
| `plugins/dsh-evolution/src/daydream.mjs` | `ask()` 改 `ctx.get('llm')`（缺失抛 `DAYDREAM_NO_LLM`）；调度器失败写 `failed` 窗口；`user/message` 只清工具计数，用户轮跨轮累计 |
| `plugins/dsh-evolution/src/client.js` | 白日梦空态文案改为「3 轮对话或 10 次工具调用」 |
| `plugins/dsh-evolution/tests/daydream.test.mjs` | fixture 支持真实 `ask` 路径与显式无服务；新增 3 例（8 → 11） |
| `docs/daydream.md` | 状态改为 v0.1.1；§4 补计数口径；§11 表与偏差段；§12 空态文案 |
| `TODOLIST.md` | 新增 `DV-EV-022` |
| `docs/logs/2026-12-daydream-runnable/v0.0.1-llm-and-failure/` | 本四件套 |

## 生效方式

代码是插件源码，**必须重启 host**：

```bash
npm run stop && npm start
```

面板文案（`client.js`）还需要浏览器硬刷新（Ctrl+F5）。

## 回滚（仅在真机证明修复引入新问题时）

```bash
git -C plugins/dsh-evolution checkout -- src/daydream.mjs src/client.js tests/daydream.test.mjs
```

回滚后白日梦会回到「永远不会跑、也不会报错」的状态——这不是无害回滚，是恢复旧 bug。

文档与日志的回滚：

```bash
git checkout -- docs/daydream.md TODOLIST.md
rm -rf docs/logs/2026-12-daydream-runnable/v0.0.1-llm-and-failure
```

## 未提交

按仓库规矩：主人没有明确说提交，本轮所有改动**保持未提交**。

## 下一步

1. 主人重启（或授权 agent 用后台任务重启，但会断开当前会话）。
2. 进「进化 → 白日梦」按 `acceptance.md` B1–B6 验收。
3. 把结果（尤其是失败窗口的 `reason`）回填到 `TODOLIST.md` 的 DV-EV-022 与本目录。
