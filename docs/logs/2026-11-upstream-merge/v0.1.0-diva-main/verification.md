# v0.1.0-diva-main 验证

## 合并完整性

上游 13 个提交已全部并入，`diva/main` 是 `main` 的祖先：

```
$ git merge-base --is-ancestor diva/main main && echo YES
YES
$ git rev-list --left-right --count main...diva/main
7	0          # 本地领先 7 个（合并提交 + 原有 6 个），落后 0
```

上游新增的文件逐个核对存在：

```
$ git diff --name-status main~1 diva/main | awk '$1=="A"{print $2}' | while read f; do [ -e "$f" ] || echo "MISSING: $f"; done
（无输出）
```

## 子模块一致性

```
$ git ls-files -s | awk '$1=="160000"' | wc -l   → 26
$ grep -c "^\[submodule" .gitmodules             → 26
```

指针与实际检出逐个比对（26 个全部 `ok`，无 MISMATCH）：

```
deepseek-harness 38a6a5c（dsh-v0.2.2-rc.3，本地更新，未回退）
superagent       8c32a9d
plugins/surfcore 7dc3888（vivy-dsh fork WIP）
third-party/*    dsh-context v0.83.1 / dsh-oil-ui v0.4.13 / genui v0.16.0
```

## 测试

```
$ node --test tests/*.test.mjs
ℹ tests 1601
ℹ pass 1592
ℹ fail 0
ℹ skipped 9
```

插件与分组复跑：

| 套件 | 结果 |
| --- | --- |
| capability-hub（7 个文件） | 49/49 |
| dsh-evolution | 32/32 |
| memory + mempalace + laputa | 442/442 |
| third-party-setup | 16/16 |
| live2d | 65/65，2 条缺资产跳过 |

## 冲突解决的行为验证

`dsh-oil-ui` 声明 `engines.dsh: >=0.2.1-rc.2 <0.3.0-0`（空格 AND），上游求值器直接抛错；
补上 AND 后两种形态都成立：

```
>=0.2.1-rc.2 <0.3.0-0  @ 0.2.2-rc.3  → true
>=0.2.1-rc.2 <0.3.0-0  @ 0.3.0-rc.1  → false
^0.2.0-rc.1 || ^0.2.1-rc.1 || ^0.2.2-alpha.2 @ 0.2.2-rc.3 → true
~0.2.1                                → throws（仍拒绝未知算子）
```

## 技能副本

```
$ for s in card-guide diva-dream more-faster-better-economical; do diff -q skills/$s/SKILL.md $DSH_HOME/skills/$s/SKILL.md; done
（无输出 = 三个都在同步状态）
```

`card-guide` 在本轮之前不存在于 `$DSH_HOME/skills`；安装后它立刻出现在会话可用的技能目录里。

## 未验证

- 真面板：三个新插件（dsh-see-now / dsh-superagent-reset / dsh-ui-scope）注册需要停面板，
  而面板就是当前会话所在的 3082 进程，本轮没有擅自停服。`inspectComponents` 当前报 missing 3，
  即这三家，与预期一致。
- Windows：esbuild 预载与 PowerShell 配方未实机跑（既有债务）。
