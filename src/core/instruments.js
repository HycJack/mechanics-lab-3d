// 量具模型：按分度值取整；可选的确定性读数误差。纯 JS，不引用 Three.js。

/** 32 位整数哈希 → [0, 1) */
export function hash01(n) {
  let x = (Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d) >>> 0;
  x ^= x >>> 12;
  x = Math.imul(x, 0x297a2d39) >>> 0;
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

/**
 * 按分度值取整。noise 为 true 时叠加确定性噪声：同一取整值噪声相同（读数稳定不抖动）。
 * @param {number} value
 * @param {number} precision 分度值（> 0）
 * @param {boolean} noise
 */
export function quantize(value, precision, noise = false) {
  if (!Number.isFinite(value) || !(precision > 0)) return value;
  const u = value / precision;
  if (!noise) return Math.round(u) * precision;
  return Math.round(u + hash01(Math.round(u)) - 0.5) * precision;
}
