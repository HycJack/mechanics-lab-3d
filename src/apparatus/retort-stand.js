// 铁架台：铸铁底座 26 × 16 cm + 60 cm 钢立柱 + 十字夹与横杆（默认两根）。
// 原点在底座底面中心（y = 0 为桌面）。立柱立在底座左端，横杆朝 +x 伸出、位于立柱前方。
// 第 0 根（arm-a，下层、较短）给测力计 A 挂物块用，第 1 根（arm-b，上层、较长）给测力计 B 称小桶用：
// 测力计 A 要随物块下放 6 cm，测力计 B（连同小桶）只能挂在它上方，所以两根横杆按"下 A 上 B"排布。
// userData：
//   armPoint(i) → 世界坐标（THREE.Vector3）：第 i 根横杆末端的挂点 —— 弹簧测力计的拉环挂在横杆末端细段上时，拉环圆心所在的位置。
//                  测力计绕 Z 轴转 π（挂钩朝下），原点（挂钩挂点）放在 armPoint(i) − (0, 12 + 伸长量, 0)。
//                  横杆沿 +x 伸出：拉环要套在横杆上，环面须垂直于横杆（把 scale.userData.ring.rotation.y 设为 π/2），否则环的两侧钢丝会穿过横杆。
//                  本组只平移、不旋转、不缩放；i 不是已有的横杆时返回 null。
//   setArmHeight(i, y)：把第 i 根横杆连同十字夹沿立杆上下移动，使挂点高度为 y（cm，相对底座底面）。
//                  只改位置，可以每帧调用；夹在立杆可夹范围内，两根横杆的十字夹至少隔开一段。
import * as THREE from 'three';
import { mesh, slabGeometry, cylGeometry, latheGeometry, roundedBoxGeometry, screw, labelPanel } from '../core/kit.js';
import { M } from '../core/materials.js';

export const RETORT = {
  base: { w: 26, d: 16, h: 2.0, foot: 0.3 },     // 底座：长 × 宽 × 厚，橡胶脚垫高
  baseTop: 2.3,                                  // 底座顶面高度
  pillar: { x: -10.8, z: 0, r: 0.7, length: 60 }, // 立柱：轴线位置、半径、长度
  bar: { r: 0.45, tipR: 0.3, z: 1.15 },          // 横杆：半径、末端挂点段半径、轴线在立柱轴线前方的距离
  ring: { R: 0.5, r: 0.08 },                     // 弹簧测力计拉环的环心半径与钢丝半径（见 spring-scale.js）
  armX: [7.2, 21.7],                             // 两根横杆的挂点到立柱轴线的距离（cm）：溢水杯（外半径 5.2）坐在底座上、杯轴在挂点正下方；小桶放在杯嘴下方时，测力计 B 挂在它斜上方
  armY: [35, 39.5],                              // 两根横杆挂点的默认高度（cm）：35 = 物块（铝圆柱）刚碰到坐在底座上的溢水杯液面
};

const BASE = RETORT.base;
const BASE_TOP = RETORT.baseTop;
const { pillar: PILLAR, bar: BAR, ring: RING } = RETORT;
const PILLAR_TOP = BASE_TOP + PILLAR.length;
const HANG_HALF = 1.2;                              // 横杆末端细段的半长：细段两头是轴肩和挡圈，拉环滑不出去
const ARM_DROP = RING.R - RING.r - BAR.tipR;        // 挂点（拉环圆心）在横杆轴线下方 0.12 cm：拉环内侧上沿搁在细段顶面上
const CLAMP = { w: 3.0, h: 3.2, gap: 3.6, min: BASE_TOP + 2.4, max: PILLAR_TOP - 2.1 };   // 十字夹宽、高；两根十字夹的最小间距；挂点高度的下限与上限
const ARM_NAMES = ['arm-a', 'arm-b'];

/** 滚花手拧螺钉：螺杆 + 滚花头，沿 +Y 伸出（y = 0 是夹体表面） */
function thumbscrew() {
  const g = new THREE.Group();
  g.add(mesh(cylGeometry(0.16, 0.6, 16), M.steel(), { name: 'stem' }));
  g.add(mesh(latheGeometry([[0.0001, 0.5], [0.6, 0.5], [0.64, 0.55], [0.64, 1.05], [0.56, 1.12], [0.0001, 1.12]], 32), M.brassKnurl(), { name: 'head' }));
  return g;
}

/** 十字夹：夹住立柱与横杆的黑色金属块，前后各一颗手拧螺钉（前面的夹横杆，后面的夹立柱）。原点在立柱轴线上、横杆轴线的高度。 */
function buildBosshead() {
  const g = new THREE.Group();
  g.name = 'bosshead';
  const z0 = -1.35;                // 后表面
  const z1 = BAR.z + 0.9;          // 前表面：横杆孔在立柱孔前方
  g.add(mesh(roundedBoxGeometry(CLAMP.w, CLAMP.h, z1 - z0, 0.14), M.blackMetal(), { pos: [0, 0, (z0 + z1) / 2], name: 'body' }));
  const front = thumbscrew();
  front.name = 'screw-arm';
  front.position.set(0, 0, z1 - 0.02);
  front.rotation.x = Math.PI / 2;
  const back = thumbscrew();
  back.name = 'screw-pillar';
  back.position.set(0, 0, z0 + 0.02);
  back.rotation.x = -Math.PI / 2;
  g.add(front, back);
  return g;
}

/** 横杆：钢杆朝 +x 伸出，末端车细一段挂拉环，再加一个挡圈。原点在立柱轴线上，杆身沿 +x。 */
function buildBar(hangX) {
  const bar = new THREE.Group();
  bar.name = 'bar';
  const rear = -2.6;                              // 后端：伸出十字夹背面
  const shoulder = hangX - HANG_HALF - 0.25;      // 细段前的轴肩
  const tip = hangX + HANG_HALF;                  // 细段末端，挡圈从这里开始
  const main = [[0.0001, 0], [BAR.r - 0.07, 0], [BAR.r, 0.07], [BAR.r, shoulder - rear], [BAR.tipR, shoulder - rear + 0.25]];
  bar.add(mesh(latheGeometry(main, 32).rotateZ(-Math.PI / 2), M.steelBrushed(), { pos: [rear, 0, 0], name: 'bar-main' }));
  bar.add(mesh(cylGeometry(BAR.tipR, tip - shoulder, 24).rotateZ(-Math.PI / 2), M.steel(), { pos: [shoulder, 0, 0], name: 'bar-tip' }));
  bar.add(mesh(latheGeometry([[BAR.tipR, 0], [0.5, 0.08], [0.5, 0.32], [0.42, 0.4], [0.0001, 0.4]], 32).rotateZ(-Math.PI / 2), M.steel(), { pos: [tip, 0, 0], name: 'bar-cap' }));
  return bar;
}

export function buildRetortStand({ arms = 2 } = {}) {
  const g = new THREE.Group();
  g.name = 'retort-stand';
  const count = Number.isInteger(arms) ? Math.min(RETORT.armX.length, Math.max(0, arms)) : RETORT.armX.length;

  // 底座：圆角铸铁板 + 橡胶脚垫 + 四角螺钉 + 正面铭牌
  g.add(mesh(slabGeometry(BASE.w, BASE.d, BASE.h, { r: 1.4, fillet: 0.3 }), M.castIron(), { pos: [0, BASE.foot, 0], name: 'base' }));
  for (const [x, z] of [[-11.6, -6.6], [11.6, -6.6], [-11.6, 6.6], [11.6, 6.6]]) {
    g.add(mesh(cylGeometry(0.8, BASE.foot + 0.02, 24), M.rubber(), { pos: [x, 0, z] }));
  }
  for (const [x, z] of [[-10.2, -5.2], [10.2, -5.2], [-10.2, 5.2], [10.2, 5.2]]) {
    const s = screw({ r: 0.3, h: 0.11 });
    s.position.set(x, BASE_TOP - 0.01, z);
    s.rotation.y = x * 1.3 + z * 0.7;
    g.add(s);
  }
  const plate = labelPanel([{ text: '铁架台', size: 1.0 * 150, weight: 700 }], { w: 5.6, h: 1.4, bg: '#d9dbdf', fg: '#15171a', border: '#7f8287', radius: 0.1, roughness: 0.45 });
  plate.position.set(0, BASE.foot + 0.85, BASE.d / 2 + 0.006);
  g.add(plate);
  for (const x of [-2.45, 2.45]) {
    g.add(mesh(new THREE.SphereGeometry(0.08, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), M.steel(), { pos: [x, BASE.foot + 0.85, BASE.d / 2 + 0.006], cast: false }));
  }

  // 立柱：法兰 + 钢柱（顶端倒角）
  g.add(mesh(latheGeometry([[1.9, 0], [1.9, 0.24], [1.82, 0.32], [1.4, 0.32], [0.95, 0.8], [PILLAR.r + 0.02, 0.9]], 48), M.castIron(), { pos: [PILLAR.x, BASE_TOP, PILLAR.z], name: 'flange' }));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const s = screw({ r: 0.16, h: 0.07 });
    s.position.set(PILLAR.x + Math.cos(a) * 1.6, BASE_TOP + 0.31, PILLAR.z + Math.sin(a) * 1.6);
    g.add(s);
  }
  g.add(mesh(latheGeometry([[PILLAR.r, 0], [PILLAR.r, PILLAR.length - 0.1], [PILLAR.r - 0.1, PILLAR.length], [0.0001, PILLAR.length]], 48), M.steelBrushed(), { pos: [PILLAR.x, BASE_TOP, PILLAR.z], name: 'pillar' }));

  // 横杆：整组（十字夹 + 横杆）只沿立杆上下移动
  const heights = RETORT.armY.slice(0, count);     // 各横杆挂点的高度（cm，相对底座底面）
  const armGroups = [];
  for (let i = 0; i < count; i++) {
    const arm = new THREE.Group();
    arm.name = ARM_NAMES[i];
    const bar = buildBar(RETORT.armX[i]);
    bar.position.z = BAR.z;
    arm.add(buildBosshead(), bar);
    arm.position.set(PILLAR.x, heights[i] + ARM_DROP, PILLAR.z);
    g.add(arm);
    armGroups.push(arm);
  }

  g.userData.armPoint = (i) => {
    if (!Number.isInteger(i) || i < 0 || i >= count) return null;
    return new THREE.Vector3(g.position.x + PILLAR.x + RETORT.armX[i], g.position.y + heights[i], g.position.z + PILLAR.z + BAR.z);
  };
  g.userData.setArmHeight = (i, y) => {
    if (!Number.isInteger(i) || i < 0 || i >= count || !Number.isFinite(y)) return;
    const lo = i > 0 ? heights[i - 1] + CLAMP.gap : CLAMP.min;
    const hi = i < count - 1 ? heights[i + 1] - CLAMP.gap : CLAMP.max;
    heights[i] = Math.min(hi, Math.max(lo, y));
    armGroups[i].position.y = heights[i] + ARM_DROP;
  };
  return g;
}
