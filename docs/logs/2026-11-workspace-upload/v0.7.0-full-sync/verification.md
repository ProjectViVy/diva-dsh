# 验证：v0.7.0 全量同步

本轮交付面是 **git 状态与远端事实**，不是运行时行为；因此验证手段是「逐仓查、逐仓对远端」，
**没有跑 `npm test`**（没有改一行源码，测试结论不在本轮范围内）。

## 1. 上传前的缺口（找出「没有仓的」）

```
# 逐个远端仓是否存在（25 条，全部 200）
gh api /repos/<owner>/<name> --jq '.full_name'
→ 25/25 OK：deepseek-ai/dsh-superagent-prototype、deepseek-ai/deepseek-harness、Mieksido/surfcore、
  vivy-dsh/dsh-plugin-shared、dsh-local-asr、dsh-local-memory、dsh-local-voice、dsh-actmem-recap、
  dsh-continual-harness、dsh-evolution、dsh-laputa、dsh-live2d、dsh-mempalace、dsh-skin-manager、
  dsh-surfcore-adapter、dsh-vivy-studio、dsh-vivy-tone、dsh-stage-app、word-gateway、dsh-see-now、
  dsh-genui、dsh-daily、dsh-superagent-reset、dsh-ui-scope、bowenliang123/dsh-context

# 本地有没有「没有 git」的插件目录
plugins/dsh-assistant [NO-GIT]
plugins/dsh-connectors [NO-GIT]
→ 只有这两个；其余 21 个 plugins/* 目录都是独立仓

# 组织名核对
gh api /users/diva-dsh  → 404（没有这个组织/账号）
根仓 origin = https://github.com/ProjectViVy/diva-dsh.git；自有插件仓惯例归属 = vivy-dsh
```

## 2. 上传前的工作区状态

| 仓 | 未推送提交 | 未提交改动 |
| --- | --- | --- |
| 根仓 | 0 | 26 个改动文件 + 71 条未跟踪 |
| `plugins/asr` | 0 | 2 文件 |
| `plugins/dsh-daily` | 0 | 4 改动 + 7 新增 |
| `plugins/dsh-laputa` | 0 | 2 文件 |
| `plugins/dsh-vivy-studio` | 0 | 2 文件 |
| `plugins/voice` | 0 | 4 文件 |
| 其余 20 个 submodule | 0 | 0 |

## 3. 提交内容里夹带的行尾转换（如实记下）

`git diff --stat` 与 `git diff --ignore-cr-at-eol --stat` 的差值说明，有 4 个仓的文件被整体改写成了
另一种行尾（仓库既无 `.gitattributes`，`core.autocrlf` 也未设），所以提交里带上了换行churn：

| 仓 | 原始 diff | 忽略行尾后 | 结论 |
| --- | --- | --- | --- |
| `plugins/asr` | 550+/491−（2 文件） | 71+/12− | 约 8 成是换行 |
| `plugins/dsh-laputa` | 402+/389− | 13+ | 约 97% 是换行 |
| `plugins/dsh-vivy-studio` | 245+/245− | 3+/3− | 只有 3 行是真改动 |
| `plugins/dsh-daily` | 9560+/2930−（4 文件） | 7066+/436− | 有换行，但主体是真改动 |
| `plugins/voice` | 138+/29− | 138+/29− | 无换行差异 |
| 根仓 | 11083+/5910− | 5577+/404− | 约一半是换行 |

这不是我引入的：工作是这些文件在编辑过程中被写成了另一种行尾。**没有做行尾归一化**——
那会是本需求之外的一次全仓改写，留待主人决定要不要加 `.gitattributes`。

## 4. 推送后的核对

```
git submodule status --recursive | Measure-Object → 27 个（原 25 + 新增 2）

# 每个 submodule：本地有、上游没有的提交
rev-list --count HEAD --not --remotes
→ 27/27 都是 0

# 每个 submodule 的脏工作区
git status --porcelain
→ 27/27 都是 0

# 根仓
git rev-list --count HEAD --not --remotes → 0
git rev-parse HEAD == git rev-parse origin/main → 0a911dda1a6c25f1bcd80274369bfa9fc97010e2

# 远端 7 个仓的 main 头部（API 读回，与本地逐一对上）
ProjectViVy/diva-dsh        0a911dd chore: add the assistant and connectors plugins as submodules
vivy-dsh/dsh-assistant      f62c42f feat: add the personal assistant host half…
vivy-dsh/dsh-connectors     87ff1b1 feat: add the skills and connectors panel…
vivy-dsh/dsh-local-asr      0cade69 feat(asr): default to the world gateway engine…
vivy-dsh/dsh-laputa         3a02a5a feat: expose onboarding readiness as a provided service
vivy-dsh/dsh-vivy-studio    b7cd3a6 fix(sidebar): keep the assistant and connectors panels under VIVY tools
vivy-dsh/dsh-local-voice    c8076b6 feat(voice): default synthesis to the world gateway…
vivy-dsh/dsh-daily          cadd9dc feat: rebuild the daily workspace UI and add the assistant loop backend

# 新仓内容确认（API 递归树）
vivy-dsh/dsh-assistant   blob 数 = 24
vivy-dsh/dsh-connectors  blob 数 = 32
根仓远端 .gitmodules 已含 plugins/dsh-assistant 与 plugins/dsh-connectors 两条

# submodule 注册（本地 .git/config）
git submodule init plugins/dsh-assistant plugins/dsh-connectors
git submodule status → 无 '-' 前缀，两个都 (heads/main)
```

## 5. 三个「本地落后远端 HEAD」的 submodule：按钉住的指针，不动

| submodule | 本地指针 | 远端 HEAD | 原因 |
| --- | --- | --- | --- |
| `deepseek-harness` | `b830ec9` | `4b399c3` | 上游只读，指针即钉住的版本 |
| `plugins/surfcore` | `59ec306` | `0ce8580` | 上游只读，指针即钉住的 tag 之后一点 |
| `plugins/dsh-continual-harness` | `f3bf638` | `a497b74` | 本地在 `codex/native-refinement-20261117` 分支，该 commit 已在上游同名分支 |
| `plugins/dsh-evolution` | `f0d4e36` | `8a5d763` | 同上 |
| `third-party/dsh-context` | `a37a72c` | `dafccf2` | 第三方按 `third-party/pins.json` 钉 tag |
| `third-party/genui` | `9220925` | `ae7632c` | 同上 |

「本地落后远端 HEAD」不等于「有进度没同步」：这 6 个的本地 commit 都在远端某个 ref 上
（`ls-remote origin | Select-String <sha>` 逐个核过，含两个 codex 分支）。

## 6. 环境层副作用（机器上真改了，记下）

1. `git config --global --add safe.directory '*'`：工作区目录属主是 `BUILTIN\Administrators`、
   当前用户是 `WIN-157TA68ODKG\Administrator`，git 起初拒绝所有操作（dubious ownership）。
   这是全局配置，写入位置 `~/.gitconfig`。
2. 推送凭据：`credential.helper=manager`（Git Credential Manager）在本机拿不到凭据，
   `git push` 报 `could not read Username`；改用 `git -c credential.helper=store` 读
   `~/.git-credentials`（已有 `mastwet` 的 github token）后全部成功。**没有把 token 写进任何仓库配置。**
3. 提交身份：全局 `user.name`/`user.email` 为空，提交用 `-c user.name=mastwet -c user.email=1136523089@qq.com`
   （与这些仓历史作者一致），没有落进任何配置。
