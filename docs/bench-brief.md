# 新增一个试验台

给要加新实验的人（或 agent）的实操说明。契约本身在 [设计文档](superpowers/specs/2026-12-21-mechanics-lab-design.md) §4（第一期之后冻结）；这里只讲照着做的步骤和第一期踩过的坑。

## 1. 要动哪些文件

| 文件 | 作用 |
| --- | --- |
| `src/sim/<id>.js` | 物理内核，纯 JS，不引用 Three.js |
| `src/benches/<id>.js` | 表现与声明（默认导出） |
| `src/benches/index.js` | 注册表：给这一项加上 `module`、`ready: true` |
| `src/apparatus/*.js` | 新器材（需要时） |
| `tests/<id>.test.mjs` | 内核单测（Node 直接跑） |
| `tools/test-<id>.mjs` | 交互测试（真实鼠标与触摸事件） |

框架（`src/core/`、`src/ui.js`、`src/main.js`）一般不改；确实需要新钩子时，先加到契约、设计文档和框架测试里（第二期的 `ctx.running()`、`ctx.noise()`、`restore`、`recordGate` 就是这样加的）。

## 2. 内核 `src/sim/<id>.js`

导出 `createState / sanitize / step / reset / readouts / capture / conclude`，签名见设计文档 §4.2。

- **单位用 SI**（m、kg、s、N）。3D 世界用 cm，换算只在 bench 里做。
- **state 分三段**：`params`（面板可调，存档）、`ops`（学生操作得到的量，存档）、`dyn`（内部动力学量，不存档）。
- **`sanitize(s)`** 在每次操作和每次控件写入后调用：把 `ops` 夹回合法范围、归一化 `params`。存档恢复出来的 `ops` 可能缺字段或类型不对，任何输入都不能让它抛错或写出 NaN、Infinity。
- **`step(s, dt, noise = true)`**：调用方保证 `dt ≤ 1/240 s`。`noise` 是面板的「读数误差」开关（关掉时读数不带误差，由框架传入）。算出的结果非有限时保持上一状态。
- **读数走量具模型**：`quantize(value, precision, noise)`（`src/core/instruments.js`）。`readouts(s, noise)` 返回显示值；`capture(s, noise)` 返回一行记录，字段与 `table.columns` 的 `key` 一一对应。记录行里的数就是显示值，结论判断只看记录行。
- **`conclude(rows)`** 返回 `{ ok, text }`。证据不足时 `ok` 为 `false`，文字说明缺什么；判定条件要能挡住"凑数"（例如把空载的平衡记录算成证据）。

## 3. 试验台 `src/benches/<id>.js`

默认导出对象的字段见设计文档 §4.1：`id`、`name`、`grade`、`goal`、`apparatus`、`steps`、`camera`（可选 `fitWidth`）、`sim`、`controls`、`build`、`table`、`charts`、`conclude`。

- `build(ctx)` 返回 `{ group, sync(state, dt), labels(state), setAnnotations(on) }`。`group` 里 `y = 0` 是桌面。
- `ctx.hotspot(spec)` 登记热点并原样返回 `spec`；`ctx.readouts()` 给 `labels()` 取文字；`ctx.running()` 是运行/暂停状态（暂停时模型也要跟手，例如拖拽热点立即写 `ops`，但不要在 `sync` 里改 `ops`）；`ctx.noise()` 是「读数误差」开关（模型上的指针要和面板读数一致时取它）。预览页可能没有 `running` / `noise`，按可选处理。
- 可选钩子：`controlHint`（面板上的一段操作提示）、`noiseNote(state)`（读数误差对哪些量不起作用）、`recordGate(state)`（不能记录时返回原因文字，`null` 表示可以）、`restore(state)`（存档恢复后、`sanitize` 之前整理位置相关的 `ops`；想保留的选择项要自己放回去）、`columns[].blank(row)`（表格的空值）、`charts[].filter(row, state)`、`charts[].note`（图线下方的一行说明）。
- `sync` 每帧调用，把内核状态写到模型（位置、角度、指针、标注线）。不要在里面分配新对象。
- 浮标、色条、作用线都要受 `setAnnotations(on)` 控制。
- `controls` 按 `path` 绑定到 state。某种模式下没有意义的行用 `disabledWhen` 隐藏——右侧面板一屏放不下超过五行。

## 4. 3D 约定

- 1 个世界单位 = 1 cm。相机、器材、拖拽平面都用 cm。
- 器材从 `src/apparatus/` 拼装，原点约定见设计文档 §4.7。材质用 `src/core/materials.js` 与 `src/core/kit.js`，贴图用 Canvas 现画；不引入外部模型、图片、字体。
- 给需要被测试或 `screenOf` 找到的对象起 `name`。
- 看不见的命中代理用 `material.visible = false` 的网格（网格本身保持 `visible = true`），在默认视角下至少约 16 px。
- 拖拽用抓取相对位移：`first` 时记下起点，之后赋 `起点 + delta`，不要把对象直接设成指针位置。
- 两个 `atan2` 相减得到的角度差，先折算到 (−π, π] 再用。

## 5. 注册

`src/benches/index.js`：给这一项加上 `module` 并把 `ready` 改成 `true`。首页卡片、路由、存档键（`mech-lab:v1:<id>`）随之生效。

## 6. 验证

```powershell
npm test                                    # 内核单测
npm run build; npm run preview              # 应用与 dist/preview-<id>.html
node tools/shot.mjs --bench <id> --out shots/<id>-1.png
node tools/test-<id>.mjs                    # 交互测试
node tools/test-app.mjs                     # 回归：外壳与已有实验
```

- 无头 Chrome 用软件渲染，约 1 帧/秒，核时间只有墙上时间的约 5%。**一次只跑一个浏览器**；等待用"预步进内核 + 等条件"，不要用固定时长。
- Windows PowerShell 5.1 下 `--ops '{…}'` 的引号会丢，状态用 `--eval` 设置。
- 交互测试用真实鼠标与触摸事件，并且断言模型位置而不只是内核状态（第一期有两条缺陷就是这样漏掉的）。
- 截图逐张看：穿模、悬空、浮标压住器材或面板。

## 7. 完成标准

与第一期同样对待：内核单测、交互测试、端到端回归、截图检查全部通过；评审提出的 Critical 与 Important 清零。
