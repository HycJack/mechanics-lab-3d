// 探究动能和势能的大小与哪些因素有关 —— 表现层：斜面、小车、光电门
// 规格：docs/superpowers/specs/2026-12-31-mechanics-lab-stage3-energy-design.md 第 4 节
import * as THREE from 'three';
import * as sim from '../sim/energy.js';
import { buildIncline } from '../apparatus/incline.js';
import { buildCart } from '../apparatus/cart.js';
import { buildPhotogate } from '../apparatus/photogate.js';

const INCLINE_X = -50;             // 斜面铰链的世界 x：板身占 x ∈ [−50, 50]

export default {
  id: 'energy',
  name: '探究动能和势能的大小与哪些因素有关',
  grade: '初中',
  goal: '动能、重力势能的大小与哪些因素有关？',
  apparatus: ['斜面', '小车', '配重', '光电门'],
  steps: [
    '选择斜面高度和配重个数，确认小车停在斜面顶端的释放点。',
    '打开「释放小车」，等小车经过底部光电门；读出光电门速度 v、下落高度 Δh。',
    '点「记录」。保持质量不变，改变斜面高度（从而改变下落高度和过门速度），至少再测一组。',
    '改变配重个数（改变小车质量），在同一高度再测一组。',
    '打开「数据」观察 Ek–Ep 图，关闭后点右侧的「得出结论」。',
  ],
  camera: { pos: [-4, 38, 132], target: [-4, 10, 0] },
  fitWidth: 120,
  sim,
  controlHint: '改变斜面高度或配重后，小车会自动回到释放点；单击小车也可以释放 / 重新开始。',
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
    { path: 'ops.h', label: '斜面高度', kind: 'range', min: sim.H_MIN, max: sim.H_MAX, step: sim.H_STEP, unit: 'cm' },
    { path: 'ops.n', label: '配重', kind: 'stepper', min: 0, max: sim.N_MAX, step: 1, unit: '只' },
    { path: 'ops.released', label: '释放小车', kind: 'toggle' },
  ],
  table: {
    columns: [
      { key: 'm', label: 'm', unit: 'g', digits: 0 },
      { key: 'n', label: '配重', unit: '只', digits: 0 },
      { key: 'dh', label: 'Δh', unit: 'cm', digits: 1 },
      { key: 'v', label: 'v', unit: 'm/s', digits: 2 },
      { key: 'Ek', label: 'Ek', unit: 'J', digits: 3 },
      { key: 'Ep', label: 'Ep', unit: 'J', digits: 3 },
      { key: 'status', label: '状态' },
    ],
    capture: (s, noise) => sim.capture(s, noise),
  },
  charts: [
    { title: 'Ek – Ep', x: 'Ep', y: 'Ek', fit: 'origin', xLabel: 'Ep / J', yLabel: 'Ek / J', note: '只画已过光电门的组' },
  ],
  conclude: (rows) => sim.conclude(rows),
  recordGate(state) {
    return sim.recordGate(state);
  },
  restore(state) {
    state.ops.released = false;
    state.dyn.phase = 'ready';
    state.dyn.x = sim.X0;
    state.dyn.v = 0;
    state.dyn.vGate = null;
    state.dyn.ctx = { h: state.ops.h, n: state.ops.n };
  },
  build(ctx) {
    const { state } = ctx;
    const group = new THREE.Group();
    group.name = 'energy-bench';

    const incline = buildIncline({ height: state.ops.h });
    incline.position.set(INCLINE_X, 0, 0);
    group.add(incline);

    const cart = buildCart();
    group.add(cart);

    const gate = buildPhotogate();
    const gatePos = incline.userData.pointAt(sim.XG, 0);
    gate.position.copy(gatePos);
    group.add(gate);

    ctx.hotspot({
      object: cart, kind: 'click', label: '小车（单击：释放 / 重新开始）',
      onClick(s) {
        if (s.dyn.phase === 'rolling') return;
        sim.release(s);
      },
    });

    ctx.hotspot({
      object: gate, kind: 'click', label: '光电门（小车经过时记录速度）',
    });

    let annotations = true;
    function sync(s) {
      if (incline.userData.height !== s.ops.h) incline.userData.setHeight(s.ops.h);
      const a = incline.userData.angle;
      const p = incline.userData.pointAt(s.dyn.x, 0);
      cart.position.copy(p);
      cart.rotation.z = a;
      cart.userData.setWeights(s.ops.n);
      gate.userData.setTriggered(s.dyn.vGate !== null);
    }

    function labels(s) {
      if (!annotations) return [];
      const r = Object.fromEntries(ctx.readouts().map((x) => [x.key, x]));
      const top = incline.userData.pointAt(sim.X0, 3);
      return [
        { id: 'm', text: `m = ${r.m.value.toFixed(0)} ${r.m.unit}`, position: new THREE.Vector3(top.x, top.y + 7, 0) },
        { id: 'v', text: `v = ${r.v.text ?? r.v.value.toFixed(2)} ${r.v.unit}`, position: new THREE.Vector3(gatePos.x, gatePos.y + 22, 0) },
        { id: 'Ek', text: `Ek = ${r.Ek.text ?? r.Ek.value.toFixed(3)} ${r.Ek.unit}`, position: new THREE.Vector3(INCLINE_X + 46, 27, 0) },
        { id: 'Ep', text: `Ep = ${r.Ep.value.toFixed(3)} ${r.Ep.unit}`, position: new THREE.Vector3(INCLINE_X + 46, 23, 0) },
      ];
    }

    sync(state);
    return { group, sync, labels, setAnnotations(on) { annotations = !!on; } };
  },
};
