// 器材陈列（开发用）：把第一期的器材摆出来截图检查。文件以 _ 开头，不会被打包成正式预览页。
import * as THREE from 'three';
import { buildStand } from '../apparatus/stand.js';
import { buildLeverBeam, BEAM } from '../apparatus/lever-beam.js';
import { buildHookWeight, WEIGHT } from '../apparatus/hook-weight.js';

const sim = {
  createState: () => ({ params: {}, ops: {}, dyn: {}, t: 0 }),
  sanitize: (s) => s,
  step: (s, dt) => { s.t += dt; },
  reset: () => {},
  readouts: () => [],
  capture: () => ({}),
  conclude: () => ({ ok: true, text: '' }),
};

export default {
  id: '_apparatus',
  name: '器材陈列',
  grade: '初中',
  goal: '',
  apparatus: [],
  steps: [],
  camera: { pos: [0, 33, 110], target: [0, 16, 0] },
  sim,
  controls: [],
  table: { columns: [], capture: () => ({}) },
  charts: [],
  conclude: (rows) => sim.conclude(rows),
  build() {
    const group = new THREE.Group();
    const pivotY = 28;
    const stand = buildStand({ pivotY });
    const beam = buildLeverBeam();
    beam.position.set(0, pivotY, 0);
    beam.userData.setNuts(-1.5, 1);
    group.add(stand, beam);
    // 三个钩码串成一串，挂在尺身左端 20 cm 的羊眼上：最上面的钩子穿过尺身的羊眼，下面两个首尾相接
    for (let i = 0; i < 3; i++) {
      const w = buildHookWeight();
      w.position.set(-20, -BEAM.hangDrop - i * WEIGHT.pitch, 0);
      beam.add(w);
    }
    return { group, sync() {}, labels() { return []; } };
  },
};
