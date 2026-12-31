// 自由组装台（杠杆）—— 表现层：零件盘、拖放吸附、组装完成后按力矩给出读数
// 规格：docs/superpowers/specs/2026-12-31-mechanics-lab-assembly-design.md
import * as THREE from 'three';
import * as sim from '../sim/assembly.js';
import { buildStand } from '../apparatus/stand.js';
import { buildLeverBeam, BEAM } from '../apparatus/lever-beam.js';
import { buildHookWeight, WEIGHT, HOOK, eyeCenterY } from '../apparatus/hook-weight.js';

const SIDES = [['left', -1], ['right', 1]];
const EYE = -eyeCenterY(-BEAM.hangDrop);
const HANG = HOOK.arcR - HOOK.wireR + HOOK.eyeR - HOOK.eyeWireR;
// 零件盘：都放在 z = 0 的竖直面里，拖拽平面与器材重合，指针和零件不会错位
const STAND_TRAY = { x: -46, y: 0 };                // 胶垫左侧（底座 26 cm 宽，刚好落在胶垫里）
const BEAM_TRAY = { x: 30, y: 5.2 };                // 杠杆尺平放在胶垫右侧（挂孔朝上、离桌面 1.2 cm）
const WEIGHT_TRAY_X = [-24, -19, -14, -9];          // 四只钩码在支架与杠杆尺之间排成一排
const WEIGHT_TRAY_Y = 3.1;
const DROP_STAND = 16;                              // 支架放到台面中央的吸附半径（cm）
const DROP_BEAM = 14;                               // 杠杆尺放到刀口的吸附半径（cm）
const DROP_WEIGHT = 8;                              // 钩码放到挂孔的吸附半径（cm）

export default {
  id: 'assembly',
  name: '自由组装：杠杆',
  grade: '初中',
  goal: '自己把支架、杠杆尺和钩码组装起来，找出杠杆平衡时动力、动力臂、阻力、阻力臂之间的关系。',
  apparatus: ['支架', '杠杆尺', '钩码'],
  steps: [
    '把零件盘里的支架拖到台面中央，松手放下。',
    '把杠杆尺拖到支架的刀口上，松手装好。',
    '把钩码分别拖到杠杆尺左、右两侧的挂孔上，让杠杆平衡。',
    '单击挂着的钩码取下；改变力和力臂，至少记录 3 组平衡的数据。',
    '打开「数据」作图，关闭后点右侧的「得出结论」。',
  ],
  camera: { pos: [0, 36, 155], target: [-4, 14, 0] },
  fitWidth: 140,
  sim,
  controlHint: '拖放器材组装：支架 → 杠杆尺 → 钩码。单击挂着的钩码可以取下。',
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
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
    { title: 'F₁l₁ – F₂l₂', x: 'M2', y: 'M1', fit: 'origin', xLabel: 'F₂l₂ / (N·cm)', yLabel: 'F₁l₁ / (N·cm)', note: '只画平衡的组', filter: (r) => r.status === '平衡' },
  ],
  conclude: (rows) => sim.conclude(rows),

  /** 现在不能记录的原因；null 表示可以记录 */
  recordGate(state) {
    return sim.recordGate(state);
  },

  build(ctx) {
    const { state } = ctx;
    const group = new THREE.Group();
    group.name = 'assembly-bench';

    // ── 零件：支架、杠杆尺、四只钩码 ──
    const stand = buildStand({ pivotY: sim.PIVOT_Y });
    const beam = buildLeverBeam({ holes: sim.HOLES });
    group.add(stand, beam);

    const trayWeights = [];
    for (let i = 0; i < sim.MAX_WEIGHTS; i++) {
      const w = buildHookWeight();
      group.add(w);
      trayWeights.push(w);
    }

    // 挂着的钩码（两侧各一串，挂在尺身下方）
    const chains = {};
    for (const [side, sgn] of SIDES) {
      const g = new THREE.Group();
      g.name = `chain-${side}`;
      const items = [];
      for (let i = 0; i < sim.MAX_WEIGHTS; i++) {
        const w = buildHookWeight();
        g.add(w);
        items.push(w);
        ctx.hotspot({
          object: w, kind: 'click', priority: 2, label: '挂着的钩码（单击取下）',
          onClick(s) {
            const n = s.ops[side].n;
            if (n > 0) s.ops[side].n = n - 1;
          },
        });
      }
      group.add(g);
      chains[side] = { g, items, sgn };
    }

    // ── 拖拽 ──
    let drag = null;                                 // { kind: 'stand' | 'beam' | 'weight', i?, x, y }
    const dragStart = { x: 0, y: 0 };

    const begin = (x, y) => { dragStart.x = x; dragStart.y = y; };

    ctx.hotspot({
      object: stand, kind: 'drag', plane: 'xy', priority: 1,
      label: '支架（拖到台面中央放下）',
      onDrag(s, { delta, first }) {
        if (s.ops.placed.stand) return;
        if (first) begin(STAND_TRAY.x, 0);
        drag = { kind: 'stand', x: dragStart.x + delta.x, y: 0 };
      },
      onEnd(s) {
        if (!drag || drag.kind !== 'stand') return;
        if (!s.ops.placed.stand && Math.abs(drag.x) <= DROP_STAND) s.ops.placed.stand = true;
        drag = null;
      },
    });

    ctx.hotspot({
      object: beam, kind: 'drag', plane: 'xy', priority: 1,
      label: '杠杆尺（拖到支架刀口上装好）',
      onDrag(s, { delta, first }) {
        if (s.ops.placed.beam || !s.ops.placed.stand) return;
        if (first) begin(BEAM_TRAY.x, BEAM_TRAY.y);
        drag = { kind: 'beam', x: dragStart.x + delta.x, y: dragStart.y + delta.y };
      },
      onEnd(s) {
        if (!drag || drag.kind !== 'beam') return;
        if (!s.ops.placed.beam && s.ops.placed.stand && Math.abs(drag.x) <= DROP_BEAM && Math.abs(drag.y - sim.PIVOT_Y) <= DROP_BEAM) {
          s.ops.placed.beam = true;
        }
        drag = null;
      },
    });

    for (let i = 0; i < sim.MAX_WEIGHTS; i++) {
      const w = trayWeights[i];
      ctx.hotspot({
        object: w, kind: 'drag', plane: 'xy', priority: 2,
        label: '钩码（拖到杠杆尺的挂孔上）',
        onDrag(s, { delta, first }) {
          if (first) begin(WEIGHT_TRAY_X[i], WEIGHT_TRAY_Y);
          drag = { kind: 'weight', i, x: dragStart.x + delta.x, y: dragStart.y + delta.y };
        },
        onEnd(s) {
          if (!drag || drag.kind !== 'weight') return;
          if (s.ops.placed.beam) {
            const target = nearestHole(s, drag.x, drag.y);
            const total = s.ops.left.n + s.ops.right.n;
            if (target && total < sim.MAX_WEIGHTS && s.ops[target.side].n < sim.MAX_WEIGHTS) {
              s.ops[target.side].n += 1;
              s.ops[target.side].pos = target.h;
            }
          }
          drag = null;
        },
      });
    }

    /** 鼠标落点附近最近的挂孔：{ side, h } 或 null */
    function nearestHole(s, x, y) {
      const c = Math.cos(s.dyn.theta);
      const sn = Math.sin(s.dyn.theta);
      let best = null;
      for (const [side, sgn] of SIDES) {
        for (const h of sim.HOLES) {
          const hx = sgn * h * c - BEAM.holeY * sn;
          const hy = sim.PIVOT_Y + sgn * h * sn + BEAM.holeY * c;
          const dd = Math.hypot(x - hx, y - hy);
          if (dd <= DROP_WEIGHT && (!best || dd < best.d)) best = { side, h, d: dd };
        }
      }
      return best;
    }

    /** 某侧挂点的世界坐标（与杠杆试验台同一套几何） */
    function hangPoint(s, side, sgn) {
      const th = s.dyn.theta;
      const x = sgn * s.ops[side].pos;
      return { x: x * Math.cos(th) + EYE * Math.sin(th), y: sim.PIVOT_Y + x * Math.sin(th) - EYE * Math.cos(th) - HANG };
    }

    let annotations = true;

    function sync(s) {
      // 支架
      if (drag && drag.kind === 'stand') stand.position.set(drag.x, 0, 0);
      else stand.position.set(s.ops.placed.stand ? 0 : STAND_TRAY.x, 0, 0);

      // 杠杆尺
      if (drag && drag.kind === 'beam') {
        beam.position.set(drag.x, drag.y, 0);
        beam.rotation.z = 0;
      } else if (s.ops.placed.beam) {
        beam.position.set(0, sim.PIVOT_Y, 0);
        beam.rotation.z = s.dyn.theta;
      } else {
        beam.position.set(BEAM_TRAY.x, BEAM_TRAY.y, 0);
        beam.rotation.z = 0;
      }

      // 挂着的钩码
      for (const [side, sgn] of SIDES) {
        const { g, items } = chains[side];
        const w = s.ops[side];
        g.visible = s.ops.placed.beam && w.n > 0;
        if (g.visible) {
          const p = hangPoint(s, side, sgn);
          g.position.set(p.x, p.y, 0);
          items.forEach((m, i) => {
            m.visible = i < w.n;
            m.position.y = -i * WEIGHT.pitch;
          });
        }
      }

      // 零件盘里的剩余钩码
      const used = s.ops.left.n + s.ops.right.n;
      const remaining = sim.MAX_WEIGHTS - used;
      trayWeights.forEach((w, i) => {
        w.visible = i < remaining;
        if (drag && drag.kind === 'weight' && drag.i === i) w.position.set(drag.x, drag.y, 0);
        else w.position.set(WEIGHT_TRAY_X[i], WEIGHT_TRAY_Y, 0);
      });
    }

    function labels(s) {
      if (!annotations || !s.ops.placed.beam) return [];
      const r = Object.fromEntries(ctx.readouts().map((x) => [x.key, x]));
      const out = [];
      for (const [side, sgn] of SIDES) {
        const w = s.ops[side];
        if (!w.n) continue;
        const p = hangPoint(s, side, sgn);
        const key = side === 'left' ? 'F1' : 'F2';
        const label = side === 'left' ? 'F₁' : 'F₂';
        out.push({ id: key, text: `${label} = ${r[key].value.toFixed(2)} ${r[key].unit}`, position: new THREE.Vector3(p.x, p.y - (w.n - 1) * WEIGHT.pitch + WEIGHT.bottomY - 0.9, 0) });
        const lk = side === 'left' ? 'l1' : 'l2';
        const lLabel = side === 'left' ? 'l₁' : 'l₂';
        const c = Math.cos(s.dyn.theta), sn = Math.sin(s.dyn.theta);
        const bx = sgn * Math.max(w.pos / 2, 6), by = BEAM.top + 1.1;
        out.push({ id: lk, text: `${lLabel} = ${r[lk].value.toFixed(1)} ${r[lk].unit}`, position: new THREE.Vector3(bx * c - by * sn, sim.PIVOT_Y + bx * sn + by * c, 0) });
      }
      return out;
    }

    sync(state);
    return { group, sync, labels, setAnnotations(on) { annotations = !!on; } };
  },
};
