import test from 'node:test';
import assert from 'node:assert/strict';
import { linearFit, niceStep, axisRange } from '../src/core/chart.js';

test('linearFit：过原点拟合 y = kx', () => {
  const f = linearFit([{ x: 1, y: 2 }, { x: 2, y: 4 }, { x: 3, y: 6 }], { origin: true });
  assert.ok(Math.abs(f.k - 2) < 1e-12);
  assert.equal(f.b, 0);
  assert.ok(f.r2 > 0.999999);
});

test('linearFit：带截距拟合 y = kx + b', () => {
  const f = linearFit([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }]);
  assert.ok(Math.abs(f.k - 2) < 1e-12);
  assert.ok(Math.abs(f.b - 1) < 1e-12);
  assert.ok(f.r2 > 0.999999);
});

test('linearFit：点数不足或横坐标全相同 → null', () => {
  assert.equal(linearFit([{ x: 1, y: 1 }], { origin: true }), null);
  assert.equal(linearFit([], { origin: true }), null);
  assert.equal(linearFit([{ x: 1, y: 1 }, { x: 1, y: 2 }]), null);
});

test('niceStep：步长取 1/2/5 × 10^n', () => {
  assert.equal(niceStep(10, 5), 2);
  assert.equal(niceStep(1, 5), 0.2);
  assert.equal(niceStep(100, 5), 20);
  assert.equal(niceStep(0.03, 5), 0.01);
});

test('axisRange：步长按显示出来的跨度取，origin 时从 0 起', () => {
  assert.deepEqual(axisRange([10, 15, 10], { origin: true }), { min: 0, max: 15, step: 5 });
  assert.deepEqual(axisRange([40, 42.5, 45], { origin: true }), { min: 0, max: 50, step: 10 });
  assert.deepEqual(axisRange([10, 10, 10], { origin: true }), { min: 0, max: 10, step: 2 });
  assert.deepEqual(axisRange([40, 42.5, 45]), { min: 40, max: 45, step: 1 });
  assert.deepEqual(axisRange([-5, 10], { origin: true }), { min: -5, max: 10, step: 5 });
  assert.deepEqual(axisRange([]), { min: 0, max: 1, step: 0.2 });
});
