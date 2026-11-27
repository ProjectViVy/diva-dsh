# 发布记录 v0.6.1

## 状态

**已提交、已推送。** 2026-11-22 11:11（Asia/Shanghai），`ProjectViVy/pens` 的 `main`
由 `87764a9` 快进到 **`28a94ff`**。

| 提交 | 内容 |
| --- | --- |
| `28a94ff` | `feat: replace the DivaVidol snapshot with the VRM stage fork` — 删掉 1113 个上游文件，换上主人工作树 882 个文件；README / UI.md / DECISIONS(D-013) 同步 |

上游历史保留：`0a19c2b`（错误的 lobe-vidol 快照）与 `87764a9` 仍在 `main` 上，按主人选择
「追加提交清除」处理，没有改写公开历史。

远端复核：

```
200 apps/diva-vidol/IMPORT.md           2871 B
200 apps/diva-vidol/HANAMI-PORT-ISSUES.md  35428 B
200 apps/diva-vidol/package.json        6290 B
404 apps/diva-vidol/public/assets
404 apps/diva-vidol/node_modules
```

## 没入库的东西

- `public/assets`、`public/environments`、`public/vrma`：246 MB VRM 资产，本地复制，`.gitignore` 挡住。
- `node_modules`（junction）、`.next`、`.npm-cache`、`.downloads`、`.perf-tmp`、`shots`、`scratch`、
  `*.log`、`*.tsbuildinfo`、`package-lock.json`（上游 `.gitignore` 挡住）。
- 根 `package-lock.json` 仍未跟踪（老问题，待定）。

## 注意

- 这次提交里有 1113 个删除 + 864 个新增，`git log --stat` 会很长；`git diff` 用
  `--find-renames` 更好读。
- `apps/diva-vidol/` 是第三方 Apache-2.0 血统 + 主人改造，`LICENSE` 保留。
- 以后同步方向未定：见 acceptance.md 的「一件必须你决定的事」。

## 回滚

```
git -C .workspace/pens revert --no-commit 28a94ff   # 回到上游快照那一版
```
