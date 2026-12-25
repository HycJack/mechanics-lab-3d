// 匀速拖动：手的位置低通与匀速电机（纯 JS，Node 可测，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-25-mechanics-lab-stage2-design.md 第 3.1 节
// 内部用 SI 单位（m、s）；PULL_SPEEDS 以 cm/s 给出，调用方除以 100 后作为 motor 传入。

export const PULL_TAU = 0.12;                         // 手的位置低通时间常数（s）
export const PULL_SPEEDS = [2, 4, 8];                  // 匀速电机档位（cm/s）

/** 手与 xMax 相差不到 1 μm 就算"到了"：低通是渐近的，不设这个界限手永远差一点点，速度永远不归零 */
const ARRIVE = 1e-6;

/** 新建一只手：x 是手的位置（m），v 是手的速度（m/s） */
export function createPull(x, v = 0) {
  return { x, v };
}

/**
 * 推进一步（固定步长下调用，dt = 1/240 s），原地更新 p。
 * @param {{ x: number, v: number }} p 手
 * @param {number} target 目标位置（m）：3D 拖拽或面板写入
 * @param {number} dt 步长（s）
 * @param {{ motor?: number, xMax?: number }} [o] motor：电机速度（m/s），0 或不传 = 不开；xMax：电机推进的上限（m）
 *
 * 电机只把本步的目标推进 motor·dt（不超过 xMax）。要连续匀速，调用方每步把目标推进 motor·dt 再传入：
 * 手会以 motor 匀速跟随，滞后约 motor·τ。
 */
export function stepPull(p, target, dt, { motor = 0, xMax = Infinity } = {}) {
  const x0 = p.x;
  if (motor) target = Math.min(target + motor * dt, xMax);        // 电机：目标先按 motor·dt 前进，不超过 xMax
  p.x += (target - p.x) * (1 - Math.exp(-dt / PULL_TAU));         // 一阶低通
  p.v = (p.x - x0) / dt;
  if (motor && target >= xMax && p.x >= xMax - ARRIVE) {          // 电机把目标夹在 xMax、手也到了：停住，速度归零（目标被拉回时照常离开）
    p.x = xMax;
    p.v = 0;
  }
}
