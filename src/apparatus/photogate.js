// 光电门：U 形门框，夹在斜面两侧；中间的红色光束横跨斜面。
// 原点在门框底部中心（贴在板面上），门框沿 +Y 立起，开口沿 Z。
// userData：beam（光束对象）、setTriggered(on)（过门时亮起）。
import * as THREE from 'three';
import { mesh, roundedBoxGeometry, cylGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';
import { labelPlate } from '../core/kit.js';

const HALF_Z = 8.2;
const POST_H = 15;
const POST_W = 1.1;

export function buildPhotogate() {
  const g = new THREE.Group();
  g.name = 'photogate';
  for (const s of [1, -1]) {
    g.add(mesh(roundedBoxGeometry(POST_W, POST_H, POST_W, 0.18), M.blackMetal(), { pos: [0, POST_H / 2, s * HALF_Z], name: 'gate-post' }));
    g.add(mesh(roundedBoxGeometry(3.2, 0.7, POST_W + 0.4, 0.15), M.blackMetal(), { pos: [0, 0.35, s * HALF_Z], name: 'gate-foot' }));
    g.add(mesh(cylGeometry(0.35, 0.5, 16).rotateX(Math.PI / 2), M.emissive(0xff3020, 0.6), { pos: [0, POST_H - 2.5, s * (HALF_Z - 0.8)], name: 'gate-eye' }));
  }
  g.add(mesh(roundedBoxGeometry(1.6, 1.4, 2 * HALF_Z + POST_W, 0.2), M.blackMetal(), { pos: [0, POST_H, 0], name: 'gate-top' }));
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.75 });
  const beam = mesh(cylGeometry(0.12, 2 * (HALF_Z - 0.8), 12).rotateX(Math.PI / 2), beamMat, { pos: [0, POST_H - 2.5, 0], name: 'gate-beam' });
  g.add(beam);
  const plate = labelPlate(['光电门'], { w: 5.4, h: 1.6, px: 120, bg: '#f1eee4', fg: '#15171a' });
  plate.position.set(0, POST_H + 1.3, 0);
  plate.rotation.y = 0;
  g.add(plate);
  g.userData.beam = beam;
  g.userData.setTriggered = (on) => { beamMat.opacity = on ? 1 : 0.35; beamMat.color.set(on ? 0x50ff70 : 0xff3020); };
  g.userData.setTriggered(false);
  return g;
}

export const PHOTOGATE = { HALF_Z, POST_H };
