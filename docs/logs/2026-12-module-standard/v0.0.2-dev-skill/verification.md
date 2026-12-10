# 验证：v0.0.2-dev-skill

运行环境：Windows，工作区 `C:\Users\Administrator\Desktop\diva-dsh`，DSH 沙箱 `workspace-write`。
`node --test` 不可用（为每个文件 spawn 子进程会被沙箱拒为 `spawn EPERM`），因此直接执行测试文件。

## 1. 测试

```
node tests/dream-skill-install.test.mjs
```

实际输出（3 项全过）：

```
✔ Dream workflow installation is idempotent and preserves user-owned skills
✔ project skills install idempotently and preserve user-owned copies
✔ every listed project skill exists and names itself
ℹ tests 3  pass 3  fail 0
```

新增的一例有牙：`diva-dream` 的 frontmatter 首次执行时因 CRLF 未归一化被判「no frontmatter」而红
（说明它真的在读文件与解析 frontmatter），归一化后通过。

## 2. 安装（本机真装，非模拟）

```
node --input-type=module -e "…installProjectSkill(process.cwd(), <home>, 'vivy-module-dev')…"
```

实际输出：

```
project skills: card-guide, diva-dream, more-faster-better-economical, vivy-module-dev
installed: C:\Users\Administrator\Desktop\diva-dsh\.artifacts\dsh-home\skills\vivy-module-dev\SKILL.md
idempotent: true
```

- 装进 `$DSH_HOME/skills/vivy-module-dev/SKILL.md`，与另外三个项目技能同级。
- 幂等：重复调用返回同一路径、内容不重写。
- **会话目录已刷新**：本会话系统消息随后列出 `vivy-module-dev`，说明宿主扫描到并推给了客户端，**无需重启**。

## 3. 内容核对

- 规格数字逐项对照三份参考面板源码（`plugins/{memory,dsh-mempalace,dsh-laputa}/src/client.js` 的 CSS 段）与调研报告 §2.1，未新增未观测的数值。
- 侧栏 order 区间、`TOOL`/`KEEP` 判据、分组结构对照 `plugins/dsh-vivy-studio/sidebar-core.js` 与线上真实注册表（报告 §2.3）。
- MSP 反例 10 条对照 `.workspace/dsh-msp-recovery/dsh-msp/lib/client.js` 行号。

## 4. 没验的

- 技能触发：`vivy-module-dev` 已出现在能力目录，但「模型在新增面板任务里是否加载它」要等真实任务，本轮无法自证。
- `npm run setup:components` 全量未跑（会重建组件、耗时且会动运行态）；本轮只单独调用了 `installProjectSkill`。
- `installProjectSkill` 只拷贝 `SKILL.md`：技能带 `references/` 时不会安装。本轮不需要，已记入 summary 的未验证项。
