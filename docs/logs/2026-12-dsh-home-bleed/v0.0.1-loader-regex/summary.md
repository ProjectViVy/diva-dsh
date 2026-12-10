# v0.0.1 `.dsh` 路径漏网：把加载器正则认不全的三种写法补上

- 状态：已交付（代码 + 测试）；旧残留已备份并隔离
- 范围：`scripts/surfcore-loader.mjs`（正则提取为可测函数并扩到 5 种写法）、`tests/surfcore-integration.test.mjs`（+2 用例）、`~/.dsh` 隔离
- 验证：`npm test` **1819 项 / 1812 过 / 0 失败 / 7 跳过**；加载器相关四套 **130/130**；反向对照见 `verification.md`
- 未验证：SurfCore 自家 `test:audit`；真机重启后闸门事件不再新增；Python 侧两个写口（不在本轮范围）
- 下一步：DV-OPS-026 的 ②③④ 步（`profilesRoot` 接线、Python 写口、scheduler 文案）
- 回滚：`git checkout scripts/surfcore-loader.mjs tests/surfcore-integration.test.mjs`；`~/.dsh` 见下「回滚」

## 改了什么

1. **加载器正则认全 5 种写法。** 原来只认 `path.join((os.homedir()|HOME|home), '.dsh')`，现补上
   `String(home || '')` 与 `process.env.USERPROFILE || os.homedir()`。漏掉的两种正是
   `src/dsh-health.js:18`（MCP 健康审计）和 `runtime/embedding-service.mjs:25`（向量服务发现文件）用的写法。
2. **正则从内联变成具名函数** `legacyDshHomePattern()` / `redirectLegacyDshHome()`，可被单测直接调用，
   不必再为了测正则去 spawn 一个完整子进程。
3. **加了幂等保护。** 生成的补丁本身已带 `process.env.DSH_HOME ||`，若再包一层就会随每次加载越套越深；
   现在检测到前文已有 guard 就跳过。实测二次改写结果不变。
4. **两条回归测试**：一条锁 5 种写法的重写结果 + 幂等；一条用假 HOME 跑真实 `dsh-health`，断言读到的是
   `$DSH_HOME/profiles` 而不是 `~/.dsh/profiles`。

## 影响面

- **用户可见**：SurfCore 的 MCP 健康审计不再把「真实 `~/.dsh` 里那个早已废弃的 `desktop` profile」当成当前 profile，
  那 3 条 L2「profile desktop 缺少 MCP」误报的源头消失。项目内 `superagent-local` 现在是健康态。
- **数据**：`~/.dsh` 已整体移到 `~/.dsh.retired-20261207`（rename，不是删除），归档在
  `.artifacts/backups/home-dsh-residue-20261207-071251/dot-dsh.tgz`（1,639,977 B，sha256
  `c53e5c71…31521`）。移动后 3082 服务 `npm run status` 各组件仍为 ready。
- **性能**：无。正则只在模块加载时跑一次，且多了幂等判断（一次 `startsWith`）。
- **重启要求**：3482/3082 已加载的旧代码需重启才生效。

## 未验证

- **SurfCore `test:audit` 未跑**：它是子模块自己的长套件，本轮只跑了根仓的加载器相关四套。补跑条件：下一轮动 SurfCore 时一起跑。
- **真机重启后的闸门事件**：验证只到「离线跑同一函数，结果从 `ok=false` 变 `ok=true`」，没有重启 3082 观察 `gate-events.jsonl` 是否停止追加。
- **Python 两个写口没动**：`portal_stream.py:38` 与 `window.py:93` 直接拼 `~/.dsh`，不经 Node 加载器，正则救不到，按主人的选择留到 DV-OPS-026 的下一步。

## 备注

- 原以为要改子模块，实际一行都不用——加载器是根仓的，守住红线 1。
- 取舍：**没有**把 `~/.dsh` 目录本身重建为空目录。DSH 与 SurfCore 都有 `|| ~/.dsh` 兜底，理论上某个路径解析失败时会重新创建它；
  这也是为什么删掉比留着更干净——留着反而是「有个旧 profile 在里面被审计读到」的来源。
- 反向对照做了一次失败的尝试（忘了当前 shell 的 `NODE_OPTIONS` 已带加载器），修正后才是有效对照，详见 `verification.md`。
