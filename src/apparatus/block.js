// 木块：8 × 5 × 3 cm 松木块，+x 端面中央拧着一个钢丝挂钩。
// 原点在着地面的中心（底面 y = 0）。平放：8（x）× 3（y）× 5（z）cm；侧放：绕 X 轴翻 90°，8 × 5 × 3。
// 挂钩的圆弧在竖直面（XY）内，开口朝向木块；测力计水平拉时，测力计的钩子（在水平面内）正好勾住圆弧朝 +x 的最外侧，两只钩子的钢丝在那里相切。
// userData：setFace('flat' | 'side')、hookLocal（挂钩挂点 = 测力计原点该放的位置，Vector3，切换放法时就地更新）、
//           topY（顶面高度）、face（当前放法）。
import * as THREE from 'three';
import { mesh, roundedBoxGeometry, tubeGeometry, cylGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';
import { makeCanvas, toTexture, rng, addNoise } from '../core/textures.js';
import { HOOK } from './hook-weight.js';

const LEN = 8;           // 沿 X（cm）
const WID = 5;           // 平放时沿 Z
const THICK = 3;         // 平放时沿 Y
const COLOR = 0xead3a2;  // 松木：比木板（榉木）浅
const HOOK_R = 0.3;      // 挂钩圆弧半径（cm）；0.27 是测力计钩子圆弧的外半径，木块挂钩的内径容得下它
const SHANK = 0.45;      // 螺杆露出端面的长度
const TIP = 170;         // 圆弧收尾的角度（从 +x 方向起算，逆时针）
/** 挂钩挂点到端面的距离：两只钩子的钢丝在木块圆弧的 +x 最外侧相切（测力计钩子的圆弧半径 − 钢丝半径 − 木块挂钩的钢丝半径） */
const HOOK_X = LEN / 2 + SHANK + HOOK_R + HOOK.arcR - 2 * HOOK.wireR;
const rad = (deg) => (deg * Math.PI) / 180;

/** 松木纹：浅底上的顺纹年轮带（沿 u 方向），与材质颜色相乘 */
function pineTexture({ w = 512, h = 256, seed = 21 } = {}) {
  const [c, g] = makeCanvas(w, h);
  const r = rng(seed);
  g.fillStyle = '#f3f3f3';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 34; i++) {
    const y0 = r() * h;
    const amp = 1.5 + r() * 6;
    const f = 0.004 + r() * 0.012;
    const p = r() * 6.28;
    g.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const y = y0 + Math.sin(x * f + p) * amp;
      if (x) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.strokeStyle = `rgba(126, 78, 32, ${0.05 + r() * 0.13})`;
    g.lineWidth = 1 + r() * 5;
    g.stroke();
  }
  addNoise(g, w, h, 5, seed + 1);
  return toTexture(c, { aniso: 8 });
}

/** 挂钩（局部原点在端面中央）：螺杆从端面伸出，向上弯成开口朝木块的圆弧；根部一圈黄铜垫圈 */
function buildHook() {
  const g = new THREE.Group();
  g.name = 'hook';
  const pts = [[-0.2, -HOOK_R, 0], [SHANK / 2, -HOOK_R, 0]];
  for (let a = -90; a <= TIP; a += 10) pts.push([SHANK + HOOK_R * Math.cos(rad(a)), HOOK_R * Math.sin(rad(a)), 0]);
  g.add(mesh(tubeGeometry(pts, HOOK.wireR, { segments: 96, radial: 10 }), M.steel(), { name: 'wire' }));
  g.add(mesh(new THREE.SphereGeometry(HOOK.wireR, 10, 8), M.steel(), { pos: pts[pts.length - 1], name: 'tip' }));   // 封住钢丝的断口
  g.add(mesh(cylGeometry(0.2, 0.16, 24), M.brass(), { pos: [0, -HOOK_R, 0], rot: [0, 0, -Math.PI / 2], name: 'collar' }));
  return g;
}

export function buildBlock({ face = 'flat' } = {}) {
  const g = new THREE.Group();
  g.name = 'block';

  const mat = M.wood(COLOR).clone();   // 逐实例：加木纹贴图（共享的 M.wood 不能改）
  mat.map = pineTexture();
  mat.userData.own = true;
  const body = mesh(roundedBoxGeometry(LEN, THICK, WID, 0.12), mat, { name: 'body' });
  const hook = buildHook();
  g.add(body, hook);

  g.userData.hookLocal = new THREE.Vector3();
  g.userData.setFace = (f) => {
    if (f !== 'flat' && f !== 'side') return;
    const height = f === 'side' ? WID : THICK;
    body.rotation.x = f === 'side' ? Math.PI / 2 : 0;
    body.position.y = height / 2;
    hook.position.set(LEN / 2, height / 2, 0);      // 挂钩跟着端面中央走：两种放法都在端面的正中
    g.userData.face = f;
    g.userData.topY = height;
    g.userData.hookLocal.set(HOOK_X, height / 2, 0);
  };
  g.userData.setFace(face === 'side' ? 'side' : 'flat');   // 非法取值按平放处理（否则木块悬在原点、topY 是 undefined）
  return g;
}
