# 交付说明 v0.0.1

## 交付物

| 类型 | 路径 |
| --- | --- |
| 代码 | `scripts/surfcore-loader.mjs`（正则提取 + 扩到 5 种写法 + 幂等保护） |
| 测试 | `tests/surfcore-integration.test.mjs`（+2 用例） |
| 数据隔离 | `~/.dsh` → `~/.dsh.retired-20261207`（rename） |
| 备份 | `.artifacts/backups/home-dsh-residue-20261207-071251/dot-dsh.tgz` |

## 怎么验证

```bash
node --test tests/surfcore-integration.test.mjs       # 27/27
npm test                                              # 1819 / 1812 / 0 / 7
```

离线看修复是否生效（不需要重启）：

```bash
NODE_OPTIONS= DSH_HOME=$PWD/.artifacts/dsh-home \
  SURFCORE_LOCAL_SOURCE=$PWD/plugins/surfcore \
  node --import "file://$PWD/scripts/surfcore-loader.mjs" --input-type=module -e '
const h = await import(process.cwd() + "/plugins/surfcore/src/dsh-health.js");
const r = h.checkProfileMcp(process.env.USERPROFILE);
console.log(r.ok, r.broken.map(b => b.profile));'
```

预期：`true [ 'web' ]`（`web` 确实没装 MCP，不算回归）。

## 回滚

```bash
git checkout scripts/surfcore-loader.mjs tests/surfcore-integration.test.mjs
# ~/.dsh 恢复（若确认还需要它）：
mv ~/.dsh.retired-20261207 ~/.dsh
# 或从归档解出：
tar -xzf .artifacts/backups/home-dsh-residue-20261207-071251/dot-dsh.tgz -C ~
```

## 边界

- 未提交（按仓库规则，用户说提交才提交）。
- 未重启 3082：当前进程仍跑旧加载器，修复要重启后才对运行中的服务生效。
