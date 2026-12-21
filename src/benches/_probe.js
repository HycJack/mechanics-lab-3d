// 交互探针：验证 pointer.js 的单击与三种拖拽平面。文件以 _ 开头，不会被打包成正式预览页。
import * as THREE from 'three';
import { basePlate, mesh, roundedBoxGeometry, cylGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';

const sim = {
  createState: () => ({ params: {}, ops: { clicks: 0, x: 0, y: 0, v: 0 }, dyn: {}, t: 0 }),
  sanitize: (s) => s,
  step: (s, dt) => { s.t += dt; },
  reset: (s) => { Object.assign(s.ops, { clicks: 0, x: 0, y: 0, v: 0 }); },
  readouts: (s) => [
    { key: 'clicks', label: '点击次数', value: s.ops.clicks, unit: '', digits: 0 },
    { key: 'x', label: '水平拖拽', value: s.ops.x, unit: 'cm', digits: 1 },
    { key: 'y', label: '竖直拖拽', value: s.ops.y, unit: 'cm', digits: 1 },
    { key: 'v', label: '视角拖拽', value: s.ops.v, unit: 'cm', digits: 1 },
  ],
  capture: (s) => ({ ...s.ops }),
  conclude: () => ({ ok: true, text: '' }),
};

export default {
  id: '_probe',
  name: '交互探针',
  grade: '初中',
  goal: '',
  apparatus: [],
  steps: [],
  camera: { pos: [0, 30, 50], target: [0, 6, 0] },
  sim,
  controls: [],
  table: { columns: [{ key: 'clicks', label: '点击次数', digits: 0 }], capture: (s) => sim.capture(s) },
  charts: [],
  conclude: (rows) => sim.conclude(rows),

  build(ctx) {
    const { state } = ctx;
    const group = new THREE.Group();
    const base = basePlate({ w: 44, d: 20, h: 1, screws: true });
    group.add(base);
    const top = base.userData.top;
    const start = { x: 0, y: 0, v: 0 };

    // 1) 单击按钮
    const button = mesh(cylGeometry(1.3, 1.2, 40), M.plastic(0xc8201f), { pos: [-14, top, 0], name: 'button' });
    group.add(button);
    ctx.hotspot({ object: button, kind: 'click', label: '按钮（单击）', onClick(s) { s.ops.clicks++; } });

    // 2) 水平面拖拽（xz）
    const blockA = mesh(roundedBoxGeometry(3, 2, 3, 0.15), M.wood(), { pos: [-4, top + 1, 4], name: 'blockA' });
    group.add(blockA);
    ctx.hotspot({
      object: blockA, kind: 'drag', plane: 'xz', label: '水平拖拽',
      onDrag(s, { delta, first }) { if (first) start.x = s.ops.x; s.ops.x = start.x + delta.x; },
    });

    // 3) 竖直面拖拽（xy）
    const board = mesh(roundedBoxGeometry(8, 12, 0.6, 0.1), M.wood(0xb98a55), { pos: [8, top + 6, -6], name: 'board' });
    group.add(board);
    const blockB = mesh(roundedBoxGeometry(2.4, 2.4, 1.2, 0.12), M.plastic(0x1f56b0), { pos: [8, top + 4, -5.1], name: 'blockB' });
    group.add(blockB);
    ctx.hotspot({
      object: blockB, kind: 'drag', plane: 'xy', label: '竖直拖拽',
      onDrag(s, { delta, first }) { if (first) start.y = s.ops.y; s.ops.y = start.y + delta.y; },
    });

    // 4) 正对相机的平面拖拽（view）
    const ball = mesh(new THREE.SphereGeometry(1.3, 32, 20), M.brass(), { pos: [17, top + 7, 2], name: 'ball' });
    group.add(ball);
    ctx.hotspot({
      object: ball, kind: 'drag', plane: 'view', label: '视角拖拽',
      onDrag(s, { delta, first }) { if (first) start.v = s.ops.v; s.ops.v = start.v + delta.x; },
    });

    return {
      group,
      sync(s) {
        blockA.position.x = -4 + s.ops.x;
        blockB.position.y = top + 4 + s.ops.y;
        ball.position.x = 17 + s.ops.v;
      },
      labels() { return []; },
    };
  },
};
