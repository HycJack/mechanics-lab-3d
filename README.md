# 3D 力学实验室

用 Three.js（r187，WebGL2）做的网页：学生在写实的 3D 试验台上做初高中力学实验——操作器材、读数、记录数据、作图、得出结论。

## 运行

双击 `dist/index.html` 即可（单文件，自包含，不联网）。

## 开发

```powershell
npm install
npm run build            # → dist/index.html
npm run preview          # 另外为每个试验台构建 dist/preview-<id>.html
npm test                 # 物理内核与运行时的单测（纯 Node）
node tools/test-probe.mjs   # 热点交互探针（真实鼠标事件）
node tools/test-lever.mjs   # 杠杆试验台交互测试
node tools/test-app.mjs     # 完整应用端到端测试
node tools/shot.mjs --bench lever --out shots/lever-1.png
```

截图与端到端测试用本机 Chrome（`CHROME_PATH` 可覆盖），软件渲染，**一次只跑一个**。

## 实验

| 实验 | 年级 | 状态 |
| --- | --- | --- |
| 探究杠杆的平衡条件 | 初中 | 已开放 |
| 探究影响滑动摩擦力大小的因素 | 初中 | 敬请期待 |
| 探究斜面的机械效率 | 初中 | 敬请期待 |
| 验证阿基米德原理 | 初中 | 敬请期待 |
| 探究动能和势能的大小与哪些因素有关 | 初中 | 敬请期待 |
| 探究加速度与力、质量的关系 | 高中 | 敬请期待 |
| 探究平抛运动的特点 | 高中 | 敬请期待 |
| 探究单摆周期与哪些因素有关 | 高中 | 敬请期待 |
| 验证机械能守恒定律 | 高中 | 敬请期待 |
| 验证动量守恒定律 | 高中 | 敬请期待 |

## 目录

`src/sim/` 物理内核（纯 JS，Node 可测）· `src/benches/` 试验台 · `src/apparatus/` 器材模型 · `src/core/` 框架（舞台、运行时、热点交互、量具、存档、图表）· `tests/` · `tools/`。

设计文档与实现计划在 `docs/superpowers/`。

## 致谢

舞台、材质、零件工具与构建脚本改写自 [3D 物理电路实验室](https://github.com/HycJack/circuit-lab-3d)（MIT，Copyright (c) 2026 HycJack）。

## 许可

MIT
