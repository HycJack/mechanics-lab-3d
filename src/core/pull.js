// 匀速拖动：手的位置低通（纯 JS，Node 可测，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-25-mechanics-lab-stage2-design.md 第 3.1 节
// 内部用 SI 单位（m、s）；PULL_SPEEDS 以 cm/s 给出。

export const PULL_TAU = 0.12;                         // 手的位置低通时间常数（s）
export const PULL_SPEEDS = [2, 4, 8];                  // 匀速电机档位（cm/s）

/** 新建一只手：x 是手的位置（m），v 是手的速度（m/s） */
export function createPull(x, v = 0) {
  return { x, v };
}

/**
 * 推进一步（固定步长下调用，dt = 1/240 s），原地更新 p。
 * @param {{ x: number, v: number }} p 手
 * @param {number} target 目标位置（m）
 * @param {number} dt 步长（s）
 *
 * 手按一阶低通跟随目标：x += (target − x)·(1 − exp(−dt/τ))，v = Δx/dt。
 * 匀速电机由调用方（内核）负责：每步把目标推进 速度·dt 再传进来，手就以这个速度匀速跟随，滞后约 速度·τ。
 */
export function stepPull(p, target, dt) {
  const x0 = p.x;
  p.x += (target - p.x) * (1 - Math.exp(-dt / PULL_TAU));
  p.v = (p.x - x0) / dt;
}
