// 阿基米德原理内核（src/sim/buoyancy.js）的单测。
// 期望值按规格 6.1–6.6 的公式独立算出（ρ、m、r、h 直接取规格 6.1 的数字），不调用被测代码生成。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as buoyancy from '../src/sim/buoyancy.js';
import { quantize } from '../src/core/instruments.js';

const H = 1 / 240;                                   // 运行时固定步长（s）
const RHO = { water: 1.00, brine: 1.10, alcohol: 0.80 };                       // g/cm³（规格 6.1）
const MASS = { al: 0.170, fe: 0.200 }, RAD = { al: 2.0, fe: 1.6 }, HEI = { al: 5.0, fe: 3.15 };   // kg、cm（规格 6.1）
const LABEL = { water: '水', brine: '盐水', alcohol: '酒精' };
const STILL = 0.4;                                   // 示数稳定要多久（s）
const F_STEP = 0.1, V_STEP = 2;                      // 测力计分度（N）、量筒分度（mL）
const vol = (obj, depth) => Math.PI * RAD[obj] * RAD[obj] * Math.min(depth, HEI[obj]);   // V = πr²·min(depth, H)（mL）
const weight = (obj, g) => MASS[obj] * g;                                          // G = m·g（N）
const buoy = (obj, liquid, g, depth) => (RHO[liquid] * g * vol(obj, depth)) / 1000; // F浮 = ρ·g·V / 1000（N）
/** 规格 4.6 的做法（控制器要求对浮力实验同样处理）：真值离"两格正中间"不到 0.03 格的按正中间算 */
const onTie = (v, step) => { const u = v / step; const tie = Math.round(u - 0.5) + 0.5; return Math.abs(u - tie) <= 0.03 ? tie * step + 1e-12 : v; };
/** 量具读数：压线处理后按分度值取整（可带读数误差） */
const read = (v, step, noise) => quantize(onTie(v, step), step, noise) + 0;
const near = (got, want, tol, what = '') => assert.ok(Math.abs(got - want) <= tol, `${what}期望 ${want}，实际 ${got}（容差 ${tol}）`);
/** 称重快照 { g, v }：g 是量具读数（浮点下 0.3 可能是 0.30000000000000004），v 是称重时桶里的体积 */
const assertWeighed = (w, g, v, what = '') => {
  assert.ok(w && typeof w === 'object', `${what}没有称重快照`);
  near(w.g, g, 1e-9, `${what}g: `);
  assert.equal(w.v, v, `${what}v: `);
};
const noBadNumber = (o) => !JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? '__BAD__' : v)).includes('__BAD__');
const STATUS = {
  air: '物块在空气中', noG: '还没有测物重（把物块提到液面上）',
  mismatch: '小桶里的液体与浸入深度不对应（把物块提出液面、倒掉小桶里的液体，再重新下放）',
  noWeigh: '小桶还没挂到测力计 B 称重',
  full: '量筒装不下了（先单击量筒倒掉里面的液体）',
  noPour: '还没把桶里的液体倒入量筒', unsettled: '读数未稳定', ok: '可记录',
};

/** 造一个状态：ops / params 与默认值合并后过 sanitize */
const make = (ops = {}, params = {}) => {
  const s = buoyancy.createState();
  Object.assign(s.params, params);
  Object.assign(s.ops, ops);
  buoyancy.sanitize(s);
  return s;
};
/** 推进 seconds 秒（固定步长） */
const run = (s, seconds, noise = false) => { for (let i = 0; i < Math.round(seconds / H); i++) buoyancy.step(s, H, noise); return s; };
/** 只走一步 */
const once = (s, noise = false) => buoyancy.step(s, H, noise);
const val = (s, key, noise = false) => buoyancy.readouts(s, noise).find((r) => r.key === key).value;
const txt = (s, key, noise = false) => buoyancy.readouts(s, noise).find((r) => r.key === key).text;
/** 物块提到液面上（小桶在杯嘴下方，溢水杯补满），再浸到 depth：小桶接住溢出的液体 */
const spill = (s, depth, noise = false) => { s.ops.depth = 0; run(s, STILL + 0.05, noise); s.ops.depth = depth; run(s, STILL + 0.05, noise); return s; };
/** 学生做一遍：倒掉量筒 → 测物重 → 浸到 depth → 小桶挂上称重 → 倒入量筒 → 等读数稳定（规格 6.3：每记完一组先把量筒倒掉） */
const measure = (s, depth, noise = false) => {
  buoyancy.emptyCylinder(s);
  spill(s, depth, noise);
  buoyancy.toggleHung(s); run(s, STILL + 0.05, noise);
  assert.equal(buoyancy.pour(s), true, `深度 ${depth}：没能倒入量筒`);
  run(s, STILL + 0.05, noise);
  assert.equal(buoyancy.status(s), STATUS.ok, `深度 ${depth}：走完流程后不是可记录`);
  return s;
};
/** 一行的期望值（显示值）：G、F′、G排 各按 0.1 N 读，V 按 2 mL 读，F浮 = G − F′ 由显示值相减 */
const expectRow = (obj, liquid, g, depth, noise) => {
  const G = read(weight(obj, g), F_STEP, noise);
  const Fp = read(weight(obj, g) - buoy(obj, liquid, g, depth), F_STEP, noise);
  return {
    G, Fp, Fb: quantize(G - Fp, 0.01, false) + 0,
    Gd: read(buoy(obj, liquid, g, depth), F_STEP, noise), V: read(vol(obj, depth), V_STEP, noise),
    liquidLabel: LABEL[liquid], status: STATUS.ok,
  };
};
const DEPTHS = { al: [5, 2.5, 1.25], fe: [3.15, 1.6, 0.8] };   // 浸没、浸一半左右、只浸四分之一
const mkRow = (Fb, Gd, V, status = STATUS.ok, liquidLabel = '水') => ({ G: 1.7, Fp: 1.1, Fb, Gd, V, liquidLabel, status });
const lines = (c) => c.text.split('\n');

test('常量与初始状态', () => {
  assert.deepEqual(buoyancy.LIQUIDS, { water: { label: '水', rho: 1.00 }, brine: { label: '盐水', rho: 1.10 }, alcohol: { label: '酒精', rho: 0.80 } });
  assert.deepEqual(buoyancy.OBJECTS, { al: { label: '铝圆柱', mass: 0.170, r: 2.0, h: 5.0 }, fe: { label: '铁圆柱', mass: 0.200, r: 1.6, h: 3.15 } });
  assert.equal(buoyancy.DEPTH_MAX, 6);
  assert.equal(buoyancy.STILL_TIME, 0.4);
  const s = buoyancy.createState();
  assert.deepEqual(s.params, { g: 10 });
  assert.deepEqual(s.ops, { liquid: 'water', object: 'al', depth: 0, hung: false, bucketVol: 0, cylVol: 0 });
  assert.deepEqual(s.dyn, {
    gAir: null, spilled: 0, weighed: null, poured: null,
    ctx: { liquid: 'water', object: 'al', g: 10 }, lastV: 0, lastHung: false, still: 0, fault: false,
  });
  assert.equal(s.t, 0);
  assert.equal(buoyancy.status(s), STATUS.air);
  assert.equal(buoyancy.recordGate(s), STATUS.air);
  s.ops.hung = true; s.dyn.ctx.liquid = 'brine';             // 两个状态互不共享
  const fresh = buoyancy.createState();
  assert.equal(fresh.ops.hung, false);
  assert.equal(fresh.dyn.ctx.liquid, 'water');
});

test('纯函数：displaced = πr²·min(depth, H)，buoyant = ρ·g·V / 1000（两种物块 × 三种液体 × g = 10 / 9.8）', () => {
  for (const obj of ['al', 'fe']) for (const liquid of Object.keys(RHO)) for (const g of [10, 9.8]) {
    for (const depth of [0, 0.4, 1.25, 2.5, 3.15, 5, 6]) {
      const s = make({ object: obj, liquid, depth }, { g });
      const tag = `${obj} ${liquid} g=${g} depth=${depth}`;
      near(buoyancy.displaced(s), vol(obj, depth), 1e-9, `${tag} V: `);
      near(buoyancy.buoyant(s), buoy(obj, liquid, g, depth), 1e-12, `${tag} F浮: `);
    }
  }
  near(buoyancy.displaced(make({ object: 'al', depth: 5 })), 62.83185307179586, 1e-9);      // π·2²·5
  near(buoyancy.displaced(make({ object: 'al', depth: 2.5 })), 31.41592653589793, 1e-9);    // π·2²·2.5
  near(buoyancy.displaced(make({ object: 'fe', depth: 3.15 })), 25.333803158548093, 1e-9);  // π·1.6²·3.15
  near(buoyancy.displaced(make({ object: 'fe', depth: 6 })), 25.333803158548093, 1e-9);    // 超过物块高度：按物块高度算
  near(buoyancy.buoyant(make({ object: 'al', liquid: 'water', depth: 5 })), 0.6283185307179586, 1e-12);   // 规格：F浮 = 0.628 N
  near(buoyancy.buoyant(make({ object: 'al', liquid: 'brine', depth: 5 })), 0.6911503837897545, 1e-12);
  near(buoyancy.buoyant(make({ object: 'al', liquid: 'alcohol', depth: 5 })), 0.5026548245743669, 1e-12);
  near(buoyancy.buoyant(make({ object: 'fe', liquid: 'water', depth: 6 })), 0.2533380315854809, 1e-12);
  near(buoyancy.buoyant(make({ object: 'al', liquid: 'water', depth: 5 }, { g: 9.8 })), 0.6157521601035996, 1e-12);
  assert.equal(buoyancy.displaced(make({ depth: 0 })), 0);
  assert.equal(buoyancy.buoyant(make({ depth: 0 })), 0);
});

test('纯函数：scaleA = G − F浮 的读数（空气中读 G），scaleB = ρ·g·bucketVol / 1000 的读数（没挂小桶为 null）', () => {
  for (const obj of ['al', 'fe']) for (const liquid of Object.keys(RHO)) for (const g of [10, 9.8]) for (const noise of [false, true]) {
    const tag = `${obj} ${liquid} g=${g} noise=${noise}`;
    const air = make({ object: obj, liquid, depth: 0 }, { g });
    assert.equal(buoyancy.scaleA(air, noise), read(weight(obj, g), F_STEP, noise), `${tag} 空气中`);
    for (const depth of [0.4, 1.25, 2.5, HEI[obj], 6]) {
      const s = make({ object: obj, liquid, depth }, { g });
      assert.equal(buoyancy.scaleA(s, noise), read(weight(obj, g) - buoy(obj, liquid, g, depth), F_STEP, noise), `${tag} depth=${depth}`);
    }
    assert.equal(buoyancy.scaleB(make({ object: obj, liquid }, { g }), noise), null, `${tag} 小桶没挂`);
    assert.equal(buoyancy.scaleB(make({ object: obj, liquid, hung: true }, { g }), noise), 0, `${tag} 空桶挂上（已调零）`);
    for (const v of [5, 31.41592653589793, 62.83185307179586]) {
      const s = make({ object: obj, liquid, hung: true, bucketVol: v }, { g });
      assert.equal(buoyancy.scaleB(s, noise), read((RHO[liquid] * g * v) / 1000, F_STEP, noise), `${tag} 桶里 ${v} mL`);
    }
  }
  near(buoyancy.scaleA(make({ object: 'al', liquid: 'water', depth: 5 })), 1.1, 1e-9);   // 1.7 − 0.628 = 1.072 N
  near(buoyancy.scaleA(make({ object: 'fe', liquid: 'water', depth: 6 })), 1.7, 1e-9);    // 2.0 − 0.253 = 1.747 N
});

test('铝圆柱在水中浸没（g = 10）：F浮 = 0.628 N，F′ = G − F浮，小桶里 62.8 mL', () => {
  for (const noise of [false, true]) {
    const s = make({}, { g: 10 });
    run(s, STILL + 0.1, noise);                                // 物块在空气中：读物重
    assert.equal(s.dyn.gAir, read(1.7, F_STEP, noise));
    s.ops.depth = 5; run(s, STILL + 0.1, noise);               // 浸没
    near(buoyancy.displaced(s), 62.83185307179586, 1e-9, 'V: ');
    near(buoyancy.buoyant(s), 0.6283185307179586, 1e-9, 'F浮: ');
    near(s.ops.bucketVol, 62.83185307179586, 1e-9, '小桶: ');
    near(s.dyn.spilled, 62.83185307179586, 1e-9, 'spilled: ');
    assert.equal(s.ops.cylVol, 0);
    assert.equal(buoyancy.scaleA(s, noise), read(1.7 - 0.6283185307179586, F_STEP, noise));
    near(val(s, 'G', noise), 1.7, 1e-9);
    near(val(s, 'Fp', noise), 1.1, 1e-9);                      // 1.072 N → 1.1 N
    near(val(s, 'Fb', noise), 0.6, 1e-9);                      // 1.7 − 1.1
    assert.equal(val(s, 'depthCm', noise), 5);
    assert.equal(txt(s, 'liquidLabel'), '水');
    assert.equal(buoyancy.status(s), STATUS.noWeigh);
  }
  near(buoyancy.scaleA(make({ object: 'al', liquid: 'water', depth: 5 })), 1.1, 1e-9);
  near(buoyancy.scaleB(make({ liquid: 'water', hung: true, bucketVol: 62.83185307179586 })), 0.6, 1e-9);   // G排 = 0.628 N
});

test('浸一半：桶里 31.4 mL；提出液面：桶里的液体不变，spilled 归零；再浸入：再溢一份', () => {
  const s = make({}, { g: 10 });
  s.ops.depth = 2.5; run(s, STILL + 0.1);
  near(s.ops.bucketVol, 31.41592653589793, 1e-9, '浸一半小桶: ');
  near(s.dyn.spilled, 31.41592653589793, 1e-9, 'spilled: ');
  near(buoyancy.scaleA(s), 1.4, 1e-9);                        // 1.7 − 0.314 = 1.386 N
  s.ops.depth = 1.25; run(s, STILL + 0.1);                     // 往上提一点：不会把液体吸回去
  near(s.ops.bucketVol, 31.41592653589793, 1e-9, '提起后小桶: ');
  near(s.dyn.spilled, 31.41592653589793, 1e-9, '提起后 spilled: ');
  s.ops.depth = 0; run(s, STILL + 0.1);                        // 提出液面：溢水杯补满
  near(s.ops.bucketVol, 31.41592653589793, 1e-9, '提出后小桶: ');
  assert.equal(s.dyn.spilled, 0);
  s.ops.depth = 2.5; run(s, STILL + 0.1);                      // 再浸一半：又溢 31.4 mL
  near(s.ops.bucketVol, 62.83185307179586, 1e-9, '再浸入小桶: ');
  near(s.dyn.spilled, 31.41592653589793, 1e-9, '再浸入 spilled: ');
  // 铁圆柱
  const f = make({ object: 'fe' }, { g: 10 });
  f.ops.depth = 1.6; run(f, STILL + 0.1);
  near(f.ops.bucketVol, Math.PI * 1.6 * 1.6 * 1.6, 1e-9, '铁圆柱小桶: ');
  f.ops.depth = 0; run(f, STILL + 0.1);
  assert.equal(f.dyn.spilled, 0);
  near(f.ops.bucketVol, Math.PI * 1.6 * 1.6 * 1.6, 1e-9, '铁圆柱提出后小桶: ');
});

test('小桶挂在测力计 B 上时再下放物块：桶里不增加（溢出的液体留在杯里，液面高过杯嘴）', () => {
  const s = make({}, { g: 10 });
  run(s, STILL + 0.1);                                          // 先在空气中把物重测了
  s.ops.depth = 2.5; run(s, STILL + 0.1);                      // 再浸一半：桶里 31.4 mL
  const v0 = s.ops.bucketVol;
  buoyancy.toggleHung(s); run(s, STILL + 0.1);                 // 挂上称重
  assert.equal(s.ops.hung, true);
  assertWeighed(s.dyn.weighed, 0.3, v0, '挂着称重: ');         // 0.314 N → 0.3 N
  s.ops.depth = 5; run(s, STILL + 0.1);                        // 挂着再下放到浸没
  near(s.ops.bucketVol, v0, 1e-12, '挂着下放后小桶: ');
  near(s.dyn.spilled, 62.83185307179586, 1e-9, 'spilled: ');
  assert.equal(s.dyn.weighed, null);                           // 桶里没变，但与浸入深度不对应了：不能称
  assert.equal(buoyancy.status(s), STATUS.mismatch);
  buoyancy.toggleHung(s); run(s, STILL + 0.1);                 // 放回杯嘴下方：杯里多出的那份不会再流出来
  assert.equal(s.ops.hung, false);
  near(s.ops.bucketVol, v0, 1e-12, '放回后小桶: ');
  assert.equal(s.dyn.weighed, null);
  assert.equal(buoyancy.status(s), STATUS.mismatch);
  // 空桶先挂上，再下放物块：桶里始终是 0
  const e = make({}, { g: 10 });
  buoyancy.toggleHung(e); run(e, STILL + 0.1);
  assert.deepEqual(e.dyn.weighed, { g: 0, v: 0 });             // 物块在空气中、空桶：对应
  e.ops.depth = 6; run(e, STILL + 0.1);
  assert.equal(e.ops.bucketVol, 0);
  near(e.dyn.spilled, 62.83185307179586, 1e-9, '空桶挂着 spilled: ');
  assert.equal(e.dyn.weighed, null);
  assert.equal(buoyancy.status(e), STATUS.mismatch);
});

test('状态机：七条原因各有文本（按顺序取第一条）；走完测物重 → 浸入 → 称小桶 → 倒入量筒后为 可记录', () => {
  const s = make({}, { g: 10 });
  assert.equal(buoyancy.status(s), STATUS.air);                 // 1. 物块在空气中
  s.ops.depth = 2.5; run(s, 0.1);                              // 没等读数稳定就浸下去：没测到物重（小桶接住 31.4 mL）
  assert.equal(s.dyn.gAir, null);
  assert.equal(buoyancy.status(s), STATUS.noG);                // 2. 还没有测物重
  s.ops.depth = 0; run(s, STILL + 0.1);                        // 提到液面上：溢水杯补满
  near(s.dyn.gAir, 1.7, 1e-9);
  assert.equal(buoyancy.status(s), STATUS.air);
  s.ops.depth = 2.5; run(s, STILL + 0.1);                      // 又浸下去：上一轮的液体还在桶里
  near(s.ops.bucketVol, 62.83185307179586, 1e-9);
  assert.equal(buoyancy.status(s), STATUS.mismatch);           // 3. 小桶里的液体与浸入深度不对应
  assert.equal(buoyancy.recordGate(s), STATUS.mismatch);
  buoyancy.emptyBucket(s);                                     // 倒掉小桶，提出液面再重新下放
  s.ops.depth = 0; run(s, STILL + 0.1);
  s.ops.depth = 2.5; run(s, STILL + 0.1);
  near(s.ops.bucketVol, 31.41592653589793, 1e-9);
  assert.equal(buoyancy.status(s), STATUS.noWeigh);            // 4. 小桶还没称重
  buoyancy.toggleHung(s); run(s, 0.2);
  assert.equal(s.dyn.weighed, null);
  assert.equal(buoyancy.status(s), STATUS.noWeigh);
  run(s, STILL);                                               // 挂上后等读数稳定
  assertWeighed(s.dyn.weighed, 0.3, s.ops.bucketVol, '挂上 0.6 s 后: ');   // 31.4 mL 的水：0.314 N → 0.3 N
  assert.equal(buoyancy.status(s), STATUS.noPour);             // 5. 还没倒入量筒
  assert.equal(buoyancy.recordGate(s), STATUS.noPour);
  assert.equal(buoyancy.pour(s), true);
  assert.deepEqual(s.dyn.poured, { v: 31.41592653589793 });
  assert.equal(buoyancy.status(s), STATUS.unsettled);          // 6. 读数未稳定
  run(s, 0.2);
  assert.equal(buoyancy.status(s), STATUS.unsettled);
  run(s, STILL);
  assert.equal(buoyancy.status(s), STATUS.ok);
  assert.equal(buoyancy.recordGate(s), null);
  assert.equal(txt(s, 'status'), STATUS.ok);
  // 稳定时长的边界：0.39 s 未稳定，0.4 s 稳定
  s.dyn.still = 0.39; assert.equal(buoyancy.status(s), STATUS.unsettled);
  s.dyn.still = STILL; assert.equal(buoyancy.status(s), STATUS.ok);
  s.dyn.still = 1.2; assert.equal(buoyancy.status(s), STATUS.ok);
  // 顺序：前面的原因先报。物块在液面上时不管别的有没有都报"物块在空气中"
  s.ops.depth = 0.0004;                                        // 规格 6.3：depth < 0.0005 算在空气中
  assert.equal(buoyancy.status(s), STATUS.air);
  s.ops.depth = 0.0005; once(s);
  assert.notEqual(buoyancy.status(s), STATUS.air);
  // 物重 → 不对应 → 称重 → 倒入 → 稳定：缺哪一样先报哪一样（桶里液体与浸入深度对应时）
  const t = spill(make({}, { g: 10 }), 2.5);
  t.dyn.still = STILL;
  assert.equal(buoyancy.status(t), STATUS.noWeigh);
  t.dyn.gAir = null; assert.equal(buoyancy.status(t), STATUS.noG);
  t.dyn.gAir = 1.7; t.dyn.weighed = { g: 0.3, v: 31.41592653589793 }; t.dyn.poured = null;
  assert.equal(buoyancy.status(t), STATUS.noPour);
  t.dyn.poured = { v: 31.41592653589793 };
  assert.equal(buoyancy.status(t), STATUS.ok);
  t.dyn.weighed = null; t.dyn.poured = null; t.ops.bucketVol += 5;       // 桶里多出 5 mL：不对应
  assert.equal(buoyancy.status(t), STATUS.mismatch);
  t.ops.bucketVol -= 5; t.dyn.still = 0;
  assert.equal(buoyancy.status(t), STATUS.noWeigh);
  // 每一条原因 recordGate 都原样返回
  for (const [set, want] of [
    [(x) => { x.ops.depth = 0; }, STATUS.air],
    [(x) => { x.ops.depth = 2.5; x.dyn.gAir = null; }, STATUS.noG],
    [(x) => { x.dyn.gAir = 1.7; x.ops.bucketVol += 5; }, STATUS.mismatch],
    [(x) => { x.ops.bucketVol -= 5; }, STATUS.noWeigh],
    [(x) => { x.dyn.weighed = { g: 0.3, v: 31.4 }; x.dyn.poured = null; }, STATUS.noPour],
    [(x) => { x.ops.cylVol = 80; }, STATUS.full],                // 量筒里 80 mL + 桶里 31.4 mL
    [(x) => { x.ops.cylVol = 0; }, STATUS.noPour],
    [(x) => { x.dyn.poured = { v: 31.4 }; x.dyn.still = 0; }, STATUS.unsettled],
    [(x) => { x.dyn.still = STILL; }, null],
  ]) {
    set(t);
    assert.equal(buoyancy.recordGate(t), want);
  }
});

test('对应检查：桶里的液体与浸入深度不对应的三种来历都不能称重，状态写明原因；emptyBucket 之后提出液面再下放可以称', () => {
  // (a) 物块提出液面后又下放，上一轮的液体还在桶里
  const a = make({}, { g: 10 });
  spill(a, 2.5);                                               // 桶里 31.4 mL
  a.ops.depth = 0; run(a, STILL + 0.1);                        // 提出液面：溢水杯补满
  a.ops.depth = 1.25; run(a, STILL + 0.1);                     // 又下放：桶里 47.1 mL，而当前只排开 15.7 mL
  near(a.ops.bucketVol, vol('al', 2.5) + vol('al', 1.25), 1e-9, '(a) 小桶: ');
  near(a.dyn.spilled, vol('al', 1.25), 1e-9, '(a) spilled: ');
  buoyancy.toggleHung(a); run(a, STILL + 0.1);                 // 挂上、等读数稳定：不能称
  assert.equal(a.ops.hung, true);
  assert.equal(a.dyn.weighed, null);
  assert.equal(buoyancy.status(a), STATUS.mismatch);
  assert.equal(buoyancy.recordGate(a), STATUS.mismatch);
  assert.equal(buoyancy.pour(a), false);                       // 也就倒不进量筒
  assert.equal(txt(a, 'Gd'), '—');
  assert.equal(a.ops.cylVol, 0);
  // 倒掉小桶 → 提出液面 → 重新下放：可以称
  assert.equal(buoyancy.emptyBucket(a), a);
  assert.equal(a.ops.bucketVol, 0); assert.equal(a.dyn.weighed, null); assert.equal(a.ops.hung, false);
  assert.equal(buoyancy.status(a), STATUS.mismatch);           // 物块还浸着：溢水杯已经溢过，桶是空的
  a.ops.depth = 0; run(a, STILL + 0.1);
  a.ops.depth = 1.25; run(a, STILL + 0.1);
  near(a.ops.bucketVol, vol('al', 1.25), 1e-9, '(a) 重做后小桶: ');
  buoyancy.toggleHung(a); run(a, STILL + 0.1);
  assertWeighed(a.dyn.weighed, read(buoy('al', 'water', 10, 1.25), F_STEP, false), vol('al', 1.25), '(a) 倒掉重做后: ');
  assert.equal(buoyancy.status(a), STATUS.noPour);
  assert.equal(buoyancy.pour(a), true);
  run(a, STILL + 0.1);
  assert.equal(buoyancy.status(a), STATUS.ok);
  assert.deepEqual(buoyancy.capture(a), expectRow('al', 'water', 10, 1.25, false));
  // (b) 小桶挂在测力计 B 上时继续下放物块：溢出的液体不进桶
  const b = make({}, { g: 10 });
  spill(b, 2.5);
  buoyancy.toggleHung(b); run(b, STILL + 0.1);
  assertWeighed(b.dyn.weighed, 0.3, vol('al', 2.5), '(b) 挂着称重: ');
  b.ops.depth = 5; run(b, STILL + 0.1);                        // 桶里还是 31.4 mL，物块排开 62.8 mL
  near(b.ops.bucketVol, vol('al', 2.5), 1e-12, '(b) 小桶: ');
  near(b.dyn.spilled, vol('al', 5), 1e-9, '(b) spilled: ');
  assert.equal(b.dyn.weighed, null);                           // 已经称过的也作废
  assert.equal(buoyancy.status(b), STATUS.mismatch);
  assert.equal(buoyancy.pour(b), false);
  const e = make({}, { g: 10 });                              // 空桶挂着下放
  buoyancy.toggleHung(e); run(e, STILL + 0.1);
  assert.deepEqual(e.dyn.weighed, { g: 0, v: 0 });
  e.ops.depth = 6; run(e, STILL + 0.1);
  assert.equal(e.ops.bucketVol, 0);
  assert.equal(e.dyn.weighed, null);
  assert.equal(buoyancy.status(e), STATUS.mismatch);
  // (c) 浸没后往上提：桶里比当前深度排开的多
  const c = make({}, { g: 10 });
  spill(c, 5);                                                 // 桶里 62.8 mL
  c.ops.depth = 2.5; run(c, STILL + 0.1);                      // 往上提到一半
  near(c.ops.bucketVol, vol('al', 5), 1e-9, '(c) 小桶: ');
  buoyancy.toggleHung(c); run(c, STILL + 0.1);
  assert.equal(c.dyn.weighed, null);
  assert.equal(buoyancy.status(c), STATUS.mismatch);
  assert.equal(buoyancy.pour(c), false);
  c.ops.depth = 5; run(c, STILL + 0.1);                        // 提回浸没深度：又对应了（溢水杯没有再溢，桶里还是那一份）
  assertWeighed(c.dyn.weighed, 0.6, vol('al', 5), '(c) 提回浸没: ');
  assert.equal(buoyancy.status(c), STATUS.noPour);
  // (d) 记完一行之后不对空桶做倒掉：这一行照旧可记录；真去倒掉（规格 6.3 的规则是无条件的）就作废
  const d = measure(make({}, { g: 10 }), 2.5);
  buoyancy.emptyBucket(d);
  assert.equal(d.dyn.weighed, null);
  assert.deepEqual(d.dyn.poured, { v: vol('al', 2.5) });
  assert.equal(d.ops.cylVol, vol('al', 2.5));
  assert.equal(buoyancy.status(d), STATUS.mismatch);
});

test('对应检查的容差：桶里液体、已溢出体积与当前排开体积相差都不超过 0.5 mL 才算对应', () => {
  const V = vol('al', 2.5);
  const probe = (bucket, spilled) => {                         // 先挂上（桶里的液体不会变），再把桶和溢水杯摆成指定的样子
    const s = make({ depth: 2.5 }, { g: 10 });
    buoyancy.toggleHung(s);
    s.ops.bucketVol = bucket; s.dyn.spilled = spilled;
    run(s, STILL + 0.1);
    return s;
  };
  assert.ok(probe(V, V).dyn.weighed !== null);                 // 正好
  assert.ok(probe(V + 0.49, V).dyn.weighed !== null);          // 桶里多 0.49 mL：对应
  assert.ok(probe(V - 0.49, V).dyn.weighed !== null);          // 桶里少 0.49 mL：对应
  assert.equal(probe(V + 0.51, V).dyn.weighed, null);          // 多 0.51 mL：不对应
  assert.equal(probe(V - 0.51, V).dyn.weighed, null);          // 少 0.51 mL：不对应
  assert.ok(probe(V, V + 0.49).dyn.weighed !== null);          // 溢水杯多溢 0.49 mL：对应
  assert.equal(probe(V, V + 0.51).dyn.weighed, null);          // 多溢 0.51 mL：不对应
  // 正好 0.5 mL：对应（V = 0 时算术是精确的）
  const air = make({}, { g: 10 });
  buoyancy.toggleHung(air);
  air.ops.bucketVol = 0.5;
  run(air, STILL + 0.1);
  assert.deepEqual(air.dyn.weighed, { g: 0, v: 0.5 });
  air.ops.bucketVol = 0.5000001; run(air, STILL + 0.1);
  assert.equal(air.dyn.weighed, null);
  assert.equal(buoyancy.status(air), STATUS.air);
});

test('量筒装不下：cylVol + bucketVol 超过 100 mL 时不能倒入，状态写明原因；倒掉量筒后可以倒', () => {
  const s = make({}, { g: 10 });
  measure(s, 5);                                               // 浸没一轮：量筒里 62.8 mL
  near(s.ops.cylVol, 62.83185307179586, 1e-9, '第一轮量筒: ');
  spill(s, 5);                                                 // 提出液面再浸没：桶里又是 62.8 mL
  buoyancy.toggleHung(s); run(s, STILL + 0.1);                 // 称重
  assertWeighed(s.dyn.weighed, 0.6, 62.83185307179586, '第二轮: ');
  assert.equal(buoyancy.status(s), STATUS.full);               // 62.8 + 62.8 = 125.7 mL > 100 mL
  assert.equal(buoyancy.recordGate(s), STATUS.full);
  assert.equal(txt(s, 'status'), STATUS.full);
  const before = JSON.stringify(s);
  assert.equal(buoyancy.pour(s), false);                       // 倒不进去
  assert.equal(JSON.stringify(s), before);                     // 状态一点不变
  buoyancy.emptyCylinder(s);                                   // 单击量筒倒掉
  assert.equal(s.ops.cylVol, 0);
  assert.equal(s.dyn.poured, null);
  assert.equal(s.dyn.weighed !== null, true);
  assert.equal(buoyancy.status(s), STATUS.noPour);
  assert.equal(buoyancy.pour(s), true);
  near(s.ops.cylVol, 62.83185307179586, 1e-9, '倒掉后再倒: ');
  assert.equal(s.ops.bucketVol, 0);
  run(s, STILL + 0.1);
  assert.equal(buoyancy.status(s), STATUS.ok);
  assert.deepEqual(buoyancy.capture(s), expectRow('al', 'water', 10, 5, false));
  // 阈值：状态与 pour 用同一个条件（量筒里已有的 + 桶里的超过 100 mL）
  const B = vol('al', 5);
  const probe = (cyl) => {
    const t = make({}, { g: 10 });
    spill(t, 5);
    buoyancy.toggleHung(t); run(t, STILL + 0.1);
    t.ops.cylVol = cyl;
    return t;
  };
  for (const cyl of [0, 30, 37, 37.1, 37.2, 40, 60]) {
    const t = probe(cyl), sum = cyl + B;
    assert.equal(buoyancy.status(t), sum > 100 ? STATUS.full : STATUS.noPour, `量筒 ${cyl} mL（合计 ${sum}）`);
    assert.equal(buoyancy.pour(t), !(sum > 100), `量筒 ${cyl} mL（合计 ${sum}）`);
  }
  // 连做三轮都不倒量筒：第三轮装不下（62.8 + 31.4 + 15.7 = 109.9 mL）
  const three = make({}, { g: 10 });
  measure(three, 5);
  spill(three, 2.5); buoyancy.toggleHung(three); run(three, STILL + 0.1);
  assert.equal(buoyancy.pour(three), true);                    // 62.8 + 31.4 = 94.2 mL
  near(three.ops.cylVol, vol('al', 5) + vol('al', 2.5), 1e-9, '第二轮后量筒: ');
  spill(three, 1.25); buoyancy.toggleHung(three); run(three, STILL + 0.1);
  assert.equal(buoyancy.status(three), STATUS.full);
  assert.equal(buoyancy.pour(three), false);
  near(three.ops.cylVol, vol('al', 5) + vol('al', 2.5), 1e-9, '第三轮倒不进去: ');
  buoyancy.emptyCylinder(three);
  assert.equal(buoyancy.status(three), STATUS.noPour);
  assert.equal(buoyancy.pour(three), true);
  // 顺序：还没称重时先报"小桶还没挂到测力计 B 称重"，称过了才轮到"量筒装不下了"
  const loose = make({}, { g: 10 });
  spill(loose, 5);
  loose.ops.cylVol = 62.83185307179586;
  assert.equal(buoyancy.status(loose), STATUS.noWeigh);
  assert.equal(buoyancy.pour(loose), false);
});

test('倒入量筒是累加的：量筒没倒空就接着倒，量筒读数是两轮的总量，poured.v 就是这个读数', () => {
  const s = make({}, { g: 10 });
  measure(s, 2.5);                                             // 第一轮：量筒 31.4 mL
  near(s.ops.cylVol, vol('al', 2.5), 1e-9, '第一轮量筒: ');
  assert.deepEqual(s.dyn.poured, { v: vol('al', 2.5) });
  spill(s, 1.25);                                              // 提出液面再下放：桶里 15.7 mL
  buoyancy.toggleHung(s); run(s, STILL + 0.1);
  assertWeighed(s.dyn.weighed, 0.2, vol('al', 1.25), '第二轮: ');
  assert.equal(buoyancy.status(s), STATUS.noPour);             // 31.4 + 15.7 = 47.1 mL：装得下
  assert.equal(buoyancy.pour(s), true);
  near(s.ops.cylVol, vol('al', 2.5) + vol('al', 1.25), 1e-9, '两轮后量筒: ');
  assert.deepEqual(s.dyn.poured, { v: s.ops.cylVol });         // 这一行的 V 是量筒的读数
  assert.equal(s.ops.bucketVol, 0);
  assert.equal(s.ops.hung, false);
  run(s, STILL + 0.1);
  assert.equal(buoyancy.status(s), STATUS.ok);
  const row = buoyancy.capture(s);
  assert.equal(row.V, 48);                                     // 47.1 mL 按 2 mL 读：这一行的 V 偏大（规格 6.3 的提醒）
  assert.equal(val(s, 'V'), 48);
  assert.deepEqual({ ...row, V: 16 }, expectRow('al', 'water', 10, 1.25, false));   // 别的列与只倒一轮时一样
  buoyancy.emptyCylinder(s);                                   // 倒掉量筒：这一行的体积读数作废
  assert.equal(s.ops.cylVol, 0);
  assert.equal(s.dyn.poured, null);
  assert.equal(buoyancy.status(s), STATUS.noPour);
  // 量筒里已有 30 mL、桶里 20 mL：倒入后是 50 mL，不是 20 mL
  const t = make({ depth: 20 / (Math.PI * 4) }, { g: 10 });    // 物块排开 20 mL
  buoyancy.toggleHung(t);                                      // 先挂上：桶里的液体不会变
  t.ops.bucketVol = 20; t.ops.cylVol = 30;
  run(t, STILL + 0.1);
  assertWeighed(t.dyn.weighed, 0.2, 20, '30 + 20: ');
  assert.equal(buoyancy.pour(t), true);
  assert.equal(t.ops.cylVol, 50);
  assert.deepEqual(t.dyn.poured, { v: 50 });
  assert.equal(t.ops.bucketVol, 0);
});

test('作废：倒入量筒后再改深度 → weighed / poured 清空，不能记录（深度没变则不清）', () => {
  const s = make({}, { g: 10 });
  measure(s, 5);
  const weighed = s.dyn.weighed, poured = s.dyn.poured;
  assert.deepEqual(poured, { v: 62.83185307179586 });
  s.ops.depth = 5; once(s);                                    // 深度没变：什么都不清
  assert.deepEqual(s.dyn.weighed, weighed);                    // 快照每步重记一次：值不变
  assert.equal(s.dyn.poured, poured);
  assert.equal(buoyancy.status(s), STATUS.ok);
  s.ops.depth = 4; once(s);                                    // 改深度：V 变了
  assert.equal(s.dyn.weighed, null);
  assert.equal(s.dyn.poured, null);
  assert.equal(buoyancy.status(s), STATUS.mismatch);           // 桶是空的、量筒里是浸没时的那一份：与当前深度不对应
  assert.equal(buoyancy.recordGate(s), STATUS.mismatch);
  assert.equal(s.ops.cylVol, 62.83185307179586);               // 量筒里的液体还在，只是这一行不能记了
  s.ops.depth = 5; run(s, STILL + 0.1);                        // 回到浸没：桶里还是空的（溢水杯没有再溢），要提出来、倒掉量筒再重做
  assert.equal(s.ops.bucketVol, 0);
  assert.equal(buoyancy.status(s), STATUS.mismatch);
  assert.equal(buoyancy.pour(s), false);
  // 物重不受影响
  near(s.dyn.gAir, 1.7, 1e-9);
});

test('作废：换液体 → 小桶和量筒清空、三个快照清空、spilled 归零；新的溢出流进空桶', () => {
  const s = make({}, { g: 10 });
  measure(s, 2.5);                                             // 量筒里 31.4 mL
  assert.ok(s.ops.cylVol > 31 && s.ops.bucketVol === 0);
  s.ops.depth = 0; run(s, STILL + 0.1); s.ops.depth = 1.25; run(s, STILL + 0.1);   // 桶里再接 15.7 mL
  near(s.ops.bucketVol, 15.707963267948966, 1e-9);
  assert.ok(s.dyn.gAir !== null);
  s.ops.liquid = 'brine'; once(s);
  near(s.ops.bucketVol, 15.707963267948966, 1e-9, '换液体后小桶: ');   // 清空后接住新液体的溢出
  assert.equal(s.ops.cylVol, 0);
  near(s.dyn.spilled, 15.707963267948966, 1e-9, 'spilled: ');
  assert.equal(s.dyn.gAir, null);
  assert.equal(s.dyn.weighed, null);
  assert.equal(s.dyn.poured, null);
  assert.deepEqual(s.dyn.ctx, { liquid: 'brine', object: 'al', g: 10 });
  assert.equal(s.dyn.still, 0);
  assert.equal(buoyancy.status(s), STATUS.noG);                 // 物块还浸着：得提到液面上重测物重
  s.ops.liquid = 'brine'; run(s, STILL + 0.1);                  // 液体没变：不再清
  assert.equal(buoyancy.status(s), STATUS.noG);
  s.ops.depth = 0; run(s, STILL + 0.1);
  near(s.dyn.gAir, 1.7, 1e-9);
  s.ops.liquid = 'alcohol'; once(s);                           // 物块在空气中换液体：同样作废（读数要重新稳定）
  assert.equal(s.dyn.gAir, null);
  assert.equal(s.ops.bucketVol, 0);
  run(s, STILL + 0.1);                                         // 稳定后自动重测物重
  near(s.dyn.gAir, 1.7, 1e-9);
});

test('作废：换物块 → 小桶和量筒清空、三个快照清空、spilled 归零；新物块排开的液体流进空桶', () => {
  const s = make({}, { g: 10 });
  measure(s, 2.5);
  s.ops.depth = 0; run(s, STILL + 0.1); s.ops.depth = 1.25; run(s, STILL + 0.1);
  near(s.ops.bucketVol, 15.707963267948966, 1e-9);
  s.ops.object = 'fe'; once(s);
  near(s.ops.bucketVol, vol('fe', 1.25), 1e-9, '换物块后小桶: ');        // π·1.6²·1.25 = 10.05 mL
  assert.equal(s.ops.cylVol, 0);
  near(s.dyn.spilled, vol('fe', 1.25), 1e-9, 'spilled: ');
  assert.equal(s.dyn.gAir, null);
  assert.equal(s.dyn.weighed, null);
  assert.equal(s.dyn.poured, null);
  assert.deepEqual(s.dyn.ctx, { liquid: 'water', object: 'fe', g: 10 });
  assert.equal(buoyancy.status(s), STATUS.noG);
});

test('作废：换 g → 三个快照清空；桶里、量筒里的液体和 spilled 不动（不重复溢出），重新称重后可记录', () => {
  const s = make({}, { g: 10 });
  measure(s, 2.5);                                             // 量筒里 31.4 mL
  s.ops.depth = 0; run(s, STILL + 0.1); s.ops.depth = 1.25; run(s, STILL + 0.1);   // 桶里 15.7 mL
  const bucket = s.ops.bucketVol, cyl = s.ops.cylVol, spilled = s.dyn.spilled;
  s.params.g = 9.8; once(s);
  assert.equal(s.ops.bucketVol, bucket, '换 g 后小桶里的液体不能变');
  assert.equal(s.ops.cylVol, cyl);
  assert.equal(s.dyn.spilled, spilled);
  assert.equal(s.dyn.gAir, null);
  assert.equal(s.dyn.weighed, null);
  assert.equal(s.dyn.poured, null);
  assert.deepEqual(s.dyn.ctx, { liquid: 'water', object: 'al', g: 9.8 });
  assert.equal(buoyancy.status(s), STATUS.noG);
  // 小桶挂在测力计 B 上时换 g：桶里同样不变；提出来重测物重、再浸回去（挂着，溢出的液体不进桶），重新称重后可记录
  const h = make({}, { g: 10 });
  spill(h, 5);
  buoyancy.toggleHung(h); run(h, STILL + 0.1);
  const hv = h.ops.bucketVol;
  h.params.g = 9.8; once(h);
  assert.equal(h.ops.bucketVol, hv);
  near(h.dyn.spilled, 62.83185307179586, 1e-9);
  assert.equal(h.dyn.weighed, null);
  assert.equal(h.dyn.gAir, null);
  h.ops.depth = 0; run(h, STILL + 0.1);                        // 物重 1.666 N → 1.7 N
  assert.equal(h.dyn.gAir, read(0.17 * 9.8, F_STEP, false));
  h.ops.depth = 5; run(h, STILL + 0.1);                        // 溢水杯补满后再浸没：溢出的液体留在杯里
  assert.equal(h.ops.bucketVol, hv);
  assertWeighed(h.dyn.weighed, read(buoy('al', 'water', 9.8, 5), F_STEP, false), hv, '换 g 后重新称重: ');   // 0.6157 N → 0.6 N
  assert.equal(buoyancy.pour(h), true);
  run(h, STILL + 0.1);
  assert.equal(buoyancy.status(h), STATUS.ok);
  assert.deepEqual(buoyancy.capture(h), expectRow('al', 'water', 9.8, 5, false));   // F′ = 1.0502 N → 1.1 N，F浮 = 0.6 N
});

test('倒空量筒：cylVol = 0，poured 清空，weighed 保留；桶是空的所以倒不回去', () => {
  const s = make({}, { g: 10 });
  measure(s, 2.5);
  const weighed = s.dyn.weighed;
  buoyancy.emptyCylinder(s);
  assert.equal(s.ops.cylVol, 0);
  assert.equal(s.dyn.poured, null);
  assert.equal(s.dyn.weighed, weighed);
  assert.equal(buoyancy.status(s), STATUS.noPour);
  assert.equal(buoyancy.pour(s), false);
  assert.equal(buoyancy.status(s), STATUS.noPour);
  // 量筒里有液体但没倒入过（倒空不影响别的）
  const t = make({}, { g: 10 });
  t.ops.cylVol = 40;
  buoyancy.emptyCylinder(t);
  assert.equal(t.ops.cylVol, 0);
  assert.equal(t.dyn.poured, null);
});

test('toggleHung / pour：挂起时清空 weighed（要重新称）；没称过或桶里不到 1 mL 时不能倒，状态不变', () => {
  const s = make({}, { g: 10 });
  buoyancy.toggleHung(s);
  assert.equal(s.ops.hung, true);
  assert.equal(s.dyn.weighed, null);
  run(s, STILL + 0.1);
  assert.deepEqual(s.dyn.weighed, { g: 0, v: 0 });             // 空桶：读数 0
  buoyancy.toggleHung(s);                                       // 放回去：称重结果留着
  assert.equal(s.ops.hung, false);
  assert.deepEqual(s.dyn.weighed, { g: 0, v: 0 });
  buoyancy.toggleHung(s);                                       // 再挂上：重新称
  assert.equal(s.dyn.weighed, null);
  // 没称过就倒：不行
  const a = make({ depth: 2.5, bucketVol: 20 }, { g: 10 });
  const snapA = JSON.stringify(a);
  assert.equal(buoyancy.pour(a), false);
  assert.equal(JSON.stringify(a), snapA);
  // 称过了但桶里不到 1 mL：不行
  const b = make({ depth: 0.05, bucketVol: 0.6 }, { g: 10 });
  buoyancy.toggleHung(b); run(b, STILL + 0.1);
  assert.deepEqual(b.dyn.weighed, { g: 0, v: 0.6 });
  const snapB = JSON.stringify(b);
  assert.equal(buoyancy.pour(b), false);
  assert.equal(JSON.stringify(b), snapB);
  assert.equal(b.ops.hung, true);
  // 桶里 1 mL 出头（正好是这一深度排开的）：可以。桶里 1 mL 但物块在空气中（不对应）：不能称，也就不能倒
  const c = make({}, { g: 10 });
  spill(c, 0.08);                                               // 排开 π·4·0.08 = 1.005 mL
  buoyancy.toggleHung(c); run(c, STILL + 0.1);
  assert.equal(buoyancy.pour(c), true);
  assert.deepEqual(c.dyn.poured, { v: vol('al', 0.08) });
  assert.equal(c.ops.cylVol, vol('al', 0.08));
  assert.equal(c.ops.bucketVol, 0);
  assert.equal(c.ops.hung, false);
  assert.equal(c.dyn.weighed.g, 0);                             // 0.01 N → 0.0 N
  const lone = make({ bucketVol: 1 }, { g: 10 });
  buoyancy.toggleHung(lone); run(lone, STILL + 0.1);
  assert.equal(lone.dyn.weighed, null);
  assert.equal(buoyancy.pour(lone), false);
  // 称重后再挂 / 放都不影响倒入
  const d = make({}, { g: 10 });
  spill(d, 2.5);
  buoyancy.toggleHung(d); run(d, STILL + 0.1);
  assert.equal(buoyancy.pour(d), true);
  assert.equal(d.ops.hung, false);
  assert.deepEqual(d.dyn.poured, { v: 31.41592653589793 });
  assert.equal(d.ops.cylVol, 31.41592653589793);
  assert.equal(d.ops.bucketVol, 0);
});

test('一步之内的先后顺序：上下文作废 → 溢出记账 → V 变化作废 → 稳定计时 → 记快照', () => {
  // (a) 换物块 + 小桶挂着 + 物块浸没：先清空（桶、量筒、快照、spilled），再按新物块记账；本步不稳定，不记快照
  const a = make({}, { g: 10 });
  spill(a, 2.5);
  buoyancy.toggleHung(a); run(a, STILL + 0.1);
  a.ops.cylVol = 12;
  assert.ok(a.dyn.weighed !== null);
  a.ops.object = 'fe'; once(a);
  assert.equal(a.ops.bucketVol, 0);
  assert.equal(a.ops.cylVol, 0);
  near(a.dyn.spilled, vol('fe', 2.5), 1e-9, 'spilled: ');
  assert.equal(a.dyn.gAir, null);
  assert.equal(a.dyn.weighed, null);
  assert.equal(a.dyn.poured, null);
  assert.equal(a.dyn.still, 0);
  assert.deepEqual(a.dyn.ctx, { liquid: 'water', object: 'fe', g: 10 });
  run(a, STILL + 0.1);                                          // 稳定后也不能称：桶是空的，物块排开 20.1 mL
  assert.equal(a.dyn.weighed, null);
  assert.equal(buoyancy.status(a), STATUS.noG);                 // 没测物重排在"不对应"前面
  a.dyn.gAir = 1.7;
  assert.equal(buoyancy.status(a), STATUS.mismatch);
  // (b) 改深度 + 小桶挂着 + 已称重：同一歩里清空，不会在这一步重新记
  const b = make({}, { g: 10 });
  spill(b, 2.5);
  buoyancy.toggleHung(b); run(b, STILL + 0.1);
  const bucket = b.ops.bucketVol;
  b.ops.depth = 5; once(b);
  assert.equal(b.dyn.weighed, null);
  assert.equal(b.dyn.poured, null);
  assert.equal(b.dyn.still, 0);
  assert.equal(b.ops.bucketVol, bucket);
  near(b.dyn.spilled, 62.83185307179586, 1e-9);
  run(b, STILL + 0.1);
  assert.equal(b.dyn.weighed, null);                           // 稳定后也不能称：桶里 31.4 mL，物块排开 62.8 mL
  assert.equal(buoyancy.status(b), STATUS.mismatch);
  // (c) 物块提出液面：spilled 归零、桶不变、V 变化清空 weighed / poured；物重留着
  const c = make({}, { g: 10 });
  measure(c, 2.5);
  c.ops.depth = 0; once(c);
  assert.equal(c.dyn.spilled, 0);
  near(c.ops.bucketVol, 0, 1e-12);
  assert.equal(c.dyn.weighed, null);
  assert.equal(c.dyn.poured, null);
  near(c.dyn.gAir, 1.7, 1e-9);                                    // 物重留着（V 变化不作废物重）
  assert.equal(c.dyn.still, 0);
  assert.equal(buoyancy.status(c), STATUS.air);
  // (d) 换液体 + 小桶在杯嘴下方 + 物块浸没：同一歩里新的溢出流进刚清空的桶
  const d = make({}, { g: 10 });
  spill(d, 1.25);
  d.ops.cylVol = 31.4;
  d.ops.liquid = 'alcohol'; once(d);
  near(d.ops.bucketVol, vol('al', 1.25), 1e-9, '小桶: ');
  assert.equal(d.ops.cylVol, 0);
  near(d.dyn.spilled, vol('al', 1.25), 1e-9);
  // (e) 挂上 / 放下小桶的那一步重新计时：不会一挂上就记
  const e = make({}, { g: 10 });
  spill(e, 2.5);
  buoyancy.toggleHung(e); once(e);
  assert.equal(e.dyn.weighed, null);
  assert.equal(e.dyn.still, 0);
  run(e, STILL + 0.1);
  assertWeighed(e.dyn.weighed, 0.3, 31.41592653589793, '(e) 挂上 0.5 s 后: ');
  buoyancy.toggleHung(e); once(e);                              // 放回：也要重新稳定
  assert.equal(e.dyn.still, 0);
});

test('readouts：key 顺序 G, Fp, Fb, Gd, V, depthCm, liquidLabel, status；单位与位数；缺的测量显示"—"、数值给 0', () => {
  const s = make({ depth: 2.5 }, { g: 10 });
  const list = buoyancy.readouts(s);
  assert.deepEqual(list.map((r) => r.key), ['G', 'Fp', 'Fb', 'Gd', 'V', 'depthCm', 'liquidLabel', 'status']);
  assert.deepEqual(list.map((r) => [r.label, r.unit, r.digits]), [
    ['物重 G', 'N', 1], ['浸入后示数 F′', 'N', 1], ['浮力 F浮 = G − F′', 'N', 2], ['排开液体的重力 G排', 'N', 1],
    ['排开液体体积 V', 'mL', 0], ['浸入深度', 'cm', 1], ['液体', undefined, undefined], ['状态', undefined, undefined],
  ]);
  const by = Object.fromEntries(list.map((r) => [r.key, r]));
  // 什么都没测：G、Fb、Gd、V 显示"—"；F′ 是测力计 A 的实时读数（浸到 2.5 cm：1.386 N → 1.4 N）
  assert.equal(by.G.value, 0); assert.equal(by.G.text, '—');
  assert.equal(by.Fb.value, 0); assert.equal(by.Fb.text, '—');
  assert.equal(by.Gd.value, 0); assert.equal(by.Gd.text, '—');
  assert.equal(by.V.value, 0); assert.equal(by.V.text, '—');
  near(by.Fp.value, 1.4, 1e-9); assert.equal(by.Fp.text, undefined);
  assert.equal(by.depthCm.value, 2.5);
  assert.equal(by.liquidLabel.text, '水'); assert.equal(by.status.text, STATUS.noG);
  assert.equal(by.status.value, undefined);
  // 物块在空气中：F′ 显示物重 G，F浮 显示"—"
  const air = make({}, { g: 10 });
  run(air, STILL + 0.1);
  const ab = Object.fromEntries(buoyancy.readouts(air).map((r) => [r.key, r]));
  near(ab.G.value, 1.7, 1e-9); assert.equal(ab.G.text, undefined);
  assert.equal(ab.Fp.value, ab.G.value);
  assert.equal(ab.Fb.value, 0); assert.equal(ab.Fb.text, '—');
  assert.equal(ab.depthCm.value, 0);
  // 走完流程：五个数都是显示值，F浮 = G − F′
  const done = measure(make({}, { g: 10 }), 2.5);
  const db = Object.fromEntries(buoyancy.readouts(done).map((r) => [r.key, r]));
  near(db.G.value, 1.7, 1e-9); near(db.Fp.value, 1.4, 1e-9); near(db.Fb.value, 0.3, 1e-9);
  near(db.Gd.value, 0.3, 1e-9); assert.equal(db.V.value, 32);
  for (const k of ['G', 'Fp', 'Fb', 'Gd', 'V']) assert.equal(db[k].text, undefined, k);
  assert.equal(db.Fb.value, quantize(db.G.value - db.Fp.value, 0.01, false));
  assert.equal(db.G.value, done.dyn.gAir);                      // G 取自 gAir
  assert.equal(db.Gd.value, done.dyn.weighed.g);                // G排 取自 weighed
  assert.equal(db.V.value, quantize(done.dyn.poured.v, 2, false));   // V 取自 poured，按 2 mL 读
  // 只称了桶、没倒入量筒：G、Gd 有数，V 还是"—"
  const hung = make({}, { g: 10 });
  spill(hung, 2.5);
  buoyancy.toggleHung(hung); run(hung, STILL + 0.1);
  const hb = Object.fromEntries(buoyancy.readouts(hung).map((r) => [r.key, r]));
  near(hb.G.value, 1.7, 1e-9); near(hb.Gd.value, 0.3, 1e-9); assert.equal(hb.Gd.text, undefined);
  assert.equal(hb.V.value, 0); assert.equal(hb.V.text, '—');
  near(hb.Fb.value, 0.3, 1e-9);
  // 浸入深度的显示：按 0.1 cm 取整
  assert.equal(val(make({ depth: 2.5371 }), 'depthCm'), 2.5);
  assert.equal(val(make({ depth: 2.56 }), 'depthCm'), 2.6);
  assert.equal(val(make({ depth: 6 }), 'depthCm'), 6);
});

test('读数误差：打开时 G、F′、G排 的显示值落在真值 ±0.1 N 内、V 落在 ±2 mL 内；F浮、浸入深度不带误差', () => {
  for (const obj of ['al', 'fe']) for (const liquid of Object.keys(RHO)) for (const g of [10, 9.8]) {
    for (const depth of [0.4, 1.25, 2.5, HEI[obj]]) {
      const s = measure(make({ object: obj, liquid }, { g }), depth);
      const tag = `${obj} ${liquid} g=${g} depth=${depth}`;
      const truth = { G: weight(obj, g), Fp: weight(obj, g) - buoy(obj, liquid, g, depth), Gd: buoy(obj, liquid, g, depth), V: vol(obj, depth) };
      for (const noise of [false, true]) {
        const got = { G: val(s, 'G', noise), Fp: val(s, 'Fp', noise), Gd: val(s, 'Gd', noise), V: val(s, 'V', noise) };
        const tol = noise ? 1 : 0.5;                            // 量具模型：先加最多半格噪声再取整，读数最多偏一格
        near(got.G, truth.G, tol * F_STEP + 0.003 + 1e-9, `${tag} noise=${noise} G: `);
        near(got.Fp, truth.Fp, tol * F_STEP + 0.003 + 1e-9, `${tag} noise=${noise} F′: `);
        near(got.Gd, truth.Gd, tol * F_STEP + 0.003 + 1e-9, `${tag} noise=${noise} G排: `);
        near(got.V, truth.V, tol * V_STEP + 0.06 + 1e-9, `${tag} noise=${noise} V: `);
        // 同一状态再读一次：不变
        assert.equal(val(s, 'G', noise), got.G); assert.equal(val(s, 'Fp', noise), got.Fp);
        assert.equal(val(s, 'Gd', noise), got.Gd); assert.equal(val(s, 'V', noise), got.V);
      }
      // 浸入深度、液体、状态：带不带误差都一样（F浮 本身不带误差，但由带误差的 F′ 算出来，下面按各自的显示值核对）
      const clean = buoyancy.readouts(s, false), noisy = buoyancy.readouts(s, true);
      for (const key of ['depthCm', 'liquidLabel', 'status']) assert.deepEqual(noisy.find((r) => r.key === key), clean.find((r) => r.key === key), `${tag} ${key}`);
      for (const noise of [false, true]) assert.equal(val(s, 'Fb', noise), quantize(val(s, 'G', noise) - val(s, 'Fp', noise), 0.01, false), `${tag} noise=${noise} F浮`);
    }
  }
});

test('capture：一行 = 表格要用的七个键，数值就是读数面板上显示的值', () => {
  for (const g of [10, 9.8]) for (const noise of [false, true]) {
    const s = measure(make({}, { g }), 2.5, noise);
    const row = buoyancy.capture(s, noise);
    assert.deepEqual(Object.keys(row), ['G', 'Fp', 'Fb', 'Gd', 'V', 'liquidLabel', 'status']);
    assert.deepEqual(row, expectRow('al', 'water', g, 2.5, noise));
    assert.ok(noBadNumber(row));
  }
  // 还没做完时也能取一行：缺的列是 0（面板显示"—"），状态写原因
  const early = buoyancy.capture(make({ depth: 2.5 }));
  assert.deepEqual(Object.keys(early), ['G', 'Fp', 'Fb', 'Gd', 'V', 'liquidLabel', 'status']);
  assert.equal(early.G, 0); assert.equal(early.Gd, 0); assert.equal(early.V, 0);
  assert.equal(early.status, STATUS.noG);
  assert.ok(noBadNumber(early));
});

test('指针压线：真值离"两格正中间"不到带宽（0.003 N / 0.06 mL）时读数只取决于压线后的值——量不变时一步不跳', () => {
  // 铝圆柱、水、g = 9.8、浸没：F′ = 1.666 − 0.61575 = 1.05025 N，离 1.05 N 只有 0.00025 N
  near(weight('al', 9.8) - buoy('al', 'water', 9.8, 5), 1.05, 0.003, '铝/水/g=9.8 浸没的 F′: ');
  for (const noise of [false, true]) {
    const want = read(weight('al', 9.8) - buoy('al', 'water', 9.8, 5), F_STEP, noise);
    for (const depth of [4.98, 5, 5.3, 6]) {                   // 4.98 cm 时 F′ = 1.0527 N，仍在带宽里
      const s = make({ depth }, { g: 9.8 });
      let seen = null;
      for (let i = 0; i < 2 / H; i++) {
        buoyancy.step(s, H, noise);
        const now = buoyancy.scaleA(s, noise);
        if (seen === null) seen = now;
        assert.equal(now, seen, `铝/水/g=9.8 depth=${depth}：第 ${i} 步 F′ 读数变了（${seen} → ${now}）`);
      }
      assert.equal(seen, want, `铝/水/g=9.8 depth=${depth} noise=${noise}`);
      assert.equal(val(s, 'Fp', noise), want);
    }
  }
  // 铁圆柱、水、g = 9.8：depth = 0.13 cm 时 F′ = 1.9498 N，在 1.95 N 下方 0.0002 N；0.12 cm 时在 1.95 N 上方 0.0005 N。
  // 压线带宽内按"正中间"算 → 两个深度读同一个数（不压线的话 0.13 cm 读 1.9、0.12 cm 读 2.0）
  for (const depth of [0.12, 0.125, 0.13]) {
    const F = weight('fe', 9.8) - buoy('fe', 'water', 9.8, depth);
    near(F, 1.95, 0.003, `铁/水/g=9.8 depth=${depth} 的 F′: `);
    for (const noise of [false, true]) {
      const s = make({ object: 'fe', depth }, { g: 9.8 });
      run(s, 1, noise);
      assert.equal(buoyancy.scaleA(s, noise), read(F, F_STEP, noise), `depth=${depth} noise=${noise}`);
    }
  }
  assert.equal(read(1.9498, F_STEP, false), 2);
  // 量筒：V 离奇数毫升不到 0.06 mL 时按正中间算。铁圆柱 depth = 3.102 / 3.115 cm → V = 24.95 / 25.05 mL
  for (const depth of [3.102, 3.108, 3.115]) {
    near(vol('fe', depth), 25, 0.06, `铁圆柱 depth=${depth} 的 V: `);
    for (const noise of [false, true]) {
      const s = measure(make({ object: 'fe' }, { g: 10 }), depth, noise);
      assert.equal(val(s, 'V', noise), read(25, V_STEP, noise), `depth=${depth} noise=${noise}`);
    }
  }
  // 测力计 B：铝圆柱 depth = 0.38 / 0.41 cm → G排 = 0.0477 / 0.0515 N，离 0.05 N 都不到 0.003 N
  for (const depth of [0.38, 0.3979, 0.41]) {
    near(buoy('al', 'water', 10, depth), 0.05, 0.003, `铝圆柱 depth=${depth} 的 G排: `);
    for (const noise of [false, true]) {
      const s = make({ depth }, { g: 10 });
      spill(s, depth, noise);
      buoyancy.toggleHung(s); run(s, STILL + 0.1, noise);
      assert.equal(s.dyn.weighed.g, read(0.05, F_STEP, noise), `depth=${depth} noise=${noise}`);
    }
  }
  // 规格里的两个代表值：62.8 mL 与 31.4 mL。物块不动时量筒读数一步不变
  for (const depth of [5, 2.5]) {
    for (const noise of [false, true]) {
      const s = make({ depth }, { g: 10 });
      spill(s, depth, noise);
      buoyancy.toggleHung(s); run(s, STILL + 0.1, noise);
      buoyancy.pour(s);
      const want = read(vol('al', depth), V_STEP, noise);
      let seen = null;
      for (let i = 0; i < 2 / H; i++) {
        buoyancy.step(s, H, noise);
        const now = val(s, 'V', noise);
        if (seen === null) seen = now;
        assert.equal(now, seen, `V = ${vol('al', depth)} mL：第 ${i} 步读数变了（${seen} → ${now}）`);
      }
      assert.equal(seen, want);
    }
  }
  assert.equal(read(vol('al', 5), V_STEP, false), 62);          // 62.83 mL → 62 mL
  assert.equal(read(vol('al', 2.5), V_STEP, false), 32);        // 31.42 mL → 32 mL
});

test('sanitize：depth 夹回 [0, 6]（不取整）；越界夹回、非法值回 0；液体 / 物块非法回默认；桶与量筒的体积非负', () => {
  assert.equal(make({ depth: 9 }).ops.depth, 6);
  assert.equal(make({ depth: -1 }).ops.depth, 0);
  assert.equal(make({ depth: 0 }).ops.depth, 0);
  assert.equal(make({ depth: 6 }).ops.depth, 6);
  assert.equal(make({ depth: 2.5371 }).ops.depth, 2.5371);      // 连续拖动的深度：原样保留
  assert.equal(make({ depth: 0.0003 }).ops.depth, 0);          // 极小的深度按 0 处理（与状态表的"物块在空气中"一致）
  assert.equal(make({ depth: 0.00049 }).ops.depth, 0);
  assert.equal(make({ depth: 0.0005 }).ops.depth, 0.0005);      // 正好 0.0005 不算
  assert.equal(make({ depth: -0.0003 }).ops.depth, 0);
  assert.equal(make({ depth: '2.5' }).ops.depth, 2.5);
  assert.equal(make({ depth: NaN }).ops.depth, 0);
  assert.equal(make({ depth: Infinity }).ops.depth, 0);
  assert.equal(make({ depth: -Infinity }).ops.depth, 0);
  assert.equal(make({ depth: undefined }).ops.depth, 0);
  assert.equal(make({ depth: 'abc' }).ops.depth, 0);
  assert.equal(make({ depth: {} }).ops.depth, 0);
  assert.equal(make({ depth: null }).ops.depth, 0);
  for (const liquid of ['water', 'brine', 'alcohol']) assert.equal(make({ liquid }).ops.liquid, liquid);
  for (const bad of ['oil', 'glass', null, undefined, 0, {}, [], 'toString']) assert.equal(make({ liquid: bad }).ops.liquid, 'water', String(bad));
  for (const object of ['al', 'fe']) assert.equal(make({ object }).ops.object, object);
  for (const bad of ['cu', 'wood', null, undefined, 0, {}, [], 'constructor']) assert.equal(make({ object: bad }).ops.object, 'al', String(bad));
  assert.equal(make({ hung: true }).ops.hung, true);
  for (const bad of ['yes', 1, 0, null, undefined, {}]) assert.equal(make({ hung: bad }).ops.hung, false, String(bad));
  assert.equal(make({ bucketVol: 31.4 }).ops.bucketVol, 31.4);
  assert.equal(make({ bucketVol: -5 }).ops.bucketVol, 0);
  assert.equal(make({ bucketVol: '12' }).ops.bucketVol, 12);
  assert.equal(make({ bucketVol: NaN }).ops.bucketVol, 0);
  assert.equal(make({ bucketVol: Infinity }).ops.bucketVol, 0);
  assert.equal(make({ cylVol: 62.8 }).ops.cylVol, 62.8);
  assert.equal(make({ cylVol: -1 }).ops.cylVol, 0);
  assert.equal(make({ cylVol: 'abc' }).ops.cylVol, 0);
  assert.equal(make({ cylVol: Infinity }).ops.cylVol, 0);
});

test('sanitize：字段缺失 / 类型不对也不抛错、不写 NaN', () => {
  const s = buoyancy.createState();
  s.ops = { liquid: 'x', object: null, depth: 'x', hung: 'x', bucketVol: {}, cylVol: [] };
  assert.doesNotThrow(() => buoyancy.sanitize(s));
  assert.deepEqual(s.ops, { liquid: 'water', object: 'al', depth: 0, hung: false, bucketVol: 0, cylVol: 0 });
  for (const bad of [undefined, null, 'x', NaN, Infinity, -Infinity, {}, [], true, 0]) {
    for (const key of ['liquid', 'object', 'depth', 'hung', 'bucketVol', 'cylVol']) {
      const t = buoyancy.createState();
      t.ops[key] = bad;
      assert.doesNotThrow(() => buoyancy.sanitize(t), `${key} = ${String(bad)}`);
      assert.ok(noBadNumber(t), `${key} = ${String(bad)} 写进了非有限数`);
      assert.ok(t.ops.depth >= 0 && t.ops.depth <= 6, `${key} = ${String(bad)}：depth = ${t.ops.depth}`);
      assert.ok(t.ops.bucketVol >= 0 && t.ops.cylVol >= 0, `${key} = ${String(bad)}`);
      assert.ok(Object.hasOwn(buoyancy.LIQUIDS, t.ops.liquid) && Object.hasOwn(buoyancy.OBJECTS, t.ops.object), `${key} = ${String(bad)}`);
      assert.equal(typeof t.ops.hung, 'boolean', `${key} = ${String(bad)}`);
    }
    const t = buoyancy.createState();
    delete t.ops.depth;                                          // 存档里没有这个字段
    assert.doesNotThrow(() => buoyancy.sanitize(t), `缺 depth（${String(bad)}）`);
    assert.equal(t.ops.depth, 0);
  }
  const u = buoyancy.createState();
  u.ops = {};                                                    // 存档里只剩一个空 ops
  assert.doesNotThrow(() => buoyancy.sanitize(u));
  assert.deepEqual(u.ops, { liquid: 'water', object: 'al', depth: 0, hung: false, bucketVol: 0, cylVol: 0 });
});

test('sanitize：非法的 g 退回默认 10', () => {
  for (const bad of ['x', null, undefined, NaN, Infinity, -Infinity, -5, 0, {}]) {
    const s = make({}, { g: bad });
    assert.equal(s.params.g, 10, String(bad));
  }
  assert.equal(make({}, { g: 9.8 }).params.g, 9.8);
});

test('reset：器材恢复原状，参数保留', () => {
  const s = make({ liquid: 'brine', object: 'fe', depth: 3, hung: true, bucketVol: 20, cylVol: 40 }, { g: 9.8 });
  run(s, 1);
  buoyancy.reset(s);
  assert.deepEqual(s.ops, buoyancy.createState().ops);
  assert.deepEqual(s.dyn, buoyancy.createState().dyn);
  assert.equal(s.t, 0);
  assert.equal(s.params.g, 9.8);
  assert.equal(buoyancy.status(s), STATUS.air);
  run(s, STILL + 0.1);                                          // 参数保留：物重按 9.8 读
  assert.equal(s.dyn.gAir, read(0.17 * 9.8, F_STEP, false));
  s.dyn.ctx.liquid = 'alcohol';                                  // 新状态的 ctx 与别的状态不共享
  assert.equal(buoyancy.createState().dyn.ctx.liquid, 'water');
});

test('数值保护：结果不是有限数时置 fault、不写任何状态', () => {
  const snap = (s) => JSON.stringify({ ops: s.ops, dyn: { ...s.dyn, fault: false }, t: s.t });
  const prep = (hung) => {                                       // 一个"读数已稳定、马上要记快照"的状态
    const s = make({ depth: 2.5, hung }, { g: 10 });
    run(s, STILL + 0.1);
    return s;
  };
  for (const [what, breakIt] of [
    ['重力加速度', (s) => { s.params.g = NaN; }],
    ['浸入深度', (s) => { s.ops.depth = NaN; }],
    ['小桶里的液体', (s) => { s.ops.bucketVol = NaN; }],
    ['量筒里的液体', (s) => { s.ops.cylVol = NaN; }],
    ['已溢出的体积', (s) => { s.dyn.spilled = NaN; }],
    ['上次排开的体积', (s) => { s.dyn.lastV = NaN; }],
  ]) {
    for (const hung of [false, true]) {
      const s = prep(hung);
      breakIt(s);
      const before = snap(s);
      assert.doesNotThrow(() => buoyancy.step(s, H), `${what}（hung=${hung}）`);
      assert.equal(s.dyn.fault, true, `${what}（hung=${hung}）`);
      assert.equal(snap(s), before, `${what}（hung=${hung}）：状态被改写了`);
      buoyancy.sanitize(s);
      assert.equal(s.dyn.fault, true, `${what}：sanitize 不清除故障标志`);
      buoyancy.reset(s);
      assert.equal(s.dyn.fault, false, `${what}：重置后复位`);
    }
  }
  const ok = make({ depth: 2.5 });
  run(ok, 1);
  assert.equal(ok.dyn.fault, false);                             // 正常推进不置位
  assert.equal(buoyancy.createState().dyn.fault, false);
});

test('step：dt 不是正数时不推进，也不产生 NaN', () => {
  for (const dt of [0, -H, NaN, undefined, -Infinity]) {
    const s = make({ depth: 2.5 }, { g: 10 });
    run(s, 0.5);
    const before = JSON.stringify(s);
    assert.doesNotThrow(() => buoyancy.step(s, dt));
    assert.equal(JSON.stringify(s), before);
    assert.equal(s.dyn.fault, false);
  }
});

test('结论：三组不同深度 → F浮 = G排（铝圆柱 / 水；g = 10 / 9.8；读数误差开 / 关）', () => {
  for (const g of [10, 9.8]) for (const noise of [false, true]) {
    const s = make({}, { g });
    const rows = DEPTHS.al.map((d) => buoyancy.capture(measure(s, d, noise), noise));
    const tag = `g=${g} noise=${noise}`;
    assert.equal(rows.length, 3, tag);
    rows.forEach((r, i) => assert.deepEqual(r, expectRow('al', 'water', g, DEPTHS.al[i], noise), tag));
    assert.ok(rows.every((r) => r.status === STATUS.ok), tag);
    assert.ok(rows.every((r) => Math.abs(r.Fb - r.Gd) <= 0.2), `${tag}：${rows.map((r) => Math.abs(r.Fb - r.Gd))}`);
    assert.ok(Math.max(...rows.map((r) => r.V)) - Math.min(...rows.map((r) => r.V)) >= 5, tag);
    const c = buoyancy.conclude(rows);
    assert.equal(c.ok, true, `${tag}\n${c.text}`);
    assert.equal(c.text, '浸在液体中的物体受到的浮力，大小等于它排开的液体所受的重力（F浮 = G排）。');
    assert.equal(lines(c).length, 1, tag);
  }
});

test('结论：两种物块 × 三种液体 × g = 10 / 9.8 × 读数误差开 / 关，标准流程的三组都成立', () => {
  for (const obj of ['al', 'fe']) for (const liquid of Object.keys(RHO)) for (const g of [10, 9.8]) for (const noise of [false, true]) {
    const tag = `${obj} ${liquid} g=${g} noise=${noise}`;
    const s = make({ object: obj, liquid }, { g });
    const rows = DEPTHS[obj].map((d) => buoyancy.capture(measure(s, d, noise), noise));
    rows.forEach((r, i) => assert.deepEqual(r, expectRow(obj, liquid, g, DEPTHS[obj][i], noise), tag));
    assert.ok(rows.every((r) => Math.abs(r.Fb - r.Gd) <= 0.2), `${tag}：${rows.map((r) => [r.Fb, r.Gd])}`);
    const c = buoyancy.conclude(rows);
    assert.equal(c.ok, true, `${tag}\n${c.text}`);
  }
});

test('结论：缺数据时说明缺什么；数据相悖时指出第几组、相差多少；边界按规格 6.6 的"≥ / ≤"', () => {
  // 至少 3 行
  assert.equal(buoyancy.conclude([]).ok, false);
  assert.match(buoyancy.conclude([]).text, /不足 3 组/);
  assert.equal(buoyancy.conclude([mkRow(0.6, 0.6, 62), mkRow(0.3, 0.3, 32)]).ok, false);
  assert.match(buoyancy.conclude([mkRow(0.6, 0.6, 62), mkRow(0.3, 0.3, 32)]).text, /不足 3 组.*只有 2 组/);
  assert.equal(buoyancy.conclude([mkRow(0.6, 0.6, 62), mkRow(0.3, 0.3, 32), mkRow(0.2, 0.2, 16)]).ok, true);
  // 每行 |F浮 − G排| ≤ 0.2 N
  const three = (b) => [mkRow(0.6, 0.6, 62), b, mkRow(0.2, 0.2, 16)];
  assert.equal(buoyancy.conclude(three(mkRow(0.3, 0.1, 32))).ok, true);                // 相差 0.2：达标
  let c = buoyancy.conclude(three(mkRow(0.3, 0, 32)));
  assert.equal(c.ok, false);
  assert.match(c.text, /^第 2 组 F浮 = 0\.3 N，G排 = 0 N，相差 0\.3 N，超过容差 0\.2 N。/);
  c = buoyancy.conclude(three(mkRow(0.1, 0.4, 32)));
  assert.equal(c.ok, false);
  assert.match(c.text, /^第 2 组 F浮 = 0\.1 N，G排 = 0\.4 N，相差 0\.3 N，超过容差 0\.2 N。/);
  assert.equal(buoyancy.conclude(three(mkRow(0.5, 0.3, 32))).ok, true);                // F浮 比 G排 大 0.2：同样达标
  assert.equal(buoyancy.conclude(three(mkRow(0.5, 0.2, 32))).ok, false);               // 大 0.3
  // 至少两个不同的 V（相差 ≥ 5 mL）
  assert.equal(buoyancy.conclude([mkRow(0.6, 0.6, 62), mkRow(0.6, 0.6, 62), mkRow(0.6, 0.6, 62)]).ok, false);
  c = buoyancy.conclude([mkRow(0.6, 0.6, 62), mkRow(0.6, 0.6, 62), mkRow(0.6, 0.6, 62)]);
  assert.match(c.text, /排开液体体积.*相差.*5 mL/);
  assert.equal(buoyancy.conclude([mkRow(0.6, 0.6, 62), mkRow(0.6, 0.6, 58), mkRow(0.6, 0.6, 62)]).ok, false);   // 只差 4 mL
  assert.equal(buoyancy.conclude([mkRow(0.6, 0.6, 62), mkRow(0.6, 0.6, 57), mkRow(0.6, 0.6, 62)]).ok, true);    // 差 5 mL
  assert.equal(buoyancy.conclude([mkRow(0.6, 0.6, 10), mkRow(0.6, 0.6, 62), mkRow(0.6, 0.6, 16)]).ok, true);    // 最小与最大差 52
  // 顺序：先看行数，再看每行的差，最后看 V
  c = buoyancy.conclude([mkRow(0.6, 0.6, 62), mkRow(0.3, 0.0, 32)]);
  assert.match(c.text, /不足 3 组/);
  // 不合法的输入不抛错
  assert.doesNotThrow(() => buoyancy.conclude(undefined));
  assert.equal(buoyancy.conclude(undefined).ok, false);
  assert.equal(buoyancy.conclude(null).ok, false);
  assert.equal(buoyancy.conclude('x').ok, false);
});

test('结论：只统计 可记录 的行，并写出被排除的行数', () => {
  const good = [mkRow(0.6, 0.6, 62), mkRow(0.3, 0.3, 32), mkRow(0.2, 0.2, 16)];
  const odd = [STATUS.air, STATUS.noG, STATUS.noWeigh, STATUS.noPour, STATUS.unsettled].map((status) => ({ ...good[0], status }));
  let c = buoyancy.conclude([...good, ...odd]);
  assert.equal(c.ok, true);
  assert.match(c.text, /^浸在液体中的物体受到的浮力，大小等于它排开的液体所受的重力（F浮 = G排）。另有 5 组不可记录或数值不完整，未计入。$/);
  assert.equal(buoyancy.conclude([good[0], odd[0], good[1]]).ok, false);              // 可记录的只有 2 行
  assert.match(buoyancy.conclude([good[0], odd[0], good[1]]).text, /另有 1 组不可记录或数值不完整，未计入。$/);
  // 数值坏掉的行不计入、也不抛错，算进"另有 N 组"里
  const broken = [{ ...good[0], Fb: NaN }, { ...good[0], Gd: 'x' }, { ...good[0], V: undefined }, { ...good[0], G: Infinity }];
  c = buoyancy.conclude([...good, ...broken]);
  assert.equal(c.ok, true);
  assert.match(c.text, /另有 4 组不可记录或数值不完整，未计入。$/);
  assert.equal(buoyancy.conclude(good).text.includes('另有'), false);
});

test('全程扫描：物块不动时读数一步不变；任何深度下 |F浮 − G排| ≤ 0.2 N（两种物块 × 三种液体 × g = 10 / 9.8 × 误差开 / 关）', () => {
  let worst = 0, flows = 0;
  for (const obj of ['al', 'fe']) for (const liquid of Object.keys(RHO)) for (const g of [10, 9.8]) for (const noise of [false, true]) {
    for (let i = 14; i <= 600; i += 2) {                        // 0.14 cm 起（再浅桶里不到 1 mL），每 0.02 cm 一档
      const depth = i / 100;
      const s = make({ object: obj, liquid }, { g });
      s.ops.depth = 0; run(s, STILL + 0.05, noise);
      s.ops.depth = depth; run(s, STILL + 0.05, noise);
      buoyancy.toggleHung(s); run(s, STILL + 0.05, noise);
      assert.equal(buoyancy.pour(s), true, `${obj} ${liquid} g=${g} depth=${depth}`);
      run(s, STILL + 0.05, noise);
      const seen = buoyancy.readouts(s, noise).map((r) => r.value ?? r.text).join('|');
      for (let k = 0; k < 12; k++) {                          // 物块不动：再走 12 步，读数一步不变
        buoyancy.step(s, H, noise);
        assert.equal(buoyancy.readouts(s, noise).map((r) => r.value ?? r.text).join('|'), seen, `${obj} ${liquid} g=${g} noise=${noise} depth=${depth}：第 ${k} 步读数变了`);
      }
      assert.equal(buoyancy.status(s), STATUS.ok, `${obj} ${liquid} g=${g} depth=${depth}`);
      const row = buoyancy.capture(s, noise);
      assert.deepEqual(row, expectRow(obj, liquid, g, depth, noise), `${obj} ${liquid} g=${g} noise=${noise} depth=${depth}`);
      worst = Math.max(worst, Math.abs(row.Fb - row.Gd));
      flows++;
    }
  }
  assert.equal(flows, 2 * 3 * 2 * 2 * 294);
  assert.ok(worst <= 0.2 + 1e-9, `最大 |F浮 − G排| = ${worst} N，超过容差 0.2 N`);
});
