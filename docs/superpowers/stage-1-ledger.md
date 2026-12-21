# SDD ledger — plan: docs/superpowers/plans/2026-12-21-mechanics-lab.md

- 仓库：`C:\Users\huangyicao\Downloads\mechanics-lab-3d`，分支 `feat/stage-1`（从 main 的 `83e3845` 切出）
- 规格：`docs/superpowers/specs/2026-12-21-mechanics-lab-design.md`
- 工作区：`.superpowers/sdd/2026-12-21-mechanics-lab/`
- 实现前基线：`83e3845`

## Rulings（执行前）

- Ruling: 在原地建功能分支 `feat/stage-1`，不建 git worktree — 新仓库没有远端，计划里所有路径都是仓库根目录的绝对路径，worktree 会把实现放进子目录、打乱每条命令 — 代价：main 在最终快进合并前只有文档提交。
- Ruling: 子 agent 不显式指定模型 — 本会话只有一条可用路由，显式指定被拒绝（`child LLM route "lanz/lanz" is not allowed`） — 代价：无法按任务复杂度分层选模型。
- Ruling: 杠杆模型用稳定平衡（支点刀在尺身上沿、支点高于重心），不用中性平衡 — 用户选中的方案描述是"杠杆实时偏转直至平衡"，中性平衡下调平后杠杆不会自己回到水平 — 代价：与"中心轴穿过尺身"式杠杆尺的真实结构不同。规格 5.1/5.3 已写。
- Ruling: 量具模型由内核调用 `quantize`，而不是运行时 — F₁l₁、F₂l₂ 要由取整后的 F、l 相乘 — 代价：`readouts`/`capture` 多了 `noise` 参数。规格 4.2/4.6 已写。

## 预检（plan pre-flight scan）

交接面（共享文件或接口的任务对）：

| 任务对 | 交接面 | 结论 |
| --- | --- | --- |
| T1 → T2–T7, T11 | `src/core/{stage,bench,kit,materials,textures,format}.js`、构建与截图工具 | 一致：kit 的导出签名与 T5/T6/T11 的调用相符；`makeCanvas/toTexture/drawText/FONT_NUM` 与 T11 的调用相符 |
| T2 → T3 | `sim/lever.js` 的导出、state 形状、`capture` 字段 | 一致 |
| T2 → T6 | `HOLES/MAX_WEIGHTS/PIVOT_Y/THETA_MAX`、`readouts` 的 key | 一致 |
| T2 → T10 | 同一文件 `sim/lever.js` | 一致：T10 的替换块对得上 T2 的原文（`let tau` 到 for 循环、`C_VISC * w` 那行） |
| T3 → T7, T8 | `BenchRuntime` 的方法与事件、`store`、`chart` | 一致：T8 调用的方法名都在 T3 的 Produces 里 |
| T4 → T6, T7, T11 | `Pointer` 构造参数、热点契约（`priority`/`onEnd`） | 一致 |
| T4 → T6 | 预览页 `window.__bench` 与 `test-lever` 的 `screenOf` | 一致 |
| T5 → T6 | 器材原点约定与 `BEAM`/`WEIGHT` 常量 | 一致：T6 的 `hangPoint` 用 `BEAM.hangDrop − 0.32`，与 T5 的羊眼环心一致 |
| T6 → T7 | `benches/index.js`、`lever.js` 的 `camera`/`build` 返回值 | 一致 |
| T6 → T9 | `app.screenOf` 与 `test-lever` 的 `screenOf` 写法 | 一致 |
| T6 → T11 | 同一文件 `benches/lever.js` | 一致：T11 第 6 步给出完整 `labels()`，替换 T6 的同名函数 |
| T7 → T8 | 同一文件 `src/ui.js` | 一致：T8 的插入点都在 T7 的代码里 |
| T7, T8 → T9 | `tools/test-app.mjs` | 一致：T9 在"返回"之前插入，依赖 T8 的面板 DOM |
| T10 → T11 | `scaleForce` 返回字段、`ops.scale` 形状、`readouts` 的 F2/l2/over | 一致 |
| T1–T11 → T12 | README/CI 里的命令名 | 一致 |

各任务自洽（测试对代码）：

| 任务 | 检查 | 结论 |
| --- | --- | --- |
| T1 | 无单测；验证是构建 + 截图 | 一致 |
| T2 | 初始 8.5°（asin(0.015/0.10125) = 8.52°）、螺母 −3 cm、(1@10, 1@15) 约 8.6° 不碰限位、(4@25, 0) 到限位、摩擦带 0.0004 N·m | 一致（手算过） |
| T3 | 步数（16、2、12）、CSV 文本、事件顺序 | 一致 |
| T4 | 探针位移 3 cm、点击阈值 4 px | 一致 |
| T5 | 无单测；截图验收 | 一致 |
| T6 | 调平、2×10 = 1×20、拖到 15 cm、取下、轻推、暂停拖拽、触屏 | 一致（轻推抓取点避开挂孔代理） |
| T7 | 外壳断言 | 一致 |
| T8 | 面板测试先调平螺母再挂钩码 | 一致 |
| T9 | 三组数据满足结论条件（F₁、l₁ 都有变化） | 一致 |
| T10 | 竖直 1 N × 15 cm；斜拉 20° 力臂 12.5 cm（15cos20° − 4.66sin20°）；超量程 | 一致（手算过） |
| T11 | 测力计三步（启用、斜拉、竖直拉到平衡） | 一致 |
| T12 | 全量验证 | 一致 |

预检中发现并已在计划提交前修掉的问题：螺母配平条件与行程、力臂垂足公式的符号、测力计默认拉环高度、弹簧秤刻度与内核劲度系数不一致、测力计斜拉测试的期望值、存档损坏测试的坏数据行、挂孔点击语义。没有剩余冲突。

## 进度

Task 1: 实现完成（`impl-t1`，DONE_WITH_CONCERNS，提交 `d580a96`）；评审（`rev-t1`）：规格 ✅、质量 Approved；Important ×1（计划强制：挂图在默认视角不可见）→ 修复轮 1。
Task 1: Ruling: 挂图从墙面高处（px 300, py 110, pw 520, ph 360）移到试验台视角可见的左上方（px 680, py 585, pw 220, ph 180），内容等比缩小 — 评审算出原位置在任何可达视角都看不到（墙面最高可见点 y≈86.5，挂图底边 89.5），验收标准"截图里能看到挂图"优先于计划第 9 步写的"尺寸沿用原来的位置" — 代价：挂图在杠杆左后方，若显得杂乱需再挪或删。
Task 1: ⚠️ 已核：胶垫文字在默认视角太小（约 5 px）不是缺陷——文字本身正确，尺寸是电路实验室的原设计；不改。
Task 1: ⚠️ 已核：circuit-lab-3d 未被本次会话改动——工作区里的未提交改动全部是 12-15/12-16 的（用户原有），HEAD 仍是 `de0b68d`。
Task 1: minor（延后）：package-lock.json 的 resolved 指向公司内网镜像，外部机器 `npm ci` 会失败；rulerTexture 默认 maxLabel=30 会把 ±30 的数字切半（Task 5 调用时传 `maxLabel: 25`）；run-tests / build --preview / shot 在文件缺失时抛 ENOENT 而非报错信息；shot.mjs 转发所有 console.warn（软件渲染 4 行噪声）；没有骨架契约的自动化守卫；拷贝文件里的电路相关注释与未用导入。
Task 1: 修复轮 1/5（1 addressed, 0 open；提交 d580a96..d043ad6）：挂图移到 px 680 / py 585 / pw 220 / ph 180，内容等比缩小。复评（rerev-t1）：全部 addressed，无新问题。
Task 1: Ruling: 维持 px = 680 不再右移 — 实现者报告 1100×760 预览窗口下挂图左侧约 29% 出画、1280×720 下整张可见；右移到 px = 760 会把挂图放到杠杆与左侧钩码的正后方，影响刻度与浮标的可读性 — 代价：窄于约 16:9 的窗口（主要是开发用的预览页）会裁掉挂图左边。
Task 1: complete（提交 83e3845..d043ad6，review clean）
Task 2: 实现完成（`impl-t2`，DONE，提交 `a987b22`，18/18 测试通过，RED/GREEN 证据齐全）；评审（`rev-t2`）：规格 ✅、质量 Approved，无 Critical/Important；⚠️ 三项。
Task 2: ⚠️ 1 确认为真缺口 → 修复轮 1：sanitize 校验 params.g（非有限正数退回 10）+ 测试。
Task 2: Ruling: 数值异常（内核的非有限值保护触发）在 Task 8 的界面层提示，不改内核 — 内核只负责"保持上一状态"；界面在读数刷新时检查 dyn.theta/omega 是否有限，异常时状态显示"数值异常"并提示一次"点「重置」恢复" — 代价：正常操作走不到这条路径，只有存档被改坏才会看到。
Task 2: ⚠️ 3：规格 9.1 里"1×10 cm 与 1×15 cm 沉到限位"是中性平衡模型的旧句子，已改为"右端下沉约 8.6°（不碰限位）"。
Task 2: Ruling: 「记录」在状态为"摆动中"时禁用（Task 8）— 摆动中的读数既不是平衡也不是不平衡，记下来只会污染结论 — 代价：学生要等杠杆停稳才能记录。
Task 2: Ruling: 钩码模式下"读数误差"开关不改变任何读数（重与力臂都是计算值），在帮助里写明，不做额外提示 — 代价：无。
Task 2: minor（延后）：sanitize 会存下 -0（螺母取整）；pos = Infinity 会吸附到 5 cm；非有限 dyn 只能靠 reset 清除（计划强制）；结论第 2 条文案比规格多一句（规格句是前缀）；conclude 用 indexOf 找重复行对象；reset 替换 ops/dyn 对象而不是原地修改（Task 6 不要缓存 state.ops / state.dyn 引用）；报告里空载固有频率写错（无害）。
Task 2: 修复轮 1/5（2 addressed, 0 open；提交 6b7bde5..8d10162）：sanitize 校验 params.g；补摆动分支与读数顺序测试。复评（rerev-t2）：全部 addressed，无新 Critical/Important。
Task 2: Ruling: 存档恢复改成"只接受类型与默认值一致的叶子"（Task 3 的 restore 用 mergeChecked 取代 deepAssign）— 复评指出形状不对的 ops（如 left: null、right: 5）会让内核的 sanitize 抛错、打开页面即崩，Review Focus 第 1 条要求存档损坏时退回默认状态 — 代价：存档里类型正确但语义无效的值仍会进来，由 sanitize 兜底。
Task 2: minor（延后）：sanitize 的 JSDoc 与规格文字未同步 params.g 归一化（规格已改，JSDoc 留给 Task 3 顺带改）；sanitize 在碰 ops 之前先解引用 params（params 为 null 时抛错，按 state 形状不可达）。
Task 2: complete（提交 a51a2a1..8d10162，review clean）
Task 3: 实现完成（`impl-t3`，DONE_WITH_CONCERNS，提交 `9e38a86`，37/37 测试通过）；评审（`rev-t3`）：规格 ✅、质量 Needs fixes；Important ×1 → 修复轮 1。
Task 3: Ruling: `niceStep(0.03, 5)` 的期望值由 0.005 改为 0.01 — 实现者证明 brief 自身的实现返回 0.01（规则是 1/2/5×10^n），计划已同步（`6a18af1`） — 代价：无。
Task 3: ⚠️ 已核：`charts[].fit` 是字符串而 `linearFit`/`drawChart` 收布尔值——Task 8 的 brief 已写 `origin: chart.fit === 'origin'`；规格 4.1 示例的 `capture` 少写了 `noise` 参数，已改。
Task 3: ⚠️ 3 确认为真缺口（`saveOk` 启动为 true，存档不可用时首次加载不提示）→ 修复轮：构造时探测一次存档 + 用桩 `localStorage` 的测试。
Task 3: minor（延后）：`writeSave` 在 `localStorage` 完全不存在时返回 true（与注释不符，仅非浏览器环境）；`step` 对非有限 dt 无保护；监听器抛错会跳过存档；行过滤要求每列都存在、`v` 字段从不校验；`record()` 返回值不含 `t`、`toggleStep` 会产生稀疏数组；`sig3` 对 ≥1000 的值用指数记法、画布宽度没有 320 下限、没有空画布保护。
Task 3: 修复轮 1/5（2 addressed, 0 open；提交 6361435..b1af866）：图表坐标轴抽出纯函数 axisRange（按显示跨度取步长）+ 6 个期望值测试；构造时探测存档可用性 + 桩 localStorage 测试。复评（rerev-t3）：全部 addressed，无新问题。
Task 3: Ruling: 接受"构造时探测存档"的副作用——同一 bench id 的第二个运行时必须传 `save: false`，否则构造时会覆盖前一个的存档；Task 7 的缩略图渲染已传 `save: false` — 代价：无。
Task 3: complete（提交 bb623b2..b1af866，review clean）
Task 4: 实现完成（`impl-t4`，DONE_WITH_CONCERNS，提交 `79aad54`，探针测试 10/10、Node 测试 39/39）；评审（`rev-t4`）：规格 ✅、质量 Approved；Important ×2 → 修复轮 1。
Task 4: Ruling: "隐藏或已移出场景的对象不参与拾取"是契约，不只是注释 — 拾取时逐个跳过隐藏的命中（three 的射线检测不看 `visible`），并要求命中对象仍挂在场景里；看不见的命中代理继续用 `material.visible = false` 的网格 — 代价：以后不能靠 `visible = false` 的网格做命中代理。
Task 4: Ruling: 只有 `pointerup` 才算点击，`pointercancel` 与窗口失焦按取消收尾；一次只跟踪一个指针 — 触屏是既定目标，取消手势和多指都会出现 — 代价：第二根手指在第一根松开前不起作用。
Task 4: Ruling: 探针测试的三种拖拽平面改为各拖一个只属于自己平面的位移（两个分量都断言）— 评审证明原来 3 cm 的纯 x 位移在探针相机下同时落在 xz 与 view 平面里，两项检查在错误的平面上也会通过 — 代价：探针多记几个分量。
Task 4: Ruling: 接受实现者对 `build.mjs` 的唯一改动（`buildPreviews()` 里补 `mkdirSync(dist)`）— 全新检出时 `dist/` 不存在，`--preview-only` 会 ENOENT — 代价：无。
Task 4: minor（延后）：命中不看深度（非热点几何体不遮挡）；同优先级的热点按登记顺序取最后一个；预览页对畸形 `zoom`/`t` 参数不报错、`THREE.Clock` 已弃用会打警告（Task 6 顺带换成 `performance.now()`）；`deep()` 把数组当对象递归；Chrome 路径缺失时报错不指向 `CHROME_PATH`。
Task 4: 修复轮 1/5（7 addressed, 0 open；提交 bb31ee2..6e06b30，实现分三次提交 a977ad1 / 0c802c7 / 6e06b30）：拾取跳过隐藏与已移出对象、取消不算点击、单指针与失焦兜底、离开画布清提示、dispose 移除全部监听、探针平面检查加强 + 四项回归检查（17/17）。复评（rerev-t4）：全部 addressed，无新问题。
Task 4: Ruling: 任务书里我写的 `isShown` 有 bug（循环结束后 `o` 恒为 null），以实现者的正确版本为准，计划已同步 — 代价：无。
Task 4: complete（提交 b1af866..6e06b30，review clean）
Task 5: 第一个实现者（`impl-t5`）派发后 36 分钟没有任何产出（`src/apparatus/` 为空、无截图、无报告），状态询问 10 分钟无回应，机器上也没有它启动的进程——按"卡死"处理。已给它发停止指令；任务改派给新的实现者 `impl-t5b`。
Task 5: 前一个实现者（`impl-t5`）在我发出停止指令后回报：它 36 分钟里一直在读代码和设计、还没开始写文件就被叫停，没有留下任何文件。它报告了任务书 Step 1 的三处问题：立柱在 z = 0 会从杠杆尺正中穿过、刀承块压住尺身上沿；法兰螺钉被锥面埋住；挂钩与羊眼之间有约 0.16 cm 的缝。
Task 5: Ruling: 支点高度由 25 cm 改为 28 cm — 4 个钩码挂在最外侧 25 cm 孔、杠杆沉到 15° 限位时，最低一个钩码的羊眼会陷进胶垫约 0.8 cm（按 BEAM.hangDrop 4.66、WEIGHT.pitch 3.7、bottomY −2.95 手算），抬高 3 cm 后留出约 2 cm — 代价：规格与计划里所有写死的 25 / 6.34 / 8.67 / 7.34 都要跟着改（已改）；内核常量 `PIVOT_Y` 由 Task 6 的实现者顺带改。
Task 5: 第二个实现者（`impl-t5b`）写出四个文件并迭代截图后失败退出、无报告；第三个（`impl-t5c`）修了支点刀倾角（半角 30°，与 45° 导轨留出 ±15° 余量）并补拍截图后同样失败退出。
Task 5: Ruling: 连续三个实现者都没能收尾，剩余的机械步骤（看图、跑测试、写报告、提交）由控制器完成，任务照常进入任务评审 — 代价：控制器上下文里多了几段器材代码与截图；评审这道关不省。
Task 5: 实现完成（提交 `5ca54cd`）：`npm test` 39/39；控制器看过 6 张截图（1、2、4、5、8、9）。待评审。
Task 5: 评审（`rev-t5`）：规格 ✅、质量 Approved，无 Critical/Important。
Task 5: minor（延后，留给最终整分支评审分诊）："50g" 刻字弧宽太大（96 px → 64 px 可解决）；导轨前端 RAIL_FRONT 1.0 → 约 0.5 可免得俯视挡住刀；导轨悬臂 2.2 cm、底面可加筋；脚垫缩在底座轮廓里看不见；`satinSteel` 在两个文件里重复、`nutMat` 复述 brassKnurl；`bottom − (bottom − …)` 写法绕；没有常量测试。
Task 5: complete（提交 f75d87b..5ca54cd，review clean）
Task 6: 前半（`impl-t6a`，DONE，提交 `5502017`）：`lever.js`、`index.js`、`PIVOT_Y` → 28、`preview.js` 换掉 `THREE.Clock`；三张截图看过。
Task 6: 后半（`impl-t6b`，DONE，提交 `e9a59a9`）：`tools/test-lever.mjs` 12/12 通过。测试的 `waitStatus` 改成"状态稳定 0.4 s 核时间才算"，等待时 4× 快进（无头软件渲染约 1 帧/秒，核时间只有墙上时间的约 5%）。
Task 6: Ruling: 测试里等待时 4× 快进保留 — 只是节奏安排，指针交互仍在 1× 下进行，步长仍是 1/240 s — 代价：测试在这台机器上要跑约 5 分钟。
Task 6: Ruling: 状态在摆到最高点（角速度过零）时误报"右端下沉"是内核缺陷，由控制器修复（`abdc21b`：连续静止 0.25 s 才算停稳；40/40 单测通过）— 代价：停稳后状态晚 0.25 s 出现。
Task 6: 评审（`rev-t6`）：规格 ✅、质量 Approved，无 Critical/Important。⚠️"交互测试的 12/12 是在内核修复之前跑的"已由控制器在 HEAD（`abdc21b`）重跑解决：12/12 ALL PASSED。
Task 6: minor（延后）：钩码拖出杠杆外取下后再拖回不会恢复（应记住拖动前的个数）；轻推期间 `still` 不更新，状态一直显示"摆动中"；`still` 字段缺失时会变 NaN（当前不可达）；触屏检查只覆盖"挪到别的孔"分支；轻推检查只断言内核状态、没断言模型转角；暂停拖拽检查没等一帧；`fmt`/`nearestHole` 与内核重复、注册表重复了 name/grade/goal；`build` 没有 dispose（Task 9 靠遍历 group 释放）；`test-lever` 没挂到 npm 脚本（Task 7 顺带加）。
Task 6: complete（提交 5ca54cd..abdc21b，review clean）
Task 7: 前半（`impl-t7a`，DONE_WITH_CONCERNS，提交 `60caae5`）：模板、样式、`main.js`、`ui.js` 外壳；`package.json` 加 `test:probe` / `test:lever`。
Task 7: Ruling: 首页两组卡片必须在一屏内（1440×900）— 原来只放得下初中组；把任务书写死的首页 CSS 收紧为五列（`minmax(210px, 1fr)`、缩略图 16:9）— 代价：卡片变小，个别长标题会折行。
Task 7: Ruling: 墙上挂图移到支架正上方的横向小图（px 930, py 611, pw 190, ph 73）— 试验台视角里画面中心左移半个面板宽，原位置的挂图左半张在屏幕外、上沿被顶栏挡住；支架正上方是唯一不被器材和面板遮挡的位置 — 代价：挂图变小（屏幕约 440×170 px）。修复提交 `4c0e8e4`，同时让 `onRuntime()` 调 `syncSpeed()`。
Task 7: 后半（`impl-t7b`，DONE，提交 `ef0d72e`）：`tools/test-app.mjs` 15/15 通过（只改了等待方式，检查项未动）。待评审。
Task 7: 评审（`rev-t7`）：规格 ✅、质量 Approved，无 Critical/Important。
Task 7: minor（延后）：浮标层级高于面板（小窗口下可能压在右侧面板上——Task 9 的小窗口检查要看，可给 `.labels` 较低的 z-index）；进出试验台都用 `replaceState`，浏览器后退回不到首页；e2e 的 10 秒预步进绕过了帧循环（Task 9 可补"两帧之间核时间前进"的检查）；`styles.css` 没有 `.btn:disabled` 与 `:focus-visible`（Task 8 的记录按钮要用）；挂图在试验台视角里偏软；高中组第五张卡片标题折行；空格键长按会反复切换、缺少 ARIA 角色；`open()` 没有错误处理。
Task 7: complete（提交 a962726..ef0d72e，review clean）
Task 8: 实现完成（`impl-t8`，DONE_WITH_CONCERNS，提交 `a172da7`）+ 修复轮 1（`dcee97b`）：`node tools/test-app.mjs` 28/28。
Task 8: Ruling: 右侧面板在 1440×900 下必须一屏放下五段（读数改两列、"得出结论"按钮进标题）— 否则状态行和结论按钮在首屏看不到 — 代价：面板很紧凑（余量约 19 px），结论文字到三行时会溢出约 21 px 出现滚动条。
Task 8: Ruling: 摆动中禁用"记录"、数值异常提示、按钮禁用与焦点样式，都由控制器追加（规格 8、Review Focus 2）。
Task 8: Ruling: `shots/app-data.png` 只有一行、没有拟合线，不改流程；三点图线由 Task 9 的全流程截图提供。
Task 8: 评审（`rev-t8`）：规格 ✅、质量 Needs fixes；Important ×1（"一屏放下"没有余量，且新检查只测了余量最大的初始状态）。
Task 8: Ruling: 右侧面板按"可滚动面板"设计，不再承诺任何状态都一屏放下 — Task 11 还会加两个调节项，任何像素预算都撑不住；改为保证两件事始终可见：顶栏状态标签（平衡/摆动中/下沉/数值异常）、点"得出结论"后结论文本自动滚入视野。修复提交 `b655c3a`：31/31 e2e。原来的布局检查改名为"初始状态下面板一屏放得下"。
Task 8: 修复轮 2 顺带修了评审的两条 Minor：数值异常判断不再把"字段缺失"当成异常；删掉被 `.dock p` 覆盖的 `.conclusion` margin。
Task 8: 复评（`rerev-t8`）：全部 addressed，无新 Critical/Important。
Task 8: minor（延后）：状态标签在"后面打开的试验台没有状态读数"时不会重新隐藏（当前只有一个试验台）；状态读数只有 `value` 没有 `text` 时标签会显示 undefined；数值异常状态下"记录"没有禁用；"结论文本可见"检查在面板还没溢出时是空过；禁用按钮的 title 在 Chrome 里不显示；结论标题少了 `<em>`；数值异常提示没有自动化覆盖；进入试验台的头 0.25 s（核时间）记录按钮是灰的。
Task 8: complete（提交 ef0d72e..b655c3a，review clean）
Task 9: 实现完成（`impl-t9`，DONE_WITH_CONCERNS，提交 `0571a7b`）：`tools/test-app.mjs` 42 条检查；四套测试全过（npm test 40/40、test-probe 17/17、test-lever 12/12、test-app 42/42）。
Task 9: Ruling: 浮标的层叠顺序仍高于面板（`.labels` 在 DOM 里排在 `.panel` 之后且都没有 z-index）——几何检查通过只说明此刻没有重叠；控制器补上 `.panel { z-index: 2 }`、`.labels { z-index: 1 }`，以后浮标即使与面板重叠也被面板盖住 — 代价：无（首页 20、提示 30、弹窗 40、加载 50 都在其上）。
Task 9: minor（延后）：小窗口检查那一刻右侧没有钩码，右侧浮标与面板相邻的情形没覆盖；简报三组数据里第 1、3 组乘积都是 10 N·cm，图上两点重合。
Task 9: 评审（`rev-t9`）：规格 ✅、质量 Approved；Important ×3 都是"检查强度"问题（图表检查会被底色满足、像素计数代码重复、"点一次只加一个"不是泄漏检测）→ 修复轮 1（`053e0e3`）：`chartInk()` 数点色/线色像素、旧指针失效检查、层叠顺序检查、小窗口补右侧钩码、参数恢复改为非默认值。`node tools/test-app.mjs` 44/44。复评（`rerev-t9`）：全部 addressed。
Task 9: minor（延后）：旧指针检查测不出"只漏监听器"的泄漏（视图已移除但没 dispose）；三点图检查分不清三点与两点（行数由"记录了 3 组"单独断言）。
Task 9: complete（提交 b655c3a..053e0e3，review clean）
Task 10: 实现完成（`impl-t10`，DONE_WITH_CONCERNS，提交 `383e9e2`）：`npm test` 45/45（40 + 5 条测力计测试），RED/GREEN 证据齐全。
Task 10: Ruling: 任务书 Step 1 的测试夹具把支点高度写死成 25（任务书是在支点改为 28 之前抽取的），实现者改用 `lever.PIVOT_Y`——正确，计划已同步 — 代价：无。
Task 10: 评审（`rev-t10`）：Important ×1——测力计刚启用时拉环放在"水平挂钩"正下方 14 cm，杠杆倾斜时实际是松的（默认状态下读数 0 N）→ 修复轮 1（`0b71205`）：按当前倾角算实际挂钩点；补倾斜启用与 init 守卫两条测试；`npm test` 47/47。复评（`rerev-t10`）：ADDRESSED。
Task 10: minor（延后）：刚启用时写入的拉环位置绕过了 hx/hy 的夹取（当前可达范围内不会越界）；`sanitize` 现在读 `dyn.theta`（NaN θ 会污染拉环位置，不可达）；`K_SCALE`/`L0_SCALE`/`F_MAX` 未导出；超量程的读数可以被"记录"成合法的 5.0 N（Task 11 在界面上禁用）。
Task 10: complete（提交 053e0e3..0b71205，review clean）
Task 11: 实现完成（`impl-t11`，DONE_WITH_CONCERNS，提交 `070e95a`）：`npm test` 47/47、`test-lever` 15/15、`test-app` 44/44（控制器在 HEAD 复跑确认 44/44，实现者报告里的 39 是误数）。
Task 11: 评审（`rev-t11`）：规格 ❌（作用线没画到垂足、没有直角标记）、质量 Needs fixes；Important ×5 → 修复轮 1（`f9ad6d1`）：作用线改为虚线并覆盖垂足、直角标记、整体移到 z = 1.0；拉环拖动改为抓取相对；测试第 9 步先配平螺母并补模型断言；松弛时不显示 l₂ 标签；弹簧修正；调节行按模式隐藏（`disabledWhen`）。`test-lever` 16/16、`test-app` 44/44。
Task 11: minor（延后）：直角标记只露出内侧一条（另一条与力臂色条重合）；初始状态面板余量只有 5 px。
Task 11: 复评（`rerev-t11`）：五条 Important 全部 ADDRESSED，无新 Critical/Important。
Task 11: minor（延后）：直角标记只画出一条（`right-angle-1` 落在力臂色条内部；修法是把它沿作用线方向偏移 0.6 cm）；力臂短于 0.6 cm 时直角标记会画到支点另一侧；虚线两端各缩进约 0.22 cm；虚线现在压在刻度板与指针上方（z = 1.0 的代价）；初始状态面板余量为 0（再加一行调节项就会溢出）。
Task 11: complete（提交 3ea063b..f9ad6d1，review clean）
Task 12: 实现完成（`impl-t12`，DONE_WITH_CONCERNS，提交 `4ffbcbd`）：README、CI、锁文件改走 registry.npmmirror.com（53 条 resolved，版本与 integrity 不变，`npm ci` 通过）；四套测试全过（47/47、17/17、16/16、44/44）。
最终整分支评审（`final-review`，范围 83e3845..4ffbcbd，代码 42 个文件）：Ready to merge — With fixes。Important ×3：I-1 轻推左半边时指针越过支点高度会反跳到限位（atan2 差值没有折算到 (−π, π]）；I-2 4:3 / 5:4 窗口下默认视角把平衡螺母放到可视区之外；I-3 "清空数据"一次点击即删光且不可恢复。Minor 里建议一并修：打包去掉第三方版权声明、直角标记只画一条、空杠杆的记录被当成证据、松弛测力计仍显示力臂、`dispose()` 不结束进行中的拖拽。73 条延后项已分诊：3 条现在修、37 条留待后续、33 条放弃（其中 11 条已被后续任务修掉）。
Ruling: 接受评审的分诊；修复波（一次）包含 I-1~I-3、上述 Minor、评审列出的"现在修"项，加上控制器自己的几项：CI 的 Node 20 → 22、l₁ 很短时浮标压在支点上、规格 §4 契约与代码对齐（`ctx.readouts()`、`charts[].filter`、`setAnnotations`、`disabledWhen`、存档里的 `noise`）、e2e 第三组数据与第一组乘积重合、卡片标题折行、空格键长按重复、`open()` 出错处理 — 代价：修复波较大（约 12 个文件），之后只做一次范围复评。
修复波（`final-fix`，提交 `730769d`）：四套测试 48/48、17/17、17/17、46/46。
复评（`rerev-final`）：全部 addressed，无新 Critical/Important。残留 Minor：① 打开试验台失败时的提示看不见（提示容器在 `#lab` 里，回到首页后被隐藏）；② `conclude()` 把被排除的空杠杆行算进"另有 k 组不平衡"；③ 松弛测力计时记录行的 l₂ 记为 0（面板显示"—"）；④ 相机适配没有上限，极窄窗口下会被 `maxDistance` 截断；⑤ 俯视预设下 4:3 窗口里杠杆右端可能探到面板下约 13 px；⑥ M-3 的新单测没有钉住"空杠杆行 + 两组真实数据"这个假通过场景；⑦ 预设视角的飞行动画会被任何画布按压取消（第一期起就有的行为）。
Ruling: 合并到 main（本地快进，不推送）——用户已授权不再询问、按推荐执行；仓库没有远端。
Ruling: 过程记录（裁决、评审结论、延后项）提交为 `docs/superpowers/stage-1-ledger.md`，供第二期使用；`.superpowers/` 下的任务书、报告与评审包是临时产物，留在原处，不进版本库。
