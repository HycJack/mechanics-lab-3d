// 探究加速度与力、质量的关系 —— 表现层：建模、热点、把内核状态同步到模型
// 规格：docs/superpowers/specs/2026-12-31-mechanics-lab-stage3-newton2-design.md
import * as THREE from 'three';
import * as sim from '../sim/newton2.js';
import { buildBoard } from '../apparatus/board.js';
import { buildCart, CART } from '../apparatus/cart.js';
import { buildPhotogate } from '../apparatus/photogate.js';
import { buildPulley, PULLEY } from '../apparatus/pulley.js';
import { buildHookWeight, WEIGHT } from '../apparatus/hook-weight.js';
import { mesh, roundedBoxGeometry, cylGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';

const BOARD = { length: 110, width: 18, thick: 1.2 };
const BOARD_X = -55;                       // 木板左端世界 x
const RISER_H = 16;                        // 木板架在两个木墩上，下面留出挂重物的空间
const TOP = RISER_H + BOARD.thick;         // 板面高度
const START_FRONT = -45;                   // 小车前端的起点（世界 x）
const PULLEY_X = 57;                       // 滑轮轮心
const PULLEY_Y = TOP + CART.TOP_Y - PULLEY.R;   // 细线水平：轮顶与车身顶部齐平
const HANG_X = PULLEY_X + PULLEY.R;        // 重物挂在轮子右侧的竖直线上
const HANG_Y = PULLEY_Y - 2.5;             // 第一只钩码的挂点

const frontX = (s) => START_FRONT + s.dyn.x * 100;

export default {
  id: 'newton2',
  name: '探究加速度与力、质量的关系',
  grade: '高中',
  goal: '物体的加速度与它受到的力、它的质量有什么关系？',
  apparatus: ['轨道木板', '小车', '配重', '定滑轮', '钩码', '光电门（2 个）', '细线'],
  steps: [
    '在细线下挂 1 只钩码，小车不放配重，单击「释放小车」。',
    '读出两个光电门的速度 v₁、v₂ 和加速度 a，点「记录」。',
    '质量不变，把钩码加到 2 只、3 只，各记录一次。',
    '拉力不变（钩码只数不变），在小车上加 1 只、2 只配重，各记录一次。',
    '打开「数据」作图，关闭后点右侧的「得出结论」。',
  ],
  camera: { pos: [10, 36, 158], target: [4, 16, 0] },
  fitWidth: 140,
  sim,
  controlHint: '调节钩码（拉力）和配重（质量）后，单击小车或打开「释放小车」；改参数后小车自动回到起点。',
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
    { path: 'ops.hanging', label: '钩码（拉力）', kind: 'stepper', min: 0, max: sim.N_HANG_MAX, step: 1 },
    { path: 'ops.weights', label: '配重（质量）', kind: 'stepper', min: 0, max: sim.N_CART_MAX, step: 1 },
    { path: 'ops.released', label: '释放小车', kind: 'toggle' },
  ],
  table: {
    columns: [
      { key: 'F', label: 'F', unit: 'N', digits: 2 },
      { key: 'M', label: 'M', unit: 'kg', digits: 2 },
      { key: 'a', label: 'a', unit: 'm/s²', digits: 2 },
      { key: 'v1', label: 'v₁', unit: 'm/s', digits: 2 },
      { key: 'v2', label: 'v₂', unit: 'm/s', digits: 2 },
      { key: 'ratio', label: 'F/M', unit: 'm/s²', digits: 2 },
      { key: 'status', label: '状态' },
    ],
    capture: (s, noise) => sim.capture(s, noise),
  },
  charts: [
    // 质量一定时 a 与 F 成正比：不同质量的点混在一张 a–F 图上会得出"同一拉力两个加速度"
    { title: 'a – F', x: 'F', y: 'a', fit: 'origin', xLabel: 'F / N', yLabel: 'a / (m/s²)', note: '只画当前小车质量的组', filter: (r, s) => r.status === '已过两门' && r.M === sim.M_CART + sim.M_EXTRA * s.ops.weights },
  ],
  conclude: (rows) => sim.conclude(rows),

  recordGate(state) {
    return sim.recordGate(state);
  },

  /** 存档恢复后：小车回到起点，位置相关的读数作废；钩码与配重的选择保留 */
  restore(state) {
    state.ops.released = false;
    state.dyn.phase = 'ready';
    state.dyn.x = 0;
    state.dyn.v = 0;
    state.dyn.v1 = null;
    state.dyn.v2 = null;
    state.dyn.aGate = null;
    state.dyn.ctx = { hanging: state.ops.hanging, weights: state.ops.weights };
  },

  build(ctx) {
    const { state } = ctx;
    const group = new THREE.Group();
    group.name = 'newton2-bench';

    // ── 轨道：木板架在两个木墩上 ──
    for (const x of [-38, 34]) {
      group.add(mesh(roundedBoxGeometry(6, RISER_H, 12, 0.3), M.wood(0xb08a5a), { pos: [x, RISER_H / 2, 0], name: 'riser' }));
    }
    const board = buildBoard({ length: BOARD.length, width: BOARD.width, thick: BOARD.thick, surface: 'wood' });
    board.position.set(BOARD_X, RISER_H, 0);
    group.add(board);
    board.userData.top = TOP;

    // ── 两个光电门 ──
    const gates = [];
    for (const d of [sim.G1, sim.G2]) {
      const gate = buildPhotogate();
      gate.position.set(START_FRONT + d * 100, TOP, 0);
      group.add(gate);
      gates.push(gate);
    }

    // ── 小车 ──
    const cart = buildCart();
    group.add(cart);

    // ── 定滑轮、细线、钩码 ──
    const pulley = buildPulley();
    pulley.position.set(PULLEY_X, PULLEY_Y, 0);
    group.add(pulley);
    const stringMat = new THREE.MeshBasicMaterial({ color: 0x3a3f45 });
    const hString = mesh(cylGeometry(0.05, 1, 6).rotateZ(Math.PI / 2), stringMat, { name: 'string-h' });
    const vString = mesh(cylGeometry(0.05, 1, 6), stringMat, { name: 'string-v' });
    hString.castShadow = vString.castShadow = false;
    group.add(hString, vString);

    const hangers = [];
    for (let i = 0; i < sim.N_HANG_MAX; i++) {
      const w = buildHookWeight();
      group.add(w);
      hangers.push(w);
    }

    ctx.hotspot({
      object: cart, kind: 'click', label: '小车（单击：释放 / 重新开始）',
      onClick(s) {
        if (s.dyn.phase === 'moving') return;
        sim.release(s);
      },
    });
    for (const g of gates) ctx.hotspot({ object: g, kind: 'click', label: '光电门（小车经过时记录速度）' });

    let annotations = true;

    function sync(s) {
      const o = s.ops;
      const front = frontX(s);
      cart.position.set(front - CART.LEN / 2, TOP, 0);
      cart.userData.setWeights(o.weights);

      // 两个光电门在小车经过时亮起
      gates[0].userData.setTriggered(s.dyn.v1 !== null);
      gates[1].userData.setTriggered(s.dyn.v2 !== null);

      // 细线：水平段从车头到轮顶，竖直段从轮右侧挂点向下到第一只钩码
      const attachY = TOP + CART.TOP_Y;
      const lenH = Math.max(0.01, PULLEY_X - front);
      hString.position.set((front + PULLEY_X) / 2, attachY, 0);
      hString.scale.y = lenH;
      const topY = HANG_Y;
      const lenV = Math.max(0.01, attachY - topY);
      vString.position.set(HANG_X, (attachY + topY) / 2, 0);
      vString.scale.y = lenV;

      // 钩码串：第一只挂点在最上面，其余向下串
      hangers.forEach((w, i) => {
        w.visible = i < o.hanging;
        w.position.set(HANG_X, HANG_Y - i * WEIGHT.pitch, 0);
      });
    }

    function labels(s) {
      if (!annotations) return [];
      const r = Object.fromEntries(ctx.readouts().map((x) => [x.key, x]));
      const out = [];
      const F = r.F.value, Mv = r.M.value;
      out.push({ id: 'F', text: `F = ${F.toFixed(2)} N`, position: new THREE.Vector3(START_FRONT + 2, TOP + 24, 0) });
      out.push({ id: 'M', text: `M = ${Mv.toFixed(2)} kg`, position: new THREE.Vector3(START_FRONT + 2, TOP + 21, 0) });
      if (r.a.text !== undefined) out.push({ id: 'a', text: 'a = —', position: new THREE.Vector3(START_FRONT + 2, TOP + 18, 0) });
      else out.push({ id: 'a', text: `a = ${r.a.value.toFixed(2)} m/s²`, position: new THREE.Vector3(START_FRONT + 2, TOP + 18, 0) });
      return out;
    }

    sync(state);
    return { group, sync, labels, setAnnotations(on) { annotations = !!on; } };
  },
};
