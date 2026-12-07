# 验收清单 · v0.1.0 carve-out

## 交付物

- [x] `plugins/dsh-surfchannel` 新仓建立并推送到 `vivy-dsh/dsh-surfchannel`
- [x] 挂成根仓 submodule（`.gitmodules` 有唯一条目，101 个文件）
- [x] 登记进 `componentPackages()`
- [x] `docs/heartflow/surfchannel.md` 升到 v0.2（区分「已落地」与「未接线」）
- [x] `docs/research/surfchannel-migration.md` 迁移清单
- [x] `plugins/dsh-surfchannel/{README,PROVENANCE}.md`
- [x] `docs/logs/2026-12-surfchannel/v0.1.0-carve-out/` 四件套

## 四块能力

- [x] 观看历史：`watch.read` / `watch.append` / CLI，10 个测试守语义
- [x] 身份对齐：`align` 22 个导出，映射-only 断言
- [x] B站 工具链：73 文件 / 35 命令，CLI 真实跑通
- [x] QQ 访问工具：37 个工具，握手验证 + 基线断言
- [x] 出站地址：`qq-paths.mjs` 显式解析，不靠层级推断

## 明确未做（本轮不做，已记入遗留）

- [ ] 挂 `cordis.patch.yml` / 接 profile（接线批次）
- [ ] 修桥接 launch token（用户定「只记录不动手」）
- [ ] B站 评论出口（`x/v2/reply/add`）
- [ ] `dsh-surfcore-adapter` 改名并入
- [ ] B站 凭据配置流程

## 红线自查

- [x] **上游只读**：`plugins/surfcore` 本批一行未动（工作树里的改动来自其他会话）
- [x] **不含资产**：没搬 Live2D / 鲸鱼娘模型 / Hiyori
- [x] **不含密钥**：`state/` 未提交；`credentials.json` 从未存在也不会入库；
      `PROVENANCE.md` 里只有行数，没有 cookie/令牌
- [x] **可回滚**：`git submodule deinit -f plugins/dsh-surfchannel` + 删 `.gitmodules` 条目
- [x] **有验证**：不是「已改好」，是新仓 10/10、根仓 22/22、CLI 真实跑通
- [x] **有证据**：`docs/logs/2026-12-surfchannel/v0.1.0-carve-out/`

## 一句话状态

**能力已就位并可 import，宿主未接线，当前 3082 行为零变化。**
