// 共享 PBR 材质库（按需创建并缓存）
// 约定：需要逐实例动态改动的材质（发光、透明度等）请自行 .clone()，不要直接改缓存里的共享材质。
import * as THREE from 'three';
import { knurlBump, brushedMap, threadBump, clothBump } from './textures.js';

const cache = new Map();
const memo = (k, f) => {
  let v = cache.get(k);
  if (!v) {
    v = f();
    cache.set(k, v);
  }
  return v;
};
const std = (o) => new THREE.MeshStandardMaterial(o);
const phys = (o) => new THREE.MeshPhysicalMaterial(o);

/** 常用塑料颜色（接线柱帽、插头、导线等） */
export const COLORS = {
  red: 0xc8201f,
  black: 0x151517,
  blue: 0x1f56b0,
  green: 0x1e8a4a,
  yellow: 0xe6b21c,
  white: 0xecebe6,
  orange: 0xe2731c,
  brass: 0xd0aa55,
};

export const M = {
  // ── 金属 ──
  brass: () => memo('brass', () => std({ color: 0xd0aa55, metalness: 1, roughness: 0.3 })),
  brassThread: () => memo('brassThread', () => std({ color: 0xc49c48, metalness: 1, roughness: 0.4, bumpMap: threadBump({ n: 12 }), bumpScale: 1.4 })),
  brassKnurl: () => memo('brassKnurl', () => std({ color: 0xcfab58, metalness: 1, roughness: 0.36, bumpMap: knurlBump({ n: 26 }), bumpScale: 1.6 })),
  steel: () => memo('steel', () => std({ color: 0xc6c8cc, metalness: 1, roughness: 0.27 })),
  steelBrushed: () => memo('steelBrushed', () => std({ color: 0xbfc2c7, metalness: 1, roughness: 0.42, bumpMap: brushedMap({ seed: 9 }), bumpScale: 0.5 })),
  chrome: () => memo('chrome', () => std({ color: 0xe9eaec, metalness: 1, roughness: 0.07 })),
  aluminum: () => memo('aluminum', () => std({ color: 0xd4d6da, metalness: 1, roughness: 0.42 })),
  copper: () => memo('copper', () => std({ color: 0xd7875a, metalness: 1, roughness: 0.3 })),
  /** 镀锡铜线：元件引脚、焊点 */
  tin: () => memo('tin', () => std({ color: 0xdcdde0, metalness: 1, roughness: 0.34 })),
  /** 发黑/烤漆金属 */
  blackMetal: () => memo('blackMetal', () => std({ color: 0x242528, metalness: 0.85, roughness: 0.48 })),

  // ── 塑料 / 绝缘材料 ──
  /** 电木（黑亮胶木底座） */
  bakelite: () => memo('bakelite', () => phys({ color: 0x131315, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.28 })),
  /** 通用注塑塑料 */
  plastic: (color = 0x1a1a1c, o = {}) =>
    memo(`plastic:${color}:${o.roughness ?? ''}:${o.clearcoat ?? ''}`, () =>
      phys({ color, roughness: o.roughness ?? 0.42, clearcoat: o.clearcoat ?? 0.25, clearcoatRoughness: 0.35 })),
  /** 滚花塑料旋钮（接线柱帽、旋钮） */
  knobPlastic: (color = 0x151517) =>
    memo(`knob:${color}`, () => phys({ color, roughness: 0.5, clearcoat: 0.15, clearcoatRoughness: 0.5, bumpMap: knurlBump({ n: 30 }), bumpScale: 1.3 })),
  rubber: () => memo('rubber', () => std({ color: 0x0d0d0e, roughness: 0.92 })),
  /** 陶瓷（电阻骨架、变阻器瓷筒） */
  ceramic: () => memo('ceramic', () => phys({ color: 0xe9e3d5, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.3 })),
  /** PVC 导线绝缘皮 / 插头护套 */
  pvc: (color = 0xc8201f) => memo(`pvc:${color}`, () => phys({ color, roughness: 0.5, clearcoat: 0.18, clearcoatRoughness: 0.55 })),

  // ── 透明件 ──
  /** 清玻璃（灯泡壳、电表表蒙） */
  glass: () =>
    memo('glass', () =>
      phys({
        color: 0xffffff, metalness: 0, roughness: 0.03, transmission: 1, thickness: 0.12, ior: 1.5,
        attenuationColor: new THREE.Color(0xeef8ff), attenuationDistance: 12, envMapIntensity: 1.3,
      })),
  /** 有色环氧树脂（LED 封装） */
  epoxy: (color = 0xff2a1a) =>
    memo(`epoxy:${color}`, () =>
      phys({
        color, metalness: 0, roughness: 0.06, transmission: 0.92, thickness: 0.45, ior: 1.52,
        attenuationColor: new THREE.Color(color), attenuationDistance: 0.9, envMapIntensity: 1.2,
      })),

  /** 铸铁（支架底座）：深灰、粗糙 */
  castIron: () => memo('castIron', () => std({ color: 0x2b2d31, metalness: 0.35, roughness: 0.78 })),
  /** 原木（杠杆尺、木块） */
  wood: (color = 0xd2a868, o = {}) => memo(`wood:${color}:${o.roughness ?? ''}`, () => std({ color, roughness: o.roughness ?? 0.62, metalness: 0 })),
  /** 棉布 / 毛巾 */
  cloth: (color = 0xd8d2c4) => memo(`cloth:${color}`, () => std({ color, roughness: 0.95, metalness: 0, bumpMap: clothBump(), bumpScale: 0.6 })),
  /** 纸（坐标纸、纸带） */
  paper: (color = 0xf4f1e8) => memo(`paper:${color}`, () => std({ color, roughness: 0.9, metalness: 0, side: THREE.DoubleSide })),
  /** 水 */
  water: () =>
    memo('water', () =>
      phys({
        color: 0xffffff, metalness: 0, roughness: 0.04, transmission: 0.95, thickness: 1.2, ior: 1.33,
        attenuationColor: new THREE.Color(0xbfe3f2), attenuationDistance: 14, envMapIntensity: 1.2,
      })),

  // ── 动态材质（不缓存，每次新建） ──
  /** 自发光材质：color 颜色，intensity 强度（>1 会触发辉光） */
  emissive: (color = 0xffffff, intensity = 0) => std({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: 0.4 }),
};

/** 给材质打上"独占"标记，销毁对象时一并释放（及其贴图） */
export function own(material) {
  material.userData.own = true;
  return material;
}
