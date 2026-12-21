import test from 'node:test';
import assert from 'node:assert/strict';
import { hash01, quantize } from '../src/core/instruments.js';

test('hash01：确定、落在 [0, 1)、不同整数结果不同', () => {
  assert.equal(hash01(150), hash01(150));
  for (const n of [-7, 0, 1, 150, 99999]) assert.ok(hash01(n) >= 0 && hash01(n) < 1);
  assert.notEqual(hash01(150), hash01(151));
});

test('quantize：按分度值取整', () => {
  assert.equal(quantize(2.04, 0.1), 2);
  assert.equal(quantize(2.06, 0.1), 2.1);
  assert.equal(quantize(14.97, 0.1), 15);
  assert.equal(quantize(-0.04, 0.1), -0);
  assert.equal(quantize(7, 0.5), 7);
});

test('quantize：读数误差是确定性的，最多偏一个分度', () => {
  assert.equal(quantize(2, 0.1, true), 2);            // 正好在分度上：不变
  for (const v of [2.04, 2.06, 14.97, 0.149, 3.333]) {
    const a = quantize(v, 0.1, true);
    const b = quantize(v, 0.1, true);
    assert.equal(a, b);
    assert.ok(Math.abs(a - v) <= 0.1 + 1e-9, `${v} → ${a}`);
    assert.ok(Math.abs(a - quantize(v, 0.1)) <= 0.1 + 1e-9);
  }
});

test('quantize：非法输入原样返回', () => {
  assert.ok(Number.isNaN(quantize(NaN, 0.1)));
  assert.equal(quantize(1.234, 0), 1.234);
  assert.equal(quantize(1.234, -1), 1.234);
});
