# 3D 力学实验室 第二期 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在第一期的框架上做出三个可完整使用的初中实验——探究影响滑动摩擦力大小的因素、探究斜面的机械效率、验证阿基米德原理——并让它们出现在首页。

**Architecture:** 三层分离不变：`src/sim/` 物理内核（纯 JS，Node 可测）、`src/benches/` + `src/apparatus/` 表现层（Three.js 写实模型 + 热点）、`src/core/` + `src/ui.js` 框架。框架只做三处加法式修改（见 Task 1），三个实验各自实现同一份契约。

**Tech Stack:** Three.js r187（WebGL2）、esbuild 打成单文件 HTML、puppeteer-core + 本机 Chrome（软件渲染）做截图与交互测试、Node 内置测试运行器做内核单测。

**Spec:** `docs/superpowers/specs/2026-12-25-mechanics-lab-stage2-design.md`（实现时两份一起读；规格是准绳，本计划只写"照着规格怎么做"）

## Global Constraints

- 项目根目录：`C:\Users\huangyicao\Downloads\mechanics-lab-3d`。**不得修改** `C:\Users\huangyicao\Downloads\circuit-lab-3d`。
- 依赖不变（`three`、`esbuild`、`puppeteer-core`），不新增运行时依赖；不引入任何外部资源（图片、字体、模型、网络请求），贴图用 Canvas 现场绘制。
- 单位：3D 世界用厘米（y = 0 为桌面）；内核用 SI；**`ops` 里的长度用厘米**（第一期的约定），`dyn` 用 SI。
- 写实标准与第一期相同：倒角、螺钉、材质区分、刻度清晰；单个器材三角面 ≤ 8 万。
- 无头浏览器只用本机 Chrome（`CHROME_PATH` 可覆盖），`--use-angle=swiftshader --enable-unsafe-swiftshader`；**一次只跑一个无头浏览器**。软件渲染约 1 帧/秒，等待一律"快进内核 + 等条件"，不用固定时长。PowerShell 5.1 下 `--ops` 的引号会丢，状态用 `--eval` 设置。
- 每个任务结束提交 git；提交信息用中文，格式 `feat|fix|test|docs|chore: …`。
- 第一期 §4 的契约已冻结：只加可选字段，不改已有签名。杠杆试验台的行为不得改变（回归测试必须仍然全过）。
- 截图是视觉验收的一部分：每张都要用 read_image 看过。

## Review Focus

规格没有逐条测试、但最可能伤到使用者的六种情况：

1. **存档损坏或版本不符** → 页面不能崩，退回默认状态。三个内核的 `sanitize` 都必须容忍非数字、越界和缺失字段；`restore(state)` 负责把位置相关的 `ops` 归位。测试落在 Task 1、3、6、9。
2. **触屏没有右键** → 每个"右键 / Shift+单击"操作都要有单击或拖拽的等价路径：放回起点 = 把木块拖回去；倒入量筒 = 单击挂在测力计 B 上的小桶。面板控件与 3D 热点等价。测试落在 Task 4、7、10。
3. **离开试验台再回来** → 旧的 3D 对象、热点、事件监听必须清干净。测试落在 Task 11。
4. **窗口很小或被缩放** → 右侧面板不能盖住画面，浮标不能飞出窗口，`fitWidth` 要装得下整条木板和拉环。测试落在 Task 11。
5. **暂停或慢放时拖拽** → 模型立即响应；暂停只停动力学。测试落在 Task 4、7、10。
6. **读数误差打开时结论不误判** → 容差按误差传播设定（规格 4.6、5.6、6.6）；单测要用 `noise = true` 和 `noise = false` 各跑一遍结论。测试落在 Task 3、6、9。

## File Structure

| 文件 | 职责 |
| --- | --- |
| `src/core/pull.js` | 匀速拖动：手的位置低通（电机由内核推进目标）（新增） |
| `src/sim/solids.js` | 木块、钩码、接触面、测力计的共用常量（新增） |
| `src/sim/friction.js` `incline.js` `buoyancy.js` | 三个物理内核（新增） |
| `src/apparatus/block.js` `board.js` `incline.js` `retort-stand.js` `overflow-can.js` `bucket.js` `cylinder.js` | 新器材（新增） |
| `src/benches/friction.js` `incline.js` `buoyancy.js` | 三个试验台（新增） |
| `src/benches/index.js` | 注册表：三个实验改为 `ready: true` |
| `tests/pull.test.mjs` `friction.test.mjs` `incline.test.mjs` `buoyancy.test.mjs` | 新增单测 |
| `tools/test-friction.mjs` `test-incline.mjs` `test-buoyancy.mjs` | 交互测试（新增） |
| `src/core/runtime.js` `src/ui.js` | 加法式修改（Task 1） |
| `tools/test-app.mjs`、`README.md`、`docs/roadmap.md` | 回归与文档（Task 11） |

---

### Task 1: 框架的加法式修改与共用内核工具

**Files:**
- Create: `src/core/pull.js`、`src/sim/solids.js`、`tests/pull.test.mjs`
- Modify: `src/core/runtime.js`（`chartPoints`、`restore`）、`src/ui.js`（`_updateReadouts`）、`tests/runtime.test.mjs`

**Interfaces:**
- `src/core/pull.js`：
  ```js
  export const PULL_TAU = 0.12;                         // 手的位置低通时间常数（s）
  export const PULL_SPEEDS = [2, 4, 8];                  // 匀速电机档位（cm/s）
  export function createPull(x, v = 0)                   // → { x, v }，x：手的位置（m），v：手的速度（m/s）
  export function stepPull(p, target, dt)
  // p.x += (target − p.x)·(1 − exp(−dt/τ))；p.v = Δx/dt。匀速电机由内核负责：每步把目标（ops.hand）推进 速度·dt 再传进来
  ```
- `src/sim/solids.js`：
  ```js
  export const BLOCK = Object.freeze({ mass: 0.100, len: 0.08, wid: 0.05, thick: 0.03 });        // kg、m；木块 8 × 5 × 3 cm
  export const AREA = Object.freeze({ flat: 0.0040, side: 0.0024 });                             // m²
  export const WEIGHT_MASS = 0.050;                                                               // kg
  export const SURFACES = Object.freeze({ wood: Object.freeze({ label: '木板', mu: 0.30 }), cotton: Object.freeze({ label: '棉布', mu: 0.45 }), towel: Object.freeze({ label: '毛巾', mu: 0.60 }) });
  export const MU_STATIC_RATIO = 1.25;
  export const SCALE = Object.freeze({ K: 100, L0: 0.12, FMax: 5, C: 2.5 });                    // N/m、m、N、N·s/m
  ```
- `runtime.chartPoints(chart)`：`chart.filter` 存在时调用 `chart.filter(row, this.state)`（原来只传 `row`）。
- `runtime.restore(d)`：末尾调用 `this.bench.restore?.(this.state)`（可选钩子；杠杆没有，不受影响）。
- `ui._updateReadouts()`：在现有原因判断之后加一条——`const gate = fault || paused ? '' : this.bench.recordGate?.(this.runtime.state)`（前两个原因成立时不必再问）；`reason = fault ? '数值异常' : paused ? '已暂停，器材有改动' : (typeof gate === 'string' && gate) || (over ? '超过量程' : swinging ? '摆动中' : '')`。

**Steps:**
- [ ] 先写 `tests/pull.test.mjs`（低通一步的位移与速度；单调靠近、收敛后速度归零；目标拉回时手能往回走；调用方每步把目标推进 速度·dt 时手匀速跟随、滞后约 速度·τ），再写 `src/core/pull.js`、`src/sim/solids.js`。
- [ ] `runtime.js`：两处改动；`tests/runtime.test.mjs` 加两条：filter 收到 state；restore 后调用了 `bench.restore`（用一个带 `restore` 钩子的 bench 桩）。
- [ ] `ui.js`：记录门控加 `recordGate`。
- [ ] 跑 `npm test`（原有 68 项 + 新增全过）、`npm run build`。

**Tests:** `npm test`；不需要浏览器。

**Commit:** `feat: 第二期框架补充——匀速拖动、共用常量、记录门控、按状态过滤图线、存档恢复钩子`

---

### Task 2: 器材——木块与长木板

**Files:**
- Create: `src/apparatus/block.js`、`src/apparatus/board.js`
- Modify: `src/benches/_apparatus.js`（器材总览页：摆上木板、木块、两个钩码、弹簧测力计）

**Interfaces:**
- `buildBlock({ face = 'flat' } = {}) → THREE.Group`：原点是着地面的中心，底面 y = 0；平放时 8（x）× 3（y）× 5（z）cm，侧放时 8 × 5 × 3；前端（+x）有挂钩；`userData.setFace('flat' | 'side')` 切换；`userData.hookLocal`（Vector3）给出挂钩挂点在木块局部坐标的位置；`userData.topY` 给出顶面高度。
- `buildBoard({ length = 80, width = 12, thick = 1.2, surface = 'wood' } = {}) → THREE.Group`：原点是木板左端中线、底面；`userData.setSurface(key)` 铺上棉布（薄、浅蓝灰）或毛巾（厚、奶白）或露出木板；`userData.top` 是上表面高度（含铺垫）。

**Steps:**
- [ ] 木块：松木色（比木板浅），木纹贴图；四周小圆角；挂钩用 `tubeGeometry` 做在 +x 端面的中部；`setFace` 切换时同时更新 `hookLocal`、`topY`。
- [ ] 木板：榉木色，板面有细木纹；棉布与毛巾用 `M.cloth` 加一张 Canvas 织纹贴图（毛巾更厚、纹理更粗）；铺垫是盖在板面上的一层薄板，四边略微包边。
- [ ] 在 `_apparatus.js` 里摆出"木板 + 平放木块 + 2 个钩码 + 水平拉着的测力计"。
- [ ] 截图两张（总览、斜视近景），用 read_image 看：木纹方向、圆角、挂钩位置、铺垫厚度；没有穿模。

**Tests:** 视觉检查（`node tools/shot.mjs --bench _apparatus --out shots/block-board-1.png`、`--az 35 --el 25 --zoom 1.6`）。

**Commit:** `feat: 器材——木块与长木板（木板 / 棉布 / 毛巾三种接触面）`

---

### Task 3: 滑动摩擦力内核

**Files:**
- Create: `src/sim/friction.js`、`tests/friction.test.mjs`

**Interfaces:**
- 导出 `createState`、`sanitize`、`step`、`reset`、`readouts`、`capture`、`conclude`、`status`、`place`，以及常量 `X_MIN = 0.10`、`X_MAX = 0.70`、`X0 = 0.10`、`HAND_MIN = 0.12`、`HAND_MAX = 0.17`（m）。
- 状态（规格 4.3）：
  ```js
  { params: { g: 10 },
    ops: { n: 0, face: 'flat', surface: 'wood', hand: 22, motor: { on: false, speed: 4 } },   // hand：cm；speed：cm/s
    dyn: { x: X0, v: 0, a: 0, F: 0, pull: createPull(X0 + HAND_MIN), still: 0, fault: false },
    t: 0 }
  ```
- `step(s, dt)` 的骨架：
  ```js
  if (o.motor.on) o.hand = Math.min(o.hand + o.motor.speed * dt, (X_MAX + HAND_MAX) * 100);   // 电机：目标（cm）匀速前进
  stepPull(d.pull, o.hand / 100, dt);                     // 手按低通跟随目标（不要从手的位置再推进：那样手只会以 3% 的速度爬）
  const dist = d.pull.x - d.x;
  const F = clamp(SCALE.K * (dist - SCALE.L0) + SCALE.C * (d.pull.v - d.v), 0, SCALE.FMax);
  const m = BLOCK.mass + WEIGHT_MASS * o.n, N = m * s.params.g, mu = SURFACES[o.surface].mu, fs = MU_STATIC_RATIO * mu * N;
  let a = 0, v = d.v;
  if (Math.abs(v) < V_EPS) { if (F > fs) { a = (F - mu * N) / m; v += a * dt; } }      // 静止：静摩擦
  else { a = (F - mu * N) / m; v += a * dt; if (v <= 0 && F <= fs) { v = 0; a = 0; } }  // 滑动：动摩擦
  let x = d.x + v * dt;
  if (x >= X_MAX) { x = X_MAX; v = 0; a = 0; o.motor.on = false; o.hand = d.pull.x * 100; }   // 到终点：电机停，目标退回手的位置（否则手还会向超前几毫米的旧目标靠拢，读数虚高）
  if (!Number.isFinite(v) || !Number.isFinite(x)) { d.fault = true; return; }
  d.x = x; d.v = v; d.a = a; d.F = F;
  d.still = v >= V_MIN && Math.abs(a) <= A_TOL ? d.still + dt : 0;
  s.t += dt;
  ```
  常量：`V_EPS = 1e-4`、`V_MIN = 0.005`（m/s）、`A_TOL = 0.02`（m/s²）、`STILL_TIME = 0.4`（s）。
- `status(s)`：`已到终点` / `静止` / `加速` / `减速` / `匀速`（规格 4.3）。
- `sanitize(s)`：夹 `n`、`face`、`surface`、`motor.speed`；`ops.hand` 夹进 [100·x + 12, 100·x + 17]；`params.g` 必须是有限正数。
- `place(s, x)`：把木块放到 `x`（m，夹回范围），`v = 0`，`a = 0`，手与 `ops.hand` 一起夹回。
- `readouts(s, noise)` / `capture(s, noise)` / `conclude(rows)`：规格 4.4–4.6。`capture` 的行带隐藏字段 `surface`。

**Steps:**
- [ ] 先写测试（规格 §10 的 friction 一行 + 下面这些），确认 RED，再写实现。
- [ ] 测试要点：
  - 电机打开 4 s 后木块匀速，`|F − μk·N| ≤ 0.01 N`，状态 `匀速`；到终点后电机自动关、读数不再爬升。
  - 静止时 `F ≤ μs·N` 不动；`F` 刚超过阈值开始滑。
  - 手动把手放到 `x + 13 cm`：`F = K·(0.13 − 0.12)`；手夹在 [x + 12, x + 17] 之外时被夹回。
  - `place` 把木块推回 0.10，手跟到 22 cm。
  - 结论：g = 10 与 9.8 各跑一遍；3 个不同 N、三种接触面、两种面积各造一组行，三条结论都成立；缺一组时对应那条不成立；噪声开与关都跑。
  - 读数误差开着时 F 的显示值落在真值 ±0.1 N 内。

**Tests:** `npm test`（纯 Node）。

**Commit:** `feat: 滑动摩擦力内核（静 / 动摩擦、匀速拖动、读数与结论）+ 单测`

---

### Task 4: 滑动摩擦力试验台

**Files:**
- Create: `src/benches/friction.js`、`tools/test-friction.mjs`
- Modify: `src/benches/index.js`（`friction` 一项加 `module`、`ready: true`）、`src/styles.css`（`.conclusion` 加 `white-space: pre-line`）、`src/ui.js`（10 Hz 刷新时顺带 `syncControls()`）

**Interfaces:**
- bench 模块（契约见第一期 §4.1 + 第二期 §3）：`id: 'friction'`，`camera: { pos: [0, 34, 118], target: [0, 6, 0] }`，`fitWidth: 96`，`sim`、`controls`、`controlHint`、`build`、`table`、`charts`、`conclude`、`recordGate`、`restore`。
- `controls`（同时最多 5 行）：
  ```js
  { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
  { path: 'ops.n', label: '钩码个数', kind: 'stepper', min: 0, max: 4, step: 1 },
  { path: 'ops.surface', label: '接触面', kind: 'choice', options: ['wood', 'cotton', 'towel'], labels: ['木板', '棉布', '毛巾'] },
  { path: 'ops.motor.on', label: '匀速拖动', kind: 'toggle' },
  { path: 'ops.motor.speed', label: '速度', kind: 'choice', options: [2, 4, 8], labels: ['慢', '中', '快'], unit: 'cm/s', disabledWhen: { path: 'ops.motor.on', is: false } },
  ```
- `build(ctx)`：木板沿世界 X 摆放（左端 x = −40 cm，板面朝上）；**木块的原点在 `dyn.x·100 − 40 − block.userData.hookLocal.x`**（`dyn.x` 是木块挂钩的位置，不是木块中心；`hookLocal.x` = 4.81 cm，读实时值）；钩码**侧躺**在木块顶面（复用 `hook-weight.js`，钩子朝 −x，`rotation.z = +π/2`）：每只的模型原点放在木块局部 x = −1.72（钩码沿轴向占 [−0.27, 3.71]，这样它的中点落在木块中央）、y = `topY + WEIGHT.r`；平放时每层两只（z = ±1.05），侧放时每层一只（z = 0，第二层再高 2·WEIGHT.r）；竖着叠放会把上面一只压进木块里，不要那样做；弹簧测力计（复用 `spring-scale.js`）的挂钩挂在木块挂钩上、筒身指向拉环（+x），`setExtension(dyn.F)`；拉环处一个看不见的圆片（r = 1.4 cm）作拖拽热点。
- 热点（规格 4.2）：木块拖动（`plane: 'xz'`，调用 `sim.place(s, x0 + delta.x / 100)`，抓取相对）；木块单击（平放 ↔ 侧放）；木块右键 / Shift+单击（放回起点）；钩码单击（0→1→…→4→0 循环）、右键 / Shift+单击（减一）；拉环拖动（`plane: 'xz'`，写 `ops.hand`）；铺垫单击（切换接触面）。
- `sync(state)`：木块位置与朝向、钩码数量与叠放、测力计位置 / 朝向 / 伸长、拉环位置；`labels(state)`：F 浮标贴在测力计旁、N 浮标贴在木块上方、速度浮标；`setAnnotations(on)`。
- `recordGate(state)`：`sim.status(state)` 不是 `匀速` 时返回原因（`还没有匀速：${status}`；`已到终点` 时返回 `木块已到终点，把它拖回起点再测`）；其中慢档 + 毛巾 + 3 个以上钩码（`ops.motor.speed === 2 && ops.surface === 'towel' && ops.n >= 3`）木块会黏滑、永远到不了匀速，这一条返回 `慢档 + 毛巾 + 3 个以上钩码：木块走走停停（黏滑），示数不稳，换中档再记录`；否则 `null`。
- `controlHint`：`平放 / 侧放：单击木块；放回起点：把木块拖回去。慢档 + 毛巾 + 3 个以上钩码时木块会时走时停（真实的粘滑现象），换中档或快档。`
- `restore(state)`：`sim` 的同名函数。
- 两处框架小改：结论文字是三行用 `\n` 连起来的，`.conclusion` 要 `white-space: pre-line`；内核在 `step` 里关掉电机时不发运行时事件，面板开关要在 10 Hz 刷新里跟上——在 `_updateReadouts()` 里调一次 `syncControls()`，并确认它不会打断正在操作的控件。

**Steps:**
- [ ] 写 `src/benches/friction.js`；注册。
- [ ] 预览页截图两张（初始、匀速拖动中），用 read_image 看构图与浮标。
- [ ] 写 `tools/test-friction.mjs`（照 `tools/test-lever.mjs` 的结构：真实鼠标事件；`waitStill` / `waitStatus` 等条件）：
  - 面板打开「匀速拖动」→ 等 `匀速` → `F ≈ 0.3 N`；点「记录」→ 1 行；记录按钮在 `加速` 时禁用且旁边写着原因。
  - 步进器加到 2 个钩码 → 再拖一次 → `F ≈ 0.9 N`。
  - 单击铺垫 → 毛巾；单击木块 → 侧放（面积 24 cm²）；右键木块 → 回到起点。
  - 拖动拉环（真实鼠标）→ 手移动、测力计跟着伸长。
  - 触屏点一下木块（`page.touchscreen.tap`）→ 放回平放 / 侧放切换。
  - 三组数据后点「得出结论」→ 文本含"压力越大"。
  - 没有页面错误。
- [ ] 跑 `npm test`、`node tools/test-friction.mjs`（约 4–6 分钟）。

**Tests:** `npm test`；`node tools/test-friction.mjs`；截图检查。

**Commit:** `feat: 滑动摩擦力试验台（3D 操作、匀速拖动、记录与结论）+ 交互测试`

---

### Task 5: 器材——斜面与支架

**Files:**
- Create: `src/apparatus/incline.js`
- Modify: `src/benches/_apparatus.js`（摆上斜面、木块、测力计）

**Interfaces:**
- `buildIncline({ length = 100, width = 12, thick = 1.2, height = 20, surface = 'wood' } = {}) → THREE.Group`：原点是铰链（板底端中线、底面）；`userData.setHeight(h)`（cm，10–30，板绕铰链转 `asin(h / length)`）；`userData.setSurface(key)`；`userData.pointAt(x, y)` 把板面局部坐标（沿板 x cm、离板面 y cm）换成世界坐标；`userData.angle`。
- 组成：底座（带铰链座）、木板（板面印 0–100 cm 刻度）、支架（一根带挂钩的立杆，顶在板底 60 cm 处，挂钩高度随 `h` 变化）、竖直刻度尺（0–35 cm）。

**Steps:**
- [ ] 建模；`setHeight` 只改板的角度与支架立杆的长度 / 位置。
- [ ] 截图两张（h = 10 与 h = 30），用 read_image 看：板与支架接触、刻度尺读数与板端高度一致、没有穿模。

**Tests:** 视觉检查。

**Commit:** `feat: 器材——斜面与支架（高度可调、板面刻度、竖直刻度尺）`

---

### Task 6: 斜面机械效率内核

**Files:**
- Create: `src/sim/incline.js`、`tests/incline.test.mjs`

**Interfaces:**
- 导出与 friction 相同的函数集，常量 `L = 1.00`、`X_MIN = 0.09`、`X_MAX = 0.83`、`X0 = 0.09`、`H_MIN = 10`、`H_MAX = 30`、`H_STEP = 0.5`。
- 状态：`ops: { h: 20, n: 0, surface: 'wood', hand: 21, motor: { on: false, speed: 4 } }`，`dyn` 同 friction。
- `step`：与 friction 相同的手 / 测力计部分；沿斜面的合力 `net = F − G·sinθ`；静止判据 `|net| ≤ μs·G·cosθ`；滑动时 `a = (net − μk·G·cosθ·sign(v)) / m`；`x` 到 0.83 停住、电机关（同样把目标退回手的位置 `o.hand = d.pull.x * 100`）。
- `readouts`：规格 5.4。`s`、`hGain`、`F` 是显示值；`Wu = G·hGain / 100`、`Wt = F·s / 100`（J）、`eta = Wu / Wt · 100`（%）由显示值算出。
- `capture` 的行带隐藏字段 `surface`、`k = hGain / s`。
- `conclude`：规格 5.6（容差按误差传播）。

**Steps:**
- [ ] 先写测试，确认 RED，再写实现。
- [ ] 测试要点：
  - h = 20 cm、木板、空木块：匀速时 `|F − (G·sinθ + μk·G·cosθ)| ≤ 0.01 N`；`eta` 在 39–42% 之间。
  - h = 10 / 20 / 30 cm 三行：k 递增，η 递增；结论规则 1、2 成立。
  - h = 20 cm、n = 2 与 n = 4 两行（G = 2 N、3 N）：η 相差不超过容差；规则 3 成立。
  - 噪声开与关、g = 10 与 9.8 各跑一遍。
  - `sanitize` 把 h 夹回 [10, 30] 并取 0.5 cm 整数倍；`place` 与手的夹取同 friction。

**Tests:** `npm test`。

**Commit:** `feat: 斜面机械效率内核（沿斜面拉动、功与效率、结论）+ 单测`

---

### Task 7: 斜面机械效率试验台

**Files:**
- Create: `src/benches/incline.js`、`tools/test-incline.mjs`
- Modify: `src/benches/index.js`

**Interfaces:**
- `id: 'incline'`，`camera: { pos: [18, 40, 124], target: [0, 12, 0] }`，`fitWidth: 110`。
- `controls`：`g`（select）、`斜面高度`（`range`，path `ops.h`，10–30，step 0.5，unit cm）、`钩码个数`（stepper）、`匀速拖动`（toggle）、`速度`（choice，`disabledWhen` 同 friction）。
- 热点（规格 5.2）：支架挂钩拖动（`plane: 'xy'`，写 `ops.h`）；钩码单击 / 右键；板面单击（切换木板 / 棉布）；木块拖动（沿斜面，`sim.place`）、右键 / Shift+单击（放回起点）；拉环拖动（沿斜面方向，写 `ops.hand`）。
- `sync`：斜面 `setHeight(ops.h)`、`setSurface`；木块与钩码放在 `incline.userData.pointAt(x·100, top)`（返回世界坐标）；测力计沿斜面方向；浮标 F、G、η。
- `recordGate(state)`：`sim.status(state)` 不是 `匀速` 时返回 `还没有匀速：${status}`；`已到终点` 时返回 `木块已到坡顶，把它拖回坡底再测`；沿斜面拉过的距离 `s = dyn.x − sim.X0` 不到 0.10 m 时返回 `沿斜面拉过的距离还不到 10 cm，再往上拉一点再记录`（s 太短时 h′ 的一格误差会主导效率）；否则 `null`。
- `controlHint`：`调高度：拖动支架挂钩（或用面板滑块）；放回坡底：右键木块；换接触面：单击板面。`
- `restore(state)`：`ops.hand = (sim.X0 + sim.HAND_MIN) * 100`、`ops.motor.on = false`（内核没有同名的导出，试验台自己写）。

**Steps:**
- [ ] 写 bench；注册；预览截图两张（h = 10 初始、h = 30 匀速上坡中）。
- [ ] 写 `tools/test-incline.mjs`（读数误差默认开着，示数是取整后的值：真值 0.586 N 会显示 0.5 或 0.6；内核的 `dyn.F` 才是真值）：
  - 面板把高度调到 20 → 拖动支架挂钩到 30 → `ops.h` 变化、模型跟着。
  - 打开「匀速拖动」→ 等 `匀速` → `dyn.F ≈ 0.586 N`（空木块、h = 30、木板：1·(0.3 + 0.3·0.954)），面板读数在 {0.5, 0.6} 里；记录（1 行）。
  - 右键木块放回坡底；单击板面 → 棉布；步进器加到 2 个钩码 → 等 `匀速` → `dyn.F ≈ 1.459 N`（2·(0.3 + 0.45·0.954)）→ 记录。
  - 右键木块放回坡底；单击板面回到木板（板面只有木板、棉布两种，单击一下就换回来）；步进器加到 4 个钩码 → 等 `匀速` → 记录。
  - 三组后「得出结论」→ 文本含"不能省功"，三行各自起一行。
  - 拉过的距离不到 10 cm 时记录按钮禁用，旁边写着原因。
  - 刷新后存档恢复：数据、钩码数、高度、接触面都在；木块回到坡底（x = 0.09 m）、电机是关的、手在 21 cm。
  - 暂停时拖动支架挂钩 / 木块：模型立即跟手。
  - 没有页面错误。
- [ ] 跑 `npm test`、`node tools/test-incline.mjs`。

**Commit:** `feat: 斜面机械效率试验台（高度调节、沿斜面匀速拉动、记录与结论）+ 交互测试`

---

### Task 8: 器材——铁架台、溢水杯、小桶、量筒

**Files:**
- Create: `src/apparatus/retort-stand.js`、`overflow-can.js`、`bucket.js`、`cylinder.js`
- Modify: `src/benches/_apparatus.js`

**Interfaces:**
- `buildRetortStand({ arms = 2 } = {}) → THREE.Group`：底座 26 × 16 cm、立杆 60 cm、两个十字夹 + 横杆；`userData.armPoint(i)` 给出第 i 根横杆末端的挂点（世界坐标）。
- `buildOverflowCan() → THREE.Group`：玻璃杯（内径 10 cm、高 12 cm），杯嘴在 8 cm 高、朝 +x；`userData.setLiquid(key)`（水 / 盐水 / 酒精三种材质）、`userData.surfaceY`（液面高度）、`userData.spout`（杯嘴出水点的世界坐标）。
- `buildBucket() → THREE.Group`：直径 7 cm、高 6 cm，带提梁；`userData.setVolume(mL)`；`userData.handleTop`（提梁顶点，供悬挂）。
- `buildCylinder() → THREE.Group`：0–100 mL、分度 2 mL、内径 2.6 cm；`userData.setVolume(mL)`。
- 液体材质：水用 `M.water`；盐水加一点浑浊；酒精无色偏蓝。
- 实现说明（Task 8 完成后补，评审时按这个看）：三种液体以 `M.water().clone()` 为底改成普通透明材质——透射材质装在透明玻璃里排不出"先液体后玻璃"的顺序，在深色墙前也几乎看不见；铁架台多了 `setArmHeight(i, y)`（Task 10 让测力计随物块下放时用，默认横杆高 35 / 39.5 cm，前提是溢水杯坐在底座上）；小桶与量筒多了 `setLiquid(key)`；满杯约 605 mL（杯底厚 0.3 cm）；溢水口（管膛在内壁处的最低点）在 8 cm 高的满杯液面上，出水点是口沿最低处（离杯轴 10 cm、高 6.12 cm，见 `SPOUT_OUT_Y`）；小桶接水时中心要在杯嘴出水点之外 1.5 cm，水流才从提梁旁边落进桶里；量筒数字在全景里读不清，Task 10 定相机时要一并看。

**Steps:**
- [ ] 建模；量筒与溢水杯的刻度用 Canvas 贴图。
- [ ] 在 `_apparatus.js` 里摆出"铁架台 + 溢水杯 + 小桶 + 量筒 + 挂在横杆上的测力计"。
- [ ] 截图两张，用 read_image 看：玻璃与液体的透明关系、刻度可读、杯嘴位置。

**Commit:** `feat: 器材——铁架台、溢水杯、小桶、量筒与三种液体`

---

### Task 9: 阿基米德原理内核

**Files:**
- Create: `src/sim/buoyancy.js`、`tests/buoyancy.test.mjs`

**Interfaces:**
- 导出 `createState`、`sanitize`、`step`、`reset`、`readouts`、`capture`、`conclude`、`status`、`recordGate`，操作函数 `toggleHung(s)`、`pour(s)`、`emptyCylinder(s)`、`emptyBucket(s)`，以及常量：
  ```js
  export const LIQUIDS = { water: { label: '水', rho: 1.00 }, brine: { label: '盐水', rho: 1.10 }, alcohol: { label: '酒精', rho: 0.80 } };   // g/cm³
  export const OBJECTS = { al: { label: '铝圆柱', mass: 0.170, r: 2.0, h: 5.0 }, fe: { label: '铁圆柱', mass: 0.200, r: 1.6, h: 3.15 } };   // kg、cm
  export const DEPTH_MAX = 6;        // cm
  export const STILL_TIME = 0.4;
  ```
- 状态：`ops: { liquid: 'water', object: 'al', depth: 0, hung: false, bucketVol: 0, cylVol: 0 }`；`dyn: { gAir: null, spilled: 0, weighed: null, poured: null, ctx: { liquid: 'water', object: 'al', g: 10 }, still: 0, fault: false }`。
- 纯函数：`displaced(s)`（mL）、`buoyant(s)`（N）、`scaleA(s, noise)`（测力计 A 读数）、`scaleB(s, noise)`（测力计 B 读数或 null）。
- `step(s, dt, noise = true)`（规格 6.3；运行时把读数误差开关作为第三个参数传进来）：
  - 上下文变化（液体 / 物块 / g 与 `dyn.ctx` 不同）：换液体或物块时清空小桶与量筒并清 `spilled`；三种变化都清 `gAir`、`weighed`、`poured`；更新 `ctx`。（换 g 不清 `spilled`：排开的体积与 g 无关，清了会让同一份液体再溢一次进桶。）
  - `V = displaced(s)`；`Δ = max(0, V − spilled)`；`!hung` 时 `bucketVol += Δ`；`spilled = max(spilled, V)`；`depth = 0` 时 `spilled = 0`。
  - `V` 与上次不同（记在 `dyn.lastV`）→ `weighed = poured = null`。
  - `depth = 0` 且稳定 `STILL_TIME` → `gAir = scaleA(s, noise)`。
  - `hung`、稳定 `STILL_TIME` 且桶里液体与浸入深度对应（`|bucketVol − V| ≤ 0.5` 且 `|spilled − V| ≤ 0.5`，mL）→ `weighed = { g: scaleB(s, noise), v: bucketVol }`；不对应时 `weighed` 保持为空。
- `pour(s)`：`weighed` 存在且 `bucketVol ≥ 1` 时 `poured = { v: bucketVol }`，`cylVol = bucketVol`，`bucketVol = 0`，`hung = false`；否则返回 false。
- `emptyCylinder(s)`：`cylVol = 0`，`poured = null`。
- `emptyBucket(s)`：`bucketVol = 0`，`weighed = null`，`hung = false`（倒掉小桶里的液体，小桶放回杯嘴下方）。
- `toggleHung(s)`：`hung = !hung`；挂起时 `weighed = null`（要重新称）。
- `status(s)` / `recordGate(s)`：规格 6.3 的表（按顺序取第一条）；都满足且稳定 → `可记录` / `null`。
- `readouts` / `capture` / `conclude`：规格 6.4–6.6。行的 `Gd` 取 `weighed.g`，`V` 取 `poured.v`，`Fb = G − F′`（显示值相减）。

**Steps:**
- [ ] 先写测试，确认 RED，再写实现。
- [ ] 测试要点：
  - 铝圆柱在水中浸没：`F浮 = 0.628 N`，`F′ = G − F浮`，小桶里 62.8 mL。
  - 浸一半：桶里 31.4 mL；提出液面：桶里的液体不变，`spilled` 归零。
  - 小桶挂在测力计 B 上时再下放物块：桶里不增加。
  - 状态机：物块在空气中 / 没测物重 / 没称小桶 / 没倒入量筒 / 读数未稳定，各有文本；走完 1–4 步后 `可记录`。
  - 倒入量筒后再改深度 → `weighed` / `poured` 清空，不能记录；换液体 → 桶和量筒清空。
  - 桶里液体与浸入深度不对应的三种来历（提出液面后又下放、小桶挂在测力计 B 上时继续下放、浸没后往上提）都不能称重，状态写明原因；`emptyBucket` 之后提出液面再下放，可以称。
  - 结论：三组不同深度，`|F浮 − G排| ≤ 0.2 N`；噪声开与关、g = 10 与 9.8 都成立。

**Tests:** `npm test`。

**Commit:** `feat: 阿基米德原理内核（浮力、溢出记账、称重与量筒的状态机、结论）+ 单测`

---

### Task 10: 阿基米德原理试验台

**Files:**
- Create: `src/benches/buoyancy.js`、`tools/test-buoyancy.mjs`
- Modify: `src/benches/index.js`；收尾时还改了 `src/apparatus/spring-scale.js`（挂着用时的刻度板贴图）、`src/main.js`、`src/preview.js`（`ctx.noise`）、`src/benches/_apparatus.js`

**Interfaces:**
- `id: 'buoyancy'`，`camera: { pos: [0, 36, 112], target: [0, 22, 0] }`，`fitWidth: 84`。
- `controls`：`g`（select）、`液体`（choice：water / brine / alcohol）、`物块`（choice：al / fe）。
- `build(ctx)`：铁架台；溢水杯放在横杆 A 下方；测力计 A 挂在横杆 A 上（`rotation.z = π`，挂钩朝下），物块用 6 cm 细线挂在挂钩下；测力计 B 挂在横杆 B 上；小桶在杯嘴下方或挂在测力计 B 下；量筒在右侧。
- 热点（规格 6.2）：物块或测力计 A 拖动（`plane: 'xy'`，竖直，写 `ops.depth`）；小桶单击（`sim.toggleHung`；挂着时 `sim.pour`）；小桶右键 / Shift+单击（`sim.emptyBucket`；桶是空的且已经倒入量筒时不触发，免得作废记到一半的一行）；量筒单击（`sim.emptyCylinder`）。
- `sync`：测力计 A 与物块的高度（由 `ops.depth` 决定：物块底部在 `液面 − depth`，细线 6 cm 不变，测力计 A 的挂钩在物块顶面上方 6 cm；横杆 A 的挂点高度 = 物块底 + 物块高 + 6 + 12 + F′，用 `retort.userData.setArmHeight(0, 那个高度)`，F′ 是面板读数——弹簧被浮力托起会缩短，横杆要按读数下放，拉环才正好挂在挂点上）、物块形状、液体材质与液面、小桶位置与液面、量筒液面、测力计指针（`setExtension`；挂着的两支测力计要 `setHanging(true)`，刻度板上的数字才是正的）。
- `recordGate(state)`：`sim.recordGate(state)`；`restore(state)`：先记下 `liquid` / `object`，`sim.reset(state)`（物块在空气中、小桶和量筒是空的），再把两个选择写回——内核的 `reset` 会把液体和物块也恢复成默认值，存档里的选择要保留。
- 浮标：G、F′、G排、V。

**Steps:**
- [ ] 写 bench；注册；预览截图两张（初始、浸没并称重后）。
- [ ] 写 `tools/test-buoyancy.mjs`：
  - 真实鼠标拖动测力计 A：物块下放 2.5 cm → 桶里有液体；状态从"物块在空气中"变为"小桶还没挂到测力计 B 称重"。
  - 单击小桶 → 挂上；再单击 → 倒入量筒；状态 `可记录`；点「记录」→ 1 行。
  - 把物块拖回液面 → 状态"物块在空气中"；记录按钮禁用并写明原因。
  - 面板换液体 → 小桶、量筒清空。
  - 右键小桶 → 倒掉桶里的液体；把物块提出液面再下放 → 可以重新称重。
  - 量筒里已有 60 mL 以上时再倒 → 倒不进去，状态写「量筒装不下了」。
  - 刷新后存档恢复：物块在空气中、小桶和量筒是空的，液体与物块的选择还在。
  - 三组后「得出结论」→ 文本含"F浮 = G排"。
  - 没有页面错误。
- [ ] 跑 `npm test`、`node tools/test-buoyancy.mjs`。

**Commit:** `feat: 阿基米德原理试验台（浸入、溢水、称重、量筒、记录与结论）+ 交互测试`

---

### Task 11: 回归、文档与全量验证

**Files:**
- Modify: `tools/test-app.mjs`、`README.md`、`docs/roadmap.md`、`package.json`（加 `test:friction` / `test:incline` / `test:buoyancy` 脚本）

**Steps:**
- [ ] `tools/test-app.mjs`：首页检查从"10 张卡片，9 张置灰"改为"10 张卡片，6 张置灰"；新增三条：三个新实验都能进入（标题正确、面板五段齐全）并返回首页；杠杆的原有检查一条不动。
- [ ] `README.md`：实验表三行改为"已开放"，功能一节补三个实验的器材与操作；测试表加三行。`docs/roadmap.md`：第二期标为"已完成"。
- [ ] 全量验证（一次一个浏览器）：`npm test`；`npm run build`；`node tools/test-probe.mjs`；`node tools/test-lever.mjs`；`node tools/test-friction.mjs`；`node tools/test-incline.mjs`；`node tools/test-buoyancy.mjs`；`node tools/test-app.mjs`。全部通过、无 `[pageerror]` / `[console.error]`。
- [ ] 看一遍首页与三个新试验台的截图。

**Commit:** `docs: 第二期完成——三个实验开放、回归测试与文档更新`
