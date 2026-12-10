# 发布说明 — DV-UI-038

## 变了什么

| 文件 | 改动 |
| --- | --- |
| `plugins/dsh-daily/client.js` | 新增 `.dl .bub--typing` / `.dl .bub--typing i` / `:nth-child(2|3)` / `@keyframes dl-typing` / reduced-motion 段；删除老世代三条已死的 `.dl-typing` 规则与其 keyframes；`role="status"` + `aria-label` 加到「正在输入」气泡 |
| `tests/daily-client.test.mjs` | +1 例：`正在输入：bub--typing 的点与动画在样式表里都对得上` |
| `docs/logs/2026-12-daily-typing-bubble/` | 四件套 + 证据 |

## 生效方式

- **客户端改动**：Ctrl+F5 即加载，**不需要重启宿主**（不改路由、不改 config、不改插件清单）。
- 不动 `package.json` / `cordis.patch.yml`，不涉及 `npm run setup`。

## 风险与回滚

- 风险面：只影响 `.bub--typing` 这一类元素，别的气泡选择器未变；删除的 `.dl-typing` 三条在当时已无匹配元素。
- 回滚：`git checkout -- plugins/dsh-daily/client.js tests/daily-client.test.mjs`（注意这两个文件里同时还压着
  DV-UI-033/034/035/036/037 的未提交改动，**不要整文件回滚**，只回退本项的两处：母版块里 `.bub--typing` 那一段、
  JSX 那四个属性）。备份在 `.artifacts/backups/` 由主人按需另存；本轮未做整文件备份（改动是定点替换）。

## 已知不完美

- 点气泡（约 30px 高）到第一行正文（约 50px）之间有一次高度跳变。这是气泡内边距决定的形状，本次没改；
  如果观感上想更平顺，最小改动是给 `.dl .bub--typing` 加 `min-height: var(--space-4) * 2 + 一行` 之类的固定高度。
- 没在真机 3082 里截「她跑起来的那几秒」，验收由主人做。
