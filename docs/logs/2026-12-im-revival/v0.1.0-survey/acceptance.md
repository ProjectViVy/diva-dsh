# 拍板后的验收（v0.1.0-survey → 实施批次）

本轮为调研，无实施验收；以下为 D1–D5 拍板后必须过的项，供下一批次直接抄用。

## D4（fork 分支定案，10 分钟）

- [ ] `vivy-dsh/surfcore` 的 `main` 快进到 `7dc3888`（或 wip 分支内容），`git merge --ff-only`。
- [ ] 打 tag `diva-frozen-0.8.9.1`（指向 `7dc3888`）；另打 `legacy-upstream-0.8.9`（指向 `0ce8580`）作参照。
- [ ] GitHub 默认分支 = `main`，开启保护；README 顶部写「冻结遗产：只收跑不起来的修复，不接新架构、不加功能」。
- [ ] 本仓 `scripts/lib/surfcore-component-pins.json` 的 `submodule.tag` 改为 `diva-frozen-0.8.9.1`（`commit` 不变 → 渲染产物不变）。
- [ ] `npm run setup:surfcore` 无 `SURFCORE_PATCH_DRIFT`；`git status` 无子模块指针变化。

## S0（D1/D2 拍板后，隔离试装 dsh-im）

- [ ] A1 手机 Telegram 发一句 → 回复是 diva 人格口吻（不是通用助手）。
- [ ] A2 Web GUI 的 Turn 最终回答出现在 Telegram（会话同步）。
- [ ] A3 一次需要审批的动作：审批仍出现，默认拒绝（**不过则 D2 改选 B**）。
- [ ] A4 该会话在 ActMem 卡/recap 里可读到（`local` scope 判定正确）。
- [ ] A5 侧栏/皮肤无新增冲突；`npm run status` 无服务错误。
- [ ] 回滚演练：删临时 profile + 移除 `cordis.patch.yml` 条目，`superagent-local` 无变化。

## R2（出站投递，D2 之后）

- [ ] 定时任务/子代理结果能到绑定的聊天；失败返回 `bot-not-connected` 时不重试、不假装成功。
- [ ] 不写凭据进日志（`botId`/`targetId` 可留，token 不可）。
