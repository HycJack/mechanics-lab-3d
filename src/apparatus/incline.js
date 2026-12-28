// 斜面：100 cm 木板（底端铰接）+ 可调支架（顶在板底 60 cm 处）+ 竖直刻度尺（0–35 cm，零在桌面）。
// 原点是铰链：板底端中线、底面（y = 0 是桌面）。板平放时沿 +X，绕 Z 轴转 θ = asin(h / length)，板端底面随之升到 h。
// setHeight 只改板的角度、支架的位置与伸出长度、刻度尺的位置，不重建几何体，可以每帧调用。
// userData：setHeight(h)（cm，夹在 10–30）、setSurface('wood' | 'cotton' | 'towel')、
//           pointAt(x, y, out?)（板上离铰链 x cm、离板面 y cm 的点 → 世界坐标；本组只平移）、angle（θ，弧度）、height、top、surface、length、
//           board（转动的木板，热点用）、hook（支架顶上的挂钩，热点用）、support、ruler。
import * as THREE from 'three';
import { mesh, cylGeometry, latheGeometry, roundedBoxGeometry, discGeometry, slabGeometry, tubeGeometry, screw } from '../core/kit.js';
import { M } from '../core/materials.js';
import { makeCanvas, toTexture, drawText, addNoise, rng, FONT_NUM } from '../core/textures.js';
import { buildBoard } from './board.js';

export const INCLINE = {
  length: 100,     // 板长（cm）
  width: 12,       // 板宽
  thick: 1.2,      // 板厚
  minH: 10,        // 斜面高度下限（cm）
  maxH: 30,        // 斜面高度上限
  cradleX: 60,     // 支架顶在板底的位置（沿板，离铰链）。支架、刻度尺都按默认板长 100 cm 设计：改 length 要一起改 cradleX 与 rulerGap
  rulerMax: 35,    // 竖直刻度尺量程（cm）
  rulerGap: 2,     // 刻度尺中线在板端之外的距离（cm）：刻度边离板端 0.7
};

const BAR_R = 0.45;                 // 托杆半径：托杆顶与板底相切，板底在 cradleX 处正好搁在托杆上
const TUBE_Y0 = 1.5;                // 支架外筒下端
const TUBE_TOP = 4.2;               // 支架外筒上端
const ROD_Y0 = 1.7;                 // 支架内杆下端（藏在外筒里）
const PIN = { x: 0.2, y: 0.5, r: 0.12 };   // 销轴在耳板上的位置：比棉布 / 毛巾包住板边的下沿低，销轴不穿铺垫
const RULER = { w: 2.6, t: 0.3, top: 1.4 };   // 刻度尺板宽、板厚、量程之上多出的一截（写单位）

/** 圆角多边形轮廓：每个顶点 [x, y, 圆角半径] */
function roundedShape(pts) {
  const n = pts.length;
  const shape = new THREE.Shape();
  for (let i = 0; i < n; i++) {
    const [x, y, r = 0] = pts[i];
    const p = pts[(i + n - 1) % n];
    const q = pts[(i + 1) % n];
    const d1 = Math.hypot(p[0] - x, p[1] - y);
    const d2 = Math.hypot(q[0] - x, q[1] - y);
    const t = Math.min(r, d1 / 2, d2 / 2);
    const a = [x + ((p[0] - x) / d1) * t, y + ((p[1] - y) / d1) * t];
    const b = [x + ((q[0] - x) / d2) * t, y + ((q[1] - y) / d2) * t];
    if (i === 0) shape.moveTo(a[0], a[1]);
    else shape.lineTo(a[0], a[1]);
    if (t > 0) shape.quadraticCurveTo(x, y, b[0], b[1]);
  }
  shape.closePath();
  return shape;
}

/** 倒角拉伸：轮廓沿 +Z 拉伸成厚 thick 的板（z ∈ [0, thick]），四边倒角 */
function chamferedPlate(shape, thick, { bevel = 0.05, curveSegments = 8 } = {}) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thick - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments,
  });
  geo.translate(0, 0, bevel);
  return geo;
}

/** 板面刻度贴花（透明底）：0 在铰链端，厘米刻度，刻度线贴着靠观察者（+z）的一条边，数字在线的内侧（与杠杆尺同一套画法） */
function boardScaleTexture({ length, strip, ppm = 30 }) {
  const W = Math.round(length * ppm);
  const H = Math.round(strip * ppm);
  const [c, g] = makeCanvas(W, H);
  const ink = '#1d140a';
  g.fillStyle = ink;
  g.fillRect(0, H - 2, W, 2);                                        // 沿边的基线
  for (let cm = 0; cm <= length; cm++) {
    const major = cm % 5 === 0;
    const len = Math.round((major ? 0.75 : 0.45) * ppm);
    g.fillRect(Math.round(cm * ppm) - (major ? 2 : 1), H - len, major ? 5 : 3, len);
  }
  for (let cm = 0; cm <= length; cm += 5) {
    const x = Math.round(cm * ppm);
    const dx = cm === 0 ? 0.5 * ppm : cm === length ? -0.5 * ppm : 0;   // 两端的数字往里收，免得被板端切掉
    drawText(g, String(cm), x + dx, H - Math.round(1.2 * ppm), { size: Math.round(0.62 * ppm), weight: 700, color: ink, font: FONT_NUM });
  }
  drawText(g, 'cm', W - Math.round(0.55 * ppm), H - Math.round(1.8 * ppm), { size: Math.round(0.34 * ppm), weight: 700, color: ink, font: FONT_NUM });
  return toTexture(c, { aniso: 16 });
}

/** 竖直刻度尺贴图：0 在下沿（桌面），刻度线贴着左沿（靠板端的一侧），数字在右 */
function rulerScaleTexture({ max, w, ppm = 40, bg = '#d7b074', fg = '#2b1d0e', seed = 23 }) {
  const W = Math.round(w * ppm);
  const H = Math.round((max + RULER.top) * ppm);
  const [c, g] = makeCanvas(W, H);
  const r = rng(seed);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {                                     // 木纹
    const x0 = r() * W;
    g.strokeStyle = r() < 0.6 ? `rgba(96,58,20,${0.05 + r() * 0.1})` : `rgba(255,236,196,${0.05 + r() * 0.08})`;
    g.lineWidth = 0.6 + r() * 1.6;
    g.beginPath();
    g.moveTo(x0, 0);
    g.bezierCurveTo(x0 + (r() - 0.5) * 6, H * 0.3, x0 + (r() - 0.5) * 6, H * 0.7, x0 + (r() - 0.5) * 4, H);
    g.stroke();
  }
  g.fillStyle = fg;
  for (let mm = 0; mm <= max * 10; mm++) {
    const major = mm % 10 === 0;
    const mid = mm % 5 === 0;
    g.fillRect(0, Math.round(H - (mm / 10) * ppm) - (major ? 2 : 1), Math.round((major ? 0.8 : mid ? 0.55 : 0.35) * ppm), major ? 4 : 2);
  }
  for (let cm = 0; cm <= max; cm++) {
    const five = cm % 5 === 0;
    drawText(g, String(cm), Math.round(1.55 * ppm), H - cm * ppm, { size: Math.round((five ? 0.6 : 0.42) * ppm), weight: five ? 700 : 600, color: fg, font: FONT_NUM });
  }
  drawText(g, 'cm', Math.round(1.55 * ppm), Math.round(0.55 * ppm), { size: Math.round(0.5 * ppm), weight: 700, color: fg, font: FONT_NUM });
  addNoise(g, W, H, 4, seed + 1);
  return toTexture(c, { aniso: 16 });
}

/**
 * 底座 + 铰链座：U 形铸铁底板（中间让出板端转动的位置）+ 两块耳板 + 销轴。
 * 板绕底端底棱（原点）转动，销轴在板端的长圆孔里滑动（孔在板内，看不见）；销轴比板面低，棉布 / 毛巾包住板边的下沿在它上面。
 */
function buildHinge(width) {
  const g = new THREE.Group();
  g.name = 'hinge';
  const bayZ = width / 2 + 0.35;        // 耳板内侧面：让开毛巾铺垫包住板边的 0.3
  const outerZ = bayZ + 2.65;
  const plateH = 0.3;
  const earT = 0.35;
  const earR = 1.0;

  // 底板：后条 + 两条前伸的侧臂，俯视是 U 形（板端落在缺口里，底棱贴着桌面）
  const outline = roundedShape([
    [-4.6, -outerZ, 0.7], [3.4, -outerZ, 0.7], [3.4, -bayZ, 0.3], [-0.55, -bayZ, 0.3],
    [-0.55, bayZ, 0.3], [3.4, bayZ, 0.3], [3.4, outerZ, 0.7], [-4.6, outerZ, 0.7],
  ]);
  // rotateX(−90°) 把拉伸方向 +Z 映到 +Y、轮廓的 y 映到 −z（轮廓左右对称），板底正好落在 y = 0
  g.add(mesh(chamferedPlate(outline, plateH).rotateX(-Math.PI / 2), M.castIron(), { name: 'hinge-plate' }));

  // 耳板：半圆顶，销轴孔在半圆的圆心
  const ear = new THREE.Shape();
  ear.moveTo(PIN.x - earR, plateH - 0.02);
  ear.lineTo(PIN.x + earR, plateH - 0.02);
  ear.lineTo(PIN.x + earR, PIN.y);
  ear.absarc(PIN.x, PIN.y, earR, 0, Math.PI, false);
  ear.closePath();
  const earGeo = chamferedPlate(ear, earT, { curveSegments: 16 });
  g.add(mesh(earGeo, M.castIron(), { pos: [0, 0, bayZ], name: 'hinge-ear-near' }));
  g.add(mesh(earGeo, M.castIron(), { pos: [0, 0, -bayZ - earT], name: 'hinge-ear-far' }));

  // 销轴 + 两端的铆头
  g.add(mesh(new THREE.CylinderGeometry(PIN.r, PIN.r, 2 * (bayZ + earT + 0.02), 20).rotateX(Math.PI / 2), M.steel(), { pos: [PIN.x, PIN.y, 0], name: 'hinge-pin' }));
  const headGeo = latheGeometry([[0.17, 0], [0.17, 0.04], [0.12, 0.1], [0.0001, 0.13]], 20);
  for (const s of [1, -1]) {
    g.add(mesh(headGeo, M.steel(), { pos: [PIN.x, PIN.y, s * (bayZ + earT - 0.01)], rot: [(s * Math.PI) / 2, 0, 0], name: 'pin-head' }));
  }

  // 四角螺钉
  for (const [x, z] of [[2.3, 1], [2.3, -1], [-3.0, 1], [-3.0, -1]]) {
    const s = screw({ r: 0.22, h: 0.09 });
    s.position.set(x, plateH - 0.01, z * (bayZ + 1.35));
    s.rotation.y = x * 1.3 + z * 0.7;
    g.add(s);
  }
  return g;
}

export function buildIncline({ length = INCLINE.length, width = INCLINE.width, thick = INCLINE.thick, height = 20, surface = 'wood' } = {}) {
  const g = new THREE.Group();
  g.name = 'incline';
  const half = width / 2;

  // ── 木板：整组绕铰链（原点）转动；板面刻度印在一条薄木尺上，薄木尺贴着靠观察者的一条边，铺了棉布 / 毛巾就垫在铺垫上（刻度不被盖住） ──
  const tilt = new THREE.Group();
  tilt.name = 'incline-board';
  const board = buildBoard({ length, width, thick, surface });
  const strip = 2.0;
  const STRIP_T = 0.16;                   // 薄木尺的厚度
  const scaleMat = new THREE.MeshStandardMaterial({
    map: boardScaleTexture({ length, strip }), transparent: true, depthWrite: false, roughness: 0.62,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  scaleMat.userData.own = true;
  const stripMat = M.wood(0xefe0bb).clone();   // 浅色薄木尺
  stripMat.userData.own = true;
  const rulerStrip = mesh(roundedBoxGeometry(length, STRIP_T, strip, 0.04), stripMat, { name: 'board-scale' });
  const boardScale = new THREE.Mesh(new THREE.PlaneGeometry(length, strip).rotateX(-Math.PI / 2), scaleMat);
  boardScale.position.y = STRIP_T / 2 + 0.004;   // 平面绕 X 转 −90° 后，画布的上沿朝 −z（板心）、下沿朝 +z（板边）
  boardScale.receiveShadow = true;
  rulerStrip.add(boardScale);
  rulerStrip.position.set(length / 2, thick + STRIP_T / 2, half - 0.1 - strip / 2);
  board.add(rulerStrip);
  tilt.add(board);
  g.add(tilt);

  // ── 底座 + 铰链座 ──
  g.add(buildHinge(width));

  // ── 支架：铸铁圆底座 + 外筒 + 锁紧环 + 伸缩内杆 + 托杆和一对挂钩 ──
  const support = new THREE.Group();
  support.name = 'support';
  support.add(mesh(discGeometry(4, 0.8, { fillet: 0.22 }), M.castIron(), { name: 'support-foot' }));
  support.add(mesh(latheGeometry([[1.5, 0.78], [1.5, 0.9], [1.1, 1.05], [0.8, 1.5], [0.7, 1.6], [0.62, 1.62]], 48), M.castIron(), { name: 'support-neck' }));
  support.add(mesh(cylGeometry(0.62, TUBE_TOP - TUBE_Y0, 40), M.steelBrushed(), { pos: [0, TUBE_Y0, 0], name: 'support-tube' }));
  support.add(mesh(latheGeometry([[0.62, 0], [0.98, 0.06], [0.98, 0.5], [0.62, 0.56]], 48), M.brassKnurl(), { pos: [0, TUBE_TOP - 0.45, 0], name: 'support-collar' }));
  const rod = mesh(cylGeometry(0.4, 1, 32), M.steel(), { pos: [0, ROD_Y0, 0], name: 'support-rod' });   // 单位长度，按伸出量缩放
  support.add(rod);

  const head = new THREE.Group();
  head.name = 'support-hook';
  const prongZ = half + 0.65;              // 挂钩立杆：板边在 half，毛巾铺垫包到 half + 0.3，立杆内沿在 half + 0.43
  const barLen = prongZ + 0.22;
  head.add(mesh(latheGeometry([[0.0001, -barLen], [BAR_R - 0.1, -barLen], [BAR_R, -barLen + 0.1], [BAR_R, barLen - 0.1], [BAR_R - 0.1, barLen], [0.0001, barLen]], 32).rotateX(Math.PI / 2), M.steel(), { name: 'cradle-bar' }));
  const prongs = [];
  const tips = [];
  for (const s of [1, -1]) {
    const prong = mesh(cylGeometry(0.22, 1, 20), M.steel(), { pos: [0, 0, s * prongZ], name: 'hook-post' });   // 单位长度，按板厚缩放
    const tip = new THREE.Group();
    const pts = [[0, 0, s * prongZ], [0, 0.22, s * prongZ], [0, 0.4, s * (prongZ - 0.12)], [0, 0.5, s * (prongZ - 0.38)], [0, 0.5, s * (prongZ - 0.75)], [0, 0.5, s * (half - 0.45)]];
    tip.add(mesh(tubeGeometry(pts, 0.22, { segments: 40, radial: 12 }), M.steel(), { name: 'hook-bend' }));
    tip.add(mesh(new THREE.SphereGeometry(0.22, 14, 10), M.steel(), { pos: pts[pts.length - 1], name: 'hook-tip' }));
    head.add(prong, tip);
    prongs.push(prong);
    tips.push(tip);
  }
  support.add(head);
  g.add(support);

  // ── 竖直刻度尺：刻度面与板的近侧边几乎共面（z = half + 0.35），板端的高度可以直接对着刻度读 ──
  const ruler = new THREE.Group();
  ruler.name = 'ruler';
  const bladeH = INCLINE.rulerMax + RULER.top;
  ruler.add(mesh(roundedBoxGeometry(RULER.w, bladeH, RULER.t, 0.06), M.wood(0xd7b074), { pos: [0, bladeH / 2, 0], name: 'ruler-blade' }));
  const rulerMat = new THREE.MeshStandardMaterial({
    map: rulerScaleTexture({ max: INCLINE.rulerMax, w: RULER.w }), roughness: 0.62,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  rulerMat.userData.own = true;
  const rulerScale = new THREE.Mesh(new THREE.PlaneGeometry(RULER.w, bladeH), rulerMat);
  rulerScale.position.set(0, bladeH / 2, RULER.t / 2 + 0.004);
  rulerScale.receiveShadow = true;
  rulerScale.name = 'ruler-scale';
  ruler.add(rulerScale);
  ruler.add(mesh(slabGeometry(4.4, 3.4, 1.0, { r: 0.5, fillet: 0.15 }), M.castIron(), { pos: [0.2, 0, -1.6], name: 'ruler-foot' }));   // 底座在尺板后面，不挡 0 刻度
  for (const x of [-0.9, 1.3]) {
    const s = screw({ r: 0.2, h: 0.08 });
    s.position.set(x, 0.99, -1.8);
    s.rotation.y = x * 1.3;
    ruler.add(s);
  }
  ruler.position.z = half + 0.2;
  g.add(ruler);

  // ── 状态与接口 ──
  g.userData.length = length;
  g.userData.board = tilt;
  g.userData.support = support;
  g.userData.hook = head;
  g.userData.ruler = ruler;

  /** 按当前角度 / 板面高度摆放会动的零件（只改位置、旋转、缩放） */
  const place = () => {
    const th = g.userData.angle;
    const c = Math.cos(th);
    const s = Math.sin(th);
    tilt.rotation.z = th;
    // 支架：托杆顶在板底 cradleX 处与板底相切 —— 板底的外法线是 (sinθ, −cosθ)，托杆圆心在切点沿它往外 BAR_R
    const px = INCLINE.cradleX * c;
    const py = INCLINE.cradleX * s;
    support.position.x = px + BAR_R * s;
    head.position.y = py - BAR_R * c;
    rod.scale.y = head.position.y - ROD_Y0;
    // 挂钩：从托杆两端立起，弯过板边扣在板面上方；立杆长度 = 板面高（板厚 + 铺垫）加托杆半径，再除以 cosθ
    const prongLen = (g.userData.top + BAR_R) / c;
    for (let i = 0; i < prongs.length; i++) {
      prongs[i].scale.y = prongLen;
      tips[i].position.y = prongLen;
    }
    rulerStrip.position.y = g.userData.top + STRIP_T / 2;     // 薄木尺垫在当前板面上（铺了棉布 / 毛巾也在铺垫上面）
    ruler.position.x = length * c + INCLINE.rulerGap;
  };

  g.userData.setHeight = (h) => {
    const v = Number(h);
    if (!Number.isFinite(v)) return;
    const hh = Math.min(INCLINE.maxH, Math.max(INCLINE.minH, v));
    g.userData.height = hh;
    g.userData.angle = Math.asin(Math.min(1, hh / length));
    place();
  };

  g.userData.setSurface = (key) => {
    board.userData.setSurface(key);
    g.userData.surface = board.userData.surface;
    g.userData.top = board.userData.top;
    place();
  };

  /** 板上离铰链 x cm、离板面 y cm 的点 → 世界坐标（含当前倾角与本组的位置；本组只平移、不旋转；板面按当前铺垫算） */
  g.userData.pointAt = (x, y = 0, out = new THREE.Vector3()) => {
    const c = Math.cos(g.userData.angle);
    const s = Math.sin(g.userData.angle);
    const up = g.userData.top + y;
    return out.set(g.position.x + x * c - up * s, g.position.y + x * s + up * c, g.position.z);
  };

  g.userData.angle = 0;      // setSurface 会调 place()，先给一个合法的角度和板面高度
  g.userData.top = thick;
  g.userData.setSurface(surface);      // 先定板面（top），再定高度
  g.userData.setHeight(height);
  return g;
}
