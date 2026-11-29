# v0.6.1 DivaVidol 换成主人的 VRM 舞台

- 状态：done（已推送 `28a94ff`）
- 开始：2026-11-22 11:02 ｜ 完成：2026-11-22 11:12 ｜ owner: lead
- 主人原话：「项目好像传错了，`C:\Users\Administrator\Desktop\diva-stage-vrm` 实际上应该传的是这个」「现在全部切换到我给你的这个，原来的不保留了」

## 发生了什么

上一版（v0.6.0）把 `lobehub/lobe-vidol` 的上游快照当成 DivaVidol 接了进来。真正的项目是主人
自己在 `Desktop\diva-stage-vrm` 里的工作副本：从 lobe-vidol 分叉、改成「3D 教室 + VRM 角色」。

## 做了什么

| 动作 | 结果 |
| --- | --- |
| 清掉旧快照 | `git rm -r apps/diva-vidol`（1113 个上游文件） |
| 复制工作树 | 882 文件 / 7.8 MB，排除 `node_modules`、`.next`、`.npm-cache`、`.downloads`、`.perf-tmp`、`shots`、`scratch`、日志、`tsbuildinfo`、`perf-*.png` |
| 资产 | `public/assets`（158 MB）、`public/environments`（55 MB）、`public/vrma`（33 MB）从源项目复制到本地，`.gitignore` 挡住，不入库 |
| 依赖 | `apps/diva-vidol/node_modules` 做 junction 指向源项目的 `node_modules`，省掉 1.5 GB 重装（本地操作，不入库） |
| 文档 | `IMPORT.md` 重写（来源、改动量、资产、依赖）；README / UI.md / DECISIONS 更新；新增 D-013，D-012 标记作废 |
| 冒烟 | `tools/smoke-vidol` 改为等 canvas 与场景清单出现再截图（上一版截到的是加载中的白屏） |

## 关键发现

- 相对上游 **396 个文件有真实改动**（+2908 / −71998 行）：PWA、语音列表、部分 agent runtime 被删，
  VRM 舞台模块是新增的。
- `next dev` 冷启动 20–25 秒，首次编译 17711 个模块（日志：`Compiled / in 21.2s`）。
- 开发服务器会往 `C:\` 根扫 Watchpack（`pagefile.sys` / `DumpStack.log.tmp` 报 EINVAL），
  是噪音，不影响页面。
- 字体从 `registry.npmmirror.com` 拉，本机网络常失败（`ERR_CACHE_MISS`），舞台照常渲染。
- 冷启动那一次 Next dev 徽标报过「1 error」，热启动探测 `portals=0`、日志无编译错误。

## 未验证

- 普通桌面（非提权、`%APPDATA%` 可写）下 `npm start`。
- `npm run package:win`；DivaVidol 打不打包、带不带 node_modules 都没定。
- 换机器从零：删掉 junction 后 `npm install --legacy-peer-deps` 能否复现（源项目有
  `package-lock.json` 但被上游 `.gitignore` 挡住，没入库）。
- 舞台里的互动（摸头、换场景、换动作、语音、换角色）没有在 Electron 里逐个点过。
- 生产模式（`next build` + `next start`）没试。

## 回滚

`git revert --no-commit 28a94ff`（回到上游快照那版），或者 `git revert 87764a9..28a94ff`。
本机资产与 junction 不受影响。
