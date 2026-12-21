// 实验台：木桌、刻度胶垫、背景墙与灯光
import * as THREE from 'three';
import { woodTextures, matTexture, makeCanvas, toTexture, drawText, roundRect, FONT_NUM } from './textures.js';
import { slabGeometry, roundedBoxGeometry, mesh } from './kit.js';

/** 胶垫（元件可摆放区域）尺寸，单位 cm */
export const BENCH = { w: 120, d: 80 };

function wallTexture() {
  const W = 2048;
  const H = 1024;
  const [c, g] = makeCanvas(W, H);
  g.fillStyle = '#1a1d21';
  g.fillRect(0, 0, W, H);
  // 墙板分缝
  for (let x = 0; x <= W; x += 256) {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(x - 2, 0, 4, H);
    g.fillStyle = 'rgba(255,255,255,0.03)';
    g.fillRect(x + 2, 0, 2, H);
  }
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(0, H * 0.62, W, 6);
  // 一张贴在墙上的杠杆挂图：横版，位于支架正上方、顶栏之下（试验台视角里整张可见）
  const px = 930;
  const py = 611;
  const pw = 190;
  const ph = 73;
  g.save();
  g.translate(px, py);
  g.rotate(-0.012);
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.fillRect(4, 5, pw, ph);
  g.fillStyle = '#e9e4d2';
  g.fillRect(0, 0, pw, ph);
  const ink = '#2b3a55';
  g.strokeStyle = ink;
  g.fillStyle = ink;
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  drawText(g, '杠杆的平衡条件', pw / 2, 12, { size: 13, weight: 700, color: ink, align: 'center' });
  // 杠杆示意：一根水平杆架在三角形支点上，两端各受一个向下的力
  const lx0 = 26;
  const lx1 = 90;
  const lxm = (lx0 + lx1) / 2;
  const ly = 30;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(lx0, ly);
  g.lineTo(lx1, ly);
  g.stroke();
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(lxm, ly + 1.5);
  g.lineTo(lxm - 9, ly + 12);
  g.lineTo(lxm + 9, ly + 12);
  g.closePath();
  g.stroke();
  g.beginPath();
  g.arc(lxm, ly, 2.2, 0, Math.PI * 2);
  g.fill();
  for (const [x, label, dx] of [[lx0, 'F₁', -10], [lx1, 'F₂', 10]]) {
    g.beginPath();
    g.moveTo(x, ly);
    g.lineTo(x, ly + 12);
    g.stroke();
    g.beginPath();
    g.moveTo(x - 4, ly + 10);
    g.lineTo(x + 4, ly + 10);
    g.lineTo(x, ly + 16);
    g.closePath();
    g.fill();
    drawText(g, label, x + dx, ly + 8, { size: 11, weight: 700, color: ink, font: FONT_NUM });
  }
  // 力臂（支点到力的作用线）
  const ay = ly + 23;
  g.lineWidth = 1.2;
  g.setLineDash([3, 3]);
  g.beginPath();
  g.moveTo(lx0, ay);
  g.lineTo(lx1, ay);
  g.stroke();
  g.setLineDash([]);
  for (const x of [lx0, lxm, lx1]) {
    g.beginPath();
    g.moveTo(x, ay - 3);
    g.lineTo(x, ay + 3);
    g.stroke();
  }
  drawText(g, 'l₁', (lx0 + lxm) / 2, ay + 9, { size: 11, weight: 700, color: ink, font: FONT_NUM });
  drawText(g, 'l₂', (lxm + lx1) / 2, ay + 9, { size: 11, weight: 700, color: ink, font: FONT_NUM });
  // 结论
  drawText(g, 'F₁l₁ = F₂l₂', 147, ly + 11, { size: 15, weight: 700, color: ink, font: FONT_NUM });
  // 图钉（上沿两角各一颗）
  for (const [x, y] of [[9, 9], [pw - 9, 9]]) {
    g.fillStyle = '#b3261e';
    g.beginPath();
    g.arc(x, y, 4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.arc(x - 1.2, y - 1.2, 1.3, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  return toTexture(c, { aniso: 8 });
}

export function buildBench(scene) {
  const g = new THREE.Group();
  g.name = 'bench';

  // 木桌面（顶面略低于胶垫）
  const wood = woodTextures();
  const table = mesh(
    roundedBoxGeometry(230, 6, 140, 0.9, 4),
    new THREE.MeshPhysicalMaterial({ map: wood.map, roughness: 0.5, clearcoat: 0.32, clearcoatRoughness: 0.42 }),
    { pos: [0, -3.22, 0], cast: false },
  );
  g.add(table);

  // 刻度胶垫（顶面 y = 0）
  const mat = mesh(
    slabGeometry(BENCH.w, BENCH.d, 0.22, { r: 1.6, fillet: 0.06 }),
    new THREE.MeshStandardMaterial({ map: matTexture({ w: BENCH.w, d: BENCH.d }), roughness: 0.84, metalness: 0 }),
    { pos: [0, -0.22, 0], cast: false },
  );
  g.add(mat);

  // 背景墙
  const wall = mesh(new THREE.PlaneGeometry(560, 280), new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.95 }), { pos: [0, 78, -74], cast: false });
  g.add(wall);

  // ── 灯光 ──
  const key = new THREE.DirectionalLight(0xfff0dc, 2.5);
  key.position.set(-48, 100, 58);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const sc = key.shadow.camera;
  sc.left = -80;
  sc.right = 80;
  sc.top = 62;
  sc.bottom = -62;
  sc.near = 30;
  sc.far = 260;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.05;
  g.add(key, key.target);

  const fill = new THREE.DirectionalLight(0xb9d0ff, 0.55);
  fill.position.set(70, 45, -30);
  g.add(fill);

  const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2b1d10, 0.3);
  g.add(hemi);

  scene.add(g);
  g.userData.key = key;
  return g;
}
