// 探究加速度与力、质量的关系 —— 物理内核（纯 JS，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-31-mechanics-lab-stage3-newton2-design.md
// 小车在水平轨道上由细线经定滑轮拉动，后面挂 n 只钩码（每只 0.05 kg）。
// 忽略摩擦和车轮转动：a = m_h·g / (M + m_h)，绳的拉力 F = M·a（小车质量 M = 空车 0.4 kg + 配重）。
// 两个光电门间距 d，测得过门速度 v₁、v₂，a = (v₂² − v₁²) / (2d)。
// 内部用 SI 单位（kg、m、s、N）；ops 里长度用厘米（显示用）。
import { quantize } from '../core/instruments.js';
import { fmtNum } from '../core/format.js';

export const M_CART = 0.4;                 // 空车质量（kg）
export const M_EXTRA = 0.1;                // 每只配重（kg）
export const N_CART_MAX = 3;
export const M_HANG = 0.05;                // 每只钩码（kg）
export const N_HANG_MAX = 3;
export const G1 = 0.25;                    // 第一个光电门离起点的距离（m）
export const G2 = 0.75;                    // 第二个光电门
export const D_GATE = G2 - G1;             // 两门间距（m）
export const X_END = 0.95;                 // 终点（m）
export const V_STEP = 0.01;                // 速度分度（m/s）
export const A_TOL = 0.06;                 // 结论容差：|a − F/M| / (F/M) ≤ 6%
export const MIN_ROWS = 4;
const EPS = 1e-9;
const RECORDABLE = '已过两门';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const massCart = (n) => M_CART + M_EXTRA * n;
const massHang = (n) => M_HANG * n;
const accel = (g, M, m) => (M + m > 0 ? (m * g) / (M + m) : 0);
const tension = (a, M) => a * M;

export function createState() {
  return {
    params: { g: 10 },
    ops: { hanging: 1, weights: 0, released: false },
    dyn: {
      phase: 'ready',          // ready | moving | done
      x: 0,                    // 小车前端离起点的距离（m）
      v: 0,
      v1: null,                // 第一个光电门测得的过门速度
      v2: null,
      aGate: null,             // 由两门速度算出的加速度
      ctx: { hanging: 1, weights: 0 },
      fault: false,
    },
    t: 0,
  };
}

/** 把 ops 夹回合法范围、params 归一化 */
export function sanitize(s) {
  if (!(Number.isFinite(s.params.g) && s.params.g > 0)) s.params.g = 10;
  const o = s.ops;
  o.hanging = clamp(Math.round(+o.hanging || 0), 0, N_HANG_MAX);
  o.weights = clamp(Math.round(+o.weights || 0), 0, N_CART_MAX);
  o.released = o.released === true;
  return s;
}

export function reset(s) {
  const fresh = createState();
  s.ops = fresh.ops;
  s.dyn = fresh.dyn;
  s.t = 0;
  return s;
}

function rearm(d) {
  d.phase = 'ready';
  d.x = 0;
  d.v = 0;
  d.v1 = null;
  d.v2 = null;
  d.aGate = null;
}

/** 释放 / 重新开始：面板开关和单击小车都走这里 */
export function release(s) {
  rearm(s.dyn);
  s.dyn.phase = 'moving';
  s.dyn.ctx.hanging = s.ops.hanging;
  s.dyn.ctx.weights = s.ops.weights;
  s.ops.released = true;
  return s;
}

export function step(s, dt) {
  if (!(dt > 0)) return;
  const o = s.ops, d = s.dyn;
  if (d.ctx.hanging !== o.hanging || d.ctx.weights !== o.weights) {
    rearm(d);
    o.released = false;
    d.ctx.hanging = o.hanging;
    d.ctx.weights = o.weights;
    s.t += dt;
    return;
  }
  if (o.released && (d.phase === 'ready' || d.phase === 'done')) {
    rearm(d);
    d.phase = 'moving';
  }
  if (d.phase !== 'moving') { s.t += dt; return; }
  const g = s.params.g;
  const M = massCart(o.weights);
  const m = massHang(o.hanging);
  const a = accel(g, M, m);
  let v = d.v + a * dt;
  let x = d.x + v * dt;
  if (d.v1 === null && x >= G1) d.v1 = Math.sqrt(2 * a * G1);
  if (d.v2 === null && x >= G2) {
    d.v2 = Math.sqrt(2 * a * G2);
    d.aGate = (d.v2 * d.v2 - d.v1 * d.v1) / (2 * D_GATE);
  }
  if (!(Number.isFinite(x) && Number.isFinite(v) && Number.isFinite(d.v1 ?? 0) && Number.isFinite(d.v2 ?? 0))) {
    d.fault = true;
    return;
  }
  if (x >= X_END) {
    x = X_END;
    v = 0;
    d.phase = 'done';
    o.released = false;
  }
  d.x = x;
  d.v = v;
  s.t += dt;
}

export function status(s) {
  const d = s.dyn;
  if (d.phase === 'done' || d.aGate !== null) return RECORDABLE;
  if (d.phase === 'moving') return '加速中';
  return '等待释放';
}

/** 现在不能记录的原因；null 表示可以记录 */
export function recordGate(s) {
  const st = status(s);
  if (st === RECORDABLE) return null;
  if (s.ops.hanging === 0) return '还没有拉力：先在细线下挂上钩码';
  return st === '加速中' ? '小车还在加速，等它经过两个光电门' : '还没有光电门读数：先释放小车';
}

/**
 * 读数：F、M、v₁、v₂、a、F/M、状态。
 * 速度按 0.01 m/s 取整（可带读数误差），a 由显示的两个速度算出。
 */
export function readouts(s, noise = false) {
  const o = s.ops, d = s.dyn;
  const M = massCart(o.weights);
  const m = massHang(o.hanging);
  const a = accel(s.params.g, M, m);
  const F = quantize(tension(a, M), 0.01, false) + 0;
  const v1 = d.v1 === null ? null : quantize(d.v1, V_STEP, noise) + 0;
  const v2 = d.v2 === null ? null : quantize(d.v2, V_STEP, noise) + 0;
  const aG = v1 !== null && v2 !== null ? (v2 * v2 - v1 * v1) / (2 * D_GATE) : null;
  const cell = (key, label, value, unit, digits) => (value === null ? { key, label, value: 0, unit, digits, text: '—' } : { key, label, value, unit, digits });
  return [
    { key: 'F', label: '绳的拉力 F', value: F, unit: 'N', digits: 2 },
    { key: 'M', label: '小车总质量 M', value: M, unit: 'kg', digits: 2 },
    { key: 'mh', label: '钩码总质量 m', value: m, unit: 'kg', digits: 2 },
    cell('v1', '光电门 1 的速度 v₁', v1, 'm/s', 2),
    cell('v2', '光电门 2 的速度 v₂', v2, 'm/s', 2),
    cell('a', '加速度 a（由两门算出）', aG === null ? null : quantize(aG, 0.01, false) + 0, 'm/s²', 2),
    { key: 'ratio', label: 'F / M', value: F / M, unit: 'm/s²', digits: 2 },
    { key: 'status', label: '状态', text: status(s) },
  ];
}

/** 一行记录：数值就是读数面板上显示的值 */
export function capture(s, noise = false) {
  const r = Object.fromEntries(readouts(s, noise).map((x) => [x.key, x]));
  return {
    F: r.F.value, M: r.M.value, mh: r.mh.value, v1: r.v1.value, v2: r.v2.value,
    a: r.a.value, ratio: r.ratio.value, status: r.status.text,
  };
}

/**
 * 结论：只统计"已过两门"的行；至少 4 组、两种 F、两种 M；有一组同 M 不同 F、一组同 F 不同 M；
 * 每行 |a − F/M| ≤ 6%·(F/M)。
 */
export function conclude(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const good = list.filter((r) => r && r.status === RECORDABLE && ['F', 'M', 'a'].every((k) => isNum(r[k])));
  const tail = list.length > good.length ? `另有 ${list.length - good.length} 组没有两个光电门的读数或数值不完整，未计入。` : '';
  if (good.length < MIN_ROWS) return { ok: false, text: `可记录的数据不足 ${MIN_ROWS} 组（现在只有 ${good.length} 组），还不能得出结论。${tail}` };
  for (const r of good) {
    const expect = r.F / r.M;
    if (!(expect > 0)) return { ok: false, text: '有一组 F = 0，无法比较加速度与力。', };
    const d = Math.abs(r.a - expect);
    if (d > expect * A_TOL + EPS) {
      return { ok: false, text: `第 ${list.indexOf(r) + 1} 组：a = ${fmtNum(r.a, 2)} m/s²，F/M = ${fmtNum(expect, 2)} m/s²，相差超过 ${Math.round(A_TOL * 100)}%。${tail}` };
    }
  }
  const fs = new Set(good.map((r) => r.F));
  const ms = new Set(good.map((r) => r.M));
  if (fs.size < 2 || ms.size < 2) {
    const what = [fs.size < 2 ? '力 F' : '', ms.size < 2 ? '质量 M' : ''].filter(Boolean).join(' 和 ');
    return { ok: false, text: `还缺不同${what}的数据：至少要用两种${what}各测一次。${tail}` };
  }
  let sameM = false;
  for (let i = 0; i < good.length && !sameM; i++) {
    for (let j = i + 1; j < good.length; j++) {
      if (Math.abs(good[i].M - good[j].M) < 1e-6 && Math.abs(good[i].F - good[j].F) > 0.01) { sameM = true; break; }
    }
  }
  if (!sameM) return { ok: false, text: `还缺控制质量不变、改变力的数据：同一质量下至少测两种拉力。${tail}` };
  // 同一拉力下换质量：拉力用钩码重量近似，换质量后绳的拉力会有几 % 的差别，按 5% 以内当作"力不变"
  let sameF = false;
  for (let i = 0; i < good.length && !sameF; i++) {
    for (let j = i + 1; j < good.length; j++) {
      const a = good[i], b = good[j];
      if (Math.abs(a.M - b.M) > 1e-6 && Math.abs(a.F - b.F) <= 0.05 * Math.max(a.F, b.F) + EPS) { sameF = true; break; }
    }
  }
  if (!sameF) return { ok: false, text: `还缺控制力不变、改变质量的数据：同一拉力（相差 5% 以内）下至少测两种质量。${tail}` };
  return {
    ok: true,
    text: `在实验误差范围内，质量一定时加速度与合外力成正比；合外力一定时加速度与质量成反比（a = F / M）。${tail}`,
  };
}
