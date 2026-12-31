// 自由组装台（杠杆）—— 物理内核（纯 JS，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-31-mechanics-lab-assembly-design.md
// 学生自己把支架、杠杆尺、钩码拖到台面上组装；组装后按杠杆平衡条件给出力矩与状态。
// 不模拟摆动：θ 直接由两侧力矩差决定（小角度、限幅），读数即时稳定。
import { quantize } from '../core/instruments.js';
import { fmtNum } from '../core/format.js';

export const HOLES = [5, 10, 15, 20, 25];
export const MAX_WEIGHTS = 4;
export const PIVOT_Y = 28;                          // 支点高度（cm）
export const THETA_MAX = (12 * Math.PI) / 180;      // 限位（rad）
export const WEIGHT_MASS = 0.05;                    // 每只钩码质量（kg）
const K_TILT = 0.012;                               // 每 N·cm 力矩差转过的角度（rad）：5 N·cm 约 3.4°
const BAL_EPS = 1e-9;                               // 判定平衡的力矩差（N·cm）

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nearestHole = (v) => HOLES.reduce((b, h) => (Math.abs(h - v) < Math.abs(b - v) ? h : b), HOLES[0]);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function createState() {
  return {
    params: { g: 10 },
    ops: {
      placed: { stand: false, beam: false },        // 支架放好、杠杆尺装到支架上
      left: { n: 0, pos: 10 },
      right: { n: 0, pos: 10 },
    },
    dyn: { theta: 0, fault: false },
    t: 0,
  };
}

/** 把 ops 夹回合法范围；力矩、偏角随之更新 */
export function sanitize(s) {
  if (!(Number.isFinite(s.params.g) && s.params.g > 0)) s.params.g = 10;
  const o = s.ops;
  if (!o.placed || typeof o.placed !== 'object') o.placed = { stand: false, beam: false };
  o.placed.stand = o.placed.stand === true;
  o.placed.beam = o.placed.beam === true && o.placed.stand;   // 没有支架就装不上杠杆尺
  for (const side of ['left', 'right']) {
    const w = o[side];
    if (!w || typeof w !== 'object') o[side] = { n: 0, pos: 10 };
    o[side].n = clamp(Math.round(+o[side].n || 0), 0, MAX_WEIGHTS);
    o[side].pos = nearestHole(+o[side].pos || HOLES[0]);
    if (!o.placed.beam) o[side].n = 0;                         // 杠杆尺没装上：钩码还没地方挂
  }
  s.dyn.theta = o.placed.beam ? clamp(K_TILT * (moment(s, 'left') - moment(s, 'right')), -THETA_MAX, THETA_MAX) : 0;   // 绕 Z 正转 = 左端下沉
  s.dyn.fault = false;
  return s;
}

/** 一侧的力矩（N·cm）：钩码重 × 力臂 */
export const forceOf = (s) => WEIGHT_MASS * s.params.g;
export const moment = (s, side) => (!s.ops.placed.beam ? 0 : s.ops[side].n * forceOf(s) * s.ops[side].pos);

export function status(s) {
  const o = s.ops;
  if (!o.placed.stand) return '还没有放支架';
  if (!o.placed.beam) return '把杠杆尺装到支架上';
  const d = moment(s, 'left') - moment(s, 'right');
  if (Math.abs(d) <= BAL_EPS) return '平衡';
  return d > 0 ? '左端下沉' : '右端下沉';
}

export function step(s, dt) {
  if (!(dt > 0)) return;
  s.t += dt;
}

/** 器材恢复原状；params 保留 */
export function reset(s) {
  const fresh = createState();
  s.ops = fresh.ops;
  s.dyn = fresh.dyn;
  s.t = 0;
  return s;
}

export function readouts(s, noise = false) {
  const forLeft = s.ops.placed.beam ? s.ops.left.n : 0;
  const forRight = s.ops.placed.beam ? s.ops.right.n : 0;
  const F = quantize(forceOf(s), 0.01, false);
  const cell = (key, label, value, unit, digits) => ({ key, label, value, unit, digits });
  return [
    cell('F1', '左侧拉力 F₁', forLeft * F, 'N', 2),
    cell('l1', '左侧力臂 l₁', s.ops.left.pos, 'cm', 1),
    cell('F2', '右侧拉力 F₂', forRight * F, 'N', 2),
    cell('l2', '右侧力臂 l₂', s.ops.right.pos, 'cm', 1),
    cell('M1', '左侧力矩 F₁l₁', forLeft * F * s.ops.left.pos, 'N·cm', 2),
    cell('M2', '右侧力矩 F₂l₂', forRight * F * s.ops.right.pos, 'N·cm', 2),
    { key: 'status', label: '状态', text: status(s) },
  ];
}

/** 一行记录：数值就是读数面板上显示的值 */
export function capture(s, noise = false) {
  const r = Object.fromEntries(readouts(s, noise).map((x) => [x.key, x]));
  return { F1: r.F1.value, l1: r.l1.value, F2: r.F2.value, l2: r.l2.value, M1: r.M1.value, M2: r.M2.value, status: r.status.text };
}

/** 记录前的检查：组装好且平衡才能记 */
export function recordGate(s) {
  const st = status(s);
  if (st !== '平衡') return st === '左端下沉' || st === '右端下沉' ? `还没有平衡：${st}` : st;
  if (s.ops.left.n === 0 || s.ops.right.n === 0) return '两侧都要挂钩码并平衡后才能记录';
  return null;
}

/** 结论：只统计"平衡"的行；至少 3 组，F₁、l₁ 都要有变化，每组 |M1 − M2| ≤ 0.6 N·cm */
export function conclude(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const good = list.filter((r) => r && r.status === '平衡' && ['F1', 'l1', 'F2', 'l2', 'M1', 'M2'].every((k) => isNum(r[k])));
  const tail = list.length > good.length ? `另有 ${list.length - good.length} 组未平衡或数值不完整，未计入。` : '';
  if (good.length < 3) return { ok: false, text: `平衡的数据不足 3 组，还不能得出结论。${tail}` };
  const fs = new Set(good.map((r) => r.F1));
  const ls = new Set(good.map((r) => r.l1));
  if (fs.size < 2 || ls.size < 2) {
    const what = [fs.size < 2 ? 'F₁' : '', ls.size < 2 ? 'l₁' : ''].filter(Boolean).join(' 和 ');
    return { ok: false, text: `要改变力和力臂的大小再测：平衡的各组里 ${what} 没有变化。${tail}` };
  }
  for (const r of good) {
    const d = Math.abs(r.M1 - r.M2);
    if (d > 0.6 + 1e-9) return { ok: false, text: `第 ${list.indexOf(r) + 1} 组 F₁l₁ = ${fmtNum(r.M1, 2)}，F₂l₂ = ${fmtNum(r.M2, 2)}，相差 ${fmtNum(d, 2)} N·cm，超过容差 0.6 N·cm。${tail}` };
  }
  return { ok: true, text: `数据支持杠杆的平衡条件：F₁l₁ = F₂l₂（动力 × 动力臂 = 阻力 × 阻力臂）。${tail}` };
}
