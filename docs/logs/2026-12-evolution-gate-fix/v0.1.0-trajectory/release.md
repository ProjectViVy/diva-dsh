# 发布记录

## 提交

| 仓 | 分支 | 提交 | 内容 |
| --- | --- | --- | --- |
| `plugins/dsh-continual-harness`（fork `vivy-dsh`） | `fix/tail-biased-trajectory` | `c813914` | 轨迹修复 + staged outcome（5 文件 / +367 −33） |
| `mastwet/dsh-continual-harness`（新 fork） | `fix/tail-biased-trajectory` | `d7347ee` | 仅轨迹修复（上游历史，3 文件 / +267 −30） |

**两个提交不是同一棵树**：上游那份**刻意排除**了 `src/audit.ts` 与 `src/driver.ts` 的 staged 改动，
因为上游没有 `SkillOwner`、`approval` 联合类型里也没有 `pending`，带上去编译不过（`TS2367`）。

## PR

- [jasen215/dsh-continual-harness#63](https://github.com/jasen215/dsh-continual-harness/pull/63) — OPEN
  - base `main`，head `mastwet:fix/tail-biased-trajectory`
  - `changedFiles: 3`，`additions: 267`，`deletions: 30`

## 为什么需要新 fork

`vivy-dsh/dsh-continual-harness` 在 GitHub 上的 `isFork` 为 **false**、`parent` 为 **null** ——
它是**独立重新导入**的仓库，提交历史与 `jasen215` 上游毫无共同祖先
（`gh pr create` 明确报 `has no history in common with jasen215:main`）。
所以先用 `gh repo fork jasen215/dsh-continual-harness` 建了 `mastwet/dsh-continual-harness`，
再用 `git format-patch` 把改动应用到上游真实历史上，才开出 PR。

## 本机部署状态

- `lib/types/store.js`、`lib/types/driver.js`、`lib/types/audit.js` **已重建**并含修复
  （`older characters omitted` 2 处、`showing the first` 0 处、`did not fold the history` 1 处）。
- **宿主未重启**，所以运行中的 3082 仍是旧代码。
- 会话内不能执行 `npm run stop`（会杀掉本会话），重启由主人执行。

## 回滚

- fork：`git -C plugins/dsh-continual-harness checkout a7bd542` + `npm run setup:continual-harness`
- 或用 `git revert c813914`

## 未推送

根仓指针（`plugins/dsh-continual-harness` 从 `a7bd542` 移到了 `c813914`）**尚未提交**，
TODOLIST 与 docs 也未提交——按 AGENTS §6「不自动提交」，等主人发话。
