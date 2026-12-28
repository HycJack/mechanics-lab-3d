// 溢水杯：玻璃杯（内径 10 cm、高 12 cm）+ 斜向下伸出的杯嘴（出水点在 8 cm 高、朝 +x），正面印 0–600 mL 刻度。
// 原点在杯底中心（杯底外表面，y = 0）；装满到杯嘴时液面在 y = 8。
// userData：
//   setLiquid(key)：'water' | 'brine' | 'alcohol'，换液体材质（非法取值按水处理）；liquid：当前液体。
//   surfaceY：液面高度（cm，相对杯底）。读出当前液面；写入则把液面移到该高度（夹在杯内；只改液柱高度，可以每帧调用）。
//            液面的世界高度 = 本组位置 y + surfaceY（本组只平移、不旋转、不缩放）。
//   spout：杯嘴出水点（杯嘴口内沿最低处）的世界坐标（THREE.Vector3，每次读取都按本组当前位置重新计算）。
// 玻璃器皿共用的玻璃材质、液体材质与刻度贴图也放在这里（小桶、量筒从这里引用，免得三处重复）。
import * as THREE from 'three';
import { mesh, latheGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';
import { makeCanvas, toTexture, FONT_NUM } from '../core/textures.js';

export const CAN = {
  innerR: 5,                       // 内半径（cm）
  wall: 0.2,                       // 壁厚
  height: 12,                      // 杯高
  floor: 0.3,                      // 杯底厚
  area: Math.PI * 25,              // 杯内底面积（cm²）：每 100 mL，液面升降 1.27 cm
  spoutY: 8,                       // 溢水口高度 = 满杯液面高度：管膛在内壁处的最低点
  spoutX: 10,                      // 杯嘴出水点到杯轴的距离
  spoutTilt: (20 * Math.PI) / 180, // 杯嘴轴线与水平面的夹角
  spoutR: { in: 0.5, out: 0.65 },  // 杯嘴内、外半径
};

/** 出水点高度（cm）：管膛在内壁处的最低点在满杯液面 spoutY 上，口沿最低点比它低 len·sinT（管子向下斜） */
export const SPOUT_OUT_Y = (() => {
  const T = CAN.spoutTilt, rIn = CAN.spoutR.in;
  const len = (CAN.spoutX + rIn * Math.sin(T) - CAN.innerR) / Math.cos(T);
  return CAN.spoutY - len * Math.sin(T);
})();

// ───────────────────────────── 液体 ─────────────────────────────

const LIQUIDS = {
  water: { color: 0x8fd0ee, opacity: 0.42, roughness: 0.04 },    // 水：浅蓝
  brine: { color: 0xdde7ea, opacity: 0.5, roughness: 0.3 },     // 盐水：加一点浑浊（0.64 时像牛奶）
  alcohol: { color: 0xb9c8ff, opacity: 0.26, roughness: 0.04 },  // 酒精：无色偏蓝
};
export const LIQUID_KEYS = Object.keys(LIQUIDS);

const liquidCache = new Map();
/**
 * 液体材质（按需创建并缓存，三种液体各一份，所有器皿共用）。
 * 三种都以共享的 M.water 为底。M.water 是透射材质，而透射物体只采样不透明物体、也不受 renderOrder 约束：
 * 装在透明玻璃里既排不出"先液体后玻璃"的层次，在深色背景前液面也几乎看不见，所以这里改成普通透明材质（不写深度）。
 */
export function liquidMaterial(key = 'water') {
  const k = LIQUID_KEYS.includes(key) ? key : 'water';
  if (!liquidCache.has(k)) {
    const m = M.water().clone();
    m.transmission = 0;
    m.transparent = true;
    m.depthWrite = false;
    m.side = THREE.DoubleSide;
    m.color.set(LIQUIDS[k].color);
    m.opacity = LIQUIDS[k].opacity;
    m.roughness = LIQUIDS[k].roughness;
    liquidCache.set(k, m);
  }
  return liquidCache.get(k);
}

// ───────────────────────────── 玻璃 ─────────────────────────────

/** 透明物体的绘制顺序：玻璃背面 → 液体 → 玻璃正面 → 刻度 */
export const GLASS_ORDER = { back: 0, liquid: 1, front: 2, scale: 3 };

let glass = null;
/**
 * 玻璃材质一对：back 画背对镜头的面，front 画正对镜头的面。两者都不写深度，液体夹在中间才画得出来。
 * 混合方式：漫反射按不透明度打折，反射（高光与环境倒影）原样叠加 —— 普通透明混合会把反射也乘上不透明度，
 * 玻璃要么发白像磨砂，要么反射弱得看不见；这样改，玻璃本体几乎不遮背景，轮廓靠反射和边缘的菲涅尔亮线显出来。
 */
export function glassMaterials() {
  if (!glass) {
    const make = (side) => {
      const m = new THREE.MeshPhysicalMaterial({
        color: 0xbfe0f0, metalness: 0, roughness: 0.05, ior: 1.5, transparent: true, opacity: 0.07, depthWrite: false, envMapIntensity: 1.4, side,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      });
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4( ( outgoingLight - totalSpecular ) * diffuseColor.a + totalSpecular, diffuseColor.a );');
      };
      return m;
    };
    glass = { back: make(THREE.BackSide), front: make(THREE.FrontSide) };
  }
  return glass;
}

/** 加一件玻璃零件：同一份几何体画两遍，背面先画、正面后画 */
export function addGlass(parent, geo, name) {
  const { back, front } = glassMaterials();
  const a = mesh(geo, back, { name: `${name}-back`, cast: false, receive: false });
  const b = mesh(geo, front, { name: `${name}-front`, cast: false, receive: false });
  a.renderOrder = GLASS_ORDER.back;
  b.renderOrder = GLASS_ORDER.front;
  parent.add(a, b);
  return [a, b];
}

// ───────────────────────────── 刻度 ─────────────────────────────

/**
 * 玻璃器皿上的刻度贴图（透明底，白色釉料加深色描边，深浅背景上都读得清）。
 * 画布下沿对应筒身高度 y0、画布高 height（cm）；零刻度在 zeroY，体积 v（mL）对应的高度是 v / area。
 * 每 step 一条刻度线，每 label 个单位标一个数字；size 是数字的字高（cm），刻度线长度随它一起放大。
 */
export function scaleTexture({ radius, half, y0, height, zeroY, area, max, step, label, size = 0.52, unit = 'mL', ppm = 60 }) {
  const W = Math.round(2 * half * radius * ppm);
  const H = Math.round(height * ppm);
  const [c, g] = makeCanvas(W, H);
  const ink = '#f4f7f9';
  const shade = 'rgba(6,14,22,0.55)';
  const x0 = Math.round(W * 0.08);
  const yOf = (v) => H - (zeroY - y0 + v / area) * ppm;
  const text = (str, x, y, size) => {
    g.font = `700 ${size}px ${FONT_NUM}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = Math.max(2, size * 0.16);
    g.strokeStyle = shade;
    g.strokeText(str, x, y);
    g.fillStyle = ink;
    g.fillText(str, x, y);
  };
  for (let i = 0; i * step <= max + 1e-9; i++) {
    const v = i * step;
    const major = (i * step) % label === 0;
    const y = Math.round(yOf(v));
    const len = Math.round((major ? 0.96 : 0.54) * size * ppm);
    const th = major ? 3 : 2;
    g.fillStyle = shade;
    g.fillRect(x0 - 1, y - th / 2 - 1, len + 2, th + 2);
    g.fillStyle = ink;
    g.fillRect(x0, y - th / 2, len, th);
    if (major) text(String(v), Math.round(W * 0.64), y, Math.round(size * ppm));
  }
  text(unit, Math.round(W * 0.64), Math.round(yOf(max) - 1.2 * size * ppm), Math.round(0.88 * size * ppm));
  return toTexture(c, { aniso: 16 });
}

/** 把刻度贴图印在玻璃外壁上：一张朝 +z 的圆柱面片，画在玻璃正面之后 */
export function addScale(parent, tex, { radius, half, y0, height }) {
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  mat.userData.own = true;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 24, 1, true, -half, 2 * half), mat);
  m.position.y = y0 + height / 2;
  m.name = 'scale';
  m.renderOrder = GLASS_ORDER.scale;
  m.castShadow = m.receiveShadow = false;
  parent.add(m);
  return m;
}

// ───────────────────────────── 液柱 ─────────────────────────────

/** 液柱：单位高度的圆柱，底面在 y = floor，按液面高度缩放（只改 scale.y 与可见性，不重建几何体） */
export function addLiquid(parent, radius, floor, name = 'liquid') {
  const geo = new THREE.CylinderGeometry(radius, radius, 1, 64);
  geo.translate(0, 0.5, 0);
  const m = mesh(geo, liquidMaterial('water'), { pos: [0, floor, 0], name, cast: false, receive: false });
  m.renderOrder = GLASS_ORDER.liquid;
  parent.add(m);
  return m;
}

export function setLiquidHeight(liquid, height) {
  liquid.scale.y = Math.max(height, 0.001);
  liquid.visible = height > 0.005;
}

// ───────────────────────────── 溢水杯 ─────────────────────────────

export function buildOverflowCan() {
  const g = new THREE.Group();
  g.name = 'overflow-can';
  const R = CAN.innerR;
  const RO = R + CAN.wall;
  const H = CAN.height;
  const F = CAN.floor;

  // 杯身：外壁 → 翻边 → 内壁 → 内底，一圈车削成形（有壁厚，口沿加厚）
  addGlass(g, latheGeometry([
    [0.0001, 0], [RO - 0.25, 0], [RO, 0.25],
    [RO, H - 0.35], [RO + 0.14, H - 0.2], [RO + 0.14, H - 0.04], [RO + 0.06, H],
    [R + 0.08, H], [R, H - 0.1],
    [R, F + 0.1], [R - 0.1, F], [0.0001, F],
  ], 72), 'body');

  // 杯嘴：空心玻璃管，从内壁斜向下伸出。管膛在内壁处的最低点就是溢水口（满杯液面 8 cm），
  // 口沿内壁的最低处是出水点 (spoutX, SPOUT_OUT_Y)，比溢水口低一截，水才顺着管子流出来
  const T = CAN.spoutTilt;
  const { in: rIn, out: rOut } = CAN.spoutR;
  const endX = CAN.spoutX + rIn * Math.sin(T);       // 口沿中心 x（让口沿最低点落在 spoutX）
  const len = (endX - R) / Math.cos(T);              // 杯嘴长度（从内壁算起）
  const startY = CAN.spoutY + rIn * Math.cos(T);     // 内端圆心：管膛最低点正好在满杯液面上
  const spout = latheGeometry([[rIn, 0], [rOut, 0], [rOut, len], [rIn, len], [rIn, 0]], 24).rotateZ(-(Math.PI / 2 + T));
  spout.translate(R, startY, 0);
  addGlass(g, spout, 'spout');

  // 液体：满杯时液面正好在出水点
  const liquid = addLiquid(g, R - 0.01, F);
  let level = CAN.spoutY;
  const setLevel = (y) => {
    if (!Number.isFinite(y)) return;
    level = Math.min(H - 0.4, Math.max(F, y));
    setLiquidHeight(liquid, level - F);
  };
  setLevel(level);

  // 刻度：0–600 mL，每 50 mL 一条线、每 100 mL 一个数字；600 mL 就在杯嘴出水点下方
  const scale = { radius: RO + 0.004, half: 0.42, y0: F - 0.15, height: 9.4 };
  addScale(g, scaleTexture({ ...scale, radius: RO, zeroY: F, area: CAN.area, max: 600, step: 50, label: 100, size: 0.8, ppm: 44 }), scale);

  g.userData.setLiquid = (key) => {
    liquid.material = liquidMaterial(key);
    g.userData.liquid = LIQUID_KEYS.includes(key) ? key : 'water';
  };
  g.userData.setLiquid('water');
  Object.defineProperty(g.userData, 'surfaceY', { enumerable: true, get: () => level, set: setLevel });
  Object.defineProperty(g.userData, 'spout', { enumerable: true, get: () => new THREE.Vector3(g.position.x + CAN.spoutX, g.position.y + SPOUT_OUT_Y, g.position.z) });   // 出水点（口沿最低处）的世界坐标
  return g;
}
