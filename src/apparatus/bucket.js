// 小桶：玻璃桶身（内径 7 cm、高 6 cm）+ 钢丝提梁，提梁顶上有一个挂环。
// 原点在桶底中心（桶底外表面，y = 0）。
// 提梁立在 YZ 平面内（横跨 z），与溢水杯杯嘴所在的竖直面垂直：桶放在杯嘴下方时，水流从提梁旁边落进桶里。
// userData：setVolume(mL)（0 起，夹到桶的容量；只改液柱高度，可以每帧调用）、volume（当前体积，mL）、level（液面高度，cm，相对桶底）、
//           setLiquid(key)（'water' | 'brine' | 'alcohol'，换液体材质，非法取值按水处理；缺省水）、liquid（当前液体）、
//           handleTop：提梁顶上挂环的挂点（世界坐标，THREE.Vector3，每次读取都按本组当前位置重新计算）——
//                      把弹簧测力计的原点（挂钩挂点；测力计绕 Z 轴转 π、挂钩朝下）放在这里，挂钩正好托住挂环。
//                      本组只平移、不旋转、不缩放。
import * as THREE from 'three';
import { mesh, latheGeometry, cylGeometry, tubeGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';
import { HOOK, eyeCenterY } from './hook-weight.js';
import { liquidMaterial, LIQUID_KEYS, addGlass, addLiquid, setLiquidHeight } from './overflow-can.js';

const LUG_Y = 5.55;                 // 提梁两端的铆耳高度
const LUG_Z = 3.78;                 // 铆耳到桶轴的距离（桶壁外表面在 3.65）
const LEG = 0.5;                    // 提梁直腿高度
const RISE = 2.8;                   // 提梁拱起的高度（半椭圆）
const WIRE_R = 0.1;                 // 提梁钢丝半径
const APEX_Y = LUG_Y + LEG + RISE;  // 提梁顶点（钢丝中心）高度
const EYE_Y = APEX_Y + HOOK.eyeR - WIRE_R - HOOK.eyeWireR;   // 挂环圈心高度：圈的钢丝从提梁顶点钢丝下面穿过
const HANDLE_TOP_Y = EYE_Y + eyeCenterY(0);                  // 挂点高度：测力计挂钩朝下时，钩子圆弧的圆心在挂环圈心上方 0.36 cm

export const BUCKET = {
  innerR: 3.5,                     // 内半径（cm）
  wall: 0.15,                      // 壁厚
  height: 6,                       // 桶高
  floor: 0.25,                     // 桶底厚
  area: Math.PI * 3.5 * 3.5,       // 桶内底面积（cm²）：62.8 mL 的液面高 1.63 cm
  max: Math.PI * 3.5 * 3.5 * 5.45, // 容量（mL）：液面留到桶口下 0.3 cm
  handleTopY: HANDLE_TOP_Y,        // 挂点高度（cm，相对桶底）
};

export function buildBucket() {
  const g = new THREE.Group();
  g.name = 'bucket';
  const R = BUCKET.innerR;
  const RO = R + BUCKET.wall;
  const H = BUCKET.height;
  const F = BUCKET.floor;

  // 桶身：外壁 → 口沿 → 内壁 → 内底，一圈车削成形
  addGlass(g, latheGeometry([
    [0.0001, 0], [RO - 0.15, 0], [RO, 0.15],
    [RO, H - 0.2], [RO + 0.09, H - 0.08], [RO + 0.09, H],
    [R + 0.04, H], [R, H - 0.08],
    [R, F + 0.06], [R - 0.06, F], [0.0001, F],
  ], 56), 'body');

  // 提梁：两端铆在桶壁外侧的铜铆耳上，直腿 + 半椭圆拱，钢丝沿 z 方向横跨桶口
  const pts = [[0, LUG_Y, -LUG_Z], [0, LUG_Y + LEG, -LUG_Z]];
  for (let a = 165; a >= 15; a -= 15) {
    const rad = (a * Math.PI) / 180;
    pts.push([0, LUG_Y + LEG + RISE * Math.sin(rad), LUG_Z * Math.cos(rad)]);
  }
  pts.push([0, LUG_Y + LEG, LUG_Z], [0, LUG_Y, LUG_Z]);
  g.add(mesh(tubeGeometry(pts, WIRE_R, { segments: 96, radial: 10 }), M.steel(), { name: 'bail' }));
  for (const s of [-1, 1]) {
    g.add(mesh(cylGeometry(0.17, 0.5, 16).rotateZ(-Math.PI / 2), M.brass(), { pos: [-0.25, LUG_Y, s * LUG_Z], name: 'lug' }));
  }
  // 挂环：圈面与提梁垂直（法线沿 z），测力计的挂钩（钩子圆弧在 YZ 平面内）正好穿过
  g.add(mesh(new THREE.TorusGeometry(HOOK.eyeR, HOOK.eyeWireR, 10, 32), M.steel(), { pos: [0, EYE_Y, 0], name: 'eye' }));

  // 液体：液柱高度 = 体积 ÷ 桶内底面积
  const liquid = addLiquid(g, R - 0.01, F);
  g.userData.setVolume = (mL) => {
    const v = Number(mL);
    if (!Number.isFinite(v)) return;
    g.userData.volume = Math.min(BUCKET.max, Math.max(0, v));
    g.userData.level = g.userData.volume / BUCKET.area;
    setLiquidHeight(liquid, g.userData.level);
  };
  g.userData.setLiquid = (key) => {
    liquid.material = liquidMaterial(key);
    g.userData.liquid = LIQUID_KEYS.includes(key) ? key : 'water';
  };
  g.userData.setLiquid('water');
  g.userData.setVolume(0);
  Object.defineProperty(g.userData, 'handleTop', { enumerable: true, get: () => new THREE.Vector3(g.position.x, g.position.y + HANDLE_TOP_Y, g.position.z) });
  return g;
}
