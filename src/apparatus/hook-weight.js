// 50 g 钩码：钢挂钩 + 黄铜圆柱体 + 底部羊眼。原点在挂点（钩子圆弧的圆心），向下延伸。
import * as THREE from 'three';
import { mesh, tubeGeometry, latheGeometry, cylGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';
import { labelTexture, FONT_NUM } from '../core/textures.js';

export const WEIGHT = { pitch: 3.7, topY: -0.75, bottomY: -2.95, r: 0.8 };

/** 挂钩与羊眼的配合尺寸（cm）：圈孔容得下钩子钢丝，钩口容得下圈的钢丝，两者正好相切 */
export const HOOK = { arcR: 0.2, wireR: 0.07, eyeR: 0.3, eyeWireR: 0.07 };

/** 羊眼圈心的高度：挂点（钩子圆弧的圆心）在 hangY 时，圈的下沿正好搁在钩子顶上 */
export const eyeCenterY = (hangY) => hangY + HOOK.arcR - HOOK.wireR + HOOK.eyeR - HOOK.eyeWireR;

export function buildHookWeight() {
  const g = new THREE.Group();
  g.name = 'hook-weight';
  const { arcR, wireR, eyeR, eyeWireR } = HOOK;

  // 挂钩：绕 X 轴的圆弧（在 YZ 平面内），前端向下接到钩码顶；末端埋进钩码体里
  const pts = [];
  for (let a = 215; a >= 0; a -= 15) pts.push([0, arcR * Math.sin((a * Math.PI) / 180), arcR * Math.cos((a * Math.PI) / 180)]);
  pts.push([0, -0.5, arcR], [0, -0.68, 0.13], [0, -0.74, 0.03], [0, -0.85, 0]);
  g.add(mesh(tubeGeometry(pts, wireR, { segments: 72, radial: 10 }), M.steel(), { name: 'hook' }));

  // 钩码体 + 挂钩根部的凸台
  g.add(mesh(latheGeometry([[0.0001, -2.95], [0.68, -2.95], [0.8, -2.83], [0.8, -0.87], [0.68, -0.75], [0.0001, -0.75]], 40), M.brass(), { name: 'body' }));
  g.add(mesh(latheGeometry([[0.2, -0.76], [0.2, -0.7], [0.12, -0.65], [0.0001, -0.65]], 24), M.brass(), { name: 'boss' }));

  // 侧面的 "50g" 刻字（贴在圆柱面上的弧形片）
  const tex = labelTexture({ lines: [{ text: '50g', size: 96, weight: 700, font: FONT_NUM }], w: 256, h: 160, bg: null, fg: '#5a4316' });
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, metalness: 0.4, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.userData.own = true;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.806, 0.806, 0.65, 24, 1, true, -0.65, 1.3), mat);
  band.position.y = -1.85;
  band.name = 'label';
  g.add(band);

  // 底部羊眼：下一个钩码的钩子正好搁在它的圈里
  const eyeY = eyeCenterY(-WEIGHT.pitch);
  const eyeTop = eyeY + eyeR;                  // 圈的上沿钢丝中心
  g.add(mesh(cylGeometry(0.08, WEIGHT.bottomY - eyeTop + 0.02, 12), M.brass(), { pos: [0, eyeTop - 0.02, 0] }));
  g.add(mesh(new THREE.TorusGeometry(eyeR, eyeWireR, 10, 32), M.brass(), { pos: [0, eyeY, 0], name: 'eye' }));

  g.userData.pitch = WEIGHT.pitch;
  return g;
}
