# 发布记录 v0.3.0

## 本轮推送

- 仓库：`ProjectViVy/pens`，分支 `main`
- 提交：`8208303 feat: import the PENS desktop UI as apps/pens-ui`
- 范围：`4bcfa7e..8208303`，8 文件、+476/−1
- 内容：`apps/pens-ui/`（6 文件）+ `README.md` Applications 条目 + `docs/DECISIONS.md` D-008

## 没有发布的东西

- 没有 GitHub Release、没有 tag、没有版本号变化（`package.json` 仍是 `0.1.0`）。
- 没有构建产物：`dist/`、`node_modules/` 未入库（新 `.gitignore` 已挡）。
- 没有 npm 包、没有安装包上传。
- 没有资产：无 Live2D Cubism Core、无模型、无字体、无第三方图片。

## 回滚

```
git -C .workspace/pens revert 8208303
```

回滚只影响 pens 仓；AppData 里的源目录与 `dist/` 未动过，源项目随时可再导一次。

## 后续（不在本轮）

- 是否给 `apps/pens-ui/` 单独建仓（若它要脱离 PENS 独立演进）。
- 是否接 `apps/stage-app/`：数字人/语音伙伴页目前是占位。
- 是否按 D-001/D-005 重做壳（Electron 45.4.1 只是当前能跑 UI 的壳，不是结论）。
