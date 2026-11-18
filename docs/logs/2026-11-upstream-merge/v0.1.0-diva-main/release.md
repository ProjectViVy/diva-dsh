# v0.1.0-diva-main 发布

## 提交

- `5cf370d` — `chore: merge the upstream diva/main branch (13 commits)`
  一次合并提交，含 13 处冲突解决、7 个本地上游仓指针、3 个新子模块。
- 随后一次 `docs:` 提交记录本轮状态与四件套。

## 回滚

合并前已建分支 `backup/pre-merge-diva-20261118`（指向 `main` 的 `4bc04bb`）。

```
git reset --hard backup/pre-merge-diva-20261118
git submodule update --init --recursive
```

子模块若已前进，回滚后按上面第二条把指针拉回；本地未提交的 WIP 在
`/tmp/merge-backup-20261118/` 有 8 份补丁快照（voice / laputa / continual-harness /
stage-app / memory / asr / _shared / live2d），但那只是本轮操作的临时备份，不作为长期凭据。

## 部署

```
npm run stop
npm start
```

重启后三个新插件由 `setup:components` 的注册表带出；若面板没出现，按
`npm run setup:components` 补注册（需先停服）。

## 风险

- `inspectThirdPartyPlugin` 的 `satisfiesDshRange` 已移除，外部直接 import 它的代码需要改用
  `satisfiesRange`。仓库内已无引用，`tests/third-party.test.mjs` 的独有覆盖已并入
  `tests/third-party-setup.test.mjs` 后删除。
- 三个新插件在真面板里没跑过，属「已接线、待实机」。
