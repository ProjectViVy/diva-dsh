# 验证记录

- `git fetch --multiple --no-recurse-submodules origin diva` 成功。与 `origin/main` 比较为 53/0，与 `diva/main` 比较为 10/8（本地/远端）。
- `git merge-tree --write-tree HEAD diva/main` 报告冲突：`README.md`、`TODOLIST.md`、`plugins/dsh-vivy-studio`、`scripts/dev.mjs`、`tests/vivy-sidebar-core.test.mjs`。当前索引没有合并冲突记录。
- `git submodule update --init --recursive --checkout` 成功。随后递归状态共 27 条，缺失或固定版本不匹配为 0。
- `superagent-local` 的 19 个项目组件均已链接、登记且列入 bundles。DSH 源码入口存在，版本为 `0.2.2-rc.3`。Superagent 链接指向固定源码目录，SurfCore 与适配器均已登记。
- `setup:third-party -- --check` 核对了 3 个社区插件的固定版本、构建与登记。Mempalace 和 Laputa 的 `--verify` 均通过，私有插件目录为空。
- `npm test` 退出码 0，共 1659 项，1650 通过，9 跳过。原始输出在本机 `.artifacts/local-sync-20261128-tests.log`。
- 当时 3082 端口由现有进程监听，匿名请求返回 401。验证使用已有安装。

## 续跑：独立检出上游

- 独立检出的 `HEAD`、其 `origin/main`、原仓 `diva/main` 都是 `1d81c96dcd35770393d21b65d6392e5f01465077`。
- 递归校验 27 个子模块，缺失和版本不符均为 0。分别核对了 `dsh-assistant` 的 `f62c42f`、`dsh-connectors` 的 `87ff1b1` 及源码入口和包清单。全量测试后检查独立工作区依然干净。
- `npm ci --ignore-scripts --no-audit --no-fund` 成功。针对两插件的 145 项测试中 144 通过，1 项 assistant-whisper 倒序断言失败。
- `node --test --test-timeout=20000 tests/*.test.mjs` 共 1885 项，1829 通过，15 失败，1 取消，40 跳过，退出码 1。失败涉及子项目依赖缺失、示例模型缺失及断言失败，详情见本机 `.artifacts/upstream-checkout-tests-final.log`。
- 安装脚本在 3082 探测到现有服务。当前监听进程仍为 87924，本轮没有运行完整 `npm run setup`。
