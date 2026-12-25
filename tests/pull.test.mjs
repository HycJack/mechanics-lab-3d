// 匀速拖动（src/core/pull.js）的单测：低通、电机、终点。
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

test('电机：目标先按 motor·dt 前进，再低通', () => {
  const motor = 0.04;                                // 4 cm/s
  const p = createPull(0.2);                         // 手已经停在目标上
  stepPull(p, 0.2, H, { motor });
  close(p.x, 0.2 + motor * H * K);                   // 目标变成 0.2 + motor·dt，手只走这一步低通
  close(p.v, motor * K);
  assert.ok(p.x < 0.2 + motor * H, '低通：手追不上推进后的目标');

  const q = createPull(0.1);                         // 手落后 10 cm：位移按"推进后的目标 − 手"的比例变大
  stepPull(q, 0.2, H, { motor });
  close(q.x, 0.1 + (0.1 + motor * H) * K);
});

test('电机：目标推进不超过 xMax；手到 xMax 停住、速度归零', () => {
  const motor = 0.04;
  const xMax = 0.2;
  const p = createPull(0);
  stepPull(p, xMax - (motor * H) / 2, H, { motor, xMax });   // 目标 + motor·dt 越过 xMax → 夹在 xMax
  close(p.x, xMax * K);
  close(p.v, (xMax * K) / H);

  const q = createPull(0.19);                        // 手离 xMax 只差 1 cm，电机继续推
  let top = 0;
  for (let i = 0; i < 240 * 2; i++) {                // 2 s
    stepPull(q, xMax, H, { motor, xMax });
    top = Math.max(top, q.x);
  }
  assert.ok(top <= xMax, '途中不越过 xMax');
  assert.equal(q.x, xMax);                           // 停在 xMax
  assert.equal(q.v, 0);                              // 速度归零
  stepPull(q, xMax, H, { motor, xMax });             // 电机还开着：原地不动
  assert.equal(q.x, xMax);
  assert.equal(q.v, 0);

  stepPull(q, xMax - 0.05, H);                       // 关掉电机、目标拉回：手能离开 xMax（到站不是卡死）
  assert.ok(q.x < xMax);
  assert.ok(q.v < 0);
});

test('motor = 0：目标不动，xMax 不起作用', () => {
  const p = createPull(0.1);                         // 手已经在目标上
  stepPull(p, 0.1, H);
  assert.equal(p.x, 0.1);
  assert.equal(p.v, 0);

  const q = createPull(0.1);                         // 显式 motor = 0，xMax 就在手的位置
  stepPull(q, 0.1, H, { motor: 0, xMax: 0.1 });
  assert.equal(q.x, 0.1);
  assert.equal(q.v, 0);

  const r = createPull(0.1);                         // 目标越过 xMax 也照跟：xMax 只限制电机的推进
  stepPull(r, 0.4, H, { xMax: 0.2 });
  close(r.x, 0.1 + 0.3 * K);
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
