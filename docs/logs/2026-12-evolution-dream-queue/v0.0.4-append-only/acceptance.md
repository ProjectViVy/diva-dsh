# 验收步骤 v0.0.4

> 重启 3082 之后执行；面板硬刷新。

## 前置

- `npm run stop && npm start`。
- **先决定提示词**：`prompt.md` 还是你 12:57 写的那份（`d4f92bb9b099`），它里面写着旧的 `rewrite` 契约。用新代码读它，梦会报 `failed: sentence-missing`。两个选择：
  - 点 AutoDream 页提示词卡的「恢复默认」→ 用新的内置提示词（含「找什么 / 怎么写」）；
  - 或自己改：把「输出」那段的 schema 换成 `{"dream":"…","propose":true,"field":"…","quote":"…","sentence":"- 一行","why":"…"}`，删除 `rewrite` 相关表述后保存。
- 旧版本随时可用「载入历史版本」找回。

## 步骤

1. 看 AutoDream 页顶部说明。
   - 预期：「提案往文件末尾追加一行，进『人格 → 提案』等人批」。
   - 实测：

2. 点「现在做一次梦」。
   - 预期：要么 `empty`（叙述 + 理由），要么 `dreamed`。若 `dreamed`：梦记录里出现「人格 · IDENTITY」「追加一行」「已进人格面板，等人批」。
   - 实测：

3. 打开「人格 → 提案」。
   - 预期：候选正文是**原文件 + 末尾一行**；上面原有的每一行都在；quote 是你说过的原话。
   - 实测：

4. 不批准，直接看 `/dsh-laputa/api/revisions`。
   - 预期：`current` 不变；批准前人格文件一个字不动。
   - 实测：

## 不通过时怎么反馈

- 把 `/dsh-evolution/api/dream` 里最新那条 `run` 发回来（outcome / reason / field / candidateId）。
- 如果报 `sentence-missing`：说明还在用旧契约的提示词，按「前置」换掉。
