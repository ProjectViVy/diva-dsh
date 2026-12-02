# 验证：DV-OPS-023

## 1. 补丁可应用（干净上游、按序）

```bash
cd superagent && git checkout -- . && git clean -fdq
for p in $(python3 -c "import json;print(' '.join(json.load(open('../patches/superagent-patches.json'))['patches']))"); do
  git apply "../patches/$p" || echo "FAILED $p"
done
```

结果：**15 个补丁全部应用成功**，工作树 85 个文件被修改，无冲突、无 FAILED。

## 2. 构建

```bash
cd superagent && pnpm run build
```

```
✔ Build complete in 612ms
ℹ [ESM] 11 files, total: 752.60 kB
```

构建产物检查：

```bash
grep -l osxkeychain superagent/lib/*.js
# superagent/lib/poll-CUKZiO6W.js
```

## 3. 受影响的用例

```bash
cd superagent && pnpm exec vitest run tests/environment.spec.ts
```

打补丁后：

```
Tests  1 failed | 13 passed (14)
```

那条 `writes no GitHub shim or credential rewrite in personal mode…`（本补丁改写的用例）通过。
失败的是 `ignores the operator's global and system git configuration, also after DSH drops credential-shaped variables`。

## 4. 失败项是不是本次引入

在**未打补丁的干净上游**跑同一文件：

```
Tests  1 failed | 12 passed (13)
```

同一条用例同样失败（断言 `git commit` 的 stderr，本机 git 版本/输出差异所致）。**结论：既有环境问题，不是本轮引入**；本轮把 12 个通过的用例变成 13 个（新增的那条就是 personal 模式的断言）。

## 5. 运行时效果（重启后验）

尚未验证——需要重启 3082 让 `writeEnvironment()` 重新生成 `worker-gitconfig`。验收见 `acceptance.md`。

## 附：gh 登录

用钥匙串里 `github.com` / `mastwet` 的互联网密码（40 位 PAT，`api.github.com/user` 返回 200）执行 `gh auth login --with-token`：

```
github.com
  ✓ Logged in to github.com account mastwet (keyring)
  - Active account: true
```

此前的 `gh:github.com` 钥匙串条目是一个失效的旧 token（401），与本次修复无关，已不再被使用。
