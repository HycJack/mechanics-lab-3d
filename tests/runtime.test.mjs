import test from 'node:test';
import assert from 'node:assert/strict';
import { BenchRuntime } from '../src/core/runtime.js';
import { loadSave, writeSave, clearSave } from '../src/core/store.js';
import * as lever from '../src/sim/lever.js';

const H = 1 / 240;
const bench = {
  id: 'lever-test',
  sim: lever,
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
    { path: 'ops.left.n', label: '左侧钩码', kind: 'stepper', min: 0, max: 4, step: 1 },
    { path: 'ops.left.pos', label: '左侧位置', kind: 'choice', options: lever.HOLES, unit: 'cm' },
  ],
  table: {
    columns: [
      { key: 'F1', label: 'F₁', unit: 'N', digits: 2 },
      { key: 'l1', label: 'l₁', unit: 'cm', digits: 1 },
      { key: 'M1', label: 'F₁l₁', unit: 'N·cm', digits: 2 },
      { key: 'status', label: '状态' },
    ],
    capture: (s, noise) => lever.capture(s, noise),
  },
  charts: [{ x: 'M2', y: 'M1', fit: 'origin', filter: (r) => r.status === '平衡' }],
  conclude: (rows) => lever.conclude(rows),
};
const settle = (rt, seconds = 8) => { for (let i = 0; i < Math.round(seconds / H); i++) rt.sim.step(rt.state, H); };

test('固定步长：step(1/60) 推进 4 次 = 16 个 1/240 s 的步', () => {
  const rt = new BenchRuntime(bench, { save: false });
  for (let i = 0; i < 4; i++) rt.step(1 / 60);
  assert.ok(Math.abs(rt.state.t - 16 * H) < 1e-9);
});

test('暂停与慢放', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setRunning(false);
  rt.step(1);
  assert.equal(rt.state.t, 0);
  rt.setRunning(true);
  rt.setTimeScale(0.25);
  rt.step(0.04);                       // 0.01 s → 2 个整步
  assert.ok(Math.abs(rt.state.t - 2 * H) < 1e-9);
});

test('单帧时间上限：step(5) 只推进 0.05 s', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.step(5);
  assert.ok(Math.abs(rt.state.t - 12 * H) < 1e-9);
});

test('控件：写入后过 sanitize', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.left.n', 2);
  rt.setControl('ops.left.pos', 12);
  rt.setControl('params.g', 9.8);
  assert.equal(rt.getControl('ops.left.n'), 2);
  assert.equal(rt.getControl('ops.left.pos'), 10);
  assert.equal(rt.getControl('params.g'), 9.8);
  rt.setControl('ops.left.n', 99);
  assert.equal(rt.getControl('ops.left.n'), 4);
});

test('记录、删除、清空与上限', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  settle(rt);
  const row = rt.record();
  assert.equal(row.status, '平衡');
  assert.equal(rt.rows.length, 1);
  rt.removeRow(0);
  assert.equal(rt.rows.length, 0);
  for (let i = 0; i < 205; i++) rt.record();
  assert.equal(rt.rows.length, 200);
  rt.clearRows();
  assert.equal(rt.rows.length, 0);
});

test('结论：三组平衡数据 → 通过', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  for (const [ln, lp, rn, rp] of [[2, 10, 1, 20], [3, 10, 2, 15], [4, 5, 1, 20]]) {
    rt.setControl('ops.left.n', ln); rt.setControl('ops.left.pos', lp);
    rt.setControl('ops.right.n', rn); rt.setControl('ops.right.pos', rp);
    settle(rt);
    rt.record();
  }
  assert.equal(rt.conclude().ok, true);
  assert.equal(rt.conclusion.ok, true);
});

test('图表数据：只取平衡的组', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  rt.setControl('ops.left.n', 2); rt.setControl('ops.left.pos', 10);
  rt.setControl('ops.right.n', 1); rt.setControl('ops.right.pos', 20);
  settle(rt);
  rt.record();
  rt.setControl('ops.left.n', 4);       // 4×10 ≠ 1×20 → 不平衡
  settle(rt);
  rt.record();
  assert.deepEqual(rt.chartPoints(bench.charts[0]), [{ x: 10, y: 10 }]);
});

test('存档往返：参数、操作、记录、步骤、误差开关', () => {
  const a = new BenchRuntime(bench);
  a.setControl('params.g', 9.8);
  a.setControl('ops.left.n', 3);
  a.setNoise(false);
  a.toggleStep(1);
  a.record();
  a.flush();
  const b = new BenchRuntime(bench);
  assert.equal(b.getControl('params.g'), 9.8);
  assert.equal(b.getControl('ops.left.n'), 3);
  assert.equal(b.noise, false);
  assert.deepEqual(b.steps, [false, true]);
  assert.equal(b.rows.length, 1);
  clearSave(bench.id);
  assert.equal(loadSave(bench.id), null);
  assert.equal(new BenchRuntime(bench).rows.length, 0);
});

test('存档损坏：不崩溃，退回默认状态', () => {
  const rt = new BenchRuntime(bench, { save: false });
  assert.doesNotThrow(() => rt.restore({ params: 'x', ops: 5, rows: [null, 3, { F1: 'a' }, { F1: 1, l1: 10, M1: 10, status: '平衡' }], steps: 'no', noise: 'yes' }));
  assert.equal(rt.getControl('params.g'), 10);
  assert.equal(rt.rows.length, 1);
  assert.deepEqual(rt.steps, []);
  assert.equal(rt.noise, true);
  writeSave('broken', 'not an object');
  assert.equal(loadSave('broken'), null);
  clearSave('broken');
});

test('存档损坏：形状不对的叶子整键跳过，sanitize 不抛错', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.left.n', 2);
  rt.setControl('ops.left.pos', 20);
  rt.restore({ params: { g: 'x', other: 1 }, ops: { left: null, right: 5, nutL: 'x', left2: { n: 3 } } });
  assert.equal(rt.getControl('params.g'), 10);
  assert.equal(rt.getControl('ops.left.n'), 2);
  assert.equal(rt.getControl('ops.left.pos'), 20);
  assert.equal(rt.getControl('ops.right.n'), 0);
  assert.equal(rt.getControl('ops.nutL'), 0);
  assert.doesNotThrow(() => rt.sim.sanitize(rt.state));
  // 存档里形状不对的 ops：构造时也不能崩
  writeSave(bench.id, { ops: { left: null, right: 5 } });
  assert.doesNotThrow(() => new BenchRuntime(bench));
  assert.equal(new BenchRuntime(bench).getControl('ops.left.n'), 0);
  clearSave(bench.id);
});

test('CSV：表头、数值格式与 BOM', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  rt.setControl('ops.left.n', 2); rt.setControl('ops.left.pos', 10);
  rt.setControl('ops.right.n', 1); rt.setControl('ops.right.pos', 20);
  settle(rt);
  rt.record();
  const lines = rt.csvText().replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(lines[0], '序号,F₁(N),l₁(cm),F₁l₁(N·cm),状态');
  assert.equal(lines[1], '1,1.00,10.0,10.00,平衡');
});

test('事件：每次操作都会通知', () => {
  const rt = new BenchRuntime(bench, { save: false });
  const kinds = [];
  rt.on((k) => kinds.push(k));
  rt.setControl('ops.left.n', 1);
  rt.touched();
  rt.record();
  rt.setNoise(false);
  rt.setRunning(false);
  assert.deepEqual(kinds, ['control', 'ops', 'rows', 'noise', 'run']);
});

test('存档不可用：构造时就探测，saveOk 为 false，不抛错', () => {
  globalThis.localStorage = { getItem: () => '{"params":', setItem: () => { throw new Error('blocked'); }, removeItem() {} };
  try {
    let rt;
    assert.doesNotThrow(() => { rt = new BenchRuntime(bench); });
    assert.equal(rt.saveOk, false);
    assert.equal(rt.rows.length, 0);
  } finally {
    delete globalThis.localStorage;
  }
});
