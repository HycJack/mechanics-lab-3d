// 匀速拖动（src/core/pull.js）的单测：低通，以及"调用方每步推进目标"时的匀速跟随。
// 期望值按规格 3.1 的公式独立算出，不调用被测代码来生成。
import test from 'node:test';
import assert from 'node:assert/strict';
import { PULL_TAU, PULL_SPEEDS, createPull, stepPull } from '../src/core/pull.js';

const H = 1 / 240;                                   // 运行时固定步长（s）
const K = 1 - Math.exp(-H / PULL_TAU);               // 一步低通走完剩余差值的比例
const close = (got, want, tol = 1e-12) => assert.ok(Math.abs(got - want) <= tol, `期望 ${want}，实际 ${got}（容差 ${tol}）`);

test('常量：时间常数 0.12 s，电机档位 2 / 4 / 8 cm/s', () => {
  assert.equal(PULL_TAU, 0.12);
  assert.deepEqual(PULL_SPEEDS, [2, 4, 8]);
});

test('createPull：返回 { x, v }，速度默认 0', () => {
  assert.deepEqual(createPull(0.22), { x: 0.22, v: 0 });
  assert.deepEqual(createPull(0.22, 0.04), { x: 0.22, v: 0.04 });
});

test('低通：一步走 (target − x)·(1 − e^(−dt/τ))，速度 = Δx/dt', () => {
  const p = createPull(0.1);
  stepPull(p, 0.4, H);
  close(p.x, 0.1 + 0.3 * K);
  close(p.v, (0.3 * K) / H);
});

test('低通：与目标的差按 e^(−t/τ) 衰减，单调靠近，最终收敛、速度归零', () => {
  const p = createPull(0);
  const target = 0.3;
  for (let i = 0; i < 60; i++) {                     // 0.25 s
    const prev = p.x;
    stepPull(p, target, H);
    assert.ok(p.x > prev && p.x < target, '每一步都更靠近目标，但不越过');
  }
  close(target - p.x, target * Math.exp(-0.25 / 0.12));   // 0.25 s 后还剩约 12.5%
  for (let i = 0; i < 240 * 5; i++) stepPull(p, target, H);
  close(target - p.x, 0, 1e-12);
  close(p.v, 0, 1e-9);
});

test('手已经在目标上：不动，速度 0', () => {
  const p = createPull(0.1);
  stepPull(p, 0.1, H);
  assert.equal(p.x, 0.1);
  assert.equal(p.v, 0);
});

test('目标拉回：手能往回走（低通不设下限）', () => {
  const p = createPull(0.3);
  stepPull(p, 0.25, H);
  assert.ok(p.x < 0.3);
  assert.ok(p.v < 0);
});

test('匀速：调用方每步把目标推进 motor·dt 时，手以 motor 匀速跟随，滞后约 motor·τ', () => {
  const motor = 0.04;                                // 4 cm/s
  const p = createPull(0);
  let target = 0;
  for (let i = 0; i < 240 * 3; i++) {                // 3 s：前 1 s 追上去，之后匀速
    target += motor * H;
    stepPull(p, target, H);
  }
  close(p.v, motor, 1e-9);                           // 速度追平电机
  assert.ok(Math.abs(target - p.x - motor * PULL_TAU) < 1e-3, `手落后目标 ${target - p.x} m，应约为 ${motor * PULL_TAU} m`);
});
