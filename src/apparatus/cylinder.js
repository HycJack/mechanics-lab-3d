// 量筒：0–100 mL、分度 2 mL，内径 2.6 cm；玻璃筒身 + 圆盘底座 + 筒嘴，刻度印在筒身正面（朝 +z）。
// 原点在筒底中心（底座底面，y = 0）。
// userData：setVolume(mL)（0–100，夹住；只改液柱高度，可以每帧调用）、volume（当前体积，mL）、level（液面高度，cm，相对筒底）、
//           setLiquid(key)（'water' | 'brine' | 'alcohol'，换液体材质，非法取值按水处理；缺省水）、liquid（当前液体）。
import * as THREE from 'three';
import { latheGeometry, discGeometry } from '../core/kit.js';
import { liquidMaterial, LIQUID_KEYS, addGlass, addLiquid, addScale, scaleTexture, setLiquidHeight } from './overflow-can.js';

export const CYLINDER = {
  innerR: 1.3,                  // 内半径（cm）：100 mL 的液柱高 18.84 cm
  wall: 0.15,                   // 壁厚
  footR: 2.6,                   // 底座半径
  footH: 0.8,                   // 底座高
  floor: 0.35,                  // 筒底玻璃厚
  tubeH: 21.2,                  // 筒身高（cm）：筒内 0 刻度以上 20.85 cm，100 mL 刻度（18.84 cm）之上还有 2 cm
  max: 100,                     // 量程（mL）
  step: 2,                      // 分度（mL）
  area: Math.PI * 1.3 * 1.3,    // 筒内底面积（cm²）
};

export function buildCylinder() {
  const g = new THREE.Group();
  g.name = 'cylinder';
  const R = CYLINDER.innerR;
  const RO = R + CYLINDER.wall;
  const zeroY = CYLINDER.footH + CYLINDER.floor;      // 0 刻度（筒内底面）的高度
  const topY = CYLINDER.footH + CYLINDER.tubeH;

  // 底座：玻璃圆盘
  addGlass(g, discGeometry(CYLINDER.footR, CYLINDER.footH, { fillet: 0.22 }), 'foot');

  // 筒身：底部向外收进底座，口沿略微外翻；内壁一直到底，0 刻度就是筒内底面
  addGlass(g, latheGeometry([
    [RO + 0.3, CYLINDER.footH - 0.05], [RO + 0.08, CYLINDER.footH + 0.45], [RO, CYLINDER.footH + 0.9],
    [RO, topY - 0.55], [RO + 0.1, topY - 0.12], [RO + 0.1, topY],
    [R + 0.02, topY], [R, topY - 0.1],
    [R, zeroY], [0.0001, zeroY],
  ], 56), 'tube');

  // 筒嘴：口沿在 −x 一侧向外翻出的半边小漏斗
  const beakLen = 0.8;
  const beakTilt = 0.17;
  const beak = new THREE.CylinderGeometry(0.45, 0.15, beakLen, 16, 1, true, Math.PI, Math.PI).rotateZ(Math.PI / 2 + beakTilt);
  beak.translate(-(RO + 0.05) - (beakLen / 2) * Math.cos(beakTilt), topY - 0.12 - (beakLen / 2) * Math.sin(beakTilt), 0);
  addGlass(g, beak, 'beak');

  // 液体：液柱高度 = 体积 ÷ 筒内底面积
  const liquid = addLiquid(g, R - 0.01, zeroY);
  g.userData.setVolume = (mL) => {
    const v = Number(mL);
    if (!Number.isFinite(v)) return;
    g.userData.volume = Math.min(CYLINDER.max, Math.max(0, v));
    g.userData.level = g.userData.volume / CYLINDER.area;
    setLiquidHeight(liquid, g.userData.level);
  };
  g.userData.setLiquid = (key) => {
    liquid.material = liquidMaterial(key);
    g.userData.liquid = LIQUID_KEYS.includes(key) ? key : 'water';
  };
  g.userData.setLiquid('water');
  g.userData.setVolume(0);

  // 刻度：每 2 mL 一条线、每 10 mL 一个数字
  const scale = { radius: RO + 0.004, half: 0.87, y0: zeroY - 0.15, height: 20.45 };
  addScale(g, scaleTexture({ ...scale, radius: RO, zeroY, area: CYLINDER.area, max: CYLINDER.max, step: CYLINDER.step, label: 10, ppm: 60 }), scale);
  return g;
}
