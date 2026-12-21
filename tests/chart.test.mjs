import test from 'node:test';
import assert from 'node:assert/strict';
import { linearFit, niceStep } from '../src/core/chart.js';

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
