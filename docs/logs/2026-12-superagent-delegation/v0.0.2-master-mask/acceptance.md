# 验收 · DV-SA-001 / v0.0.2（主会话能派工了）

已经验到哪一步：隔离宿主（3099，同一份 profile + 新 `lib`）里 superagent 建出的主会话一轮后
工具表 **37 个、六个 delegation 工具全在**（见 `verification.md` §5）。所以下面验的是
**3082 真机**这一侧：重启后同一张表应该从 32 变 38（多一个 `understand_user`），并且真的能派活。

前置：本轮改了 `superagent/lib`，**必须重启宿主**（`index.js` 在启动时把构建产物读进内存，
Ctrl+F5 刷新页面不够）。在 GUI 之外的终端：

```
npm run stop && npm start
```

然后 Ctrl+F5 刷新页面。重启会中断当前对话，属正常。

## A. 工具表

| 编号 | 怎么做 | 期望 |
| --- | --- | --- |
| A1 | 启动日志里搜 `patch:` / `name mismatch` / `config conflict` | 一条都没有 |
| A2 | 在「日常」里发一句话，等它回完；看会话详情里的工具表 | 从 32 个变 **38** 个，新增 `subagent`、`list_agents`、`send_message`、`wait_agent`、`interrupt_agent`、`list_subagent_models` |
| A3 | 检查原有工具还在 | `orchestrator_*`、`assistant_*`、`daily_board`、`render_ui`、`validate_dsh_ui`、`pwsh`、`read` 都在 |

## B. 真派一次工

| 编号 | 怎么做 | 期望 |
| --- | --- | --- |
| B1 | 日常里说：「派一个子代理去看一眼 X，回来告诉我结论」 | 它调 `subagent`，不是回「我没有这个工具」 |
| B2 | 子会话跑完 | 主会话收到子会话的收尾消息；`list_agents` 里能看到它 |
| B3 | 对子会话追一句（主会话用 `send_message`） | 子会话续跑并再次回报 |

## C. 退化路径（可选，确认失败是响的）

| 编号 | 怎么做 | 期望 |
| --- | --- | --- |
| C1 | 临时把 `scripts/vivy-dsh.mjs` 里的 `'--patch', …` 两个参数删掉，重启 | 主会话**照常起来**（掩码会过滤掉六个不存在的名字，不抛错），六个工具干净消失 |

## 不过怎么办

- A2 没变 38：先确认真的重启了（`npm run status` 的 pid 变了；日志文件是新的），
  再看 `superagent/lib/index.js` 里有没有 `MAIN_TOOLS`（点位见 `verification.md` §3）。
- B1 有工具但模型不肯派：工具层已通，属提示词问题，按 summary「遗留」第二条走 prompt revision。
