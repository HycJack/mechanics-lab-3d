// 定滑轮：小轮 + 支架，装在小车轨道右端。原点在轮心，轮面在 XY 平面（轴沿 Z）。
// userData：wheel（轮子对象）、R（轮半径）。
import * as THREE from 'three';
import { mesh, roundedBoxGeometry, cylGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';

const R = 1.6;

export function buildPulley() {
  const g = new THREE.Group();
  g.name = 'pulley';
  const wheel = mesh(cylGeometry(R, 0.5, 28).rotateX(Math.PI / 2), M.pvc(0xd9dde2), { pos: [0, 0, 0], name: 'pulley-wheel' });
  g.add(wheel);
  g.add(mesh(cylGeometry(0.35, 1.1, 16).rotateX(Math.PI / 2), M.steel(), { pos: [0, 0, 0], name: 'pulley-axle' }));
  // 支架：从轮心后方向上、再向下伸到轨道右端
  g.add(mesh(roundedBoxGeometry(0.5, 5.2, 0.6, 0.12), M.steel(), { pos: [-R - 0.7, 1.6, 0.55], name: 'pulley-arm' }));
  g.add(mesh(roundedBoxGeometry(2.4, 0.5, 1.0, 0.12), M.blackMetal(), { pos: [-R - 1.2, 4.0, 0], name: 'pulley-clamp' }));
  g.userData.wheel = wheel;
  g.userData.R = R;
  return g;
}

export const PULLEY = { R };
