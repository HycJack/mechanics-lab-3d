// 图表：线性拟合（纯函数）与 Canvas 绘制
import { fmtNum } from './format.js';

/** 把范围分成约 target 格，步长取 1/2/5 × 10^n */
export function niceStep(range, target = 5) {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

/**
 * 坐标轴范围与步长。origin 为 true 时范围从 0 起（数据为负时从负端起）；
 * 步长按"显示出来的跨度"取，而不是按数据跨度取。
 * @param {number[]} values
 * @param {{ origin?: boolean }} o
 * @returns {{ min: number, max: number, step: number }}
 */
export function axisRange(values, { origin = false } = {}) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  if (!values.length || !Number.isFinite(lo) || !Number.isFinite(hi)) return { min: 0, max: 1, step: 0.2 };
  const base = origin ? Math.min(0, lo) : lo;
  const step = niceStep(Math.max(hi, base) - base || 1, 5);
  const min = Math.floor(base / step) * step;
  let max = Math.ceil(hi / step) * step;
  if (max - min < step * 1.0001) max = min + step;
  return { min, max, step };
}

/**
 * 最小二乘拟合。origin = true 时过原点 y = kx，否则 y = kx + b。
 * @param {{x:number,y:number}[]} points
 * @returns {{k:number,b:number,r2:number}|null} 点数不足 2 或横坐标全相同返回 null
 */
export function linearFit(points, { origin = false } = {}) {
  const n = points.length;
  if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  let xLo = Infinity, xHi = -Infinity;
  for (const { x, y } of points) {
    sx += x; sy += y; sxx += x * x; sxy += x * y; syy += y * y;
    xLo = Math.min(xLo, x);
    xHi = Math.max(xHi, x);
  }
  // 横坐标全相同：斜率没有定义。用 max === min 判，而不是用 n·sxx − sx² 是否恰好为 0——
  // 浮点求和的舍入会让后者在 28.52 这样的横坐标上给出 1e-12 量级的"非零"分母，算出毫无意义的斜率
  if (xHi === xLo) return null;
  let k, b = 0;
  if (origin) {
    if (sxx === 0) return null;
    k = sxy / sxx;
  } else {
    const d = n * sxx - sx * sx;
    if (d === 0) return null;
    k = (n * sxy - sx * sy) / d;
    b = (sy - k * sx) / n;
  }
  let ssRes = 0;
  for (const { x, y } of points) ssRes += (y - (k * x + b)) ** 2;
  const ssTot = origin ? syy : syy - (sy * sy) / n;
  return { k, b, r2: ssTot > 0 ? 1 - ssRes / ssTot : 1 };
}

const FONT = '12px "Bahnschrift", "Consolas", "Arial Narrow", monospace';
/** 刻度数字的小数位数：由步长决定 */
const decimalsOf = (step) => Math.min(4, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
/** 保留 3 位有效数字（1 → "1.00"） */
const sig3 = (v) => (Number.isFinite(v) ? v.toPrecision(3) : '—');

/**
 * 画散点与拟合线（只在浏览器里调用；拟合本身见 linearFit）。
 * @param {HTMLCanvasElement} canvas  画布宽度取父元素的 clientWidth，高度固定 300
 * @param {{ points: {x:number,y:number}[], fit?: {k:number,b:number,r2:number}|null,
 *           origin?: boolean, xLabel?: string, yLabel?: string }} o
 *        origin = true 时两个坐标轴都从 0 开始；否则从数据最小值向下取整到步长
 */
export function drawChart(canvas, { points = [], fit = null, origin = false, xLabel = '', yLabel = '' } = {}) {
  const w = Math.round(canvas.parentElement?.clientWidth || 640);
  const h = 300;
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!points.length) return;

  const { min: xMin, max: xMax, step: xs } = axisRange(points.map((p) => p.x), { origin });
  const { min: yMin, max: yMax, step: ys } = axisRange(points.map((p) => p.y), { origin });

  const L = 58;
  const R = 16;
  const T = 16;
  const B = 42;
  const pw = w - L - R;
  const ph = h - T - B;
  const X = (v) => L + ((v - xMin) / (xMax - xMin)) * pw;
  const Y = (v) => T + (1 - (v - yMin) / (yMax - yMin)) * ph;

  ctx.font = FONT;
  ctx.fillStyle = 'rgba(255,255,255,0.022)';
  ctx.fillRect(L, T, pw, ph);
  const xDec = decimalsOf(xs);
  const yDec = decimalsOf(ys);

  // 网格与刻度
  ctx.lineWidth = 1;
  ctx.fillStyle = 'rgba(233,230,223,0.55)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i <= 40; i++) {
    const v = xMin + i * xs;
    if (v > xMax + xs * 1e-6) break;
    const x = X(v);
    ctx.strokeStyle = 'rgba(255,255,255,0.065)';
    ctx.beginPath();
    ctx.moveTo(x, T);
    ctx.lineTo(x, T + ph);
    ctx.stroke();
    ctx.fillText(fmtNum(v, xDec), x, T + ph + 7);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 40; i++) {
    const v = yMin + i * ys;
    if (v > yMax + ys * 1e-6) break;
    const y = Y(v);
    ctx.strokeStyle = 'rgba(255,255,255,0.065)';
    ctx.beginPath();
    ctx.moveTo(L, y);
    ctx.lineTo(L + pw, y);
    ctx.stroke();
    ctx.fillText(fmtNum(v, yDec), L - 8, y);
  }
  // 零轴
  ctx.strokeStyle = 'rgba(233,230,223,0.22)';
  if (xMin <= 0 && xMax >= 0) {
    ctx.beginPath();
    ctx.moveTo(X(0), T);
    ctx.lineTo(X(0), T + ph);
    ctx.stroke();
  }
  if (yMin <= 0 && yMax >= 0) {
    ctx.beginPath();
    ctx.moveTo(L, Y(0));
    ctx.lineTo(L + pw, Y(0));
    ctx.stroke();
  }

  // 拟合线（只画在图框内）+ 图框左上角的方程与 R²
  if (fit) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(L, T, pw, ph);
    ctx.clip();
    ctx.strokeStyle = '#48cfe0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(X(xMin), Y(fit.k * xMin + fit.b));
    ctx.lineTo(X(xMax), Y(fit.k * xMax + fit.b));
    ctx.stroke();
    ctx.restore();
    // 方程靠左上：过原点的拟合线从左下走到右上，右上角正是线经过的地方，方程写在那里会被自己的线划掉
    ctx.fillStyle = 'rgba(233,230,223,0.85)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const eq = origin
      ? `y = ${sig3(fit.k)}x`
      : `y = ${sig3(fit.k)}x ${fit.b < 0 ? '−' : '+'} ${sig3(Math.abs(fit.b))}`;
    ctx.fillText(`${eq}  R² = ${fit.r2.toFixed(3)}`, L + 8, T + 6);
  }

  // 数据点（按记录顺序散点，不连线，避免把不同测量条件误读为连续函数）
  ctx.fillStyle = '#f0a63a';
  for (const p of points) {
    ctx.beginPath();
    ctx.arc(X(p.x), Y(p.y), 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 坐标轴名称
  ctx.fillStyle = 'rgba(233,230,223,0.7)';
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(xLabel, L + pw / 2, h - 10);
  ctx.save();
  ctx.translate(15, T + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(yLabel, 0, 0);
  ctx.restore();
}
