// 程序化贴图：全部用 Canvas 现场绘制，不依赖任何外部图片（离线可用）
import * as THREE from 'three';

export const FONT_CJK = '"Noto Sans SC","PingFang SC","Microsoft YaHei UI","Microsoft YaHei","Hiragino Sans GB","WenQuanYi Micro Hei",sans-serif';
export const FONT_NUM = '"Bahnschrift","DIN Alternate","Roboto Condensed","Arial Narrow",' + FONT_CJK;

/** 可复现的伪随机数（mulberry32） */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/**
 * Canvas → Texture
 * @param {HTMLCanvasElement} canvas
 * @param {{srgb?:boolean, repeat?:[number,number], aniso?:number}} opts
 */
export function toTexture(canvas, { srgb = true, repeat = null, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

/** 给画布叠加细颗粒噪点 */
export function addNoise(g, w, h, amount = 8, seed = 3) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const r = rng(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 2 * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

/** 画圆角矩形路径 */
export function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

/**
 * 通用文字绘制
 * @param {CanvasRenderingContext2D} g
 * @param {string} text
 * @param {number} x @param {number} y
 * @param {{size?:number, weight?:number|string, color?:string, align?:CanvasTextAlign, baseline?:CanvasTextBaseline, font?:string, spacing?:number}} o
 */
export function drawText(g, text, x, y, o = {}) {
  const { size = 32, weight = 500, color = '#111', align = 'center', baseline = 'middle', font = FONT_CJK, spacing = 0 } = o;
  g.save();
  g.font = `${weight} ${size}px ${font}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = baseline;
  if (spacing && 'letterSpacing' in g) g.letterSpacing = `${spacing}px`;
  g.fillText(text, x, y);
  g.restore();
}

// ───────────────────────────── 桌面木纹 ─────────────────────────────
export function woodTextures({ seed = 7, w = 2048, h = 1024 } = {}) {
  const [c, g] = makeCanvas(w, h);
  const r = rng(seed);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#b8844f');
  grad.addColorStop(0.5, '#c3905a');
  grad.addColorStop(1, '#b07c47');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  const planks = 6;
  const ph = h / planks;
  for (let i = 0; i < planks; i++) {
    const t = r();
    g.fillStyle = t < 0.5 ? `rgba(60,30,8,${0.05 + t * 0.16})` : `rgba(255,226,180,${(t - 0.5) * 0.2})`;
    g.fillRect(0, i * ph, w, ph);
  }
  // 木纹线
  for (let i = 0; i < 1100; i++) {
    const y0 = r() * h;
    const amp = 1.5 + r() * 9;
    const f1 = 0.0015 + r() * 0.004;
    const p1 = r() * 6.28;
    g.beginPath();
    for (let x = 0; x <= w; x += 24) {
      const y = y0 + Math.sin(x * f1 + p1) * amp + Math.sin(x * f1 * 2.9 + p1 * 1.7) * amp * 0.35;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    if (r() < 0.72) g.strokeStyle = `rgba(70,40,16,${0.025 + r() * 0.11})`;
    else g.strokeStyle = `rgba(236,200,152,${0.03 + r() * 0.08})`;
    g.lineWidth = 0.5 + r() * 2.4;
    g.stroke();
  }
  // 拼缝
  for (let i = 1; i < planks; i++) {
    g.fillStyle = 'rgba(40,22,8,0.55)';
    g.fillRect(0, i * ph - 1.5, w, 3);
    g.fillStyle = 'rgba(255,230,190,0.12)';
    g.fillRect(0, i * ph + 1.5, w, 2);
  }
  addNoise(g, w, h, 7, seed + 1);
  return { map: toTexture(c, { aniso: 16 }) };
}

// ───────────────────────────── 实验台胶垫（带厘米网格） ─────────────────────────────
export function matTexture({ w = 120, d = 80, ppm = 16, seed = 11 } = {}) {
  const W = Math.round(w * ppm);
  const H = Math.round(d * ppm);
  const [c, g] = makeCanvas(W, H);
  const r = rng(seed);
  g.fillStyle = '#16382f';
  g.fillRect(0, 0, W, H);
  // 轻微的明暗斑驳
  for (let i = 0; i < 260; i++) {
    const x = r() * W;
    const y = r() * H;
    const rad = 60 + r() * 260;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.5;
    gr.addColorStop(0, dark ? 'rgba(0,0,0,0.06)' : 'rgba(120,200,170,0.035)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // 网格
  for (let i = 0; i <= w; i++) {
    const major = i % 5 === 0;
    g.fillStyle = major ? 'rgba(190,235,215,0.2)' : 'rgba(190,235,215,0.06)';
    g.fillRect(Math.round(i * ppm) - (major ? 1 : 0), 0, major ? 2 : 1, H);
  }
  for (let j = 0; j <= d; j++) {
    const major = j % 5 === 0;
    g.fillStyle = major ? 'rgba(190,235,215,0.2)' : 'rgba(190,235,215,0.06)';
    g.fillRect(0, Math.round(j * ppm) - (major ? 1 : 0), W, major ? 2 : 1);
  }
  // 边框与刻度数字
  g.strokeStyle = 'rgba(205,240,222,0.36)';
  g.lineWidth = 3;
  g.strokeRect(ppm * 0.5, ppm * 0.5, W - ppm, H - ppm);
  for (let i = 5; i < w; i += 5) drawText(g, String(i), i * ppm, H - ppm * 0.26, { size: ppm * 0.62, color: 'rgba(205,240,222,0.6)', font: FONT_NUM });
  for (let j = 5; j < d; j += 5) drawText(g, String(j), ppm * 0.26, j * ppm, { size: ppm * 0.62, color: 'rgba(205,240,222,0.6)', font: FONT_NUM });
  drawText(g, '力学实验台  ·  120 × 80 cm  ·  每格 1 cm', W - ppm * 1.2, ppm * 1.15, { size: ppm * 0.72, color: 'rgba(205,240,222,0.5)', align: 'right', spacing: 2 });
  addNoise(g, W, H, 5, seed + 2);
  return toTexture(c, { aniso: 16 });
}

// ───────────────────────────── 滚花 / 拉丝 / 螺纹 ─────────────────────────────
/** 滚花凹凸贴图（灰度），n 条竖向棱 */
export function knurlBump({ size = 128, n = 20, diamond = false } = {}) {
  const [c, g] = makeCanvas(size, size);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, size, size);
  if (!diamond) {
    for (let i = 0; i < n; i++) {
      const x = (i / n) * size;
      const w = size / n;
      const gr = g.createLinearGradient(x, 0, x + w, 0);
      gr.addColorStop(0, '#202020');
      gr.addColorStop(0.5, '#f0f0f0');
      gr.addColorStop(1, '#202020');
      g.fillStyle = gr;
      g.fillRect(x, 0, w + 1, size);
    }
  } else {
    g.strokeStyle = '#f0f0f0';
    g.lineWidth = size / n / 2.2;
    for (let i = -n; i < n * 2; i++) {
      const o = (i / n) * size;
      g.beginPath();
      g.moveTo(o, 0);
      g.lineTo(o + size, size);
      g.stroke();
      g.beginPath();
      g.moveTo(o + size, 0);
      g.lineTo(o, size);
      g.stroke();
    }
  }
  return toTexture(c, { srgb: false, repeat: [1, 1], aniso: 4 });
}

/** 拉丝金属的粗糙度/凹凸贴图 */
export function brushedMap({ size = 256, seed = 5, vertical = false } = {}) {
  const [c, g] = makeCanvas(size, size);
  const r = rng(seed);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const v = Math.floor(90 + r() * 110);
    g.fillStyle = `rgba(${v},${v},${v},${0.18 + r() * 0.3})`;
    if (vertical) g.fillRect(Math.floor(r() * size), 0, 1, size);
    else g.fillRect(0, Math.floor(r() * size), size, 1);
  }
  return toTexture(c, { srgb: false, repeat: [1, 1], aniso: 4 });
}

/** 螺纹凹凸贴图：水平细条纹 */
export function threadBump({ size = 64, n = 10 } = {}) {
  const [c, g] = makeCanvas(size, size);
  for (let j = 0; j < n; j++) {
    const y = (j / n) * size;
    const h = size / n;
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, '#303030');
    gr.addColorStop(0.5, '#e8e8e8');
    gr.addColorStop(1, '#303030');
    g.fillStyle = gr;
    g.fillRect(0, y, size, h + 1);
  }
  return toTexture(c, { srgb: false, repeat: [1, 1], aniso: 4 });
}

// ───────────────────────────── 标签 / 铭牌 ─────────────────────────────
/**
 * 铭牌贴图
 * @param {{lines: Array<{text:string,size?:number,weight?:number,color?:string,font?:string,spacing?:number,gap?:number}>, w?:number, h?:number, bg?:string|null, fg?:string, border?:string|null, radius?:number, pad?:number, align?:'center'|'left'|'right'}} o
 */
export function labelTexture(o) {
  const { lines = [], w = 512, h = 256, bg = '#f1eee4', fg = '#15171a', border = null, radius = 28, pad = 30, align = 'center' } = o;
  const [c, g] = makeCanvas(w, h);
  if (bg) {
    g.fillStyle = bg;
    roundRect(g, 0, 0, w, h, radius);
    g.fill();
  }
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = Math.max(3, h * 0.025);
    roundRect(g, g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2, Math.max(2, radius - g.lineWidth));
    g.stroke();
  }
  const total = lines.reduce((s, l) => s + (l.size || 32) * 1.18 + (l.gap || 0), 0);
  let y = (h - total) / 2;
  for (const l of lines) {
    const size = l.size || 32;
    y += size * 0.59;
    const x = align === 'left' ? pad : align === 'right' ? w - pad : w / 2;
    drawText(g, l.text, x, y, { size, weight: l.weight || 600, color: l.color || fg, align, font: l.font || FONT_CJK, spacing: l.spacing || 0 });
    y += size * 0.59 + (l.gap || 0);
  }
  return toTexture(c);
}

/** 透明底文字贴图（印在面板/外壳上） */
export function textTexture(text, o = {}) {
  return labelTexture({ lines: [{ text, ...o.line }], bg: null, ...o, w: o.w || 512, h: o.h || 128 });
}

/** 径向渐变光斑（光晕 / 高亮用） */
export function glowTexture({ size = 128, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', mid = null } = {}) {
  const [c, g] = makeCanvas(size, size);
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner);
  if (mid) gr.addColorStop(0.35, mid);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return toTexture(c, { srgb: true, aniso: 1 });
}

/** 织物凹凸贴图：细密的经纬线 */
export function clothBump({ size = 128, n = 32 } = {}) {
  const [c, g] = makeCanvas(size, size);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, size, size);
  const w = size / n;
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? '#a8a8a8' : '#5c5c5c';
    g.fillRect(i * w, 0, w * 0.5, size);
    g.fillStyle = i % 2 ? '#5c5c5c' : '#a8a8a8';
    g.fillRect(0, i * w, size, w * 0.5);
  }
  return toTexture(c, { srgb: false, repeat: [1, 1], aniso: 4 });
}

/**
 * 刻度尺贴图：length × height 厘米。刻度自上沿向下画，数字在刻度下方；0 在中央，数字向两端增大。
 */
export function rulerTexture({ length = 60, height = 3, ppm = 44, tick = 1, label = 5, maxLabel = 30, bg = '#d7b074', fg = '#2b1d0e', wood = true, seed = 5 } = {}) {
  const W = Math.round(length * ppm);
  const H = Math.round(height * ppm);
  const [c, g] = makeCanvas(W, H);
  const r = rng(seed);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  if (wood) {
    for (let i = 0; i < 260; i++) {
      const y0 = r() * H;
      g.strokeStyle = r() < 0.6 ? `rgba(96,58,20,${0.04 + r() * 0.1})` : `rgba(255,236,196,${0.04 + r() * 0.08})`;
      g.lineWidth = 0.6 + r() * 1.8;
      g.beginPath();
      g.moveTo(0, y0);
      g.bezierCurveTo(W * 0.3, y0 + (r() - 0.5) * 6, W * 0.7, y0 + (r() - 0.5) * 6, W, y0 + (r() - 0.5) * 4);
      g.stroke();
    }
  }
  g.fillStyle = fg;
  const half = length / 2;
  for (let cm = -half; cm <= half + 1e-9; cm += tick) {
    const x = Math.round((cm + half) * ppm);
    const major = Math.abs(cm % label) < 1e-9;
    g.fillRect(x - (major ? 2 : 1), 0, major ? 4 : 2, Math.round((major ? 0.75 : 0.45) * ppm));
    if (major && Math.abs(cm) > 1e-9 && Math.abs(cm) <= maxLabel) {
      drawText(g, String(Math.abs(cm)), x, Math.round(1.35 * ppm), { size: Math.round(0.7 * ppm), weight: 700, color: fg, font: FONT_NUM });
    }
  }
  drawText(g, 'cm', W - Math.round(0.9 * ppm), Math.round(1.35 * ppm), { size: Math.round(0.55 * ppm), weight: 600, color: fg, font: FONT_NUM });
  addNoise(g, W, H, 4, seed + 1);
  return toTexture(c, { aniso: 16 });
}
