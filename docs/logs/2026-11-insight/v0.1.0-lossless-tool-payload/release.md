# 发布与回滚：understand_user 无损 JSON

## 交付物

| 文件 | 变化 |
| --- | --- |
| `plugins/dsh-daily/user-insight.js` | `status()` 条目按实际存在的字符串字段构造（不再产生 `url/location: undefined`） |
| `plugins/dsh-daily/index.js` | 工具 `run` 的组合句加 `?.items ?? []`（`status()` 为 null 时不再抛 TypeError） |
| `tests/user-insight.test.mjs` | 成功路径补「无 undefined 键 / url 与 location 按来源出现」断言 |
| `tests/user-insight-tool.test.mjs` | 新增协议级用例：按宿主无损规则校验工具载荷 + 旧形状必失败的对照 |
| `docs/logs/2026-11-insight/v0.1.0-lossless-tool-payload/` | 本四件套 |

无新增文件、无新依赖、无数据格式变化；`user-insight.json` 不需要迁移（旧文件本来就缺这些键）。
工作区未提交 git（按约定）。

## 生效方式

**要重启一次宿主**：`understand_user` 由插件在宿主进程里注册，改的是插件代码。

```
npm run stop
npm start
npm run status      # 端口会变，面板地址跟着变
```

影响：主人的面板断一次，会话/配置/观察数据都不丢（都在 `.artifacts/dsh-home`）。
**不需要**重建前端、**不需要**改任何配置或数据文件。
重启后验收：主会话里调用 `understand_user`（无参数）应返回观察列表而不是 `invalid output`。

## 回滚

`plugins/dsh-daily` 是根仓库的子模块，两个文件在子模块里的状态并不一样：

- `user-insight.js`：**从未提交**（子模块内 `??`）；
- `index.js`：**已修改未提交**（子模块内 ` M`），而且这份未提交改动里混着别的任务（今日卡 v2 的 route 改动）。

所以：**不要**在子模块里 `git checkout -- index.js` —— 会连带抹掉别的任务在同一文件里的未提交改动。
回滚用反向补丁脚本（只还原本轮两处改动）：

```
node .artifacts/insight-lossless-revert.mjs
```

改动后的副本另存在 `.artifacts/insight-lossless-backup/`（含两个测试文件，它们在根仓库里是未跟踪的）。
回滚后 `npm run stop && npm start`。

注意：回滚只还原代码，已经产生的观察数据不用动 —— 旧代码读到这些条目会重新把缺的键写成 `undefined`，
也就是回到「工具每次失败、面板照常」的旧状态，不会损坏数据。
