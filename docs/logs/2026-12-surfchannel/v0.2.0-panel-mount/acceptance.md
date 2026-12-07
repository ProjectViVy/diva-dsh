# 验收清单 · v0.2.0 panel-mount

## 交付物

- [x] `src/channel/qq-core.mjs` —— 独立收发核心（21 测试）
- [x] `index.js` —— 宿主半身，四端点（11 测试）
- [x] `client.js` —— 左栏入口 + 主面板，落 VIVY心核
- [x] `cordis.patch.yml` + `package.json` 的 dsh 段
- [x] `scripts/setup-surfchannel.mjs` —— 装进 profile
- [x] 截图证据 `.oil-ui/surfchannel/{panel-page,panel-fixed}.png`

## 验收

- [x] 宿主启动日志无 `failed to import`
- [x] 四端点实测 200（修复前全 400）
- [x] 左栏出现在 VIVY心核，位置正确
- [x] 四个标签可切换
- [x] 选中标签对比度不再是 1.31:1
- [x] 面板只读，不写任何文件

## 红线自查

- [x] **surfcore 未动**：一行没改，含你保留的 UI 参考
- [x] 不含密钥：面板只回计数与映射，实测断言「私聊正文不出现在响应里」
- [x] 可回滚：revert 该 commit，或从 profile 摘 bundle
- [x] 有证据：截图 + 日志 + 测试输出

## 明确未做

- [ ] 30 个 `agentApi` 端点的替代（bridge.js 退役的前置）
- [ ] QQ 端到端（SnowLuma 未启动）
- [ ] 面板在有数据时的视觉
