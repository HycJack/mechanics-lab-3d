// 探究动能和势能的大小与哪些因素有关 —— 物理内核（纯 JS，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-31-mechanics-lab-stage3-energy-design.md 第 3 节
// 小车从斜面上某处由静止释放，经过底部的光电门；忽略摩擦和车轮转动，m·g·Δh = ½·m·v²。
// 内部用 SI 单位（kg、m、s、J）；ops 里的长度用厘米，质量用克（只有面板显示用）。
import { quantize } from '../core/instruments.js';
import { fmtNum } from '../core/format.js';

export const RAMP_L = 1.00;                 // 斜面长度（m）
export const H_MIN = 10;                    // 斜面高度下限（cm）
export const H_MAX = 30;                    // 上限
export const H_STEP = 0.5;                  // 高度一档（cm）
export const H0 = 20;
export const M_BASE = 0.200;                // 空车质量（kg）
export const M_EXTRA = 0.100;               // 每只配重（kg）
export const N_MAX = 3;                     // 最多几只配重
export const X0 = 85;                       // 释放点离铰链的距离（沿斜面，cm）
export const XG = 10;                       // 光电门离铰链的距离（沿斜面，cm）
export const X_END = 2;                     // 小车停下的位置（cm）
export const DROP_SPAN = X0 - XG;           // 从释放点到光电门的沿斜面距离（cm）
export const V_STEP = 0.01;                 // 光电门速度分度（m/s）
export const V_TOL = 0.05;                  // 结论容差：|Ek − Ep| / Ep ≤ 5%
export const MIN_ROWS = 3;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const EPS = 1e-9;
const RECORDABLE = '已过光电门';

const sinTheta = (h) => Math.sin(Math.asin(clamp(h, H_MIN, H_MAX) / 100 / RAMP_L));
const massOf = (n) => M_BASE + M_EXTRA * n;
const dropOf = (h) => DROP_SPAN * sinTheta(h);          // cm
const dropM = (h) => dropOf(h) / 100;                   // m

export function createState() {
  return {
    params: { g: 10 },
    ops: { h: H0, n: 0, released: false },
    dyn: {
      phase: 'ready',       // ready | rolling | done
      x: X0,                // 小车离铰链的距离（沿斜面，cm）
      v: 0,                 // 当前速度（m/s）
      vGate: null,          // 光电门测到的速度（m/s，未经过为 null）
      ctx: { h: H0, n: 0 },
      fault: false,
    },
    t: 0,
  };
}

/** 把 ops 夹回合法范围、params 归一化 */
export function sanitize(s) {
  if (!(Number.isFinite(s.params.g) && s.params.g > 0)) s.params.g = 10;
  const o = s.ops;
  const h = +o.h;
  o.h = Number.isFinite(h) ? clamp(Math.round(h / H_STEP) * H_STEP, H_MIN, H_MAX) : H0;
  o.n = clamp(Math.round(+o.n || 0), 0, N_MAX);
  o.released = o.released === true;
  return s;
}

/** 器材恢复原状；params 保留 */
export function reset(s) {
  const fresh = createState();
  s.ops = fresh.ops;
  s.dyn = fresh.dyn;
  s.t = 0;
  return s;
}

/** 把小车放回释放点，清掉上一轮的光电门读数 */
function rearm(d) {
  d.phase = 'ready';
  d.x = X0;
  d.v = 0;
  d.vGate = null;
}

/** 释放 / 重新开始：面板开关和单击小车都走这里。已经过了光电门就放回起点重新开始 */
export function release(s) {
  rearm(s.dyn);
  s.dyn.phase = 'rolling';
  s.dyn.ctx.h = s.ops.h;
  s.dyn.ctx.n = s.ops.n;
  s.ops.released = true;
  return s;
}

/** 推进 dt（调用方保证 dt ≤ 1/240 s）；noise 只影响读数，不影响内核状态 */
export function step(s, dt) {
  if (!(dt > 0)) return;
  const o = s.ops, d = s.dyn;
  // 改了高度或配重：上一轮作废，小车回到释放点（面板开关也归位）
  if (d.ctx.h !== o.h || d.ctx.n !== o.n) {
    rearm(d);
    o.released = false;
    d.ctx.h = o.h; d.ctx.n = o.n;
    s.t += dt;
    return;
  }
  if (o.released && (d.phase === 'ready' || d.phase === 'done')) {
    rearm(d);
    d.phase = 'rolling';
  }
  if (d.phase !== 'rolling') { s.t += dt; return; }
  const g = s.params.g;
  const s2 = sinTheta(o.h);
  const a = g * s2;
  const dtc = dt * 100;                                     // cm 每步
  const xPrev = d.x;
  let v = d.v + a * dt;
  let x = d.x - v * dtc;
  if (d.vGate === null && x <= XG) {
    // 在两次采样之间过门：用能量关系给出过门速度（与积分到同一点一致）
    d.vGate = Math.sqrt(2 * g * dropM(o.h));
  }
  if (!(Number.isFinite(x) && Number.isFinite(v) && Number.isFinite(d.vGate ?? 0))) {
    d.fault = true;
    return;
  }
  if (x <= X_END) {
    x = X_END;
    v = 0;
    d.phase = 'done';
    o.released = false;
  }
  d.x = x;
  d.v = v;
  d.prevX = xPrev;
  s.t += dt;
}

export function status(s) {
  const d = s.dyn;
  if (d.phase === 'done' || d.vGate !== null) return RECORDABLE;
  if (d.phase === 'rolling') return '下滑中';
  return '等待释放';
}

/** 现在不能记录的原因；null 表示可以记录 */
export function recordGate(s) {
  const st = status(s);
  if (st === RECORDABLE) return null;
  return st === '下滑中' ? '小车还在下滑，等它经过光电门' : '还没有光电门读数：先释放小车';
}

/**
 * 读数：m、Δh、v、Ek、Ep、状态。
 * v 是光电门读数（按 0.01 m/s 取整，可带读数误差）；Ek、Ep 由显示值算出，不带额外误差。
 */
export function readouts(s, noise = false) {
  const o = s.ops, d = s.dyn;
  const m = massOf(o.n);
  const dhCm = quantize(dropOf(o.h), 0.1, false) + 0;
  const v = d.vGate === null ? null : quantize(d.vGate, V_STEP, noise) + 0;
  const ek = v === null ? null : quantize(0.5 * m * v * v, 0.001, false) + 0;
  const ep = quantize((m * s.params.g * dhCm) / 100, 0.001, false) + 0;
  const cell = (key, label, value, unit, digits) => (value === null ? { key, label, value: 0, unit, digits, text: '—' } : { key, label, value, unit, digits });
  return [
    { key: 'm', label: '小车总质量 m', value: quantize(m * 1000, 1, false), unit: 'g', digits: 0 },
    { key: 'n', label: '配重个数', value: o.n, unit: '只', digits: 0 },
    { key: 'dh', label: '下落高度 Δh', value: dhCm, unit: 'cm', digits: 1 },
    cell('v', '光电门速度 v', v, 'm/s', 2),
    cell('Ek', '动能 Ek = ½mv²', ek, 'J', 3),
    { key: 'Ep', label: '重力势能减少 Ep = mgΔh', value: ep, unit: 'J', digits: 3 },
    { key: 'status', label: '状态', text: status(s) },
  ];
}

/** 一行记录：数值就是读数面板上显示的值 */
export function capture(s, noise = false) {
  const r = Object.fromEntries(readouts(s, noise).map((x) => [x.key, x]));
  return {
    m: r.m.value, n: r.n.value, dh: r.dh.value, v: r.v.value, Ek: r.Ek.value, Ep: r.Ep.value, status: r.status.text,
  };
}

/**
 * 结论判断：只统计"已过光电门"的行；至少 3 行；至少 2 种质量、2 种高度；
 * 每行 |Ek − Ep| / Ep ≤ 5%（光电门读数取整的误差 + 余量）。
 */
export function conclude(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const good = list.filter((r) => r && r.status === RECORDABLE && ['m', 'n', 'dh', 'v', 'Ek', 'Ep'].every((k) => isNum(r[k])));
  const tail = list.length > good.length ? `另有 ${list.length - good.length} 组没有光电门读数或数值不完整，未计入。` : '';
  if (good.length < MIN_ROWS) return { ok: false, text: `可记录的数据不足 ${MIN_ROWS} 组（现在只有 ${good.length} 组），还不能得出结论。${tail}` };
  for (const r of good) {
    if (!(r.Ep > 0)) return { ok: false, text: '有一组 Ep = 0，无法比较动能与势能。', };
    const diff = Math.abs(r.Ek - r.Ep);
    if (diff > r.Ep * V_TOL + EPS) {
      return { ok: false, text: `第 ${list.indexOf(r) + 1} 组：动能 Ek = ${fmtNum(r.Ek, 3)} J，重力势能减少 Ep = ${fmtNum(r.Ep, 3)} J，相差超过 ${Math.round(V_TOL * 100)}%。${tail}` };
    }
  }
  const masses = new Set(good.map((r) => r.m));
  if (masses.size < 2) return { ok: false, text: `还缺不同质量的数据：至少要用两种小车总质量各测一次。${tail}` };
  const heights = new Set(good.map((r) => r.dh));
  if (heights.size < 2) return { ok: false, text: '还缺不同下落高度的数据：至少要在两种释放高度各测一次。', };
  return {
    ok: true,
    text: `在实验误差范围内，小车减少的重力势能等于它增加的动能（Ek = Ep = mgΔh）。动能与质量、速度有关；重力势能与质量、高度有关。${tail}`,
  };
}
