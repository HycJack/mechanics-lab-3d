// 杠杆尺：60 cm 木尺 + 顶端钢制支点刀 + 正反面厘米刻度（数字从中央向两端增大）+ 两侧挂孔 + 两端平衡螺母。
// 原点在支点（刀口），尺身沿 X；尺身中线在 y = −2.5。
import * as THREE from 'three';
import { mesh, roundedBoxGeometry, cylGeometry, latheGeometry, screw } from '../core/kit.js';
import { M } from '../core/materials.js';
import { rulerTexture, threadBump, knurlBump } from '../core/textures.js';
import { HOOK, eyeCenterY } from './hook-weight.js';

export const BEAM = {
  length: 60,       // 尺身长（cm）
  height: 3,        // 尺身高（cm）
  thick: 0.6,       // 尺身厚（cm）
  top: -1.0,        // 尺身上沿（相对支点，cm）
  holeY: -3.35,     // 挂孔高度（相对支点，cm）
  hangDrop: 4.66,   // 支点到挂点（钩码挂在这里）的距离（cm）
  nutMid: 32.5,     // 平衡螺母中位（到支点的距离，cm）
  nutY: -2.5,       // 平衡螺母高度（相对支点，cm）
  rodEnd: 35.2,     // 螺杆末端（到支点的距离，cm）
};

/** 支点刀与鞍板用的缎面钢：粗糙度取高一些，镜面反射环境灯箱的强高光会触发辉光，把刀口糊成一片白 */
function satinSteel(color = 0xb4b8bd) {
  const m = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.58 });
  m.userData.own = true;
  return m;
}

/** 平衡螺母：两端倒角的滚花铜螺母，轴线沿 X，中心在原点 */
function nutGeometry() {
  const profile = [[0.13, -0.45], [0.54, -0.45], [0.62, -0.37], [0.62, 0.37], [0.54, 0.45], [0.13, 0.45]];
  const geo = latheGeometry(profile, 40);
  // 端面不该有滚花：把端面顶点的贴图坐标收成一点（凹凸贴图在端面上就是平的）
  const uv = geo.attributes.uv;
  const n = profile.length;
  for (let i = 0; i <= 40; i++) {
    for (const j of [0, 1, n - 2, n - 1]) uv.setXY(i * n + j, 0.5, 0.5);
  }
  return geo.rotateZ(-Math.PI / 2);
}

export function buildLeverBeam({ holes = [5, 10, 15, 20, 25] } = {}) {
  const g = new THREE.Group();
  g.name = 'lever-beam';
  const { length: L, height: H, thick: T, top } = BEAM;
  const midY = top - H / 2;
  const bottom = top - H;

  // 尺身
  g.add(mesh(roundedBoxGeometry(L, H, T, 0.07), M.wood(0xd7b074), { pos: [0, midY, 0], name: 'body' }));

  // 正反两面的刻度
  const tex = rulerTexture({ length: L, height: H, maxLabel: 25 });   // 挂孔只到 25 cm；30 的数字会贴在尺身两端被切一半
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  mat.userData.own = true;
  for (const s of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(L, H), mat);
    p.position.set(0, midY, s * (T / 2 + 0.004));
    if (s < 0) p.rotation.y = Math.PI;
    p.receiveShadow = true;
    p.name = 'scale';
    g.add(p);
  }

  // 支点刀：三角形钢棱柱，刀口在原点；下面垫一块钢鞍板，用两颗螺钉固定在尺身上沿
  const saddleH = 0.14;
  const knifeBase = top + saddleH;
  g.add(mesh(roundedBoxGeometry(2.8, saddleH, T + 0.2, 0.04), satinSteel(), { pos: [0, top + saddleH / 2, 0], name: 'knife-saddle' }));
  for (const s of [-1, 1]) {
    const sc = screw({ r: 0.13, h: 0.06 });
    sc.position.set(s * 1.13, knifeBase - 0.005, 0);
    g.add(sc);
  }
  const knifeHalf = -knifeBase * Math.tan(Math.PI / 6);   // 刀身半角 30°（半底宽 = 刀身高 × tan 30°），比刀承导轨的 45° 斜面陡 15°，留出 ±15° 的摆动余量
  const tri = new THREE.Shape();
  tri.moveTo(knifeHalf, knifeBase);
  tri.lineTo(-knifeHalf, knifeBase);
  tri.lineTo(0, 0);
  tri.closePath();
  const knife = new THREE.ExtrudeGeometry(tri, { depth: 0.7, bevelEnabled: false });
  knife.translate(0, 0, -0.35);
  g.add(mesh(knife, satinSteel(0x7a7f87), { name: 'knife' }));      // 刀身深一色，和刀承的浅色导轨分得开

  // 挂孔：正反面的铜圈 + 深色孔；尺身下沿的羊眼（钩码的钩子正好搁在圈里）
  const ringGeo = new THREE.TorusGeometry(0.3, 0.06, 10, 28);
  const holeGeo = new THREE.CircleGeometry(0.26, 24);
  const eyeY = eyeCenterY(-BEAM.hangDrop);
  const eyeGeo = new THREE.TorusGeometry(HOOK.eyeR, HOOK.eyeWireR, 10, 32);
  const bossGeo = cylGeometry(HOOK.eyeR, bottom - (eyeY + HOOK.eyeR - HOOK.eyeWireR), 20);   // 羊眼上沿拧进尺身，露一个短铜凸台
  for (const h of holes) {
    for (const s of [-1, 1]) {
      const x = s * h;
      for (const face of [1, -1]) {
        g.add(mesh(ringGeo, M.brass(), { pos: [x, BEAM.holeY, face * (T / 2 + 0.012)] }));
        g.add(mesh(holeGeo, M.blackMetal(), { pos: [x, BEAM.holeY, face * (T / 2 + 0.014)], rot: [0, face < 0 ? Math.PI : 0, 0], cast: false }));
      }
      g.add(mesh(bossGeo, M.brass(), { pos: [x, bottom - (bottom - (eyeY + HOOK.eyeR - HOOK.eyeWireR)), 0] }));
      g.add(mesh(eyeGeo, M.brass(), { pos: [x, eyeY, 0] }));
    }
  }

  // 两端螺杆 + 平衡螺母
  const threadMat = new THREE.MeshStandardMaterial({ color: 0xb7babe, metalness: 1, roughness: 0.4, bumpMap: threadBump({ n: 14 }), bumpScale: 2.4 });
  threadMat.userData.own = true;
  // 螺母的滚花黄铜比共享的 brassKnurl 粗糙一些：滚花棱上的镜面高光太亮会触发辉光，螺母像在发光
  const nutMat = new THREE.MeshStandardMaterial({ color: 0xcfab58, metalness: 1, roughness: 0.52, bumpMap: knurlBump({ n: 26 }), bumpScale: 1.6 });
  nutMat.userData.own = true;
  const rodGeo = new THREE.CylinderGeometry(0.13, 0.13, BEAM.rodEnd - L / 2 + 0.1, 16).rotateZ(Math.PI / 2);
  const capGeo = new THREE.SphereGeometry(0.2, 16, 12);
  const capMat = satinSteel();
  const nutGeo = nutGeometry();
  const nuts = {};
  for (const s of [-1, 1]) {
    g.add(mesh(rodGeo, threadMat, { pos: [s * (L / 2 - 0.1 + (BEAM.rodEnd - L / 2 + 0.1) / 2), BEAM.nutY, 0], name: 'rod' }));
    g.add(mesh(capGeo, capMat, { pos: [s * BEAM.rodEnd, BEAM.nutY, 0] }));
    const nut = mesh(nutGeo, nutMat, { pos: [s * BEAM.nutMid, BEAM.nutY, 0], name: s < 0 ? 'nutL' : 'nutR' });
    g.add(nut);
    nuts[s < 0 ? 'L' : 'R'] = nut;
  }
  g.userData.setNuts = (nutL, nutR) => {
    nuts.L.position.x = -BEAM.nutMid + nutL;
    nuts.R.position.x = BEAM.nutMid + nutR;
  };
  return g;
}
