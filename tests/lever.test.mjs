import test from 'node:test';
import assert from 'node:assert/strict';
import * as lever from '../src/sim/lever.js';

const H = 1 / 240;
/** 推进 seconds 秒（固定步长），返回状态 */
const settle = (s, seconds = 8) => {
  for (let i = 0; i < Math.round(seconds / H); i++) lever.step(s, H);
  return s;
};
/** 造一个状态：ops 与默认值合并后过 sanitize；nutL = -2 表示已用一个螺母调平 */
const make = (ops = {}, params = {}) => {
  const s = lever.createState();
  Object.assign(s.params, params);
  s.ops = { ...s.ops, ...ops, left: { ...s.ops.left, ...(ops.left || {}) }, right: { ...s.ops.right, ...(ops.right || {}) } };
  lever.sanitize(s);
  return s;
};
const level = (ops = {}) => make({ nutL: -1.5, nutR: -1.5, ...ops });   // 两个螺母各左移 1.5 cm → 调平
const val = (s, key) => lever.readouts(s).find((r) => r.key === key).value;
const DEG = Math.PI / 180;

test('初始状态：右端偏重，向右倾斜约 8.5°', () => {
  const s = settle(make());
  assert.equal(lever.status(s), '右端下沉');
  assert.ok(Math.abs(s.dyn.theta + 8.5 * DEG) < 0.4 * DEG, `θ = ${s.dyn.theta / DEG}`);
  assert.equal(s.dyn.omega, 0);
});

test('调平螺母：nutL + nutR = −3 cm 时平衡', () => {
  for (const [l, r] of [[-1.5, -1.5], [-2, -1], [-1, -2]]) {
    const s = settle(make({ nutL: l, nutR: r }));
    assert.equal(lever.status(s), '平衡', `nutL=${l} nutR=${r}`);
    assert.ok(Math.abs(s.dyn.theta) < 0.5 * DEG);
  }
  assert.equal(lever.status(settle(make({ nutL: -2, nutR: 0 }))), '右端下沉');
  assert.equal(lever.status(settle(make({ nutL: -2, nutR: -2 }))), '左端下沉');
});

test('平衡条件：F₁l₁ = F₂l₂ 时杠杆回到水平', () => {
  for (const [left, right] of [
    [{ n: 2, pos: 10 }, { n: 1, pos: 20 }],
    [{ n: 4, pos: 5 }, { n: 1, pos: 20 }],
    [{ n: 2, pos: 15 }, { n: 3, pos: 10 }],
    [{ n: 1, pos: 10 }, { n: 2, pos: 5 }],
  ]) {
    const s = settle(level({ left, right }));
    assert.equal(lever.status(s), '平衡', JSON.stringify([left, right]));
    assert.ok(Math.abs(s.dyn.theta) < 0.5 * DEG);
    assert.ok(Math.abs(val(s, 'M1') - val(s, 'M2')) < 1e-9);
  }
});

test('不平衡：力矩大的一端下沉，差大了沉到限位', () => {
  let s = settle(level({ left: { n: 1, pos: 10 }, right: { n: 1, pos: 15 } }));
  assert.equal(lever.status(s), '右端下沉');
  assert.ok(s.dyn.theta < -0.5 * DEG && s.dyn.theta > -lever.THETA_MAX);
  s = settle(level({ left: { n: 2, pos: 15 }, right: { n: 1, pos: 20 } }));
  assert.equal(lever.status(s), '左端下沉');
  s = settle(level({ left: { n: 4, pos: 25 }, right: { n: 0, pos: 10 } }));
  assert.equal(lever.status(s), '左端下沉');
  assert.ok(Math.abs(s.dyn.theta - lever.THETA_MAX) < 1e-9);
});

test('稳定平衡：轻推后晃几下回到水平', () => {
  const s = level({ left: { n: 2, pos: 10 }, right: { n: 1, pos: 20 } });
  s.dyn.theta = 0.1;
  settle(s);
  assert.equal(lever.status(s), '平衡');
  assert.ok(Math.abs(s.dyn.theta) < 0.5 * DEG);
});

test('摩擦带：力矩差小于 0.0005 N·m 时停在水平；稍大就偏一点', () => {
  const s = level();
  s.ops.nutR = -1.58;                // 绕过 sanitize：力矩差约 0.0004 N·m
  settle(s);
  assert.equal(lever.status(s), '平衡');
  assert.ok(Math.abs(s.dyn.theta) < 0.5 * DEG);
  const t = level();
  t.ops.nutR = -1;                   // 力矩差约 0.0025 N·m
  settle(t);
  assert.equal(lever.status(t), '右端下沉');
  assert.ok(Math.abs(t.dyn.theta) > 0.5 * DEG && Math.abs(t.dyn.theta) < 3 * DEG);
});

test('held：轻推拖动期间不推进', () => {
  const s = make();
  s.dyn.held = true;
  settle(s, 1);
  assert.equal(s.dyn.theta, 0);
  assert.equal(s.t, 0);
});

test('读数与记录：F、l、F·l、状态', () => {
  const s = settle(level({ left: { n: 2, pos: 10 }, right: { n: 1, pos: 20 } }));
  assert.equal(val(s, 'F1'), 1);
  assert.equal(val(s, 'l1'), 10);
  assert.equal(val(s, 'F2'), 0.5);
  assert.equal(val(s, 'l2'), 20);
  assert.equal(val(s, 'M1'), 10);
  assert.equal(val(s, 'M2'), 10);
  assert.equal(lever.readouts(s).find((r) => r.key === 'status').text, '平衡');
  const row = lever.capture(s);
  assert.deepEqual(row, { F1: 1, l1: 10, F2: 0.5, l2: 20, M1: 10, M2: 10, status: '平衡', mode: 'weights' });
  assert.deepEqual(lever.capture(s, true), row);     // 钩码模式没有带分度的读数，噪声不改变结果
});

test('读数：g = 9.8 时钩码重按 0.49 N 计', () => {
  const s = level({ left: { n: 3, pos: 5 } });
  Object.assign(s.params, { g: 9.8 });
  assert.ok(Math.abs(val(s, 'F1') - 1.47) < 1e-9);
});

test('结论：三个平衡且 F、l 有变化的组 → 通过', () => {
  const rows = [
    [2, 10, 1, 20],
    [3, 10, 2, 15],
    [4, 5, 1, 20],
  ].map(([ln, lp, rn, rp]) => lever.capture(settle(level({ left: { n: ln, pos: lp }, right: { n: rn, pos: rp } }))));
  const c = lever.conclude(rows);
  assert.equal(c.ok, true);
  assert.match(c.text, /F₁l₁ = F₂l₂/);
});

test('结论：不足 3 组 / F 或 l 没变化 / 偏差过大 / 混有不平衡的组', () => {
  const rows = [
    [2, 10, 1, 20],
    [3, 10, 2, 15],
    [4, 5, 1, 20],
  ].map(([ln, lp, rn, rp]) => lever.capture(settle(level({ left: { n: ln, pos: lp }, right: { n: rn, pos: rp } }))));
  const bad = { F1: 1, l1: 10, F2: 0.5, l2: 15, M1: 10, M2: 7.5, status: '平衡', mode: 'weights' };
  const unbalanced = { ...rows[0], status: '右端下沉' };

  assert.equal(lever.conclude(rows.slice(0, 2)).ok, false);
  assert.match(lever.conclude(rows.slice(0, 2)).text, /不足 3 组/);
  assert.equal(lever.conclude([rows[0], rows[0], rows[0]]).ok, false);
  assert.match(lever.conclude([rows[0], rows[0], rows[0]]).text, /没有变化/);
  assert.equal(lever.conclude([rows[0], rows[2], bad]).ok, false);
  assert.match(lever.conclude([rows[0], rows[2], bad]).text, /第 3 组/);
  assert.equal(lever.conclude([]).ok, false);
  const mixed = lever.conclude([...rows, unbalanced]);
  assert.equal(mixed.ok, true);
  assert.match(mixed.text, /另有 1 组不平衡/);
});

test('结论：调平后的空杠杆（F₁ = 0）不算证据', () => {
  const real = [
    [2, 10, 1, 20],
    [3, 10, 2, 15],
    [4, 5, 1, 20],
  ].map(([ln, lp, rn, rp]) => lever.capture(settle(level({ left: { n: ln, pos: lp }, right: { n: rn, pos: rp } }))));
  const empty = lever.capture(settle(level()));          // 两个螺母调平、没挂钩码的空杠杆
  assert.equal(empty.F1, 0);
  assert.equal(empty.status, '平衡');
  const withEmpty = lever.conclude([empty, real[0], real[1]]);
  assert.equal(withEmpty.ok, false);
  assert.match(withEmpty.text, /不足 3 组/);
  assert.equal(lever.conclude(real).ok, true);            // 三组真数据照常通过
});

test('sanitize：越界夹回、吸附、非法值回默认', () => {
  const s = make({ nutL: 7, nutR: -9, left: { n: 9, pos: 23 }, right: { n: -2, pos: 12 } });
  assert.equal(s.ops.nutL, 2);
  assert.equal(s.ops.nutR, -2);
  assert.equal(s.ops.left.n, 4);
  assert.equal(s.ops.left.pos, 25);
  assert.equal(s.ops.right.n, 0);
  assert.equal(s.ops.right.pos, 10);
  assert.equal(make({ nutL: 0.3 }).ops.nutL, 0.5);
  assert.equal(make({ nutL: 0.2 }).ops.nutL, 0);
  assert.equal(make({ left: { n: 2.6, pos: 12.4 } }).ops.left.n, 3);
  assert.equal(make({ left: { n: 2.6, pos: 12.4 } }).ops.left.pos, 10);
  const bad = make({ nutL: NaN, left: { n: NaN, pos: NaN } });
  assert.equal(bad.ops.nutL, 0);
  assert.equal(bad.ops.left.n, 0);
  assert.equal(bad.ops.left.pos, 5);
});

test('sanitize：非法的 g 退回默认 10', () => {
  for (const bad of ['x', null, undefined, NaN, Infinity, -5, 0, {}]) {
    const s = make({}, { g: bad });
    assert.equal(s.params.g, 10);
  }
  assert.equal(make({}, { g: 9.8 }).params.g, 9.8);
});

test('reset：器材恢复原状，参数保留', () => {
  const s = settle(level({ left: { n: 3, pos: 15 }, right: { n: 2, pos: 10 } }), 1);
  Object.assign(s.params, { g: 9.8 });
  lever.reset(s);
  assert.deepEqual(s.ops, lever.createState().ops);
  assert.deepEqual(s.dyn, { theta: 0, omega: 0, held: false, still: 0, fault: false });
  assert.equal(s.t, 0);
  assert.equal(s.params.g, 9.8);
});

test('数值保护：出现非有限值时保持上一状态', () => {
  const s = make();
  s.dyn.theta = NaN;
  assert.doesNotThrow(() => lever.step(s, H));
  assert.ok(Number.isNaN(s.dyn.theta));
  assert.equal(s.t, 0);
});

test('故障标志：算出非有限值时置位，sanitize 不清除，重置后复位', () => {
  const s = make();
  assert.equal(s.dyn.fault, false);
  lever.step(s, H);
  assert.equal(s.dyn.fault, false);                     // 正常推进不置位
  s.dyn.theta = NaN;
  lever.step(s, H);
  assert.equal(s.dyn.fault, true);                      // step 静默返回，标志留下来给面板提示
  assert.ok(Number.isNaN(s.dyn.theta));
  lever.sanitize(s);
  assert.equal(s.dyn.fault, true);
  lever.reset(s);
  assert.equal(s.dyn.fault, false);
  assert.equal(lever.createState().dyn.fault, false);
});

test('status：角速度大于静止阈值时报告摆动中', () => {
  const s = make();
  s.dyn.omega = 0.05;                 // 静止阈值是 1e-3 rad/s
  assert.equal(lever.status(s), '摆动中');
});

test('readouts：key 顺序固定为 F1, l1, F2, l2, M1, M2, theta, status', () => {
  const s = make();
  assert.deepEqual(lever.readouts(s).map((r) => r.key), ['F1', 'l1', 'F2', 'l2', 'M1', 'M2', 'theta', 'status']);
});

test('status：摆到最高点、角速度过零的那一瞬间仍报摆动中', () => {
  const s = level({ left: { n: 1, pos: 10 }, right: { n: 1, pos: 15 } });   // 右端偏重：会摆过头再回来
  let turningPoints = 0;
  for (let i = 0; i < 8 / H; i++) {
    const before = s.dyn.omega;
    lever.step(s, H);
    if (before !== 0 && Math.sign(s.dyn.omega) !== Math.sign(before) && Math.abs(s.dyn.omega) < 1e-3) {
      turningPoints++;
      assert.equal(lever.status(s), '摆动中');
    }
  }
  assert.ok(turningPoints >= 1, `没有经过最高点（turningPoints = ${turningPoints}）`);
  assert.equal(lever.status(s), '右端下沉');   // 最终停稳
});

/** 启用测力计：作用点 pos（cm），拉环在挂钩下方 len 厘米、偏右 dx 厘米 */
const withScale = (left, pos, len, dx = 0) => {
  const s = level({ left });
  s.ops.scale = { on: true, pos, hx: pos + dx, hy: lever.PIVOT_Y - 4.66 - len, init: true };
  return s;
};

test('测力计：竖直向下拉，平衡时 F·l = F₁·l₁', () => {
  const s = settle(withScale({ n: 2, pos: 15 }, 15, 13));     // 伸长 1 cm → 1 N × 15 cm = 1 N × 15 cm
  assert.equal(lever.status(s), '平衡');
  assert.ok(Math.abs(val(s, 'F2') - 1) < 1e-9);
  assert.ok(Math.abs(val(s, 'l2') - 15) < 1e-9);
  assert.ok(Math.abs(val(s, 'M1') - val(s, 'M2')) < 1e-9);
  assert.equal(lever.capture(s).mode, 'scale');
});

test('测力计：斜拉时力臂是支点到作用线的垂直距离', () => {
  // 挂钩在支点右 15 cm、下 4.66 cm；拉力 2 N（拉环距挂钩 14 cm），与竖直方向成 20°。
  // 力臂 = 15·cos20° − 4.66·sin20° = 12.5 cm，与左侧 2 个钩码 × 25 cm 平衡。
  const phi = (20 * Math.PI) / 180;
  const len = 14;
  const s = withScale({ n: 2, pos: 25 }, 15, len, len * Math.sin(phi));
  s.ops.scale.hy = lever.PIVOT_Y - 4.66 - len * Math.cos(phi);
  settle(s);
  assert.equal(lever.status(s), '平衡');
  assert.ok(Math.abs(val(s, 'F2') - 2) < 1e-6);
  assert.ok(Math.abs(val(s, 'l2') - 12.5) < 1e-6, `l2 = ${val(s, 'l2')}`);
  assert.ok(Math.abs(val(s, 'M1') - val(s, 'M2')) < 1e-6);
});

test('测力计：松弛时没有拉力，超量程时封顶 5 N 并提示', () => {
  const slack = withScale({ n: 0, pos: 15 }, 15, 10);           // 比原长还短
  assert.equal(lever.scaleForce(slack).F, 0);
  const over = withScale({ n: 0, pos: 15 }, 15, 20);            // 伸长 8 cm → 本应 8 N
  assert.equal(lever.scaleForce(over).F, 5);
  assert.equal(lever.scaleForce(over).over, true);
  assert.equal(lever.readouts(over).find((r) => r.key === 'over').text, '超过量程');
  assert.equal(lever.readouts(slack).find((r) => r.key === 'over'), undefined);
});

test('测力计：启用时右侧钩码清零；刚启用时拉环在挂钩正下方 14 cm', () => {
  const s = level({ left: { n: 1, pos: 10 }, right: { n: 3, pos: 20 } });
  s.ops.scale = { on: false, pos: 15, hx: 0, hy: 0, init: false };
  s.ops.scale.on = true;
  lever.sanitize(s);
  assert.equal(s.ops.right.n, 0);
  assert.equal(s.ops.scale.hx, 15);
  assert.ok(Math.abs(s.ops.scale.hy - (lever.PIVOT_Y - 4.66 - 14)) < 1e-9);
  s.ops.scale.on = false;
  lever.sanitize(s);
  s.ops.scale.on = true;
  lever.sanitize(s);
  assert.equal(s.ops.scale.init, true);
});

test('测力计：带读数误差的记录仍在结论容差内', () => {
  const phi = (20 * Math.PI) / 180;
  const rows = [
    [2, 15, 15, 13, 0],                        // 1 N × 15 cm
    [2, 25, 15, 14, 14 * Math.sin(phi)],       // 2 N × 12.5 cm（斜拉 20°）
    [3, 10, 10, 13.5, 0],                      // 1.5 N × 10 cm
  ].map(([ln, lp, pos, len, dx]) => {
    const s = withScale({ n: ln, pos: lp }, pos, len, dx);
    if (dx) s.ops.scale.hy = lever.PIVOT_Y - 4.66 - len * Math.cos(phi);
    return lever.capture(settle(s), true);
  });
  assert.equal(lever.conclude(rows).ok, true, JSON.stringify(rows));
  assert.equal(rows[0].mode, 'scale');
});

test('测力计：杠杆倾斜时启用，拉环仍在挂钩正下方 14 cm（约 2 N）', () => {
  const s = settle(make());                          // 默认状态：右端偏重，停稳后右倾约 8°
  s.ops.scale = { on: true, pos: 15, hx: 0, hy: 0, init: false };
  lever.sanitize(s);
  const sf = lever.scaleForce(s);
  assert.ok(Math.abs(sf.F - 2) < 1e-6, `F = ${sf.F}`);
  const below = Math.hypot(s.ops.scale.hx - sf.px * 100, s.ops.scale.hy - (lever.PIVOT_Y + sf.py * 100));
  assert.ok(Math.abs(below - 14) < 1e-6, `拉环到挂钩 ${below} cm`);
  assert.ok(Math.abs(s.dyn.theta) > 0.1, `θ = ${s.dyn.theta}`);   // 确实是倾斜着启用的情形
});

test('测力计：启用之后 sanitize 不再挪动拉环', () => {
  const s = settle(make());
  s.ops.scale = { on: true, pos: 15, hx: 0, hy: 0, init: false };
  lever.sanitize(s);
  s.ops.scale.hx = 20;
  s.ops.scale.hy = 5;
  lever.sanitize(s);
  assert.equal(s.ops.scale.hx, 20);
  assert.equal(s.ops.scale.hy, 5);
});

/** 启用测力计并过一遍 sanitize（拉环落在挂钩正下方 14 cm）；返回状态 */
const scaled = (left = {}, pos = 15) => {
  const s = level(left);
  s.ops.scale = { on: true, pos, hx: 0, hy: 0, init: false };
  lever.sanitize(s);
  return s;
};
const hookOf = (s) => {
  const sf = lever.scaleForce(s);
  return { x: sf.px * 100, y: lever.PIVOT_Y + sf.py * 100 };
};
const ringDist = (s) => {
  const h = hookOf(s);
  return Math.hypot(s.ops.scale.hx - h.x, s.ops.scale.hy - h.y);
};

test('测力计拉环规则 1：换挂孔时拉环跟着挂钩平移，读数不跳', () => {
  const s = scaled({ left: { n: 2, pos: 15 } });
  assert.ok(Math.abs(lever.scaleForce(s).F - 2) < 1e-9);          // 伸长 2 cm → 2.0 N
  // 拉环要是不跟着挪：挂钩去了 25 cm 而拉环留在 15 cm，弹簧得伸长 5.2 cm（5.2 N），读数封顶在 5 N 并报超过量程
  const stuck = { ...s, ops: { ...s.ops, scale: { ...s.ops.scale, pos: 25 } } };
  assert.equal(lever.scaleForce(stuck).F, 5);
  assert.equal(lever.scaleForce(stuck).over, true);
  s.ops.scale.pos = 25;                                            // 点另一个挂孔
  lever.sanitize(s);
  const sf = lever.scaleForce(s);
  assert.ok(Math.abs(sf.F - 2) < 1e-9, `F = ${sf.F}`);             // 仍是 2.0 N
  assert.equal(sf.over, false);
  assert.equal(s.ops.scale.pos0, 25);
  assert.ok(Math.abs(s.ops.scale.hx - 25) < 1e-9);
  assert.ok(Math.abs(s.ops.scale.hy - (lever.PIVOT_Y - 4.66 - 14)) < 1e-9);
  assert.ok(Math.abs(ringDist(s) - 14) < 1e-9);                    // 拉环到挂钩的距离没变
});

test('测力计拉环规则 1：倾斜时换孔只沿尺身方向平移，方向与长度都不变', () => {
  const s = scaled();
  s.dyn.theta = -0.2;                                              // 右端下沉约 11.5°
  s.ops.scale.hx = 22;                                             // 斜下方拉，离挂钩约 16.6 cm
  s.ops.scale.hy = 6;
  lever.sanitize(s);
  const before = lever.scaleForce(s);
  assert.ok(before.F > 4, `F = ${before.F}`);
  s.ops.scale.pos = 25;
  lever.sanitize(s);
  const after = lever.scaleForce(s);
  assert.ok(Math.abs(after.F - before.F) < 1e-9, `F: ${before.F} → ${after.F}`);
  assert.ok(Math.abs(after.ux - before.ux) < 1e-9 && Math.abs(after.uy - before.uy) < 1e-9);
  assert.ok(Math.abs(s.ops.scale.hx - 22 - 10 * Math.cos(-0.2)) < 1e-9);   // 位移 = 10 cm ×（cos θ, sin θ）
  assert.ok(Math.abs(s.ops.scale.hy - 6 - 10 * Math.sin(-0.2)) < 1e-9);
});

test('测力计拉环规则 2：拉环不能高于挂钩（不能穿过尺身或刀承）', () => {
  const s = scaled();
  s.ops.scale.hx = 30;
  s.ops.scale.hy = 28;                                             // 拖到挂钩上方：尺身（y 24–27）就在那儿
  lever.sanitize(s);
  const h = hookOf(s);
  assert.ok(Math.abs(s.ops.scale.hy - h.y) < 1e-9, `hy = ${s.ops.scale.hy}`);   // 被拉回挂钩的高度
  assert.equal(s.ops.scale.hx, 30);                                // 水平方向照旧
  assert.ok(lever.scaleForce(s).uy <= 1e-12);                      // 拉力方向不朝上
  // 竖直向下、斜向下都还能拉
  s.ops.scale.hx = 19;
  s.ops.scale.hy = 10.2;
  lever.sanitize(s);
  assert.equal(s.ops.scale.hx, 19);
  assert.equal(s.ops.scale.hy, 10.2);
});

test('测力计拉环规则 3：拉环到挂钩不能短于原长 12 cm', () => {
  const s = scaled();
  s.ops.scale.hx = 15;
  s.ops.scale.hy = 15;                                             // 离挂钩只有 8.34 cm：手"钻进"测力计里
  lever.sanitize(s);
  assert.ok(Math.abs(ringDist(s) - 12) < 1e-9, `d = ${ringDist(s)}`);
  assert.ok(Math.abs(s.ops.scale.hx - 15) < 1e-9);                 // 沿原方向（正下方）推出去
  assert.ok(Math.abs(s.ops.scale.hy - (lever.PIVOT_Y - 4.66 - 12)) < 1e-9);

  s.ops.scale.hx = 19;
  s.ops.scale.hy = lever.PIVOT_Y - 4.66;                           // 水平靠近 4 cm：沿原方向推出去
  lever.sanitize(s);
  assert.ok(Math.abs(ringDist(s) - 12) < 1e-9, `d = ${ringDist(s)}`);
  assert.ok(s.ops.scale.hx > 19 && Math.abs(s.ops.scale.hy - (lever.PIVOT_Y - 4.66)) < 1e-9);

  const h = hookOf(s);
  s.ops.scale.hx = h.x;
  s.ops.scale.hy = h.y;                                            // 正好压在挂钩上：放到正下方 12 cm
  lever.sanitize(s);
  assert.ok(Math.abs(s.ops.scale.hx - h.x) < 1e-9 && Math.abs(s.ops.scale.hy - (h.y - 12)) < 1e-9);
});

test('测力计拉环规则 1：旧存档没有 pos0 时不挪拉环；之后换孔才平移', () => {
  const s = level();
  s.ops.scale = { on: true, pos: 15, hx: 15, hy: lever.PIVOT_Y - 4.66 - 14, init: true };   // 旧版本存档：没有 pos0
  lever.sanitize(s);
  assert.equal(s.ops.scale.hx, 15);
  assert.equal(s.ops.scale.hy, lever.PIVOT_Y - 4.66 - 14);
  assert.equal(s.ops.scale.pos0, 15);
  s.ops.scale.pos = 20;
  lever.sanitize(s);
  assert.ok(Math.abs(s.ops.scale.hx - 20) < 1e-9);
  assert.equal(s.ops.scale.hy, lever.PIVOT_Y - 4.66 - 14);
  s.ops.scale.on = false;                                          // 测力计关着时不动 pos0
  s.ops.scale.pos = 5;
  lever.sanitize(s);
  assert.equal(s.ops.scale.pos0, 20);
  s.ops.scale.on = true;                                           // 再打开：拉环重新放到新挂孔的正下方
  lever.sanitize(s);
  assert.equal(s.ops.scale.pos0, 5);
  assert.ok(Math.abs(s.ops.scale.hx - 5) < 1e-9);
});

test('测力计：超量程时 F₂ 读作「> 5.0 N」，数值仍是 5；松弛时 l₂ 仍是「—」', () => {
  const over = withScale({ n: 0, pos: 15 }, 15, 20);               // 伸长 8 cm → 本应 8 N
  const f2 = lever.readouts(over).find((r) => r.key === 'F2');
  assert.equal(f2.text, '> 5.0 N');
  assert.equal(f2.value, 5);                                       // capture 与 F₂l₂ 照常用 5
  assert.equal(lever.capture(over).F2, 5);
  assert.equal(lever.readouts(withScale({ n: 0, pos: 15 }, 15, 13)).find((r) => r.key === 'F2').text, undefined);
  assert.deepEqual(lever.readouts(withScale({ n: 0, pos: 15 }, 15, 10)).find((r) => r.key === 'l2'), { key: 'l2', label: 'l₂', value: 0, unit: 'cm', digits: 1, text: '—' });
});

test('结论：空杠杆与不平衡的组分开计数', () => {
  const real = [
    [2, 10, 1, 20],
    [3, 10, 2, 15],
    [4, 5, 1, 20],
  ].map(([ln, lp, rn, rp]) => lever.capture(settle(level({ left: { n: ln, pos: lp }, right: { n: rn, pos: rp } }))));
  const empty = lever.capture(settle(level()));                   // 调平后的空杠杆：表格里是「平衡」
  const unbalanced = { ...real[0], status: '右端下沉' };

  assert.match(lever.conclude([...real, unbalanced]).text, /另有 1 组不平衡，未计入。$/);   // 只有不平衡：措辞不变
  const mixed = lever.conclude([...real, unbalanced, empty, empty]);
  assert.equal(mixed.ok, true);
  assert.match(mixed.text, /另有 1 组不平衡、2 组空杠杆，未计入。$/);
  const onlyEmpty = lever.conclude([empty, empty, empty]);
  assert.equal(onlyEmpty.ok, false);
  assert.match(onlyEmpty.text, /另有 3 组空杠杆，未计入。$/);      // 三行都是「平衡」，不能说成不平衡
  assert.ok(!onlyEmpty.text.includes('不平衡'));
  assert.equal(lever.conclude(real).text.includes('另有'), false); // 没有被排除的行就不加尾巴
});

test('测力计：真实路径的旧存档（默认状态没有 pos0，pos 是别的孔）读数不跳', () => {
  const s = lever.createState();                                     // 默认状态不带 pos0——旧存档合并进来就是这个形状
  Object.assign(s.ops.scale, { on: true, init: true, pos: 25, hx: 25, hy: lever.PIVOT_Y - 4.66 - 14 });
  const before = lever.scaleForce(s).F;
  lever.sanitize(s);
  assert.equal(s.ops.scale.hx, 25);
  assert.equal(s.ops.scale.hy, lever.PIVOT_Y - 4.66 - 14);
  assert.equal(s.ops.scale.pos0, 25);                                // 第一次 sanitize 之后才记下
  assert.ok(Math.abs(lever.scaleForce(s).F - before) < 1e-9);
});
