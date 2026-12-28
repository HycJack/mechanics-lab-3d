// 斜面机械效率内核（src/sim/incline.js）的单测。
// 期望值按规格 5.3–5.6 的公式独立算出（μ、m、K、L₀ 直接取规格 3.2 的数字），不调用被测代码生成。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as incline from '../src/sim/incline.js';
import { quantize } from '../src/core/instruments.js';

const H = 1 / 240;                                   // 运行时固定步长（s）
const MU = { wood: 0.3, cotton: 0.45 };              // 动摩擦因数（规格 3.2）
const K = 100, L0 = 0.12, F_MAX = 5;                 // 测力计：劲度系数、原长、量程
const L = 1.0, X0 = 0.05, X_MAX = 0.83;              // 斜面长、起点、终点（规格 5.3）
const mass = (n) => 0.1 + 0.05 * n;                  // kg
const weight = (n, g) => mass(n) * g;                // 物重 G
const slope = (h) => { const sin = h / 100 / L; return { sin, cos: Math.sqrt(1 - sin * sin) }; };   // sinθ = h / L
const along = (h, n, g) => weight(n, g) * slope(h).sin;                            // G·sinθ：重力沿斜面的分力
const kinetic = (h, surface, n, g) => MU[surface] * weight(n, g) * slope(h).cos;  // μk·G·cosθ：滑动摩擦力
const statics = (h, surface, n, g) => 1.25 * kinetic(h, surface, n, g);           // μs·G·cosθ：最大静摩擦力
const pull = (h, surface, n, g) => along(h, n, g) + kinetic(h, surface, n, g);    // 匀速上坡的拉力
const etaOf = (h, surface) => (slope(h).sin / (slope(h).sin + MU[surface] * slope(h).cos)) * 100;   // 理想效率（与物重无关）
const near = (got, want, tol, what = '') => assert.ok(Math.abs(got - want) <= tol, `${what}期望 ${want}，实际 ${got}（容差 ${tol}）`);

/** 推进 seconds 秒（固定步长） */
const run = (s, seconds) => { for (let i = 0; i < Math.round(seconds / H); i++) incline.step(s, H); return s; };
/** 造一个状态：ops / params 与默认值合并后过 sanitize */
const make = (ops = {}, params = {}) => {
  const s = incline.createState();
  Object.assign(s.params, params);
  const { motor, ...rest } = ops;
  Object.assign(s.ops, rest);
  if (motor) s.ops.motor = { ...s.ops.motor, ...motor };
  incline.sanitize(s);
  return s;
};
const val = (s, key, noise = false) => incline.readouts(s, noise).find((r) => r.key === key).value;
const Fof = (s, noise) => incline.readouts(s, noise)[0].value;       // 读数表的第 0 行是 F
/**
 * 打开电机拖到匀速（最多 max 秒），再走到沿斜面距离 ≥ minS（cm），返回状态。
 * 记录位置取在 s ≥ 30 cm：h′ 只有 0.1 cm 的分度，s 太小时 k = h′/s 的取整误差会淹没 0.01 的容差。
 */
const uniform = (ops = {}, params = {}, { speed = 4, minS = 0, max = 20 } = {}) => {
  const s = make({ ...ops, motor: { on: true, speed, ...(ops.motor || {}) } }, params);
  for (let i = 0; i < Math.round(max / H) && incline.status(s) !== '匀速'; i++) incline.step(s, H);
  const tag = `${JSON.stringify(ops)} ${JSON.stringify(params)} speed=${speed}`;
  assert.equal(incline.status(s), '匀速', `${max} s 内没有达到匀速：${tag}`);
  for (let i = 0; i < Math.round(max / H) && s.dyn.x - X0 < minS / 100; i++) incline.step(s, H);
  assert.equal(incline.status(s), '匀速', `走到 s ≥ ${minS} cm 后不再匀速：${tag}`);
  return s;
};
/** 规格 4.6（控制器要求对斜面的 F 同样处理）：真值离"两格正中间"不到 0.003 N 的按正中间算 */
const onTie = (F) => { const u = F / 0.1; const tie = Math.round(u - 0.5) + 0.5; return Math.abs(u - tie) <= 0.03 ? tie * 0.1 + 1e-12 : F; };
/** 匀速时读数应等于"精确的匀速拉力按量具模型取整" */
const steadyReading = (h, surface, n, g, noise) => quantize(onTie(pull(h, surface, n, g)), 0.1, noise);
/** 状态里有没有非有限数 */
const noBadNumber = (o) => !JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? '__BAD__' : v)).includes('__BAD__');

test('常量与初始状态', () => {
  assert.equal(incline.L, 1.00);
  assert.equal(incline.X_MIN, 0.05);
  assert.equal(incline.X_MAX, 0.83);
  assert.equal(incline.X0, 0.05);
  assert.equal(incline.H_MIN, 10);
  assert.equal(incline.H_MAX, 30);
  assert.equal(incline.H_STEP, 0.5);
  assert.equal(incline.HAND_MIN, 0.12);
  assert.equal(incline.HAND_MAX, 0.17);
  assert.equal(incline.MAX_WEIGHTS, 4);
  const s = incline.createState();
  assert.deepEqual(s.params, { g: 10 });
  assert.deepEqual(s.ops, { h: 20, n: 0, surface: 'wood', hand: 17, motor: { on: false, speed: 4 } });
  assert.deepEqual(s.dyn, { x: 0.05, v: 0, a: 0, F: 0, pull: { x: 0.17, v: 0 }, still: 0, fault: false });
  assert.equal(s.t, 0);
  assert.equal(incline.status(s), '静止');
  s.ops.motor.on = true;                              // 两个状态的 motor 互不共享
  assert.equal(incline.createState().ops.motor.on, false);
});

test('匀速上坡：h = 20 cm、木板、空木块，电机开 4 s 后木块匀速，F = G·sinθ + μk·G·cosθ，η 在 39–42%', () => {
  const s = make({ h: 20, n: 0, surface: 'wood', motor: { on: true, speed: 4 } });
  run(s, 4);
  assert.equal(incline.status(s), '匀速');
  near(s.dyn.F, pull(20, 'wood', 0, 10), 0.01, 'F: ');          // 0.2 + 0.3·0.9798 = 0.4939 N
  near(s.dyn.v * 100, 4, 0.01, 'v: ');                           // 木块跟着电机匀速
  near(s.dyn.pull.v * 100, 4, 0.01, '手的速度: ');
  assert.ok(s.dyn.x > 0.15 && s.dyn.x < 0.25, `x = ${s.dyn.x}`); // 4 s × 4 cm/s = 16 cm 上下（起步有一段静止）
  near(val(s, 'F'), 0.5, 1e-9);
  near(val(s, 'v'), 4, 1e-9);
  assert.equal(incline.status(run(s, 3)), '匀速');               // 之后一直保持
  // 效率：理想值 sinθ / (sinθ + μk·cosθ) = 40.5%；显示值 G = 1 N、h′ = 0.2·s、F = 0.5 N → 40%
  near(etaOf(20, 'wood'), 40.49, 0.01, '理想效率: ');
  const far = uniform({ h: 20, n: 0, surface: 'wood' }, {}, { minS: 30 });
  const eta = val(far, 'eta');
  assert.ok(eta >= 39 && eta <= 42, `η = ${eta}%`);
  near(val(far, 'hGain') / val(far, 's'), 0.2, 0.005, 'h′/s: ');
});

test('匀速上坡：h = 10…30（0.5 cm 一档）× 钩码 × 接触面 × 速度 × g 都收敛到 F = G·sinθ + μk·G·cosθ（±0.01 N），匀速期间读数一步不变，手与木块的距离始终在 [0.12, 0.17]', () => {
  let slowest = 0;
  for (const g of [10, 9.8]) for (const surface of ['wood', 'cotton']) for (let hi = 20; hi <= 60; hi++) for (const n of [0, 1, 2, 3, 4]) for (const speed of [2, 4, 8]) {
    const h = hi / 2;
    const s = make({ h, n, surface, motor: { on: true, speed } }, { g });
    const tag = `g=${g} ${surface} h=${h} n=${n} v=${speed}`;
    let minD = Infinity, maxD = -Infinity, maxF = 0, t = 0;
    const track = () => {
      const d = s.dyn.pull.x - s.dyn.x;
      if (d < minD) minD = d;
      if (d > maxD) maxD = d;
      if (s.dyn.F > maxF) maxF = s.dyn.F;
    };
    while (incline.status(s) !== '匀速' && t < 20) { incline.step(s, H); t += H; track(); }
    assert.equal(incline.status(s), '匀速', `${tag}：20 s 内没有匀速`);
    slowest = Math.max(slowest, t);
    near(s.dyn.F, pull(h, surface, n, g), 0.01, `${tag} F: `);
    const want0 = steadyReading(h, surface, n, g, false), want1 = steadyReading(h, surface, n, g, true);
    assert.equal(Fof(s, false), want0, `${tag} 匀速读数（无误差）`);
    assert.equal(Fof(s, true), want1, `${tag} 匀速读数（带误差）`);
    for (let i = 0; i < 3 / H; i++) {                              // 再走 3 s：一直匀速，读数一步都不变
      incline.step(s, H); track();
      if (incline.status(s) !== '匀速') assert.fail(`${tag}：匀速只保持了 ${(i * H).toFixed(2)} s`);
      if (Fof(s, false) !== want0 || Fof(s, true) !== want1) assert.fail(`${tag}：匀速第 ${i} 步读数变了（${want0}/${want1} → ${Fof(s, false)}/${Fof(s, true)}）`);
    }
    near(s.dyn.F, pull(h, surface, n, g), 0.01, `${tag} 3 s 后 F: `);
    near(s.dyn.v * 100, speed, 0.01, `${tag} 3 s 后 v: `);
    assert.ok(minD >= 0.12 - 1e-12 && maxD <= 0.17 + 1e-12, `${tag}：距离 ${minD}–${maxD}`);
    assert.ok(maxF <= F_MAX, `${tag}：最大示数 ${maxF}`);
    assert.ok(s.dyn.x > X0 && s.dyn.x < X_MAX, `${tag}：x = ${s.dyn.x}`);
  }
  assert.ok(slowest < 20);
});

test('到顶：电机自动关，目标退回手的位置，读数不再爬升', () => {
  const s = make({ h: 20, motor: { on: true, speed: 4 } });
  let t = 0;
  while (incline.status(s) !== '已到终点' && t < 40) { incline.step(s, H); t += H; }
  assert.equal(incline.status(s), '已到终点');
  assert.ok(t > 18 && t < 22, `走了 ${t} s`);              // 78 cm ÷ 4 cm/s = 19.5 s
  assert.equal(s.dyn.x, 0.83);
  assert.equal(s.dyn.v, 0);
  assert.equal(s.ops.motor.on, false);
  near(s.ops.hand, s.dyn.pull.x * 100, 1e-9, '目标: ');   // 目标退回手的位置
  assert.ok(s.dyn.pull.x <= L + 1e-12, `手的位置 ${s.dyn.pull.x} m 超过板面顶端`);   // 手最远到 100 cm
  const hand = s.dyn.pull.x, F0 = s.dyn.F;
  near(F0, pull(20, 'wood', 0, 10), 0.01, '到顶时的 F: ');
  run(s, 2);
  assert.equal(s.ops.motor.on, false);
  near(s.dyn.pull.x, hand, 1e-12, '手不再前进: ');
  assert.ok(s.dyn.F <= F0 + 1e-9, `读数爬升了：${F0} → ${s.dyn.F}`);
  near(s.dyn.F, F0, 1e-6, '读数保持: ');                   // 手补上了木块被终点截掉的那一段，停稳后的拉力不变
  assert.equal(s.dyn.x, 0.83);
  near(val(s, 'F'), 0.5, 1e-9);
  near(val(s, 's'), 78, 1e-9);                            // 沿斜面拉过的距离：0.83 − 0.05 = 0.78 m
  near(val(s, 'hGain'), 15.6, 1e-9);                      // 78 cm × sinθ(20 cm) = 15.6 cm
});

test('到顶：停稳后的拉力 = 匀速时的拉力，读数不掉（压在两格正中间的组合也不掉一格）', () => {
  // 棉布 h = 21 空木块（0.6500 N）、木板 h = 18 两个钩码（0.9502 N）、棉布 h = 29.5 两个钩码（1.4499 N）都压在两格正中间：
  // 终点挡板截掉木块最后一步的一部分时，示数哪怕低 0.003 N 也会掉到下一格
  for (const [surface, h, n, speed, g] of [['cotton', 21, 0, 8, 10], ['wood', 18, 2, 8, 10], ['cotton', 29.5, 2, 4, 10], ['cotton', 22.5, 0, 2, 9.8], ['wood', 30, 0, 8, 10], ['cotton', 20, 4, 4, 9.8]]) {
    const s = make({ h, n, surface, motor: { on: true, speed } }, { g });
    let t = 0;
    while (incline.status(s) !== '匀速' && t < 20) { incline.step(s, H); t += H; }
    const tag = `g=${g} ${surface} h=${h} n=${n} v=${speed}`;
    assert.equal(incline.status(s), '匀速', `${tag}：20 s 内没有匀速`);
    while (incline.status(s) !== '已到终点' && t < 60) { incline.step(s, H); t += H; }
    assert.equal(incline.status(s), '已到终点', `${tag}：60 s 内没有到顶`);
    run(s, 1);
    assert.equal(s.ops.motor.on, false, tag);
    near(s.ops.hand, s.dyn.pull.x * 100, 1e-9, `${tag} 目标: `);
    near(s.dyn.F, pull(h, surface, n, g), 1e-6, `${tag} 停稳后的 F: `);
    for (const noise of [false, true]) {
      assert.equal(val(s, 'F', noise), steadyReading(h, surface, n, g, noise), `${tag} noise=${noise}：停稳读数 ${val(s, 'F', noise)} ≠ 匀速读数 ${steadyReading(h, surface, n, g, noise)}`);
    }
    const d = s.dyn.pull.x - s.dyn.x;
    assert.ok(d >= 0.12 - 1e-12 && d <= 0.17 + 1e-12, `${tag}：距离 ${d}`);
  }
});

test('静摩擦：F 不超过 G·sinθ + μs·G·cosθ 时木块不动', () => {
  for (const g of [10, 9.8]) for (const surface of ['wood', 'cotton']) for (const h of [10, 20, 30]) for (const n of [0, 4]) {
    const s = make({ h, n, surface }, { g });
    const F = along(h, n, g) + statics(h, surface, n, g) - 0.001;   // 比"重力分力 + 最大静摩擦力"小 0.001 N
    s.dyn.pull.x = X0 + L0 + F / K; s.ops.hand = s.dyn.pull.x * 100;
    run(s, 1);
    const tag = `g=${g} ${surface} h=${h} n=${n}`;
    assert.equal(s.dyn.x, X0, tag);
    assert.equal(s.dyn.v, 0, tag);
    assert.equal(s.dyn.a, 0, tag);
    near(s.dyn.F, F, 1e-9, `${tag} F: `);
    assert.equal(incline.status(s), '静止', tag);
  }
});

test('不下滑：h = 30 cm（最陡）、手在原长处（F = 0），木块不动——tanθ ≤ 0.314 < μs(木板) = 0.375', () => {
  for (const g of [10, 9.8]) for (const surface of ['wood', 'cotton']) for (const n of [0, 4]) {
    const s = make({ h: 30, n, surface }, { g });
    run(s, 5);
    const tag = `g=${g} ${surface} n=${n}`;
    assert.ok(Math.tan(Math.asin(0.3)) < 1.25 * MU[surface], tag);   // tanθ < μs：重力分力不超过最大静摩擦力
    assert.equal(s.dyn.x, X0, tag);
    assert.equal(s.dyn.v, 0, tag);
    assert.equal(s.dyn.a, 0, tag);
    near(s.dyn.F, 0, 1e-9, `${tag} F: `);                        // 浮点下 0.17 − 0.05 − 0.12 = 1.4e-17 m，示数有 1e-15 N 量级的残差
    assert.equal(incline.status(s), '静止', tag);
  }
});

test('静摩擦阈值：F 超过 G·sinθ + μs·G·cosθ 就开始滑；滑起来按动摩擦力算；手不动时滑到拉力不超过阈值就停', () => {
  for (const [surface, h, n] of [['wood', 20, 0], ['cotton', 20, 2], ['cotton', 30, 4]]) {
    const s = make({ h, n, surface });
    const g1 = along(h, n, 10), fs = statics(h, surface, n, 10), fk = kinetic(h, surface, n, 10);
    const setHand = (F) => { s.dyn.pull.x = X0 + L0 + F / K; s.ops.hand = s.dyn.pull.x * 100; };
    const tag = `${surface} h=${h} n=${n}`;
    setHand(g1 + fs - 1e-6);
    run(s, 0.5);
    assert.equal(s.dyn.v, 0, tag);
    setHand(g1 + fs + 1e-6);                                // 超过 1e-6 N：开始滑
    incline.step(s, H);
    assert.ok(s.dyn.v > 0 && s.dyn.a > 0, `${tag}：没有滑动`);
    near(s.dyn.a, (g1 + fs + 1e-6 - g1 - fk) / mass(n), 1e-6, 'a = (F − G·sinθ − μk·G·cosθ) / m: ');
    run(s, 2);
    assert.equal(s.dyn.v, 0, tag);
    assert.equal(s.dyn.a, 0, tag);
    assert.ok(s.dyn.x > X0 && s.dyn.x < X0 + 0.01, `${tag}：x = ${s.dyn.x}`);
    assert.ok(s.dyn.F <= g1 + fs + 1e-9 && s.dyn.F > g1 + fk - 0.3, `${tag}：F = ${s.dyn.F}`);
    assert.equal(incline.status(s), '静止', tag);
  }
});

test('真实路径的阈值：电机慢拉，F 升到刚超过 G·sinθ + μs·G·cosθ 的那一步木块开始动', () => {
  const s = make({ h: 30, n: 4, surface: 'cotton' });       // G·sinθ = 0.9 N，μs·G·cosθ = 1.609 N，μk·G·cosθ = 1.288 N
  const need = along(30, 4, 10) + statics(30, 'cotton', 4, 10);
  s.ops.motor = { on: true, speed: 2 };
  // 拉到目标比阈值低 0.06 N 就松手（2 cm/s 时阻尼项约 0.05 N，不会提前超过阈值）
  while (s.ops.hand < 17 + (need - 0.06) - 1e-9) incline.step(s, H);
  s.ops.motor.on = false;
  run(s, 5);                                                // 手按低通（τ = 0.12 s）靠上目标
  assert.equal(s.dyn.x, X0);
  assert.equal(s.dyn.v, 0);
  near(s.dyn.F, (s.ops.hand - 17) * (K / 100), 1e-9);       // 手停在哪里，示数就是 K·(d − L₀)
  assert.ok(s.dyn.F < need - 0.05);
  s.ops.motor.on = true;                                    // 再开电机：记下木块第一次有速度的那一步
  let steps = 0;
  while (s.dyn.v === 0 && steps < 480) { incline.step(s, H); steps++; }
  assert.ok(s.dyn.v > 0, '木块没有动');
  assert.ok(s.dyn.F > need, `起步时的 F = ${s.dyn.F} 应大于 ${need}`);
  assert.ok(s.dyn.F < need + 0.03, `起步时的 F = ${s.dyn.F} 离阈值太远`);
});

test('静止：静摩擦顶住时速度归零，不会以残速蠕动', () => {
  const s = make();
  s.dyn.v = 9e-5;                                           // 低于 V_EPS 的残速（0.009 cm/s），手在原长处
  run(s, 1);
  assert.equal(s.dyn.v, 0);
  assert.equal(s.dyn.x, X0);
});

test('手动：手放到 x + d 时 F = K·(d − 0.12)，木块不动', () => {
  for (const [surface, h, n, ds] of [['cotton', 30, 4, [12, 12.5, 13, 14]], ['wood', 20, 4, [12, 13]]]) {   // 静摩擦顶得住 2 N
    for (const d of ds) {
      const s = make({ h, n, surface, hand: 5 + d });
      run(s, 5);
      const tag = `${surface} h=${h} d=${d}`;
      near(s.dyn.F, K * (d / 100 - L0), 1e-9, `${tag} F: `);
      assert.equal(s.dyn.x, X0, tag);
      assert.equal(incline.status(s), '静止', tag);
      near(val(s, 'F'), K * (d / 100 - L0), 1e-9, `${tag} 读数: `);
    }
  }
});

test('手动：手在 [x + 12, x + 17] 之外被夹回', () => {
  assert.equal(make({ hand: 5 }).ops.hand, 17);
  assert.equal(make({ hand: 40 }).ops.hand, 22);
  assert.equal(make({ hand: 17 }).ops.hand, 17);
  assert.equal(make({ hand: 22 }).ops.hand, 22);
  const s = make();
  incline.place(s, 0.50);                                   // 木块在 0.50 m：范围跟着木块走
  s.ops.hand = 50; incline.sanitize(s); assert.equal(s.ops.hand, 62);
  s.ops.hand = 90; incline.sanitize(s); assert.equal(s.ops.hand, 67);
  s.ops.hand = 64.5; incline.sanitize(s); assert.equal(s.ops.hand, 64.5);
});

test('place：把木块推回起点，手跟到 17 cm；越界夹回', () => {
  const s = make({ h: 20, n: 2, surface: 'cotton', motor: { on: true, speed: 8 } });
  run(s, 3);
  assert.ok(s.dyn.x > 0.20 && s.dyn.v > 0);
  incline.place(s, X0);
  assert.equal(s.dyn.x, 0.05);
  assert.equal(s.dyn.v, 0);
  assert.equal(s.dyn.a, 0);
  assert.equal(s.dyn.F, 0);                                 // 测力计回到原长，读数归零
  assert.deepEqual(s.dyn.pull, { x: 0.17, v: 0 });
  assert.equal(s.ops.hand, 17);
  assert.equal(incline.status(s), '静止');
  assert.equal(val(s, 'F'), 0);
  assert.equal(s.ops.motor.on, true);                       // 电机还开着：木块会从新位置接着走
  run(s, 1);
  assert.ok(s.dyn.x > 0.05);
  assert.equal(incline.place(s, 5).dyn.x, 0.83);            // 夹回范围
  assert.equal(incline.status(s), '已到终点');
  near(s.ops.hand, 95, 1e-9);
  assert.equal(incline.place(s, -1).dyn.x, 0.05);
  assert.equal(incline.place(s, 0.43).dyn.x, 0.43);
  near(s.ops.hand, 55, 1e-9);
  near(s.dyn.pull.x, 0.55, 1e-12);
  assert.equal(incline.place(s, NaN).dyn.x, 0.05);          // 非法位置：回到起点
  assert.equal(incline.place(s, undefined).dyn.x, 0.05);
  assert.equal(incline.place(s, 'abc').dyn.x, 0.05);
  assert.equal(s.ops.hand, 17);
  assert.equal(incline.place(s, '0.43').dyn.x, 0.43);        // 数字字符串照收（与 sanitize 一致）
  near(s.ops.hand, 55, 1e-9);
  assert.equal(incline.place(s, '5').dyn.x, 0.83);
  assert.equal(incline.place(s, '-1').dyn.x, 0.05);
  assert.equal(incline.place(s, '').dyn.x, 0.05);
  assert.equal(incline.place(s, null).dyn.x, 0.05);
});

test('木块冲向静止的手：测力计受压时是刚性杆，手被顶回去，读数为 0', () => {
  const s = make({ h: 20 });
  s.dyn.v = 1;                                              // 木块以 1 m/s 冲向 12 cm 处的手
  incline.step(s, H);
  near(s.dyn.pull.x - s.dyn.x, 0.12, 1e-12);                // 手被顶到原长处
  near(s.dyn.pull.v, s.dyn.v, 1e-9);                        // 手跟着木块走
  near(s.dyn.F, 0, 1e-9);                                   // 测力计不推木块
  const dec = (along(20, 0, 10) + kinetic(20, 'wood', 0, 10)) / mass(0);   // 只受重力分力和动摩擦力：a = −(G·sinθ + μk·G·cosθ) / m
  near(s.dyn.v, 1 - dec * H, 1e-9);
  near(s.dyn.x, 0.05 + (1 - dec * H) * H, 1e-12);
  run(s, 0.5);
  assert.equal(s.dyn.v, 0);
  assert.equal(incline.status(s), '静止');
  near(s.dyn.F, 0, 1e-9);
  near(s.dyn.pull.x - s.dyn.x, 0.12, 1e-12);
  near(s.ops.hand, s.dyn.x * 100 + 12, 1e-9);               // 目标跟着木块
  assert.ok(s.dyn.x > 0.10 && s.dyn.x < 0.20, `x = ${s.dyn.x}`);   // 1 m/s、4.9 m/s²：约 10 cm
});

test('木块被设成高速下滑：撞到底端铰链也不越过 X_MIN，手与木块的距离始终在 [0.12, 0.17]，不出非有限数', () => {
  const s = make({ h: 30, n: 0 });
  incline.place(s, 0.20);
  s.dyn.v = -4;                                             // 4 m/s 往下滑（界面上做不到，这里只验证边界）
  let minX = Infinity, minD = Infinity, maxD = -Infinity, maxF = 0;
  for (let i = 0; i < 6 / H; i++) {
    incline.step(s, H);
    minX = Math.min(minX, s.dyn.x);
    const d = s.dyn.pull.x - s.dyn.x;
    minD = Math.min(minD, d); maxD = Math.max(maxD, d);
    maxF = Math.max(maxF, s.dyn.F);
    assert.ok(s.dyn.x >= X0 - 1e-12 && s.dyn.x <= X_MAX + 1e-12, `x = ${s.dyn.x}`);
    assert.ok(noBadNumber(s), `第 ${i} 步写进了非有限数`);
  }
  assert.ok(minX < 0.06, `没撞到底端：${minX}`);
  assert.ok(minD >= 0.12 - 1e-12 && maxD <= 0.17 + 1e-12, `d ∈ [${minD}, ${maxD}]`);
  assert.ok(maxF <= F_MAX, `最大示数 ${maxF}`);
  assert.equal(s.dyn.fault, false);
  assert.ok(['静止', '已到终点'].includes(incline.status(s)), incline.status(s));
});

test('猛拉手到最远：手与木块的距离始终在 [0.12, 0.17]，示数不超过量程', () => {
  const s = make({ h: 20, hand: 22 });                      // 手直接拉到 x + 17 cm
  let minD = Infinity, maxD = -Infinity, maxF = 0, maxV = 0, pushed = 0;
  for (let i = 0; i < 3 / H; i++) {
    const before = s.dyn.pull.x;
    incline.step(s, H);
    const d = s.dyn.pull.x - s.dyn.x;
    minD = Math.min(minD, d); maxD = Math.max(maxD, d);
    maxF = Math.max(maxF, s.dyn.F); maxV = Math.max(maxV, s.dyn.v);
    if (s.dyn.pull.x > before + 1e-6) pushed++;
  }
  assert.ok(maxD <= 0.17 + 1e-12 && minD >= 0.12 - 1e-12, `d ∈ [${minD}, ${maxD}]`);
  const need = along(20, 0, 10) + statics(20, 'wood', 0, 10);
  assert.ok(maxF > need && maxF <= F_MAX, `maxF = ${maxF}`);   // 确实猛拉过
  assert.ok(maxV > 0.2, `木块最高速度 ${maxV}`);              // 确实冲过了手
  assert.ok(pushed > 10, `手只被顶了 ${pushed} 步`);
  assert.equal(s.dyn.v, 0);
  assert.equal(incline.status(s), '静止');
  assert.ok(s.dyn.x > X0 && s.dyn.x < X_MAX);
  assert.ok(s.dyn.F <= need + 1e-9);
});

test('status：已到终点 / 静止 / 加速 / 减速 / 匀速', () => {
  const s = make();
  const set = (dyn) => Object.assign(s.dyn, dyn);
  set({ x: 0.05, v: 0, a: 0, still: 0 });
  assert.equal(incline.status(s), '静止');
  set({ v: 0.004 }); assert.equal(incline.status(s), '静止');             // 0.4 cm/s < 0.5 cm/s
  set({ v: 0.005 }); assert.equal(incline.status(s), '加速');             // 0.5 cm/s：动了，但还没匀速满 0.4 s
  set({ v: 0.04, a: 0.021, still: 0 }); assert.equal(incline.status(s), '加速');
  set({ a: -0.021 }); assert.equal(incline.status(s), '减速');
  set({ a: 0.02, still: 0.39 }); assert.equal(incline.status(s), '加速');  // 正好在容差上、但还差 0.01 s
  set({ still: 0.4 }); assert.equal(incline.status(s), '匀速');
  set({ a: -0.02, still: 1 }); assert.equal(incline.status(s), '匀速');
  set({ a: -0.001, still: 0.2 }); assert.equal(incline.status(s), '减速'); // 容差内、尚未满 0.4 s：按 a 的方向报
  set({ x: 0.83 }); assert.equal(incline.status(s), '已到终点');
  // 真实路径
  const r = make({ motor: { on: true, speed: 4 } });
  const seen = new Set();
  for (let i = 0; i < 4 / H; i++) { incline.step(r, H); seen.add(incline.status(r)); }
  assert.ok(seen.has('静止') && seen.has('加速') && seen.has('匀速'), [...seen].join(','));
  r.ops.motor.on = false;                                   // 松手：木块减速直到停下
  const seen2 = new Set();
  for (let i = 0; i < 2 / H; i++) { incline.step(r, H); seen2.add(incline.status(r)); }
  assert.ok(seen2.has('减速') && seen2.has('静止'), [...seen2].join(','));
  assert.equal(r.dyn.v, 0);
});

test('readouts：key 顺序 F, s, hGain, G, Wu, Wt, eta, boardH, v, surfaceLabel, status；单位与位数；功与效率由显示值算出', () => {
  const s = make({ h: 20, n: 2, surface: 'cotton' });
  const list = incline.readouts(s);
  assert.deepEqual(list.map((r) => r.key), ['F', 's', 'hGain', 'G', 'Wu', 'Wt', 'eta', 'boardH', 'v', 'surfaceLabel', 'status']);
  assert.deepEqual(list.map((r) => [r.label, r.unit, r.digits]), [
    ['测力计示数 F', 'N', 1], ['沿斜面距离 s', 'cm', 1], ['上升高度 h′', 'cm', 1], ['物重 G', 'N', 2],
    ['有用功 W有', 'J', 3], ['总功 W总', 'J', 3], ['机械效率 η', '%', 1], ['斜面高度', 'cm', 1], ['速度 v', 'cm/s', 1],
    ['接触面', undefined, undefined], ['状态', undefined, undefined],
  ]);
  const by = Object.fromEntries(list.map((r) => [r.key, r]));
  // 起点：s = 0、h′ = 0 → W总 = 0，效率没有意义，显示"—"
  assert.equal(by.F.value, 0); assert.equal(by.s.value, 0); assert.equal(by.hGain.value, 0);
  assert.equal(by.G.value, 2); assert.equal(by.Wu.value, 0); assert.equal(by.Wt.value, 0);
  assert.equal(by.eta.value, 0); assert.equal(by.eta.text, '—');
  assert.equal(by.boardH.value, 20); assert.equal(by.v.value, 0);
  assert.equal(by.surfaceLabel.text, '棉布'); assert.equal(by.status.text, '静止');
  assert.equal(by.F.text, undefined); assert.equal(by.status.value, undefined);
  const t = make({ h: 25.5, n: 1 }, { g: 9.8 });
  near(val(t, 'G'), 1.47, 1e-9); near(val(t, 'boardH'), 25.5, 1e-9);
  // 匀速中：s、h′、F 是显示值；W有 = G·h′ / 100、W总 = F·s / 100（各自按 0.001 J 取整），η = W有 / W总 · 100
  const u = uniform({ h: 20, n: 2, surface: 'cotton' }, {}, { minS: 30 });
  for (const noise of [false, true]) {
    const r = Object.fromEntries(incline.readouts(u, noise).map((x) => [x.key, x]));
    const sCm = quantize((u.dyn.x - X0) * 100, 0.1, noise), hCm = quantize((u.dyn.x - X0) * slope(20).sin * 100, 0.1, noise);
    const Fd = steadyReading(20, 'cotton', 2, 10, noise), Gd = 2;
    near(r.s.value, sCm, 1e-9, 's: '); near(r.hGain.value, hCm, 1e-9, 'h′: '); near(r.F.value, Fd, 1e-9, 'F: ');
    near(r.G.value, Gd, 1e-9, 'G: ');
    near(r.Wu.value, quantize((Gd * hCm) / 100, 0.001, false), 1e-12, 'W有: ');
    near(r.Wt.value, quantize((Fd * sCm) / 100, 0.001, false), 1e-12, 'W总: ');
    near(r.eta.value, quantize((quantize((Gd * hCm) / 100, 0.001, false) / quantize((Fd * sCm) / 100, 0.001, false)) * 100, 0.1, false), 1e-9, 'η: ');
    assert.equal(r.eta.text, undefined);
  }
  near(val(u, 'v'), 4, 1e-9);
});

test('读数误差：打开时 F、s、h′ 的显示值落在真值 ±0.1 内；G、W有、W总、η、斜面高度、v 不带误差', () => {
  for (const g of [10, 9.8]) for (const surface of ['wood', 'cotton']) for (const h of [10, 20, 30]) for (const n of [0, 1, 2, 3, 4]) {
    const s = uniform({ h, n, surface }, { g }, { minS: 30 });
    const trueF = pull(h, surface, n, g), trueS = (s.dyn.x - X0) * 100, trueH = trueS * slope(h).sin;
    const truth = [trueF, trueS, trueH];
    const clean = [val(s, 'F', false), val(s, 's', false), val(s, 'hGain', false)];
    const noisy = [val(s, 'F', true), val(s, 's', true), val(s, 'hGain', true)];
    const tag = `g=${g} ${surface} h=${h} n=${n}`;
    for (let i = 0; i < 3; i++) {
      // 只取整：最多差半格；F 再加上压线带宽 0.003 N（规格 4.6：离两格正中间不到 0.003 N 的力按正中间算，读数取上一格）
      near(clean[i], truth[i], 0.05 + (i === 0 ? 0.003 : 0) + 1e-9, `${tag} 无误差[${i}]: `);
      assert.ok(Math.abs(noisy[i] - truth[i]) <= 0.1 + (i === 0 ? 0.003 : 0) + 1e-9, `${tag} 带误差[${i}]: ${noisy[i]} vs ${truth[i]}`);
      assert.ok(Math.abs(noisy[i] - clean[i]) <= 0.1 + 1e-9);
    }
    assert.equal(val(s, 'F', true), noisy[0]);                                   // 同一状态再读一次：不变
    const a = incline.readouts(s, false), b = incline.readouts(s, true);
    for (const key of ['G', 'boardH', 'v', 'surfaceLabel', 'status']) assert.deepEqual(b.find((r) => r.key === key), a.find((r) => r.key === key));
    // 功与效率本身不带误差：它们就等于"由带误差的显示值 F、s、h′ 算出来的值"
    const Gd = val(s, 'G');
    for (const noise of [false, true]) {
      const [Fd, sD, hD] = noise ? noisy : clean;
      near(val(s, 'Wu', noise), quantize((Gd * hD) / 100, 0.001, false), 1e-12, `${tag} W有: `);
      near(val(s, 'Wt', noise), quantize((Fd * sD) / 100, 0.001, false), 1e-12, `${tag} W总: `);
      near(val(s, 'eta', noise), quantize((quantize((Gd * hD) / 100, 0.001, false) / quantize((Fd * sD) / 100, 0.001, false)) * 100, 0.1, false), 1e-9, `${tag} η: `);
    }
    // 效率由显示值算出：F、s、h′ 各带不到一格的误差 → η 落在误差传播给出的区间里
    // W有、W总 各自按 0.001 J 取整、η 按 0.1 % 取整：这两层也留进区间
    const lo = (((Gd * (trueH - 0.1)) / 100 - 0.0005) / (((trueF + 0.1) * (trueS + 0.1)) / 100 + 0.0005)) * 100 - 0.05;
    const hi = (((Gd * (trueH + 0.1)) / 100 + 0.0005) / (((trueF - 0.1) * (trueS - 0.1)) / 100 - 0.0005)) * 100 + 0.05;
    for (const noise of [false, true]) {
      const eta = val(s, 'eta', noise);
      assert.ok(eta >= lo - 1e-9 && eta <= hi + 1e-9, `${tag} noise=${noise}：η = ${eta}%，区间 [${lo}, ${hi}]`);
    }
  }
});

test('指针压在两格正中间（0.65、0.95、1.45、0.85 N）时读数不跳：匀速期间每一步都一样，按"四舍五入"取上一格', () => {
  for (const [surface, h, n, g, clean] of [['cotton', 21, 0, 10, 0.7], ['wood', 18, 2, 10, 1.0], ['cotton', 29.5, 2, 10, 1.5], ['cotton', 12, 1, 10, 0.9], ['cotton', 22.5, 0, 9.8, 0.7]]) {
    near(pull(h, surface, n, g), clean - 0.05, 0.003, `${surface} h=${h} n=${n} 的拉力: `);   // 确实压在两格正中间
    const s = make({ h, n, surface, motor: { on: true, speed: 4 } }, { g });
    let seen = null, steps = 0;
    for (let i = 0; i < 10 / H; i++) {
      incline.step(s, H);
      if (incline.status(s) !== '匀速') continue;
      const now = `${val(s, 'F', false)}|${val(s, 'F', true)}`;
      if (seen === null) seen = now;
      assert.equal(now, seen, `${surface} h=${h} n=${n}：第 ${steps} 个匀速步读数变了（${seen} → ${now}）`);
      steps++;
    }
    assert.ok(steps > 240 * 5, `${surface} h=${h} n=${n}：匀速只有 ${steps} 步`);
    near(val(s, 'F', false), clean, 1e-9);                        // 正中间按"四舍五入"取上一格
    near(val(s, 'F', true), steadyReading(h, surface, n, g, true), 1e-9);
  }
});

test('capture：一行 = 表格要用的键 + 隐藏的 surface、k = h′/s', () => {
  const s = uniform({ h: 20, n: 2, surface: 'cotton' }, {}, { minS: 30 });
  const row = incline.capture(s);
  assert.deepEqual(Object.keys(row), ['G', 'hGain', 's', 'F', 'Wu', 'Wt', 'eta', 'surfaceLabel', 'status', 'surface', 'k']);
  near(row.G, 2, 1e-9); near(row.F, 1.3, 1e-9);                   // 棉布 h = 20、2 个钩码：1.2818 N → 1.3
  near(row.k, row.hGain / row.s, 1e-12);
  near(row.k, 0.2, 0.005);                                         // 倾斜程度 ≈ h / L = 0.2
  assert.equal(row.surfaceLabel, '棉布'); assert.equal(row.status, '匀速'); assert.equal(row.surface, 'cotton');
  const wood = incline.capture(uniform({ h: 30, n: 0, surface: 'wood' }, {}, { minS: 30 }), true);
  assert.equal(wood.surface, 'wood'); near(wood.k, 0.3, 0.005);
  assert.equal(incline.capture(make()).status, '静止');
  const start = incline.capture(make());
  assert.equal(start.k, 0);                                        // 起点 s = 0：k 写成 0，不写 NaN
  assert.ok(noBadNumber(start));
});

test('sanitize：h 夹回 [10, 30] 并取 0.5 cm 的整数倍；越界夹回、非法值回默认', () => {
  assert.equal(make({ h: 9 }).ops.h, 10);
  assert.equal(make({ h: 9.7 }).ops.h, 10);
  assert.equal(make({ h: 31 }).ops.h, 30);
  assert.equal(make({ h: 0 }).ops.h, 10);
  assert.equal(make({ h: -5 }).ops.h, 10);
  assert.equal(make({ h: 20.3 }).ops.h, 20.5);
  assert.equal(make({ h: 20.2 }).ops.h, 20);
  assert.equal(make({ h: 20.25 }).ops.h, 20.5);
  assert.equal(make({ h: 29.9 }).ops.h, 30);
  assert.equal(make({ h: 30.4 }).ops.h, 30);
  assert.equal(make({ h: 10 }).ops.h, 10);
  assert.equal(make({ h: 22.5 }).ops.h, 22.5);
  assert.equal(make({ h: '22' }).ops.h, 22);
  assert.equal(make({ h: '22.5' }).ops.h, 22.5);
  assert.equal(make({ h: NaN }).ops.h, 20);
  assert.equal(make({ h: Infinity }).ops.h, 20);
  assert.equal(make({ h: -Infinity }).ops.h, 20);
  assert.equal(make({ h: undefined }).ops.h, 20);
  assert.equal(make({ h: 'abc' }).ops.h, 20);
  assert.equal(make({ h: {} }).ops.h, 20);
  assert.equal(make({ h: null }).ops.h, 10);                       // +null = 0：当作 0 cm 夹回下限
  for (let hi = 20; hi <= 60; hi++) assert.equal(make({ h: hi / 2 }).ops.h, hi / 2);   // 0.5 的整数倍原样保留
  // 钩码
  assert.equal(make({ n: 9 }).ops.n, 4);
  assert.equal(make({ n: -2 }).ops.n, 0);
  assert.equal(make({ n: 2.6 }).ops.n, 3);
  assert.equal(make({ n: '3' }).ops.n, 3);
  assert.equal(make({ n: NaN }).ops.n, 0);
  assert.equal(make({ n: Infinity }).ops.n, 4);
  assert.equal(make({ n: -Infinity }).ops.n, 0);
  // 接触面：斜面只有木板和棉布
  assert.equal(make({ surface: 'cotton' }).ops.surface, 'cotton');
  assert.equal(make({ surface: 'towel' }).ops.surface, 'wood');
  assert.equal(make({ surface: 'glass' }).ops.surface, 'wood');
  assert.equal(make({ surface: null }).ops.surface, 'wood');
  assert.equal(make({ surface: 'toString' }).ops.surface, 'wood');
  // 电机速度：夹到三档里最近的一档
  assert.equal(make({ motor: { speed: 100 } }).ops.motor.speed, 8);
  assert.equal(make({ motor: { speed: 0 } }).ops.motor.speed, 2);
  assert.equal(make({ motor: { speed: 5 } }).ops.motor.speed, 4);
  assert.equal(make({ motor: { speed: 7 } }).ops.motor.speed, 8);
  assert.equal(make({ motor: { speed: NaN } }).ops.motor.speed, 4);
  assert.equal(make({ motor: { speed: Infinity } }).ops.motor.speed, 4);
  assert.equal(make({ motor: { on: true } }).ops.motor.on, true);
  assert.equal(make({ motor: { on: 'yes' } }).ops.motor.on, false);
  // 手：夹进 [x + 12, x + 17]
  assert.equal(make({ hand: 5 }).ops.hand, 17);
  assert.equal(make({ hand: 40 }).ops.hand, 22);
  assert.equal(make({ hand: '19' }).ops.hand, 19);
  assert.equal(make({ hand: 'abc' }).ops.hand, 17);
  assert.equal(make({ hand: NaN }).ops.hand, 17);
  assert.equal(make({ hand: Infinity }).ops.hand, 22);
  assert.equal(make({ hand: -Infinity }).ops.hand, 17);
  assert.equal(make({ hand: undefined }).ops.hand, 17);
});

test('sanitize：字段缺失 / 类型不对也不抛错、不写 NaN', () => {
  const s = incline.createState();
  s.ops = { h: 'x', n: 'x', surface: null, hand: {}, motor: null };
  assert.doesNotThrow(() => incline.sanitize(s));
  assert.deepEqual(s.ops, { h: 20, n: 0, surface: 'wood', hand: 17, motor: { on: false, speed: 4 } });
  for (const bad of [undefined, null, 'x', NaN, Infinity, {}, [], true, 0]) {
    for (const key of ['h', 'n', 'surface', 'hand']) {
      const t = incline.createState();
      t.ops[key] = bad;
      assert.doesNotThrow(() => incline.sanitize(t), `${key} = ${String(bad)}`);
      assert.ok(noBadNumber(t), `${key} = ${String(bad)} 写进了非有限数`);
      assert.ok(t.ops.h >= 10 && t.ops.h <= 30 && Number.isInteger(t.ops.h * 2), `${key} = ${String(bad)}：h = ${t.ops.h}`);
      assert.ok(t.ops.hand >= 17 && t.ops.hand <= 22, `${key} = ${String(bad)}：hand = ${t.ops.hand}`);
    }
    const t = incline.createState();
    t.ops.motor = bad;
    assert.doesNotThrow(() => incline.sanitize(t), `motor = ${String(bad)}`);
    assert.deepEqual(t.ops.motor, { on: false, speed: 4 }, `motor = ${String(bad)}`);
    assert.ok(noBadNumber(t));
  }
  const t = incline.createState();
  delete t.ops.motor;                                            // 存档里没有 motor
  assert.doesNotThrow(() => incline.sanitize(t));
  assert.deepEqual(t.ops.motor, { on: false, speed: 4 });
  const u = incline.createState();
  u.dyn.x = NaN;                                                 // 木块位置被写坏：也不把 NaN 传进 ops
  assert.doesNotThrow(() => incline.sanitize(u));
  assert.equal(u.ops.hand, 17);
  assert.ok(noBadNumber(u.ops));
  const v = incline.createState();
  v.ops = { motor: { on: 'x' } };                                // 存档里只剩一个 motor
  assert.doesNotThrow(() => incline.sanitize(v));
  assert.deepEqual(v.ops, { h: 20, n: 0, surface: 'wood', hand: 17, motor: { on: false, speed: 4 } });
});

test('sanitize：非法的 g 退回默认 10', () => {
  for (const bad of ['x', null, undefined, NaN, Infinity, -5, 0, {}]) {
    const s = make({}, { g: bad });
    assert.equal(s.params.g, 10);
  }
  assert.equal(make({}, { g: 9.8 }).params.g, 9.8);
});

test('reset：器材恢复原状，参数保留', () => {
  const s = make({ h: 27.5, n: 3, surface: 'cotton', hand: 20, motor: { on: true, speed: 8 } }, { g: 9.8 });
  run(s, 3);
  incline.reset(s);
  assert.deepEqual(s.ops, incline.createState().ops);
  assert.deepEqual(s.dyn, incline.createState().dyn);
  assert.equal(s.t, 0);
  assert.equal(s.params.g, 9.8);
  s.ops.motor.on = true;                                         // 新状态的 ops.motor 与别的状态不共享
  assert.equal(incline.createState().ops.motor.on, false);
});

test('数值保护：结果不是有限数时置 fault、不写任何状态', () => {
  const snap = (s) => JSON.stringify({ ops: s.ops, dyn: { ...s.dyn, fault: false }, t: s.t });
  for (const [what, breakIt] of [
    ['木块位置', (s) => { s.dyn.x = NaN; }],
    ['木块速度', (s) => { s.dyn.v = NaN; }],
    ['手的位置', (s) => { s.dyn.pull.x = NaN; }],
    ['电机速度', (s) => { s.ops.motor.speed = NaN; }],     // 目标位置算成 NaN（正常情况下 sanitize 会先把它夹回来）
    ['斜面高度', (s) => { s.ops.h = NaN; }],
    ['重力加速度', (s) => { s.params.g = NaN; }],
  ]) {
    const s = make({ motor: { on: true, speed: 4 } });
    run(s, 0.5);
    breakIt(s);
    const before = snap(s);
    assert.doesNotThrow(() => incline.step(s, H), what);
    assert.equal(s.dyn.fault, true, what);
    assert.equal(snap(s), before, `${what}：状态被改写了`);
    incline.sanitize(s);
    assert.equal(s.dyn.fault, true, what);                       // sanitize 不清除故障标志
    incline.reset(s);
    assert.equal(s.dyn.fault, false, what);                      // 重置后复位
  }
  const ok = make({ motor: { on: true } });
  run(ok, 1);
  assert.equal(ok.dyn.fault, false);                             // 正常推进不置位
  assert.equal(incline.createState().dyn.fault, false);
});

test('step：dt 不是正数时不推进，也不产生 NaN', () => {
  for (const dt of [0, -H, NaN, undefined]) {
    const s = make({ motor: { on: true } });
    run(s, 0.5);
    const before = JSON.stringify(s);
    assert.doesNotThrow(() => incline.step(s, dt));
    assert.equal(JSON.stringify(s), before);
    assert.equal(s.dyn.fault, false);
  }
});

// ───────────── 结论 ─────────────
// 规格 5.7 的操作顺序：木板 h = 10 / 20 / 30 各记一次（物重 1 N），h = 20 加 2 个、4 个钩码各记一次（物重 2 N、3 N），再换棉布重复。
const CASES = [
  { h: 10, n: 0, surface: 'wood' },      // 物重 1 N，倾斜程度 0.1
  { h: 20, n: 0, surface: 'wood' },      // 物重 1 N，倾斜程度 0.2
  { h: 30, n: 0, surface: 'wood' },      // 物重 1 N，倾斜程度 0.3
  { h: 20, n: 2, surface: 'wood' },      // 物重 2 N，同一倾斜程度
  { h: 20, n: 4, surface: 'wood' },      // 物重 3 N，同一倾斜程度
  { h: 10, n: 0, surface: 'cotton' },    // 换接触面
  { h: 20, n: 0, surface: 'cotton' },
  { h: 30, n: 0, surface: 'cotton' },
];
const states = (g) => CASES.map((c) => uniform(c, { g }, { minS: 30 }));
const dataSet = (g, noise) => states(g).map((s) => incline.capture(s, noise));
const lines = (c) => c.text.split('\n');
const lineOf = (c, head) => lines(c).find((l) => l.includes(head));
const rowErr = (r) => r.eta * (0.1 / Math.max(0.1, r.F - 0.1) + 0.1 / Math.max(0.1, r.hGain - 0.1) + 0.1 / Math.max(0.1, r.s - 0.1));   // 规格 5.6：一行效率的读数误差（一整格）
const kErr = (r) => kOf(r) * (0.1 / Math.max(0.1, r.hGain) + 0.1 / Math.max(0.1, r.s));   // 规格 5.6：一行 k 的读数误差（一整格）
const steepEnough = (lo, hi) => kOf(hi) - kOf(lo) >= 0.1 - kErr(lo) - kErr(hi);
const sameSteep = (a, b) => Math.abs(kOf(a) - kOf(b)) < 0.01 + kErr(a) + kErr(b);   // 规格 5.6 规则 3 的"同一倾斜程度"     // 规格 5.6 规则 2 的倾斜程度条件
/** 合成一行（显示值）：s、h′ 用 cm，F、G 用 N，eta 用 % */
const mkRow = (G, s, hGain, eta, F, surfaceLabel = '木板', status = '匀速') => ({
  G, hGain, s, F, Wu: quantize((G * hGain) / 100, 0.001, false), Wt: quantize((F * s) / 100, 0.001, false), eta, surfaceLabel, status, surface: surfaceLabel === '木板' ? 'wood' : 'cotton', k: hGain / s,
});
const kOf = (r) => r.hGain / r.s;                                 // 倾斜程度（规格 5.5：k = h′ / s）
const tolUp = (a, b) => 1 + ((a.eta + b.eta) / 2) * 0.05 / ((a.F + b.F) / 2);        // 规格 5.6 规则 2 的 η 容差（两行平均）
const tolSame = (a, b) => 1 + rowErr(a) + rowErr(b);  // 规格 5.6 规则 3 的容差（每行各自算）

test('结论：h = 10 / 20 / 30 三行 + 物重 2 N、3 N 两行 + 棉布三行 → 三条都成立（g = 10 / 9.8，误差开 / 关）', () => {
  for (const g of [10, 9.8]) for (const noise of [false, true]) {
    const rows = dataSet(g, noise);
    const c = incline.conclude(rows);
    const tag = `g=${g} noise=${noise}`;
    assert.equal(rows.length, 8, tag);
    assert.ok(rows.every((r) => r.status === '匀速'), tag);
    assert.equal(c.ok, true, `${tag}\n${c.text}`);
    assert.deepEqual(lines(c), ['数据支持：使用斜面不能省功。', '数据支持：斜面越陡，机械效率越高。', '数据支持：机械效率与物重无关。']);
    // 规格 §5.6（修订后）：所有行 0 < η < 100；k 相差 ≥ 0.1（扣掉两行 k 各自的读数误差）的一对里陡的那行 η 至少高 1 + η̄·0.05/F̄；
    // 同一倾斜程度（k 相差 < 0.01 + kErr₁ + kErr₂）下物重相差 ≥ 0.9 N 的两行 η 相差不超过 1 + e₁ + e₂；e、kErr 都按一整格读数误差算
    assert.ok(rows.every((r) => r.eta > 0 && r.eta < 100), tag);
    const [w10, w20, w30, w2, w4] = rows;
    assert.ok(w10.k < w20.k && w20.k < w30.k, `${tag} k: ${w10.k}, ${w20.k}, ${w30.k}`);
    assert.ok(w10.eta < w20.eta && w20.eta < w30.eta, `${tag} η: ${w10.eta}, ${w20.eta}, ${w30.eta}`);
    const steep = [[w10, w20], [w20, w30], [w10, w30]].filter(([lo, hi]) => steepEnough(lo, hi));
    assert.ok(steep.length >= 1, `${tag}：没有倾斜程度相差 0.1 的一对`);
    for (const [lo, hi] of steep) assert.ok(hi.eta - lo.eta >= tolUp(lo, hi), `${tag}：η ${lo.eta} → ${hi.eta}，容差 ${tolUp(lo, hi)}`);
    const heavy = [w20, w2, w4].flatMap((a, i, all) => all.slice(i + 1).map((b) => [a, b]))
      .filter(([a, b]) => sameSteep(a, b) && Math.abs(a.G - b.G) >= 0.9 - 1e-9);
    assert.ok(heavy.length >= 1, `${tag}：没有同一倾斜程度、物重相差 0.9 N 的一对（${[w20, w2, w4].map((r) => r.G)}）`);
    for (const [a, b] of heavy) assert.ok(Math.abs(a.eta - b.eta) <= tolSame(a, b), `${tag}：η ${a.eta} vs ${b.eta}，容差 ${tolSame(a, b)}`);
    assert.ok(Math.abs(w2.eta - w4.eta) <= tolSame(w2, w4), `${tag}：物重 2 N 与 3 N 的 η 相差 ${Math.abs(w2.eta - w4.eta)}，容差 ${tolSame(w2, w4)}`);
  }
});

test('结论：缺数据时对应那条不成立，其余两条不受影响', () => {
  const rows = dataSet(10, false);
  const pick = (...idx) => idx.map((i) => rows[i]);
  let c = incline.conclude(pick(3, 4));                           // 只有物重 2 N、3 N 两行：同一倾斜程度，判不了陡不陡
  assert.equal(c.ok, false);
  assert.match(lineOf(c, '不能省功'), /^数据支持：/);
  assert.match(lineOf(c, '斜面越陡'), /^还不能判断：斜面越陡，机械效率越高（.*倾斜程度.*）/);
  assert.match(lineOf(c, '与物重无关'), /^数据支持：/);
  c = incline.conclude(pick(0, 1, 2));                           // 只有三个高度：同一物重，判不了与物重有没有关系
  assert.equal(c.ok, false);
  assert.match(lineOf(c, '不能省功'), /^数据支持：/);
  assert.match(lineOf(c, '斜面越陡'), /^数据支持：/);
  assert.match(lineOf(c, '与物重无关'), /^还不能判断：机械效率与物重无关（.*物重.*）/);
  c = incline.conclude(pick(0, 2, 3, 4));                        // 缺 h = 20 的空木块那一行：三条仍成立
  assert.equal(c.ok, true, c.text);
  c = incline.conclude(pick(0, 1, 3, 4));                        // 缺 h = 30：木板只剩 0.1 与 0.2，棉布没有数据
  assert.equal(lineOf(c, '与物重无关'), '数据支持：机械效率与物重无关。');
  c = incline.conclude([]);                                      // 什么都没记
  assert.equal(c.ok, false);
  assert.equal(lines(c).filter((l) => l.startsWith('还不能判断')).length, 3);
  assert.equal(c.text.includes('另有'), false);
  assert.doesNotThrow(() => incline.conclude(undefined));
  assert.equal(incline.conclude(undefined).ok, false);
});

test('结论：数据与结论相悖时不成立；边界按规格 5.6 的"≥ / < / ≤"判', () => {
  const verdict = (rows) => lines(incline.conclude(rows)).map((l) => l.startsWith('数据支持'));
  const A = mkRow(2, 50, 10, 40, 1.0), B = mkRow(3, 50, 10, 40, 1.5);   // 同一倾斜程度 k = 0.2、物重相差 1 N、η 相同：规则 3 成立
  // 不能省功：所有行 0 < η < 100
  assert.deepEqual(verdict([A, B]), [true, false, true]);
  assert.deepEqual(verdict([A, B, mkRow(2, 50, 15, 50, 1.3)]), [true, true, true]);
  assert.deepEqual(verdict([A, B, mkRow(2, 50, 15, 0, 1.3)]), [false, false, true]);        // η = 0
  assert.deepEqual(verdict([A, B, mkRow(2, 50, 15, 100, 1.3)]), [false, true, true]);      // η = 100
  assert.deepEqual(verdict([A, B, mkRow(2, 50, 15, 100.5, 1.3)]), [false, true, true]);    // η > 100
  assert.deepEqual(verdict([A, B, mkRow(2, 50, 15, -1, 1.3)]), [false, false, true]);       // η < 0
  assert.deepEqual(verdict([A, B, mkRow(2, 50, 15, 99.9, 1.3), mkRow(2, 50, 5, 0.1, 0.6)]), [true, true, true]);
  // 越陡越高：同一接触面、同一物重，k 相差 ≥ 0.1（扣掉两行 k 各自的读数误差），陡的那行 η 至少高 1 + η̄·0.05/F̄
  // s = 50 cm 时 k 的读数误差是 k·(0.1/h′ + 0.1/50)：A 是 0.0024，h′ = H 的行是 0.002 + 0.00004·H；门槛 = 0.1 − 两者
  const C = (hGain, eta, F = 1.3) => mkRow(2, 50, hGain, eta, F);
  assert.deepEqual(verdict([A, B, C(15, 42.8)]), [true, true, true]);                       // η 差 2.8 = 容差 2.8：达标
  assert.deepEqual(verdict([A, B, C(15, 42.7)]), [true, false, true]);                      // η 差 2.7 < 容差 2.8
  assert.deepEqual(verdict([A, B, C(15, 30)]), [true, false, true]);                        // 越陡反而越低
  assert.deepEqual(verdict([A, B, C(14.6, 60)]), [true, false, true]);                      // k 相差 0.092 < 门槛 0.0950
  assert.deepEqual(verdict([A, B, C(14.75, 60)]), [true, false, true]);                     // k 相差 0.095 < 门槛 0.09501
  assert.deepEqual(verdict([A, B, C(14.76, 60)]), [true, true, true]);                      // k 相差 0.0952 ≥ 门槛 0.09501
  assert.deepEqual(verdict([A, B, C(15, 60)]), [true, true, true]);                        // k 相差恰为 0.1（浮点下是 0.0999…）
  assert.deepEqual(verdict([A, B, C(5, 20, 0.7)]), [true, true, true]);                    // 方向反过来：k 小的那行 η 低
  assert.deepEqual(verdict([A, B, mkRow(2, 50, 15, 60, 1.3, '棉布')]), [true, false, true]);   // 接触面不同
  assert.deepEqual(verdict([A, B, mkRow(4, 50, 15, 60, 2.6)]), [true, false, true]);           // 物重各不相同（2、3、4 N）
  // 与物重无关：同一接触面、k 相差 < 0.01 + kErr₁ + kErr₂、物重相差 ≥ 0.9 N，η 相差不超过 1 + e₁ + e₂
  // A 的 e = 40·(0.1/0.9 + 0.1/9.9 + 0.1/49.9) = 4.9287；F = 1.5、h′ = 10、s = 50 的行 e = η·0.08353
  const Bk = (hGain, eta, G = 3, F = 1.5) => mkRow(G, 50, hGain, eta, F);
  assert.deepEqual(verdict([A, Bk(10.5, 40)]), [true, false, true]);                        // k 相差 0.01 < 门槛 0.0148
  assert.deepEqual(verdict([A, Bk(10.74, 40)]), [true, false, true]);                       // k 相差 0.0148 < 门槛 0.01483
  assert.deepEqual(verdict([A, Bk(10.75, 40)]), [true, false, false]);                      // k 相差 0.015 ≥ 门槛 0.01483
  assert.deepEqual(verdict([A, Bk(10, 50.11)]), [true, false, true]);                       // η 差 10.11 ≤ 容差 10.115
  assert.deepEqual(verdict([A, Bk(10, 50.12)]), [true, false, false]);                      // η 差 10.12 > 容差 10.115
  assert.deepEqual(verdict([A, Bk(10, 40, 2.9)]), [true, false, true]);                     // 物重相差恰为 0.9 N：达标
  assert.deepEqual(verdict([A, Bk(10, 40, 2.89)]), [true, false, false]);                   // 物重相差 0.89 N < 0.9 N
  const g98 = (G, F) => mkRow(G, 50, 10, 39.2, F);                                          // g = 9.8 的物重
  assert.deepEqual(verdict([g98(0.98, 0.5), g98(1.47, 0.7)]), [true, false, false]);        // 相邻两个钩码只差 0.49 N
  assert.deepEqual(verdict([g98(0.98, 0.5), g98(1.96, 1.0)]), [true, false, true]);         // 差两个钩码 0.98 N
  assert.deepEqual(verdict([A, mkRow(3, 50, 10, 40, 1.5, '棉布')]), [true, false, false]);  // 接触面不同
  assert.deepEqual(verdict([mkRow(2, 50, 10, 40, 1.0), mkRow(2, 50, 10, 40, 1.0)]), [true, false, false]);   // 物重相同
});

test('结论：不是匀速的行不计入，并写出被排除的行数', () => {
  const rows = dataSet(10, false);
  const odd = ['静止', '加速', '减速', '已到终点'].map((status) => ({ ...rows[0], status }));
  const c = incline.conclude([...rows, ...odd]);
  assert.equal(c.ok, true);
  assert.equal(lines(c).length, 4);
  assert.match(lines(c)[3], /^另有 4 组不是匀速，未计入。$/);
  const mixed = incline.conclude([rows[0], odd[0], rows[3], rows[4]]);
  assert.equal(mixed.ok, false);                                 // 匀速行里没有倾斜程度相差 0.1 的两行
  assert.match(mixed.text, /另有 1 组不是匀速，未计入。$/);
  const broken = incline.conclude([...rows, { ...rows[0], F: NaN }, { ...rows[0], G: 'x' }, { ...rows[0], s: 0 }, { ...rows[0], eta: undefined }]);
  assert.equal(broken.ok, true);                                 // 数值坏掉的行不计入、也不抛错，算进"另有 N 组"里
  assert.equal(lines(broken).length, 4);
  assert.match(lines(broken)[3], /^另有 4 组不是匀速，未计入。$/);
});

test('结论：规则 3 的容差按每行各自的读数误差算——旧的两行平均会低估轻的那行（实测 g = 10、木板、h = 30、读数误差打开）', () => {
  // 实测：空木块 F 读成 0.5 N（真值 0.586 N）、η 读成 60%；4 个钩码 F 读成 1.7 N、η 读成 52.9%
  const light = mkRow(1, 30, 9, 60, 0.5), heavy = mkRow(3, 30, 9, 52.9, 1.7);
  const diff = Math.abs(light.eta - heavy.eta);
  const oldTol = 2 * ((light.eta + heavy.eta) / 2) * 0.05 / ((light.F + heavy.F) / 2) + 1;   // 旧公式（两行平均）
  near(diff, 7.1, 1e-9);
  near(oldTol, 6.132, 0.001);
  near(rowErr(light), 15.875, 0.001);                          // 轻的那行：F 只有 0.5 N，一格读数误差就是 16 个百分点
  near(rowErr(heavy), 4.078, 0.001);
  near(tolSame(light, heavy), 20.952, 0.001);
  assert.ok(diff > oldTol, '旧公式判成超过容差');
  assert.ok(diff <= tolSame(light, heavy), '新公式判成没超过');
  const c = incline.conclude([light, heavy]);
  assert.equal(lineOf(c, '不能省功'), '数据支持：使用斜面不能省功。');
  assert.equal(lineOf(c, '与物重无关'), '数据支持：机械效率与物重无关。');
  assert.match(lineOf(c, '斜面越陡'), /^还不能判断：/);          // 物重不同，判不了陡不陡
});

test('结论：规则 2 的倾斜程度差扣掉两行 k 各自的读数误差——实测 0.0967（h = 20 对 h = 30、读数误差打开）也达标', () => {
  // 实测 g = 10、木板、4 个钩码：h = 20 读成 h′ = 6.1 cm（k = 0.2033），h = 30 读成 h′ = 9.0 cm（k = 0.3）
  const lo = mkRow(3, 30, 6.1, 40.7, 1.5), hi = mkRow(3, 30, 9, 52.9, 1.7);
  near(hi.k - lo.k, 0.0967, 0.0001);                          // 名义上差 0.1，取整后只有 0.0967
  assert.ok(hi.k - lo.k < 0.1 - 1e-9, '旧门槛（≥ 0.1）不达标');
  near(kErr(lo), 0.0040, 0.0001); near(kErr(hi), 0.0043, 0.0001);
  assert.ok(steepEnough(lo, hi), '新门槛 0.1 − 0.0040 − 0.0043 = 0.0917：达标');
  assert.ok(hi.eta - lo.eta >= tolUp(lo, hi), 'η 条件照旧');
  const c = incline.conclude([lo, hi]);
  assert.equal(lineOf(c, '不能省功'), '数据支持：使用斜面不能省功。');
  assert.equal(lineOf(c, '斜面越陡'), '数据支持：斜面越陡，机械效率越高。');
  assert.match(lineOf(c, '与物重无关'), /^还不能判断：/);        // 物重相同，判不了与物重有没有关系
});

test('结论：g = 9.8 时 0 个与 2 个钩码（物重 0.98 N 与 1.96 N，差 0.98 N ≥ 0.9 N）规则 3 成立（误差开 / 关）', () => {
  for (const noise of [false, true]) {
    const rows = [0, 2].map((n) => incline.capture(uniform({ h: 20, n, surface: 'wood' }, { g: 9.8 }, { minS: 30 }), noise));
    const [a, b] = rows;
    const tag = `noise=${noise}`;
    near(a.G, 0.98, 1e-12, `${tag} G: `); near(b.G, 1.96, 1e-12, `${tag} G: `);
    assert.ok(Math.abs(a.G - b.G) >= 0.9 - 1e-9 && Math.abs(a.G - b.G) < 1 - 1e-9, `${tag}：旧的 1 N 门槛过不去`);
    assert.ok(sameSteep(a, b), `${tag} k: ${a.k}, ${b.k}`);
    assert.ok(Math.abs(a.eta - b.eta) <= tolSame(a, b), `${tag}：η ${a.eta} vs ${b.eta}，容差 ${tolSame(a, b)}`);
    const c = incline.conclude(rows);
    assert.equal(lineOf(c, '不能省功'), '数据支持：使用斜面不能省功。', tag);
    assert.equal(lineOf(c, '与物重无关'), '数据支持：机械效率与物重无关。', tag);
    assert.match(lineOf(c, '斜面越陡'), /^还不能判断：/, tag);   // 同一倾斜程度，判不了陡不陡
  }
});

test('结论：规则 3 的容差按一整格读数误差算——半格前提会拒绝的实测配对（g = 9.8、棉布、h = 28.5、0 个对 3 个钩码、读数误差打开）现在成立', () => {
  const rows = [0, 3].map((n) => incline.capture(uniform({ h: 28.5, n, surface: 'cotton' }, { g: 9.8 }, { minS: 30 }), true));
  const [a, b] = rows;
  const half = (r) => r.eta * (0.05 / Math.max(0.05, r.F - 0.05) + 0.05 / Math.max(0.05, r.hGain - 0.05) + 0.05 / Math.max(0.05, r.s - 0.05));   // 半格前提
  const diff = Math.abs(a.eta - b.eta);
  near(a.F, 0.8, 1e-9); near(b.F, 1.7, 1e-9);                 // 空木块的真值 0.70 N 读成 0.8 N：偏了将近一整格
  near(diff, 6.2, 0.001);
  near(1 + half(a) + half(b), 5.115, 0.001);
  near(tolSame(a, b), 9.643, 0.001);
  assert.ok(diff > 1 + half(a) + half(b), `半格前提：η 差 ${diff} 超过容差 ${1 + half(a) + half(b)}`);
  assert.ok(diff <= tolSame(a, b), `一整格：η 差 ${diff} 不超过容差 ${tolSame(a, b)}`);
  assert.equal(lineOf(incline.conclude(rows), '与物重无关'), '数据支持：机械效率与物重无关。');
});

test('结论：同一高度、不同记录位置的两行 k 只差在取整上（实测 0.0106），按"同一倾斜程度"处理', () => {
  // g = 10、木板、h = 20：2 个钩码刚进匀速就记（s = 8.3 cm，h′ 读成 1.6 cm），4 个钩码走到 s = 30 cm 再记（h′ 读成 6.1 cm）
  const a = incline.capture(uniform({ h: 20, n: 2, surface: 'wood' }, {}, { speed: 8 }), true);
  const b = incline.capture(uniform({ h: 20, n: 4, surface: 'wood' }, {}, { minS: 30 }), true);
  near(a.s, 8.3, 1e-9); near(b.s, 30, 1e-9);
  near(Math.abs(a.k - b.k), 0.0106, 0.0001);                // 两行的 k 真值都是 0.2
  assert.ok(Math.abs(a.k - b.k) >= 0.01 - 1e-9, '硬 0.01 的旧写法判成不同倾斜程度');
  assert.ok(sameSteep(a, b), `新写法：0.01 + kErr₁ + kErr₂ = ${0.01 + kErr(a) + kErr(b)}`);
  assert.ok(Math.abs(a.eta - b.eta) <= tolSame(a, b));
  assert.equal(lineOf(incline.conclude([a, b]), '与物重无关'), '数据支持：机械效率与物重无关。');
});
