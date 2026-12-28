// 探究斜面的机械效率 —— 物理内核（纯 JS，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-25-mechanics-lab-stage2-design.md 第 5 节
// 内部用 SI 单位（m、kg、s、N）；ops 里的长度以 cm 给出（第一期的约定），入口处除以 100。
import { quantize } from '../core/instruments.js';
import { fmtNum } from '../core/format.js';
import { PULL_SPEEDS, createPull, stepPull } from '../core/pull.js';
import { BLOCK, MU_STATIC_RATIO, SCALE, SURFACES, WEIGHT_MASS } from './solids.js';

export const L = 1.00;            // 斜面长（m）
export const X_MIN = 0.09;        // 木块挂钩沿斜面位置的下限（m）：木块后端在挂钩后 8.81 cm，起点时整块都在板面上（后端离板的下端 0.19 cm）
export const X_MAX = 0.83;        // 上限：到顶
export const X0 = 0.09;           // 起点
export const HAND_MIN = 0.12;     // 手与木块的最小距离（m）：测力计原长，拉环不会穿过木块
export const HAND_MAX = 0.17;     // 最大距离：拉到 5 N，不会超量程；手最远到 100 cm，正好在板面顶端
export const H_MIN = 10;          // 斜面高度的下限（cm）
export const H_MAX = 30;          // 上限（cm）
export const H_STEP = 0.5;        // 一档（cm）
export const MAX_WEIGHTS = 4;     // 木块上最多几个钩码

const H0 = 20;                    // 斜面高度的初始值（cm）
const HAND0 = (X0 + HAND_MIN) * 100;           // 初始手的位置（cm）：21
const V_EPS = 1e-4;               // 低于这个速度就按静止处理（m/s）
const V_MIN = 0.005;              // 0.5 cm/s：低于它算静止
const A_TOL = 0.02;               // |a| 不超过它算匀速（m/s²）
const STILL_TIME = 0.4;           // 匀速要持续多久（s）
const HAND_LIMIT = (X_MAX + HAND_MAX) * 100;     // 电机目标的上限（cm）：板面顶端
const DEFAULT_SPEED = PULL_SPEEDS[1];            // 4 cm/s
const F_STEP = 0.1;               // 测力计分度（N）
const S_STEP = 0.1;               // 板面刻度、竖直刻度尺的分度（cm）
const V_STEP = 0.1;               // 速度读数的分度（cm/s）
const TIE_BAND = 0.03;            // 离"两格正中间"多近算压线（格）
const STEADY_BAND = 0.003;        // 离"匀速时的理想拉力"多近就按理想拉力读（N）
const K_SPAN = 0.1;               // 规则 2：倾斜程度至少相差这么多（再扣掉两行 k 各自的读数误差）
const K_SAME = 0.01;              // 规则 3：倾斜程度相差不到这么多算同一档
const G_SPAN = 0.9;                 // 规则 3：物重至少相差这么多（N），即至少差两个钩码
const READ_ERR = 0.1;             // 读数误差：一整格（F 是 0.1 N，s、h′ 是 0.1 cm）——量具模型先加最多半格噪声再取整，读数最多偏一格（规格 5.6）
const EPS = 1e-9;                 // 显示值是 0.1 的倍数，浮点下 0.6 − 0.4 = 0.1999…，比较时留一点余量

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nearestSpeed = (v) => PULL_SPEEDS.reduce((b, s) => (Math.abs(s - v) < Math.abs(b - v) ? s : b), PULL_SPEEDS[0]);

export function createState() {
  return {
    params: { g: 10 },
    ops: { h: H0, n: 0, surface: 'wood', hand: HAND0, motor: { on: false, speed: DEFAULT_SPEED } },   // h、hand：cm；speed：cm/s
    dyn: { x: X0, v: 0, a: 0, F: 0, pull: createPull(HAND0 / 100), still: 0, fault: false },
    t: 0,
  };
}

/** 把 ops 夹回合法范围、params 归一化（每次操作后调用；存档被改坏时也走这里） */
export function sanitize(s) {
  if (!(Number.isFinite(s.params.g) && s.params.g > 0)) s.params.g = 10;   // g 必须是有限正数
  const o = s.ops;
  // 斜面高度：有限数夹回 [10, 30] 并取 0.5 cm 的整数倍；其余（NaN、±Infinity、非数字）回初始高度
  const h = +o.h;
  o.h = Number.isFinite(h) ? clamp(Math.round(h / H_STEP) * H_STEP, H_MIN, H_MAX) : H0;
  o.n = clamp(Math.round(+o.n || 0), 0, MAX_WEIGHTS);
  if (o.surface !== 'wood' && o.surface !== 'cotton') o.surface = 'wood';   // 斜面只有木板和棉布两种接触面（规格 5.1）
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

/** 把木块放到 x（m，夹回 [0.05, 0.83]）；拉环跟着退到 12 cm 处（测力计松弛，读数归零） */
export function place(s, x) {
  const d = s.dyn;
  const nx = +x;                                           // 数字字符串照收（与 sanitize 一致）
  const at = Number.isFinite(nx) ? clamp(nx, X_MIN, X_MAX) : X0;   // 非法位置：回起点
  const handCm = at * 100 + HAND_MIN * 100;                // 先在厘米里算（与 ops.hand、sanitize 的范围同一套单位），再换算成米
  d.x = at; d.v = 0; d.a = 0; d.F = 0; d.still = 0;
  d.pull.x = handCm / 100; d.pull.v = 0;
  s.ops.hand = handCm;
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
  const m = BLOCK.mass + WEIGHT_MASS * o.n, G = m * s.params.g;
  const sin = o.h / 100 / L, cos = Math.sqrt(1 - sin * sin);   // sinθ = h / L（规格 5.3）
  const mu = SURFACES[o.surface].mu, fs = MU_STATIC_RATIO * mu * G * cos, fk = mu * G * cos;
  const F = clamp(SCALE.K * (p.x - d.x - SCALE.L0) + SCALE.C * (p.v - d.v), 0, SCALE.FMax);   // 内阻尼只作用在相对速度上，匀速时为零
  const net = F - G * sin;                             // 沿斜面的合力（向上为正，不含摩擦）
  let a = 0, v = d.v;
  if (Math.abs(v) < V_EPS) {
    if (Math.abs(net) > fs) { a = (net - fk * Math.sign(net)) / m; v += a * dt; }   // 静摩擦不够：开始滑
    else v = 0;                                        // 静摩擦顶住：停住（残速归零，否则会以不到 0.01 cm/s 一直蠕动）
  } else {
    const dir = Math.sign(v);
    a = (net - fk * dir) / m; v += a * dt;             // 滑动：m·a = F − G·sinθ − μk·G·cosθ·sign(v)
    if (v * dir <= 0 && Math.abs(net) <= fs) { v = 0; a = 0; }   // 停下：回到静止
  }
  let x = d.x + v * dt, on = motorOn;
  if (x >= X_MAX) {
    // 到顶：木块这一步只走到终点就被挡住，手却已经走完了一整步。示数按"手的新位置 − 木块的旧位置"算，
    // 所以手要把木块这一步实际走的这一段补上（X_MAX − d.x），停稳后的伸长才等于停下前公式用的伸长，示数不掉
    p.x += X_MAX - d.x;
    x = X_MAX; v = 0; a = 0;
    if (motorOn) { on = false; hand = p.x * 100; }        // 电机停，目标退回手的位置（否则手还会向超前几毫米的旧目标靠拢，读数虚高）
  } else if (x < X_MIN) {
    x = X_MIN; v = 0; a = 0;                           // 底端铰链挡住（界面上木块只会往上走，这里只是边界保护）
  }
  // 手与木块的距离始终夹在 [12, 17] cm：木块追上来了，测力计受压时是一根刚性杆，把手顶回去；反过来手也不会离得更远
  const lo = x + HAND_MIN, hi = x + HAND_MAX;
  if (p.x < lo) p.x = lo; else if (p.x > hi) p.x = hi;
  p.v = (p.x - p0) / dt;
  hand = clamp(hand, lo * 100, hi * 100);              // 目标同样跟着木块走
  if (!(Number.isFinite(F) && Number.isFinite(net) && Number.isFinite(a) && Number.isFinite(v) && Number.isFinite(x) && Number.isFinite(p.x) && Number.isFinite(p.v) && Number.isFinite(hand))) {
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
 * 指针稳定。匀速上坡时拉力在理想值 F* = G·sinθ + μk·G·cosθ 附近有不到千分之几牛的数值抖动（弹簧的残余振荡）；
 * 斜面高度有 41 档，820 个组合里总有一些的 F* 正好落在量具取整的边界上，读数会在两格之间来回跳。
 * 所以运动已满足匀速判据（v ≥ 0.5 cm/s、|a| ≤ 0.02 m/s²；此时 |F − F*| = m·|a| ≤ 0.006 N，规格 5.3 允许的偏差是 0.01 N），
 * 或者真值离 F* 不到 STEADY_BAND（到顶停稳、手动拉停）时，都按 F* 读。匀速期间读数因此只取决于真值。
 */
function settle(d, F, ideal) {
  return (d.v >= V_MIN && Math.abs(d.a) <= A_TOL) || Math.abs(F - ideal) <= STEADY_BAND ? ideal : F;
}

/**
 * 指针压线：真值正好在两格正中间（0.45、0.75、1.35 N…）时，取整会在两个值之间来回跳。
 * 离正中间不到 0.3 格（0.003 N）的都按正中间算，读数就只取决于真值（规格 4.6 的做法，斜面同样处理）。
 * 加 1e-12 只是让 (k + 0.5)·0.1 ÷ 0.1 不会因浮点落回 k + 0.4999…（那样就不是"四舍五入"了）。
 */
function pointer(F) {
  const u = F / F_STEP;
  const tie = Math.round(u - 0.5) + 0.5;
  return Math.abs(u - tie) <= TIE_BAND ? tie * F_STEP + 1e-12 : F;
}

/** 读数：已按量具模型取整（F、s、h′ 带读数误差；G、功、效率、斜面高度是计算值，v 是显示用值，都不带） */
export function readouts(s, noise = false) {
  const o = s.ops, d = s.dyn;
  const m = BLOCK.mass + WEIGHT_MASS * o.n, G = m * s.params.g;
  const sin = o.h / 100 / L, cos = Math.sqrt(1 - sin * sin);
  const ideal = G * (sin + SURFACES[o.surface].mu * cos);          // 匀速上坡的理想拉力
  const F = quantize(pointer(settle(d, d.F, ideal)), F_STEP, noise) + 0;   // + 0：别把 −0 写进读数
  const sCm = quantize((d.x - X0) * 100, S_STEP, noise) + 0;      // s = x − 0.05（规格 5.3）
  const hCm = quantize((d.x - X0) * sin * 100, S_STEP, noise) + 0;   // h′ = s·sinθ
  const Gd = quantize(G, 0.01, false);
  const Wu = quantize((Gd * hCm) / 100, 0.001, false) + 0, Wt = quantize((F * sCm) / 100, 0.001, false) + 0;               // W有 = G·h′、W总 = F·s（J）：由显示值算出，按 0.001 J 取整；η 再由这两个取整后的值算，表里的三列自己就对得上
  return [
    { key: 'F', label: '测力计示数 F', value: F, unit: 'N', digits: 1 },
    { key: 's', label: '沿斜面距离 s', value: sCm, unit: 'cm', digits: 1 },
    { key: 'hGain', label: '上升高度 h′', value: hCm, unit: 'cm', digits: 1 },
    { key: 'G', label: '物重 G', value: Gd, unit: 'N', digits: 2 },
    { key: 'Wu', label: '有用功 W有', value: Wu, unit: 'J', digits: 3 },
    { key: 'Wt', label: '总功 W总', value: Wt, unit: 'J', digits: 3 },
    // W总 = 0（还没拉、或者示数为 0）时效率没有意义，显示"—"
    Wt > 0 ? { key: 'eta', label: '机械效率 η', value: quantize((Wu / Wt) * 100, 0.1, false) + 0, unit: '%', digits: 1 }
      : { key: 'eta', label: '机械效率 η', value: 0, unit: '%', digits: 1, text: '—' },
    { key: 'boardH', label: '斜面高度', value: quantize(o.h, S_STEP, false) + 0, unit: 'cm', digits: 1 },
    { key: 'v', label: '速度 v', value: quantize(d.v * 100, V_STEP, false) + 0, unit: 'cm/s', digits: 1 },
    { key: 'surfaceLabel', label: '接触面', text: SURFACES[o.surface].label },
    { key: 'status', label: '状态', text: status(s) },
  ];
}

/** 一行记录：数值就是读数面板上显示的值；surface、k 是隐藏字段（k 给图线用；结论自己由 h′/s 算，不依赖存档里的 k） */
export function capture(s, noise = false) {
  const r = Object.fromEntries(readouts(s, noise).map((x) => [x.key, x]));
  return {
    G: r.G.value, hGain: r.hGain.value, s: r.s.value, F: r.F.value,
    Wu: r.Wu.value, Wt: r.Wt.value, eta: r.eta.value,
    surfaceLabel: r.surfaceLabel.text, status: r.status.text,
    surface: s.ops.surface,
    k: r.s.value > 0 ? r.hGain.value / r.s.value : 0,   // 倾斜程度 k = h′ / s；起点 s = 0 时写 0，不写 NaN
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
const kOf = (r) => r.hGain / r.s;                        // 倾斜程度（规格 5.5：k = h′ / s）
/** F 的一格误差传到效率上的容差（个百分点）：η̄·0.05 / F̄，两行取平均（规格 5.6） */
const spread = (a, b) => {
  const F = (a.F + b.F) / 2;
  return F > 0 ? ((a.eta + b.eta) / 2) * 0.05 / F : Infinity;
};
/** 一行效率的读数误差（个百分点）：F、h′、s 各带一整格的读数误差，分母至少按 0.1 算（规格 5.6） */
const rowErr = (r) => r.eta * (READ_ERR / Math.max(READ_ERR, r.F - READ_ERR) + READ_ERR / Math.max(READ_ERR, r.hGain - READ_ERR) + READ_ERR / Math.max(READ_ERR, r.s - READ_ERR));
/** 一行 k = h′/s 的读数误差：k·(0.1/h′ + 0.1/s)（规格 5.6；分母同样至少按 0.1 算，h′ = 0 的行 k = 0、这一项本来就是 0） */
const kErr = (r) => kOf(r) * (READ_ERR / Math.max(READ_ERR, r.hGain) + READ_ERR / Math.max(READ_ERR, r.s));

/** 不能省功：所有行 0 < η < 100 */
function noSaving(even) {
  const head = '使用斜面不能省功';
  if (!even.length) return { ok: false, text: `还不能判断：${head}（还没有匀速记录）。` };
  const bad = even.find((r) => !(r.eta > 0 && r.eta < 100));
  return bad
    ? { ok: false, text: `还不能判断：${head}（有一行的机械效率是 ${fmtNum(bad.eta, 1)}%，不在 0% 与 100% 之间）。` }
    : { ok: true, text: `数据支持：${head}。` };
}

/** 越陡越高：同一接触面、同一物重下倾斜程度相差 ≥ 0.1（扣掉两行 k 各自的读数误差）的一对行，陡的那行 η 至少高 1 + η̄·0.05/F̄ 个百分点 */
function steeper(even) {
  const head = '斜面越陡，机械效率越高';
  let pairs = 0, least = Infinity;                       // 找到过几对；其中最接近达标的还差多少个百分点
  for (const g of groupBy(even, (r) => `${r.surfaceLabel}|${r.G}`).values()) {
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const a = g[i], b = g[j];
      if (Math.abs(kOf(a) - kOf(b)) < K_SPAN - kErr(a) - kErr(b) - EPS) continue;   // 倾斜程度相差不到 0.1（扣掉两行 k 各自的读数误差）
      const [lo, hi] = kOf(a) < kOf(b) ? [a, b] : [b, a];
      pairs++;
      const tol = 1 + spread(lo, hi), diff = hi.eta - lo.eta;
      if (diff >= tol - EPS) return { ok: true, text: `数据支持：${head}。` };
      least = Math.min(least, tol - diff);
    }
  }
  return { ok: false, text: pairs === 0
    ? `还不能判断：${head}（同一接触面、同一物重下还缺倾斜程度相差 0.1 以上的两组数据）。`
    : `还不能判断：${head}（倾斜程度大的那行机械效率没有高出容差，最接近的一组还差 ${fmtNum(least, 2)} 个百分点）。` };
}

/** 与物重无关：同一接触面、倾斜程度相差 < 0.01 + kErr₁ + kErr₂ 的一对行，物重相差 ≥ 0.9 N（至少差两个钩码），η 相差不超过 1 + e₁ + e₂ 个百分点（e 是每行自己的读数误差） */
function weightFree(even) {
  const head = '机械效率与物重无关';
  let pairs = 0, worst = 0;                              // 找到过几对；其中 η 相差最多的一对超出容差多少个百分点
  for (const g of groupBy(even, (r) => r.surfaceLabel).values()) {
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const a = g[i], b = g[j];
      if (Math.abs(kOf(a) - kOf(b)) >= K_SAME + kErr(a) + kErr(b) - EPS) continue;     // 倾斜程度不同（扣掉两行 k 各自的读数误差）
      if (Math.abs(a.G - b.G) < G_SPAN - EPS) continue;           // 物重相差不到 0.9 N
      pairs++;
      const tol = 1 + rowErr(a) + rowErr(b), diff = Math.abs(a.eta - b.eta);
      if (diff <= tol + EPS) return { ok: true, text: `数据支持：${head}。` };
      worst = Math.max(worst, diff - tol);
    }
  }
  return { ok: false, text: pairs === 0
    ? `还不能判断：${head}（同一接触面、同一倾斜程度下还缺物重相差 0.9 N 以上（至少差两个钩码）的两组数据）。`
    : `还不能判断：${head}（物重不同的两行机械效率相差 ${fmtNum(worst, 2)} 个百分点，超过容差）。` };
}

/** 结论判断：三条各自独立，ok 为三条都成立；文案三行，被排除的行数写在最后 */
export function conclude(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const even = list.filter((r) => r && r.status === '匀速' && [r.F, r.s, r.hGain, r.G, r.eta].every(Number.isFinite) && r.s > 0);
  const skipped = list.length - even.length;                        // 没计入的行：不是匀速，或数值不完整（匀速但数值坏掉的行也算在这里，不再悄悄丢掉）
  const items = [noSaving(even), steeper(even), weightFree(even)];
  const text = items.map((i) => i.text);
  if (skipped > 0) text.push(`另有 ${skipped} 组不是匀速，未计入。`);
  return { ok: items.every((i) => i.ok), text: text.join('\n') };
}
