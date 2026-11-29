# E4b · 验证记录

环境：Windows，`pwsh`，Node v24.14.1，仓库 `C:\Users\Administrator\Desktop\diva-dsh`。
所有命令在仓库根跑；`plugins/dsh-daily` 是子模块，改动只在其内两个文件。

## 1. 语法

```text
$ node --check plugins/dsh-daily/client.js
exit 0

$ node --check tests/daily-client.test.mjs
exit 0
```

## 2. 单测（改动面）

```text
$ node --test tests/daily-client.test.mjs
ℹ tests 89
ℹ pass 85
ℹ fail 0
ℹ skipped 4
ℹ duration_ms 299.9966
exit 0
```

4 条 skip 是 E2/E3b 之前就有的（需要真实宿主/浏览器），不是本轮新增。

E3b 收工时这个文件是 78 条；本轮新增 11 条工作页用例 → 89：

| 用例 | 管住什么 |
| --- | --- |
| 工作页：三态 | loading/failed/empty 三种脸色不同；失败要带 code；失败不摆空列表 |
| 工作页：缺 `goals` 按空 / 缺 `schedules` 失败 | 宽容边界；`goalRowsOf` 对非数组回 `null` |
| 工作页：列表字段 | 原话、状态、截止、进度摘要、下次检查、最近成果（artifactRef 优先） |
| 工作页详情 | 成功条件逐条、进度时间线、关联安排反查、最近运行 |
| 完成闸门 | 未勾满无完成键 + 「还差 N 条」点名；勾满后 POST 带 `satisfied` |
| 暂停/恢复 | 各自 POST；`done`/`blocked` 不摆动作键；blocked 显示原因 |
| 动作被拒 | 409 时把 `version_conflict` 落屏、不报成功、重读 |
| 推进 | 空说明不发 POST 只报错；填了才发 `note` |
| 纯函数 | 投影白名单、动作矩阵、命令体、半条记录、安排态投影 |
| 互跳 ×2 | 工作详情 → 任务页高亮那一行；任务行关联目标 → 工作页直接开详情 |

## 3. 回归（日常插件批量）

```text
$ node --test tests/daily-briefing-worker.test.mjs tests/daily-preference.test.mjs \
    tests/daily-job.test.mjs tests/daily-sources.test.mjs tests/daily-today.test.mjs \
    tests/daily-client.test.mjs tests/user-insight.test.mjs tests/user-insight-tool.test.mjs
ℹ tests 168
ℹ pass 164
ℹ fail 0
ℹ skipped 4
exit 0
```

基线（E3b 收工时）158/154/0/4；差额 +10 全部是本轮工作页用例，无其它文件的失败。

## 4. 变异检查

脚本：`.artifacts/assist-epic/e4b-mutation.ps1`（改 `client.js` → 跑单测 → 立刻还原；
每次跑完断言还原后 85/0）。结果存 `.artifacts/assist-epic/e4b-mutation.json`。

```text
base: pass 85 fail 0 exit 0
W1 完成闸门失效：没勾满也给完成键 → pass 83 fail 2 exit 1
W2 完成时丢掉勾选（satisfied 不带上） → pass 84 fail 1 exit 1
W3 缺 goals 键就判失败（不宽容 E4 之前的 /state） → pass 84 fail 1 exit 1
W4 互跳只切页、不落点 → pass 84 fail 1 exit 1
W5 动作失败不上屏（工作页） → pass 84 fail 1 exit 1
W6 投影接受半条记录（没有 id 也画） → pass 84 fail 1 exit 1
restored: pass 85 fail 0 exit 0
```

## 5. 没跑 / 跑不了的

- 真实浏览器：需要重启或刷新用户正在用的 3082 实例（本轮被要求不动它），
  所以工作页在真 DOM 里的排版、480px 折行、`scrollIntoView` 定位都没核对。
- 端到端：`/dsh-assistant/api/goals` 路由还没实现（E4 宿主），只有页面层用模拟响应
  验证了信封与三态；真实落库（`satisfied` 校验、progress 追加）未验。
- 全量 `npm test`：未由我跑。
