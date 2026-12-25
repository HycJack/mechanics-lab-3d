// 滑动摩擦力内核（src/sim/friction.js）的单测。
// 期望值按规格 4.3–4.6 的公式独立算出（μ、m、K、L₀ 直接取规格 3.2 的数字），不调用被测代码生成。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as friction from '../src/sim/friction.js';
import { quantize } from '../src/core/instruments.js';

const H = 1 / 240;                                   // 运行时固定步长（s）
const MU = { wood: 0.3, cotton: 0.45, towel: 0.6 };  // 动摩擦因数（规格 3.2）
const K = 100, L0 = 0.12, F_MAX = 5;                 // 测力计：劲度系数、原长、量程
const mass = (n) => 0.1 + 0.05 * n;                  // kg
const normal = (n, g) => mass(n) * g;                // N
const kinetic = (surface, n, g) => MU[surface] * normal(n, g);     // 滑动摩擦力 μk·N
const statics = (surface, n, g) => 1.25 * kinetic(surface, n, g);  // 最大静摩擦力 μs·N
const near = (got, want, tol, what = '') => assert.ok(Math.abs(got - want) <= tol, `${what}期望 ${want}，实际 ${got}（容差 ${tol}）`);

/** 推进 seconds 秒（固定步长） */
const run = (s, seconds) => { for (let i = 0; i < Math.round(seconds / H); i++) friction.step(s, H); return s; };
/** 造一个状态：ops / params 与默认值合并后过 sanitize */
const make = (ops = {}, params = {}) => {
  const s = friction.createState();
  Object.assign(s.params, params);
  const { motor, ...rest } = ops;
  Object.assign(s.ops, rest);
  if (motor) s.ops.motor = { ...s.ops.motor, ...motor };
  friction.sanitize(s);
  return s;
};
const val = (s, key, noise = false) => friction.readouts(s, noise).find((r) => r.key === key).value;
/** 打开电机拖到匀速（最多 max 秒），返回状态 */
const uniform = (ops = {}, params = {}, max = 20) => {
  const s = make({ ...ops, motor: { on: true, speed: 4, ...(ops.motor || {}) } }, params);
  for (let i = 0; i < Math.round(max / H) && friction.status(s) !== '匀速'; i++) friction.step(s, H);
  assert.equal(friction.status(s), '匀速', `${max} s 内没有达到匀速：${JSON.stringify(ops)} ${JSON.stringify(params)}`);
  return s;
};
/** 匀速时读数应等于"精确的 μk·N 按量具模型取整" */
const steadyReading = (surface, n, g, noise) => quantize(kinetic(surface, n, g), 0.1, noise);
/** 状态里有没有非有限数 */
const noBadNumber = (o) => !JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? '__BAD__' : v)).includes('__BAD__');

test('常量与初始状态', () => {
  assert.equal(friction.X_MIN, 0.10);
  assert.equal(friction.X_MAX, 0.70);
  assert.equal(friction.X0, 0.10);
  assert.equal(friction.HAND_MIN, 0.12);
  assert.equal(friction.HAND_MAX, 0.17);
  const s = friction.createState();
  assert.deepEqual(s.params, { g: 10 });
  assert.deepEqual(s.ops, { n: 0, face: 'flat', surface: 'wood', hand: 22, motor: { on: false, speed: 4 } });
  assert.deepEqual(s.dyn, { x: 0.10, v: 0, a: 0, F: 0, pull: { x: 0.22, v: 0 }, still: 0, fault: false });
  assert.equal(s.t, 0);
  assert.equal(friction.status(s), '静止');
  s.ops.motor.on = true;                              // 两个状态的 motor 互不共享
  assert.equal(friction.createState().ops.motor.on, false);
});

test('匀速拖动：电机打开 4 s 后木块匀速，F = μk·N', () => {
  const s = make({ motor: { on: true, speed: 4 } });
  run(s, 4);
  assert.equal(friction.status(s), '匀速');
  near(s.dyn.F, kinetic('wood', 0, 10), 0.01, 'F: ');
  near(s.dyn.v * 100, 4, 0.01, 'v: ');                 // 木块跟着电机匀速
  near(s.dyn.pull.v * 100, 4, 0.01, '手的速度: ');
  assert.ok(s.dyn.x > 0.2 && s.dyn.x < 0.3, `x = ${s.dyn.x}`);   // 4 s × 4 cm/s = 16 cm 上下
  near(val(s, 'F'), 0.3, 1e-9);
  near(val(s, 'v'), 4, 1e-9);
  assert.equal(friction.status(run(s, 3)), '匀速');     // 之后一直保持
});

test('匀速拖动：各接触面 × 钩码 × 速度 × g 都收敛到 F = μk·N（±0.01 N），手与木块的距离始终在 [0.12, 0.17]', () => {
  let slowest = 0;
  for (const g of [10, 9.8]) for (const surface of ['wood', 'cotton', 'towel']) for (const n of [0, 1, 2, 3, 4]) for (const speed of [4, 8]) {
    const s = make({ n, surface, motor: { on: true, speed } }, { g });
    let minD = Infinity, maxD = -Infinity, t = 0;
    while (friction.status(s) !== '匀速' && t < 20) {
      friction.step(s, H); t += H;
      const d = s.dyn.pull.x - s.dyn.x;
      minD = Math.min(minD, d); maxD = Math.max(maxD, d);
    }
    const tag = `g=${g} ${surface} n=${n} v=${speed}`;
    assert.equal(friction.status(s), '匀速', `${tag}：20 s 内没有匀速`);
    slowest = Math.max(slowest, t);
    near(s.dyn.F, kinetic(surface, n, g), 0.01, `${tag} F: `);
    near(s.dyn.v * 100, speed, 0.5, `${tag} v: `);              // 刚判匀速：|a| ≤ 0.02 m/s²，速度还可以差一点点
    assert.ok(minD >= 0.12 - 1e-12 && maxD <= 0.17 + 1e-12, `${tag}：距离 ${minD}–${maxD}`);
    assert.ok(s.dyn.F <= F_MAX);
    run(s, 2);                                                   // 再走 2 s：速度追平电机，示数更贴近 μk·N
    assert.equal(friction.status(s), '匀速', `${tag}：2 s 后不再匀速`);
    near(s.dyn.F, kinetic(surface, n, g), 0.01, `${tag} 2 s 后 F: `);
    near(s.dyn.v * 100, speed, 0.01, `${tag} 2 s 后 v: `);
  }
  // 慢速（2 cm/s）：毛巾上压 3 个以上钩码会黏滑（见下一条），其余组合都能匀速并保持住
  for (const g of [10, 9.8]) for (const surface of ['wood', 'cotton', 'towel']) for (const n of surface === 'towel' ? [0, 1, 2] : [0, 1, 2, 3, 4]) {
    const s = make({ n, surface, motor: { on: true, speed: 2 } }, { g });
    const tag = `g=${g} ${surface} n=${n} v=2`;
    let t = 0;
    while (friction.status(s) !== '匀速' && t < 20) { friction.step(s, H); t += H; }
    assert.equal(friction.status(s), '匀速', `${tag}：20 s 内没有匀速`);
    run(s, 3);                                                   // 再走 3 s：一直保持匀速
    assert.equal(friction.status(s), '匀速', `${tag}：3 s 后不再匀速`);
    near(s.dyn.F, kinetic(surface, n, g), 0.01, `${tag} F: `);
    near(s.dyn.v * 100, 2, 0.01, `${tag} v: `);
    const d = s.dyn.pull.x - s.dyn.x;
    assert.ok(d >= 0.12 - 1e-12 && d <= 0.17 + 1e-12, `${tag}：距离 ${d}`);
  }
  assert.ok(slowest < 20);
});

test('慢速 + 毛巾 + 3–4 个钩码：黏滑（走走停停），到不了匀速——规格给定的模型在这一点上的固有行为', () => {
  for (const g of [10, 9.8]) for (const n of [3, 4]) {
    const s = make({ n, surface: 'towel', motor: { on: true, speed: 2 } }, { g });
    run(s, 3);                                                   // 先让测力计拉长、木块动起来
    const x3 = s.dyn.x;
    const seen = new Set();
    let stops = 0, wasMoving = false;
    for (let i = 0; i < 5 / H; i++) {
      friction.step(s, H);
      const moving = s.dyn.v > 0;
      if (wasMoving && !moving) stops++;
      wasMoving = moving;
      seen.add(friction.status(s));
    }
    const tag = `g=${g} n=${n}`;
    assert.ok(!seen.has('匀速'), `${tag}：${[...seen]}`);
    assert.ok(stops >= 5, `${tag}：只停了 ${stops} 次`);
    assert.ok(seen.has('静止') && seen.has('加速') && seen.has('减速'), `${tag}：${[...seen]}`);
    near((s.dyn.x - x3) / 5, 0.02, 0.001, `${tag} 平均速度: `);    // 平均下来仍是 2 cm/s
  }
});

test('到终点：电机自动关，目标退回手的位置，读数不再爬升', () => {
  const s = make({ motor: { on: true, speed: 4 } });
  let t = 0;
  while (friction.status(s) !== '已到终点' && t < 30) { friction.step(s, H); t += H; }
  assert.equal(friction.status(s), '已到终点');
  assert.ok(t > 14 && t < 18, `走了 ${t} s`);              // 60 cm ÷ 4 cm/s = 15 s
  assert.equal(s.dyn.x, 0.70);
  assert.equal(s.dyn.v, 0);
  assert.equal(s.ops.motor.on, false);
  near(s.ops.hand, s.dyn.pull.x * 100, 1e-9, '目标: ');   // 目标退回手的位置
  const hand = s.dyn.pull.x, F0 = s.dyn.F;
  near(F0, kinetic('wood', 0, 10), 0.01, '到终点时的 F: ');
  run(s, 2);
  assert.equal(s.ops.motor.on, false);
  near(s.dyn.pull.x, hand, 1e-12, '手不再前进: ');
  assert.ok(s.dyn.F <= F0 + 1e-9, `读数爬升了：${F0} → ${s.dyn.F}`);
  near(s.dyn.F, F0, 1e-6, '读数保持: ');                   // 手补上了木块被终点截掉的那一段，停稳后的拉力不变
  assert.equal(s.dyn.x, 0.70);
  near(val(s, 'F'), 0.3, 1e-9);
});

test('到终点：停稳后的拉力 = 匀速时的拉力，读数不掉（压线的组合也不掉一格）', () => {
  // 棉布 n = 0、木板 n = 1（0.45 N）、木板 n = 3（0.75 N）、棉布 n = 4（1.35 N）都压在两格正中间：
  // 终点挡板截掉木块最后一步的一部分时，示数哪怕低 0.003 N 也会掉到下一格
  for (const [surface, n, speed] of [['cotton', 0, 8], ['wood', 1, 8], ['cotton', 4, 8], ['wood', 3, 4], ['cotton', 0, 2], ['wood', 0, 8], ['towel', 4, 8]]) {
    const s = make({ n, surface, motor: { on: true, speed } });
    let t = 0;
    while (friction.status(s) !== '匀速' && t < 20) { friction.step(s, H); t += H; }
    const tag = `${surface} n=${n} v=${speed}`;
    assert.equal(friction.status(s), '匀速', `${tag}：20 s 内没有匀速`);
    while (friction.status(s) !== '已到终点' && t < 60) { friction.step(s, H); t += H; }
    assert.equal(friction.status(s), '已到终点', `${tag}：60 s 内没有到终点`);
    run(s, 1);
    assert.equal(s.ops.motor.on, false, tag);
    near(s.ops.hand, s.dyn.pull.x * 100, 1e-9, `${tag} 目标: `);
    near(s.dyn.F, kinetic(surface, n, 10), 1e-6, `${tag} 停稳后的 F: `);
    for (const noise of [false, true]) {
      assert.equal(val(s, 'F', noise), steadyReading(surface, n, 10, noise), `${tag} noise=${noise}：停稳读数 ${val(s, 'F', noise)} ≠ 匀速读数 ${steadyReading(surface, n, 10, noise)}`);
    }
    const d = s.dyn.pull.x - s.dyn.x;
    assert.ok(d >= 0.12 - 1e-12 && d <= 0.17 + 1e-12, `${tag}：距离 ${d}`);
  }
});

test('静摩擦：F ≤ μs·N 时木块不动', () => {
  for (const g of [10, 9.8]) for (const surface of ['wood', 'cotton', 'towel']) for (const n of [0, 4]) {
    const s = make({ n, surface }, { g });
    const F = statics(surface, n, g) - 0.001;              // 比最大静摩擦力小 0.001 N
    s.dyn.pull.x = 0.10 + L0 + F / K; s.ops.hand = s.dyn.pull.x * 100;
    run(s, 1);
    const tag = `g=${g} ${surface} n=${n}`;
    assert.equal(s.dyn.x, 0.10, tag);
    assert.equal(s.dyn.v, 0, tag);
    assert.equal(s.dyn.a, 0, tag);
    near(s.dyn.F, F, 1e-9, `${tag} F: `);
    assert.equal(friction.status(s), '静止', tag);
  }
});

test('静摩擦阈值：F 超过 μs·N 就开始滑；滑起来按动摩擦力算；手不动时滑到拉力不超过 μs·N 就停', () => {
  for (const [surface, n] of [['wood', 0], ['cotton', 2], ['towel', 4]]) {
    const s = make({ n, surface });
    const fs = statics(surface, n, 10), fk = kinetic(surface, n, 10);
    const setHand = (F) => { s.dyn.pull.x = 0.10 + L0 + F / K; s.ops.hand = s.dyn.pull.x * 100; };
    setHand(fs - 1e-6);
    run(s, 0.5);
    assert.equal(s.dyn.v, 0, `${surface} n=${n}`);
    setHand(fs + 1e-6);                                    // 超过 1e-6 N：开始滑
    friction.step(s, H);
    assert.ok(s.dyn.v > 0 && s.dyn.a > 0, `${surface} n=${n}：没有滑动`);
    near(s.dyn.a, (fs + 1e-6 - fk) / mass(n), 1e-6, 'a = (F − μk·N) / m: ');   // m·a = F − μk·N
    run(s, 2);
    assert.equal(s.dyn.v, 0);
    assert.equal(s.dyn.a, 0);
    assert.ok(s.dyn.x > 0.10 && s.dyn.x < 0.11, `x = ${s.dyn.x}`);
    assert.ok(s.dyn.F <= fs + 1e-9 && s.dyn.F > fk - 0.3, `F = ${s.dyn.F}`);
    assert.equal(friction.status(s), '静止');
  }
});

test('真实路径的阈值：电机慢拉，F 升到刚超过 μs·N 的那一步木块开始动', () => {
  const s = make({ n: 4, surface: 'towel' });              // μs·N = 2.25 N，μk·N = 1.8 N
  const fs = statics('towel', 4, 10);
  s.ops.motor = { on: true, speed: 2 };
  // 拉到目标比阈值低 0.06 N 就松手（2 cm/s 时阻尼项约 0.05 N，不会提前超过阈值）
  while (s.ops.hand < 22 + (fs - 0.06) - 1e-9) friction.step(s, H);
  s.ops.motor.on = false;
  run(s, 5);                                               // 手按低通（τ = 0.12 s）靠上目标
  assert.equal(s.dyn.x, 0.10);
  assert.equal(s.dyn.v, 0);
  near(s.dyn.F, (s.ops.hand - 22) * (K / 100), 1e-9);      // 手停在哪里，示数就是 K·(d − L₀)
  assert.ok(s.dyn.F < fs - 0.05);
  s.ops.motor.on = true;                                   // 再开电机：记下木块第一次有速度的那一步
  let steps = 0;
  while (s.dyn.v === 0 && steps < 240) { friction.step(s, H); steps++; }
  assert.ok(s.dyn.v > 0, '木块没有动');
  assert.ok(s.dyn.F > fs, `起步时的 F = ${s.dyn.F} 应大于 ${fs}`);
  assert.ok(s.dyn.F < fs + 0.03, `起步时的 F = ${s.dyn.F} 离阈值太远`);
});

test('静止：静摩擦顶住时速度归零，不会以残速蠕动', () => {
  const s = make();
  s.dyn.v = 9e-5;                                          // 低于 V_EPS 的残速（0.009 cm/s），手在原长处
  run(s, 1);
  assert.equal(s.dyn.v, 0);
  assert.equal(s.dyn.x, 0.10);
});

test('手动：手放到 x + d 时 F = K·(d − 0.12)，木块不动', () => {
  for (const [surface, n, ds] of [['towel', 4, [12, 12.5, 13, 14]], ['wood', 4, [12, 13]]]) {   // μs·N ≥ 1.125 N
    for (const d of ds) {
      const s = make({ n, surface, hand: 10 + d });
      run(s, 5);
      const tag = `${surface} d=${d}`;
      near(s.dyn.F, K * (d / 100 - L0), 1e-9, `${tag} F: `);
      assert.equal(s.dyn.x, 0.10, tag);
      assert.equal(friction.status(s), '静止', tag);
      near(val(s, 'F'), K * (d / 100 - L0), 1e-9, `${tag} 读数: `);
    }
  }
});

test('手动：手在 [x + 12, x + 17] 之外被夹回', () => {
  assert.equal(make({ hand: 10 }).ops.hand, 22);
  assert.equal(make({ hand: 40 }).ops.hand, 27);
  assert.equal(make({ hand: 22 }).ops.hand, 22);
  assert.equal(make({ hand: 27 }).ops.hand, 27);
  const s = make();
  friction.place(s, 0.50);                                 // 木块在 0.50 m：范围跟着木块走
  s.ops.hand = 50; friction.sanitize(s); assert.equal(s.ops.hand, 62);
  s.ops.hand = 90; friction.sanitize(s); assert.equal(s.ops.hand, 67);
  s.ops.hand = 64.5; friction.sanitize(s); assert.equal(s.ops.hand, 64.5);
});

test('place：把木块推回起点，手跟到 22 cm；越界夹回', () => {
  const s = make({ n: 2, surface: 'cotton', motor: { on: true, speed: 8 } });
  run(s, 3);
  assert.ok(s.dyn.x > 0.25 && s.dyn.v > 0);
  friction.place(s, 0.10);
  assert.equal(s.dyn.x, 0.10);
  assert.equal(s.dyn.v, 0);
  assert.equal(s.dyn.a, 0);
  assert.equal(s.dyn.F, 0);                                // 测力计回到原长，读数归零
  assert.deepEqual(s.dyn.pull, { x: 0.22, v: 0 });
  assert.equal(s.ops.hand, 22);
  assert.equal(friction.status(s), '静止');
  assert.equal(val(s, 'F'), 0);
  assert.equal(s.ops.motor.on, true);                      // 电机还开着：木块会从新位置接着走
  run(s, 1);
  assert.ok(s.dyn.x > 0.10);
  assert.equal(friction.place(s, 5).dyn.x, 0.70);          // 夹回范围
  assert.equal(friction.status(s), '已到终点');
  near(s.ops.hand, 82, 1e-9);
  assert.equal(friction.place(s, -1).dyn.x, 0.10);
  assert.equal(friction.place(s, 0.43).dyn.x, 0.43);
  near(s.ops.hand, 55, 1e-9);
  near(s.dyn.pull.x, 0.55, 1e-12);
  assert.equal(friction.place(s, NaN).dyn.x, 0.10);        // 非法位置：回到起点
  assert.equal(friction.place(s, undefined).dyn.x, 0.10);
  assert.equal(friction.place(s, 'abc').dyn.x, 0.10);
  assert.equal(s.ops.hand, 22);
  assert.equal(friction.place(s, '0.43').dyn.x, 0.43);      // 数字字符串照收（与 sanitize 一致）
  near(s.ops.hand, 55, 1e-9);
  assert.equal(friction.place(s, '5').dyn.x, 0.70);
  assert.equal(friction.place(s, '-1').dyn.x, 0.10);
  assert.equal(friction.place(s, '').dyn.x, 0.10);
  assert.equal(friction.place(s, null).dyn.x, 0.10);
});

test('木块冲向静止的手：测力计受压时是刚性杆，手被顶回去，读数为 0', () => {
  const s = make();
  s.dyn.v = 1;                                             // 木块以 1 m/s 冲向 12 cm 处的手
  friction.step(s, H);
  near(s.dyn.pull.x - s.dyn.x, 0.12, 1e-12);               // 手被顶到原长处
  near(s.dyn.pull.v, s.dyn.v, 1e-9);                       // 手跟着木块走
  near(s.dyn.F, 0, 1e-9);                                  // 测力计不推木块
  near(s.dyn.v, 1 - MU.wood * 10 * H, 1e-9);               // 只受动摩擦力：a = −μk·g
  near(s.dyn.x, 0.10 + (1 - MU.wood * 10 * H) * H, 1e-12);
  run(s, 0.5);
  assert.equal(s.dyn.v, 0);
  assert.equal(friction.status(s), '静止');
  near(s.dyn.F, 0, 1e-9);
  near(s.dyn.pull.x - s.dyn.x, 0.12, 1e-12);
  near(s.ops.hand, s.dyn.x * 100 + 12, 1e-9);              // 目标跟着木块
  assert.ok(s.dyn.x > 0.2 && s.dyn.x < 0.3, `x = ${s.dyn.x}`);   // 1 m/s、3 m/s²：约 16.7 cm
});

test('猛拉手到最远：手与木块的距离始终在 [0.12, 0.17]，示数不超过量程', () => {
  const s = make({ hand: 27 });                            // 手直接拉到 x + 17 cm
  let minD = Infinity, maxD = -Infinity, maxF = 0, maxV = 0, pushed = 0;
  for (let i = 0; i < 3 / H; i++) {
    const before = s.dyn.pull.x;
    friction.step(s, H);
    const d = s.dyn.pull.x - s.dyn.x;
    minD = Math.min(minD, d); maxD = Math.max(maxD, d);
    maxF = Math.max(maxF, s.dyn.F); maxV = Math.max(maxV, s.dyn.v);
    if (s.dyn.pull.x > before + 1e-6) pushed++;
  }
  assert.ok(maxD <= 0.17 + 1e-12 && minD >= 0.12 - 1e-12, `d ∈ [${minD}, ${maxD}]`);
  assert.ok(maxF > statics('wood', 0, 10) && maxF <= F_MAX, `maxF = ${maxF}`);   // 确实猛拉过
  assert.ok(maxV > 0.2, `木块最高速度 ${maxV}`);           // 确实冲过了手
  assert.ok(pushed > 10, `手只被顶了 ${pushed} 步`);
  assert.equal(s.dyn.v, 0);
  assert.equal(friction.status(s), '静止');
  assert.ok(s.dyn.x > 0.10 && s.dyn.x < 0.70);
  assert.ok(s.dyn.F <= statics('wood', 0, 10) + 1e-9);
});

test('status：已到终点 / 静止 / 加速 / 减速 / 匀速', () => {
  const s = make();
  const set = (dyn) => Object.assign(s.dyn, dyn);
  set({ x: 0.10, v: 0, a: 0, still: 0 });
  assert.equal(friction.status(s), '静止');
  set({ v: 0.004 }); assert.equal(friction.status(s), '静止');             // 0.4 cm/s < 0.5 cm/s
  set({ v: 0.005 }); assert.equal(friction.status(s), '加速');             // 0.5 cm/s：动了，但还没匀速满 0.4 s
  set({ v: 0.04, a: 0.021, still: 0 }); assert.equal(friction.status(s), '加速');
  set({ a: -0.021 }); assert.equal(friction.status(s), '减速');
  set({ a: 0.02, still: 0.39 }); assert.equal(friction.status(s), '加速');  // 正好在容差上、但还差 0.01 s
  set({ still: 0.4 }); assert.equal(friction.status(s), '匀速');
  set({ a: -0.02, still: 1 }); assert.equal(friction.status(s), '匀速');
  set({ a: -0.001, still: 0.2 }); assert.equal(friction.status(s), '减速'); // 容差内、尚未满 0.4 s：按 a 的方向报
  set({ x: 0.70 }); assert.equal(friction.status(s), '已到终点');
  // 真实路径
  const r = make({ motor: { on: true, speed: 4 } });
  const seen = new Set();
  for (let i = 0; i < 4 / H; i++) { friction.step(r, H); seen.add(friction.status(r)); }
  assert.ok(seen.has('静止') && seen.has('加速') && seen.has('匀速'), [...seen].join(','));   // 起步时冲过头再回落，会经过"减速"
  r.ops.motor.on = false;                                 // 松手：木块减速直到停下
  const seen2 = new Set();
  for (let i = 0; i < 2 / H; i++) { friction.step(r, H); seen2.add(friction.status(r)); }
  assert.ok(seen2.has('减速') && seen2.has('静止'), [...seen2].join(','));
  assert.equal(r.dyn.v, 0);
});

test('readouts：key 顺序 F, v, N, m, area, surfaceLabel, status；单位与位数', () => {
  const s = make({ n: 2, face: 'side', surface: 'cotton' });
  const list = friction.readouts(s);
  assert.deepEqual(list.map((r) => r.key), ['F', 'v', 'N', 'm', 'area', 'surfaceLabel', 'status']);
  assert.deepEqual(list.map((r) => [r.label, r.unit, r.digits]), [
    ['测力计示数 F', 'N', 1], ['速度 v', 'cm/s', 1], ['压力 N', 'N', 2], ['质量 m', 'g', 0], ['接触面积', 'cm²', 0],
    ['接触面', undefined, undefined], ['状态', undefined, undefined],
  ]);
  const by = Object.fromEntries(list.map((r) => [r.key, r]));
  assert.equal(by.F.value, 0); assert.equal(by.v.value, 0);
  assert.equal(by.N.value, 2); assert.equal(by.m.value, 200); assert.equal(by.area.value, 24);
  assert.equal(by.surfaceLabel.text, '棉布'); assert.equal(by.status.text, '静止');
  assert.equal(by.F.text, undefined); assert.equal(by.status.value, undefined);
  const t = make({ n: 1, face: 'flat', surface: 'towel' }, { g: 9.8 });
  near(val(t, 'N'), 1.47, 1e-9); near(val(t, 'm'), 150, 1e-9); near(val(t, 'area'), 40, 1e-9);
  const u = uniform({ motor: { on: true, speed: 8 } });
  near(val(u, 'v'), 8, 1e-9); near(val(u, 'F'), 0.3, 1e-9);               // 速度按 cm/s 显示
});

test('读数误差：打开时 F 的显示值落在真值 ±0.1 N 内；N、m、area、v 不带误差', () => {
  for (const g of [10, 9.8]) for (const surface of ['wood', 'cotton', 'towel']) for (const n of [0, 1, 2, 3, 4]) {
    const s = uniform({ n, surface }, { g });
    const trueF = kinetic(surface, n, g);
    const clean = val(s, 'F', false), noisy = val(s, 'F', true);
    const tag = `g=${g} ${surface} n=${n}`;
    near(clean, trueF, 0.05 + 1e-9, `${tag} 无误差: `);          // 只取整：最多差半格
    assert.ok(Math.abs(noisy - trueF) <= 0.1 + 1e-9, `${tag} 带误差: ${noisy} vs ${trueF}`);
    assert.ok(Math.abs(noisy - clean) <= 0.1 + 1e-9);
    assert.equal(val(s, 'F', true), noisy);                        // 同一状态再读一次：不变
    const a = friction.readouts(s, false), b = friction.readouts(s, true);
    for (const key of ['v', 'N', 'm', 'area', 'surfaceLabel', 'status']) assert.deepEqual(b.find((r) => r.key === key), a.find((r) => r.key === key));
  }
});

test('指针压在两格正中间（0.45、0.75、1.35 N）时读数不跳：匀速期间每一步都一样', () => {
  for (const [surface, n, clean] of [['cotton', 0, 0.5], ['wood', 1, 0.5], ['wood', 3, 0.8], ['cotton', 4, 1.4]]) {
    const s = make({ n, surface, motor: { on: true, speed: 4 } });
    let seen = null, steps = 0;
    for (let i = 0; i < 10 / H; i++) {
      friction.step(s, H);
      if (friction.status(s) !== '匀速') continue;
      const now = `${val(s, 'F', false)}|${val(s, 'F', true)}`;
      if (seen === null) seen = now;
      assert.equal(now, seen, `${surface} n=${n}：第 ${steps} 个匀速步读数变了（${seen} → ${now}）`);
      steps++;
    }
    assert.ok(steps > 240 * 5, `${surface} n=${n}：匀速只有 ${steps} 步`);
    near(val(s, 'F', false), clean, 1e-9);                        // 正中间按"四舍五入"取上一格
    near(val(s, 'F', true), steadyReading(surface, n, 10, true), 1e-9);
  }
});

test('capture：一行 = 表格要用的键 + 隐藏的 surface', () => {
  const s = uniform({ n: 2, surface: 'cotton' });
  const row = friction.capture(s);
  assert.deepEqual(Object.keys(row), ['F', 'N', 'm', 'surfaceLabel', 'area', 'status', 'surface']);
  near(row.F, 0.9, 1e-9); near(row.N, 2, 1e-9); near(row.m, 200, 1e-9); near(row.area, 40, 1e-9);
  assert.equal(row.surfaceLabel, '棉布'); assert.equal(row.status, '匀速'); assert.equal(row.surface, 'cotton');
  const side = friction.capture(uniform({ n: 2, surface: 'cotton', face: 'side' }), true);
  near(side.area, 24, 1e-9); assert.equal(side.surface, 'cotton');
  near(side.F, row.F, 1e-9);                                      // 同一压力、同一接触面：两种放法读数相同
  assert.equal(friction.capture(make()).status, '静止');
});

test('sanitize：越界夹回、非法值回默认', () => {
  assert.equal(make({ n: 9 }).ops.n, 4);
  assert.equal(make({ n: -2 }).ops.n, 0);
  assert.equal(make({ n: 2.6 }).ops.n, 3);
  assert.equal(make({ n: '3' }).ops.n, 3);
  assert.equal(make({ n: NaN }).ops.n, 0);
  assert.equal(make({ n: Infinity }).ops.n, 4);
  assert.equal(make({ n: -Infinity }).ops.n, 0);
  assert.equal(make({ face: 'side' }).ops.face, 'side');
  assert.equal(make({ face: 'up' }).ops.face, 'flat');
  assert.equal(make({ face: undefined }).ops.face, 'flat');
  assert.equal(make({ surface: 'towel' }).ops.surface, 'towel');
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
  assert.equal(make({ hand: 10 }).ops.hand, 22);
  assert.equal(make({ hand: 40 }).ops.hand, 27);
  assert.equal(make({ hand: '23' }).ops.hand, 23);
  assert.equal(make({ hand: 'abc' }).ops.hand, 22);
  assert.equal(make({ hand: NaN }).ops.hand, 22);
  assert.equal(make({ hand: Infinity }).ops.hand, 27);
  assert.equal(make({ hand: -Infinity }).ops.hand, 22);
  assert.equal(make({ hand: undefined }).ops.hand, 22);
});

test('sanitize：字段缺失 / 类型不对也不抛错、不写 NaN', () => {
  const s = friction.createState();
  s.ops = { n: 'x', face: 7, surface: null, hand: {}, motor: null };
  assert.doesNotThrow(() => friction.sanitize(s));
  assert.deepEqual(s.ops, { n: 0, face: 'flat', surface: 'wood', hand: 22, motor: { on: false, speed: 4 } });
  for (const bad of [undefined, null, 'x', NaN, Infinity, {}, [], true, 0]) {
    for (const key of ['n', 'face', 'surface', 'hand']) {
      const t = friction.createState();
      t.ops[key] = bad;
      assert.doesNotThrow(() => friction.sanitize(t), `${key} = ${String(bad)}`);
      assert.ok(noBadNumber(t), `${key} = ${String(bad)} 写进了非有限数`);
      assert.ok(t.ops.hand >= 22 && t.ops.hand <= 27, `${key} = ${String(bad)}：hand = ${t.ops.hand}`);
    }
    const t = friction.createState();
    t.ops.motor = bad;
    assert.doesNotThrow(() => friction.sanitize(t), `motor = ${String(bad)}`);
    assert.deepEqual(t.ops.motor, { on: false, speed: 4 }, `motor = ${String(bad)}`);
    assert.ok(noBadNumber(t));
  }
  const t = friction.createState();
  delete t.ops.motor;                                            // 存档里没有 motor
  assert.doesNotThrow(() => friction.sanitize(t));
  assert.deepEqual(t.ops.motor, { on: false, speed: 4 });
  const u = friction.createState();
  u.dyn.x = NaN;                                                 // 木块位置被写坏：也不把 NaN 传进 ops
  assert.doesNotThrow(() => friction.sanitize(u));
  assert.equal(u.ops.hand, 22);
  assert.ok(noBadNumber(u.ops));
});

test('sanitize：非法的 g 退回默认 10', () => {
  for (const bad of ['x', null, undefined, NaN, Infinity, -5, 0, {}]) {
    const s = make({}, { g: bad });
    assert.equal(s.params.g, 10);
  }
  assert.equal(make({}, { g: 9.8 }).params.g, 9.8);
});

test('reset：器材恢复原状，参数保留', () => {
  const s = make({ n: 3, face: 'side', surface: 'towel', hand: 25, motor: { on: true, speed: 8 } }, { g: 9.8 });
  run(s, 3);
  friction.reset(s);
  assert.deepEqual(s.ops, friction.createState().ops);
  assert.deepEqual(s.dyn, friction.createState().dyn);
  assert.equal(s.t, 0);
  assert.equal(s.params.g, 9.8);
  s.ops.motor.on = true;                                         // 新状态的 ops.motor 与别的状态不共享
  assert.equal(friction.createState().ops.motor.on, false);
});

test('数值保护：结果不是有限数时置 fault、不写任何状态', () => {
  const snap = (s) => JSON.stringify({ ops: s.ops, dyn: { ...s.dyn, fault: false }, t: s.t });
  for (const [what, breakIt] of [
    ['木块位置', (s) => { s.dyn.x = NaN; }],
    ['木块速度', (s) => { s.dyn.v = NaN; }],
    ['手的位置', (s) => { s.dyn.pull.x = NaN; }],
    ['电机速度', (s) => { s.ops.motor.speed = NaN; }],     // 目标位置算成 NaN（正常情况下 sanitize 会先把它夹回来）
  ]) {
    const s = make({ motor: { on: true, speed: 4 } });
    run(s, 0.5);
    breakIt(s);
    const before = snap(s);
    assert.doesNotThrow(() => friction.step(s, H), what);
    assert.equal(s.dyn.fault, true, what);
    assert.equal(snap(s), before, `${what}：状态被改写了`);
    friction.sanitize(s);
    assert.equal(s.dyn.fault, true, what);                       // sanitize 不清除故障标志
    friction.reset(s);
    assert.equal(s.dyn.fault, false, what);                      // 重置后复位
  }
  const ok = make({ motor: { on: true } });
  run(ok, 1);
  assert.equal(ok.dyn.fault, false);                             // 正常推进不置位
  assert.equal(friction.createState().dyn.fault, false);
});

test('step：dt 不是正数时不推进，也不产生 NaN', () => {
  for (const dt of [0, -H, NaN, undefined]) {
    const s = make({ motor: { on: true } });
    run(s, 0.5);
    const before = JSON.stringify(s);
    assert.doesNotThrow(() => friction.step(s, dt));
    assert.equal(JSON.stringify(s), before);
    assert.equal(s.dyn.fault, false);
  }
});

// ───────────── 结论 ─────────────
const CASES = [
  { n: 0, surface: 'wood', face: 'flat' },      // 压力 1 N
  { n: 2, surface: 'wood', face: 'flat' },      // 压力 2 N
  { n: 4, surface: 'wood', face: 'flat' },      // 压力 3 N
  { n: 2, surface: 'cotton', face: 'flat' },    // 同一压力换接触面
  { n: 2, surface: 'towel', face: 'flat' },
  { n: 2, surface: 'wood', face: 'side' },      // 同一压力、同一接触面换放法
];
const dataSet = (g, noise) => CASES.map((c) => friction.capture(uniform(c, { g }), noise));
const lines = (c) => c.text.split('\n');
const lineOf = (c, head) => lines(c).find((l) => l.includes(head));

test('结论：三组压力、三种接触面、两种面积 → 三条都成立（g = 10 / 9.8，误差开 / 关）', () => {
  for (const g of [10, 9.8]) for (const noise of [false, true]) {
    const rows = dataSet(g, noise);
    const c = friction.conclude(rows);
    const tag = `g=${g} noise=${noise}`;
    assert.equal(rows.length, 6, tag);
    assert.ok(rows.every((r) => r.status === '匀速'), tag);
    assert.equal(c.ok, true, `${tag}\n${c.text}`);
    assert.deepEqual(lines(c), ['数据支持：压力越大，滑动摩擦力越大。', '数据支持：接触面越粗糙，滑动摩擦力越大。', '数据支持：滑动摩擦力与接触面积无关。']);
    // 规格 §10：F 随压力不减且极差 ≥ 0.2 N；三种接触面有序；两种放法相差不到一格
    const [p0, p2, p4, cot, tow, side] = rows.map((r) => r.F);
    assert.ok(p0 <= p2 && p2 <= p4 && p4 - p0 >= 0.2 - 1e-9, `${tag} 压力: ${p0}, ${p2}, ${p4}`);
    assert.ok(p2 <= cot && cot <= tow && tow - p2 >= 0.2 - 1e-9, `${tag} 接触面: ${p2}, ${cot}, ${tow}`);
    assert.ok(Math.abs(side - p2) < 0.1 - 1e-9, `${tag} 面积: ${side} vs ${p2}`);
  }
});

test('结论：缺一组时对应那条不成立，其余两条不受影响', () => {
  const rows = dataSet(10, false);
  const without = (i) => rows.filter((_, k) => k !== i);
  let c = friction.conclude(without(5));                          // 缺侧放
  assert.equal(c.ok, false);
  assert.match(lineOf(c, '压力越大'), /^数据支持：/);
  assert.match(lineOf(c, '接触面越粗糙'), /^数据支持：/);
  assert.match(lineOf(c, '接触面积无关'), /^还不能判断：滑动摩擦力与接触面积无关（.*侧放.*）/);
  c = friction.conclude(without(4));                              // 缺毛巾
  assert.equal(c.ok, false);
  assert.match(lineOf(c, '压力越大'), /^数据支持：/);
  assert.match(lineOf(c, '接触面积无关'), /^数据支持：/);
  assert.match(lineOf(c, '接触面越粗糙'), /^还不能判断：接触面越粗糙，滑动摩擦力越大（.*毛巾.*）/);
  c = friction.conclude(without(2));                              // 缺一个压力：只剩 2 个不同的 N
  assert.equal(c.ok, false);
  assert.match(lineOf(c, '接触面越粗糙'), /^数据支持：/);
  assert.match(lineOf(c, '接触面积无关'), /^数据支持：/);
  assert.match(lineOf(c, '压力越大'), /^还不能判断：压力越大，滑动摩擦力越大（.*3 个不同的压力.*）/);
  c = friction.conclude([]);                                      // 什么都没记
  assert.equal(c.ok, false);
  assert.equal(lines(c).filter((l) => l.startsWith('还不能判断')).length, 3);
  assert.equal(c.text.includes('另有'), false);
  assert.doesNotThrow(() => friction.conclude(undefined));
  assert.equal(friction.conclude(undefined).ok, false);
});

test('结论：数据与结论相悖时不成立；极差恰为 0.2 N 算达标，相差恰为 0.1 N 不算"不到一格"', () => {
  const row = (N, F, surfaceLabel = '木板', area = 40, status = '匀速') => ({ F, N, m: 100, surfaceLabel, area, status, surface: 'wood' });
  const verdict = (rows) => lines(friction.conclude(rows)).map((l) => l.startsWith('数据支持'));
  const tail = [row(2, 0.9, '棉布'), row(2, 1.2, '毛巾'), row(2, 0.6, '木板', 24)];
  const pressure = (a, b, c) => [row(1, a), row(2, b), row(3, c), tail[0], tail[1], row(2, b, '木板', 24)];   // 侧放那一行与 N = 2 的平放行同值
  assert.deepEqual(verdict(pressure(0.3, 0.6, 0.9)), [true, true, true]);
  assert.deepEqual(verdict(pressure(0.3, 0.3, 0.3)), [false, true, true]);        // F 不随压力变化
  assert.deepEqual(verdict(pressure(0.9, 0.6, 0.3)), [false, true, true]);        // F 随压力减小
  assert.deepEqual(verdict(pressure(0.3, 0.4, 0.45)), [false, true, true]);       // 极差 0.15 N
  assert.deepEqual(verdict(pressure(0.3, 0.4, 0.5)), [true, true, true]);         // 极差恰为 0.2 N（浮点下是 0.1999…）
  assert.deepEqual(verdict(pressure(0.4, 0.5, 0.6)), [true, true, true]);
  assert.deepEqual(verdict([row(1, 0.5), row(2, 0.5), row(2, 0.7), row(3, 0.7), ...tail]), [true, true, true]);   // 同一压力重复记录取平均：N = 2 的 F 取 0.6
  // 接触面
  assert.deepEqual(verdict([row(1, 0.3), row(2, 0.6), row(3, 0.9), row(2, 1.2, '棉布'), row(2, 0.9, '毛巾'), tail[2]]), [true, false, true]);   // 顺序反了
  assert.deepEqual(verdict([row(1, 0.3), row(2, 0.6), row(3, 0.9), row(2, 0.6, '棉布'), row(2, 0.75, '毛巾'), tail[2]]), [true, false, true]);  // 极差 0.15 N
  assert.deepEqual(verdict([row(1, 0.3), row(2, 0.6), row(3, 0.9), row(2, 0.7, '棉布'), row(2, 0.8, '毛巾'), tail[2]]), [true, true, true]);   // 极差恰为 0.2 N
  // 面积
  assert.deepEqual(verdict([row(1, 0.3), row(2, 0.6), row(3, 0.9), tail[0], tail[1], row(2, 0.7, '木板', 24)]), [true, true, false]);   // 相差恰为 0.1 N
  assert.deepEqual(verdict([row(1, 0.3), row(2, 0.6), row(3, 0.9), tail[0], tail[1], row(2, 0.8, '木板', 24)]), [true, true, false]);
  assert.deepEqual(verdict([row(1, 0.3), row(2, 0.6), row(3, 0.9), tail[0], tail[1], row(2, 0.65, '木板', 24)]), [true, true, true]);
  assert.deepEqual(verdict([row(1, 0.3), row(2, 0.6), row(3, 0.9), tail[0], tail[1], row(2, 0.6, '木板', 30)]), [true, true, false]);   // 面积既不是 40 也不是 24：不算侧放
});

test('结论：不是匀速的行不计入，并写出被排除的行数', () => {
  const rows = dataSet(10, false);
  const odd = ['静止', '加速', '减速', '已到终点'].map((status) => ({ ...rows[0], status }));
  const c = friction.conclude([...rows, ...odd]);
  assert.equal(c.ok, true);
  assert.equal(lines(c).length, 4);
  assert.match(lines(c)[3], /^另有 4 组不是匀速，未计入。$/);
  const mixed = friction.conclude([rows[0], odd[0], rows[1]]);
  assert.equal(mixed.ok, false);                                 // 匀速行只剩 2 个不同的压力
  assert.match(mixed.text, /另有 1 组不是匀速，未计入。$/);
  const broken = friction.conclude([...rows, { ...rows[0], F: NaN }, { ...rows[0], N: 'x' }]);
  assert.equal(broken.ok, true);                                 // 数值坏掉的行直接忽略，不抛错
  assert.equal(lines(broken).length, 3);
});

test('读数误差打开时结论不误判：任意三组压力、任意压力下的三种接触面、两种放法', () => {
  for (const g of [10, 9.8]) {
    const F = {};
    for (const surface of ['wood', 'cotton', 'towel']) for (const n of [0, 1, 2, 3, 4]) for (const face of ['flat', 'side']) {
      const s = uniform({ n, surface, face }, { g });
      const tag = `g=${g} ${surface} n=${n} ${face}`;
      // 匀速时读数只取决于真值：等于"精确的 μk·N 按量具模型取整"，之后也不变
      for (const noise of [false, true]) {
        assert.equal(val(s, 'F', noise), steadyReading(surface, n, g, noise), `${tag} noise=${noise}`);
        assert.equal(val(run(s, 2), 'F', noise), steadyReading(surface, n, g, noise), `${tag} noise=${noise}（2 s 后）`);
      }
      assert.equal(friction.status(s), '匀速', tag);
      F[`${surface}|${n}|${face}`] = val(s, 'F', true);
    }
    // 压力：同一接触面、同一面积下，N 大的 F 不小于 N 小的，任意三组极差 ≥ 0.2 N
    for (const surface of ['wood', 'cotton', 'towel']) for (const face of ['flat', 'side']) {
      const fs = [0, 1, 2, 3, 4].map((n) => F[`${surface}|${n}|${face}`]);
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) for (let k = j + 1; k < 5; k++) {
        assert.ok(fs[i] <= fs[j] && fs[j] <= fs[k] && fs[k] - fs[i] >= 0.2 - 1e-9, `g=${g} ${surface} ${face} n=${i},${j},${k}: ${fs[i]}, ${fs[j]}, ${fs[k]}`);
      }
    }
    // 接触面：同一 N、同一面积下木板 ≤ 棉布 ≤ 毛巾，极差 ≥ 0.2 N
    for (const n of [0, 1, 2, 3, 4]) for (const face of ['flat', 'side']) {
      const [w, c, t] = ['wood', 'cotton', 'towel'].map((s) => F[`${s}|${n}|${face}`]);
      assert.ok(w <= c && c <= t && t - w >= 0.2 - 1e-9, `g=${g} n=${n} ${face}: ${w}, ${c}, ${t}`);
    }
    // 面积：同一 N、同一接触面下两种放法的读数相同
    for (const surface of ['wood', 'cotton', 'towel']) for (const n of [0, 1, 2, 3, 4]) {
      assert.equal(F[`${surface}|${n}|flat`], F[`${surface}|${n}|side`], `g=${g} ${surface} n=${n}`);
    }
  }
});
