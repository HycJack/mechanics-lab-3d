// 长木板：80 × 12 × 1.2 cm 榉木板，板面可铺棉布或毛巾。
// 原点在木板左端中线、底面：板身占 x ∈ [0, length]、y ∈ [0, thick]、z ∈ [−width/2, width/2]。
// userData：setSurface('wood' | 'cotton' | 'towel')、top（上表面高度，含铺垫）、surface（当前接触面）。
import * as THREE from 'three';
import { mesh, roundedBoxGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';
import { makeCanvas, toTexture, rng, addNoise, clothBump } from '../core/textures.js';

const COLOR = 0xcda56f;   // 榉木
const gray = (v) => `rgb(${Math.round(v)},${Math.round(v)},${Math.round(v)})`;

/** 铺垫：thick 厚度、drop 四边包下去的深度、round 棱角半径、tile 织纹一个循环的边长（cm） */
const PADS = {
  cotton: { color: 0xbfc9d4, thick: 0.15, drop: 0.45, round: 0.05, tile: 1.2, weave: () => plainWeave({ n: 8 }), bumpN: 8, bumpScale: 0.5 },
  towel: { color: 0xefe6d2, thick: 0.3, drop: 0.6, round: 0.1, tile: 2.4, weave: () => terryTexture({ n: 6 }), bumpN: 6, bumpScale: 0.9 },
};

/** 榉木纹：细直纹 + 短小的髓线斑（沿 u 方向），与材质颜色相乘 */
function beechTexture({ w = 2048, h = 320, seed = 41 } = {}) {
  const [c, g] = makeCanvas(w, h);
  const r = rng(seed);
  g.fillStyle = '#f1f1f1';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) {                       // 宽窄不一的色带
    g.fillStyle = r() < 0.5 ? `rgba(120, 74, 34, ${0.03 + r() * 0.05})` : `rgba(255, 255, 255, ${0.25 + r() * 0.3})`;
    g.fillRect(0, r() * h, w, 12 + r() * 50);
  }
  for (let i = 0; i < 120; i++) {                     // 细木纹
    const y0 = r() * h;
    const amp = 0.6 + r() * 2.4;
    const f = 0.002 + r() * 0.006;
    const p = r() * 6.28;
    g.beginPath();
    for (let x = 0; x <= w; x += 32) {
      const y = y0 + Math.sin(x * f + p) * amp;
      if (x) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.strokeStyle = `rgba(112, 66, 28, ${0.05 + r() * 0.13})`;
    g.lineWidth = 0.8 + r() * 2.2;
    g.stroke();
  }
  for (let i = 0; i < 700; i++) {                     // 髓线斑
    g.fillStyle = `rgba(96, 54, 22, ${0.1 + r() * 0.16})`;
    g.fillRect(r() * w, r() * h, 5 + r() * 14, 1 + r() * 1.2);
  }
  addNoise(g, w, h, 5, seed + 1);
  return toTexture(c, { aniso: 16 });
}

/** 平纹织纹：经纬线一上一下（沿 u、v 两个方向都能平铺） */
function plainWeave({ size = 128, n = 8, seed = 3 } = {}) {
  const [c, g] = makeCanvas(size, size);
  const r = rng(seed);
  const w = size / n;
  const gap = w * 0.14;
  g.fillStyle = '#9a9a9a';
  g.fillRect(0, 0, size, size);
  const thread = (x, y, vertical, top) => {
    const lo = top ? 200 : 156;
    const hi = top ? 252 - r() * 10 : 204;
    const gr = vertical ? g.createLinearGradient(x + gap, 0, x + w - gap, 0) : g.createLinearGradient(0, y + gap, 0, y + w - gap);
    gr.addColorStop(0, gray(lo));
    gr.addColorStop(0.5, gray(hi));
    gr.addColorStop(1, gray(lo));
    g.fillStyle = gr;
    if (vertical) g.fillRect(x + gap, y, w - 2 * gap, w);
    else g.fillRect(x, y + gap, w, w - 2 * gap);
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const over = (i + j) % 2 === 0;        // 这一格横线压在上面
      thread(i * w, j * w, !over, !over);    // 先画压在下面的
      thread(i * w, j * w, over, over);
    }
  }
  return toTexture(c, { repeat: [1, 1], aniso: 8 });
}

/** 毛巾的毛圈：两层错开的小圆圈（沿 u、v 两个方向都能平铺；n 必须是偶数，奇偶排的错位才能接上） */
function terryTexture({ size = 128, n = 6, seed = 5 } = {}) {
  const [c, g] = makeCanvas(size, size);
  const r = rng(seed);
  const w = size / n;
  g.fillStyle = '#b4b4b4';
  g.fillRect(0, 0, size, size);
  // [下层, 上层]：下层又大又暗，垫在空隙里；上层又小又亮，盖在上面
  for (const [ox, oy, k, lo, hi] of [[0.25, 0.5, 0.5, 176, 206], [0.75, 0, 0.4, 222, 252]]) {
    const cells = [];
    for (let j = 0; j < n; j++) {
      cells.push([]);
      for (let i = 0; i < n; i++) cells[j].push({ dx: (r() - 0.5) * 0.2, dy: (r() - 0.5) * 0.2, rad: w * k * (0.88 + r() * 0.22), v: lo + r() * (hi - lo) });
    }
    // 多画一圈（i = −1、n 与 j = n）：用同一组参数，跨出画布的半个毛圈才能和另一侧接上
    for (let j = 0; j <= n; j++) {
      for (let i = -1; i <= n; i++) {
        const cell = cells[j % n][(i + n) % n];
        const cx = (i + (j % 2 ? 1 - ox : ox) + cell.dx) * w;
        const cy = (j + oy + cell.dy) * w;
        const gr = g.createRadialGradient(cx - cell.rad * 0.3, cy - cell.rad * 0.3, cell.rad * 0.1, cx, cy, cell.rad);
        gr.addColorStop(0, gray(cell.v));
        gr.addColorStop(1, gray(cell.v - 46));
        g.fillStyle = gr;
        g.beginPath();
        g.arc(cx, cy, cell.rad, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  addNoise(g, size, size, 8, seed + 1);
  return toTexture(c, { repeat: [1, 1], aniso: 8 });
}

/** 铺垫：盖在板面上的一层薄板，四边比木板宽出自身的厚度并向下包住一段侧边 */
function buildPad(key, length, width, thick) {
  const p = PADS[key];
  const mat = M.cloth(p.color).clone();      // 逐实例：加织纹贴图（共享的 M.cloth 不能改）
  const rep = [(length + 2 * p.thick) / p.tile, (width + 2 * p.thick) / p.tile];
  mat.map = p.weave();
  mat.map.repeat.set(rep[0], rep[1]);
  mat.bumpMap = clothBump({ n: p.bumpN });
  mat.bumpMap.repeat.set(rep[0], rep[1]);
  mat.bumpScale = p.bumpScale;
  mat.userData.own = true;
  const h = p.thick + p.drop;
  return mesh(roundedBoxGeometry(length + 2 * p.thick, h, width + 2 * p.thick, p.round), mat, { pos: [length / 2, thick - p.drop + h / 2, 0], name: `pad-${key}` });
}

export function buildBoard({ length = 80, width = 12, thick = 1.2, surface = 'wood' } = {}) {
  const g = new THREE.Group();
  g.name = 'board';

  const mat = M.wood(COLOR, { roughness: 0.55 }).clone();   // 逐实例：加木纹贴图（共享的 M.wood 不能改）
  mat.map = beechTexture();
  mat.userData.own = true;
  g.add(mesh(roundedBoxGeometry(length, thick, width, 0.08), mat, { pos: [length / 2, thick / 2, 0], name: 'body' }));

  const pads = {};
  for (const key of Object.keys(PADS)) {
    pads[key] = buildPad(key, length, width, thick);
    pads[key].visible = false;
    g.add(pads[key]);
  }

  g.userData.setSurface = (key) => {
    if (key !== 'wood' && key !== 'cotton' && key !== 'towel') return;
    for (const k of Object.keys(pads)) pads[k].visible = k === key;
    g.userData.surface = key;
    g.userData.top = thick + (key === 'wood' ? 0 : PADS[key].thick);
  };
  g.userData.setSurface(['wood', 'cotton', 'towel'].includes(surface) ? surface : 'wood');   // 非法取值按木板处理（否则 top 是 undefined）
  return g;
}
