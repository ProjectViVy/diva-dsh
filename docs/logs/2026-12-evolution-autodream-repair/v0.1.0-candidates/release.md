# 2026-12-02 本机部署

按验收命令停服、压缩 Evolution journal、重建 continual-harness、安装组件并重启 `superagent-local`。

- `plugins/dsh-continual-harness/src/tool.ts` 清理已移除的 `ownerCandidates` 字段读取及输出 schema。重建和导入检查通过。
- `scripts/setup-see-now.mjs` 识别已包含旧补丁的固定版本 `6e6d550`。对照父提交确认补丁七个文件的目标内容均已包含，后一提交只更新面板配色，因而旧补丁反向检查会失败。
- journal 原文件位于原目录下 `backup-20261202-100415/manifest.json`，可用原压缩脚本的 `--revert` 恢复最近备份。

运行时监听本机 3082。测试和健康状态见 [验证记录](verification.md)，剩余实机操作见 [验收清单](acceptance.md)。
