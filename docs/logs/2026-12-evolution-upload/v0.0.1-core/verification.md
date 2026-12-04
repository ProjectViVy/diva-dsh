# 验证

- 根仓相关验证运行 `node --test --test-reporter=dot`，覆盖 `evolution*.test.mjs`、`daydream-badge.test.mjs` 和 `component-setup.test.mjs`，132 项通过。徽章仅在本地参与交叉验证。
- `dsh-evolution` 执行 `node --test --test-reporter=dot tests/*.test.mjs`，40 项通过。`dsh-laputa` 执行 `npm test -- --reporter=dot`，281 项通过、7 项跳过。
- `dsh-continual-harness` 执行 `npm test -- --reporter=dot`，672 项通过、1 项跳过、2 项失败。失败项是 Windows 下的 `0600` 文件模式断言。
- `node --test tests/assistant-whisper.test.mjs` 通过 19 项。
- 根仓全量输出包含开发启动源码锚点、所有权边界和构建补丁、子模块初始化等失败。
