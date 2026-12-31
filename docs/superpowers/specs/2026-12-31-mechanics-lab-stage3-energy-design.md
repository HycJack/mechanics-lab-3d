# 3D 力学实验室 · 第三期设计规格（探究动能和势能）

日期：2026-12-31。本规格只覆盖第三期的第一个实验——探究动能和势能的大小与哪些因素有关。它沿用第一期规格的实验模块契约与第二期的 `src/core/instruments.js`、`src/apparatus/incline.js`。

## 1. 实验思路

小车（200 g，可加 0–3 只 100 g 配重）从斜面顶端的释放点由静止下滑，经过斜面底部的光电门，由光电门测出通过时的速度 v。

- 忽略摩擦与车轮转动：m·g·Δh = ½·m·v²，因此 **Ek = Ep**，v 与质量无关、只与下落高度 Δh 有关。
- 通过改变斜面高度 h（10–30 cm，0.5 cm 一档）改变下落高度 Δh 与过门速度 v；
- 通过改变配重个数改变总质量 m，验证 m 不影响 v、但 Ek 与 Ep 成正比。

## 2. 器材与位置

| 器材 | 文件 | 说明 |
| --- | --- | --- |
| 斜面 | 复用 `src/apparatus/incline.js` | 100 cm 长，铰链在 `INCLINE_X = −50`；高度 10–30 cm |
| 小车 | `src/apparatus/cart.js` | 9×4×6 cm 车身 + 四轮，车顶 3 个配重位；原点在车底中心 |
| 配重 | `src/apparatus/cart.js` | 三只黄铜圆盘（每只 100 g） |
| 光电门 | `src/apparatus/photogate.js` | U 形门框，开口沿 Z；过门时光束由红变绿 |

**几何**（沿斜面，离铰链的距离，cm）：

- 释放点 `X0 = 85`：小车车头在最高处，车尾仍在板面上。
- 光电门 `XG = 10`：门框立在板面上，光束离板面 `POST_H − 2.5 = 12.5 cm`，高于车身与配重。
- 下落距离 `DROP_SPAN = X0 − XG = 75 cm`，`Δh = 75·sinθ`。
- 小车滑到 `X_END = 2` 停下（到斜面底端）。

## 3. 物理内核 `src/sim/energy.js`

状态：`ops = { h, n, released }`，`dyn = { phase: 'ready' | 'rolling' | 'done', x, v, vGate, ctx, fault }`。

- `release(s)`：把小车放回释放点并进入 `rolling`（重复点击等于重新开始）。
- `step(s, dt)`：
  - 高度或配重变了 → 回到 `ready`（释放开关归位）；
  - `rolling` 时沿斜面匀加速下滑：a = g·sinθ，v += a·dt，x −= v·dt（cm）；
  - 当一步之内越过 `XG` 时，按能量关系 `vGate = √(2·g·Δh)` 记下过门速度（与同一位置的积分值一致，且不受经过门时的步长量化影响）；
  - 到 `X_END` 或更低 → 停在底端，`phase = 'done'`，`released = false`。
- `readouts(s, noise)`：m（g）、配重个数 n、下落高度 Δh（cm）、光电门速度 v（m/s，0.01 分度，可带读数误差）、Ek = ½m·v²（J，由显示值算出）、Ep = m·g·Δh（J）、状态。
- `capture(s, noise)`：表格列 m、n、dh、v、Ek、Ep、status。
- `status`：`已过光电门` / `下滑中` / `等待释放`；`recordGate` 给出不能记录的原因。
- `conclude(rows)`：只看 `已过光电门` 的行，至少 3 组；每组 |Ek − Ep| / Ep ≤ 5%；数据中至少有两种质量（m 不同）和两种下落高度（dh 不同）。
- `sanitize`：h 夹回 [10, 30] 并取 0.5 cm 整数倍，n 夹回 [0, 3]，非法 g 退回 10。
- `reset`：器材回默认，params 保留。

## 4. 试验台 `src/benches/energy.js`

- 控件：g（10 / 9.8）、斜面高度（range，10–30 cm，0.5 一档）、配重（stepper 0–3）、释放小车（toggle）。
- 3D 热点：单击小车释放 / 重新开始；单击光电门只显示说明。
- 浮标：m、v、Ek、Ep；关闭标注时全部隐藏。
- 数据图：Ek–Ep 散点 + 过原点拟合（只画已过门的组）。
- `restore(state)`：存档恢复后把小车放回释放点、电机关闭，`vGate` 清空。
