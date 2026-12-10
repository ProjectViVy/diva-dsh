# 发布记录 v0.1.0 dsh-im 源码级实装

- 版本：根仓未打 tag；submodule `third-party/dsh-im` @ `c4b1aa1`（upstream xmanrui/dsh-im `v5.12.0`）
- 日期：2026-12-08
- 关联条目：TODOLIST `DV-DOC-001`（IM 接入）、`DV-DOC-002`
- 关联文档：`docs/research/im-gateway-unification.md`（2026-11-10 调研，本轮首次落地其 §4 路线 B1 的**前置**：先有源码级、可复现的 dsh-im 检出）

## 交付物

| 项 | 位置 | 说明 |
| --- | --- | --- |
| dsh-im 源码级检出 | `third-party/dsh-im`（submodule） | pin 到 upstream release `v5.12.0` = commit `c4b1aa1`；fork `vivy-dsh/dsh-im` 的 `main` 领先 1 提交，故意不用 |
| 版本锚定 | `third-party/pins.json` → `plugins["dsh-im"]` | `tag: v5.12.0`、`upstream: xmanrui/dsh-im`，`why` 写明「fork 自身无 tag，这条 tag 指上游发布点」 |
| 精确版本键支持 | `scripts/lib/third-party.mjs` `satisfiesRelease()` | 裸版本号按精确匹配，`+` 后缀仍是下界 |
| ESM-only 依赖探测 | `scripts/lib/third-party.mjs` `installedForPlugin()` | `ERR_PACKAGE_PATH_NOT_EXPORTED` 时退回包位置查询 |
| 锁文件分派 | `scripts/setup-third-party.mjs` `installIn()` | `package-lock.json` → `npm ci --ignore-scripts`；`pnpm-lock.yaml` → 原 `--frozen-lockfile` |
| 回归测试 | `tests/third-party-setup.test.mjs` | +3 条（精确键、dsh-im pin、ESM-only），并改了 1 条旧断言（裸键不再抛错） |
| 文档计数 | `README.md`、`AGENTS.md` | submodule 数按实际 gitlink 更正为 29，并分档列出 |

## 未包含（明确不做）

- **不注册进 profile**：注册即会改变 3082 的启动行为，需要主人停服，本轮不越权。
- **不做 QQ 入站桥接**：dsh-im v5.12.0 的 `consumeInbound` 仅飞书实现；「dsh-im 的 QQ 消息进编排器」仍不可行，与 2026-11-10 的调研结论一致。
- **不改 dsh-im 源码**：submodule 按 AGENTS §1 当上游对待；真需要改动应走 patch 或 fork 内提交。

## 升级路径

将来 dsh-im 出新版：

1. `git -C third-party/dsh-im fetch --depth 1 origin <commit>` 并 checkout 到新的 release commit；
2. 改 `third-party/pins.json` 的 `tag`；
3. `node scripts/setup-third-party.mjs --check` 应只剩「未注册」（或直接通过）；
4. `npm run setup:third-party` 重新装依赖并构建。

若新版的 `dsh.compatibility.dshReleases` 不再包含本机 DSH 版本，`--check` 会以 `compatibility:` 前缀拒绝——这是设计行为，不要改成「跳过检查」。

## 回滚

```bash
git submodule deinit -f third-party/dsh-im
git rm -r --cached third-party/dsh-im
rm -rf third-party/dsh-im
# 再从 third-party/pins.json 删掉 "dsh-im" 条目
```

`scripts/lib/third-party.mjs` 与 `scripts/setup-third-party.mjs` 的改动是纯增量（新分支 + 新函数），可单独 `git checkout --` 回退，不影响 dsh-context / genui。
