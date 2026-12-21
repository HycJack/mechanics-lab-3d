// 杠杆支架：铸铁底座 + 钢立柱 + 钢制刀承（顶面 V 形槽）。原点在底座底面中心，支点在 (0, pivotY, 0)。
// 尺身挂在支点下方并绕支点摆动，所以立柱立在尺身平面之后（z < 0），刀承从立柱顶向前伸出，
// V 形槽悬在尺身上沿的正上方 —— 尺身怎么摆都不会碰到立柱和刀承。
import * as THREE from 'three';
import { mesh, slabGeometry, cylGeometry, latheGeometry, roundedBoxGeometry, screw, labelPanel } from '../core/kit.js';
import { M } from '../core/materials.js';

const V_DEPTH = 0.8;      // V 形槽深（cm）：两壁 45°，槽底在支点
const RAIL_BACK = -1.3;   // 刀承导轨后端（伸进顶块 0.1 cm）
const RAIL_FRONT = 1.0;   // 刀承导轨前端
const BLOCK_FRONT = -1.2; // 顶块前表面（尺身背面在 −0.3，留 0.9 cm 余量）

/** 刀承导轨用的缎面钢：粗糙度取高一些，镜面反射环境灯箱的强高光会触发辉光，把 V 形槽糊成一片白 */
function satinSteel() {
  const m = new THREE.MeshStandardMaterial({ color: 0xb4b8bd, metalness: 0.55, roughness: 0.58 });
  m.userData.own = true;
  return m;
}

export function buildStand({ pivotY = 28 } = {}) {
  const g = new THREE.Group();
  g.name = 'stand';
  const footH = 0.3;
  const baseH = 2.0;
  const baseTop = footH + baseH;
  const pillarZ = -2.7;    // 立柱轴线在尺身平面之后的距离

  // 底座：圆角铸铁板 + 橡胶脚垫 + 四角螺钉 + 正面铭牌
  g.add(mesh(slabGeometry(26, 16, baseH, { r: 1.4, fillet: 0.3 }), M.castIron(), { pos: [0, footH, 0], name: 'base' }));
  for (const [x, z] of [[-11.6, -6.6], [11.6, -6.6], [-11.6, 6.6], [11.6, 6.6]]) {
    g.add(mesh(cylGeometry(0.8, footH + 0.02, 24), M.rubber(), { pos: [x, 0, z] }));
  }
  for (const [x, z] of [[-10.2, -5.2], [10.2, -5.2], [-10.2, 5.2], [10.2, 5.2]]) {
    const s = screw({ r: 0.3, h: 0.11 });
    s.position.set(x, baseTop - 0.01, z);
    s.rotation.y = x * 1.3 + z * 0.7;
    g.add(s);
  }
  const plate = labelPanel([{ text: '杠杆支架', size: 1.0 * 150, weight: 700 }], { w: 5.6, h: 1.4, bg: '#d9dbdf', fg: '#15171a', border: '#7f8287', radius: 0.1, roughness: 0.45 });
  plate.position.set(0, footH + 0.85, 8.006);
  g.add(plate);
  for (const x of [-2.45, 2.45]) {
    g.add(mesh(new THREE.SphereGeometry(0.08, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), M.steel(), { pos: [x, footH + 0.85, 8.006], cast: false }));
  }

  // 立柱：法兰 + 钢柱 + 顶部锁紧环
  g.add(mesh(latheGeometry([[2.4, 0], [2.4, 0.24], [2.32, 0.32], [1.7, 0.32], [1.1, 0.8], [0.85, 0.9]], 48), M.castIron(), { pos: [0, baseTop, pillarZ], name: 'flange' }));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const s = screw({ r: 0.2, h: 0.08 });
    s.position.set(Math.cos(a) * 2.0, baseTop + 0.31, pillarZ + Math.sin(a) * 2.0);
    g.add(s);
  }
  const blockH = 2.5;                              // 刀承顶块高度
  const pillarTop = pivotY + V_DEPTH - blockH;     // 顶块底面 = 立柱顶面
  g.add(mesh(cylGeometry(0.85, pillarTop - baseTop, 48), M.steelBrushed(), { pos: [0, baseTop, pillarZ], name: 'pillar' }));
  g.add(mesh(latheGeometry([[0.85, 0], [1.25, 0.05], [1.25, 0.55], [0.85, 0.6]], 48), M.brassKnurl(), { pos: [0, pillarTop - 1.5, pillarZ], name: 'collar' }));

  // 刀承：立柱顶上的钢块 + 向前伸出的两根导轨；两根导轨的斜面合成 V 形槽，槽底在 pivotY
  const rest = new THREE.Group();
  rest.name = 'knife-rest';
  const blockW = 3.4;
  const blockD = 2.5;
  const blockZ = BLOCK_FRONT - blockD / 2;
  rest.add(mesh(roundedBoxGeometry(blockW, blockH, blockD, 0.08), M.blackMetal(), { pos: [0, pillarTop + blockH / 2, blockZ], name: 'rest-block' }));
  const railMat = satinSteel();
  for (const s of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo((s * blockW) / 2, 0);
    shape.lineTo((s * blockW) / 2, V_DEPTH);
    shape.lineTo(s * V_DEPTH, V_DEPTH);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: RAIL_FRONT - RAIL_BACK, bevelEnabled: false });
    geo.translate(0, pivotY, RAIL_BACK);
    rest.add(mesh(geo, railMat, { name: s < 0 ? 'rest-rail-l' : 'rest-rail-r' }));
    const top = screw({ r: 0.2, h: 0.08 });
    top.position.set(s * 1.1, pivotY + V_DEPTH - 0.01, blockZ);
    rest.add(top);
  }
  g.add(rest);

  g.userData.pivotY = pivotY;
  return g;
}
