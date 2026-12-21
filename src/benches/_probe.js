// 交互探针：验证 pointer.js 的单击与三种拖拽平面。文件以 _ 开头，不会被打包成正式预览页。
import * as THREE from 'three';
import { basePlate, mesh, roundedBoxGeometry, cylGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';

const sim = {
  createState: () => ({ params: {}, ops: { clicks: 0, x: 0, z: 0, bx: 0, y: 0, vy: 0, vz: 0 }, dyn: {}, t: 0 }),
  sanitize: (s) => s,
  step: (s, dt) => { s.t += dt; },
  reset: (s) => { Object.assign(s.ops, { clicks: 0, x: 0, z: 0, bx: 0, y: 0, vy: 0, vz: 0 }); },
  readouts: (s) => [
    { key: 'clicks', label: '点击次数', value: s.ops.clicks, unit: '', digits: 0 },
    { key: 'x', label: '水平拖拽 x', value: s.ops.x, unit: 'cm', digits: 1 },
    { key: 'z', label: '水平拖拽 z', value: s.ops.z, unit: 'cm', digits: 1 },
    { key: 'bx', label: '竖直拖拽 x', value: s.ops.bx, unit: 'cm', digits: 1 },
    { key: 'y', label: '竖直拖拽 y', value: s.ops.y, unit: 'cm', digits: 1 },
    { key: 'vy', label: '视角拖拽 y', value: s.ops.vy, unit: 'cm', digits: 1 },
    { key: 'vz', label: '视角拖拽 z', value: s.ops.vz, unit: 'cm', digits: 1 },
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
    const group = new THREE.Group();
    const base = basePlate({ w: 44, d: 20, h: 1, screws: true });
    group.add(base);
    const top = base.userData.top;
    const start = { x: 0, z: 0, bx: 0, y: 0, vy: 0, vz: 0 };

    // 1) 单击按钮
    const button = mesh(cylGeometry(1.3, 1.2, 40), M.plastic(0xc8201f), { pos: [-14, top, 0], name: 'button' });
    group.add(button);
    ctx.hotspot({ object: button, kind: 'click', label: '按钮（单击）', onClick(s) { s.ops.clicks++; } });

    // 2) 水平面拖拽（xz）：记录 x、z 两个分量
    const blockA = mesh(roundedBoxGeometry(3, 2, 3, 0.15), M.wood(), { pos: [-4, top + 1, 4], name: 'blockA' });
    group.add(blockA);
    ctx.hotspot({
      object: blockA, kind: 'drag', plane: 'xz', label: '水平拖拽',
      onDrag(s, { delta, first }) {
        if (first) { start.x = s.ops.x; start.z = s.ops.z; }
        s.ops.x = start.x + delta.x;
        s.ops.z = start.z + delta.z;
      },
    });

    // 3) 竖直面拖拽（xy）：记录 x、y 两个分量
    const board = mesh(roundedBoxGeometry(8, 12, 0.6, 0.1), M.wood(0xb98a55), { pos: [8, top + 6, -6], name: 'board' });
    group.add(board);
    const blockB = mesh(roundedBoxGeometry(2.4, 2.4, 1.2, 0.12), M.plastic(0x1f56b0), { pos: [8, top + 4, -5.1], name: 'blockB' });
    group.add(blockB);
    ctx.hotspot({
      object: blockB, kind: 'drag', plane: 'xy', label: '竖直拖拽',
      onDrag(s, { delta, first }) {
        if (first) { start.bx = s.ops.bx; start.y = s.ops.y; }
        s.ops.bx = start.bx + delta.x;
        s.ops.y = start.y + delta.y;
      },
    });

    // 4) 正对相机的平面拖拽（view）：记录 y、z 两个分量
    const ball = mesh(new THREE.SphereGeometry(1.3, 32, 20), M.brass(), { pos: [17, top + 7, 2], name: 'ball' });
    group.add(ball);
    ctx.hotspot({
      object: ball, kind: 'drag', plane: 'view', label: '视角拖拽',
      onDrag(s, { delta, first }) {
        if (first) { start.vy = s.ops.vy; start.vz = s.ops.vz; }
        s.ops.vy = start.vy + delta.y;
        s.ops.vz = start.vz + delta.z;
      },
    });

    return {
      group,
      sync(s) {
        blockA.position.x = -4 + s.ops.x;
        blockA.position.z = 4 + s.ops.z;
        blockB.position.x = 8 + s.ops.bx;
        blockB.position.y = top + 4 + s.ops.y;
        ball.position.y = top + 7 + s.ops.vy;
        ball.position.z = 2 + s.ops.vz;
      },
      labels() { return []; },
    };
  },
};
