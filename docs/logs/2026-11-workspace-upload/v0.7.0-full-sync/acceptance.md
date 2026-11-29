# 推送验收

## 我已经核过的（命令行可证）

- [x] 推送前逐个确认：25 个既有 submodule 的远端仓都存在（`gh api /repos/<owner>/<name>` 全 200）。
- [x] 只有 `plugins/dsh-assistant`、`plugins/dsh-connectors` 既无仓也无 git，owner 选定归属 `vivy-dsh` 后建仓（public，与既有 21 个一致）。
- [x] 两个新仓的 `main` 已含首个提交，API 读回 blob 数分别为 24 / 32。
- [x] 5 个插件仓的未提交改动各自成 1 条 commit 先于根仓推送；全部 fast-forward。
- [x] 根仓按「文档 / 代码与测试 / 评审截图 / 子模块」四条提交推送，未混 `node_modules`、`.artifacts/`。
- [x] 推送后 27 个 submodule：未推送提交 0、脏工作区 0；根仓未推送提交 0，`HEAD == origin/main`。
- [x] 远端 7 个仓的 `main` 头部与本地 SHA 逐一对上。
- [x] 提交里没有凭据：`docs/`、`scripts/`、`tests/`、`review/` 全量扫过
      `sk-` / `gho_` / `ghp_` / `AIza` / `client_secret` / `PRIVATE KEY`，唯一命中是
      `tests/mempalace-recall.test.mjs` 里当反例的假 key。
- [x] 没有强推、历史重写、改 `.gitignore`、删除本地文件、重启宿主。

## 需要主人自己看的

- [ ] GitHub 上两个新仓是否符合预期：`https://github.com/vivy-dsh/dsh-assistant`、`https://github.com/vivy-dsh/dsh-connectors`（**public**；要改私有我再翻）。
- [ ] 根仓 `main` 最新提交页里的 404 文件文档提交是否过目即可（含 `docs/design/` 13.5MB 图片与 `review/live/` 68 张截图）。
- [ ] 行尾 churn：4 个仓的提交里夹了 LF↔CRLF 转换（详见 `verification.md` §3）。要不要加 `.gitattributes` 归一，等你定，我没动。

## 明确没做、不能算通过

- **没跑 `npm test`**：本轮没改源码，改的是 git 状态；被提交的代码，其验证结论仍是它们各自日志里的那些。
- **TODOLIST 里 3 条 `waiting-user` 不会因为这次推送变成 done**：`DV-CON-003`、`DV-ASSIST-016`、`DV-CON-002` 都还等着宿主重启后的真机验收，代码现在已在 GitHub 上了而已。
- 产物未入库：`probe-c1..c3.png`、`tmp-e7-shots/` 仍在工作区未跟踪（理由见 `summary.md` 末节）。
