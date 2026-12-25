// 通用零件工具箱：几何体、底座、标签、螺钉
// 单位：厘米（1 = 1 cm）。Y 轴向上，元件局部坐标原点 = 底面中心（y = 0 为桌面）。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { M } from './materials.js';
import { labelTexture } from './textures.js';

// ───────────────────────────── 基础几何 ─────────────────────────────

/** 圆角矩形轮廓（俯视）。返回 [{x, z, nx, nz}]，nx/nz 为外法线 */
export function roundedRectOutline(w, d, r = 0.3, n = 8) {
  const hw = w / 2;
  const hd = d / 2;
  r = Math.max(0.001, Math.min(r, hw, hd));
  const corners = [
    [hw - r, -(hd - r), -Math.PI / 2],
    [hw - r, hd - r, 0],
    [-(hw - r), hd - r, Math.PI / 2],
    [-(hw - r), -(hd - r), Math.PI],
  ];
  const pts = [];
  for (const [cx, cz, a0] of corners) {
    for (let j = 0; j <= n; j++) {
      const a = a0 + ((j / n) * Math.PI) / 2;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      pts.push({ x: cx + r * nx, z: cz + r * nz, nx, nz });
    }
  }
  return pts;
}

/** 圆形轮廓 */
export function circleOutline(r, n = 48) {
  const pts = [];
  for (let j = 0; j < n; j++) {
    const a = (j / n) * Math.PI * 2;
    pts.push({ x: r * Math.cos(a), z: r * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) });
  }
  return pts;
}

/**
 * 带顶部圆角的棱柱体（底面 y = 0，顶面 y = h，顶面与侧面之间有半径 fillet 的圆角）。
 * 法线解析计算：大平面保持绝对平整，圆角处平滑过渡 —— 底座、面板、圆盘都用它。
 * @param {Array<{x:number,z:number,nx:number,nz:number}>} outline
 */
export function prismGeometry(outline, h, { fillet = 0.08, filletSegments = 4, cap = true } = {}) {
  const n = outline.length;
  const rings = [{ inset: 0, y: 0, nh: 1, ny: 0 }];
  if (fillet > 0) {
    // 圆角环从"侧壁顶"排到"顶面边"：k = 0 时贴着侧壁（inset 0、法线水平），k = filletSegments 时收到顶面（inset = fillet、法线朝上）。
    // 这样侧壁是直的、圆角条与侧壁同向朝外、顶面正好接在圆角内沿上
    for (let k = 0; k <= filletSegments; k++) {
      const th = ((1 - k / filletSegments) * Math.PI) / 2;
      rings.push({ inset: fillet * (1 - Math.sin(th)), y: h - fillet + fillet * Math.cos(th), nh: Math.sin(th), ny: Math.cos(th) });
    }
  } else {
    rings.push({ inset: 0, y: h, nh: 0, ny: 1 });
  }
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  let per = 0;
  const cum = [0];
  for (let i = 0; i < n; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % n];
    per += Math.hypot(b.x - a.x, b.z - a.z);
    cum.push(per);
  }
  for (const ring of rings) {
    for (let i = 0; i <= n; i++) {
      const p = outline[i % n];
      pos.push(p.x - p.nx * ring.inset, ring.y, p.z - p.nz * ring.inset);
      nor.push(p.nx * ring.nh, ring.ny, p.nz * ring.nh);
      uv.push(cum[i] / per, ring.y / h);
    }
  }
  const W = n + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const l0 = r * W + i;
      const l1 = l0 + 1;
      const u0 = l0 + W;
      const u1 = u0 + 1;
      idx.push(l0, u0, l1, l1, u0, u1);
    }
  }
  if (cap) {
    const top = rings[rings.length - 1];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of outline) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const p = outline[i];
      const x = p.x - p.nx * top.inset;
      const z = p.z - p.nz * top.inset;
      pos.push(x, h, z);
      nor.push(0, 1, 0);
      uv.push((x - minX) / (maxX - minX), 1 - (z - minZ) / (maxZ - minZ));
    }
    const c = pos.length / 3;
    pos.push((minX + maxX) / 2, h, (minZ + maxZ) / 2);
    nor.push(0, 1, 0);
    uv.push(0.5, 0.5);
    for (let i = 0; i < n; i++) idx.push(c, base + ((i + 1) % n), base + i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** 圆角矩形板（底面 y = 0）。r = 平面圆角半径，fillet = 顶边圆角半径 */
export function slabGeometry(w, d, h, { r = 0.35, fillet = 0.08, filletSegments = 4, n = 8 } = {}) {
  return prismGeometry(roundedRectOutline(w, d, Math.max(r, fillet + 0.01), n), h, { fillet, filletSegments });
}

/** 圆盘（底面 y = 0） */
export function discGeometry(r, h, { fillet = 0.08, filletSegments = 4, n = 48 } = {}) {
  return prismGeometry(circleOutline(r, n), h, { fillet, filletSegments });
}

/** 圆柱（底面 y = 0）。radial = 6 即六角螺母 */
export function cylGeometry(r, h, radial = 32, { rTop = r, open = false } = {}) {
  const g = new THREE.CylinderGeometry(rTop, r, h, radial, 1, open);
  g.translate(0, h / 2, 0);
  return g;
}

/** 车削体：profile = [[半径, 高度], ...]，自下而上排列 */
export function latheGeometry(profile, segments = 48) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), segments);
}

/** 全棱圆角盒（中心在原点） */
export function roundedBoxGeometry(w, h, d, r = 0.1, segments = 3) {
  return new RoundedBoxGeometry(w, h, d, segments, Math.min(r, w / 2, h / 2, d / 2));
}

/**
 * 沿折线的圆管（引线、弹簧等）
 * @param {Array<[number,number,number]>} points
 */
export function tubeGeometry(points, r = 0.04, { segments = 48, radial = 10, tension = 0.5, closed = false } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), closed, 'catmullrom', tension);
  return new THREE.TubeGeometry(curve, segments, r, radial, closed);
}

// ───────────────────────────── 网格辅助 ─────────────────────────────

/**
 * 建网格
 * @param {THREE.BufferGeometry} geo @param {THREE.Material} mat
 * @param {{pos?:number[], rot?:number[], scale?:number[]|number, name?:string, cast?:boolean, receive?:boolean}} o
 */
export function mesh(geo, mat, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  if (o.pos) m.position.set(o.pos[0], o.pos[1], o.pos[2]);
  if (o.rot) m.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
  if (o.scale !== undefined) Array.isArray(o.scale) ? m.scale.set(o.scale[0], o.scale[1], o.scale[2]) : m.scale.setScalar(o.scale);
  if (o.name) m.name = o.name;
  m.castShadow = o.cast ?? true;
  m.receiveShadow = o.receive ?? true;
  return m;
}

/** 把若干零件装进一个组并返回 */
export function group(...children) {
  const g = new THREE.Group();
  for (const c of children) if (c) g.add(c);
  return g;
}

/** 统一设置阴影：透明/透射材质不投影（userData.noShadow = true 可强制关闭） */
export function shadowize(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    const seeThrough = m && (m.transparent || m.transmission > 0);
    o.castShadow = !seeThrough && !o.userData.noShadow;
    o.receiveShadow = !seeThrough;
  });
  return root;
}

/** 释放一棵对象树的几何体与"独占"材质（共享材质不释放） */
export function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (!m.userData?.own) continue;
      for (const k of ['map', 'emissiveMap', 'bumpMap', 'roughnessMap', 'normalMap']) m[k]?.dispose?.();
      m.dispose();
    }
  });
}

// ───────────────────────────── 标签 / 铭牌 ─────────────────────────────

/**
 * 贴在水平面上的标签（文字朝向 +Z 一侧，即朝向观察者）
 * @param {Array|object} lines 传给 labelTexture 的 lines 数组，或 {text}
 */
export function labelPlate(lines, { w = 2.6, h = 0.9, px = 150, bg = '#f1eee4', fg = '#15171a', border = null, radius = 0.12, roughness = 0.55, ...rest } = {}) {
  const ls = Array.isArray(lines) ? lines : [{ text: String(lines), size: 0.62 * px, weight: 700 }];
  const tex = labelTexture({ lines: ls, w: Math.round(w * px), h: Math.round(h * px), bg, fg, border, radius: Math.round(radius * px), ...rest });
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.userData.own = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  m.castShadow = false;
  return m;
}

/**
 * 竖直面板上的标签（法线朝 +Z）
 */
export function labelPanel(lines, { w = 2.6, h = 0.9, px = 150, bg = null, fg = '#e9e6dc', radius = 0, roughness = 0.6, transparent = true, ...rest } = {}) {
  const ls = Array.isArray(lines) ? lines : [{ text: String(lines), size: 0.62 * px, weight: 600 }];
  const tex = labelTexture({ lines: ls, w: Math.round(w * px), h: Math.round(h * px), bg, fg, radius: Math.round(radius * px), ...rest });
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness, metalness: 0, transparent, alphaTest: transparent ? 0.02 : 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.userData.own = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.receiveShadow = true;
  m.castShadow = false;
  return m;
}

// ───────────────────────────── 螺钉 ─────────────────────────────

/** 十字盘头螺钉（底面 y = 0） */
export function screw({ r = 0.16, h = 0.08, mat = null } = {}) {
  const g = new THREE.Group();
  const head = mesh(latheGeometry([[r, 0], [r, h * 0.45], [r * 0.8, h * 0.85], [r * 0.4, h], [0, h]], 20), mat || M.steel());
  g.add(head);
  const slotMat = M.blackMetal();
  g.add(mesh(new THREE.BoxGeometry(r * 1.5, 0.012, r * 0.26), slotMat, { pos: [0, h + 0.002, 0], cast: false }));
  g.add(mesh(new THREE.BoxGeometry(r * 0.26, 0.012, r * 1.5), slotMat, { pos: [0, h + 0.002, 0], cast: false }));
  return g;
}

// ───────────────────────────── 底座 ─────────────────────────────

/**
 * 实验模块底座：带橡胶脚垫的圆角板，可选四角螺钉与顶面铭牌
 * @param {{w:number, d:number, h?:number, r?:number, fillet?:number, color?:string|number, feet?:boolean, screws?:boolean, label?:Array|object|null, labelOpts?:object}} o
 * @returns {THREE.Group} userData.top = 底座顶面高度
 */
export function basePlate({ w, d, h = 1.0, r = 0.45, fillet = 0.1, color = 'bakelite', feet = true, screws = false, label = null, labelOpts = {} }) {
  const g = new THREE.Group();
  const footH = feet ? 0.12 : 0;
  const mat = typeof color === 'string' && M[color] ? M[color]() : M.plastic(color);
  g.add(mesh(slabGeometry(w, d, h, { r, fillet }), mat, { pos: [0, footH, 0], name: 'base' }));
  if (feet) {
    const fx = w / 2 - 0.75;
    const fz = d / 2 - 0.75;
    for (const [x, z] of [[-fx, -fz], [fx, -fz], [-fx, fz], [fx, fz]]) {
      g.add(mesh(cylGeometry(0.34, 0.14, 20), M.rubber(), { pos: [x, 0, z] }));
    }
  }
  if (screws) {
    const sx = w / 2 - 0.5;
    const sz = d / 2 - 0.5;
    for (const [x, z] of [[-sx, -sz], [sx, -sz], [-sx, sz], [sx, sz]]) {
      const s = screw({ r: 0.15, h: 0.06 });
      s.position.set(x, footH + h - 0.01, z);
      s.rotation.y = x * 1.3 + z * 0.7;
      g.add(s);
    }
  }
  const top = footH + h;
  if (label) {
    const lp = labelPlate(label, { w: 2.6, h: 0.85, ...labelOpts });
    lp.position.set(labelOpts.x ?? 0, top + 0.004, labelOpts.z ?? d / 2 - 0.72);
    g.add(lp);
  }
  g.userData.top = top;
  return g;
}
