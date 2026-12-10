# 验证记录 v0.1.0 dsh-im 源码级实装

> 只写事实：命令、预期、实际。

| # | 命令 | 预期 | 实际 |
| --- | --- | --- | --- |
| 1 | `git submodule add --depth 1 https://github.com/vivy-dsh/dsh-im third-party/dsh-im` | 检出完成 | exit 0；`.gitmodules` 新增 `third-party/dsh-im`，gitlink 指向 `c4b1aa1` |
| 2 | `git -C third-party/dsh-im checkout c4b1aa1` | 落到 v5.12.0 发布提交 | `chore(release): v5.12.0`，`package.json` version `5.12.0` |
| 3 | `npm ci --ignore-scripts --no-audit --no-fund`（submodule 内） | 冻结安装成功 | `added 198 packages`，exit 0 |
| 4 | `npm run build`（submodule 内） | 产出 `lib/index.js` + `lib/client.js` | `channels: all 14` × 2，exit 0 |
| 5 | `git -C third-party/dsh-im status --porcelain` | 构建后**无改动**（即字节重现上游发布产物） | 空输出 |
| 6 | `node scripts/setup-third-party.mjs --check` | 三插件逐项列出；仅 dsh-im 报「未注册」 | dsh-im `declares: 0.2.0-rc.2, 0.2.1-rc.2, 0.2.2-rc.5, 0.2.3-alpha.3`；唯一提示为 `dsh-im (@xmanrui/dsh-im) is not registered in superagent-local` |
| 7 | `node --test tests/third-party-setup.test.mjs` | 19/19 | `tests 19 / pass 19 / fail 0` |
| 8 | 反向对照：`git stash push scripts/lib/third-party.mjs` 后重跑 #7 | 新增测试变红 | `tests 19 / pass 16 / fail 3`，失败项正是「bare release key is exact」「pinned dsh-im checkout」「ESM-only dependency」 |
| 9 | `node --check scripts/setup-third-party.mjs && node --check scripts/lib/third-party.mjs` | 语法通过 | `syntax ok` |
| 10 | 通过包链接 `import('@xmanrui/dsh-im')` | 宿主入口可加载 | 导出 `apply / createImHostPlugin / inject / name`；`name=dsh-im-host`，`inject=['connection','credentials','typertGateway']` |
| 11 | 同上，读 `package.json` 的 `dsh` 段 | 客户端/bundle 声明可读 | `client.platform=web`、5 个 inject、`bundle.patch=./cordis.patch.yml` |
| 12 | `npm test`（在 `third-party/dsh-im` 内） | 全绿 | `tests 5306 / pass 5304 / fail 2`（见下「跑不了的验证」） |
| 13 | `TMPDIR=/tmp node --test test/channels/wecom/cards.test.mjs` | 全绿 | `tests 26 / pass 26 / fail 0` |
| 14 | `env -u NO_PROXY -u no_proxy -u NODE_USE_ENV_PROXY … test/channels/feishu/feishu-proxy.test.mjs` | 全绿 | `tests 5 / pass 5 / fail 0` |
| 15 | `npm test`（根仓） | 与本轮改动无关的既有失败不增加 | `tests 1975 / pass 1923 / fail 45 / skipped 7`；45 项全部落在 `surfcore-*` 测试（见 TODOLIST DV-FLOW-002/003 的拆除在途状态），`third-party-setup` 全绿 |

## 跑不了的验证

| 项 | 原因 | 何时补 |
| --- | --- | --- |
| profile 真实装配（`dsh plugin add` + 重启加载） | 会改 profile 并需要停 3082；**会话内停服会杀掉本会话**（已踩三次），按约定由主人执行 | 主人执行 `npm run stop && npm run setup:third-party && npm start` 之后 |
| 面板 `dsh.client.inject` 的 5 个客户端包能否解析 | 当前 profile 的 `node_modules/@deepseek-ai` 是空目录；要等真实装配后才可判断 | 同上 |
| QQ / 飞书 真实收发链路 | 无凭据、无机器人；且 dsh-im v5.12.0 的 `consumeInbound` 仅飞书实现 | 主人配置机器人后 |

## 反向验证

- **检查器修复**：#8 已做受控对照——回退 `scripts/lib/third-party.mjs` 后 3 条新测试变红，恢复后 19/19。证明新测试确实钉住了这两个缺陷，不是恒真断言。
- **构建可重现**：#5 证明从源码构建的 `lib/` 与上游发布产物**字节一致**。这意味着源码级检出不是「看起来像在跑源码」，而是同一条构建管线。
