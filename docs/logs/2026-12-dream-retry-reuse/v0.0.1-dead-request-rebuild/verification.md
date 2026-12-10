# 验证

## 已跑（2026-12-03 17:0x，本机）

| 命令 | 结果 |
| --- | --- |
| `node plugins/dsh-evolution/tests/dream.test.mjs`（修复前） | 39 例：37 过 / **2 败**——新增两条用例精确复现「failed 请求被复用」「launch 失败后重试仍返回死请求」 |
| `node plugins/dsh-evolution/tests/dream.test.mjs`（修复后） | **39/39 全过**（含新增 2 例与既有去重/超时/失败结算回归） |
| `node plugins/dsh-evolution/tests/dream-tool.test.mjs` | 8/8 |
| `node plugins/dsh-evolution/tests/daydream.test.mjs` | 11/11 |
| `node plugins/dsh-evolution/tests/compact-manifest.test.mjs` | 3/3 |

新增用例：

1. `a failed request over unchanged evidence is rebuilt on the next manual click, not reused`——failSession 后同证据再点：新 id、running、第二次 launch；随后对活请求的第三次点击仍被 `in_progress` 挡住（单飞门不变）。
2. `a launch failure no longer pins the retry button to the dead request`——launch 抛错结算 failed 后，修好 launcher 再点：新建并 running。

## 未验证

- **真机**：3082 当前进程加载的是旧代码，需主人 `npm run stop && npm start` 后在面板点「创建手动精炼」验证（见 acceptance.md）。
- `npm test` 全量未跑（本轮只动 dsh-evolution 一个文件 + 其测试，四套插件测试已覆盖改动面）。
