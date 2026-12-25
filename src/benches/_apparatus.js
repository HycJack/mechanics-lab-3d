// 器材陈列（开发用）：把第一期的器材和第二期的木块、长木板摆出来截图检查。文件以 _ 开头，不会被打包成正式预览页。
import * as THREE from 'three';
import { buildStand } from '../apparatus/stand.js';
import { buildLeverBeam, BEAM } from '../apparatus/lever-beam.js';
import { buildHookWeight, WEIGHT } from '../apparatus/hook-weight.js';
import { buildSpringScale } from '../apparatus/spring-scale.js';
import { buildBlock } from '../apparatus/block.js';
import { buildBoard } from '../apparatus/board.js';

const sim = {
  createState: () => ({ params: {}, ops: {}, dyn: {}, t: 0 }),
  sanitize: (s) => s,
  step: (s, dt) => { s.t += dt; },
  reset: () => {},
  readouts: () => [],
  capture: () => ({}),
  conclude: () => ({ ok: true, text: '' }),
};

const LEVER_Z = -26;                                      // 杠杆支架往后挪，给木板让出位置
const BOARD_X = -40;                                      // 木板左端
const BOARD_Z = { wood: 22, cotton: 8, towel: -6 };       // 三块木板的前后位置（cm）

export default {
  id: '_apparatus',
  name: '器材陈列',
  grade: '初中',
  goal: '',
  apparatus: [],
  steps: [],
  camera: { pos: [0, 46, 140], target: [0, 5, 12] },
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
    stand.position.z = LEVER_Z;
    beam.position.set(0, pivotY, LEVER_Z);
    beam.userData.setNuts(-1.5, 1);
    group.add(stand, beam);
    // 三个钩码串成一串，挂在尺身左端 20 cm 的羊眼上：最上面的钩子穿过尺身的羊眼，下面两个首尾相接
    for (let i = 0; i < 3; i++) {
      const w = buildHookWeight();
      w.position.set(-20, -BEAM.hangDrop - i * WEIGHT.pitch, 0);
      beam.add(w);
    }

    // 三种接触面各摆一块木板；最前面那块（露出木板）上放木块、两个钩码和水平拉着的测力计
    const boards = {};
    for (const [surface, z] of Object.entries(BOARD_Z)) {
      const b = buildBoard({ surface });
      b.position.set(BOARD_X, 0, z);
      group.add(b);
      boards[surface] = b;
    }
    const main = boards.wood;
    const block = buildBlock();
    block.position.set(BOARD_X + 40, main.userData.top, BOARD_Z.wood);
    group.add(block);

    // 两个钩码侧躺在木块顶面（钩子朝 −x）：钩码底端有羊眼，竖着叠放会把上面那只压进木块里
    const LYING_MID = 1.72;                              // 侧躺时轴线中点在模型原点前方 1.72 cm（钩顶 +0.27、羊眼底 −3.71 的中点）
    const weights = [-1.05, 1.05].map((z, i) => {
      const w = buildHookWeight();
      w.rotation.set(0, i ? -0.04 : 0.04, Math.PI / 2);
      w.position.set(-LYING_MID, block.userData.topY + WEIGHT.r, z);
      block.add(w);
      return w;
    });

    // 测力计水平拉着木块：原点在挂钩挂点，筒身指向 +x，刻度板朝 +z
    const scale = buildSpringScale();
    scale.rotation.z = Math.PI / 2;
    scale.userData.setExtension(0.6);                     // 0.6 N：木块加两个钩码在木板上匀速拉动（μ = 0.3，g = 10 N/kg）
    group.add(scale);

    const place = () => {
      block.position.y = main.userData.top;
      for (const w of weights) w.position.y = block.userData.topY + 0.8;
      scale.position.copy(block.position).add(block.userData.hookLocal);
    };
    place();

    return {
      group,
      sync() {},
      labels() { return []; },
      /** 开发用：把主木板和木块切到另一种接触面 / 放法（截图检查 setSurface、setFace 用） */
      show(face = 'flat', surface = 'wood') {
        main.userData.setSurface(surface);
        block.userData.setFace(face);
        place();
      },
    };
  },
};
