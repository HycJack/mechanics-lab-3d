// 验证阿基米德原理 —— 物理内核（纯 JS，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-25-mechanics-lab-stage2-design.md 第 6 节
// 内部用 SI 单位（kg、s、N）；ops 里的长度以厘米给出（第一期的约定），体积用 mL（cm³），液体密度用 g/cm³。
import { quantize } from '../core/instruments.js';
import { fmtNum } from '../core/format.js';

export const LIQUIDS = Object.freeze({
  water: Object.freeze({ label: '水', rho: 1.00 }),
  brine: Object.freeze({ label: '盐水', rho: 1.10 }),
  alcohol: Object.freeze({ label: '酒精', rho: 0.80 }),
});   // g/cm³（规格 6.1）
export const OBJECTS = Object.freeze({
  al: Object.freeze({ label: '铝圆柱', mass: 0.170, r: 2.0, h: 5.0 }),     // 体积 π·2²·5 = 62.8 mL
  fe: Object.freeze({ label: '铁圆柱', mass: 0.200, r: 1.6, h: 3.15 }),    // 体积 π·1.6²·3.15 = 25.3 mL
});   // kg、cm（规格 6.1）
export const DEPTH_MAX = 6;        // 物块底部在液面下的最大深度（cm）
export const STILL_TIME = 0.4;     // 示数稳定多久才记读数（s）

const F_STEP = 0.1;                // 测力计分度（N）
const V_STEP = 2;                  // 量筒分度（mL）
const TIE_BAND = 0.03;             // 离"两格正中间"多近算压线（格）：0.1 N 的测力计是 0.003 N，2 mL 的量筒是 0.06 mL
const AIR_EPS = 0.0005;            // depth 小于它，状态就算"物块在空气中"（cm，规格 6.3 的状态表）
const POUR_MIN = 1;                // 桶里至少 1 mL 才倒得进量筒（规格 6.3）
const MATCH_EPS = 0.5;             // 小桶里的液体、已溢出体积与当前排开体积相差不超过这么多才算对应（mL，规格 6.3）
const CYL_MAX = 100;               // 量筒量程（mL，规格 6.1）：量筒里已有的 + 桶里的超过它就倒不进去
const TOL = 0.2;                   // 结论容差：|F浮 − G排| ≤ 0.2 N（规格 6.6）
const V_SPAN = 5;                  // 结论要求两组 V 至少相差 5 mL（规格 6.6）
const MIN_ROWS = 3;                // 结论至少要 3 行可记录的数据（规格 6.6）
const EPS = 1e-9;                  // 显示值是 0.1 的倍数，浮点下 0.6 − 0.4 = 0.1999…，比较时留一点余量
const RECORDABLE = '可记录';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const hasWeighed = (w) => !!w && typeof w === 'object' && isNum(w.g) && isNum(w.v);
const hasPoured = (p) => !!p && typeof p === 'object' && isNum(p.v);
const nonNeg = (v) => { const n = +v; return Number.isFinite(n) && n > 0 ? n : 0; };   // 体积：非数字、负数、非有限数都回 0
/** 对应检查（规格 6.3）：小桶里的液体、溢水杯已溢出的体积都正好是当前浸入深度排开的体积 */
const matches = (bucketVol, spilled, V) => Math.abs(bucketVol - V) <= MATCH_EPS && Math.abs(spilled - V) <= MATCH_EPS;
const bucketMatches = (s) => matches(s.ops.bucketVol, s.dyn.spilled, displaced(s));

export function createState() {
  return {
    params: { g: 10 },
    ops: { liquid: 'water', object: 'al', depth: 0, hung: false, bucketVol: 0, cylVol: 0 },   // depth：cm；bucketVol、cylVol：mL
    dyn: {
      gAir: null,                 // 空气中测得的物重读数（未测为 null）
      spilled: 0,                 // 溢水杯自上次补满以来排开的最大体积（mL）
      weighed: null,              // 小桶称重结果 { g, v }（没有为 null）
      poured: null,               // 倒入量筒时的 { v }（没有为 null）
      ctx: { liquid: 'water', object: 'al', g: 10 },   // 上一步的液体 / 物块 / g：用来发现"切换"
      lastV: 0,                   // 上一步排开的体积（mL）
      lastHung: false,            // 上一步小桶挂没挂在测力计 B 上
      still: 0,                   // 读数连续稳定的时长（s）
      fault: false,
    },
    t: 0,
  };
}

/** 把 ops 夹回合法范围、params 归一化（每次操作后调用；存档被改坏时也走这里） */
export function sanitize(s) {
  if (!(Number.isFinite(s.params.g) && s.params.g > 0)) s.params.g = 10;   // g 必须是有限正数
  const o = s.ops;
  if (!Object.hasOwn(LIQUIDS, o.liquid)) o.liquid = 'water';
  if (!Object.hasOwn(OBJECTS, o.object)) o.object = 'al';
  // 浸入深度：有限数夹回 [0, 6]（cm，连续拖动的值原样保留）；其余（NaN、±Infinity、非数字）回 0（物块在液面上）。
  // 不到 AIR_EPS 的按 0 处理：状态表把 depth < 0.0005 算作"物块在空气中"，step 也只在 depth = 0 时补满溢水杯、重测物重，两边要一致
  const depth = +o.depth;
  const d = Number.isFinite(depth) ? clamp(depth, 0, DEPTH_MAX) : 0;
  o.depth = d < AIR_EPS ? 0 : d;
  o.hung = o.hung === true;
  o.bucketVol = nonNeg(o.bucketVol);
  o.cylVol = nonNeg(o.cylVol);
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

// ───────────── 纯函数 ─────────────

/** 排开液体的体积 V = πr²·min(depth, H)（mL） */
export function displaced(s) {
  const o = s.ops, obj = OBJECTS[o.object];
  return Math.PI * obj.r * obj.r * Math.min(o.depth, obj.h);
}

/** 浮力 F浮 = ρ·g·V / 1000（N） */
export function buoyant(s) {
  return (LIQUIDS[s.ops.liquid].rho * s.params.g * displaced(s)) / 1000;
}

/**
 * 指针压线：真值正好在两格正中间（0.45 N、0.05 N、25 mL…）时，取整会在两格之间来回跳——物块被"几乎不动地"拖动时
 * 真值在正中间两侧微颤，读数就闪。离正中间不到 0.03 格的都按正中间算，读数就只取决于压线后的值（规格 4.6 的做法）。
 * 加 1e-12 只是让 (k + 0.5)·分度 ÷ 分度 不会因浮点落回 k + 0.4999…（那样就不是"四舍五入"了）。
 */
function pointer(value, step) {
  const u = value / step;
  const tie = Math.round(u - 0.5) + 0.5;
  return Math.abs(u - tie) <= TIE_BAND ? tie * step + 1e-12 : value;
}

/** 量具读数：压线处理后按分度值取整（+ 0：别把 −0 写进读数） */
const reading = (value, step, noise) => quantize(pointer(value, step), step, noise) + 0;
/** 测力计 A 的示数：空气中是物重 G = m·g，浸入后是 F′ = G − F浮 */
const readA = (s, noise) => reading(OBJECTS[s.ops.object].mass * s.params.g - buoyant(s), F_STEP, noise);
/** 测力计 B 的示数：桶里 vol mL 液体的重力 ρ·g·vol / 1000（已调零） */
const readB = (s, vol, noise) => reading((LIQUIDS[s.ops.liquid].rho * s.params.g * vol) / 1000, F_STEP, noise);

/** 测力计 A 的读数（N） */
export function scaleA(s, noise = false) {
  return readA(s, noise);
}

/** 测力计 B 的读数（N）；小桶没挂在测力计 B 下时返回 null */
export function scaleB(s, noise = false) {
  return s.ops.hung ? readB(s, s.ops.bucketVol, noise) : null;
}

// ───────────── 推进 ─────────────

/**
 * 推进 dt（调用方保证 dt ≤ 1/240 s）。
 * noise：记快照（gAir、weighed）时用的读数误差开关。运行时按两参数调用，不传时取 true——
 * 与运行时"读数误差：默认打开"一致；要让面板的开关也作用到快照上，调用方把 runtime.noise 传进来即可。
 *
 * 一步里的先后顺序（后面的规则看到的是前面规则改过的状态）：
 *   ① 上下文变化（液体 / 物块 / g 与 dyn.ctx 不同）：换液体或物块 → 小桶、量筒清空、溢水杯从头来（spilled = 0）；
 *      三种变化都让 gAir、weighed、poured 作废。g 不影响溢出，所以只换 g 时桶里、量筒里的液体和 spilled 都不动
 *      （spilled 归零会让同一份排开的液体再溢一次进桶，桶里凭空多出一倍）。
 *   ② 溢出记账：Δ = max(0, V − spilled)，小桶在杯嘴下方（没挂在测力计 B 上）时进桶；spilled = max(spilled, V)；
 *      物块提出液面（depth = 0）时 spilled = 0，溢水杯补满到杯嘴。
 *   ③ V 与上一步不同：weighed、poured 作废（它们记的是上一个浸入深度下的值）。
 *   ④ 稳定计时：V、hung、上下文都没变才累计 still，否则归零。
 *   ⑤ 稳定满 STILL_TIME 后记快照：depth = 0 记 gAir；hung 且桶里液体与浸入深度对应才记 weighed，
 *      不对应时不能称（已经记下的也作废）。倒入量筒之后桶是空的、weighed 是这一行的证据，不清。
 * 任何一步算出的数不是有限数 → 置 fault、不写任何状态。
 */
export function step(s, dt, noise = true) {
  if (!(dt > 0)) return;                                  // 步长不是正数：不动
  const o = s.ops, d = s.dyn;
  const g = s.params.g, ctx = d.ctx;
  // ① 上下文变化
  const fresh = o.liquid !== ctx.liquid || o.object !== ctx.object;
  const changed = fresh || g !== ctx.g;
  let bucketVol = fresh ? 0 : o.bucketVol, cylVol = fresh ? 0 : o.cylVol, spilled = fresh ? 0 : d.spilled;
  let gAir = changed ? null : d.gAir, weighed = changed ? null : d.weighed, poured = changed ? null : d.poured;
  // ② 溢出记账
  const V = displaced(s);
  if (!o.hung) bucketVol += Math.max(0, V - spilled);     // 小桶挂在测力计 B 上时溢出的液体不进小桶（规格 6.3 的简化）
  spilled = Math.max(spilled, V);
  if (o.depth <= 0) spilled = 0;                          // 物块提出液面：溢水杯补满
  // ③ V 变化
  const lastV = d.lastV == null ? V : d.lastV;            // 没有记过（老状态）就当没变
  const moved = changed || o.hung !== d.lastHung || V !== lastV;
  if (V !== lastV) { weighed = null; poured = null; }
  // ④ 稳定计时
  const still = moved ? 0 : d.still + dt;
  // ⑤ 示数与快照
  const fa = readA(s, noise);
  const fb = o.hung ? readB(s, bucketVol, noise) : null;
  const settled = still >= STILL_TIME;
  if (settled && o.depth <= 0) gAir = fa;
  const consistent = matches(bucketVol, spilled, V);
  if (consistent) { if (settled && fb !== null) weighed = { g: fb, v: bucketVol }; }
  else if (poured === null) weighed = null;
  const finite = [V, lastV, bucketVol, cylVol, spilled, still, fa, fb].every((x) => x === null || Number.isFinite(x))
    && (gAir == null || Number.isFinite(gAir)) && (weighed == null || hasWeighed(weighed));
  if (!finite) {
    d.fault = true;                                       // 数值保护：保持上一状态，亮出故障标志（面板据此提示）
    return;
  }
  o.bucketVol = bucketVol; o.cylVol = cylVol;
  d.spilled = spilled; d.gAir = gAir; d.weighed = weighed; d.poured = poured;
  ctx.liquid = o.liquid; ctx.object = o.object; ctx.g = g;
  d.lastV = V; d.lastHung = o.hung; d.still = still;
  s.t += dt;
}

// ───────────── 操作 ─────────────

/** 小桶挂到测力计 B 下 / 放回杯嘴下方。挂起时称重结果作废（要重新称）；两种情况都要重新等读数稳定 */
export function toggleHung(s) {
  s.ops.hung = !s.ops.hung;
  if (s.ops.hung) s.dyn.weighed = null;
  s.dyn.still = 0;
  return s;
}

/**
 * 把桶里的液体倒入量筒并放回杯嘴下方：需要已经称过重、桶里至少 1 mL、量筒装得下（量筒里已有的 + 桶里的 ≤ 100 mL）。
 * 量筒里是累加的，poured.v 是倒入后量筒的读数——量筒没倒空就接着倒，读数是几轮的总量，这一行的 V 会偏大。
 * 成功返回 true，失败什么都不改。
 */
export function pour(s) {
  const o = s.ops, d = s.dyn;
  if (!hasWeighed(d.weighed) || !(o.bucketVol >= POUR_MIN) || o.cylVol + o.bucketVol > CYL_MAX) return false;
  o.cylVol += o.bucketVol;
  d.poured = { v: o.cylVol };
  o.bucketVol = 0; o.hung = false;
  d.still = 0;
  return true;
}

/** 倒掉量筒里的液体：这一行的体积读数作废 */
export function emptyCylinder(s) {
  s.ops.cylVol = 0;
  s.dyn.poured = null;
  return s;
}

/** 倒掉小桶里的液体，小桶放回杯嘴下方（规格 6.3）。倒掉之后要把物块提出液面再重新下放，桶里才是这一轮排开的液体 */
export function emptyBucket(s) {
  s.ops.bucketVol = 0;
  s.dyn.weighed = null;
  s.ops.hung = false;
  s.dyn.still = 0;                   // 挂着的桶被放下来：读数重新稳定
  return s;
}

// ───────────── 状态 ─────────────

/** 状态：能记录时是"可记录"，否则是原因（规格 6.3 的表，按顺序取第一条） */
export function status(s) {
  const o = s.ops, d = s.dyn;
  if (o.depth < AIR_EPS) return '物块在空气中';
  if (!isNum(d.gAir)) return '还没有测物重（把物块提到液面上）';
  if (!hasWeighed(d.weighed) && !bucketMatches(s)) return '小桶里的液体与浸入深度不对应（把物块提出液面、倒掉小桶里的液体，再重新下放）';
  if (!hasWeighed(d.weighed)) return '小桶还没挂到测力计 B 称重';
  if (!hasPoured(d.poured) && o.cylVol + o.bucketVol > CYL_MAX) return '量筒装不下了（先单击量筒倒掉里面的液体）';
  if (!hasPoured(d.poured)) return '还没把桶里的液体倒入量筒';
  if (!(d.still >= STILL_TIME)) return '读数未稳定';
  return RECORDABLE;
}

/** 现在不能记录的原因；null 表示可以记录 */
export function recordGate(s) {
  const st = status(s);
  return st === RECORDABLE ? null : st;
}

// ───────────── 读数 ─────────────

/** 读数：G、G排 是记快照时按量具模型取整的读数；F′、V 按当前的误差开关取整；F浮、浸入深度是计算值，不带误差 */
export function readouts(s, noise = false) {
  const o = s.ops, d = s.dyn;
  const air = o.depth < AIR_EPS;
  const G = isNum(d.gAir) ? d.gAir : null;                              // 物重：取自 gAir
  const Fp = air && G !== null ? G : scaleA(s, noise);                  // 浸入后示数：空气中显示物重 G
  const Fb = !air && G !== null ? quantize(G - Fp, 0.01, false) + 0 : null;   // 浮力：由显示值相减；空气中或没测物重时没有意义
  const Gd = hasWeighed(d.weighed) ? d.weighed.g : null;                // 排开液体的重力：取自 weighed
  const V = hasPoured(d.poured) ? reading(d.poured.v, V_STEP, noise) : null;   // 排开液体体积：取自 poured，按量筒的 2 mL 分度读
  // 缺的测量：面板显示"—"，数值仍给 0（第一期的做法）
  const cell = (key, label, value, unit, digits) => (value === null ? { key, label, value: 0, unit, digits, text: '—' } : { key, label, value, unit, digits });
  return [
    cell('G', '物重 G', G, 'N', 1),
    { key: 'Fp', label: '浸入后示数 F′', value: Fp, unit: 'N', digits: 1 },
    cell('Fb', '浮力 F浮 = G − F′', Fb, 'N', 2),
    cell('Gd', '排开液体的重力 G排', Gd, 'N', 1),
    cell('V', '排开液体体积 V', V, 'mL', 0),
    { key: 'depthCm', label: '浸入深度', value: quantize(o.depth, 0.1, false) + 0, unit: 'cm', digits: 1 },
    { key: 'liquidLabel', label: '液体', text: LIQUIDS[o.liquid].label },
    { key: 'status', label: '状态', text: status(s) },
  ];
}

/** 一行记录：数值就是读数面板上显示的值（规格 6.5 的七列） */
export function capture(s, noise = false) {
  const r = Object.fromEntries(readouts(s, noise).map((x) => [x.key, x]));
  return {
    G: r.G.value, Fp: r.Fp.value, Fb: r.Fb.value, Gd: r.Gd.value, V: r.V.value,
    liquidLabel: r.liquidLabel.text, status: r.status.text,
  };
}

// ───────────── 结论 ─────────────

/**
 * 结论判断（规格 6.6）：只统计"可记录"的行；至少 3 行；每行 |F浮 − G排| ≤ 0.2 N；至少两个不同的 V（相差 ≥ 5 mL）。
 * 容差依据：F浮 由 G 和 F′ 两个读数相减，G排 是第三个读数，各带 ±0.05 N，最坏相差 0.15 N；留到 0.2 N。
 * 按顺序检查：行数 → 每行的差（指出第几组、相差多少）→ V 的极差。
 */
export function conclude(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const good = list.filter((r) => r && r.status === RECORDABLE && [r.G, r.Fp, r.Fb, r.Gd, r.V].every(isNum));
  const tail = list.length > good.length ? `另有 ${list.length - good.length} 组不可记录或数值不完整，未计入。` : '';
  if (good.length < MIN_ROWS) return { ok: false, text: `可记录的数据不足 ${MIN_ROWS} 组（现在只有 ${good.length} 组），还不能得出结论。${tail}` };
  for (const r of good) {
    const diff = Math.abs(r.Fb - r.Gd);
    if (diff > TOL + EPS) {
      return { ok: false, text: `第 ${list.indexOf(r) + 1} 组 F浮 = ${fmtNum(r.Fb, 2)} N，G排 = ${fmtNum(r.Gd, 1)} N，相差 ${fmtNum(diff, 2)} N，超过容差 ${fmtNum(TOL, 1)} N。${tail}` };
    }
  }
  const vs = good.map((r) => r.V);
  const span = Math.max(...vs) - Math.min(...vs);
  if (span < V_SPAN - EPS) {
    return { ok: false, text: `还缺排开液体体积不同的数据：至少要有两组 V 相差 ${V_SPAN} mL 以上（现在最大与最小只差 ${fmtNum(span, 0)} mL）。${tail}` };
  }
  return { ok: true, text: `浸在液体中的物体受到的浮力，大小等于它排开的液体所受的重力（F浮 = G排）。${tail}` };
}
