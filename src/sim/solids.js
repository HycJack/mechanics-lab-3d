// 木块、钩码、接触面、弹簧测力计的共用常量（纯数据，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-25-mechanics-lab-stage2-design.md 第 3.2 节
// 内部用 SI 单位（kg、m、m²、N/m、N、N·s/m）。三个内核共用同一份实例，所以全部冻结：谁也不许改。

export const BLOCK = Object.freeze({ mass: 0.100, len: 0.08, wid: 0.05, thick: 0.03 });        // kg、m；木块 8 × 5 × 3 cm
export const AREA = Object.freeze({ flat: 0.0040, side: 0.0024 });                             // m²；flat = len × wid（平放），side = len × thick（侧放）
export const WEIGHT_MASS = 0.050;                                                               // kg
export const SURFACES = Object.freeze({
  wood: Object.freeze({ label: '木板', mu: 0.30 }),
  cotton: Object.freeze({ label: '棉布', mu: 0.45 }),
  towel: Object.freeze({ label: '毛巾', mu: 0.60 }),
});
export const MU_STATIC_RATIO = 1.25;
export const SCALE = Object.freeze({ K: 100, L0: 0.12, FMax: 5, C: 2.5 });                    // N/m、m、N、N·s/m
