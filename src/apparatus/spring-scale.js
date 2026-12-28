// 圆筒弹簧测力计：量程 0–5 N，分度 0.1 N。原点在挂钩挂点，筒身沿 −Y 向下；
// 挂钩到拉环中心的距离 = length + 伸长量（cm），伸长量 = 拉力 / (1 N/cm)。
import * as THREE from 'three';
import { mesh, tubeGeometry, cylGeometry, latheGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';
import { makeCanvas, toTexture, drawText, FONT_NUM } from '../core/textures.js';
import { HOOK } from './hook-weight.js';

/** 刻度板贴图：0–range N，0 刻度在上。hanging：整支秤挂钩朝下挂着使用时板是上下颠倒的，数字要预先倒着印才正 */
function plateTexture({ range = 5, w = 0.9, h = 5.6, perN = 1, ppm = 90, bg = '#f3f0e6', fg = '#16181b', hanging = false } = {}) {
  const W = Math.round(w * ppm);
  const H = Math.round(h * ppm);
  const [c, g] = makeCanvas(W, H);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = fg;
  const y0 = 0.3 * ppm;                     // 0 刻度距上沿
  for (let i = 0; i <= range * 10; i++) {
    const y = Math.round(y0 + (i / 10) * perN * ppm);
    const major = i % 10 === 0;
    const mid = i % 5 === 0;
    const len = Math.round((major ? 0.42 : mid ? 0.32 : 0.2) * ppm);
    g.fillRect(hanging ? W - len : 0, y - (major ? 2 : 1), len, major ? 4 : 2);
    if (major) {
      g.save();
      g.translate(hanging ? Math.round(0.2 * ppm) : W - Math.round(0.2 * ppm), y);
      if (hanging) g.rotate(Math.PI);
      drawText(g, String(i / 10), 0, 0, { size: Math.round(0.36 * ppm), weight: 700, color: fg, font: FONT_NUM, align: hanging ? 'left' : 'right' });
      g.restore();
    }
  }
  g.save();
  g.translate(W / 2, H - Math.round(0.2 * ppm));
  if (hanging) g.rotate(Math.PI);
  drawText(g, 'N', 0, 0, { size: Math.round(0.34 * ppm), weight: 700, color: fg, font: FONT_NUM });
  g.restore();
  return toTexture(c, { aniso: 16 });
}

export function buildSpringScale({ range = 5, length = 12, perN = 1 } = {}) {
  const g = new THREE.Group();
  g.name = 'spring-scale';
  const topY = -0.9;                         // 筒身顶
  const capH = 0.8;
  const tubeTop = topY - capH;                // 玻璃筒上沿
  const tubeLen = 6.6;
  const tubeBot = tubeTop - tubeLen;          // 玻璃筒下沿
  const bodyBot = tubeBot - capH;             // 下盖底
  const zeroY = tubeTop - 0.3;                // 0 刻度位置

  // 挂钩：与钩码用同一套配合尺寸（HOOK），正好搁进尺身的羊眼
  const { arcR, wireR } = HOOK;
  const pts = [];
  for (let a = 215; a >= 0; a -= 15) pts.push([0, arcR * Math.sin((a * Math.PI) / 180), arcR * Math.cos((a * Math.PI) / 180)]);
  pts.push([0, -0.5, arcR], [0, -0.68, 0.13], [0, -0.74, 0.03], [0, -0.85, 0]);
  g.add(mesh(tubeGeometry(pts, wireR, { segments: 72, radial: 10 }), M.steel(), { name: 'hook' }));

  // 上盖、下盖（车削轮廓按 kit 的约定自下而上排列，倒着写会内外翻转）
  g.add(mesh(latheGeometry([[0.0001, tubeTop], [0.8, tubeTop], [0.95, tubeTop + 0.05], [0.95, topY - 0.15], [0.7, topY], [0.0001, topY]], 40), M.aluminum(), { name: 'cap-top' }));
  g.add(mesh(latheGeometry([[0.0001, bodyBot], [0.7, bodyBot], [0.95, bodyBot + 0.15], [0.95, tubeBot - 0.05], [0.8, tubeBot], [0.0001, tubeBot]], 40), M.aluminum(), { name: 'cap-bottom' }));

  // 玻璃筒
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, tubeLen, 40, 1, true), M.glass());
  tube.position.y = (tubeTop + tubeBot) / 2;
  tube.name = 'tube';
  g.add(tube);

  // 刻度板（筒内，正面朝 +Z）
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTexture({ range, perN }), roughness: 0.7 });
  plateMat.userData.own = true;
  let plateTex = plateMat.map;
  let hanging = false;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 5.6), plateMat);
  plate.position.set(0, tubeTop - 2.8, -0.15);
  plate.name = 'plate';
  g.add(plate);

  // 弹簧：单位长度的螺旋线，按长度缩放；放在刻度板后面，斜着看能看见它伸长，又不挡指针
  const helix = [];
  const turns = 16;
  for (let i = 0; i <= turns * 16; i++) {
    const t = i / (turns * 16);
    helix.push([0.22 * Math.cos(t * turns * Math.PI * 2), -t, 0.22 * Math.sin(t * turns * Math.PI * 2)]);
  }
  const spring = mesh(tubeGeometry(helix, 0.035, { segments: 320, radial: 6 }), M.steel(), { name: 'spring' });
  spring.position.set(0, tubeTop - 0.15, -0.4);
  g.add(spring);

  // 活动部分：指针 + 拉杆 + 拉环（随伸长量下移）
  const moving = new THREE.Group();
  moving.name = 'moving';
  const pointer = mesh(new THREE.BoxGeometry(0.86, 0.1, 0.16), M.plastic(0xc8201f), { pos: [0, 0, 0.02], name: 'pointer' });
  const rodLen = length + zeroY;                   // 指针（在 0 刻度）到拉环中心的距离
  const rod = mesh(cylGeometry(0.07, rodLen - 0.1, 12), M.steel(), { pos: [0, -rodLen, 0], name: 'rod' });
  const ring = mesh(new THREE.TorusGeometry(0.5, 0.08, 12, 36), M.steel(), { pos: [0, -rodLen, 0], name: 'ring' });
  moving.add(pointer, rod, ring);
  g.add(moving);

  g.userData.ring = ring;
  /** 挂钩朝下挂着使用（整支秤绕 Z 转 π）时打开：刻度位置不变（0 仍在挂钩一端），数字换成正着印的那张 */
  g.userData.setHanging = (on) => {
    if (!!on === hanging) return;
    const old = plateTex;
    plateTex = plateTexture({ range, perN, hanging: !!on });
    plateMat.map = plateTex;
    old.dispose();
    hanging = !!on;
  };
  g.userData.setExtension = (cm) => {
    const ext = Math.min(range, Math.max(0, cm));
    moving.position.y = zeroY - ext * perN;
    spring.scale.y = Math.max(0.05, spring.position.y - moving.position.y);   // 筒顶到指针：伸长量越大，弹簧越长
  };
  g.userData.setExtension(0);
  return g;
}
