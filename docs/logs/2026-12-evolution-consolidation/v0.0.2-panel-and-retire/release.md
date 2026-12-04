# 交付（C2 + C3）

## 改动范围

- `plugins/dsh-evolution/`：面板降级（`http.mjs`、`harness.mjs`、`client.js`）、引擎归档（`retired/`）、`index.mjs` 收缩、`cordis.patch.yml` 删 preset、测试增删。
- `plugins/dsh-continual-harness/`：删 Dream 桥（`dream-adapter.ts` 归档、`index.ts`/`coordinator*` 清理）、`skill-owner-runtime.ts` 去掉 `/dream/authorize` 依赖、`tool.ts` 文案、`cordis.patch.yml` 去掉 `coordinator`、测试清理。
- `plugins/dsh-laputa/`：人格 staging 显式拒绝 + README/测试同步。
- `plugins/dsh-assistant/whisper/`：能力提案改为 `evolution_retired`，`status()` 改读 `/daydream`。
- 根仓：`scripts/dream-refine.mjs` 与五个 Dream 测试归档到 `scripts/retired/`、`tests/retired/`；E7 脚本去 Dream 调用；文档加退役状态条（`docs/daydream.md`、`autodream.md`、`dream-executor.md`、`research/autodream-session-type.md`、`evolution-one-line.md`、`skills/diva-dream/SKILL.md`）。

三仓（root / dsh-evolution / dsh-continual-harness / dsh-laputa）**均未提交**，等主人明确指示。

## 生效方式

- `dsh-continual-harness` 的 `lib/` 已重建（`tsc -p tsconfig.build.json`，01:39 > src 01:32）。
- `dsh-evolution` / `dsh-laputa` / `dsh-assistant` 是源码直载（`.mjs`/`.js`），无需构建。
- 需重启宿主：`npm run stop && npm start`。

## 回滚

- 整体：`backup/pre-native-switch-20261203`（三仓）+ `.artifacts/backups/pre-native-switch-20261203/`（运行态与 profile 配置）。
- 局部：把 `retired/` 下文件移回原位、恢复 `dsh-evolution/cordis.patch.yml` 的 preset 块即可复活 Dream 会话类型。

## 已知残留（有意）

1. `records.mjs` 仍认 `source='dream'` 这一**历史数据标签**（只影响旧 evidence 查询与"至少一条原始证据"校验）。
2. `PROJECT_SKILLS` 仍装 `diva-dream`，技能本体已加退役提示；要不要改写成 native 流程，留待下一步。
3. 历史 `$DSH_HOME/evolution/{dream,daydream}/` 与 `evolution.db` 原地保留、只读。
