// 探究影响滑动摩擦力大小的因素 —— 物理内核（纯 JS，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-25-mechanics-lab-stage2-design.md 第 4 节
// 内部用 SI 单位（m、kg、s、N）；ops 里的长度以 cm 给出（第一期的约定），入口处除以 100。
import { quantize } from '../core/instruments.js';
import { fmtNum } from '../core/format.js';
import { PULL_SPEEDS, createPull, stepPull } from '../core/pull.js';
import { AREA, BLOCK, MU_STATIC_RATIO, SCALE, SURFACES, WEIGHT_MASS } from './solids.js';

export const X_MIN = 0.10;        // 木块挂钩位置的下限（m）
export const X_MAX = 0.70;        // 上限：到终点
export const X0 = 0.10;           // 起点
export const HAND_MIN = 0.12;     // 手与木块的最小距离（m）：测力计原长，拉环不会穿过木块
export const HAND_MAX = 0.17;     // 最大距离：拉到 5 N，不会超量程
export const MAX_WEIGHTS = 4;     // 木块上最多几个钩码

const V_EPS = 1e-4;               // 低于这个速度就按静止处理（m/s）
const V_MIN = 0.005;              // 0.5 cm/s：低于它算静止
const A_TOL = 0.02;               // |a| 不超过它算匀速（m/s²）
const STILL_TIME = 0.4;           // 匀速要持续多久（s）
const HAND_LIMIT = (X_MAX + HAND_MAX) * 100;     // 电机目标的上限（cm）
const DEFAULT_SPEED = PULL_SPEEDS[1];            // 4 cm/s
const F_STEP = 0.1;               // 测力计分度（N）
const V_STEP = 0.1;               // 速度读数的分度（cm/s）
const TIE_BAND = 0.03;            // 离"两格正中间"多近算压线（格）
const TOL = 0.1;                  // 结论容差：一格
const SPAN = 0.2;                 // 极差至少两格
const EPS = 1e-9;                 // 显示值是 0.1 的倍数，浮点下 0.6 − 0.4 = 0.1999…，比较时留一点余量
const FLAT = Math.round(AREA.flat * 1e4);        // 平放的接触面积 40 cm²
const SIDE = Math.round(AREA.side * 1e4);        // 侧放 24 cm²
const ROUGH = ['wood', 'cotton', 'towel'].map((k) => SURFACES[k].label);   // 接触面按粗糙程度从低到高：木板、棉布、毛巾（顺序写死，不靠 SURFACES 的键序）

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nearestSpeed = (v) => PULL_SPEEDS.reduce((b, s) => (Math.abs(s - v) < Math.abs(b - v) ? s : b), PULL_SPEEDS[0]);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

export function createState() {
  return {
    params: { g: 10 },
    ops: { n: 0, face: 'flat', surface: 'wood', hand: 22, motor: { on: false, speed: DEFAULT_SPEED } },   // hand：cm；speed：cm/s
    dyn: { x: X0, v: 0, a: 0, F: 0, pull: createPull(X0 + HAND_MIN), still: 0, fault: false },
    t: 0,
  };
}

/** 把 ops 夹回合法范围、params 归一化（每次操作后调用；存档被改坏时也走这里） */
export function sanitize(s) {
  if (!(Number.isFinite(s.params.g) && s.params.g > 0)) s.params.g = 10;   // g 必须是有限正数
  const o = s.ops;
  o.n = clamp(Math.round(+o.n || 0), 0, MAX_WEIGHTS);
  if (o.face !== 'flat' && o.face !== 'side') o.face = 'flat';
  if (!Object.hasOwn(SURFACES, o.surface)) o.surface = 'wood';
  // motor 可能整个缺失（没有这个字段的存档）：先补一个默认的，后面才敢读它的字段
  if (!o.motor || typeof o.motor !== 'object' || Array.isArray(o.motor)) o.motor = { on: false, speed: DEFAULT_SPEED };
  o.motor.on = o.motor.on === true;
  const speed = +o.motor.speed;
  o.motor.speed = Number.isFinite(speed) ? nearestSpeed(speed) : DEFAULT_SPEED;
  // 手的目标跟着木块走：夹进 [100·x + 12, 100·x + 17]（cm）。非数字回原长处（读数为 0）
  const x = Number.isFinite(s.dyn.x) ? s.dyn.x : X0;
  const lo = x * 100 + HAND_MIN * 100, hi = x * 100 + HAND_MAX * 100;
  o.hand = clamp(+o.hand || lo, lo, hi);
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

/** 把木块放到 x（m，夹回 [0.10, 0.70]）；拉环跟着退到 12 cm 处（测力计松弛，读数归零） */
export function place(s, x) {
  const d = s.dyn;
  const nx = +x;                                           // 数字字符串照收（与 sanitize 一致）
  const at = Number.isFinite(nx) ? clamp(nx, X_MIN, X_MAX) : X0;   // 非法位置：回起点
  const hand = at + HAND_MIN;
  d.x = at; d.v = 0; d.a = 0; d.F = 0; d.still = 0;
  d.pull.x = hand; d.pull.v = 0;
  s.ops.hand = hand * 100;
  return s;
}

/** 推进 dt（调用方保证 dt ≤ 1/240 s） */
export function step(s, dt) {
  if (!(dt > 0)) return;                               // 步长不是正数：不动（手的速度要除以 dt，0 会算出 NaN）
  const o = s.ops, d = s.dyn;
  const motorOn = o.motor.on;
  // 电机：目标（cm）匀速前进。手按低通跟随目标——不要从手自己的位置再推进，那样手只会以 3% 的速度爬
  let hand = motorOn ? Math.min(o.hand + o.motor.speed * dt, HAND_LIMIT) : o.hand;
  const p0 = d.pull.x;
  const p = { x: p0, v: d.pull.v };
  stepPull(p, hand / 100, dt);
  const m = BLOCK.mass + WEIGHT_MASS * o.n, N = m * s.params.g;
  const mu = SURFACES[o.surface].mu, fs = MU_STATIC_RATIO * mu * N;
  const F = clamp(SCALE.K * (p.x - d.x - SCALE.L0) + SCALE.C * (p.v - d.v), 0, SCALE.FMax);   // 内阻尼只作用在相对速度上，匀速时为零
  let a = 0, v = d.v;
  if (Math.abs(v) < V_EPS) {
    if (F > fs) { a = (F - mu * N) / m; v += a * dt; }  // 静摩擦不够：开始滑
    else v = 0;                                        // 静摩擦顶住：停住（残速归零，否则会以不到 0.01 cm/s 一直蠕动）
  } else {
    a = (F - mu * N) / m; v += a * dt;                 // 滑动：m·a = F − μk·N
    if (v <= 0 && F <= fs) { v = 0; a = 0; }           // 停下：回到静止
  }
  let x = d.x + v * dt, on = motorOn;
  if (x >= X_MAX) {
    // 到终点：木块这一步只走到终点就被挡住，手却已经走完了一整步。示数按"手的新位置 − 木块的旧位置"算，
    // 所以手要把木块这一步实际走的这一段补上（X_MAX − d.x），停稳后的伸长才等于停下前公式用的伸长，示数不掉
    p.x += X_MAX - d.x;
    x = X_MAX; v = 0; a = 0;
    if (motorOn) { on = false; hand = p.x * 100; }        // 电机停，目标退回手的位置（否则手还会向超前几毫米的旧目标靠拢，读数虚高）
  }
  // 手与木块的距离始终夹在 [12, 17] cm：木块追上来了，测力计受压时是一根刚性杆，把手顶回去；反过来手也不会离得更远
  const lo = x + HAND_MIN, hi = x + HAND_MAX;
  if (p.x < lo) p.x = lo; else if (p.x > hi) p.x = hi;
  p.v = (p.x - p0) / dt;
  hand = clamp(hand, lo * 100, hi * 100);              // 目标同样跟着木块走
  if (!(Number.isFinite(F) && Number.isFinite(a) && Number.isFinite(v) && Number.isFinite(x) && Number.isFinite(p.x) && Number.isFinite(p.v) && Number.isFinite(hand))) {
    d.fault = true;                                    // 数值保护：保持上一状态，亮出故障标志（面板据此提示）
    return;
  }
  o.hand = hand; o.motor.on = on;
  d.pull.x = p.x; d.pull.v = p.v;
  d.x = x; d.v = v; d.a = a; d.F = F;
  d.still = v >= V_MIN && Math.abs(a) <= A_TOL ? d.still + dt : 0;   // 连续匀速的时长
  s.t += dt;
}

export function status(s) {
  const d = s.dyn;
  if (d.x >= X_MAX) return '已到终点';
  if (d.v < V_MIN) return '静止';
  if (d.a > A_TOL) return '加速';
  if (d.a < -A_TOL) return '减速';
  if (d.still >= STILL_TIME) return '匀速';
  return d.a < 0 ? '减速' : '加速';                    // 已经在匀速的容差里、但还没满 0.4 s：按 a 的方向报
}

/**
 * 指针压线：真值正好在两格正中间（0.45、0.75、1.35 N…）时，匀速判定允许的残差（|F − μk·N| ≤ 0.006 N）会让取整在线的两边来回跳，
 * 平放、侧放两次读数可能差一格，"与面积无关"就被误判。离正中间不到 0.3 格（0.003 N）的都按正中间算，读数就只取决于真值。
 * 加 1e-12 只是让 (k + 0.5)·0.1 ÷ 0.1 不会因浮点落回 k + 0.4999…（那样就不是"四舍五入"了）。
 */
function pointer(F) {
  const u = F / F_STEP;
  const tie = Math.round(u - 0.5) + 0.5;
  return Math.abs(u - tie) <= TIE_BAND ? tie * F_STEP + 1e-12 : F;
}

/** 读数：已按量具模型取整（F 带读数误差；N、m、area 是计算值，v 是显示用值，都不带） */
export function readouts(s, noise = false) {
  const o = s.ops;
  const m = BLOCK.mass + WEIGHT_MASS * o.n;
  return [
    { key: 'F', label: '测力计示数 F', value: quantize(pointer(s.dyn.F), F_STEP, noise) + 0, unit: 'N', digits: 1 },   // + 0：别把 −0 写进读数
    { key: 'v', label: '速度 v', value: quantize(s.dyn.v * 100, V_STEP, false) + 0, unit: 'cm/s', digits: 1 },
    { key: 'N', label: '压力 N', value: quantize(m * s.params.g, 0.01, false), unit: 'N', digits: 2 },
    { key: 'm', label: '质量 m', value: quantize(m * 1000, 1, false), unit: 'g', digits: 0 },
    { key: 'area', label: '接触面积', value: quantize(AREA[o.face] * 1e4, 1, false), unit: 'cm²', digits: 0 },
    { key: 'surfaceLabel', label: '接触面', text: SURFACES[o.surface].label },
    { key: 'status', label: '状态', text: status(s) },
  ];
}

/** 一行记录：数值就是读数面板上显示的值；surface 是给图线过滤用的隐藏字段 */
export function capture(s, noise = false) {
  const r = Object.fromEntries(readouts(s, noise).map((x) => [x.key, x]));
  return {
    F: r.F.value, N: r.N.value, m: r.m.value,
    surfaceLabel: r.surfaceLabel.text, area: r.area.value, status: r.status.text,
    surface: s.ops.surface,
  };
}

// ───────────── 结论 ─────────────
// 只看匀速行，数值都是显示值（含读数误差）。三条各自独立判断：存在一组"只改一个量"的数据支持它就算成立。

function groupBy(rows, keyOf) {
  const map = new Map();
  for (const r of rows) {
    const k = keyOf(r);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  }
  return map;
}
const meanF = (rows) => mean(rows.map((r) => r.F));

/** 压力：同一接触面、同一面积下至少 3 个不同的 N；按 N 从小到大 F 不减，极差 ≥ 0.2 N */
function byPressure(even) {
  const head = '压力越大，滑动摩擦力越大';
  let most = 0;                                        // 各组里最多的不同压力个数
  for (const g of groupBy(even, (r) => `${r.surfaceLabel}|${r.area}`).values()) {
    const pts = [...groupBy(g, (r) => r.N)].map(([N, rs]) => ({ N, F: meanF(rs) })).sort((a, b) => a.N - b.N);   // 同一压力重复记录的取平均
    most = Math.max(most, pts.length);
    if (pts.length < 3) continue;
    const rising = pts.every((p, i) => i === 0 || p.F >= pts[i - 1].F - EPS);
    const span = pts[pts.length - 1].F - pts[0].F;
    if (rising && span >= SPAN - EPS) return { ok: true, text: `数据支持：${head}。` };
  }
  return { ok: false, text: most < 3
    ? `还不能判断：${head}（同一接触面、同一面积下至少要 3 个不同的压力，现在最多只有 ${most} 个）。`
    : `还不能判断：${head}（压力增大时测力计示数没有随之增大，或极差不足 0.2 N）。` };
}

/** 接触面：同一 N、同一面积下木板、棉布、毛巾都有；F木板 ≤ F棉布 ≤ F毛巾，极差 ≥ 0.2 N */
function bySurface(even) {
  const head = '接触面越粗糙，滑动摩擦力越大';
  let most = 0, missing = ROUGH;                       // 已有几种接触面、还缺哪些
  for (const g of groupBy(even, (r) => `${r.N}|${r.area}`).values()) {
    const byLabel = groupBy(g, (r) => r.surfaceLabel);
    const have = ROUGH.filter((l) => byLabel.has(l));
    if (have.length > most) { most = have.length; missing = ROUGH.filter((l) => !byLabel.has(l)); }
    if (have.length < ROUGH.length) continue;
    const [fw, fc, ft] = ROUGH.map((l) => meanF(byLabel.get(l)));
    if (fw <= fc + EPS && fc <= ft + EPS && ft - fw >= SPAN - EPS) return { ok: true, text: `数据支持：${head}。` };
  }
  return { ok: false, text: most < ROUGH.length
    ? `还不能判断：${head}（同一压力、同一面积下还缺${missing.join('、')}的数据）。`
    : `还不能判断：${head}（三种接触面的示数没有按${ROUGH.join('、')}的顺序增大，或极差不足 0.2 N）。` };
}

/** 面积：同一 N、同一接触面下平放、侧放都有；两种放法的 F 相差不到 0.1 N */
function byArea(even) {
  const head = '滑动摩擦力与接触面积无关';
  let missing = null, least = Infinity;
  for (const g of groupBy(even, (r) => `${r.N}|${r.surfaceLabel}`).values()) {
    const flat = g.filter((r) => r.area === FLAT), side = g.filter((r) => r.area === SIDE);
    if (!flat.length || !side.length) {
      if (missing === null && (flat.length || side.length)) missing = flat.length ? '侧放' : '平放';
      continue;
    }
    const diff = Math.abs(meanF(flat) - meanF(side));
    least = Math.min(least, diff);
    if (diff < TOL - EPS) return { ok: true, text: `数据支持：${head}。` };
  }
  return { ok: false, text: missing !== null
    ? `还不能判断：${head}（同一压力、同一接触面下还缺${missing}的数据）。`
    : least < Infinity
      ? `还不能判断：${head}（平放与侧放的示数相差 ${fmtNum(least, 2)} N，没有小到一格以内）。`
      : `还不能判断：${head}（还没有同一压力、同一接触面下平放和侧放两种放法的数据）。` };
}

/** 结论判断：三条各自独立，ok 为三条都成立；文案三行，被排除的行数写在最后 */
export function conclude(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const even = list.filter((r) => r && r.status === '匀速' && [r.F, r.N, r.area].every(Number.isFinite));
  const skipped = list.filter((r) => !(r && r.status === '匀速')).length;
  const items = [byPressure(even), bySurface(even), byArea(even)];
  const text = items.map((i) => i.text);
  if (skipped > 0) text.push(`另有 ${skipped} 组不是匀速，未计入。`);
  return { ok: items.every((i) => i.ok), text: text.join('\n') };
}
