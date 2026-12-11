# 工作台使用

入口为 `scripts/eval/pi-mempalace.mjs`。默认使用已安装的 Pi CLI 和 `.artifacts/eval/pi-mempalace-upstream` 下的固定提交。可用 `--pi-cli` 指定 Pi 的 JavaScript CLI 路径，用 `--upstream` 指定同一提交的源码检出，检出目录需要已有原版运行依赖。

```powershell
node scripts/eval/pi-mempalace.mjs --smoke
node scripts/eval/pi-mempalace.mjs --against .artifacts/eval/pilot100-source-readback-7892 --batch 1
```

第二条执行原 100 题里的第 1 批。可重复指定 `--question <题号>` 缩小样本，也可用 `--dataset <LongMemEval JSON>` 直接输入题目。每次输出一个新的运行目录，其中的 `questions.json` 是实际使用的子集。默认保留 Pi 原版的启动记忆注入。加 `--search-only` 可关闭启动注入，单独看主动读记忆的表现。

```powershell
node scripts/eval/longmemeval.mjs score --run <运行目录> --dataset <运行目录>/questions.json --evaluator .artifacts/eval/longmemeval-official-evaluate_qa.py --judge opendesign --judge-model deepseek-v4.1-flash --proxy http://127.0.0.1:7892
```

每题独立创建 Pi home 和 SQLite 库，按题目提供的历史会话导入用户与助手原话和时间。启用原版 `memory_search` 和 `memory_recall`，关闭答题时自动保存。Pi 的 `models.json` 使用运行时环境变量引用共享凭据。旧版扩展的依赖名称在运行目录中桥接到本机 Pi 安装，扩展代码逐字节来自原版固定提交。

备选办法是另建工具循环来复用原版搜索。本工作台选择 Pi CLI 本身，以便保留真实扩展生命周期和工具选择。与既有 Diva 成绩的对照比较完整记忆栈，双方的存储组织和启动注入策略不同。
