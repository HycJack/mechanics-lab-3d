// 自由组装台（杠杆）内核单测
import test from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../src/sim/assembly.js';

const fresh = () => sim.sanitize(sim.createState());

test('初始状态：支架还没放', () => {
  const s = fresh();
  assert.equal(sim.status(s), '还没有放支架');
  assert.equal(s.dyn.theta, 0);
});

test('没装杠杆尺就没法挂钩码、力矩为 0', () => {
  const s = fresh();
  s.ops.placed.stand = true;
  s.ops.left.n = 2;
  sim.sanitize(s);
  assert.equal(s.ops.left.n, 0);
  assert.equal(sim.moment(s, 'left'), 0);
  assert.equal(sim.status(s), '把杠杆尺装到支架上');
});

test('没有支架时杠杆尺装不上（sanitize 归一）', () => {
  const s = fresh();
  s.ops.placed.beam = true;
  sim.sanitize(s);
  assert.equal(s.ops.placed.beam, false);
});

test('基本平衡：0.5 N × 10 cm = 0.5 N × 10 cm', () => {
  const s = fresh();
  s.ops.placed = { stand: true, beam: true };
  s.ops.left = { n: 1, pos: 10 };
  s.ops.right = { n: 1, pos: 10 };
  sim.sanitize(s);
  assert.equal(sim.status(s), '平衡');
  assert.equal(sim.recordGate(s), null);
  assert.equal(s.dyn.theta, 0);
});

test('力矩不等：左端力矩大时左端下沉，偏角为负且限幅', () => {
  const s = fresh();
  s.ops.placed = { stand: true, beam: true };
  s.ops.left = { n: 4, pos: 25 };
  s.ops.right = { n: 1, pos: 5 };
  sim.sanitize(s);
  assert.equal(sim.status(s), '左端下沉');
  assert.ok(s.dyn.theta > 0);
  assert.ok(Math.abs(Math.abs(s.dyn.theta) - sim.THETA_MAX) < 1e-12);
});

test('钩码数超限、挂孔不合法都会被归一', () => {
  const s = fresh();
  s.ops.placed = { stand: true, beam: true };
  s.ops.left = { n: 99, pos: 12 };
  s.ops.right = { n: -3, pos: 999 };
  sim.sanitize(s);
  assert.equal(s.ops.left.n, sim.MAX_WEIGHTS);
  assert.equal(s.ops.left.pos, 10);
  assert.equal(s.ops.right.n, 0);
  assert.equal(s.ops.right.pos, 25);
});

test('读数和记录一致，g 改变拉力', () => {
  const s = fresh();
  s.ops.placed = { stand: true, beam: true };
  s.ops.left = { n: 2, pos: 20 };
  s.ops.right = { n: 4, pos: 10 };
  sim.sanitize(s);
  const r = Object.fromEntries(sim.readouts(s).map((x) => [x.key, x]));
  assert.equal(r.F1.value, 1);
  assert.equal(r.l1.value, 20);
  assert.equal(r.M1.value, 20);
  assert.equal(r.status.text, '平衡');
  const row = sim.capture(s);
  assert.deepEqual([row.F1, row.l1, row.F2, row.l2, row.M1, row.M2, row.status], [1, 20, 2, 10, 20, 20, '平衡']);
  s.params.g = 9.8;
  sim.sanitize(s);
  assert.ok(Math.abs(sim.readouts(s).find((x) => x.key === 'F1').value - 0.98) < 1e-9);
});

test('记录门：不平衡、只有一侧时不能记录', () => {
  const s = fresh();
  s.ops.placed = { stand: true, beam: true };
  s.ops.left = { n: 2, pos: 20 };
  s.ops.right = { n: 1, pos: 10 };
  sim.sanitize(s);
  assert.match(sim.recordGate(s), /还没有平衡/);
  s.ops.right = { n: 2, pos: 20 };
  sim.sanitize(s);
  s.ops.right.n = 0;
  sim.sanitize(s);
  assert.ok(sim.recordGate(s));
});

test('结论：不足 3 组、数据和容差、力和力臂都要有变化', () => {
  const row = (F1, l1, F2, l2) => ({ F1, l1, F2, l2, M1: F1 * l1, M2: F2 * l2, status: '平衡' });
  assert.equal(sim.conclude([row(1, 10, 1, 10)]).ok, false);
  const good = [row(1, 10, 1, 10), row(2, 10, 1, 20), row(1, 20, 2, 10)];
  assert.equal(sim.conclude(good).ok, true);
  assert.equal(sim.conclude([row(1, 10, 1, 10), row(1, 10, 1, 10), row(1, 10, 1, 10)]).ok, false);
  assert.equal(sim.conclude([row(1, 10, 1, 10), row(2, 10, 1, 20), row(1, 20, 2, 10), { ...row(1, 10, 1, 10), M2: 99 }]).ok, false);
});

test('reset 回到初始、params 保留', () => {
  const s = fresh();
  s.params.g = 9.8;
  s.ops.placed = { stand: true, beam: true };
  sim.reset(s);
  assert.equal(s.ops.placed.stand, false);
  assert.equal(s.params.g, 9.8);
});
