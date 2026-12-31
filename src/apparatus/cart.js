// 小车：探索动能和势能实验用。9 × 4 × 6 cm 车身 + 四只轮子，车顶可放 0–3 只配重。
// 原点在车底中心（轮子最低处 y = 0），车身沿 +X 为前进方向。
// userData：setWeights(n)、topY（车顶高度）。
import * as THREE from 'three';
import { mesh, roundedBoxGeometry, cylGeometry, discGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';

const LEN = 9, THICK = 2.4, WID = 6;
const WHEEL_R = 0.95, WHEEL_T = 0.45;
const BODY_Y = WHEEL_R * 0.8 + THICK / 2;      // 车身底离桌面留一点，轮子压在下沿
const TOP_Y = BODY_Y + THICK / 2;

export function buildCart() {
  const g = new THREE.Group();
  g.name = 'cart';
  const body = mesh(roundedBoxGeometry(LEN, THICK, WID, 0.35), M.pvc(0x1f56b0), { pos: [0, BODY_Y, 0], name: 'cart-body' });
  g.add(body);
  // 车头一块浅色挡板，方便看出运动方向
  g.add(mesh(roundedBoxGeometry(0.5, THICK * 0.55, WID * 0.7, 0.15), M.pvc(0xe6b21c), { pos: [LEN / 2 + 0.05, BODY_Y, 0], name: 'cart-bumper' }));
  const wheelGeo = cylGeometry(WHEEL_R, WHEEL_T, 24).rotateX(Math.PI / 2);
  for (const x of [-LEN * 0.32, LEN * 0.32]) {
    for (const z of [-(WID / 2 + WHEEL_T * 0.35), WID / 2 + WHEEL_T * 0.35]) {
      g.add(mesh(wheelGeo, M.rubber(), { pos: [x, WHEEL_R, z], name: 'cart-wheel' }));
      g.add(mesh(discGeometry(0.35, 0.12, { fillet: 0.03 }).rotateX(Math.PI / 2), M.steel(), { pos: [x, WHEEL_R, z + (z > 0 ? 0.25 : -0.25)], name: 'cart-hub' }));
    }
  }
  // 配重：三只黄铜圆盘，放在车顶
  const slots = [-2.6, 0, 2.6];
  const weights = [];
  for (const x of slots) {
    const w = mesh(discGeometry(1.35, 0.8, { fillet: 0.12 }), M.brass(), { pos: [x, TOP_Y + 0.4, 0], name: 'cart-weight' });
    g.add(w);
    weights.push(w);
  }
  g.userData.topY = TOP_Y;
  g.userData.setWeights = (n) => {
    for (let i = 0; i < weights.length; i++) weights[i].visible = i < n;
  };
  g.userData.setWeights(0);
  return g;
}

export const CART = { LEN, THICK, WID, WHEEL_R, TOP_Y };
