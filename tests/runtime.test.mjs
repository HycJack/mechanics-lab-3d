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
  const { row } = rt.record();
  assert.equal(row.status, '平衡');
  assert.equal(rt.rows.length, 1);
  rt.removeRow(0);
  assert.equal(rt.rows.length, 0);
  for (let i = 0; i < 205; i++) rt.record();
  assert.equal(rt.rows.length, 200);
  rt.clearRows();
  assert.equal(rt.rows.length, 0);
});

test('record：返回 { row, dropped }，满 200 行后丢掉最旧的一行', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  settle(rt);
  const first = rt.record();
  assert.equal(first.dropped, false);
  assert.equal(first.row.status, '平衡');
  for (let i = 1; i < 200; i++) assert.equal(rt.record().dropped, false);
  assert.equal(rt.rows.length, 200);
  const oldest = rt.rows[0];
  const overflow = rt.record();
  assert.equal(overflow.dropped, true);                 // 界面据此告诉学生"最旧的一行已被替换"
  assert.equal(rt.rows.length, 200);
  assert.ok(!rt.rows.includes(oldest), '最旧的一行应当被丢掉');
});

test('撤销删除：行回到原位（行数变少时回到末尾）；record 与 clearRows 之后撤销不了', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  for (const n of [1, 2, 3]) { rt.setControl('ops.left.n', n); settle(rt); rt.record(); }
  assert.equal(rt.rows.length, 3);
  const middle = rt.rows[1];
  rt.removeRow(1);
  assert.equal(rt.rows.length, 2);
  assert.equal(rt.restoreRow(), true);
  assert.equal(rt.rows.length, 3);
  assert.equal(rt.rows[1], middle);                     // 回到原位
  assert.equal(rt.restoreRow(), false);                 // 没有可撤销的了

  const third = rt.rows[2];
  rt.removeRow(2);                                      // 记住第 3 行
  rt.rows.length = 1;                                   // 行数变少（恢复存档会作废可撤销行，见后面的测试；这里直接截短）
  assert.equal(rt.restoreRow(), true);
  assert.equal(rt.rows.length, 2);
  assert.equal(rt.rows[1], third);                      // 放回末尾

  rt.removeRow(0);
  rt.record();
  assert.equal(rt.restoreRow(), false);                 // record 之后不能撤销
  rt.removeRow(0);
  rt.clearRows();
  assert.equal(rt.restoreRow(), false);                 // 清空之后不能撤销
});

test('结论过期：得出结论后再改数据，stale 为 true、结论清空；restore 之后算"没得出过"', () => {
  const rt = new BenchRuntime(bench, { save: false });
  assert.equal(rt.concluded, false);
  assert.equal(rt.stale, false);
  rt.record();                                          // 没得出过结论：改数据不算过期
  assert.equal(rt.stale, false);
  rt.conclude();
  assert.equal(rt.concluded, true);
  assert.equal(rt.stale, false);
  assert.ok(rt.conclusion);
  rt.record();
  assert.equal(rt.stale, true);
  assert.equal(rt.conclusion, null);
  rt.conclude();
  assert.equal(rt.stale, false);
  rt.removeRow(0);
  assert.equal(rt.stale, true);
  rt.conclude();
  rt.clearRows();
  assert.equal(rt.stale, true);
  assert.equal(rt.conclusion, null);
  rt.conclude();
  rt.restore({ rows: [] });
  assert.equal(rt.concluded, false);
  assert.equal(rt.stale, false);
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

test('图表过滤：filter 的第二个参数是当前 state；只写一个参数的 filter 照常工作', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  rt.setControl('ops.left.n', 2); rt.setControl('ops.left.pos', 10);
  rt.setControl('ops.right.n', 1); rt.setControl('ops.right.pos', 20);
  settle(rt);
  rt.record();                                          // 平衡
  rt.setControl('ops.left.n', 4);                       // 4×10 ≠ 1×20 → 不平衡
  settle(rt);
  rt.record();
  assert.deepEqual(rt.chartPoints(bench.charts[0]), [{ x: 10, y: 10 }]);   // 杠杆的 filter 只看行：一个参数照常工作

  const seen = [];
  const chart = { x: 'M2', y: 'M1', filter: (r, s) => { seen.push(s); return r.status === '平衡' && s.ops.left.n === 2; } };
  assert.deepEqual(rt.chartPoints(chart), []);           // 当前左侧 4 个钩码：平衡的那一行也不画
  rt.setControl('ops.left.n', 2);
  assert.deepEqual(rt.chartPoints(chart), [{ x: 10, y: 10 }]);
  assert.equal(seen.length, 4);                         // 每行调用一次
  assert.ok(seen.every((s) => s === rt.state), '第二个参数是运行时当前的 state');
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

test('CSV：公式防护（= + - @ 制表符 回车开头加撇号）与 blank 列写「—」', () => {
  const csvBench = {
    ...bench,
    id: 'csv-test',
    table: {
      columns: [
        { key: 'F1', label: 'F₁', unit: 'N', digits: 2 },
        { key: 'note', label: '备注' },
        { key: 'l2', label: 'l₂', unit: 'cm', digits: 1, blank: (r) => r.mode === 'scale' },
      ],
      capture: (s, noise) => lever.capture(s, noise),
    },
  };
  const rt = new BenchRuntime(csvBench, { save: false });
  rt.rows.push(
    { F1: 1.5, note: '=1+1', l2: 10, mode: 'weights' },
    { F1: -2, note: '-cmd', l2: 0, mode: 'scale' },
    { F1: 3, note: '@SUM(A1)', l2: 5, mode: 'weights' },
    { F1: 4, note: '\tTab', l2: 5, mode: 'weights' },
    { F1: 5, note: '\rCR', l2: 5, mode: 'weights' },
    { F1: 6, note: '普通,带逗号', l2: 5, mode: 'weights' },
    { F1: 7, note: '正常', l2: 5, mode: 'weights' },
  );
  const lines = rt.csvText().replace('\uFEFF', '').trimEnd().split('\r\n');
  assert.equal(lines[0], '序号,F₁(N),备注,l₂(cm)');
  assert.equal(lines[1], "1,1.50,'=1+1,10.0");
  assert.equal(lines[2], "2,-2.00,'-cmd,—");           // 数值单元格不加撇号；blank 为真的列写「—」
  assert.equal(lines[3], "3,3.00,'@SUM(A1),5.0");
  assert.equal(lines[4], "4,4.00,'\tTab,5.0");
  assert.equal(lines[5], `5,5.00,"'\rCR",5.0`);         // 含回车，按 CSV 规则加引号
  assert.equal(lines[6], '6,6.00,"普通,带逗号",5.0');
  assert.equal(lines[7], '7,7.00,正常,5.0');
});

test('存档：ops 里的数组按类型逐个恢复（按值拷贝）', () => {
  const sim = {
    createState: () => ({ params: {}, ops: { nums: [1, 2], flags: [], names: ['a'], keep: [1], obj: { a: 1 } }, dyn: {}, t: 0 }),
    sanitize: (s) => s,
    step() {},
    reset() {},
    readouts: () => [],
  };
  const arrBench = { id: 'array-test', sim, table: { columns: [{ key: 'status', label: '状态' }], capture: () => ({ status: '' }) }, conclude: () => ({ ok: false, text: '' }) };
  const rt = new BenchRuntime(arrBench, { save: false });
  const saved = { nums: [3, 'x', 4, null], flags: [true, 1, 'a', null, { x: 1 }], names: ['b', 2], keep: { a: 1 }, obj: [1, 2] };
  rt.restore({ ops: saved });
  assert.deepEqual(rt.state.ops.nums, [3, 4]);          // 只收下与目标首元素同类型的
  assert.deepEqual(rt.state.ops.flags, [true, 1, 'a']); // 目标为空：number / boolean / string 都收
  assert.deepEqual(rt.state.ops.names, ['b']);
  assert.deepEqual(rt.state.ops.keep, [1]);            // 存档里不是数组：原样不动
  assert.deepEqual(rt.state.ops.obj, { a: 1 });        // 目标是对象、存档是数组：跳过
  saved.nums.push(9);
  assert.deepEqual(rt.state.ops.nums, [3, 4]);         // 按值拷贝：之后改存档不影响状态
});

test('旧存档：行里缺后来才加的列时，restore 先交给 table.fill 补（补不上才丢）', () => {
  const modeLabel = (mode) => (mode === 'scale' ? '测力计' : '钩码');
  const capture = (s, noise) => { const row = lever.capture(s, noise); return { ...row, modeLabel: modeLabel(row.mode) }; };
  const oldBench = {
    ...bench,
    id: 'old-save-test',
    table: {
      columns: [
        { key: 'F1', label: 'F₁', unit: 'N', digits: 2 },
        { key: 'F2', label: 'F₂', unit: 'N', digits: 2 },
        { key: 'modeLabel', label: '方式' },
        { key: 'status', label: '状态' },
      ],
      capture,
      fill: (row) => { if (row.modeLabel === undefined) row.modeLabel = modeLabel(row.mode); },
    },
  };
  const rt = new BenchRuntime(oldBench, { save: false });
  rt.setControl('ops.left.n', 2);
  rt.record();
  assert.equal(rt.rows[0].modeLabel, '钩码');                  // 新记录自带这一列

  const old = [                                               // 这一版之前的存档：没有 modeLabel
    { F1: 1, F2: 0.5, status: '平衡', mode: 'weights' },
    { F1: 1, F2: 1.1, status: '平衡', mode: 'scale' },
    { F1: 1, F2: 0.5, status: '平衡' },                       // 更旧的存档：连 mode 都没有
  ];
  rt.restore({ rows: old });
  assert.equal(rt.rows.length, 3);
  assert.deepEqual(rt.rows.map((r) => r.modeLabel), ['钩码', '测力计', '钩码']);
  assert.equal(old[0].modeLabel, undefined);                   // 补的是恢复出来的行，存档对象本身不动

  rt.restore({ rows: [{ F1: 1, status: '平衡', mode: 'weights' }] });                     // 缺的不是 fill 负责的列：补不上，丢弃
  assert.equal(rt.rows.length, 0);
  rt.restore({ rows: [{ F1: 1, F2: 0.5, status: '平衡', mode: 'weights', modeLabel: { x: 1 } }] });   // 列值类型不对：丢弃
  assert.equal(rt.rows.length, 0);

  const noFill = new BenchRuntime({ ...oldBench, table: { ...oldBench.table, fill: undefined } }, { save: false });
  noFill.restore({ rows: old });                              // 没声明 fill 的试验台：缺列的行照旧丢弃
  assert.equal(noFill.rows.length, 0);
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

test('暂停期间改器材：dirtyWhilePaused 置位，恢复运行后清除', () => {
  const rt = new BenchRuntime(bench, { save: false });
  assert.equal(rt.dirtyWhilePaused, false);
  rt.setRunning(false);
  rt.setControl('ops.left.n', 2);              // 暂停中动面板：状态没跟着走
  assert.equal(rt.dirtyWhilePaused, true);
  rt.setRunning(true);
  assert.equal(rt.dirtyWhilePaused, false);     // 恢复运行后状态会重新跟上
  rt.setRunning(false);
  rt.touched();                                // 3D 热点改 ops 也算
  assert.equal(rt.dirtyWhilePaused, true);
  rt.setRunning(true);
  rt.setControl('ops.left.n', 1);              // 运行中改器材不算
  assert.equal(rt.dirtyWhilePaused, false);
  rt.setRunning(false);
  rt.reset();                                  // 暂停中重置也算
  assert.equal(rt.dirtyWhilePaused, true);
});

test('旧存档恢复：ops.scale 没有 pos0 时拉环留在原处', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.restore({ ops: { scale: { on: true, init: true, pos: 25, hx: 25, hy: 9.34 } } });   // 旧版本写下的存档：没有 pos0
  rt.sim.sanitize(rt.state);
  assert.equal(rt.state.ops.scale.hx, 25);
  assert.equal(rt.state.ops.scale.hy, 9.34);
});

test('恢复存档会作废已有的结论与可撤销行', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  settle(rt);
  rt.record();
  rt.removeRow(0);
  rt.conclude();
  rt.restore({ rows: [{ F1: 1, l1: 10, M1: 10, status: '平衡' }] });
  assert.equal(rt.conclusion, null);
  assert.equal(rt.lastRemoved, null);
  assert.equal(rt.restoreRow(), false);
});

test('存档恢复：末尾调用 bench.restore?.(state)；没有这个钩子的试验台照常恢复', () => {
  const seen = [];
  const hookBench = {
    ...bench,
    id: 'restore-hook-test',
    restore: (s) => { seen.push({ state: s, n: s.ops.left.n, hx: s.ops.scale.hx }); s.ops.scale.hx = 25; },   // 把拉环放回原处
  };
  const rt = new BenchRuntime(hookBench, { save: false });
  assert.equal(seen.length, 0);                         // 没有存档：不调用
  rt.setControl('ops.left.n', 3);
  rt.restore({ ops: { left: { n: 2 }, scale: { hx: 30, hy: 20 } } });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].state, rt.state);                // 传的是运行时自己的 state
  assert.equal(seen[0].n, 2);                           // 存档先合并……
  assert.equal(seen[0].hx, 30);
  assert.equal(rt.getControl('ops.scale.hx'), 25);      // ……钩子再整理位置

  rt.restore('这不是对象');                             // 存档不是对象：直接返回，不调用钩子
  rt.restore(null);
  assert.equal(seen.length, 1);

  writeSave('restore-hook-test', { ops: { left: { n: 3 }, scale: { hx: 30, hy: 20 } } });
  const rt2 = new BenchRuntime(hookBench);              // 构造时从存档恢复：走同一个钩子
  assert.equal(seen.length, 2);
  assert.equal(seen[1].n, 3);
  assert.equal(rt2.getControl('ops.scale.hx'), 25);
  clearSave('restore-hook-test');

  assert.equal(bench.restore, undefined);               // 杠杆没有这个钩子：照常恢复，不抛错
  const leverRt = new BenchRuntime(bench, { save: false });
  assert.doesNotThrow(() => leverRt.restore({ ops: { left: { n: 2 } } }));
  assert.equal(leverRt.getControl('ops.left.n'), 2);
});

test('内核的 step 收到读数误差开关（第三个参数）', () => {
  const seen = [];
  const spyBench = { ...bench, id: 'noise-spy', sim: { ...lever, step: (s, dt, noise) => { seen.push(noise); lever.step(s, dt); } } };
  const rt = new BenchRuntime(spyBench, { save: false });
  rt.step(1 / 60);                                  // 4 个整步
  assert.equal(seen.length, 4);
  assert.ok(seen.every((n) => n === true));         // 默认打开
  rt.setNoise(false);
  rt.step(1 / 60);
  assert.equal(seen.length, 8);
  assert.ok(seen.slice(4).every((n) => n === false));
});
