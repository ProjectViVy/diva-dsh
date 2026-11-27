# 推送分支与提交

## 新仓（本轮创建）

| 远端仓 | 可见性 | 分支 | 首个提交 |
| --- | --- | --- | --- |
| `vivy-dsh/dsh-assistant` | public | main | `f62c42f` |
| `vivy-dsh/dsh-connectors` | public | main | `87ff1b1` |

## 插件仓

| 本地仓库 | 远端仓 | 分支 | 已推送 SHA |
| --- | --- | --- | --- |
| plugins/dsh-assistant | vivy-dsh/dsh-assistant | main | f62c42f1 |
| plugins/dsh-connectors | vivy-dsh/dsh-connectors | main | 87ff1b17 |
| plugins/asr | vivy-dsh/dsh-local-asr | main | 0cade690 |
| plugins/voice | vivy-dsh/dsh-local-voice | main | c8076b60 |
| plugins/dsh-laputa | vivy-dsh/dsh-laputa | main | 3a02a5a0 |
| plugins/dsh-vivy-studio | vivy-dsh/dsh-vivy-studio | main | b7cd3a60 |
| plugins/dsh-daily | vivy-dsh/dsh-daily | main | cadd9dc0 |

## 根仓

`ProjectViVy/diva-dsh` 的 `main`，4 条提交一次 fast-forward 推完：
`75a103f..0a911dd`（`b871164` 文档 → `8229dcc` 代码与测试 → `3daaaad` 评审截图 → `0a911dd` 子模块）。
本目录所在文档提交是后续推送回执。

`0a911dd` 里 `.gitmodules` 新增两条、两个 gitlink（mode `160000`），并把本轮 5 个已推送插件的指针一起更新。
`git submodule init` 只是本地 `.git/config` 写了两行 url，不入库。

## 边界

- 没有创建 PR、tag 或 release。
- 没有强推、没有历史重写、没有改 `.gitignore`、没有删任何本地文件。
- 上游三仓（`deepseek-harness`、`superagent`、`plugins/surfcore`）的指针没动。
- 回滚方式：对相应仓新增 revert 提交，并配套把根仓 gitlink 退回旧 SHA；不走强推。
