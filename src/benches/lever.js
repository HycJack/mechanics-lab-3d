// 探究杠杆的平衡条件 —— 表现层：建模、热点、把内核状态同步到模型
import * as THREE from 'three';
import * as sim from '../sim/lever.js';
import { buildStand } from '../apparatus/stand.js';
import { buildLeverBeam, BEAM } from '../apparatus/lever-beam.js';
import { buildHookWeight, WEIGHT, HOOK, eyeCenterY } from '../apparatus/hook-weight.js';

const AMBER = 0xf0a63a;
const CYAN = 0x48cfe0;
const EYE = -eyeCenterY(-BEAM.hangDrop);                            // 羊眼中心在支点下方的距离（cm）
const HANG = HOOK.arcR - HOOK.wireR + HOOK.eyeR - HOOK.eyeWireR;    // 羊眼中心到挂点的距离（cm）
const fmt = (v, d) => String(Number(v.toFixed(d)));
const nearestHole = (v) => sim.HOLES.reduce((b, h) => (Math.abs(h - v) < Math.abs(b - v) ? h : b), sim.HOLES[0]);

export default {
  id: 'lever',
  name: '探究杠杆的平衡条件',
  grade: '初中',
  goal: '找出杠杆平衡时动力、动力臂、阻力、阻力臂之间的关系。',
  apparatus: ['杠杆尺', '钩码', '弹簧测力计'],
  steps: [
    '调节平衡螺母，使杠杆在水平位置平衡。',
    '在支点左侧挂钩码（阻力 F₁），记下钩码重和力臂 l₁。',
    '在支点右侧挂钩码（或用弹簧测力计拉），使杠杆在水平位置平衡，记下 F₂ 和 l₂。',
    '改变力和力臂，重复实验，至少记录 3 组数据。',
    '打开「数据」作图，点「得出结论」。',
  ],
  camera: { pos: [0, 31, 128], target: [0, 16, 0] },
  sim,
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
    { path: 'ops.left.n', label: '左侧钩码', kind: 'stepper', min: 0, max: sim.MAX_WEIGHTS, step: 1 },
    { path: 'ops.left.pos', label: '左侧位置', kind: 'choice', options: sim.HOLES, unit: 'cm' },
    { path: 'ops.right.n', label: '右侧钩码', kind: 'stepper', min: 0, max: sim.MAX_WEIGHTS, step: 1 },
    { path: 'ops.right.pos', label: '右侧位置', kind: 'choice', options: sim.HOLES, unit: 'cm' },
  ],
  table: {
    columns: [
      { key: 'F1', label: 'F₁', unit: 'N', digits: 2 },
      { key: 'l1', label: 'l₁', unit: 'cm', digits: 1 },
      { key: 'F2', label: 'F₂', unit: 'N', digits: 2 },
      { key: 'l2', label: 'l₂', unit: 'cm', digits: 1 },
      { key: 'M1', label: 'F₁l₁', unit: 'N·cm', digits: 2 },
      { key: 'M2', label: 'F₂l₂', unit: 'N·cm', digits: 2 },
      { key: 'status', label: '状态' },
    ],
    capture: (s, noise) => sim.capture(s, noise),
  },
  charts: [
    { title: 'F₁l₁ – F₂l₂', x: 'M2', y: 'M1', fit: 'origin', xLabel: 'F₂l₂ / (N·cm)', yLabel: 'F₁l₁ / (N·cm)', filter: (r) => r.status === '平衡' },
  ],
  conclude: (rows) => sim.conclude(rows),

  build(ctx) {
    const { state } = ctx;
    const group = new THREE.Group();
    group.name = 'lever';
    const stand = buildStand({ pivotY: sim.PIVOT_Y });
    const beam = buildLeverBeam({ holes: sim.HOLES });
    beam.position.set(0, sim.PIVOT_Y, 0);
    group.add(stand, beam);

    // 看不见的命中代理：把小的可操作部位放大
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const proxy = (geo, parent, x, y, z) => {
      const m = new THREE.Mesh(geo, hitMat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = false;
      parent.add(m);
      return m;
    };

    // ── 轻推：拖动尺面（先登记，挂孔/螺母的代理优先级更高）──
    const push = { a0: 0, th0: 0 };
    ctx.hotspot({
      object: beam, kind: 'drag', plane: 'xy', label: '杠杆（上下拖动轻推）',
      onDrag(s, { point, first }) {
        const a = Math.atan2(point.y - sim.PIVOT_Y, point.x);
        if (first) { push.a0 = a; push.th0 = s.dyn.theta; }
        s.dyn.theta = THREE.MathUtils.clamp(push.th0 + (a - push.a0), -sim.THETA_MAX, sim.THETA_MAX);
        s.dyn.omega = 0;
        s.dyn.held = true;
      },
      onEnd(s) { s.dyn.held = false; },
    });

    // ── 平衡螺母 ──
    const nutStart = { L: 0, R: 0 };
    for (const side of ['L', 'R']) {
      const key = side === 'L' ? 'nutL' : 'nutR';
      const hit = proxy(new THREE.SphereGeometry(1.3, 12, 8), beam.getObjectByName(key), 0, 0, 0);
      ctx.hotspot({
        object: hit, kind: 'drag', plane: 'xy', priority: 1, label: '平衡螺母（左右拖动）',
        onDrag(s, { delta, first }) {
          if (first) nutStart[side] = s.ops[key];
          s.ops[key] = nutStart[side] + delta.x * Math.cos(s.dyn.theta) + delta.y * Math.sin(s.dyn.theta);
        },
      });
    }

    // ── 挂孔：单击加钩码，右键或 Shift+单击减 ──
    for (const h of sim.HOLES) {
      for (const sgn of [-1, 1]) {
        const side = sgn < 0 ? 'left' : 'right';
        for (const face of [1, -1]) {
          const disc = proxy(new THREE.CircleGeometry(0.62, 16), beam, sgn * h, BEAM.holeY, face * (BEAM.thick / 2 + 0.06));
          if (face < 0) disc.rotation.y = Math.PI;
          ctx.hotspot({
            object: disc, kind: 'click', priority: 1,
            label: `${sgn < 0 ? '左' : '右'}侧挂孔 ${h} cm（单击：挂到这里；再点：加一个；右键：减一个）`,
            onClick(s, ev) {
              const w = s.ops[side];
              if (ev.button === 2 || ev.shiftKey) {
                w.n = Math.max(0, w.n - 1);
              } else if (w.n === 0 || w.pos !== h) {
                w.pos = h;                       // 钩码挪到这个孔；一个都没有就挂上一个
                if (w.n === 0) w.n = 1;
              } else {
                w.n = w.n >= sim.MAX_WEIGHTS ? 0 : w.n + 1;
              }
            },
          });
        }
      }
    }

    // ── 钩码：沿尺身拖动换孔，拖到本侧两端以外取下 ──
    const chains = {};
    const wStart = {};
    for (const [side, sgn] of [['left', -1], ['right', 1]]) {
      const g = new THREE.Group();
      g.name = `chain-${side}`;
      const items = [];
      for (let i = 0; i < sim.MAX_WEIGHTS; i++) {
        const w = buildHookWeight();
        g.add(w);
        items.push(w);
        ctx.hotspot({
          object: w, kind: 'drag', plane: 'xy', priority: 2, label: '钩码（沿尺身拖动换孔，拖到两端外取下）',
          onDrag(s, { delta, first }) {
            if (first) wStart[side] = s.ops[side].pos;
            const x = wStart[side] + sgn * (delta.x * Math.cos(s.dyn.theta) + delta.y * Math.sin(s.dyn.theta));
            if (x < 3 || x > 31) s.ops[side].n = 0;
            else s.ops[side].pos = nearestHole(x);
          },
        });
      }
      group.add(g);
      chains[side] = { g, items };
    }

    // ── 力臂标注：尺身上沿的两条色条 ──
    const bars = {};
    for (const [side, color] of [['left', AMBER], ['right', CYAN]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.16, 0.34), new THREE.MeshBasicMaterial({ color }));
      bar.position.set(0, BEAM.top + 0.12, 0);
      bar.castShadow = false;
      beam.add(bar);
      bars[side] = bar;
    }
    let annotations = true;

    /** 某侧挂点的世界坐标：羊眼中心随尺身转动，挂点在羊眼最低点 */
    function hangPoint(s, side, sgn) {
      const th = s.dyn.theta;
      const x = sgn * s.ops[side].pos;
      return { x: x * Math.cos(th) + EYE * Math.sin(th), y: sim.PIVOT_Y + x * Math.sin(th) - EYE * Math.cos(th) - HANG };
    }

    function sync(s) {
      beam.rotation.z = s.dyn.theta;
      beam.userData.setNuts(s.ops.nutL, s.ops.nutR);
      for (const [side, sgn] of [['left', -1], ['right', 1]]) {
        const w = s.ops[side];
        const { g, items } = chains[side];
        g.visible = w.n > 0;
        if (w.n) {
          const p = hangPoint(s, side, sgn);
          g.position.set(p.x, p.y, 0);
          items.forEach((m, i) => { m.visible = i < w.n; m.position.y = -i * WEIGHT.pitch; });
        }
        const bar = bars[side];
        bar.visible = annotations && w.n > 0;
        const from = Math.min(1.5, w.pos);                 // 色条从刀鞍板外沿起画，别埋进钢鞍板里
        bar.scale.x = Math.max(0.001, w.pos - from);
        bar.position.x = sgn * (w.pos + from) / 2;
      }
    }

    /** 尺身局部坐标 → 世界坐标 */
    function beamPoint(s, x, y) {
      const c = Math.cos(s.dyn.theta);
      const sn = Math.sin(s.dyn.theta);
      return new THREE.Vector3(x * c - y * sn, sim.PIVOT_Y + x * sn + y * c, 0);
    }

    function labels(s) {
      const r = Object.fromEntries(ctx.readouts().map((x) => [x.key, x]));
      const out = [];
      for (const [side, sgn, fk, lk] of [['left', -1, 'F1', 'l1'], ['right', 1, 'F2', 'l2']]) {
        const w = s.ops[side];
        if (!w.n) continue;
        const p = hangPoint(s, side, sgn);
        out.push({ id: fk, text: `${r[fk].label} = ${fmt(r[fk].value, 2)} ${r[fk].unit}`, position: new THREE.Vector3(p.x, p.y - (w.n - 1) * WEIGHT.pitch + WEIGHT.bottomY - 0.9, 0) });
        out.push({ id: lk, text: `${r[lk].label} = ${fmt(r[lk].value, 1)} ${r[lk].unit}`, position: beamPoint(s, (sgn * w.pos) / 2, BEAM.top + 1.1) });
      }
      return out;
    }

    sync(state);
    return { group, sync, labels, setAnnotations(on) { annotations = !!on; } };
  },
};
