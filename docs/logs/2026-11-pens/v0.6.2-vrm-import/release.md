# 发布记录 v0.6.2

## 状态

**代码与实测完成，未提交。** `.workspace/pens` 工作区里有改动，`main` 仍是 `28a94ff`。

改了什么：

```
 M README.md
 M apps/diva-vidol/IMPORT.md
M  apps/diva-vidol/src/constants/characters.ts
M  apps/diva-vidol/src/features/CharacterViewer/index.tsx
M  apps/diva-vidol/src/features/Stage/Settings/CharacterList/index.tsx
M  apps/diva-vidol/src/features/Stage/index.tsx
M  apps/diva-vidol/src/locales/default/chat.ts
M  apps/diva-vidol/src/store/character/index.ts
 M apps/diva-vidol/src/libs/vrmViewer/model.ts   (VRM1 朝向，D-015)
M  docs/DECISIONS.md            (D-014, D-015)
?? apps/diva-vidol/src/libs/localVrm/
```

建议提交信息（一条即可，功能内聚）：

```
feat: import VRM characters from the stage settings

The 人物 page of the settings drawer now accepts a .vrm file. The model is
stored in IndexedDB (diva-local-vrm) and the character is selected right away,
so imported avatars survive reloads without touching the repository. D-014
records why the file lives in browser storage instead of public/assets/agents.
```

## 没有入库的东西

- 测试用的 3 份模型（`vidol-agent-klee` 等）只存在于 Electron profile，已清理。
- `public/assets|environments|vrma` 仍是本地资产，gitignore 挡住。

## 回滚

```
git -C .workspace/pens checkout -- apps/diva-vidol
rm -rf .workspace/pens/apps/diva-vidol/src/libs/localVrm
```
（导入过的模型仍在浏览器里，和代码无关；要清就删 `diva-local-vrm` 这个库。）
