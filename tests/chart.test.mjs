import test from 'node:test';
import assert from 'node:assert/strict';
import { linearFit, niceStep, axisRange, drawChart } from '../src/core/chart.js';

test('linearFit：过原点拟合 y = kx', () => {
  const f = linearFit([{ x: 1, y: 2 }, { x: 2, y: 4 }, { x: 3, y: 6 }], { origin: true });
  assert.ok(Math.abs(f.k - 2) < 1e-12);
  assert.equal(f.b, 0);
  assert.ok(f.r2 > 0.999999);
});

test('linearFit：带截距拟合 y = kx + b', () => {
  const f = linearFit([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }]);
  assert.ok(Math.abs(f.k - 2) < 1e-12);
  assert.ok(Math.abs(f.b - 1) < 1e-12);
  assert.ok(f.r2 > 0.999999);
});

test('linearFit：点数不足或横坐标全相同 → null', () => {
  assert.equal(linearFit([{ x: 1, y: 1 }], { origin: true }), null);
  assert.equal(linearFit([], { origin: true }), null);
  assert.equal(linearFit([{ x: 1, y: 1 }, { x: 1, y: 2 }]), null);
});

test('linearFit：横坐标全相同但 n·sxx − sx² 不恰好为 0（28.52）→ 仍是 null', () => {
  // 浮点求和的舍入让 n·sxx − sx² 落在 1e-12 量级，按"是否恰好为 0"判会算出一个毫无意义的斜率
  const pts = [{ x: 28.52, y: 28.3 }, { x: 28.52, y: 28.6 }, { x: 28.52, y: 28.4 }];
  assert.equal(linearFit(pts), null);
  assert.equal(linearFit(pts, { origin: true }), null);
  // 横坐标确有变化时照常拟合
  assert.ok(linearFit([{ x: 28.52, y: 28.3 }, { x: 28.53, y: 28.6 }, { x: 28.51, y: 28.4 }]));
});

test('drawChart：拟合方程画在图框左上角、左对齐，不被自己的拟合线划掉', () => {
  const texts = [];
  const lines = [];
  const ctx = {
    font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'start', textBaseline: 'alphabetic',
    setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, stroke() {}, save() {}, restore() {},
    rect() {}, clip() {}, arc() {}, fill() {}, translate() {}, rotate() {},
    moveTo(x, y) { lines.push({ x, y, color: this.strokeStyle }); },
    lineTo(x, y) { lines.push({ x, y, color: this.strokeStyle }); },
    fillText(text, x, y) { texts.push({ text, x, y, align: this.textAlign, baseline: this.textBaseline, font: this.font, color: this.fillStyle }); },
  };
  const canvas = { width: 0, height: 0, parentElement: { clientWidth: 640 }, getContext: () => ctx };
  drawChart(canvas, { points: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }], fit: { k: 1, b: 0, r2: 1 }, origin: true, xLabel: 'x', yLabel: 'y' });
  const eq = texts.find((t) => t.text.includes('R²'));
  assert.ok(eq, '没有画出方程');
  assert.equal(eq.align, 'left');
  assert.equal(eq.baseline, 'top');
  assert.equal(eq.font, texts[0].font);                // 与刻度数字同一套字体
  assert.equal(eq.color, 'rgba(233,230,223,0.85)');    // 颜色不变
  // 图框：左边距 58、上边距 16；方程在图框内靠左上
  assert.ok(eq.x >= 58 && eq.x <= 58 + 16, `x = ${eq.x}`);
  assert.ok(eq.y >= 16 && eq.y <= 16 + 16, `y = ${eq.y}`);
  // 过原点的拟合线从左下走到右上：在方程所在的高度上，线远在方程右侧（方程自左向右约 150 px）
  const [p0, p1] = lines.filter((p) => p.color === '#48cfe0');
  const lineX = p0.x + ((p1.x - p0.x) * (eq.y - p0.y)) / (p1.y - p0.y);
  assert.ok(lineX > eq.x + 200, `方程 x = ${eq.x}，同高度处拟合线 x = ${lineX}`);
});

test('niceStep：步长取 1/2/5 × 10^n', () => {
  assert.equal(niceStep(10, 5), 2);
  assert.equal(niceStep(1, 5), 0.2);
  assert.equal(niceStep(100, 5), 20);
  assert.equal(niceStep(0.03, 5), 0.01);
});

test('axisRange：步长按显示出来的跨度取，origin 时从 0 起', () => {
  assert.deepEqual(axisRange([10, 15, 10], { origin: true }), { min: 0, max: 15, step: 5 });
  assert.deepEqual(axisRange([40, 42.5, 45], { origin: true }), { min: 0, max: 50, step: 10 });
  assert.deepEqual(axisRange([10, 10, 10], { origin: true }), { min: 0, max: 10, step: 2 });
  assert.deepEqual(axisRange([40, 42.5, 45]), { min: 40, max: 45, step: 1 });
  assert.deepEqual(axisRange([-5, 10], { origin: true }), { min: -5, max: 10, step: 5 });
  assert.deepEqual(axisRange([]), { min: 0, max: 1, step: 0.2 });
});
