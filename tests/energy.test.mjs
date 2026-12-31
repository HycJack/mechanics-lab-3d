// 动能和势能（src/sim/energy.js）的单测
import test from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../src/sim/energy.js';

const H = 1 / 240;
const close = (got, want, tol = 1e-9) => assert.ok(Math.abs(got - want) <= tol, `期望 ${want}，实际 ${got}（容差 ${tol}）`);

function runToGate(s) {
  sim.release(s);
  for (let i = 0; i < 240 * 10 && s.dyn.phase !== 'done'; i++) sim.step(s, H);
  return s;
}
function fresh() {
  const s = sim.createState();
  sim.sanitize(s);
  return s;
}

test('常量与初始状态', () => {
  const s = fresh();
  assert.equal(sim.X0, 85);
  assert.equal(sim.XG, 10);
  assert.equal(sim.DROP_SPAN, 75);
  assert.equal(sim.status(s), '等待释放');
  assert.equal(sim.recordGate(s), '还没有光电门读数：先释放小车');
  assert.equal(sim.readouts(s).find((r) => r.key === 'v').text, '—');
});

test('释放后经过光电门：v = sqrt(2·g·Δh)，Ek = Ep', () => {
  const s = fresh();
  s.ops.h = 20;
  const dh = sim.DROP_SPAN * Math.sin(Math.asin(0.2)) / 100;
  const wantV = Math.sqrt(2 * 10 * dh);
  runToGate(s);
  assert.equal(s.dyn.phase, 'done');
  assert.equal(s.ops.released, false);
  close(s.dyn.vGate, wantV, 1e-12);
  const r = Object.fromEntries(sim.readouts(s).map((x) => [x.key, x]));
  assert.equal(r.v.value, Math.round(wantV * 100) / 100);
  assert.ok(Math.abs(r.Ek.value - r.Ep.value) <= 0.002);
  assert.equal(r.status.text, '已过光电门');
  assert.equal(sim.recordGate(s), null);
});

test('质量只改变 Ek、Ep，不改变过门速度（忽略摩擦）', () => {
  const v = [];
  for (const n of [0, 1, 2, 3]) {
    const s = fresh();
    s.ops.h = 20; s.ops.n = n;
    sim.sanitize(s);
    runToGate(s);
    v.push(s.dyn.vGate);
    const r = Object.fromEntries(sim.readouts(s).map((x) => [x.key, x]));
    assert.equal(r.m.value, 200 + n * 100);
    assert.ok(Math.abs(r.Ek.value - r.Ep.value) <= r.Ep.value * sim.V_TOL);
  }
  for (const x of v) close(x, v[0], 1e-12);
});

test('g = 9.8 与 g = 10 都满足 Ek = Ep；读数误差打开时仍在 5% 以内', () => {
  for (const g of [10, 9.8]) {
    for (const noise of [false, true]) {
      for (const h of [10, 20, 30]) {
        const s = fresh();
        s.params.g = g; s.ops.h = h; s.ops.n = 2;
        sim.sanitize(s);
        runToGate(s);
        const r = Object.fromEntries(sim.readouts(s, noise).map((x) => [x.key, x]));
        assert.ok(Math.abs(r.Ek.value - r.Ep.value) <= r.Ep.value * sim.V_TOL, `${g} ${noise} ${h}: ${r.Ek.value} vs ${r.Ep.value}`);
      }
    }
  }
});

test('高度越高，过门速度越大、Ek 与 Ep 越大', () => {
  const v = [], ep = [];
  for (const h of [10, 20, 30]) {
    const s = fresh();
    s.ops.h = h;
    sim.sanitize(s);
    runToGate(s);
    v.push(s.dyn.vGate);
    ep.push(sim.readouts(s).find((r) => r.key === 'Ep').value);
  }
  assert.ok(v[0] < v[1] && v[1] < v[2]);
  assert.ok(ep[0] < ep[1] && ep[1] < ep[2]);
});

test('改高度或配重会终止上一轮并回到释放点', () => {
  const s = fresh();
  sim.release(s);
  for (let i = 0; i < 25; i++) sim.step(s, H);
  assert.equal(s.dyn.phase, 'rolling');
  s.ops.h = 25;
  sim.sanitize(s);
  sim.step(s, H);
  assert.equal(s.dyn.phase, 'ready');
  assert.equal(s.ops.released, false);
  assert.equal(s.dyn.x, sim.X0);
  assert.equal(s.dyn.vGate, null);
});

test('再按一次释放可以重做一轮', () => {
  const s = fresh();
  runToGate(s);
  assert.equal(s.dyn.phase, 'done');
  sim.release(s);
  for (let i = 0; i < 10; i++) sim.step(s, H);
  assert.equal(s.dyn.phase, 'rolling');
  assert.equal(s.dyn.vGate, null);
  for (let i = 0; i < 240 * 10 && s.dyn.phase !== 'done'; i++) sim.step(s, H);
  assert.equal(s.dyn.phase, 'done');
});

test('sanitize：高度夹回并取 0.5 cm 档、配重 0–3、非法值回默认', () => {
  const s = fresh();
  s.ops.h = 7; s.ops.n = 9; sim.sanitize(s);
  assert.equal(s.ops.h, 10); assert.equal(s.ops.n, 3);
  s.ops.h = 'x'; s.ops.n = 'x'; sim.sanitize(s);
  assert.equal(s.ops.h, 20); assert.equal(s.ops.n, 0);
  assert.equal(s.ops.released, false);
  s.params.g = 0; sim.sanitize(s); assert.equal(s.params.g, 10);
});

test('reset：器材恢复原状，params 保留', () => {
  const s = fresh();
  s.params.g = 9.8; s.ops.h = 30; s.ops.n = 2;
  runToGate(s);
  sim.reset(s);
  assert.equal(s.ops.h, 20); assert.equal(s.ops.n, 0); assert.equal(s.dyn.phase, 'ready');
  assert.equal(s.params.g, 9.8);
});

test('step：dt 不是正数时不推进', () => {
  const s = fresh();
  sim.release(s);
  const x0 = s.dyn.x;
  sim.step(s, 0); sim.step(s, -1); sim.step(s, NaN);
  assert.equal(s.t, 0);
  assert.equal(s.dyn.x, x0);
  assert.equal(s.dyn.phase, 'rolling');
});

test('结论：至少 3 组、两种质量、两种高度，且每行 Ek ≈ Ep', () => {
  const rows = [
    { m: 200, n: 0, dh: 15, v: 1.73, Ek: 0.299, Ep: 0.300, status: '已过光电门' },
    { m: 300, n: 1, dh: 15, v: 1.73, Ek: 0.449, Ep: 0.450, status: '已过光电门' },
    { m: 300, n: 1, dh: 22.5, v: 2.12, Ek: 0.674, Ep: 0.675, status: '已过光电门' },
  ];
  assert.equal(sim.conclude(rows).ok, true);
  assert.equal(sim.conclude(rows.slice(0, 2)).ok, false);
  assert.equal(sim.conclude(rows.map((r) => ({ ...r, m: 200 }))).ok, false);          // 只有一种质量
  assert.equal(sim.conclude(rows.map((r) => ({ ...r, dh: 15 }))).ok, false);          // 只有一种高度
  assert.equal(sim.conclude(rows.map((r) => ({ ...r, Ek: r.Ek * 1.1 }))).ok, false);  // 相差超过 5%
});

test('结论：非记录行不计入并说明；边界 5% 算达标', () => {
  const base = [
    { m: 200, n: 0, dh: 15, v: 1.73, Ek: 0.3, Ep: 0.3, status: '已过光电门' },
    { m: 300, n: 1, dh: 15, v: 1.73, Ek: 0.3, Ep: 0.3, status: '已过光电门' },
    { m: 300, n: 1, dh: 22.5, v: 2.12, Ek: 0.3, Ep: 0.3, status: '已过光电门' },
  ];
  const r = sim.conclude([...base, { m: 200, dh: 15, Ek: 1, Ep: 0, status: '等待释放' }]);
  assert.equal(r.ok, true);
  assert.match(r.text, /另有 1 组/);
  const edge = base.map((r) => ({ ...r, Ek: r.Ep * 1.05 }));
  assert.equal(sim.conclude(edge).ok, true);
  assert.equal(sim.conclude(base.map((r) => ({ ...r, Ek: r.Ep * 1.0501 }))).ok, false);
});
