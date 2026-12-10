# 验证记录 v0.0.1 加载器正则

> 只写事实：命令、预期、实际。

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `node --check scripts/surfcore-loader.mjs` | exit 0 | exit 0 |
| 2 | `node --test tests/surfcore-integration.test.mjs` | 27/27 | **27 pass / 0 fail** |
| 3 | `node --test tests/{surfcore-integration,component-patch,surfcore-runtime-transform,component-migration}.test.mjs` | 全绿 | **130 pass / 0 fail / 0 skipped** |
| 4 | `npm test` | 无新增失败 | **1819 项 / 1812 过 / 0 失败 / 7 跳过**（基线 1817/1810，+2 用例，0 回归） |
| 5 | 假 HOME + 无加载器跑 `checkProfileMcp` | 读到假 HOME 的 `desktop`，`ok=false` | `ok=false`，扫到 `["desktop"]` |
| 6 | 同一假 HOME + 修复后加载器 | 读到 `$DSH_HOME/profiles`，`ok=true` | `ok=true`，扫到 `["web"]`（web 确实没装 MCP） |
| 7 | 对 `plugins/surfcore` 467 个 js/mjs 跑宽版正则 + `node --check` | 无可解析失败 | 重写 33 个文件，**语法 0 崩** |
| 8 | 全仓 `.dsh` 引用分类 | 逐条判定 patched/guarded/leak | 45 patched / 21 guarded / 53 leak（其中多数是注释与文案） |

## 反向验证

把 `HOME_EXPRESSION` 缩回旧的三项（`os\.homedir\(\)|HOME|home`），保留语法合法，再跑同一套测试：

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| R1 | `node --test tests/surfcore-integration.test.mjs` | 新增两条必须红 | **25 pass / 2 fail**，两条新用例都红 |

恢复后复跑：27/27 全绿。证明这两条测试确实咬住旧 bug，不是恒真断言。

> 说明：第一次做这组对照时忘了当前 shell 的 `NODE_OPTIONS` 已 `--import` 该加载器，
> 所谓「无加载器」其实仍带加载器，两次结果相同。修正为显式 `NODE_OPTIONS=` 后差异才出现。

## 跑不了的验证

| 项 | 原因 | 何时补 |
| --- | --- | --- |
| SurfCore `npm run test:audit` | 子模块长套件，与本轮根仓改动无直接耦合，本轮按改动面选了根仓四套 | 下次动 SurfCore 时一并跑 |
| 真机重启后 `gate-events.jsonl` 是否停止追加 | 需重启 3082 并等一次 `dsh-ready` 审计 | 主人下次重启后看该文件行数是否仍为 3 |
| Python 两个写口 | 不在本轮范围（主人选择「只改正则」） | DV-OPS-026 第 ③ 步 |
