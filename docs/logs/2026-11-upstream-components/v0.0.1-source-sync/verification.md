# 验证记录

执行环境：macOS arm64，Node `v26.11.0`；日期：2026-11-18（Asia/Shanghai）。

| 检查 | 结果 |
| --- | --- |
| DSH pin | `dsh-v0.2.2-rc.3` → `38a6a5c965aa99ab525161efb7cc5cf1fe62fced` |
| Superagent pin | `origin/main` / gitlink → `8c32a9dc5d72c033816c6a8110b37f40cf94fba4` |
| SurfCore fork | `vivy-dsh/surfcore` branch `feat/surfcore-fork-wip-20261117` → `7dc388860bd0952f8647638c15e1bc10e03bdd41`；`patchVersion: 8` |
| Full setup | `npm run stop && npm run setup` 退出 0；DSH build gates 8/8、Superagent build、SurfCore install/13 个 SnowLuma SDK 文件补丁、local components 和第三方插件注册均成功 |
| 第三方依赖漏检回归 | 新测试先按预期失败（声明 `yaml` 但未安装时检查器错误地报 ready）；修复后 `node --test tests/third-party.test.mjs tests/third-party-setup.test.mjs`：16/16 通过 |
| 第三方安装和注册 | `npm run setup:third-party` 在发现 oil-ui 依赖缺失时运行冻结安装；随后 `npm run setup:third-party -- --check` 退出 0，dsh-context v0.83.1、dsh-oil-ui v0.4.13 均 pin/build/dependency/register 检查通过 |
| Continual Harness | DSH rc.3 下 `pnpm typecheck && pnpm build && pnpm test` 通过，689 项；`dsh-invariants@0.2.0-rc.2` 仍为 type-only dev dependency |
| Laputa | DSH rc.3 下 `pnpm peers check`、typecheck、build、test 通过，281 项；peer check 无问题 |
| QQ conversation isolation | `tests/memory-context-isolation.test.mjs`、`tests/session-memory-bridge.test.mjs` 及 SurfCore adapter/runtime transform 覆盖群/私聊隔离、群共享白名单、agent-to-session 映射、缺 map fail closed、purpose records 和服务离线不回退；session bridge 定向 5/5 通过 |
| 根全量测试 | `npm test`：1427 项，1425 通过、0 失败、2 跳过（需本机 SenseVoice 模型的 E2E、Windows executable lookup） |
| SurfCore audit | `npm run test:audit`：150/153 scripts passed。`test-audit-setup-guards` 在 `start.bat` 行尾规范为 CRLF 后通过；`test-console-encoding.mjs` 因 macOS 没有 `chcp` 失败；`test-update-apply-result.mjs` 因缺少 Windows `powershell` 失败；`test-release-manifest.mjs` 报 27 个 HEAD manifest/hash 问题（753 条清单 / 758 个跟踪文件）。这三项需单独处理，不能记为全绿。 |
| Runtime | `npm start` 退出 0；profile `superagent-local` 的 runtime、SurfCore、voice、relay、notice、launch、delivery、assessment、reply、evals、models 为 ready；`errors: {}`；profile 启动日志没有插件导入/激活警告。`github` 为 paused，表示尚未完成其单独配置，不影响启动 |

本轮没有运行真实 QQ/B站账号闭环，也没有进行 GUI 点击验收；隔离边界通过自动化用例验证。SurfCore audit 的 release manifest 漂移仍需 fork 分支提交修复，两个 Windows 命令用例需 Windows runner 验证。
