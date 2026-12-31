// 探究加速度与力、质量的关系 内核单测
import test from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../src/sim/newton2.js';

const fresh = () => sim.sanitize(sim.createState());
const run = (s) => {
  for (let i = 0; i < 240 * 30 && s.dyn.phase !== 'done'; i++) sim.step(s, 1 / 240);
};

test('初始状态：等待释放，没有读数', () => {
  const s = fresh();
  assert.equal(sim.status(s), '等待释放');
  assert.equal(s.dyn.v1, null);
  assert.match(sim.recordGate(s), /还没有光电门读数/);
});

test('释放后经过两个光电门，a 由两门速度算出且等于 F/M', () => {
  const s = fresh();
  sim.release(s);
  assert.equal(sim.status(s), '加速中');
  run(s);
  assert.equal(sim.status(s), '已过两门');
  const r = Object.fromEntries(sim.readouts(s).map((x) => [x.key, x]));
  const expect = (sim.M_HANG * s.params.g) / (sim.M_CART + sim.M_HANG);
  assert.ok(Math.abs(r.a.value - expect) < 0.02, `${r.a.value} vs ${expect}`);
  assert.ok(Math.abs(r.a.value - r.F.value / r.M.value) < 0.02);
  assert.equal(sim.recordGate(s), null);
});

test('过门速度符合 v² = 2·a·x', () => {
  const s = fresh();
  sim.release(s);
  run(s);
  const r = Object.fromEntries(sim.readouts(s).map((x) => [x.key, x]));
  const a = sim.readouts(s).find((x) => x.key === 'ratio').value;
  assert.ok(Math.abs(r.v1.value - Math.sqrt(2 * a * sim.G1)) < 0.02);
  assert.ok(Math.abs(r.v2.value - Math.sqrt(2 * a * sim.G2)) < 0.02);
});

test('质量不变、加钩码：a 增大；F 增大', () => {
  const rows = [1, 2, 3].map((n) => {
    const s = fresh();
    s.ops.hanging = n;
    sim.sanitize(s);
    sim.release(s);
    run(s);
    return sim.capture(s);
  });
  assert.ok(rows[0].a < rows[1].a && rows[1].a < rows[2].a);
  assert.ok(rows[0].F < rows[1].F && rows[1].F < rows[2].F);
  assert.ok(rows.every((r) => r.M === rows[0].M));
});

test('F 接近不变、加配重：a 减小', () => {
  // 同一钩码只数（1 只）下加配重：绳的拉力 F 只变 2% 左右，a 明显减小
  const rows = [0, 1, 2].map((n) => {
    const s = fresh();
    s.ops.weights = n;
    sim.sanitize(s);
    sim.release(s);
    run(s);
    return sim.capture(s);
  });
  assert.ok(rows[0].a > rows[1].a && rows[1].a > rows[2].a);
  assert.ok(Math.abs(rows[1].F - rows[0].F) / rows[0].F < 0.05);
});

test('改钩码或配重后自动回到起点、释放开关归位', () => {
  const s = fresh();
  sim.release(s);
  run(s);
  s.ops.hanging = 2;
  sim.step(s, 1 / 240);
  assert.equal(s.dyn.phase, 'ready');
  assert.equal(s.dyn.x, 0);
  assert.equal(s.ops.released, false);
  assert.equal(sim.status(s), '等待释放');
});

test('sanitize 夹回范围', () => {
  const s = fresh();
  s.ops.hanging = 99;
  s.ops.weights = -2;
  sim.sanitize(s);
  assert.equal(s.ops.hanging, sim.N_HANG_MAX);
  assert.equal(s.ops.weights, 0);
});

test('reset 回到初始、params 保留', () => {
  const s = fresh();
  s.params.g = 9.8;
  s.ops.weights = 2;
  sim.reset(s);
  assert.equal(s.ops.weights, 0);
  assert.equal(s.params.g, 9.8);
});

test('没有钩码时不能记录', () => {
  const s = fresh();
  s.ops.hanging = 0;
  sim.sanitize(s);
  assert.match(sim.recordGate(s), /还没有拉力/);
});

test('结论：需要 4 组、两种 M、同类下各自改变；误差超出要报错', () => {
  const row = (F, M, a) => ({ F, M, a, status: '已过两门' });
  const good = [row(0.44, 0.4, 1.11), row(0.80, 0.4, 2.0), row(0.45, 0.5, 0.91), row(0.455, 0.6, 0.76)];
  assert.equal(sim.conclude(good.slice(0, 3)).ok, false);
  assert.equal(sim.conclude(good).ok, true);
  const bad = good.map((r) => ({ ...r }));
  bad[1].a = 1.5;
  assert.equal(sim.conclude(bad).ok, false);
  const onlyM = [row(0.44, 0.4, 1.11), row(0.80, 0.4, 2.0), row(1.2, 0.4, 3.0), row(1.8, 0.4, 4.5)];
  assert.equal(sim.conclude(onlyM).ok, false);
});
