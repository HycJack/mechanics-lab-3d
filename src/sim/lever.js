// 探究杠杆的平衡条件 —— 物理内核（纯 JS，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-21-mechanics-lab-design.md 第 5 节
// 内部用 SI 单位（m、kg、s、N、rad）；ops 里的长度以 cm 给出，入口处除以 100。
import { quantize } from '../core/instruments.js';
import { fmtNum } from '../core/format.js';

export const HOLES = [5, 10, 15, 20, 25];          // 挂孔到支点的距离（cm）
export const MAX_WEIGHTS = 4;                       // 每侧最多钩码数
export const PIVOT_Y = 28;                          // 支点高度（cm）
export const THETA_MAX = (15 * Math.PI) / 180;      // 限位（rad）
export const NUT_RANGE = 2;                         // 平衡螺母行程（cm）

const M_BEAM = 0.3;                                 // 杠杆质量（kg）
const L_BEAM = 0.6;
const H_BEAM = 0.025;                               // 支点高于尺身中线（m）
const I_BEAM = (M_BEAM * L_BEAM * L_BEAM) / 12 + M_BEAM * H_BEAM * H_BEAM;   // 0.0092 kg·m²
const M_END = 0.005;                                // 右端附加质量（kg）
const X_END = 0.3;                                  //   作用位置（m）
const M_NUT = 0.05;                                 // 平衡螺母质量（kg）
const X_NUT = 0.325;                                //   螺母中位（m）
const M_WEIGHT = 0.05;                              // 钩码质量（kg）
const D_HANG = 0.0466;                              // 支点到挂点的距离（m）
const D_WEIGHT = 0.0185;                            // 挂点到钩码重心的距离（m）
const PITCH = 0.037;                                // 钩码串联间距（m）
const TAU_F = 0.0005;                               // 支点库仑摩擦（N·m）
const C_VISC = 0.03;                                // 粘滞阻尼（N·m·s）
const K_SCALE = 100;                                // 测力计劲度系数（N/m）
const L0_SCALE = 0.12;                              // 测力计原长：挂钩到拉环（m）
const F_MAX = 5;                                    // 测力计量程（N）
const C_HAND = 0.06;                                // 测力计启用时的手部阻尼（N·m·s）
const OMEGA_EPS = 1e-3;                             // 判定静止的角速度阈值（rad/s）
const THETA_LEVEL = (0.5 * Math.PI) / 180;          // 判定水平的偏角阈值（rad）
const STILL_TIME = 0.25;                             // 角速度持续低于阈值多久才算静止（s）：摆到最高点时角速度会瞬间过零

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nearestHole = (v) => HOLES.reduce((b, h) => (Math.abs(h - v) < Math.abs(b - v) ? h : b), HOLES[0]);

export function createState() {
  return {
    params: { g: 10 },
    ops: {
      nutL: 0, nutR: 0,
      left: { n: 0, pos: 10 },
      right: { n: 0, pos: 10 },
      scale: { on: false, pos: 15, hx: 15, hy: PIVOT_Y - D_HANG * 100 - 14, init: false },   // pos0（拉环对应的挂孔）不设默认值：旧存档没有它时 sanitize 不挪拉环
    },
    dyn: { theta: 0, omega: 0, held: false, still: 0, fault: false },
    t: 0,
  };
}

/** 把 ops 夹回合法范围、params 归一化（每次操作后调用） */
export function sanitize(s) {
  if (!(Number.isFinite(s.params.g) && s.params.g > 0)) s.params.g = 10;   // 存档恢复可能写入非法类型：g 必须是有限正数
  const o = s.ops;
  for (const k of ['nutL', 'nutR']) o[k] = clamp(Math.round((+o[k] || 0) * 2) / 2, -NUT_RANGE, NUT_RANGE);
  for (const side of ['left', 'right']) {
    const w = o[side];
    w.n = clamp(Math.round(+w.n || 0), 0, MAX_WEIGHTS);
    w.pos = nearestHole(+w.pos || HOLES[0]);
  }
  const sc = o.scale;
  sc.on = !!sc.on;
  sc.pos = nearestHole(+sc.pos || HOLES[0]);
  sc.hx = +sc.hx || 0;                                 // 存档可能写入非数字：先归一成数字，后面的几何约束才不会被字符串拼接污染
  sc.hy = +sc.hy || 0;
  if (sc.on) {
    o.right.n = 0;
    // 挂钩点（世界坐标，cm）：与 scaleForce 用同样的两个式子，θ 取当前偏角
    const th = s.dyn.theta;
    const hookX = (pos) => ((pos / 100) * Math.cos(th) + D_HANG * Math.sin(th)) * 100;
    const hookY = (pos) => PIVOT_Y + ((pos / 100) * Math.sin(th) - D_HANG * Math.cos(th)) * 100;
    const hx0 = hookX(sc.pos);
    const hy0 = hookY(sc.pos);
    if (!sc.init) {                                  // 刚启用：拉环放在当前挂钩点正下方 14 cm（约 2 N）
      sc.hx = hx0;
      sc.hy = hy0 - 14;
      sc.init = true;
      sc.pos0 = sc.pos;
    } else {
      // 换了挂孔：拉环跟着挂钩平移（两个位置都按当前 θ 算），拉力的方向与长度——也就是读数——不跳。
      // pos0 缺失或不是数字（旧版本存档）时不挪，拉环留在原处
      if (Number.isFinite(sc.pos0) && sc.pos0 !== sc.pos) {
        sc.hx += hx0 - hookX(sc.pos0);
        sc.hy += hy0 - hookY(sc.pos0);
      }
      sc.pos0 = sc.pos;
    }
    if (sc.hy > hy0) sc.hy = hy0;                    // 拉环不能高于挂钩：测力计不能穿过尺身或刀承
    const dx = sc.hx - hx0;                          // 拉环到挂钩不能短于测力计原长：手不能"钻进"测力计里
    const dy = sc.hy - hy0;
    const d = Math.hypot(dx, dy);
    if (d < L0_SCALE * 100) {
      if (d > 1e-9) {                                // 沿原方向推到 12 cm
        sc.hx = hx0 + (dx / d) * L0_SCALE * 100;
        sc.hy = hy0 + (dy / d) * L0_SCALE * 100;
      } else {                                       // 拉环就压在挂钩上：放到挂钩正下方 12 cm
        sc.hx = hx0;
        sc.hy = hy0 - L0_SCALE * 100;
      }
    }
  } else {
    sc.init = false;                                    // 关掉再打开：拉环重新放到挂钩正下方
    // pos0 只在测力计开着时才有意义（"拉环对应哪个挂孔"），关着时不动它：
    // 旧存档没有 pos0，之后在开着时恢复也不会被当成挪拉环的依据
  }
  sc.hx = clamp(sc.hx, 0, 40);
  sc.hy = clamp(sc.hy, 2, 30);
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

/** 作用在杠杆上的重力负载：[{ m, x }]，x 带符号（m） */
function loads(s) {
  const o = s.ops;
  const list = [
    { m: M_END, x: X_END },
    { m: M_NUT, x: -X_NUT + o.nutL / 100 },
    { m: M_NUT, x: X_NUT + o.nutR / 100 },
  ];
  if (o.left.n) list.push({ m: M_WEIGHT * o.left.n, x: -o.left.pos / 100 });
  if (o.right.n) list.push({ m: M_WEIGHT * o.right.n, x: o.right.pos / 100 });
  return list;
}

/** 恢复力矩系数 K（kg·m）：支点高于所有质量，重心在支点下方，平衡时杠杆回到水平 */
function stiffness(s) {
  let k = (M_BEAM + 2 * M_NUT + M_END) * H_BEAM;
  for (const side of ['left', 'right']) {
    const n = s.ops[side].n;
    if (n) k += M_WEIGHT * n * (D_HANG + D_WEIGHT + (PITCH * (n - 1)) / 2);
  }
  return k;
}

/**
 * 测力计：返回 { F, arm, over, ux, uy, px, py }，未启用返回 null。
 * arm = 支点到拉力作用线的垂直距离（m）；(px, py) 挂钩点，(ux, uy) 拉力方向单位向量（均相对支点）。
 */
export function scaleForce(s) {
  const sc = s.ops.scale;
  if (!sc || !sc.on) return null;
  const th = s.dyn.theta;
  const xs = sc.pos / 100;
  const px = xs * Math.cos(th) + D_HANG * Math.sin(th);
  const py = xs * Math.sin(th) - D_HANG * Math.cos(th);
  const dx = sc.hx / 100 - px;
  const dy = (sc.hy - PIVOT_Y) / 100 - py;
  const d = Math.hypot(dx, dy);
  const F = clamp(K_SCALE * (d - L0_SCALE), 0, F_MAX);
  const ux = d > 1e-9 ? dx / d : 0;
  const uy = d > 1e-9 ? dy / d : 0;
  return { F, arm: d > 1e-9 ? Math.abs(px * uy - py * ux) : 0, over: K_SCALE * (d - L0_SCALE) > F_MAX, ux, uy, px, py };
}

/** 推进 dt（调用方保证 dt ≤ 1/240 s）。dyn.held 为 true 时不推进（轻推拖动期间由指针直接设定偏角）。 */
export function step(s, dt) {
  if (s.dyn.held) return;
  const { theta, omega } = s.dyn;
  const g = s.params.g;
  const ls = loads(s);
  let tau = -g * stiffness(s) * Math.sin(theta);     // 恢复力矩
  let I = I_BEAM;
  let c = C_VISC;
  const sf = scaleForce(s);
  if (sf) {
    tau += sf.F * (sf.px * sf.uy - sf.py * sf.ux);    // 测力计力矩
    c += C_HAND;
  }
  const cs = Math.cos(theta);
  for (const { m, x } of ls) {
    tau -= m * g * x * cs;
    I += m * x * x;
  }
  let w = omega;
  if (Math.abs(w) < OMEGA_EPS && Math.abs(tau) <= TAU_F) w = 0;
  else w += ((tau - TAU_F * Math.sign(w) - c * w) / I) * dt;
  let th = theta + w * dt;
  if (th > THETA_MAX) { th = THETA_MAX; w = Math.min(w, 0); }
  else if (th < -THETA_MAX) { th = -THETA_MAX; w = Math.max(w, 0); }
  if (!Number.isFinite(th) || !Number.isFinite(w)) { s.dyn.fault = true; return; }   // 数值保护：保持上一状态，并亮出故障标志（面板据此提示）
  s.dyn.theta = th;
  s.dyn.omega = w;
  s.dyn.still = Math.abs(w) < OMEGA_EPS ? s.dyn.still + dt : 0;   // 连续静止的时长
  s.t += dt;
}

export function status(s) {
  const { theta, omega, still } = s.dyn;
  if (Math.abs(omega) >= OMEGA_EPS || still < STILL_TIME) return '摆动中';   // 摆到最高点、角速度过零的那一瞬间不算静止
  if (Math.abs(theta) < THETA_LEVEL) return '平衡';
  return theta > 0 ? '左端下沉' : '右端下沉';
}

/** 读数：已按量具模型取整（l 的分度 0.1 cm；钩码重是计算值） */
export function readouts(s, noise = false) {
  const g = s.params.g;
  const o = s.ops;
  const F1 = o.left.n * M_WEIGHT * g;
  const l1 = quantize(o.left.pos, 0.1, noise);
  const sf = scaleForce(s);
  const slack = !!sf && sf.F === 0;                      // 测力计松弛：没有拉力，也就没有力臂可言
  const over = !!sf && sf.over;                          // 弹簧的实际拉力超过量程：读数被封顶在 5 N
  const F2 = sf ? quantize(sf.F, 0.1, noise) : o.right.n * M_WEIGHT * g;
  const l2 = sf ? quantize(sf.arm * 100, 0.1, noise) : quantize(o.right.pos, 0.1, noise);
  const list = [
    { key: 'F1', label: 'F₁', value: F1, unit: 'N', digits: 2 },
    { key: 'l1', label: 'l₁', value: l1, unit: 'cm', digits: 1 },
    // 超量程时读作「> 5.0 N」：数值仍是被封顶的 5，记录行与 F₂l₂ 照常有数字可存可算
    over ? { key: 'F2', label: 'F₂', value: F2, unit: 'N', digits: 2, text: '> 5.0 N' } : { key: 'F2', label: 'F₂', value: F2, unit: 'N', digits: 2 },
    // 松弛时面板显示「—」，数值仍给 0：记录行与 F₂l₂ 照常有数字可存可算
    slack ? { key: 'l2', label: 'l₂', value: 0, unit: 'cm', digits: 1, text: '—' } : { key: 'l2', label: 'l₂', value: l2, unit: 'cm', digits: 1 },
    { key: 'M1', label: 'F₁l₁', value: F1 * l1, unit: 'N·cm', digits: 2 },
    { key: 'M2', label: 'F₂l₂', value: F2 * (slack ? 0 : l2), unit: 'N·cm', digits: 2 },
    { key: 'theta', label: '偏角', value: (s.dyn.theta * 180) / Math.PI, unit: '°', digits: 1 },
    { key: 'status', label: '状态', text: status(s) },
  ];
  if (over) list.splice(list.length - 1, 0, { key: 'over', label: '量程', text: '超过量程' });
  return list;
}

/** 一行记录：数值就是读数面板上显示的值 */
export function capture(s, noise = false) {
  const r = Object.fromEntries(readouts(s, noise).map((x) => [x.key, x]));
  return {
    F1: r.F1.value, l1: r.l1.value, F2: r.F2.value, l2: r.l2.value,
    M1: r.M1.value, M2: r.M2.value, status: r.status.text, mode: s.ops.scale.on ? 'scale' : 'weights',
  };
}

/** 结论判断：至少 3 组平衡、F 与 l 都有变化、每组 F₁l₁ 与 F₂l₂ 相等（在容差内） */
export function conclude(rows) {
  // 调平后的空杠杆（F₁ = 0）不是证据：它只说明螺母调好了，没测任何一组力与力臂
  const balanced = rows.filter((r) => r.status === '平衡' && r.F1 > 0);
  const empty = rows.filter((r) => r.status === '平衡' && !(r.F1 > 0)).length;   // 表格里显示为「平衡」的空杠杆
  const unbalanced = rows.length - balanced.length - empty;
  // 表格里明明是「平衡」的行不能叫不平衡：两种被排除的行分开计数
  const parts = [];
  if (unbalanced > 0) parts.push(`${unbalanced} 组不平衡`);
  if (empty > 0) parts.push(`${empty} 组空杠杆`);
  const tail = parts.length ? `另有 ${parts.join('、')}，未计入。` : '';
  if (balanced.length < 3) return { ok: false, text: `平衡的数据不足 3 组，还不能得出结论。${tail}` };
  const fs = new Set(balanced.map((r) => r.F1));
  const ls = new Set(balanced.map((r) => r.l1));
  if (fs.size < 2 || ls.size < 2) {
    const what = [fs.size < 2 ? 'F₁' : '', ls.size < 2 ? 'l₁' : ''].filter(Boolean).join(' 和 ');
    return { ok: false, text: `要改变力和力臂的大小再测：平衡的各组里 ${what} 没有变化。${tail}` };
  }
  for (const r of balanced) {
    const tol = r.mode === 'scale' ? 0.1 * r.l2 + 0.6 : 0.6;
    const d = Math.abs(r.M1 - r.M2);
    if (d > tol + 1e-9) {
      return { ok: false, text: `第 ${rows.indexOf(r) + 1} 组 F₁l₁ = ${fmtNum(r.M1, 2)}，F₂l₂ = ${fmtNum(r.M2, 2)}，相差 ${fmtNum(d, 2)}，超出容差 ${fmtNum(tol, 2)}（N·cm）。${tail}` };
    }
  }
  return { ok: true, text: `数据支持杠杆的平衡条件：F₁l₁ = F₂l₂（动力 × 动力臂 = 阻力 × 阻力臂）。${tail}` };
}
