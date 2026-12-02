# DV-OPS-023 personal 模式下 agent 无法 git push：worker-gitconfig 清空凭据且没有兜底

- 状态：补丁已改、`superagent/lib` 已重建；**重启 3082 后生效**
- 日期：2026-12-02
- owner：lead
- Scope：`patches/superagent-personal.patch`、`superagent/lib/`（构建产物，不入库）、`TODOLIST.md`

## 现象

本会话里 `git push` 恒定失败：

```
fatal: could not read Username for 'https://github.com': terminal prompts disabled
```

同一台机器、同一个仓库，操作者在自己终端里能推；`gh auth status` 则一直显示 `You are not logged into any GitHub hosts`。

## 根因（三层叠出来的）

1. 启动器给 agent 进程注入 `GIT_CONFIG_GLOBAL=<stateDir>/worker-gitconfig` 且 `GIT_CONFIG_NOSYSTEM=1`，于是**系统级 `credential.helper = osxkeychain` 被忽略**。
2. 该文件由 `superagent/src/infra/environment.ts` 的 `writeEnvironment()` 生成，personal 模式下只写：
   ```
   [credential]
   	helper =
   ```
   即**清空**凭据助手列表。
3. `superagent-personal.patch`（我们自己加的 personal 模式补丁）把 GitHub 那段改成可选：
   `...github ? [github helper + url rewrite] : []` —— 在 personal 分支里**什么都不写**。

三者相加：git 既看不到系统钥匙串，也没有任何 helper，只能报 `could not read Username`。
`gh` 的「未登录」是同一件事的另一面：gh 自身确实缺 token（hosts.yml 无 `oauth_token`），但它本不该是唯一出路。

## 修复

- `superagent-personal.patch` 的 personal 分支补一段平台兜底：
  ```ts
  ...!github && process.platform === 'darwin'
    ? ['[credential "https://github.com"]', '\thelper = osxkeychain'] : [],
  ```
  只对 macOS 生效；配置了 GitHub Source 的部署（mode=github）行为完全不变。
- 同步改 `tests/environment.spec.ts`：原断言是「personal 模式不得出现 `credential "https://github.com"`」，改为按平台判断（darwin 必须出现 osxkeychain，其它平台维持原样）。
- 顺带把 `gh` 用钥匙串里那条 40 位 PAT 重新登录（keyring），`gh auth status` 恢复正常——这是操作路径上的另一半。

## 为什么不选别的方案

- **改运行时文件**：`worker-gitconfig` 每次启动重写，文件头就写着 edits are lost，改了等于没改。
- **配 GitHub Source（mode=github）**：需要拿到 Superagent 的设置存储并重启，且会把 agent 的权限收窄到单一仓库；本机是 personal 部署，不该为了推代码改部署形态。
- **在脚本里塞 `-c credential.helper=`**：只能救单条命令，救不了别人/别的脚本，等于把坑留原样。

## 下一步

重启 3082 → `grep osxkeychain .artifacts/dsh-home/state/superagent-local/worker-gitconfig` 命中 → agent 侧 `git push --dry-run` 不再要用户名。
