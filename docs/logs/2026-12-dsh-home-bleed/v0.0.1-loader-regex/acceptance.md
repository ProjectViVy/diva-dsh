# 验收清单 v0.0.1

> 每项都可独立执行、结果二元。

## A. 代码层（离线即可，不需要重启）

- [ ] **A1** `node --test tests/surfcore-integration.test.mjs` → 27 pass / 0 fail。
- [ ] **A2** 用例名含「legacy ~/.dsh join」的那条通过 —— 它锁 5 种写法的重写结果与幂等。
- [ ] **A3** 用例名含「profile health audit reads the project-local home」的那条通过 —— 它证明审计读的是 `$DSH_HOME/profiles`。
- [ ] **A4** `npm test` → 0 新增失败。
- [ ] **A5** 把 `HOME_EXPRESSION` 缩回 `os\.homedir\(\)|HOME|home`，A2/A3 必须变红；改回后恢复全绿。（反向验证，可选但推荐）

## B. 隔离落盘（已执行，只需确认）

- [ ] **B1** `ls ~/.dsh` → `No such file or directory`。
- [ ] **B2** `ls -d ~/.dsh.retired-20261207` → 存在，含 `profiles / sessions / storages`。
- [ ] **B3** `tar -tzf .artifacts/backups/home-dsh-residue-20261207-071251/dot-dsh.tgz | wc -l` → 39。
- [ ] **B4** `shasum -a 256` 该归档 → 以 `c53e5c712604f98353809e7019393533a20d76e47f72d05c052ed59ef1631521` 开头。

## C. 真机（需要 `npm run stop && npm start`）

- [ ] **C1** 重启后 `npm run status` → `surfcore: ready`，其余组件与重启前一致。
- [ ] **C2** 重启后 `wc -l .artifacts/dsh-home/surfcore/gate-events.jsonl` → 仍为 **3**，不再追加新的「profile desktop 缺少 MCP」。
- [ ] **C3** SurfCore 设置页「诊断 / 体检」处不再提示 profile 缺 MCP。
- [ ] **C4** `ls ~/.dsh` 重启后仍不存在 —— 若有重新创建，说明还有兜底路径在写，回填 DV-OPS-026。

## D. 明确不在本轮

- [ ] D1 `scheduler.js:330` 的 `node ~/.dsh/plugins/surfcore/tools/bili.mjs selftest` 文案 → DV-OPS-026 第 ③ 步。
- [ ] D2 `plugins/dsh-see-now/client.js:1216` 的悬浮窗日志路径文案 → 同上。
- [ ] D3 `portal_stream.py:38` / `window.py:93` 的两个 Python 写口 → 同上。
- [ ] D4 `profilesRoot` 真实接线（`bridge.js:4180`）→ DV-OPS-026 第 ② 步。
