# 验证记录

环境：macOS，`/Users/mastwet-macmini/Desktop/dsh-superagent-template`，2026-11-29 08:0x–09:4x。
Node `26.11.0`。3082 全程未重启（跑的是合并前的进程）。

## 1. 分叉取证（动手前）

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 双向分叉 | `git rev-list --left-right --count main...diva/main` | `17  8` |
| 推 diva 会被拒 | `git push --dry-run diva main` | `! [rejected] main -> main (non-fast-forward)` |
| 合并冲突预演 | `git merge-tree --write-tree main diva/main` | 10 处冲突，与实操一致 |
| diva 独有测试 | `comm -23 <(ls-tree diva/main tests) <(ls-tree main tests)` | 25 个 |
| diva 独有脚本 | 同上，`scripts/` | 9 个 |
| gitlink 谁更新 | 四个子仓逐个 `merge-base --is-ancestor` | 4/4 本地更新或本地领先 |

## 2. 合并后

| 检查 | 结果 |
| --- | --- |
| 冲突标记残留 | `grep -rn '^<<<<<<< \|^>>>>>>> '` 全仓 0 处 |
| 七个 gitlink 与 HEAD | 逐个 `ls-files -s` 对比，**全部一致**（diva 零采纳） |
| 丢失测试是否收回 | `comm -23` 结果为空，测试文件 95 → 120 |
| `npm test`（合并后） | **1867 项 / 1858 过 / 0 失败 / 9 跳过**，exit 0 |

### 冲突逐个实测

| 文件 | 取边 | 实测依据 |
| --- | --- | --- |
| `daily-client` | 本地 | diva 版 `node --test` → **195 例 101 过 94 失败**；本地版 → **60 例 56 过 0 失败** |
| `vivy-sidebar-core` | 本地 | diva 8/8、本地 20/20，都绿；取覆盖更深的本地 |
| `asr-service` | diva | 多 4 条网关回退用例，`service.catalog()` 的 `engine` 取自配置默认值 `gateway` |
| `asr-http` / `asr-store-audio` | diva | `plugins/asr/src/store.mjs:31` = `{ enabled: true, engine: 'gateway' }` |

## 3. 两个真 bug 的复现与修复

### `user-insight.js`

| 步骤 | 结果 |
| --- | --- |
| 修复前 `node --test tests/user-insight.test.mjs` | 断言失败（20 ms）+ **进程挂住 59.9 s 超时**；全量里实测跑了 **897 s** |
| 根因探针（逐层 `lstat`） | `lstat /var … symlink? true` → `THREW: Invalid directory scope` |
| 修复后 | **4/4 过，135 ms** |

关键事实：macOS 的 `/var` 是指向 `/private/var` 的符号链接，临时目录在它下面，所以祖先链检查必然命中。

### `background-search.js`

| 步骤 | 结果 |
| --- | --- |
| 修复前 | `TypeError: Cannot read properties of undefined (reading 'sources')`，栈在 `deepseek-harness/packages/web/web-deepseek-api/lib/index.js:165` |
| 根因 | rc.5 要 `auth.sources[]`；插件递的是扁平 `resolveAccountToken` |
| 第二个坑 | `web-search-deepseek` **仍要扁平三元组**，统一改会打崩它（实测 `WEB_PROVIDER_CREDENTIAL_MISSING`） |
| 修复后 | **5/5 过**，含真 import DSH 模块那一例 |

## 4. stage-app 下架

| 检查 | 结果 |
| --- | --- |
| 下架前提交 | `stage-app` +5819/-296，17 文件；`node --check` 11 个新文件全过 |
| 依赖它的根仓测试 | `vad` + `stage-hear` **35/35 过**（证明这批代码是真能用的，不是死代码） |
| 推到远端 | `828bf5c..7737bff`，`ls-remote` 确认 `7737bff` |
| 备份 | `dsh-stage-app.bundle` 4.6M（全历史）、`dsh-live2d-full.bundle` 19K |
| 下架后 `npm test` | **1765 项 / 1758 过 / 0 失败 / 7 跳过** |
| 剩余引用 | `grep -rln "stage-app" tests/` → 空；`grep -c "dsh-live2d\|stage-app" .gitmodules` → 0 |

### 测试数变化对账

```
1590  本轮起点基线（1581 过 / 9 跳过）
1867  合并 diva/main 后（+25 个套件）
1765  退役 stage-app 后（-3 个直连其源码的套件）
```

## 5. 推送与三方同点

```
git push diva   main → 6a96e26..bce4db3
git push origin main → 6a96e26..bce4db3
然后 fetch 两个远端再比对：
  local  main: bce4db3
  diva   main: bce4db3
  origin main: bce4db3
  main...diva/main   → 0  0
  main...origin/main → 0  0
```

推送前预演过 `push --dry-run`，两次都是纯快进，无强推、无 force。

## 6. 没验到的（如实记录）

- **3082 未重启**：侧栏 `相遇` 退场、`dsh-live2d` 不再注册，都还没在真实面板上看过。
- `dsh-vivy-studio` 改动在 `feat/sidebar-panel-entry-on-upstream` 分支，未合 main（该分支本就领先 origin/main 4 个提交）。
- PENS 的 `apps/stage-app` 仍是 39 文件旧快照，**不含**本轮这 5819 行。
- 舞台在 PENS 下从未启动（缺 Cubism Core 与模型）。
- 深色皮肤下 `相遇` 移除后的侧栏观感。

## 7. 子模块层收敛（追加）

### 推送前逐个确认可快进

9 个待提交子仓全部检查 `git merge-base --is-ancestor origin/main HEAD` → 全部 `yes`，即纯快进，无冲突风险。

### 各仓测试（推送前跑）

| 仓 | 结果 |
| --- | --- |
| `dsh-daily` | `node --test tests/daily-*.test.mjs` → 147 项 / 143 过 / **0 失败** |
| `plugins/memory` | `tests/memory-*.test.mjs` → **326 / 326** |
| `plugins/dsh-laputa` | `tests/laputa-*.test.mjs` → **31 / 31** |
| `plugins/dsh-evolution` | `tests/evolution.test.mjs` → **16 / 16** |
| `plugins/dsh-actmem-recap` | `tests/actmem-recap.test.mjs` → **34 / 34** |
| `plugins/dsh-continual-harness` | `npx vitest run` → 685 / 689（4 红，见下） |

### 根仓全量（gitlink 更新后）

```
npm test → 1765 项 / 1758 过 / 0 失败 / 7 跳过
```

与更新前完全一致，说明 9 个指针的移动没有引入集成回归。

### `continual-harness` 那 4 个红的取证

| 步骤 | 结果 |
| --- | --- |
| 应用改动后 | **685 / 689**，4 红 |
| `git stash` 回基线 | **3 / 26**，同文件 23 红 |
| 结论 | 改动是大幅改善（23 红 → 4 红），不是引入 |

失败断言原文：

```
AssertionError: expected 'Dream request skipped: in_progress' to contain 'DSH_HOME'
  at tests/plugin.spec.ts:781:26
```

这 4 例是 `it.each` 的同一个动作用四组参数跑。期望 summary 点名 `DSH_HOME`（控制面缺失），实际返回 `skipped: in_progress`（请求被当成已跳过）。属 `coordinator.ts` 的行为问题，本轮按「以当前运行节点为准」不动它，已在提交信息与 TODOLIST 里留档。

### 最终一致性核对

```
根仓 local / diva / origin  →  4cea974   （双向 0 0）
26 个子模块工作树          →  全部干净
与各自 origin/main 一致    →  20 个
不一致                     →  6 个，全部有意为之（见 release.md 表）
```

## 8. 重启后回归的取证与修复（追加）

### 进程切换本身是成功的

| 项 | 值 |
| --- | --- |
| 旧 PID → 新 PID | `77605` → `79804`（主人手动重启） |
| cwd | `/Users/mastwet-macmini/Desktop/dsh-superagent-template` |
| 指向 `upstream-checkout` 的打开路径 | 0 |
| 我自己的 ppid | `79804`（即我跑在新进程内） |

### 回归取证

| 检查 | 旧进程日志 | 新进程日志 |
| --- | --- | --- |
| `grep -c "skipping profile bundle"` | **0** | **1** |

原文：

```
dsh: skipping profile bundle "dsh-live2d": Error: dsh: cannot resolve profile bundle "dsh-live2d" from the dsh installation or .../profiles/superagent-local
```

### profile 四处残留（全部已清）

| 位置 | 清理前 | 清理后 |
| --- | --- | --- |
| `package.json` 依赖 | 含 `dsh-live2d`（26 个） | 0 处（25 个） |
| `dsh.profile.bundles` | 27 个含 live2d | 26 个不含 |
| `pnpm-lock.yaml` | 3 行 | 0 行 |
| `node_modules/dsh-live2d` | 软链 → 已删目录 | 已移除 |

### 修复后验证

```
grep -c "skipping profile bundle"  →  0
启动日志除 surfcore/tone 常规行外无报错
profile bundles = 26，全部可解析
inspectComponents(complete:true) → missing 0 / stale 0
```

### 守卫测试

| 用例 | 断言 |
| --- | --- |
| 合成「目录已删、条目还在」profile | `complete:true` → `stale = [['dsh-retired','target is gone']]` |
| 同上，不传 `complete` | `stale = []`（子集调用方不受影响） |
| `pruneProfileBundles` | 只删目标 bundle，其他依赖原样；二次调用是 no-op |

`npm test` → **1766 项 / 1759 过 / 0 失败 / 7 跳过**（较修复前 +1，即新守卫）。

### 自我中断的记录

`npm run stop` 停掉的就是运行本会话的 3082，会话当场中断。主人在 19:11 前后手动重启（PID 79804），profile 修改完好无损。教训已写进 summary 第十一节：涉及停服的操作要先确认自己是否在该服务内。
