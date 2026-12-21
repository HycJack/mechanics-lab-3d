# 3D 力学实验室 第一期 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做出「3D 力学实验室」第一期：一个单文件网页应用，含首页、试验台外壳、数据/图像/结论、器材库，以及可完整使用的"探究杠杆的平衡条件"实验。

**Architecture:** 三层分离——`src/sim/` 物理内核（纯 JS，Node 可测）、`src/benches/` + `src/apparatus/` 表现层（Three.js 写实模型 + 热点）、`src/core/` 框架（舞台、运行时、热点交互、量具、存档、图表）。每个实验实现同一份契约，框架不改。

**Tech Stack:** Three.js r187（WebGL2）、esbuild 打成单文件 HTML、puppeteer-core + 本机 Chrome（软件渲染）做截图与端到端测试、Node 内置测试运行器做内核单测。

**Spec:** `docs/superpowers/specs/2026-12-21-mechanics-lab-design.md`（实现时两份一起读；本计划从规格出发，规格是准绳）

## Global Constraints

- 项目根目录：`C:\Users\huangyicao\Downloads\mechanics-lab-3d`。**不得修改** `C:\Users\huangyicao\Downloads\circuit-lab-3d` 的任何文件（只读取、拷贝）。
- 依赖：`three@^0.187.0`、`esbuild@^0.28.2`、`puppeteer-core@^26.1.0`；Node ≥ 20。不新增其它运行时依赖。
- 不引入任何外部资源（图片、字体、模型、网络请求）；贴图全部用 Canvas 现场绘制。
- 单位：3D 世界用厘米（X 向右、Y 向上、Z 朝向观察者，y = 0 为桌面）；内核用 SI（m、kg、s、N、rad），`ops` 里的长度以 cm 给出。
- 写实标准：倒角/圆角、螺钉、脚垫、材质区分、刻度清晰；颜色不过饱和；单个器材三角面 ≤ 8 万。
- 无头浏览器只用本机 Chrome（`C:\Program Files (x86)\Google\Chrome\Application\chrome.exe`，可用 `CHROME_PATH` 覆盖），启动参数 `--use-angle=swiftshader --enable-unsafe-swiftshader`；**一次只跑一个无头浏览器**。
- 每个任务结束提交 git；提交信息用中文，格式 `feat|fix|test|docs|chore: …`。
- 规格第 4 节的契约在第一期定稿后冻结：后续实验只加可选字段，不改已有签名。

## Review Focus

规格没有逐条测试、但最可能伤到使用者的五种情况：

1. **存档损坏或版本不符**（localStorage 被改坏、JSON 截断、字段类型不对）→ 页面不能崩，应当退回默认状态。测试落在 Task 3。
2. **触屏没有右键**（钩码减不掉）→ 面板步进器必须与 3D 热点等价；触屏点击也要能加钩码。测试落在 Task 6 与 Task 9。
3. **离开试验台再回来** → 旧的 3D 对象、热点、事件监听必须清干净，不能出现"点一下加两个钩码"或两套模型叠在一起。测试落在 Task 9。
4. **窗口很小或被缩放** → 右侧面板不能把 3D 画面完全盖住，浮标不能飞出窗口。测试落在 Task 9。
5. **暂停或慢放时拖拽** → 画面要立即响应（拖拽每帧同步），读数随之更新；暂停只停动力学。测试落在 Task 6。

## File Structure

| 文件 | 职责 |
| --- | --- |
| `src/core/stage.js` | 渲染器、相机、轨道控制、环境光照、辉光、缩略图（自电路实验室） |
| `src/core/bench.js` | 实验台：木桌、刻度胶垫、背景墙、灯光（自电路实验室） |
| `src/core/kit.js` | 几何体与零件工具（自电路实验室，去掉接线柱与引线） |
| `src/core/materials.js` | PBR 材质库（自电路实验室，新增铸铁、木、棉布、纸、水） |
| `src/core/textures.js` | Canvas 贴图（自电路实验室，新增刻度尺贴图） |
| `src/core/format.js` | 数值格式化（自电路实验室） |
| `src/core/instruments.js` | 量具模型：分度取整、确定性读数误差 |
| `src/core/runtime.js` | 试验台运行时：状态、固定步长、控件、记录、结论、存档 |
| `src/core/store.js` | 本机存档读写（localStorage，失败时内存回退） |
| `src/core/chart.js` | 线性拟合与 Canvas 图表 |
| `src/core/pointer.js` | 热点拾取、悬停提示、单击与拖拽 |
| `src/sim/lever.js` | 杠杆物理内核 |
| `src/apparatus/*.js` | 器材模型：支架、杠杆尺、钩码、弹簧测力计 |
| `src/benches/index.js` | 实验注册表（10 个，9 个占位） |
| `src/benches/lever.js` | 杠杆试验台：建模、热点、同步、浮标 |
| `src/benches/_probe.js` | 交互探针（验证 pointer.js；不打包成预览页） |
| `src/main.js` | 入口：首页/试验台路由、试验台会话、主循环 |
| `src/ui.js` | 界面：首页、顶栏、底栏、右侧面板、数据弹窗、浮标、提示 |
| `src/styles.css`、`src/index.template.html` | 样式与页面骨架 |
| `src/preview.js`、`src/preview.html` | 单个试验台预览页（截图与交互测试用） |
| `tests/*.test.mjs` | 内核与运行时的 Node 单测 |
| `tools/shot.mjs`、`tools/test-probe.mjs`、`tools/test-app.mjs`、`tools/run-tests.mjs` | 截图、交互探针测试、端到端测试、测试入口 |

---

### Task 1: 项目骨架与构建

**Files:**
- Create: `package.json`、`.gitignore`、`LICENSE`、`build.mjs`、`tools/run-tests.mjs`、`tools/shot.mjs`
- Create: `src/core/{stage.js,format.js,bench.js,kit.js,materials.js,textures.js}`（自电路实验室拷贝并改写）
- Create: `src/index.template.html`、`src/styles.css`、`src/main.js`（最小可用）
- Create: `src/benches/index.js`（空注册表）

**Interfaces:**
- Consumes: 无（第一个任务）。
- Produces:
  - `npm run build` → `dist/index.html`；`node build.mjs --preview-only --only <id>` → `dist/preview-<id>.html`（任务 4 起有预览页模板）。
  - `src/core/kit.js` 导出：`roundedRectOutline`、`circleOutline`、`prismGeometry`、`slabGeometry`、`discGeometry`、`cylGeometry(r, h, radial = 32, { rTop, open })`（底面 y = 0）、`latheGeometry(profile, segments)`（profile = `[[半径, 高度], …]`，自下而上）、`roundedBoxGeometry(w, h, d, r, segments)`、`tubeGeometry(points, r, { segments, radial, tension, closed })`、`mesh(geo, mat, { pos, rot, scale, name, cast, receive })`、`group(...children)`、`shadowize(root)`、`disposeTree(root)`、`labelPlate(lines, opts)`、`labelPanel(lines, opts)`、`screw({ r, h, mat })`、`basePlate({ w, d, h, r, fillet, color, feet, screws, label, labelOpts })`（返回组，`userData.top` 为顶面高度）。
  - `src/core/materials.js` 导出 `M`（含 `castIron()`、`wood(color?)`、`cloth(color?)`、`paper(color?)`、`water()`）与 `own(material)`。
  - `src/core/textures.js` 导出 `rulerTexture(opts)`、`makeCanvas`、`toTexture`、`drawText`、`labelTexture`、`rng`、`addNoise`、`FONT_CJK`、`FONT_NUM`。
  - `tools/shot.mjs`：`--bench <id>` 或 `--url <地址>`，其余参数见任务 4。

- [ ] **Step 1: 建目录并拷贝电路实验室的 core 文件**

```powershell
$src = 'C:\Users\huangyicao\Downloads\circuit-lab-3d'
$dst = 'C:\Users\huangyicao\Downloads\mechanics-lab-3d'
foreach ($d in 'src\core','src\sim','src\benches','src\apparatus','tools','tests') { New-Item -ItemType Directory -Force -Path "$dst\$d" | Out-Null }
Copy-Item "$src\src\core\stage.js","$src\src\core\format.js","$src\src\core\bench.js","$src\src\core\kit.js","$src\src\core\materials.js","$src\src\core\textures.js" "$dst\src\core\"
```

- [ ] **Step 2: 写 `package.json`、`.gitignore`、`LICENSE`**

`package.json`：

```json
{
  "name": "mechanics-lab-3d",
  "version": "0.1.0",
  "description": "3D 力学实验室（Three.js）：初高中力学实验的 3D 试验台",
  "type": "module",
  "private": true,
  "license": "MIT",
  "engines": { "node": ">=20" },
  "scripts": {
    "build": "node build.mjs",
    "preview": "node build.mjs --preview",
    "test": "node tools/run-tests.mjs",
    "test:e2e": "node tools/test-app.mjs"
  },
  "dependencies": { "three": "^0.187.0" },
  "devDependencies": { "esbuild": "^0.28.2", "puppeteer-core": "^26.1.0" }
}
```

`.gitignore`：

```
node_modules/
shots/
dist/
.moli-profile/
*.log
```

`LICENSE`：把电路实验室的 `LICENSE` 原样拷来（MIT，Copyright (c) 2026 HycJack）。

- [ ] **Step 3: 写 `build.mjs`**

```js
// 构建脚本
//   node build.mjs             → dist/index.html（完整应用，单文件自包含，双击即可打开）
//   node build.mjs --preview   → 另外为每个试验台构建独立预览页 dist/preview-<id>.html
//   node build.mjs --preview-only --only <id>   → 只构建一个预览页（截图工具用）
//   node build.mjs --dev       → 不压缩，便于调试
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const dev = argv.includes('--dev');
const common = { bundle: true, format: 'iife', minify: !dev, write: false, target: ['es2020'], legalComments: 'none', charset: 'utf8', logLevel: 'warning' };
const safe = (js) => js.replace(/<\/script/gi, '<\\/script');

async function buildApp() {
  const r = await build({ ...common, entryPoints: [path.join(root, 'src/main.js')] });
  const js = safe(r.outputFiles[0].text);
  const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
  let html = fs.readFileSync(path.join(root, 'src/index.template.html'), 'utf8');
  html = html.replace('/*__INLINE_CSS__*/', () => css).replace('/*__INLINE_JS__*/', () => js);
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist/index.html'), html);
  console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB`);
}

async function buildPreviews() {
  const dir = path.join(root, 'src/benches');
  const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
  let files = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'index.js');
  files = only ? files.filter((f) => f === `${only}.js`) : files.filter((f) => !f.startsWith('_'));
  if (only && !files.length) {
    console.error(`没有这个试验台：${only}`);
    process.exit(2);
  }
  const tpl = fs.readFileSync(path.join(root, 'src/preview.html'), 'utf8');
  for (const f of files) {
    const id = path.basename(f, '.js');
    const r = await build({
      ...common,
      entryPoints: [path.join(root, 'src/preview.js')],
      plugins: [{ name: 'virtual-bench', setup(b) { b.onResolve({ filter: /^virtual:bench$/ }, () => ({ path: path.join(dir, f) })); } }],
    });
    const html = tpl.replace('/*__INLINE_JS__*/', () => safe(r.outputFiles[0].text));
    fs.writeFileSync(path.join(root, `dist/preview-${id}.html`), html);
    console.log(`dist/preview-${id}.html`);
  }
}

const t0 = Date.now();
if (!argv.includes('--preview-only')) await buildApp();
if (argv.includes('--preview') || argv.includes('--preview-only')) await buildPreviews();
console.log(`done in ${Date.now() - t0} ms`);
```

- [ ] **Step 4: 写 `tools/run-tests.mjs`**

```js
// 找出 tests/*.test.mjs 并交给 Node 内置测试运行器
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = readdirSync(path.join(root, 'tests'))
  .filter((f) => f.endsWith('.test.mjs'))
  .sort()
  .map((f) => path.join('tests', f));
if (!files.length) {
  console.error('tests/ 里没有测试文件');
  process.exit(1);
}
const r = spawnSync(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit' });
process.exit(r.status ?? 1);
```

- [ ] **Step 5: 写 `tools/shot.mjs`**

```js
// 无头浏览器截图工具
//   node tools/shot.mjs --bench <id> --out shots/<id>-1.png [--az 32 --el 26 --zoom 1] [--ops '{...}'] [--params '{...}']
//        [--t 1.5] [--noise 0] [--nobg] [--size 1100x760] [--eval "js 表达式"] [--nobuild]
//   node tools/shot.mjs --url "file:///.../dist/index.html" --out shots/app.png [--eval "..."] [--wait 800]
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) {
    const k = a.slice(2);
    const next = process.argv[i + 1];
    if (next === undefined || next.startsWith('--')) args[k] = true;
    else { args[k] = next; i++; }
  }
}
const [W, H] = (args.size || '1100x760').split('x').map(Number);
const CHROME = [
  process.env.CHROME_PATH,
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => p && fs.existsSync(p));

let url = args.url;
if (!url) {
  const id = args.bench;
  if (!id) { console.error('need --bench <id> or --url'); process.exit(2); }
  if (!args.nobuild) execFileSync(process.execPath, [path.join(root, 'build.mjs'), '--preview-only', '--only', id], { stdio: 'inherit' });
  url = pathToFileURL(path.join(root, `dist/preview-${id}.html`)).href;
  const q = new URLSearchParams();
  for (const k of ['az', 'el', 'zoom', 'ops', 'params', 't', 'noise']) if (args[k] !== undefined) q.set(k, args[k]);
  if (args.nobg) q.set('bench', '0');
  const s = q.toString();
  if (s) url += '?' + s;
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--allow-file-access-from-files', '--hide-scrollbars', '--mute-audio', `--window-size=${W},${H}`],
});
let failed = false;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  page.on('console', (m) => {
    const t = m.type();
    if (t === 'error' || t === 'warn' || args.verbose) console.log(`[console.${t}]`, m.text());
  });
  page.on('pageerror', (e) => { failed = true; console.log('[pageerror]', e.message); });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  if (args.eval) {
    const r = await page.evaluate(args.eval);
    if (r !== undefined) console.log('[eval]', typeof r === 'string' ? r : JSON.stringify(r));
  }
  if (args.wait) await new Promise((r) => setTimeout(r, Number(args.wait)));
  const out = path.resolve(root, args.out || 'shots/shot.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out });
  console.log('saved', path.relative(root, out));
} catch (e) {
  failed = true;
  console.error('[shot error]', e.message);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
```

- [ ] **Step 6: 改写 `src/core/kit.js`**

删掉 `POST_H`、`bindingPost`、`addPost`、`lead`、`leadRing` 及其相关注释；其余保持原样。删完确认文件里不再出现 `bindingPost`、`addPost`、`lead`、`POST_H`。

- [ ] **Step 7: 改写 `src/core/materials.js`**

在 `M` 里（"动态材质"之前）新增：

```js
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
```

并把顶部导入改为 `import { knurlBump, brushedMap, threadBump, clothBump } from './textures.js';`。

- [ ] **Step 8: 改写 `src/core/textures.js`**

1. `matTexture` 里那行 `'物理电路实验台  ·  120 × 80 cm  ·  每格 1 cm'` 改成 `'力学实验台  ·  120 × 80 cm  ·  每格 1 cm'`。
2. 文件末尾新增两个函数：

```js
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
```

- [ ] **Step 9: 改写 `src/core/bench.js`**

`wallTexture()` 里画电路图挂图的那一段（从 `// 一张贴在墙上的电路图` 到 `return toTexture(c, { aniso: 8 });` 之前）换成一张杠杆挂图：米色纸、深蓝线，标题"杠杆的平衡条件"，一个三角形支点、一根水平杠杆、两端各一个向下的箭头、公式 `F₁l₁ = F₂l₂`，右上角两颗图钉。画法自定，尺寸沿用原来的位置（`px = 300, py = 110, pw = 520, ph = 360`）。其余（桌面、胶垫、灯光）不动。

- [ ] **Step 10: 写最小的页面骨架**

`src/index.template.html`（任务 7 会扩成完整界面）：

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>3D 力学实验室</title>
<style>/*__INLINE_CSS__*/</style>
</head>
<body>
<div id="app">
  <canvas id="stage" tabindex="0" aria-label="3D 实验台"></canvas>
  <div class="loading" id="loading"><div class="loading-box"><div class="loading-title">3D 力学实验室</div><div class="loading-bar"><i></i></div><div class="loading-text">正在布置实验台…</div></div></div>
</div>
<script>/*__INLINE_JS__*/</script>
</body>
</html>
```

`src/styles.css`：把电路实验室 `src/styles.css` 第 1–60 行（`:root` 变量、`html/body`、`#app`、`#stage`、`.vignette`）拷过来，再加最小加载动画：

```css
.loading { position: absolute; inset: 0; display: grid; place-items: center; background: var(--bg); transition: opacity .5s; z-index: 50; }
.loading.done { opacity: 0; pointer-events: none; }
.loading-box { text-align: center; }
.loading-title { font: 600 20px/1.4 var(--font-serif); letter-spacing: .2em; margin-bottom: 18px; }
.loading-bar { width: 220px; height: 3px; background: var(--line); border-radius: 2px; overflow: hidden; margin: 0 auto 12px; }
.loading-bar i { display: block; width: 40%; height: 100%; background: var(--amber); animation: loading 1.1s ease-in-out infinite; }
.loading-text { color: var(--muted); }
@keyframes loading { 0% { transform: translateX(-100%); } 100% { transform: translateX(250%); } }
```

`src/benches/index.js`：

```js
// 实验注册表：ready 为 true 的实验可以进入
export const BENCHES = [];
export const getBench = (id) => BENCHES.find((b) => b.id === id && b.ready)?.module || null;
```

`src/main.js`（任务 7 会换成完整版）：

```js
import { createStage } from './core/stage.js';
import { buildBench } from './core/bench.js';

const canvas = document.getElementById('stage');
const stage = createStage(canvas);
buildBench(stage.scene);
stage.camera.position.set(0, 88, 118);
stage.controls.target.set(0, 0, 2);

function resize() { stage.setSize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let frames = 0;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  stage.render();
  if (++frames === 2) {
    document.getElementById('loading').classList.add('done');
    window.__ready = true;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__lab = { stage };
```

- [ ] **Step 11: 安装依赖、构建、截图**

```powershell
npm install
npm run build
node tools/shot.mjs --url "file:///C:/Users/huangyicao/Downloads/mechanics-lab-3d/dist/index.html" --out shots/app-1.png
```

预期：`dist/index.html` 生成；`saved shots/app-1.png`；没有任何 `[pageerror]` / `[console.error]`。`npm install` 依赖网络；失败就重试一次，仍失败则停下报告。

- [ ] **Step 12: 看图**

用 `read_image` 看 `shots/app-1.png`：木桌、深绿刻度胶垫（文字是"力学实验台"）、背景墙上的杠杆挂图、加载遮罩已消失。看不到或文字没改对就回到对应步骤修。

- [ ] **Step 13: 提交**

```powershell
git add -A
git commit -m "chore: 项目骨架（复用电路实验室的舞台/材质/零件）+ 构建与截图工具"
```

---

### Task 2: 量具模型与杠杆物理内核（钩码模式）

**Files:**
- Create: `src/core/instruments.js`
- Create: `src/sim/lever.js`
- Test: `tests/instruments.test.mjs`、`tests/lever.test.mjs`

**Interfaces:**
- Consumes: `src/core/format.js` 的 `fmtNum(v, digits)`。
- Produces:
  - `instruments.js`：`hash01(n) → [0, 1)`；`quantize(value, precision, noise = false) → number`。
  - `sim/lever.js`：`HOLES`（`[5,10,15,20,25]`，cm）、`MAX_WEIGHTS`（4）、`PIVOT_Y`（28，cm）、`THETA_MAX`（弧度）、`NUT_RANGE`（2，cm）；`createState()`、`sanitize(s)`、`step(s, dt)`、`reset(s)`、`status(s) → '平衡'|'左端下沉'|'右端下沉'|'摆动中'`、`readouts(s, noise = false) → [{ key, label, value, unit, digits } | { key, label, text }]`、`capture(s, noise = false) → { F1, l1, F2, l2, M1, M2, status, mode }`、`conclude(rows) → { ok, text }`。
  - `state` 形状：`{ params: { g }, ops: { nutL, nutR, left: { n, pos }, right: { n, pos } }, dyn: { theta, omega, held }, t }`。
  - `readouts` 的 `key` 顺序固定：`F1, l1, F2, l2, M1, M2, theta, status`。

- [ ] **Step 1: 写量具的失败测试 `tests/instruments.test.mjs`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { hash01, quantize } from '../src/core/instruments.js';

test('hash01：确定、落在 [0, 1)、不同整数结果不同', () => {
  assert.equal(hash01(150), hash01(150));
  for (const n of [-7, 0, 1, 150, 99999]) assert.ok(hash01(n) >= 0 && hash01(n) < 1);
  assert.notEqual(hash01(150), hash01(151));
});

test('quantize：按分度值取整', () => {
  assert.equal(quantize(2.04, 0.1), 2);
  assert.equal(quantize(2.06, 0.1), 2.1);
  assert.equal(quantize(14.97, 0.1), 15);
  assert.equal(quantize(-0.04, 0.1), -0);
  assert.equal(quantize(7, 0.5), 7);
});

test('quantize：读数误差是确定性的，最多偏一个分度', () => {
  assert.equal(quantize(2, 0.1, true), 2);            // 正好在分度上：不变
  for (const v of [2.04, 2.06, 14.97, 0.149, 3.333]) {
    const a = quantize(v, 0.1, true);
    const b = quantize(v, 0.1, true);
    assert.equal(a, b);
    assert.ok(Math.abs(a - v) <= 0.1 + 1e-9, `${v} → ${a}`);
    assert.ok(Math.abs(a - quantize(v, 0.1)) <= 0.1 + 1e-9);
  }
});

test('quantize：非法输入原样返回', () => {
  assert.ok(Number.isNaN(quantize(NaN, 0.1)));
  assert.equal(quantize(1.234, 0), 1.234);
  assert.equal(quantize(1.234, -1), 1.234);
});
```

- [ ] **Step 2: 运行，确认失败**

```powershell
npm test
```

预期：FAIL（找不到 `../src/core/instruments.js`）。

- [ ] **Step 3: 写 `src/core/instruments.js`**

```js
// 量具模型：按分度值取整；可选的确定性读数误差。纯 JS，不引用 Three.js。

/** 32 位整数哈希 → [0, 1) */
export function hash01(n) {
  let x = (Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d) >>> 0;
  x ^= x >>> 12;
  x = Math.imul(x, 0x297a2d39) >>> 0;
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

/**
 * 按分度值取整。noise 为 true 时叠加确定性噪声：同一取整值噪声相同（读数稳定不抖动）。
 * @param {number} value
 * @param {number} precision 分度值（> 0）
 * @param {boolean} noise
 */
export function quantize(value, precision, noise = false) {
  if (!Number.isFinite(value) || !(precision > 0)) return value;
  const u = value / precision;
  if (!noise) return Math.round(u) * precision;
  return Math.round(u + hash01(Math.round(u)) - 0.5) * precision;
}
```

- [ ] **Step 4: 运行，确认量具测试通过**

```powershell
npm test
```

预期：`instruments` 的 4 个测试 PASS，`lever` 的测试还没写。

- [ ] **Step 5: 写杠杆内核的失败测试 `tests/lever.test.mjs`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import * as lever from '../src/sim/lever.js';

const H = 1 / 240;
/** 推进 seconds 秒（固定步长），返回状态 */
const settle = (s, seconds = 8) => {
  for (let i = 0; i < Math.round(seconds / H); i++) lever.step(s, H);
  return s;
};
/** 造一个状态：ops 与默认值合并后过 sanitize；nutL = -2 表示已用一个螺母调平 */
const make = (ops = {}, params = {}) => {
  const s = lever.createState();
  Object.assign(s.params, params);
  s.ops = { ...s.ops, ...ops, left: { ...s.ops.left, ...(ops.left || {}) }, right: { ...s.ops.right, ...(ops.right || {}) } };
  lever.sanitize(s);
  return s;
};
const level = (ops = {}) => make({ nutL: -1.5, nutR: -1.5, ...ops });   // 两个螺母各左移 1.5 cm → 调平
const val = (s, key) => lever.readouts(s).find((r) => r.key === key).value;
const DEG = Math.PI / 180;

test('初始状态：右端偏重，向右倾斜约 8.5°', () => {
  const s = settle(make());
  assert.equal(lever.status(s), '右端下沉');
  assert.ok(Math.abs(s.dyn.theta + 8.5 * DEG) < 0.4 * DEG, `θ = ${s.dyn.theta / DEG}`);
  assert.equal(s.dyn.omega, 0);
});

test('调平螺母：nutL + nutR = −3 cm 时平衡', () => {
  for (const [l, r] of [[-1.5, -1.5], [-2, -1], [-1, -2]]) {
    const s = settle(make({ nutL: l, nutR: r }));
    assert.equal(lever.status(s), '平衡', `nutL=${l} nutR=${r}`);
    assert.ok(Math.abs(s.dyn.theta) < 0.5 * DEG);
  }
  assert.equal(lever.status(settle(make({ nutL: -2, nutR: 0 }))), '右端下沉');
  assert.equal(lever.status(settle(make({ nutL: -2, nutR: -2 }))), '左端下沉');
});

test('平衡条件：F₁l₁ = F₂l₂ 时杠杆回到水平', () => {
  for (const [left, right] of [
    [{ n: 2, pos: 10 }, { n: 1, pos: 20 }],
    [{ n: 4, pos: 5 }, { n: 1, pos: 20 }],
    [{ n: 2, pos: 15 }, { n: 3, pos: 10 }],
    [{ n: 1, pos: 10 }, { n: 2, pos: 5 }],
  ]) {
    const s = settle(level({ left, right }));
    assert.equal(lever.status(s), '平衡', JSON.stringify([left, right]));
    assert.ok(Math.abs(s.dyn.theta) < 0.5 * DEG);
    assert.ok(Math.abs(val(s, 'M1') - val(s, 'M2')) < 1e-9);
  }
});

test('不平衡：力矩大的一端下沉，差大了沉到限位', () => {
  let s = settle(level({ left: { n: 1, pos: 10 }, right: { n: 1, pos: 15 } }));
  assert.equal(lever.status(s), '右端下沉');
  assert.ok(s.dyn.theta < -0.5 * DEG && s.dyn.theta > -lever.THETA_MAX);
  s = settle(level({ left: { n: 2, pos: 15 }, right: { n: 1, pos: 20 } }));
  assert.equal(lever.status(s), '左端下沉');
  s = settle(level({ left: { n: 4, pos: 25 }, right: { n: 0, pos: 10 } }));
  assert.equal(lever.status(s), '左端下沉');
  assert.ok(Math.abs(s.dyn.theta - lever.THETA_MAX) < 1e-9);
});

test('稳定平衡：轻推后晃几下回到水平', () => {
  const s = level({ left: { n: 2, pos: 10 }, right: { n: 1, pos: 20 } });
  s.dyn.theta = 0.1;
  settle(s);
  assert.equal(lever.status(s), '平衡');
  assert.ok(Math.abs(s.dyn.theta) < 0.5 * DEG);
});

test('摩擦带：力矩差小于 0.0005 N·m 时停在水平；稍大就偏一点', () => {
  const s = level();
  s.ops.nutR = -1.58;                // 绕过 sanitize：力矩差约 0.0004 N·m
  settle(s);
  assert.equal(lever.status(s), '平衡');
  assert.ok(Math.abs(s.dyn.theta) < 0.5 * DEG);
  const t = level();
  t.ops.nutR = -1;                   // 力矩差约 0.0025 N·m
  settle(t);
  assert.equal(lever.status(t), '右端下沉');
  assert.ok(Math.abs(t.dyn.theta) > 0.5 * DEG && Math.abs(t.dyn.theta) < 3 * DEG);
});

test('held：轻推拖动期间不推进', () => {
  const s = make();
  s.dyn.held = true;
  settle(s, 1);
  assert.equal(s.dyn.theta, 0);
  assert.equal(s.t, 0);
});

test('读数与记录：F、l、F·l、状态', () => {
  const s = settle(level({ left: { n: 2, pos: 10 }, right: { n: 1, pos: 20 } }));
  assert.equal(val(s, 'F1'), 1);
  assert.equal(val(s, 'l1'), 10);
  assert.equal(val(s, 'F2'), 0.5);
  assert.equal(val(s, 'l2'), 20);
  assert.equal(val(s, 'M1'), 10);
  assert.equal(val(s, 'M2'), 10);
  assert.equal(lever.readouts(s).find((r) => r.key === 'status').text, '平衡');
  const row = lever.capture(s);
  assert.deepEqual(row, { F1: 1, l1: 10, F2: 0.5, l2: 20, M1: 10, M2: 10, status: '平衡', mode: 'weights' });
  assert.deepEqual(lever.capture(s, true), row);     // 钩码模式没有带分度的读数，噪声不改变结果
});

test('读数：g = 9.8 时钩码重按 0.49 N 计', () => {
  const s = level({ left: { n: 3, pos: 5 } });
  Object.assign(s.params, { g: 9.8 });
  assert.ok(Math.abs(val(s, 'F1') - 1.47) < 1e-9);
});

test('结论：三个平衡且 F、l 有变化的组 → 通过', () => {
  const rows = [
    [2, 10, 1, 20],
    [3, 10, 2, 15],
    [4, 5, 1, 20],
  ].map(([ln, lp, rn, rp]) => lever.capture(settle(level({ left: { n: ln, pos: lp }, right: { n: rn, pos: rp } }))));
  const c = lever.conclude(rows);
  assert.equal(c.ok, true);
  assert.match(c.text, /F₁l₁ = F₂l₂/);
});

test('结论：不足 3 组 / F 或 l 没变化 / 偏差过大 / 混有不平衡的组', () => {
  const rows = [
    [2, 10, 1, 20],
    [3, 10, 2, 15],
    [4, 5, 1, 20],
  ].map(([ln, lp, rn, rp]) => lever.capture(settle(level({ left: { n: ln, pos: lp }, right: { n: rn, pos: rp } }))));
  const bad = { F1: 1, l1: 10, F2: 0.5, l2: 15, M1: 10, M2: 7.5, status: '平衡', mode: 'weights' };
  const unbalanced = { ...rows[0], status: '右端下沉' };

  assert.equal(lever.conclude(rows.slice(0, 2)).ok, false);
  assert.match(lever.conclude(rows.slice(0, 2)).text, /不足 3 组/);
  assert.equal(lever.conclude([rows[0], rows[0], rows[0]]).ok, false);
  assert.match(lever.conclude([rows[0], rows[0], rows[0]]).text, /没有变化/);
  assert.equal(lever.conclude([rows[0], rows[2], bad]).ok, false);
  assert.match(lever.conclude([rows[0], rows[2], bad]).text, /第 3 组/);
  assert.equal(lever.conclude([]).ok, false);
  const mixed = lever.conclude([...rows, unbalanced]);
  assert.equal(mixed.ok, true);
  assert.match(mixed.text, /另有 1 组不平衡/);
});

test('sanitize：越界夹回、吸附、非法值回默认', () => {
  const s = make({ nutL: 7, nutR: -9, left: { n: 9, pos: 23 }, right: { n: -2, pos: 12 } });
  assert.equal(s.ops.nutL, 2);
  assert.equal(s.ops.nutR, -2);
  assert.equal(s.ops.left.n, 4);
  assert.equal(s.ops.left.pos, 25);
  assert.equal(s.ops.right.n, 0);
  assert.equal(s.ops.right.pos, 10);
  assert.equal(make({ nutL: 0.3 }).ops.nutL, 0.5);
  assert.equal(make({ nutL: 0.2 }).ops.nutL, 0);
  assert.equal(make({ left: { n: 2.6, pos: 12.4 } }).ops.left.n, 3);
  assert.equal(make({ left: { n: 2.6, pos: 12.4 } }).ops.left.pos, 10);
  const bad = make({ nutL: NaN, left: { n: NaN, pos: NaN } });
  assert.equal(bad.ops.nutL, 0);
  assert.equal(bad.ops.left.n, 0);
  assert.equal(bad.ops.left.pos, 5);
});

test('reset：器材恢复原状，参数保留', () => {
  const s = settle(level({ left: { n: 3, pos: 15 }, right: { n: 2, pos: 10 } }), 1);
  Object.assign(s.params, { g: 9.8 });
  lever.reset(s);
  assert.deepEqual(s.ops, lever.createState().ops);
  assert.deepEqual(s.dyn, { theta: 0, omega: 0, held: false });
  assert.equal(s.t, 0);
  assert.equal(s.params.g, 9.8);
});

test('数值保护：出现非有限值时保持上一状态', () => {
  const s = make();
  s.dyn.theta = NaN;
  assert.doesNotThrow(() => lever.step(s, H));
  assert.ok(Number.isNaN(s.dyn.theta));
  assert.equal(s.t, 0);
});
```

- [ ] **Step 6: 运行，确认失败**

```powershell
npm test
```

预期：FAIL（找不到 `../src/sim/lever.js`）。

- [ ] **Step 7: 写 `src/sim/lever.js`**

```js
// 探究杠杆的平衡条件 —— 物理内核（纯 JS，不引用 Three.js）
// 规格：docs/superpowers/specs/2026-12-21-mechanics-lab-design.md 第 5 节
// 内部用 SI 单位（m、kg、s、N、rad）；ops 里的长度以 cm 给出，入口处除以 100。
import { quantize } from '../core/instruments.js';
import { fmtNum } from '../core/format.js';

export const HOLES = [5, 10, 15, 20, 25];          // 挂孔到支点的距离（cm）
export const MAX_WEIGHTS = 4;                       // 每侧最多钩码数
export const PIVOT_Y = 28;                          // 支点高度（cm）
export const THETA_MAX = (15 * Math.PI) / 180;      // 限位（rad）
export const NUT_RANGE = 2;                         // 平衡螺母行程（cm）

const M_BEAM = 0.3;                                 // 杠杆质量（kg）
const L_BEAM = 0.6;
const H_BEAM = 0.025;                               // 支点高于尺身中线（m）
const I_BEAM = (M_BEAM * L_BEAM * L_BEAM) / 12 + M_BEAM * H_BEAM * H_BEAM;   // 0.0092 kg·m²
const M_END = 0.005;                                // 右端附加质量（kg）
const X_END = 0.3;                                  //   作用位置（m）
const M_NUT = 0.05;                                 // 平衡螺母质量（kg）
const X_NUT = 0.325;                                //   螺母中位（m）
const M_WEIGHT = 0.05;                              // 钩码质量（kg）
const D_HANG = 0.0466;                              // 支点到挂点的距离（m）
const D_WEIGHT = 0.0185;                            // 挂点到钩码重心的距离（m）
const PITCH = 0.037;                                // 钩码串联间距（m）
const TAU_F = 0.0005;                               // 支点库仑摩擦（N·m）
const C_VISC = 0.03;                                // 粘滞阻尼（N·m·s）
const OMEGA_EPS = 1e-3;                             // 判定静止的角速度阈值（rad/s）
const THETA_LEVEL = (0.5 * Math.PI) / 180;          // 判定水平的偏角阈值（rad）

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nearestHole = (v) => HOLES.reduce((b, h) => (Math.abs(h - v) < Math.abs(b - v) ? h : b), HOLES[0]);

export function createState() {
  return {
    params: { g: 10 },
    ops: { nutL: 0, nutR: 0, left: { n: 0, pos: 10 }, right: { n: 0, pos: 10 } },
    dyn: { theta: 0, omega: 0, held: false },
    t: 0,
  };
}

/** 把 ops 夹回合法范围（每次操作后调用） */
export function sanitize(s) {
  const o = s.ops;
  for (const k of ['nutL', 'nutR']) o[k] = clamp(Math.round((+o[k] || 0) * 2) / 2, -NUT_RANGE, NUT_RANGE);
  for (const side of ['left', 'right']) {
    const w = o[side];
    w.n = clamp(Math.round(+w.n || 0), 0, MAX_WEIGHTS);
    w.pos = nearestHole(+w.pos || HOLES[0]);
  }
  return s;
}

/** 器材恢复原状；params 保留 */
export function reset(s) {
  const fresh = createState();
  s.ops = fresh.ops;
  s.dyn = fresh.dyn;
  s.t = 0;
  return s;
}

/** 作用在杠杆上的重力负载：[{ m, x }]，x 带符号（m） */
function loads(s) {
  const o = s.ops;
  const list = [
    { m: M_END, x: X_END },
    { m: M_NUT, x: -X_NUT + o.nutL / 100 },
    { m: M_NUT, x: X_NUT + o.nutR / 100 },
  ];
  if (o.left.n) list.push({ m: M_WEIGHT * o.left.n, x: -o.left.pos / 100 });
  if (o.right.n) list.push({ m: M_WEIGHT * o.right.n, x: o.right.pos / 100 });
  return list;
}

/** 恢复力矩系数 K（kg·m）：支点高于所有质量，重心在支点下方，平衡时杠杆回到水平 */
function stiffness(s) {
  let k = (M_BEAM + 2 * M_NUT + M_END) * H_BEAM;
  for (const side of ['left', 'right']) {
    const n = s.ops[side].n;
    if (n) k += M_WEIGHT * n * (D_HANG + D_WEIGHT + (PITCH * (n - 1)) / 2);
  }
  return k;
}

/** 推进 dt（调用方保证 dt ≤ 1/240 s）。dyn.held 为 true 时不推进（轻推拖动期间由指针直接设定偏角）。 */
export function step(s, dt) {
  if (s.dyn.held) return;
  const { theta, omega } = s.dyn;
  const g = s.params.g;
  const ls = loads(s);
  let tau = -g * stiffness(s) * Math.sin(theta);     // 恢复力矩
  let I = I_BEAM;
  const c = Math.cos(theta);
  for (const { m, x } of ls) {
    tau -= m * g * x * c;
    I += m * x * x;
  }
  let w = omega;
  if (Math.abs(w) < OMEGA_EPS && Math.abs(tau) <= TAU_F) w = 0;
  else w += ((tau - TAU_F * Math.sign(w) - C_VISC * w) / I) * dt;
  let th = theta + w * dt;
  if (th > THETA_MAX) { th = THETA_MAX; w = Math.min(w, 0); }
  else if (th < -THETA_MAX) { th = -THETA_MAX; w = Math.max(w, 0); }
  if (!Number.isFinite(th) || !Number.isFinite(w)) return;   // 数值保护：保持上一状态
  s.dyn.theta = th;
  s.dyn.omega = w;
  s.t += dt;
}

export function status(s) {
  const { theta, omega } = s.dyn;
  if (Math.abs(omega) >= OMEGA_EPS) return '摆动中';
  if (Math.abs(theta) < THETA_LEVEL) return '平衡';
  return theta > 0 ? '左端下沉' : '右端下沉';
}

/** 读数：已按量具模型取整（l 的分度 0.1 cm；钩码重是计算值） */
export function readouts(s, noise = false) {
  const g = s.params.g;
  const o = s.ops;
  const F1 = o.left.n * M_WEIGHT * g;
  const l1 = quantize(o.left.pos, 0.1, noise);
  const F2 = o.right.n * M_WEIGHT * g;
  const l2 = quantize(o.right.pos, 0.1, noise);
  return [
    { key: 'F1', label: 'F₁', value: F1, unit: 'N', digits: 2 },
    { key: 'l1', label: 'l₁', value: l1, unit: 'cm', digits: 1 },
    { key: 'F2', label: 'F₂', value: F2, unit: 'N', digits: 2 },
    { key: 'l2', label: 'l₂', value: l2, unit: 'cm', digits: 1 },
    { key: 'M1', label: 'F₁l₁', value: F1 * l1, unit: 'N·cm', digits: 2 },
    { key: 'M2', label: 'F₂l₂', value: F2 * l2, unit: 'N·cm', digits: 2 },
    { key: 'theta', label: '偏角', value: (s.dyn.theta * 180) / Math.PI, unit: '°', digits: 1 },
    { key: 'status', label: '状态', text: status(s) },
  ];
}

/** 一行记录：数值就是读数面板上显示的值 */
export function capture(s, noise = false) {
  const r = Object.fromEntries(readouts(s, noise).map((x) => [x.key, x]));
  return {
    F1: r.F1.value, l1: r.l1.value, F2: r.F2.value, l2: r.l2.value,
    M1: r.M1.value, M2: r.M2.value, status: r.status.text, mode: 'weights',
  };
}

/** 结论判断：至少 3 组平衡、F 与 l 都有变化、每组 F₁l₁ 与 F₂l₂ 相等（在容差内） */
export function conclude(rows) {
  const balanced = rows.filter((r) => r.status === '平衡');
  const tail = rows.length > balanced.length ? `另有 ${rows.length - balanced.length} 组不平衡，未计入。` : '';
  if (balanced.length < 3) return { ok: false, text: `平衡的数据不足 3 组，还不能得出结论。${tail}` };
  const fs = new Set(balanced.map((r) => r.F1));
  const ls = new Set(balanced.map((r) => r.l1));
  if (fs.size < 2 || ls.size < 2) {
    const what = [fs.size < 2 ? 'F₁' : '', ls.size < 2 ? 'l₁' : ''].filter(Boolean).join(' 和 ');
    return { ok: false, text: `要改变力和力臂的大小再测：平衡的各组里 ${what} 没有变化。${tail}` };
  }
  for (const r of balanced) {
    const tol = r.mode === 'scale' ? 0.1 * r.l2 + 0.6 : 0.6;
    const d = Math.abs(r.M1 - r.M2);
    if (d > tol + 1e-9) {
      return { ok: false, text: `第 ${rows.indexOf(r) + 1} 组 F₁l₁ = ${fmtNum(r.M1, 2)}，F₂l₂ = ${fmtNum(r.M2, 2)}，相差 ${fmtNum(d, 2)}，超出容差 ${fmtNum(tol, 2)}（N·cm）。${tail}` };
    }
  }
  return { ok: true, text: `数据支持杠杆的平衡条件：F₁l₁ = F₂l₂（动力 × 动力臂 = 阻力 × 阻力臂）。${tail}` };
}
```

- [ ] **Step 8: 运行，确认全部通过**

```powershell
npm test
```

预期：`lever` 的 12 个测试与 `instruments` 的 4 个测试全部 PASS。若有失败：读失败信息，判断是测试写错还是实现写错；**不允许**为了让测试通过而删断言或放宽断言——如果是测试里的期望值算错了，改测试并说明理由。

- [ ] **Step 9: 提交**

```powershell
git add -A
git commit -m "feat: 量具模型与杠杆物理内核（钩码模式）+ 单测"
```

---

### Task 3: 运行时、存档与图表

**Files:**
- Create: `src/core/store.js`、`src/core/runtime.js`、`src/core/chart.js`
- Test: `tests/runtime.test.mjs`、`tests/chart.test.mjs`

**Interfaces:**
- Consumes: `src/sim/lever.js`（Task 2）、`src/core/instruments.js`（Task 2）。
- Produces:
  - `store.js`：`loadSave(id) → object | null`、`writeSave(id, data) → boolean`（成功返回 true；localStorage 不可用时退回内存并返回 false）、`clearSave(id)`。
  - `runtime.js`：`class BenchRuntime(bench, { save = true } = {})`，字段 `state, rows, steps, noise, running, timeScale, saveOk`；方法 `on(fn) → unsubscribe`（事件种类：`'control' | 'ops' | 'run' | 'timeScale' | 'noise' | 'reset' | 'rows' | 'conclusion' | 'steps'`）、`readouts()`、`getControl(path)`、`setControl(path, value)`、`touched()`、`step(dt)`、`setRunning(v)`、`setTimeScale(k)`、`setNoise(v)`、`reset()`、`record()`、`removeRow(i)`、`clearRows()`、`conclude()`、`toggleStep(i)`、`chartPoints(chart)`、`csvText()`、`serialize()`、`restore(d)`、`flush()`。
  - `chart.js`：`linearFit(points, { origin }) → { k, b, r2 } | null`、`niceStep(range, target)`、`drawChart(canvas, { points, fit, origin, xLabel, yLabel })`。
  - 运行时读取的 bench 字段：`id, sim, controls, table: { columns, capture }, charts: [{ x, y, fit, filter? }], conclude`。

- [ ] **Step 1: 写存档与运行时的失败测试 `tests/runtime.test.mjs`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { BenchRuntime } from '../src/core/runtime.js';
import { loadSave, writeSave, clearSave } from '../src/core/store.js';
import * as lever from '../src/sim/lever.js';

const H = 1 / 240;
const bench = {
  id: 'lever-test',
  sim: lever,
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
    { path: 'ops.left.n', label: '左侧钩码', kind: 'stepper', min: 0, max: 4, step: 1 },
    { path: 'ops.left.pos', label: '左侧位置', kind: 'choice', options: lever.HOLES, unit: 'cm' },
  ],
  table: {
    columns: [
      { key: 'F1', label: 'F₁', unit: 'N', digits: 2 },
      { key: 'l1', label: 'l₁', unit: 'cm', digits: 1 },
      { key: 'M1', label: 'F₁l₁', unit: 'N·cm', digits: 2 },
      { key: 'status', label: '状态' },
    ],
    capture: (s, noise) => lever.capture(s, noise),
  },
  charts: [{ x: 'M2', y: 'M1', fit: 'origin', filter: (r) => r.status === '平衡' }],
  conclude: (rows) => lever.conclude(rows),
};
const settle = (rt, seconds = 8) => { for (let i = 0; i < Math.round(seconds / H); i++) rt.sim.step(rt.state, H); };

test('固定步长：step(1/60) 推进 4 次 = 16 个 1/240 s 的步', () => {
  const rt = new BenchRuntime(bench, { save: false });
  for (let i = 0; i < 4; i++) rt.step(1 / 60);
  assert.ok(Math.abs(rt.state.t - 16 * H) < 1e-9);
});

test('暂停与慢放', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setRunning(false);
  rt.step(1);
  assert.equal(rt.state.t, 0);
  rt.setRunning(true);
  rt.setTimeScale(0.25);
  rt.step(0.04);                       // 0.01 s → 2 个整步
  assert.ok(Math.abs(rt.state.t - 2 * H) < 1e-9);
});

test('单帧时间上限：step(5) 只推进 0.05 s', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.step(5);
  assert.ok(Math.abs(rt.state.t - 12 * H) < 1e-9);
});

test('控件：写入后过 sanitize', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.left.n', 2);
  rt.setControl('ops.left.pos', 12);
  rt.setControl('params.g', 9.8);
  assert.equal(rt.getControl('ops.left.n'), 2);
  assert.equal(rt.getControl('ops.left.pos'), 10);
  assert.equal(rt.getControl('params.g'), 9.8);
  rt.setControl('ops.left.n', 99);
  assert.equal(rt.getControl('ops.left.n'), 4);
});

test('记录、删除、清空与上限', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  settle(rt);
  const row = rt.record();
  assert.equal(row.status, '平衡');
  assert.equal(rt.rows.length, 1);
  rt.removeRow(0);
  assert.equal(rt.rows.length, 0);
  for (let i = 0; i < 205; i++) rt.record();
  assert.equal(rt.rows.length, 200);
  rt.clearRows();
  assert.equal(rt.rows.length, 0);
});

test('结论：三组平衡数据 → 通过', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  for (const [ln, lp, rn, rp] of [[2, 10, 1, 20], [3, 10, 2, 15], [4, 5, 1, 20]]) {
    rt.setControl('ops.left.n', ln); rt.setControl('ops.left.pos', lp);
    rt.setControl('ops.right.n', rn); rt.setControl('ops.right.pos', rp);
    settle(rt);
    rt.record();
  }
  assert.equal(rt.conclude().ok, true);
  assert.equal(rt.conclusion.ok, true);
});

test('图表数据：只取平衡的组', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  rt.setControl('ops.left.n', 2); rt.setControl('ops.left.pos', 10);
  rt.setControl('ops.right.n', 1); rt.setControl('ops.right.pos', 20);
  settle(rt);
  rt.record();
  rt.setControl('ops.left.n', 4);       // 4×10 ≠ 1×20 → 不平衡
  settle(rt);
  rt.record();
  assert.deepEqual(rt.chartPoints(bench.charts[0]), [{ x: 10, y: 10 }]);
});

test('存档往返：参数、操作、记录、步骤、误差开关', () => {
  const a = new BenchRuntime(bench);
  a.setControl('params.g', 9.8);
  a.setControl('ops.left.n', 3);
  a.setNoise(false);
  a.toggleStep(1);
  a.record();
  a.flush();
  const b = new BenchRuntime(bench);
  assert.equal(b.getControl('params.g'), 9.8);
  assert.equal(b.getControl('ops.left.n'), 3);
  assert.equal(b.noise, false);
  assert.deepEqual(b.steps, [false, true]);
  assert.equal(b.rows.length, 1);
  clearSave(bench.id);
  assert.equal(loadSave(bench.id), null);
  assert.equal(new BenchRuntime(bench).rows.length, 0);
});

test('存档损坏：不崩溃，退回默认状态', () => {
  const rt = new BenchRuntime(bench, { save: false });
  assert.doesNotThrow(() => rt.restore({ params: 'x', ops: 5, rows: [null, 3, { F1: 'a' }, { F1: 1, l1: 10, M1: 10, status: '平衡' }], steps: 'no', noise: 'yes' }));
  assert.equal(rt.getControl('params.g'), 10);
  assert.equal(rt.rows.length, 1);
  assert.deepEqual(rt.steps, []);
  assert.equal(rt.noise, true);
  writeSave('broken', 'not an object');
  assert.equal(loadSave('broken'), null);
  clearSave('broken');
});

test('存档损坏：形状不对的叶子整键跳过，sanitize 不抛错', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.left.n', 2);
  rt.setControl('ops.left.pos', 20);
  rt.restore({ params: { g: 'x', other: 1 }, ops: { left: null, right: 5, nutL: 'x', left2: { n: 3 } } });
  assert.equal(rt.getControl('params.g'), 10);
  assert.equal(rt.getControl('ops.left.n'), 2);
  assert.equal(rt.getControl('ops.left.pos'), 20);
  assert.equal(rt.getControl('ops.right.n'), 0);
  assert.equal(rt.getControl('ops.nutL'), 0);
  assert.doesNotThrow(() => rt.sim.sanitize(rt.state));
  // 存档里形状不对的 ops：构造时也不能崩
  writeSave(bench.id, { ops: { left: null, right: 5 } });
  assert.doesNotThrow(() => new BenchRuntime(bench));
  assert.equal(new BenchRuntime(bench).getControl('ops.left.n'), 0);
  clearSave(bench.id);
});

test('CSV：表头、数值格式与 BOM', () => {
  const rt = new BenchRuntime(bench, { save: false });
  rt.setControl('ops.nutL', -1.5);
  rt.setControl('ops.nutR', -1.5);
  rt.setControl('ops.left.n', 2); rt.setControl('ops.left.pos', 10);
  rt.setControl('ops.right.n', 1); rt.setControl('ops.right.pos', 20);
  settle(rt);
  rt.record();
  const lines = rt.csvText().replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(lines[0], '序号,F₁(N),l₁(cm),F₁l₁(N·cm),状态');
  assert.equal(lines[1], '1,1.00,10.0,10.00,平衡');
});

test('事件：每次操作都会通知', () => {
  const rt = new BenchRuntime(bench, { save: false });
  const kinds = [];
  rt.on((k) => kinds.push(k));
  rt.setControl('ops.left.n', 1);
  rt.touched();
  rt.record();
  rt.setNoise(false);
  rt.setRunning(false);
  assert.deepEqual(kinds, ['control', 'ops', 'rows', 'noise', 'run']);
});
```

- [ ] **Step 2: 写图表拟合的失败测试 `tests/chart.test.mjs`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { linearFit, niceStep } from '../src/core/chart.js';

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

test('niceStep：步长取 1/2/5 × 10^n', () => {
  assert.equal(niceStep(10, 5), 2);
  assert.equal(niceStep(1, 5), 0.2);
  assert.equal(niceStep(100, 5), 20);
  assert.equal(niceStep(0.03, 5), 0.01);
});
```

- [ ] **Step 3: 运行，确认失败**

```powershell
npm test
```

预期：FAIL（找不到 `../src/core/runtime.js`、`../src/core/store.js`、`../src/core/chart.js`）。

- [ ] **Step 4: 写 `src/core/store.js`**

```js
// 本机存档：按实验 id 存取。localStorage 不可用时退回内存（同一页面内有效）。
const KEY = (id) => `mech-lab:v1:${id}`;
const memory = new Map();
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function loadSave(id) {
  try {
    const raw = globalThis.localStorage?.getItem(KEY(id));
    if (raw) {
      const d = JSON.parse(raw);
      if (isObj(d)) return d;
    }
  } catch {
    // 存档损坏或浏览器不允许访问：当作没有存档
  }
  const m = memory.get(id);
  return isObj(m) ? m : null;
}

/** 写入存档。返回是否真的写进了 localStorage（false = 只在内存里） */
export function writeSave(id, data) {
  if (isObj(data)) memory.set(id, data);
  try {
    globalThis.localStorage?.setItem(KEY(id), JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(id) {
  memory.delete(id);
  try {
    globalThis.localStorage?.removeItem(KEY(id));
  } catch {
    // 忽略
  }
}
```

- [ ] **Step 5: 写 `src/core/runtime.js`**

```js
// 试验台运行时：持有状态，按固定步长推进内核，管理控件、记录、结论与存档。不引用 Three.js。
import { loadSave, writeSave } from './store.js';

const STEP = 1 / 240;      // 固定步长（s）
const MAX_STEPS = 60;      // 单帧最多补多少步（对应 0.25 s）
const MAX_ROWS = 200;

const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
function setPath(obj, path, value) {
  const ks = path.split('.');
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
  o[ks[ks.length - 1]] = value;
}
/** 只把类型与目标一致的叶子合并进去；形状不对或多余的键原样跳过（存档可能被改坏） */
function mergeChecked(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (!(k in target)) continue;
    const t = target[k];
    if (t && typeof t === 'object' && !Array.isArray(t)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) mergeChecked(t, v);
    } else if (typeof t === 'number') {
      if (typeof v === 'number' && Number.isFinite(v)) target[k] = v;
    } else if (typeof t === 'boolean') {
      if (typeof v === 'boolean') target[k] = v;
    } else if (typeof t === 'string') {
      if (typeof v === 'string') target[k] = v;
    }
  }
  return target;
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export class BenchRuntime {
  /**
   * @param {object} bench 实验模块（见规格 4.1）
   * @param {{ save?: boolean }} o  save = false 时不读写存档（测试、缩略图用）
   */
  constructor(bench, { save = true } = {}) {
    this.bench = bench;
    this.sim = bench.sim;
    this.save = save;
    this.state = this.sim.createState();
    this.rows = [];
    this.steps = [];
    this.noise = true;          // 读数误差：默认打开
    this.running = true;
    this.timeScale = 1;
    this.acc = 0;
    this.conclusion = null;
    this.saveOk = true;
    this.listeners = new Set();
    this.timer = 0;
    const saved = save ? loadSave(bench.id) : null;
    if (saved) this.restore(saved);
    this.sim.sanitize(this.state);
  }

  /** 订阅事件，返回取消订阅函数。事件种类：control / ops / run / timeScale / noise / reset / rows / conclusion / steps */
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(kind) {
    for (const fn of this.listeners) fn(kind);
    this.persistSoon();
  }

  /** 读数（已按量具模型取整，带误差开关） */
  readouts() {
    return this.sim.readouts(this.state, this.noise);
  }

  getControl(path) {
    return getPath(this.state, path);
  }

  /** 面板控件写入 */
  setControl(path, value) {
    setPath(this.state, path, value);
    this.sim.sanitize(this.state);
    this.conclusion = null;
    this.emit('control');
  }

  /** 热点回调改完 ops 后调用 */
  touched() {
    this.sim.sanitize(this.state);
    this.conclusion = null;
    this.emit('ops');
  }

  /** 每帧调用：累加时间，按固定步长推进内核 */
  step(dt) {
    if (!this.running) return;
    this.acc += Math.min(dt, 0.05) * this.timeScale;
    let n = 0;
    while (this.acc >= STEP && n < MAX_STEPS) {
      this.sim.step(this.state, STEP);
      this.acc -= STEP;
      n++;
    }
    if (n === MAX_STEPS) this.acc = 0;
  }

  setRunning(v) {
    this.running = !!v;
    this.emit('run');
  }

  setTimeScale(k) {
    this.timeScale = k;
    this.emit('timeScale');
  }

  setNoise(v) {
    this.noise = !!v;
    this.emit('noise');
  }

  /** 器材恢复原状；记录与步骤勾选保留 */
  reset() {
    this.sim.reset(this.state);
    this.sim.sanitize(this.state);
    this.conclusion = null;
    this.emit('reset');
  }

  record() {
    const row = this.bench.table.capture(this.state, this.noise);
    this.rows.push({ ...row, t: Date.now() });
    if (this.rows.length > MAX_ROWS) this.rows.shift();
    this.conclusion = null;
    this.emit('rows');
    return row;
  }

  removeRow(i) {
    this.rows.splice(i, 1);
    this.conclusion = null;
    this.emit('rows');
  }

  clearRows() {
    this.rows.length = 0;
    this.conclusion = null;
    this.emit('rows');
  }

  conclude() {
    this.conclusion = this.bench.conclude(this.rows);
    this.emit('conclusion');
    return this.conclusion;
  }

  toggleStep(i) {
    this.steps[i] = !this.steps[i];
    this.emit('steps');
  }

  /** 某张图的散点：{ x, y }[]，按 chart.filter 过滤 */
  chartPoints(chart) {
    const rows = chart.filter ? this.rows.filter(chart.filter) : this.rows;
    return rows.filter((r) => isNum(r[chart.x]) && isNum(r[chart.y])).map((r) => ({ x: r[chart.x], y: r[chart.y] }));
  }

  /** CSV 文本（带 BOM，Excel 可直接打开） */
  csvText() {
    const cols = this.bench.table.columns;
    const esc = (v) => {
      const s = String(v);
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = [['序号', ...cols.map((c) => `${c.label}${c.unit ? `(${c.unit})` : ''}`)]];
    this.rows.forEach((r, i) => {
      rows.push([i + 1, ...cols.map((c) => (isNum(r[c.key]) ? r[c.key].toFixed(c.digits ?? 2) : r[c.key] ?? ''))]);
    });
    return '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
  }

  serialize() {
    return { v: 1, params: clone(this.state.params), ops: clone(this.state.ops), rows: clone(this.rows), steps: [...this.steps], noise: this.noise };
  }

  /** 恢复存档；任何一段不合法就忽略那一段，不抛错 */
  restore(d) {
    if (!d || typeof d !== 'object') return;
    if (d.params && typeof d.params === 'object' && !Array.isArray(d.params)) mergeChecked(this.state.params, d.params);
    if (d.ops && typeof d.ops === 'object' && !Array.isArray(d.ops)) mergeChecked(this.state.ops, d.ops);
    if (Array.isArray(d.rows)) {
      const keys = this.bench.table.columns.map((c) => c.key);
      this.rows = d.rows.filter((r) => r && typeof r === 'object' && keys.every((k) => typeof r[k] === 'string' || isNum(r[k]))).slice(-MAX_ROWS);
    }
    if (Array.isArray(d.steps)) this.steps = d.steps.map((v) => !!v);
    if (typeof d.noise === 'boolean') this.noise = d.noise;
  }

  persistSoon() {
    if (!this.save) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }

  /** 立即写存档（离开页面前调用） */
  flush() {
    clearTimeout(this.timer);
    if (this.save) this.saveOk = writeSave(this.bench.id, this.serialize());
  }
}
```

- [ ] **Step 6: 写 `src/core/chart.js`**

`linearFit` 与 `niceStep` 必须是纯函数（不碰 DOM）：

```js
// 图表：线性拟合（纯函数）与 Canvas 绘制

/** 把范围分成约 target 格，步长取 1/2/5 × 10^n */
export function niceStep(range, target = 5) {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

/**
 * 最小二乘拟合。origin = true 时过原点 y = kx，否则 y = kx + b。
 * @param {{x:number,y:number}[]} points
 * @returns {{k:number,b:number,r2:number}|null} 点数不足 2 或横坐标全相同返回 null
 */
export function linearFit(points, { origin = false } = {}) {
  const n = points.length;
  if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (const { x, y } of points) {
    sx += x; sy += y; sxx += x * x; sxy += x * y; syy += y * y;
  }
  let k, b = 0;
  if (origin) {
    if (sxx === 0) return null;
    k = sxy / sxx;
  } else {
    const d = n * sxx - sx * sx;
    if (d === 0) return null;
    k = (n * sxy - sx * sy) / d;
    b = (sy - k * sx) / n;
  }
  let ssRes = 0;
  for (const { x, y } of points) ssRes += (y - (k * x + b)) ** 2;
  const ssTot = origin ? syy : syy - (sy * sy) / n;
  return { k, b, r2: ssTot > 0 ? 1 - ssRes / ssTot : 1 };
}
```

`drawChart(canvas, { points, fit, origin, xLabel, yLabel })`：读电路实验室 `C:\Users\huangyicao\Downloads\circuit-lab-3d\src\ui.js` 第 879–1045 行 `_drawChart()`，按下面的要求改写成独立函数：

- 画布宽度取 `canvas.parentElement.clientWidth`，高度 300，`devicePixelRatio` 上限 2。
- `origin` 为 true 时两个坐标轴都从 0 开始；否则从数据最小值向下取整到步长。
- 网格与刻度用 `niceStep`；刻度数字的小数位数由步长决定（`Math.min(4, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)))`）。
- 散点：琥珀色 `#f0a63a` 实心圆，半径 4 px。
- 有 `fit` 时画拟合线（青色 `#48cfe0`，1.5 px），并在图内右上角写 `y = 1.00x  R² = 0.999`（过原点）或 `y = 1.00x + 0.00  R² = 0.999`（带截距），k、b 保留 3 位有效数字。
- 坐标轴名称用 `xLabel` / `yLabel`，12 px 字体，颜色 `rgba(233,230,223,0.7)`。
- `points` 为空时清空画布后直接返回。
- 颜色与字体沿用电路实验室的取值。

- [ ] **Step 7: 运行，确认全部通过**

```powershell
npm test
```

预期：4 个测试文件全部 PASS。

- [ ] **Step 8: 提交**

```powershell
git add -A
git commit -m "feat: 试验台运行时、本机存档与图表拟合 + 单测"
```

---

### Task 4: 预览页、热点交互与交互探针

**Files:**
- Create: `src/preview.html`、`src/preview.js`、`src/core/pointer.js`、`src/benches/_probe.js`、`tools/test-probe.mjs`

**Interfaces:**
- Consumes: `createStage`、`buildBench`（Task 1）；`BenchRuntime`（Task 3）。
- Produces:
  - `Pointer`：`new Pointer({ stage, hotspots, state, tip, onTouch })`；方法 `update()`（每帧调用，处理悬停）、`dispose()`、`pick(e) → { hs, point } | null`。
  - 热点契约（定稿）：`{ object, kind: 'click' | 'drag', label, plane?: 'view' | 'xy' | 'xz', priority?, onClick?(state, ev), onDrag?(state, { point, delta, first }), onEnd?(state) }`。
  - `bench.build(ctx)` 的 `ctx`：`{ state, scene, hotspot(spec) → spec, readouts() }`；返回 `{ group, sync(state, dt), labels(state) }`。
  - 预览页：`window.__bench = { THREE, stage, runtime, view, pointer, hotspots, bench }`、`window.__ready`；查询参数 `az`、`el`（度）、`zoom`、`ops`（JSON，合并进 `state.ops`）、`params`、`t`（预演秒数）、`noise=0`、`bench=0`（去掉实验台背景）。
  - `tools/test-probe.mjs`：全部通过退出码 0。

- [ ] **Step 1: 写 `src/preview.html`**

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>试验台预览</title>
<style>
  html, body { margin: 0; height: 100%; background: #0b0c0e; overflow: hidden; }
  canvas { width: 100vw; height: 100vh; display: block; touch-action: none; }
  .tip { position: fixed; left: 0; top: 0; padding: 4px 8px; border-radius: 6px; background: rgba(20,22,26,.92); color: #e9e6df; font: 12px/1.4 sans-serif; pointer-events: none; opacity: 0; transition: opacity .12s; white-space: nowrap; }
  .tip.on { opacity: 1; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<div class="tip" id="tip"></div>
<script>/*__INLINE_JS__*/</script>
</body>
</html>
```

- [ ] **Step 2: 写 `src/core/pointer.js`**

```js
// 热点交互：射线拾取、悬停提示、单击与拖拽
import * as THREE from 'three';

const CLICK_SLOP = 4; // px：移动不超过它算点击
const _n = new THREE.Vector3();
const _v = new THREE.Vector3();

/** 对象及其所有祖先是否可见、且仍挂在场景里（隐藏或已移除的热点不参与拾取） */
function isShown(obj, scene) {
  let o = obj;
  for (; o; o = o.parent) {
    if (!o.visible) return false;
    if (o === scene) return true;
  }
  return false;
}

export class Pointer {
  /**
   * @param {{ stage: object, hotspots: Array<object>, state: object, tip: HTMLElement, onTouch?: () => void }} o
   *   hotspots 由实验的 build() 通过 ctx.hotspot() 注册：
   *   { object, kind: 'click'|'drag', label, plane?: 'view'|'xy'|'xz', priority?,
   *     onClick?(state, ev), onDrag?(state, { point, delta, first }), onEnd?(state) }
   *   onTouch：每次点击或拖拽回调之后调用（运行时据此 sanitize 并通知界面）
   */
  constructor({ stage, hotspots, state, tip, onTouch }) {
    this.stage = stage;
    this.canvas = stage.renderer.domElement;
    this.controls = stage.controls;
    this.hotspots = hotspots;
    this.state = state;
    this.tip = tip;
    this.onTouch = onTouch || (() => {});
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.down = null;
    this.hoverEvent = null;
    this.wasEnabled = true;
    this.onContext = (e) => e.preventDefault();
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointerleave', this.onLeave);
    this.canvas.addEventListener('contextmenu', this.onContext);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('blur', this.onBlur);
  }

  dispose() {
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointerleave', this.onLeave);
    this.canvas.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.style.cursor = '';
    this._showTip('', 0, 0);
  }

  _setRay(e) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.stage.camera);
  }

  /** 命中的最近热点：{ hs, point }（世界坐标）或 null。隐藏或已移出场景的对象不算命中。 */
  pick(e) {
    this._setRay(e);
    const scene = this.stage.scene;
    const map = new Map();
    const roots = [];
    for (const hs of this.hotspots) {
      if (!hs.object || !isShown(hs.object, scene)) continue;
      roots.push(hs.object);
      hs.object.traverse((o) => {
        const cur = map.get(o);
        if (!cur || (hs.priority || 0) >= (cur.priority || 0)) map.set(o, hs);
      });
    }
    // three 的射线检测不看 visible：逐个跳过隐藏的命中
    const hit = this.raycaster.intersectObjects(roots, true).find((h) => isShown(h.object, scene));
    const hs = hit ? map.get(hit.object) : null;
    return hs ? { hs, point: hit.point.clone() } : null;
  }

  /** 指针射线与拖拽平面的交点（没有则 null） */
  _planePoint(e, plane, grab, target) {
    this._setRay(e);
    const ray = this.raycaster.ray;
    if (plane === 'xy') _n.set(0, 0, 1);
    else if (plane === 'xz') _n.set(0, 1, 0);
    else this.stage.camera.getWorldDirection(_n);
    const denom = _n.dot(ray.direction);
    if (Math.abs(denom) < 1e-5) return null;
    const t = _v.copy(grab).sub(ray.origin).dot(_n) / denom;
    if (t < 0) return null;
    return target.copy(ray.origin).addScaledVector(ray.direction, t);
  }

  onDown = (e) => {
    if (e.target !== this.canvas || this.down) return;       // 已有一次操作在进行：忽略第二根手指
    const hit = this.pick(e);
    if (!hit) return;
    this.wasEnabled = this.controls.enabled;
    this.controls.enabled = false;
    this.down = { hs: hit.hs, grab: hit.point, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId, ev: { shiftKey: e.shiftKey, button: e.button } };
    this.canvas.style.cursor = hit.hs.kind === 'click' ? 'pointer' : 'grabbing';
    this._showTip('', 0, 0);
    if (hit.hs.kind === 'drag') {
      hit.hs.onDrag?.(this.state, { point: hit.point.clone(), delta: new THREE.Vector3(), first: true });
      this.onTouch();
    }
  };

  onMove = (e) => {
    const d = this.down;
    if (!d) {
      this.hoverEvent = e;
      return;
    }
    if (e.pointerId !== d.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > CLICK_SLOP) d.moved = true;
    if (!d.moved || d.hs.kind !== 'drag') return;
    const p = this._planePoint(e, d.hs.plane || 'view', d.grab, new THREE.Vector3());
    if (!p) return;
    d.hs.onDrag?.(this.state, { point: p.clone(), delta: p.clone().sub(d.grab), first: false });
    this.onTouch();
  };

  onUp = (e) => {
    const d = this.down;
    if (!d || (e.pointerId !== undefined && e.pointerId !== d.id)) return;
    this.down = null;
    this.controls.enabled = this.wasEnabled;
    this.canvas.style.cursor = '';
    if (e.type === 'pointerup' && !d.moved) d.hs.onClick?.(this.state, d.ev);   // 取消（pointercancel / 失焦）不算点击
    if (d.hs.kind === 'drag') d.hs.onEnd?.(this.state);
    this.onTouch();
  };

  /** 窗口失焦：按"取消"收尾，免得轨道控制器一直停用 */
  onBlur = () => this.onUp({ type: 'blur' });

  onLeave = () => {
    this.canvas.style.cursor = '';
    this._showTip('', 0, 0);
  };

  /** 每帧调用：处理悬停（光标与提示） */
  update() {
    if (this.down || !this.hoverEvent) return;
    const e = this.hoverEvent;
    this.hoverEvent = null;
    if (e.target !== this.canvas) {
      this.canvas.style.cursor = '';
      this._showTip('', 0, 0);
      return;
    }
    const hit = this.pick(e);
    if (!hit) {
      this.canvas.style.cursor = '';
      this._showTip('', 0, 0);
      return;
    }
    this.canvas.style.cursor = hit.hs.kind === 'click' ? 'pointer' : 'grab';
    this._showTip(hit.hs.label || '', e.clientX, e.clientY);
  }

  _showTip(text, x, y) {
    const tip = this.tip;
    if (!tip) return;
    if (!text) {
      tip.classList.remove('on');
      return;
    }
    tip.textContent = text;
    tip.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 18)}px)`;
    tip.classList.add('on');
  }
}
```

- [ ] **Step 3: 写 `src/preview.js`**

```js
// 单个试验台预览（开发用）：由 tools/shot.mjs 构建并截图
//   ?az=0&el=12&zoom=1&ops={}&params={}&t=0&noise=0&bench=0
import * as THREE from 'three';
import { createStage } from './core/stage.js';
import { buildBench } from './core/bench.js';
import { BenchRuntime } from './core/runtime.js';
import { Pointer } from './core/pointer.js';
import bench from 'virtual:bench';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const json = (k) => {
  if (!q.has(k)) return {};
  try {
    return JSON.parse(q.get(k));
  } catch (e) {
    console.error(`参数 ${k} 不是合法 JSON`, e);
    return {};
  }
};
const deep = (t, s) => {
  for (const [k, v] of Object.entries(s || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && t[k] && typeof t[k] === 'object') deep(t[k], v);
    else t[k] = v;
  }
  return t;
};

const stage = createStage(document.getElementById('c'), { pixelRatio: 1 });
if (q.get('bench') !== '0') buildBench(stage.scene);

const runtime = new BenchRuntime(bench, { save: false });
deep(runtime.state.params, json('params'));
deep(runtime.state.ops, json('ops'));
runtime.sim.sanitize(runtime.state);
if (q.get('noise') === '0') runtime.setNoise(false);

const hotspots = [];
const view = bench.build({
  state: runtime.state,
  scene: stage.scene,
  hotspot: (spec) => { hotspots.push(spec); return spec; },
  readouts: () => runtime.readouts(),
});
stage.scene.add(view.group);

// 相机：以 bench.camera 为基准；?az / ?el（度）覆盖方位角 / 仰角，?zoom 拉近
const cam = bench.camera || { pos: [0, 40, 90], target: [0, 14, 0] };
const target = new THREE.Vector3(...cam.target);
const off = new THREE.Vector3(...cam.pos).sub(target);
const dist0 = off.length();
const az = q.has('az') ? (num('az', 0) * Math.PI) / 180 : Math.atan2(off.x, off.z);
const el = q.has('el') ? (num('el', 0) * Math.PI) / 180 : Math.asin(off.y / dist0);
const dist = dist0 / num('zoom', 1);
stage.controls.enabled = false;
stage.controls.target.copy(target);
stage.camera.position.set(target.x + dist * Math.cos(el) * Math.sin(az), target.y + dist * Math.sin(el), target.z + dist * Math.cos(el) * Math.cos(az));
stage.camera.lookAt(target);

const pointer = new Pointer({ stage, hotspots, state: runtime.state, tip: document.getElementById('tip'), onTouch: () => runtime.touched() });

function resize() {
  stage.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

// 预演 t 秒（不等真实时间）
for (let t = 0; t < num('t', 0); t += 1 / 240) runtime.sim.step(runtime.state, 1 / 240);
view.sync(runtime.state, 0);

const clock = new THREE.Clock();
let frames = 0;
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  runtime.step(dt);
  view.sync(runtime.state, dt);
  pointer.update();
  stage.render();
  if (++frames === 3) window.__ready = true;
  requestAnimationFrame(loop);
}
loop();

window.__bench = { THREE, stage, runtime, view, pointer, hotspots, bench };
```

- [ ] **Step 4: 写交互探针 `src/benches/_probe.js`**

探针是一块底板加四个可操作物体：单击按钮、水平面拖拽块、竖直面拖拽块、正对相机平面拖拽的小球。

```js
// 交互探针：验证 pointer.js 的单击与三种拖拽平面。文件以 _ 开头，不会被打包成正式预览页。
import * as THREE from 'three';
import { basePlate, mesh, roundedBoxGeometry, cylGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';

const sim = {
  createState: () => ({ params: {}, ops: { clicks: 0, x: 0, z: 0, bx: 0, y: 0, vy: 0, vz: 0 }, dyn: {}, t: 0 }),
  sanitize: (s) => s,
  step: (s, dt) => { s.t += dt; },
  reset: (s) => { Object.assign(s.ops, { clicks: 0, x: 0, z: 0, bx: 0, y: 0, vy: 0, vz: 0 }); },
  readouts: (s) => [
    { key: 'clicks', label: '点击次数', value: s.ops.clicks, unit: '', digits: 0 },
    { key: 'x', label: '水平拖拽 x', value: s.ops.x, unit: 'cm', digits: 1 },
    { key: 'z', label: '水平拖拽 z', value: s.ops.z, unit: 'cm', digits: 1 },
    { key: 'bx', label: '竖直拖拽 x', value: s.ops.bx, unit: 'cm', digits: 1 },
    { key: 'y', label: '竖直拖拽 y', value: s.ops.y, unit: 'cm', digits: 1 },
    { key: 'vy', label: '视角拖拽 y', value: s.ops.vy, unit: 'cm', digits: 1 },
    { key: 'vz', label: '视角拖拽 z', value: s.ops.vz, unit: 'cm', digits: 1 },
  ],
  capture: (s) => ({ ...s.ops }),
  conclude: () => ({ ok: true, text: '' }),
};

export default {
  id: '_probe',
  name: '交互探针',
  grade: '初中',
  goal: '',
  apparatus: [],
  steps: [],
  camera: { pos: [0, 30, 50], target: [0, 6, 0] },
  sim,
  controls: [],
  table: { columns: [{ key: 'clicks', label: '点击次数', digits: 0 }], capture: (s) => sim.capture(s) },
  charts: [],
  conclude: (rows) => sim.conclude(rows),

  build(ctx) {
    const group = new THREE.Group();
    const base = basePlate({ w: 44, d: 20, h: 1, screws: true });
    group.add(base);
    const top = base.userData.top;
    const start = { x: 0, z: 0, bx: 0, y: 0, vy: 0, vz: 0 };

    // 1) 单击按钮
    const button = mesh(cylGeometry(1.3, 1.2, 40), M.plastic(0xc8201f), { pos: [-14, top, 0], name: 'button' });
    group.add(button);
    ctx.hotspot({ object: button, kind: 'click', label: '按钮（单击）', onClick(s) { s.ops.clicks++; } });

    // 2) 水平面拖拽（xz）：记录 x、z 两个分量
    const blockA = mesh(roundedBoxGeometry(3, 2, 3, 0.15), M.wood(), { pos: [-4, top + 1, 4], name: 'blockA' });
    group.add(blockA);
    ctx.hotspot({
      object: blockA, kind: 'drag', plane: 'xz', label: '水平拖拽',
      onDrag(s, { delta, first }) {
        if (first) { start.x = s.ops.x; start.z = s.ops.z; }
        s.ops.x = start.x + delta.x;
        s.ops.z = start.z + delta.z;
      },
    });

    // 3) 竖直面拖拽（xy）：记录 x、y 两个分量
    const board = mesh(roundedBoxGeometry(8, 12, 0.6, 0.1), M.wood(0xb98a55), { pos: [8, top + 6, -6], name: 'board' });
    group.add(board);
    const blockB = mesh(roundedBoxGeometry(2.4, 2.4, 1.2, 0.12), M.plastic(0x1f56b0), { pos: [8, top + 4, -5.1], name: 'blockB' });
    group.add(blockB);
    ctx.hotspot({
      object: blockB, kind: 'drag', plane: 'xy', label: '竖直拖拽',
      onDrag(s, { delta, first }) {
        if (first) { start.bx = s.ops.bx; start.y = s.ops.y; }
        s.ops.bx = start.bx + delta.x;
        s.ops.y = start.y + delta.y;
      },
    });

    // 4) 正对相机的平面拖拽（view）：记录 y、z 两个分量
    const ball = mesh(new THREE.SphereGeometry(1.3, 32, 20), M.brass(), { pos: [17, top + 7, 2], name: 'ball' });
    group.add(ball);
    ctx.hotspot({
      object: ball, kind: 'drag', plane: 'view', label: '视角拖拽',
      onDrag(s, { delta, first }) {
        if (first) { start.vy = s.ops.vy; start.vz = s.ops.vz; }
        s.ops.vy = start.vy + delta.y;
        s.ops.vz = start.vz + delta.z;
      },
    });

    return {
      group,
      sync(s) {
        blockA.position.x = -4 + s.ops.x;
        blockA.position.z = 4 + s.ops.z;
        blockB.position.x = 8 + s.ops.bx;
        blockB.position.y = top + 4 + s.ops.y;
        ball.position.y = top + 7 + s.ops.vy;
        ball.position.z = 2 + s.ops.vz;
      },
      labels() { return []; },
    };
  },
};
```

- [ ] **Step 5: 构建预览页并截图看一眼**

```powershell
node tools/shot.mjs --bench _probe --out shots/probe-1.png --nobg
```

预期：`saved shots/probe-1.png`，无 `[pageerror]`。用 `read_image` 看：底板、红色按钮、木块、竖板上的蓝色块、黄铜小球都在画面里。

- [ ] **Step 6: 写 `tools/test-probe.mjs`**

```js
// 交互探针的端到端测试：真实鼠标事件验证 pointer.js
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = [
  process.env.CHROME_PATH,
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => p && fs.existsSync(p));
execFileSync(process.execPath, [path.join(root, 'build.mjs'), '--preview-only', '--only', '_probe'], { stdio: 'inherit' });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--allow-file-access-from-files', '--hide-scrollbars', '--mute-audio', '--window-size=1100,760'],
});
const errors = [];
let failed = false;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed = true;
};
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1100, height: 760, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console.error]', m.text()); } });
  await page.goto(pathToFileURL(path.join(root, 'dist/preview-_probe.html')).href + '?bench=0', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });

  const ops = () => page.evaluate(() => ({ ...window.__bench.runtime.state.ops }));
  /** 物体（或 '[x,y,z]' 世界坐标）加上世界偏移后在屏幕上的位置 */
  const screenOf = (name, offset = [0, 0, 0]) => page.evaluate((name, offset) => {
    const { THREE, stage, view } = window.__bench;
    const v = new THREE.Vector3();
    if (name.startsWith('[')) v.set(...JSON.parse(name));
    else view.group.getObjectByName(name).getWorldPosition(v);
    v.x += offset[0]; v.y += offset[1]; v.z += offset[2];
    v.project(stage.camera);
    const r = stage.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }, name, offset);
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
  };
  /** 按住物体，拖到"实际抓取点 + 世界偏移"对应的屏幕位置再松手 */
  const dragBy = async (name, offset) => {
    const from = await screenOf(name);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    const to = await page.evaluate((offset) => {
      const { THREE, stage, pointer } = window.__bench;
      const v = pointer.down.grab.clone().add(new THREE.Vector3(...offset)).project(stage.camera);
      const r = stage.renderer.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    }, offset);
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
  };
  const near = (a, b, tol = 0.08) => Math.abs(a - b) <= tol;

  // 单击
  const btn = await screenOf('button', [0, 1.2, 0]);
  await page.mouse.click(btn.x, btn.y);
  await page.mouse.click(btn.x, btn.y);
  check('单击按钮两次 → clicks = 2', (await ops()).clicks === 2);

  // 三种拖拽平面：各拖一个只属于自己平面的位移（从实际抓取点算起），两个分量都要对
  await dragBy('blockA', [3, 0, 2]);
  let o = await ops();
  check('水平面拖拽 (3, 0, 2)', near(o.x, 3) && near(o.z, 2), `x = ${o.x}, z = ${o.z}`);
  await dragBy('blockB', [2, 3, 0]);
  o = await ops();
  check('竖直面拖拽 (2, 3, 0)', near(o.bx, 2) && near(o.y, 3), `bx = ${o.bx}, y = ${o.y}`);
  const inView = await page.evaluate(() => {
    const { THREE, stage } = window.__bench;
    const n = stage.camera.getWorldDirection(new THREE.Vector3());
    const v = new THREE.Vector3(0, -n.z, n.y).normalize().multiplyScalar(3);   // 相机平面内、与视线垂直的 3 cm
    return [v.x, v.y, v.z];
  });
  await dragBy('ball', inView);
  o = await ops();
  check('正对相机平面拖拽 3 cm', near(o.vy, inView[1]) && near(o.vz, inView[2]), `vy = ${o.vy}, vz = ${o.vz}`);

  // 拖拽后再拖：位移是增量的
  await dragBy('blockA', [2, 0, 0]);
  check('再次拖拽 2 cm → 累计 5 cm', near((await ops()).x, 5), `x = ${(await ops()).x}`);

  // 移动不足 4 px 仍算点击；拖走不算
  await page.mouse.move(btn.x, btn.y);
  await page.mouse.down();
  await page.mouse.move(btn.x + 2, btn.y + 1);
  await page.mouse.up();
  check('按下后移动 2 px 仍算点击', (await ops()).clicks === 3);
  await drag(btn, { x: btn.x + 80, y: btn.y - 40 });
  check('按住拖走不算点击', (await ops()).clicks === 3);

  // 取消（pointercancel）不算点击
  await page.mouse.move(btn.x, btn.y);
  await page.mouse.down();
  await page.evaluate(() => document.getElementById('c').dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true })));
  await page.mouse.up();
  check('pointercancel 不算点击', (await ops()).clicks === 3);

  // 隐藏的热点不参与拾取
  const before = await ops();
  await page.evaluate(() => { window.__bench.view.group.getObjectByName('blockB').visible = false; });
  const b = await screenOf('blockB');
  await drag(b, { x: b.x + 60, y: b.y - 30 });
  check('隐藏的热点拖不动', JSON.stringify(await ops()) === JSON.stringify(before));
  await page.evaluate(() => { window.__bench.view.group.getObjectByName('blockB').visible = true; });

  // 隐藏的后代不参与拾取：把蓝色块挂到一个可见的组上、组注册为单击热点，再把蓝色块本身隐藏
  await page.evaluate(() => {
    const { THREE, view, hotspots } = window.__bench;
    const block = view.group.getObjectByName('blockB');
    const holder = new THREE.Group();
    holder.add(block);
    view.group.add(holder);
    hotspots.push({ object: holder, kind: 'click', label: '临时热点', onClick: (s) => { s.ops.clicks++; } });
    block.visible = false;
  });
  const hb = await screenOf('blockB');
  await page.mouse.click(hb.x, hb.y);
  check('隐藏的后代不参与拾取', (await ops()).clicks === 3);

  // 已移出场景的热点不参与拾取
  const rb = await screenOf('blockB');
  await page.evaluate(() => {
    const { view, hotspots } = window.__bench;
    const block = view.group.getObjectByName('blockB');
    hotspots.pop();
    block.visible = true;                 // 先恢复可见，单独验证"移出场景"
    block.removeFromParent();
  });
  const detached = await ops();
  await drag(rb, { x: rb.x + 60, y: rb.y - 30 });
  check('已移出场景的热点拖不动', JSON.stringify(await ops()) === JSON.stringify(detached));

  // 第二根手指被忽略：按住木块时，另一根手指点按钮不算点击
  const a2 = await screenOf('blockA');
  await page.mouse.move(a2.x, a2.y);
  await page.mouse.down();
  await page.evaluate((p) => {
    const c = document.getElementById('c');
    c.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, clientX: p.x, clientY: p.y, button: 0, bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, clientX: p.x, clientY: p.y, button: 0, bubbles: true }));
  }, btn);
  await page.mouse.up();
  check('第二根手指被忽略', (await ops()).clicks === 3);

  // 窗口失焦按取消收尾：按下不松手就失焦，不算点击，随后的松开也不起作用
  await page.mouse.move(btn.x, btn.y);
  await page.mouse.down();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.up();
  check('失焦不算点击', (await ops()).clicks === 3 && (await page.evaluate(() => window.__bench.pointer.down)) === null);

  // 悬停提示；离开画布后消失
  const a = await screenOf('blockA');
  await page.mouse.move(a.x, a.y);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const tip = await page.evaluate(() => ({ on: document.getElementById('tip').classList.contains('on'), text: document.getElementById('tip').textContent }));
  check('悬停显示提示', tip.on && tip.text === '水平拖拽', JSON.stringify(tip));
  await page.evaluate(() => document.getElementById('c').dispatchEvent(new PointerEvent('pointerleave', { pointerId: 1 })));
  check('离开画布后提示消失', (await page.evaluate(() => document.getElementById('tip').classList.contains('on'))) === false);

  // 点击空白处不改变任何东西
  const still = await ops();
  await page.mouse.click(8, 8);
  check('点击空白处无效果', JSON.stringify(await ops()) === JSON.stringify(still));

  check('没有页面错误', errors.length === 0, errors.join(' | '));
} catch (e) {
  failed = true;
  console.error('[test-probe error]', e.message);
} finally {
  await browser.close();
}
console.log(failed ? 'FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
```

- [ ] **Step 7: 运行探针测试**

```powershell
node tools/test-probe.mjs
```

预期：最后一行 `ALL PASSED`，退出码 0。若有 FAIL：读输出判断是 `pointer.js` 的问题还是测试脚本的问题（常见的是屏幕坐标算错——先单独截图确认点击位置落在物体上）。

- [ ] **Step 8: 提交**

```powershell
git add -A
git commit -m "feat: 预览页、热点交互（单击/三种拖拽平面）与交互探针测试"
```

---

### Task 5: 器材模型——支架、杠杆尺、钩码

**Files:**
- Create: `src/apparatus/stand.js`、`src/apparatus/lever-beam.js`、`src/apparatus/hook-weight.js`、`src/benches/_apparatus.js`（器材陈列页，开发用）

**Interfaces:**
- Consumes: `kit.js`、`materials.js`、`textures.js`（Task 1）。
- Produces:
  - `buildStand({ pivotY = 28 }) → Group`：原点在底座底面中心；`userData.pivotY`；刀承 V 形槽的槽底在 (0, pivotY, 0)。
  - `buildLeverBeam({ holes = [5, 10, 15, 20, 25] }) → Group` 与常量 `BEAM`：原点在支点（刀口）；尺身沿 X，中线在 y = −2.5；`userData.setNuts(nutL, nutR)`（cm，向右为正）；子对象命名 `nutL`、`nutR`。
  - `buildHookWeight() → Group` 与常量 `WEIGHT`：原点在挂点，向下延伸；`WEIGHT.pitch = 3.7`（串联间距）、`WEIGHT.bottomY = -2.95`。另导出配合尺寸 `HOOK = { arcR: 0.2, wireR: 0.07, eyeR: 0.3, eyeWireR: 0.07 }` 与 `eyeCenterY(hangY)`（羊眼圈心相对挂点的高度）。
  - `BEAM` 常量：`{ length: 60, height: 3, thick: 0.6, top: -1.0, holeY: -3.35, hangDrop: 4.66, nutMid: 32.5, nutY: -2.5, rodEnd: 35.2 }`——与内核的 `D_HANG = 0.0466 m` 对应。

- [ ] **Step 1: 写 `src/apparatus/stand.js`**

> **实现说明（以 `src/apparatus/*.js` 为准）**：本任务的最终代码与下面 Step 1–4 的代码块不同——支架的立柱立在尺身平面之后（轴线 z ≈ −2.7），顶端是黑色顶块加两根 45° 导轨合成的 V 形槽；支点刀半角 30°（留出 ±15° 倾斜余量），下面垫一块钢鞍板；钩码与羊眼共用 `hook-weight.js` 导出的 `HOOK` 配合尺寸与 `eyeCenterY()`；支点高度 28 cm。原因：Step 1 的立柱在 z = 0，会从尺身正中穿过。

```js
// 杠杆支架：铸铁底座 + 钢立柱 + 钢制刀承（顶面 V 形槽）。原点在底座底面中心，支点在 (0, pivotY, 0)。
import * as THREE from 'three';
import { mesh, slabGeometry, cylGeometry, latheGeometry, screw, labelPlate } from '../core/kit.js';
import { M } from '../core/materials.js';

export function buildStand({ pivotY = 28 } = {}) {
  const g = new THREE.Group();
  g.name = 'stand';
  const footH = 0.15;
  const baseH = 1.6;
  const baseTop = footH + baseH;

  // 底座：圆角铸铁板 + 橡胶脚垫 + 四角螺钉 + 铭牌
  g.add(mesh(slabGeometry(26, 16, baseH, { r: 1.4, fillet: 0.3 }), M.castIron(), { pos: [0, footH, 0], name: 'base' }));
  for (const [x, z] of [[-11.4, -6.4], [11.4, -6.4], [-11.4, 6.4], [11.4, 6.4]]) {
    g.add(mesh(cylGeometry(0.7, footH, 24), M.rubber(), { pos: [x, 0, z] }));
  }
  for (const [x, z] of [[-10.2, -5.2], [10.2, -5.2], [-10.2, 5.2], [10.2, 5.2]]) {
    const s = screw({ r: 0.28, h: 0.1 });
    s.position.set(x, baseTop - 0.01, z);
    s.rotation.y = x * 1.3 + z * 0.7;
    g.add(s);
  }
  const plate = labelPlate([{ text: '杠杆支架', size: 0.5 * 150, weight: 700 }], { w: 4.4, h: 1.0 });
  plate.position.set(0, baseTop + 0.004, 6.2);
  g.add(plate);

  // 立柱：法兰 + 钢柱 + 顶部锁紧环
  g.add(mesh(latheGeometry([[2.2, 0], [2.2, 0.3], [1.3, 0.7], [0.85, 0.8]], 48), M.castIron(), { pos: [0, baseTop, 0], name: 'flange' }));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const s = screw({ r: 0.2, h: 0.08 });
    s.position.set(Math.cos(a) * 1.7, baseTop + 0.29, Math.sin(a) * 1.7);
    g.add(s);
  }
  const blockH = 2.2;                        // 刀承高度
  const pillarTop = pivotY + 0.5 - blockH;   // 刀承底面 = 立柱顶面
  g.add(mesh(cylGeometry(0.85, pillarTop - baseTop, 48), M.steelBrushed(), { pos: [0, baseTop, 0], name: 'pillar' }));
  g.add(mesh(latheGeometry([[0.85, 0], [1.25, 0.05], [1.25, 0.55], [0.85, 0.6]], 48), M.brassKnurl(), { pos: [0, pillarTop - 1.6, 0], name: 'collar' }));

  // 刀承：带 V 形槽的钢块，槽底在 pivotY
  const shape = new THREE.Shape();
  shape.moveTo(-1.6, -blockH);
  shape.lineTo(1.6, -blockH);
  shape.lineTo(1.6, 0);
  shape.lineTo(0.55, 0);
  shape.lineTo(0, -0.5);
  shape.lineTo(-0.55, 0);
  shape.lineTo(-1.6, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 2.4, bevelEnabled: false });
  geo.translate(0, 0, -1.2);
  g.add(mesh(geo, M.steel(), { pos: [0, pivotY + 0.5, 0], name: 'knife-rest' }));

  g.userData.pivotY = pivotY;
  return g;
}
```

- [ ] **Step 2: 写 `src/apparatus/lever-beam.js`**

```js
// 杠杆尺：60 cm 木尺 + 顶端钢制支点刀 + 正反面厘米刻度（数字从中央向两端增大）+ 两侧挂孔 + 两端平衡螺母。
// 原点在支点（刀口），尺身沿 X；尺身中线在 y = −2.5。
import * as THREE from 'three';
import { mesh, roundedBoxGeometry, cylGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';
import { rulerTexture } from '../core/textures.js';

export const BEAM = {
  length: 60,       // 尺身长（cm）
  height: 3,        // 尺身高（cm）
  thick: 0.6,       // 尺身厚（cm）
  top: -1.0,        // 尺身上沿（相对支点，cm）
  holeY: -3.35,     // 挂孔高度（相对支点，cm）
  hangDrop: 4.66,   // 支点到挂点（羊眼最低点）的距离（cm）
  nutMid: 32.5,     // 平衡螺母中位（到支点的距离，cm）
  nutY: -2.5,       // 平衡螺母高度（相对支点，cm）
  rodEnd: 35.2,     // 螺杆末端（到支点的距离，cm）
};

export function buildLeverBeam({ holes = [5, 10, 15, 20, 25] } = {}) {
  const g = new THREE.Group();
  g.name = 'lever-beam';
  const { length: L, height: H, thick: T, top } = BEAM;
  const midY = top - H / 2;
  const bottom = top - H;

  // 尺身
  g.add(mesh(roundedBoxGeometry(L, H, T, 0.07), M.wood(), { pos: [0, midY, 0], name: 'body' }));

  // 正反两面的刻度
  const tex = rulerTexture({ length: L, height: H, maxLabel: 25 });   // 挂孔只到 25 cm；30 的数字会贴在尺身两端被切一半
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62 });
  mat.userData.own = true;
  for (const s of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(L, H), mat);
    p.position.set(0, midY, s * (T / 2 + 0.004));
    if (s < 0) p.rotation.y = Math.PI;
    p.receiveShadow = true;
    p.name = 'scale';
    g.add(p);
  }

  // 支点刀：三角形钢棱柱，刀口在原点，底边落在尺身上沿
  const tri = new THREE.Shape();
  tri.moveTo(-1.0, top);
  tri.lineTo(1.0, top);
  tri.lineTo(0, 0);
  tri.closePath();
  const knife = new THREE.ExtrudeGeometry(tri, { depth: 0.7, bevelEnabled: false });
  knife.translate(0, 0, -0.35);
  g.add(mesh(knife, M.steel(), { name: 'knife' }));

  // 挂孔：正反面的铜圈 + 深色孔；尺身下沿的羊眼
  for (const h of holes) {
    for (const s of [-1, 1]) {
      const x = s * h;
      for (const face of [1, -1]) {
        g.add(mesh(new THREE.TorusGeometry(0.3, 0.06, 10, 28), M.brass(), { pos: [x, BEAM.holeY, face * (T / 2 + 0.012)] }));
        g.add(mesh(new THREE.CircleGeometry(0.26, 24), M.blackMetal(), { pos: [x, BEAM.holeY, face * (T / 2 + 0.014)], rot: [0, face < 0 ? Math.PI : 0, 0], cast: false }));
      }
      g.add(mesh(cylGeometry(0.08, 0.25, 12), M.brass(), { pos: [x, bottom - 0.25, 0] }));
      g.add(mesh(new THREE.TorusGeometry(0.32, 0.07, 10, 32), M.brass(), { pos: [x, -BEAM.hangDrop + 0.32, 0] }));
    }
  }

  // 两端螺杆 + 平衡螺母
  const nuts = {};
  for (const s of [-1, 1]) {
    const len = BEAM.rodEnd - L / 2;
    g.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, len, 16).rotateZ(Math.PI / 2), M.steel(), { pos: [s * (L / 2 + len / 2), BEAM.nutY, 0], name: 'rod' }));
    g.add(mesh(new THREE.SphereGeometry(0.2, 16, 12), M.steel(), { pos: [s * BEAM.rodEnd, BEAM.nutY, 0] }));
    const nut = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.9, 40).rotateZ(Math.PI / 2), M.brassKnurl(), { pos: [s * BEAM.nutMid, BEAM.nutY, 0], name: s < 0 ? 'nutL' : 'nutR' });
    g.add(nut);
    nuts[s < 0 ? 'L' : 'R'] = nut;
  }
  g.userData.setNuts = (nutL, nutR) => {
    nuts.L.position.x = -BEAM.nutMid + nutL;
    nuts.R.position.x = BEAM.nutMid + nutR;
  };
  return g;
}
```

- [ ] **Step 3: 写 `src/apparatus/hook-weight.js`**

```js
// 50 g 钩码：钢挂钩 + 黄铜圆柱体 + 底部羊眼。原点在挂点（钩子挂着的钢丝中心），向下延伸。
import * as THREE from 'three';
import { mesh, tubeGeometry, latheGeometry, cylGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';
import { labelTexture, FONT_NUM } from '../core/textures.js';

export const WEIGHT = { pitch: 3.7, topY: -0.75, bottomY: -2.95, r: 0.8 };

export function buildHookWeight() {
  const g = new THREE.Group();
  g.name = 'hook-weight';

  // 挂钩：绕 X 轴的圆弧（在 YZ 平面内），前端向下接到钩码顶
  const pts = [];
  for (let a = 215; a >= 0; a -= 15) pts.push([0, 0.3 * Math.sin((a * Math.PI) / 180), 0.3 * Math.cos((a * Math.PI) / 180)]);
  pts.push([0, -0.5, 0.3], [0, -0.7, 0.14], [0, -0.75, 0]);
  g.add(mesh(tubeGeometry(pts, 0.07, { segments: 64, radial: 10 }), M.steel(), { name: 'hook' }));

  // 钩码体
  g.add(mesh(latheGeometry([[0.0001, -2.95], [0.68, -2.95], [0.8, -2.83], [0.8, -0.87], [0.68, -0.75], [0.0001, -0.75]], 40), M.brass(), { name: 'body' }));

  // 侧面的 "50g" 刻字（贴在圆柱面上的弧形片）
  const tex = labelTexture({ lines: [{ text: '50g', size: 84, weight: 700, font: FONT_NUM }], w: 256, h: 128, bg: null, fg: '#5a4316' });
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, metalness: 0.4, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.userData.own = true;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.806, 0.806, 0.7, 20, 1, true, -0.6, 1.2), mat);
  band.position.y = -1.85;
  band.name = 'label';
  g.add(band);

  // 底部羊眼：下一个钩码挂在它的最低点（y = −3.7）
  g.add(mesh(cylGeometry(0.08, 0.2, 12), M.brass(), { pos: [0, -3.15, 0] }));
  g.add(mesh(new THREE.TorusGeometry(0.3, 0.07, 10, 32), M.brass(), { pos: [0, -3.4, 0] }));

  g.userData.pitch = WEIGHT.pitch;
  return g;
}
```

- [ ] **Step 4: 写器材陈列页 `src/benches/_apparatus.js`**

```js
// 器材陈列（开发用）：把第一期的器材摆出来截图检查。文件以 _ 开头，不会被打包成正式预览页。
import * as THREE from 'three';
import { buildStand } from '../apparatus/stand.js';
import { buildLeverBeam } from '../apparatus/lever-beam.js';
import { buildHookWeight } from '../apparatus/hook-weight.js';

const sim = {
  createState: () => ({ params: {}, ops: {}, dyn: {}, t: 0 }),
  sanitize: (s) => s,
  step: (s, dt) => { s.t += dt; },
  reset: () => {},
  readouts: () => [],
  capture: () => ({}),
  conclude: () => ({ ok: true, text: '' }),
};

export default {
  id: '_apparatus',
  name: '器材陈列',
  grade: '初中',
  goal: '',
  apparatus: [],
  steps: [],
  camera: { pos: [0, 33, 110], target: [0, 16, 0] },
  sim,
  controls: [],
  table: { columns: [], capture: () => ({}) },
  charts: [],
  conclude: (rows) => sim.conclude(rows),
  build() {
    const group = new THREE.Group();
    const stand = buildStand({ pivotY: 25 });
    const beam = buildLeverBeam();
    beam.position.set(0, 28, 0);
    beam.userData.setNuts(-1.5, 1);
    group.add(stand, beam);
    for (let i = 0; i < 3; i++) {
      const w = buildHookWeight();
      w.position.set(-30, 29 - i * 3.7, 8);
      group.add(w);
    }
    return { group, sync() {}, labels() { return []; } };
  },
};
```

- [ ] **Step 5: 截图并看图**

```powershell
node tools/shot.mjs --bench _apparatus --out shots/apparatus-1.png --az 22 --el 16
node tools/shot.mjs --bench _apparatus --out shots/apparatus-2.png --az -28 --el 30 --zoom 1.5
node tools/shot.mjs --bench _apparatus --out shots/apparatus-3.png --az 0 --el 4 --zoom 2.6
```

用 `read_image` 逐张看，按下面的标准检查，不合格就改了再截：

- 支架：底座有圆角和脚垫，四角有螺钉，铭牌"杠杆支架"清晰；立柱从法兰升起；刀承的 V 形槽正对相机可见。
- 杠杆尺：木纹 + 刻度；1 cm 刻度线与 5 cm 数字清晰可读（第三张近景）；挂孔铜圈、羊眼环、两端螺杆与滚花螺母都在；支点刀立在尺身上沿中央，刀口落在 V 形槽里。
- 钩码：挂钩、圆柱体、"50g"刻字、底部羊眼；三个钩码首尾相接（上面钩码的钩子穿过下面钩码的羊眼）。
- 没有悬空、穿模、闪烁（z-fighting）、比例失真；颜色不过饱和。
- `[pageerror]` / `[console.error]` 为零。

- [ ] **Step 6: 提交**

```powershell
git add -A
git commit -m "feat: 器材模型——支架、杠杆尺、钩码"
```

---

### Task 6: 杠杆试验台（钩码模式）

**Files:**
- Create: `src/benches/lever.js`、`tools/test-lever.mjs`
- Modify: `src/benches/index.js`

**Interfaces:**
- Consumes: `sim/lever.js`（Task 2）、`BenchRuntime`/`Pointer`（Task 3、4）、器材（Task 5）。
- Produces:
  - `src/benches/lever.js` 默认导出 bench 模块（契约见规格 4.1），`id = 'lever'`，`camera = { pos: [0, 31, 128], target: [0, 16, 0] }`。
  - `build(ctx)` 返回 `{ group, sync(state), labels(state), setAnnotations(on) }`；`group` 里的命名对象：`stand`、`lever-beam`（含 `nutL`、`nutR`）、`chain-left`、`chain-right`。
  - `src/benches/index.js` 导出 `BENCHES`（10 项，`ready` 标记）与 `getBench(id)`。
  - `tools/test-lever.mjs`：全部通过退出码 0。

- [ ] **Step 1: 写 `src/benches/lever.js`**

```js
// 探究杠杆的平衡条件 —— 表现层：建模、热点、把内核状态同步到模型
import * as THREE from 'three';
import * as sim from '../sim/lever.js';
import { buildStand } from '../apparatus/stand.js';
import { buildLeverBeam, BEAM } from '../apparatus/lever-beam.js';
import { buildHookWeight, WEIGHT, HOOK, eyeCenterY } from '../apparatus/hook-weight.js';

const AMBER = 0xf0a63a;
const CYAN = 0x48cfe0;
const EYE = -eyeCenterY(-BEAM.hangDrop);                            // 羊眼中心在支点下方的距离（cm）
const HANG = HOOK.arcR - HOOK.wireR + HOOK.eyeR - HOOK.eyeWireR;    // 羊眼中心到挂点的距离（cm）
const fmt = (v, d) => String(Number(v.toFixed(d)));
const nearestHole = (v) => sim.HOLES.reduce((b, h) => (Math.abs(h - v) < Math.abs(b - v) ? h : b), sim.HOLES[0]);

export default {
  id: 'lever',
  name: '探究杠杆的平衡条件',
  grade: '初中',
  goal: '找出杠杆平衡时动力、动力臂、阻力、阻力臂之间的关系。',
  apparatus: ['杠杆尺', '钩码', '弹簧测力计'],
  steps: [
    '调节平衡螺母，使杠杆在水平位置平衡。',
    '在支点左侧挂钩码（阻力 F₁），记下钩码重和力臂 l₁。',
    '在支点右侧挂钩码（或用弹簧测力计拉），使杠杆在水平位置平衡，记下 F₂ 和 l₂。',
    '改变力和力臂，重复实验，至少记录 3 组数据。',
    '打开「数据」作图，点「得出结论」。',
  ],
  camera: { pos: [0, 31, 128], target: [0, 16, 0] },
  sim,
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
    { path: 'ops.left.n', label: '左侧钩码', kind: 'stepper', min: 0, max: sim.MAX_WEIGHTS, step: 1 },
    { path: 'ops.left.pos', label: '左侧位置', kind: 'choice', options: sim.HOLES, unit: 'cm' },
    { path: 'ops.right.n', label: '右侧钩码', kind: 'stepper', min: 0, max: sim.MAX_WEIGHTS, step: 1 },
    { path: 'ops.right.pos', label: '右侧位置', kind: 'choice', options: sim.HOLES, unit: 'cm' },
  ],
  table: {
    columns: [
      { key: 'F1', label: 'F₁', unit: 'N', digits: 2 },
      { key: 'l1', label: 'l₁', unit: 'cm', digits: 1 },
      { key: 'F2', label: 'F₂', unit: 'N', digits: 2 },
      { key: 'l2', label: 'l₂', unit: 'cm', digits: 1 },
      { key: 'M1', label: 'F₁l₁', unit: 'N·cm', digits: 2 },
      { key: 'M2', label: 'F₂l₂', unit: 'N·cm', digits: 2 },
      { key: 'status', label: '状态' },
    ],
    capture: (s, noise) => sim.capture(s, noise),
  },
  charts: [
    { title: 'F₁l₁ – F₂l₂', x: 'M2', y: 'M1', fit: 'origin', xLabel: 'F₂l₂ / (N·cm)', yLabel: 'F₁l₁ / (N·cm)', filter: (r) => r.status === '平衡' },
  ],
  conclude: (rows) => sim.conclude(rows),

  build(ctx) {
    const { state } = ctx;
    const group = new THREE.Group();
    group.name = 'lever';
    const stand = buildStand({ pivotY: sim.PIVOT_Y });
    const beam = buildLeverBeam({ holes: sim.HOLES });
    beam.position.set(0, sim.PIVOT_Y, 0);
    group.add(stand, beam);

    // 看不见的命中代理：把小的可操作部位放大
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const proxy = (geo, parent, x, y, z) => {
      const m = new THREE.Mesh(geo, hitMat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = false;
      parent.add(m);
      return m;
    };

    // ── 轻推：拖动尺面（先登记，挂孔/螺母的代理优先级更高）──
    const push = { a0: 0, th0: 0 };
    ctx.hotspot({
      object: beam, kind: 'drag', plane: 'xy', label: '杠杆（上下拖动轻推）',
      onDrag(s, { point, first }) {
        const a = Math.atan2(point.y - sim.PIVOT_Y, point.x);
        if (first) { push.a0 = a; push.th0 = s.dyn.theta; }
        s.dyn.theta = THREE.MathUtils.clamp(push.th0 + (a - push.a0), -sim.THETA_MAX, sim.THETA_MAX);
        s.dyn.omega = 0;
        s.dyn.held = true;
      },
      onEnd(s) { s.dyn.held = false; },
    });

    // ── 平衡螺母 ──
    const nutStart = { L: 0, R: 0 };
    for (const side of ['L', 'R']) {
      const key = side === 'L' ? 'nutL' : 'nutR';
      const hit = proxy(new THREE.SphereGeometry(1.3, 12, 8), beam.getObjectByName(key), 0, 0, 0);
      ctx.hotspot({
        object: hit, kind: 'drag', plane: 'xy', priority: 1, label: '平衡螺母（左右拖动）',
        onDrag(s, { delta, first }) {
          if (first) nutStart[side] = s.ops[key];
          s.ops[key] = nutStart[side] + delta.x * Math.cos(s.dyn.theta) + delta.y * Math.sin(s.dyn.theta);
        },
      });
    }

    // ── 挂孔：单击加钩码，右键或 Shift+单击减 ──
    for (const h of sim.HOLES) {
      for (const sgn of [-1, 1]) {
        const side = sgn < 0 ? 'left' : 'right';
        for (const face of [1, -1]) {
          const disc = proxy(new THREE.CircleGeometry(0.62, 16), beam, sgn * h, BEAM.holeY, face * (BEAM.thick / 2 + 0.06));
          if (face < 0) disc.rotation.y = Math.PI;
          ctx.hotspot({
            object: disc, kind: 'click', priority: 1,
            label: `${sgn < 0 ? '左' : '右'}侧挂孔 ${h} cm（单击：挂到这里；再点：加一个；右键：减一个）`,
            onClick(s, ev) {
              const w = s.ops[side];
              if (ev.button === 2 || ev.shiftKey) {
                w.n = Math.max(0, w.n - 1);
              } else if (w.n === 0 || w.pos !== h) {
                w.pos = h;                       // 钩码挪到这个孔；一个都没有就挂上一个
                if (w.n === 0) w.n = 1;
              } else {
                w.n = w.n >= sim.MAX_WEIGHTS ? 0 : w.n + 1;
              }
            },
          });
        }
      }
    }

    // ── 钩码：沿尺身拖动换孔，拖到本侧两端以外取下 ──
    const chains = {};
    const wStart = {};
    for (const [side, sgn] of [['left', -1], ['right', 1]]) {
      const g = new THREE.Group();
      g.name = `chain-${side}`;
      const items = [];
      for (let i = 0; i < sim.MAX_WEIGHTS; i++) {
        const w = buildHookWeight();
        g.add(w);
        items.push(w);
        ctx.hotspot({
          object: w, kind: 'drag', plane: 'xy', priority: 2, label: '钩码（沿尺身拖动换孔，拖到两端外取下）',
          onDrag(s, { delta, first }) {
            if (first) wStart[side] = s.ops[side].pos;
            const x = wStart[side] + sgn * (delta.x * Math.cos(s.dyn.theta) + delta.y * Math.sin(s.dyn.theta));
            if (x < 3 || x > 31) s.ops[side].n = 0;
            else s.ops[side].pos = nearestHole(x);
          },
        });
      }
      group.add(g);
      chains[side] = { g, items };
    }

    // ── 力臂标注：尺身上沿的两条色条 ──
    const bars = {};
    for (const [side, color] of [['left', AMBER], ['right', CYAN]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.16, 0.34), new THREE.MeshBasicMaterial({ color }));
      bar.position.set(0, BEAM.top + 0.12, 0);
      bar.castShadow = false;
      beam.add(bar);
      bars[side] = bar;
    }
    let annotations = true;

    /** 某侧挂点的世界坐标：羊眼中心随尺身转动，挂点在羊眼最低点 */
    function hangPoint(s, side, sgn) {
      const th = s.dyn.theta;
      const x = sgn * s.ops[side].pos;
      return { x: x * Math.cos(th) + EYE * Math.sin(th), y: sim.PIVOT_Y + x * Math.sin(th) - EYE * Math.cos(th) - HANG };
    }

    function sync(s) {
      beam.rotation.z = s.dyn.theta;
      beam.userData.setNuts(s.ops.nutL, s.ops.nutR);
      for (const [side, sgn] of [['left', -1], ['right', 1]]) {
        const w = s.ops[side];
        const { g, items } = chains[side];
        g.visible = w.n > 0;
        if (w.n) {
          const p = hangPoint(s, side, sgn);
          g.position.set(p.x, p.y, 0);
          items.forEach((m, i) => { m.visible = i < w.n; m.position.y = -i * WEIGHT.pitch; });
        }
        const bar = bars[side];
        bar.visible = annotations && w.n > 0;
        bar.scale.x = Math.max(0.001, w.pos);
        bar.position.x = (sgn * w.pos) / 2;
      }
    }

    /** 尺身局部坐标 → 世界坐标 */
    function beamPoint(s, x, y) {
      const c = Math.cos(s.dyn.theta);
      const sn = Math.sin(s.dyn.theta);
      return new THREE.Vector3(x * c - y * sn, sim.PIVOT_Y + x * sn + y * c, 0);
    }

    function labels(s) {
      const r = Object.fromEntries(ctx.readouts().map((x) => [x.key, x]));
      const out = [];
      for (const [side, sgn, fk, lk] of [['left', -1, 'F1', 'l1'], ['right', 1, 'F2', 'l2']]) {
        const w = s.ops[side];
        if (!w.n) continue;
        const p = hangPoint(s, side, sgn);
        out.push({ id: fk, text: `${r[fk].label} = ${fmt(r[fk].value, 2)} ${r[fk].unit}`, position: new THREE.Vector3(p.x, p.y - (w.n - 1) * WEIGHT.pitch + WEIGHT.bottomY - 0.9, 0) });
        out.push({ id: lk, text: `${r[lk].label} = ${fmt(r[lk].value, 1)} ${r[lk].unit}`, position: beamPoint(s, (sgn * w.pos) / 2, BEAM.top + 1.1) });
      }
      return out;
    }

    sync(state);
    return { group, sync, labels, setAnnotations(on) { annotations = !!on; } };
  },
};
```

- [ ] **Step 2: 写 `src/benches/index.js`**

```js
// 实验注册表：ready 为 true 的实验可以进入
import lever from './lever.js';

export const BENCHES = [
  { id: 'lever', name: '探究杠杆的平衡条件', grade: '初中', goal: '找出杠杆平衡时动力、动力臂、阻力、阻力臂之间的关系。', module: lever, ready: true },
  { id: 'friction', name: '探究影响滑动摩擦力大小的因素', grade: '初中', goal: '滑动摩擦力的大小与哪些因素有关？', ready: false },
  { id: 'incline', name: '探究斜面的机械效率', grade: '初中', goal: '斜面的机械效率与哪些因素有关？', ready: false },
  { id: 'buoyancy', name: '验证阿基米德原理', grade: '初中', goal: '浸在液体中的物体受到的浮力，与它排开的液体所受的重力有什么关系？', ready: false },
  { id: 'energy', name: '探究动能和势能的大小与哪些因素有关', grade: '初中', goal: '动能、重力势能的大小与哪些因素有关？', ready: false },
  { id: 'newton2', name: '探究加速度与力、质量的关系', grade: '高中', goal: '物体的加速度与它受到的力、它的质量有什么关系？', ready: false },
  { id: 'projectile', name: '探究平抛运动的特点', grade: '高中', goal: '平抛运动在水平方向和竖直方向各有什么规律？', ready: false },
  { id: 'pendulum', name: '探究单摆周期与哪些因素有关', grade: '高中', goal: '单摆的周期与摆长、振幅、摆球质量有什么关系？', ready: false },
  { id: 'mech-conservation', name: '验证机械能守恒定律', grade: '高中', goal: '物体下落时，减少的重力势能是否等于增加的动能？', ready: false },
  { id: 'momentum', name: '验证动量守恒定律', grade: '高中', goal: '碰撞前后，系统的总动量是否保持不变？', ready: false },
];

export const getBench = (id) => BENCHES.find((b) => b.id === id && b.ready)?.module || null;
```

- [ ] **Step 3: 截图并看图**

```powershell
node tools/shot.mjs --bench lever --out shots/lever-1.png
node tools/shot.mjs --bench lever --out shots/lever-2.png --az -30 --el 28 --zoom 1.5
node tools/shot.mjs --bench lever --out shots/lever-3.png --ops "{\"nutL\":-1.5,\"nutR\":-1.5,\"left\":{\"n\":2,\"pos\":10},\"right\":{\"n\":1,\"pos\":20}}" --t 6
```

用 `read_image` 看：默认视角下杠杆右端下沉约 8.5°、螺母在两端、刻度朝前；第三张里两侧钩码竖直挂在羊眼上、力臂色条在尺身上沿、杠杆水平。无悬空、穿模、报错。

- [ ] **Step 4: 写 `tools/test-lever.mjs`**

```js
// 杠杆试验台（预览页）的交互测试：真实鼠标与触摸事件
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = [
  process.env.CHROME_PATH,
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => p && fs.existsSync(p));
execFileSync(process.execPath, [path.join(root, 'build.mjs'), '--preview-only', '--only', 'lever'], { stdio: 'inherit' });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--allow-file-access-from-files', '--hide-scrollbars', '--mute-audio', '--window-size=1100,760'],
});
const errors = [];
let failed = false;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed = true;
};
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1100, height: 760, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console.error]', m.text()); } });
  await page.goto(pathToFileURL(path.join(root, 'dist/preview-lever.html')).href, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });

  const snap = () => page.evaluate(() => {
    const { runtime, view } = window.__bench;
    const r = runtime.readouts();
    return { ...runtime.state.ops, ...runtime.state.dyn, status: r.find((x) => x.key === 'status').text, F1: r.find((x) => x.key === 'F1').value, l1: r.find((x) => x.key === 'l1').value, F2: r.find((x) => x.key === 'F2').value, l2: r.find((x) => x.key === 'l2').value, nutLx: view.group.getObjectByName('nutL').position.x };
  });
  /** 命名物体（或尺身局部坐标 '[x,y,z]'）加世界偏移后的屏幕位置 */
  const screenOf = (name, offset = [0, 0, 0]) => page.evaluate((name, offset) => {
    const { THREE, stage, view } = window.__bench;
    const v = new THREE.Vector3();
    if (name.startsWith('[')) view.group.getObjectByName('lever-beam').localToWorld(v.set(...JSON.parse(name)));
    else view.group.getObjectByName(name).getWorldPosition(v);
    v.x += offset[0]; v.y += offset[1]; v.z += offset[2];
    v.project(stage.camera);
    const r = stage.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }, name, offset);
  const drag = async (from, to, { release = true } = {}) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 14 });
    if (release) await page.mouse.up();
  };
  const waitStatus = (want) => page.waitForFunction((want) => window.__bench.runtime.readouts().find((x) => x.key === 'status').text === want, { timeout: 30000, polling: 100 }, want);
  const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

  // 1) 初始：右端下沉
  await waitStatus('右端下沉');
  let s = await snap();
  check('初始右端下沉约 8.5°', s.theta < -0.13 && s.theta > -0.165, `θ = ${s.theta}`);

  // 2) 拖螺母调平：右螺母左移 1.5 cm，再左螺母左移 1.5 cm
  await drag(await screenOf('nutR'), await screenOf('nutR', [-1.5, 0, 0]));
  await waitStatus('右端下沉');
  s = await snap();
  check('右螺母左移 1.5 cm，倾角减小', near(s.nutR, -1.5) && s.theta > -0.13, `nutR = ${s.nutR}, θ = ${s.theta}`);
  await drag(await screenOf('nutL'), await screenOf('nutL', [-1.5, 0, 0]));
  await waitStatus('平衡');
  s = await snap();
  check('两个螺母各左移 1.5 cm → 平衡', near(s.nutL, -1.5) && near(s.nutR, -1.5) && Math.abs(s.theta) < 0.009, `θ = ${s.theta}`);

  // 3) 点击挂孔：左 10 cm 两个，右 20 cm 一个 → 平衡
  await page.mouse.click((await screenOf('[-10,-3.35,0.36]')).x, (await screenOf('[-10,-3.35,0.36]')).y);
  await page.mouse.click((await screenOf('[-10,-3.35,0.36]')).x, (await screenOf('[-10,-3.35,0.36]')).y);
  await page.mouse.click((await screenOf('[20,-3.35,0.36]')).x, (await screenOf('[20,-3.35,0.36]')).y);
  await waitStatus('平衡');
  s = await snap();
  check('点击挂孔挂钩码 → 2×10 cm 与 1×20 cm 平衡', s.left.n === 2 && s.left.pos === 10 && s.right.n === 1 && s.right.pos === 20 && s.F1 === 1 && s.l1 === 10 && s.F2 === 0.5 && s.l2 === 20, JSON.stringify(s));

  // 4) 右键减一个，左侧不平衡
  await page.mouse.click((await screenOf('[-10,-3.35,0.36]')).x, (await screenOf('[-10,-3.35,0.36]')).y, { button: 'right' });
  await waitStatus('右端下沉');
  check('右键减钩码', (await snap()).left.n === 1);

  // 5) 钩码拖动：左侧钩码往左拖 5 cm（10 → 15），再拖出杠杆外取下
  await page.mouse.click((await screenOf('[-10,-3.35,0.36]')).x, (await screenOf('[-10,-3.35,0.36]')).y);   // 补回 2 个
  await waitStatus('平衡');
  await drag(await screenOf('chain-left', [0, -1.85, 0]), await screenOf('chain-left', [-5, -1.85, 0]));
  await waitStatus('左端下沉');
  s = await snap();
  check('钩码沿尺身拖到 15 cm', s.left.n === 2 && s.left.pos === 15, JSON.stringify(s.left));
  await drag(await screenOf('chain-left', [0, -1.85, 0]), await screenOf('chain-left', [-25, -1.85, 0]));
  await waitStatus('右端下沉');
  check('拖到杠杆外取下', (await snap()).left.n === 0);

  // 6) 轻推：按住尺面向上拖 → 杠杆跟手；松手后回到平衡
  await page.mouse.click((await screenOf('[-10,-3.35,0.36]')).x, (await screenOf('[-10,-3.35,0.36]')).y);
  await page.mouse.click((await screenOf('[-10,-3.35,0.36]')).x, (await screenOf('[-10,-3.35,0.36]')).y);
  await waitStatus('平衡');
  await drag(await screenOf('[12,-2.2,0.3]'), await screenOf('[12,-2.2,0.3]', [0, 5, 0]), { release: false });
  s = await snap();
  check('轻推：按住时 held 且杠杆跟手', s.held === true && s.theta > 0.1, `θ = ${s.theta}`);
  await page.mouse.up();
  await waitStatus('平衡');
  s = await snap();
  check('轻推：松手后回到水平', s.held === false && Math.abs(s.theta) < 0.009, `θ = ${s.theta}`);

  // 7) 暂停时拖拽：螺母立即移动，动力学不动
  await page.evaluate(() => window.__bench.runtime.setRunning(false));
  const th0 = (await snap()).theta;
  await drag(await screenOf('nutL'), await screenOf('nutL', [-0.5, 0, 0]));
  s = await snap();
  check('暂停时拖螺母：ops 与模型立即更新，偏角不变', near(s.nutL, -2) && near(s.nutLx, -34.5) && s.theta === th0, `nutL = ${s.nutL}, nutLx = ${s.nutLx}`);
  await page.evaluate(() => window.__bench.runtime.setRunning(true));

  // 8) 触屏点击挂孔：把右侧钩码从 20 cm 挪到 15 cm
  await page.setViewport({ width: 1100, height: 760, deviceScaleFactor: 1, hasTouch: true });
  await new Promise((r) => setTimeout(r, 300));
  const p = await screenOf('[15,-3.35,0.36]');
  await page.touchscreen.tap(p.x, p.y);
  s = await snap();
  check('触屏点击挂孔：钩码挪到该孔', s.right.pos === 15 && s.right.n === 1, `right = ${JSON.stringify(s.right)}`);

  check('没有页面错误', errors.length === 0, errors.join(' | '));
} catch (e) {
  failed = true;
  console.error('[test-lever error]', e.message);
} finally {
  await browser.close();
}
console.log(failed ? 'FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
```

- [ ] **Step 5: 运行杠杆交互测试**

```powershell
node tools/test-lever.mjs
```

预期：最后一行 `ALL PASSED`。失败时先看是哪一步，再判断是 `lever.js` 的热点逻辑、几何坐标，还是测试脚本的屏幕坐标算错；不要为了通过而删断言。

- [ ] **Step 6: 提交**

```powershell
git add -A
git commit -m "feat: 杠杆试验台（钩码模式）+ 交互测试"
```

---

### Task 7: 首页、路由与试验台外壳

**Files:**
- Modify: `src/index.template.html`（完整骨架）、`src/styles.css`（完整样式）、`src/main.js`（完整入口）
- Create: `src/ui.js`、`tools/test-app.mjs`

**Interfaces:**
- Consumes: `BENCHES`、`getBench`（Task 6）；`BenchRuntime`（Task 3）；`Pointer`（Task 4）；`disposeTree`（Task 1）。
- Produces:
  - `window.__lab = { THREE, stage, app, ui, BENCHES }`。
  - `app` 字段：`bench, runtime, view, pointer, showLabels`；方法：`open(id) → boolean`、`close()`、`back()`、`applyViewOffset()`、`setView(name, instant?)`、`record()`、`reset()`、`toggleRun()`、`setTimeScale(k)`、`toggleLabels()`、`toggleNoise()`、`download(name, text, mime)`、`screenOf(name, offset)`。
  - `class UI({ stage, app })`：方法 `showHome()`、`showLab(bench, runtime, view)`、`onRuntime()`（运行时事件回调）、`update(dt)`、`toast(text, kind)`、`setView(name)`、`syncRun()`、`syncSpeed()`、`syncToggles()`、`toggleHelp(force?)`、`closeModals()`、getter `anyModalOpen`。
  - 页面元素 id：`home`、`cards-junior`、`cards-senior`、`lab`、`btn-back`、`lab-title`、`lab-grade`、`btn-record`、`btn-data`、`data-count`、`btn-reset`、`btn-help`、`panel`、`p-goal`、`p-steps`、`p-controls`、`p-readouts`、`p-conclusion`、`dockbar`、`btn-run`、`speed`、`views`、`btn-labels`、`btn-noise`、`labels`、`tip`、`toasts`、`data`（含 `data-close`、`data-hint`、`data-record`、`data-export`、`data-clear`、`data-chart`、`data-empty`、`data-table`、`data-thead`、`data-tbody`）、`help`（含 `help-close`）、`loading`。

- [ ] **Step 1: 写完整的 `src/index.template.html`**

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>3D 力学实验室</title>
<style>/*__INLINE_CSS__*/</style>
</head>
<body>
<div id="app">
  <canvas id="stage" tabindex="0" aria-label="3D 实验台"></canvas>
  <div class="vignette"></div>

  <!-- 首页 -->
  <section id="home" class="home" hidden>
    <header class="home-head">
      <h1>3D 力学实验室</h1>
      <p>在写实的 3D 试验台上做初高中力学实验：操作器材、读数、记录、作图、得出结论。</p>
    </header>
    <h2><span>初中</span><em>JUNIOR HIGH</em></h2>
    <div class="cards" id="cards-junior"></div>
    <h2><span>高中</span><em>SENIOR HIGH</em></h2>
    <div class="cards" id="cards-senior"></div>
    <footer class="home-foot">第一期开放：探究杠杆的平衡条件。其余实验敬请期待。</footer>
  </section>

  <!-- 试验台 -->
  <div id="lab" hidden>
    <header class="topbar panel" id="topbar">
      <button class="btn ghost" id="btn-back" title="返回实验列表">‹ 返回</button>
      <div class="title"><h1 id="lab-title"></h1><span class="tag" id="lab-grade"></span></div>
      <div class="spacer"></div>
      <button class="btn" id="btn-record" title="把当前读数记入数据表">记录</button>
      <button class="btn ghost" id="btn-data" title="查看数据表与图线">数据<em class="badge" id="data-count" hidden>0</em></button>
      <button class="btn ghost" id="btn-reset" title="把器材恢复原状（不清空数据）">重置</button>
      <button class="btn round" id="btn-help" title="操作说明 (H)" aria-label="操作说明">?</button>
    </header>

    <aside class="dock right panel" id="panel" aria-label="实验面板">
      <section id="p-goal"></section>
      <section id="p-steps"></section>
      <section id="p-controls"></section>
      <section id="p-readouts"></section>
      <section id="p-conclusion"></section>
    </aside>

    <nav class="dockbar panel" id="dockbar" aria-label="工具栏">
      <div class="group">
        <button class="btn" id="btn-run" title="开始 / 暂停 (空格)">暂停</button>
      </div>
      <div class="group seg" id="speed" role="radiogroup" aria-label="播放速度">
        <button data-speed="1" class="on" title="正常速度">1×</button>
        <button data-speed="0.25" title="慢放">0.25×</button>
      </div>
      <div class="group seg" id="views" role="radiogroup" aria-label="视角">
        <button data-view="front" class="on">正视</button>
        <button data-view="iso">斜视</button>
        <button data-view="top">俯视</button>
      </div>
      <div class="group">
        <button class="btn toggle on" id="btn-labels" title="显示 F、l 等标注 (L)">标注</button>
        <button class="btn toggle on" id="btn-noise" title="读数带一个分度以内的误差；关闭得到理想读数">读数误差</button>
      </div>
    </nav>

    <div class="labels" id="labels" aria-hidden="true"></div>
    <div class="tip" id="tip" role="tooltip"></div>
    <div class="toasts" id="toasts" aria-live="polite"></div>

    <div class="modal" id="data" hidden>
      <div class="modal-card data-card panel" role="dialog" aria-modal="true" aria-labelledby="data-title">
        <button class="btn round close" id="data-close" aria-label="关闭">×</button>
        <h2 id="data-title"><span>实验数据</span><em>DATA &amp; GRAPH</em></h2>
        <p class="modal-hint" id="data-hint"></p>
        <div class="data-actions">
          <button class="btn" id="data-record">记录一次</button>
          <button class="btn ghost" id="data-export">导出 CSV</button>
          <button class="btn ghost danger-text" id="data-clear">清空数据</button>
        </div>
        <div class="chart-wrap">
          <canvas id="data-chart" class="data-chart" aria-label="数据图线"></canvas>
          <div class="chart-empty" id="data-empty">还没有平衡的数据。先记录几组，再回来看图。</div>
        </div>
        <div class="table-wrap">
          <table id="data-table" aria-label="实验数据表">
            <thead id="data-thead"></thead>
            <tbody id="data-tbody"></tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="modal" id="help" hidden>
      <div class="modal-card panel" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <button class="btn round close" id="help-close" aria-label="关闭">×</button>
        <h2 id="help-title"><span>操作说明</span><em>HOW TO USE</em></h2>
        <div class="help-grid">
          <section>
            <h3>做实验</h3>
            <ul>
              <li><b>直接操作器材</b>：鼠标移到器材上会出提示。拖动平衡螺母、钩码；单击挂孔增减钩码；按住尺面上下拖动是"轻推"。</li>
              <li><b>右侧面板</b>：调节项与 3D 操作等价；读数实时刷新。</li>
              <li><b>记录</b>：点顶栏「记录」把当前读数记入数据表；「数据」里看表格和图线，可导出 CSV。</li>
              <li><b>得出结论</b>：数据够了以后点右侧的「得出结论」。</li>
              <li><b>读数误差</b>：底栏开关。打开时读数带一个分度以内的误差，更接近真实测量。钩码的重和力臂是计算值，不受影响；用弹簧测力计时才看得出区别。</li>
            </ul>
          </section>
          <section>
            <h3>视角与快捷键</h3>
            <ul class="keys">
              <li>空白处按住左键拖动：旋转视角；右键拖动：平移；滚轮：缩放。</li>
              <li><kbd>空格</kbd> 开始 / 暂停　<kbd>R</kbd> 重置器材</li>
              <li><kbd>1</kbd> 正视　<kbd>2</kbd> 斜视　<kbd>3</kbd> 俯视</li>
              <li><kbd>L</kbd> 标注　<kbd>H</kbd> 帮助　<kbd>Esc</kbd> 关闭弹窗</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  </div>

  <div class="loading" id="loading">
    <div class="loading-box">
      <div class="loading-title">3D 力学实验室</div>
      <div class="loading-bar"><i></i></div>
      <div class="loading-text">正在布置实验台…</div>
    </div>
  </div>
</div>
<script>/*__INLINE_JS__*/</script>
</body>
</html>
```

- [ ] **Step 2: 写完整的 `src/styles.css`**

读电路实验室的 `C:\Users\huangyicao\Downloads\circuit-lab-3d\src\styles.css`，把下面这些原样搬过来并按本页面结构改写（不用的选择器删掉）：`:root` 变量、`html/body`、`#app`、`#stage`、`.vignette`、`.panel`、`.btn` 及其变体（`ghost`、`round`、`icon`、`toggle`、`tool`、`close`、`danger-text`）、`.badge`、`.topbar`、`.spacer`、`.group`、`.seg`、`.dock`、`.dockbar`、`.modal`、`.modal-card`、`.modal-hint`、`.toasts`、`.toast`、`.tip`、`.labels`、`.loading`、`.help-grid`、`kbd`。在此之上补这些规则：

```css
:root { --dock-w: 340px; }
[hidden] { display: none !important; }

/* 首页 */
.home { position: absolute; inset: 0; z-index: 20; overflow-y: auto; padding: 56px 6vw 40px; background: linear-gradient(180deg, rgba(11,12,14,.80), rgba(11,12,14,.94)); }
.home-head h1 { margin: 0 0 10px; font: 600 34px/1.3 var(--font-serif); letter-spacing: .14em; }
.home-head p { margin: 0 0 36px; color: var(--muted); font-size: 14px; }
.home h2 { display: flex; align-items: baseline; gap: 10px; margin: 28px 0 14px; font-size: 15px; }
.home h2 em { font: 500 11px var(--font-num); letter-spacing: .22em; color: var(--dim); font-style: normal; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 18px; }
.card { display: grid; gap: 8px; padding: 14px; text-align: left; color: var(--text); font: inherit; background: var(--glass); border: 1px solid var(--line); border-radius: var(--radius); cursor: pointer; transition: border-color .15s, transform .15s; }
.card:not(:disabled):hover { border-color: var(--amber); transform: translateY(-2px); }
.card:disabled { opacity: .45; cursor: default; }
.card .thumb { display: grid; place-items: center; aspect-ratio: 3 / 2; border-radius: 10px; overflow: hidden; background: #101114; }
.card .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.card .thumb i { color: var(--dim); font-style: normal; letter-spacing: .2em; }
.card .name { font-size: 15px; font-weight: 600; }
.card .goal { color: var(--muted); font-size: 12.5px; line-height: 1.55; }
.home-foot { margin-top: 34px; color: var(--dim); font-size: 12px; }

/* 试验台 */
.topbar .title { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.topbar .title h1 { margin: 0; font: 600 16px/1.3 var(--font-serif); letter-spacing: .06em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tag { padding: 1px 8px; border-radius: 999px; border: 1px solid var(--line-strong); color: var(--amber); font-size: 11px; white-space: nowrap; }
.dock.right { top: 80px; right: 14px; bottom: 84px; width: var(--dock-w); overflow-y: auto; padding: 4px 16px 14px; }
.dock section { padding: 12px 0; border-top: 1px solid var(--line); }
.dock section:first-child { border-top: 0; }
.dock h2 { display: flex; align-items: baseline; justify-content: space-between; margin: 0 0 8px; font-size: 13px; }
.dock h2 em { font: 500 10px var(--font-num); letter-spacing: .2em; color: var(--dim); font-style: normal; }
.dock p { margin: 0 0 6px; }
.muted { color: var(--muted); }
.steps { margin: 0; padding-left: 20px; display: grid; gap: 6px; }
.steps label { display: flex; gap: 8px; align-items: flex-start; cursor: pointer; }
.steps input { margin-top: 3px; accent-color: var(--amber); }
.steps input:checked + span { color: var(--dim); text-decoration: line-through; }
.field { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 10px; margin: 8px 0; }
.field-label { color: var(--muted); }
.field select, .field input[type="range"] { min-width: 130px; }
.field select { padding: 4px 8px; color: var(--text); background: #17191d; border: 1px solid var(--line-strong); border-radius: 8px; font: inherit; }
.stepper { display: inline-flex; align-items: center; gap: 6px; }
.stepper button { width: 26px; height: 26px; color: var(--text); background: #17191d; border: 1px solid var(--line-strong); border-radius: 8px; font: 600 15px/1 var(--font-num); cursor: pointer; }
.stepper button:hover { border-color: var(--amber); }
.stepper output { min-width: 22px; text-align: center; font: 600 14px var(--font-num); }
.readouts { display: grid; grid-template-columns: auto 1fr; gap: 4px 14px; margin: 0; }
.readouts dt { color: var(--muted); }
.readouts dd { margin: 0; text-align: right; font: 600 14px var(--font-num); }
.readouts dd.ok { color: var(--green); }
.readouts dd.warn { color: var(--amber); }
.readouts dd.wait { color: var(--cyan); }
.conclusion { margin: 10px 0 0; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); color: var(--muted); line-height: 1.6; }
.conclusion.ok { border-color: rgba(88,201,139,.5); color: var(--text); background: rgba(88,201,139,.08); }
.conclusion.fail { border-color: rgba(240,166,58,.5); color: var(--text); background: rgba(240,166,58,.08); }

/* 浮标 */
.labels .label { position: absolute; left: 0; top: 0; padding: 2px 8px; border-radius: 999px; background: rgba(17,18,21,.84); border: 1px solid var(--line-strong); font: 600 12px/1.5 var(--font-num); white-space: nowrap; pointer-events: none; will-change: transform; }

/* 数据弹窗 */
.data-card { width: min(920px, 92vw); max-height: 90vh; overflow-y: auto; }
.data-actions { display: flex; gap: 8px; margin: 10px 0; }
.chart-wrap { position: relative; min-height: 300px; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
.data-chart { display: block; width: 100%; height: 300px; }
.chart-empty { position: absolute; inset: 0; display: grid; place-items: center; color: var(--dim); }
.table-wrap { margin-top: 12px; overflow-x: auto; }
#data-table { width: 100%; border-collapse: collapse; font: 13px var(--font-num); }
#data-table th, #data-table td { padding: 6px 10px; text-align: right; border-bottom: 1px solid var(--line); white-space: nowrap; }
#data-table th { color: var(--muted); font-weight: 500; }
#data-table td:first-child, #data-table th:first-child { text-align: left; color: var(--dim); }
#data-table td.warn { color: var(--amber); }
#data-table tr.empty td { text-align: center; color: var(--dim); padding: 18px; }
.row-del { width: 22px; height: 22px; color: var(--dim); background: none; border: 0; border-radius: 6px; cursor: pointer; font-size: 15px; line-height: 1; }
.row-del:hover { color: var(--red); background: rgba(255,93,79,.12); }

@media (max-width: 900px) { :root { --dock-w: 280px; } .topbar .title h1 { font-size: 14px; } }
```

浮标（`.labels`）在电路实验室里是 `position: absolute; inset: 0; pointer-events: none;` 的容器，`.label` 的定位用 `transform`——照搬。

- [ ] **Step 3: 写完整的 `src/main.js`**

```js
// 3D 力学实验室 —— 入口：首页/试验台路由、试验台会话、主循环
import * as THREE from 'three';
import { createStage } from './core/stage.js';
import { buildBench } from './core/bench.js';
import { disposeTree } from './core/kit.js';
import { BenchRuntime } from './core/runtime.js';
import { Pointer } from './core/pointer.js';
import { BENCHES, getBench } from './benches/index.js';
import { UI } from './ui.js';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const HOME_VIEW = { pos: [0, 88, 118], target: [0, 0, 2] };

const canvas = document.getElementById('stage');
let stage;
try {
  stage = createStage(canvas);
} catch (e) {
  document.querySelector('#loading .loading-text').textContent = '这个浏览器不支持 WebGL2，无法显示 3D 实验台。请换用新版 Chrome 或 Edge。';
  throw e;
}
buildBench(stage.scene);

let tween = null;
function fly(pos, target, dur = 0.8) {
  tween = { t: 0, dur, p0: stage.camera.position.clone(), p1: new THREE.Vector3(...pos), t0: stage.controls.target.clone(), t1: new THREE.Vector3(...target) };
}
stage.controls.addEventListener('start', () => (tween = null));

const app = {
  stage,
  bench: null,
  runtime: null,
  view: null,
  pointer: null,
  showLabels: true,

  /** 进入某个试验台；id 不可用时返回 false */
  open(id) {
    const bench = getBench(id);
    if (!bench) return false;
    app.close();
    const runtime = new BenchRuntime(bench);
    const hotspots = [];
    const view = bench.build({
      state: runtime.state,
      scene: stage.scene,
      hotspot: (spec) => { hotspots.push(spec); return spec; },
      readouts: () => runtime.readouts(),
    });
    stage.scene.add(view.group);
    const pointer = new Pointer({ stage, hotspots, state: runtime.state, tip: document.getElementById('tip'), onTouch: () => runtime.touched() });
    app.bench = bench;
    app.runtime = runtime;
    app.view = view;
    app.pointer = pointer;
    runtime.on(() => ui.onRuntime());
    if (location.hash !== `#exp=${id}`) history.replaceState(null, '', `#exp=${id}`);
    ui.showLab(bench, runtime, view);
    app.applyViewOffset();
    app.setView('front', true);
    return true;
  },

  /** 离开当前试验台：释放模型、热点与存档定时器 */
  close() {
    if (!app.view) return;
    app.pointer.dispose();
    app.view.group.removeFromParent();
    disposeTree(app.view.group);
    app.runtime.flush();
    app.bench = app.runtime = app.view = app.pointer = null;
  },

  back() {
    app.close();
    stage.camera.clearViewOffset();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    fly(HOME_VIEW.pos, HOME_VIEW.target);
    ui.showHome();
  },

  /** 右侧面板占掉的宽度：把画面中心左移半个面板宽，让器材居中在空白区域 */
  applyViewOffset() {
    const dock = document.getElementById('panel');
    const dw = dock ? dock.getBoundingClientRect().width : 0;
    stage.camera.setViewOffset(stage.width, stage.height, dw / 2, 0, stage.width, stage.height);
  },

  setView(name, instant = false) {
    if (!app.bench) return;
    const cam = app.bench.camera;
    const target = new THREE.Vector3(...cam.target);
    const off = new THREE.Vector3(...cam.pos).sub(target);
    const dist = off.length();
    const az0 = Math.atan2(off.x, off.z);
    const el0 = Math.asin(off.y / dist);
    const az = name === 'iso' ? az0 + (35 * Math.PI) / 180 : az0;
    const el = name === 'top' ? (85 * Math.PI) / 180 : name === 'iso' ? (25 * Math.PI) / 180 : el0;
    const pos = [target.x + dist * Math.cos(el) * Math.sin(az), target.y + dist * Math.sin(el), target.z + dist * Math.cos(el) * Math.cos(az)];
    if (instant) {
      tween = null;
      stage.camera.position.set(...pos);
      stage.controls.target.copy(target);
    } else fly(pos, target.toArray());
    ui.setView(name);
  },

  record() {
    if (!app.runtime) return;
    app.runtime.record();
    ui.toast(`已记录第 ${app.runtime.rows.length} 组数据。`);
  },

  reset() {
    if (!app.runtime) return;
    app.runtime.reset();
    ui.toast('器材已恢复原状。');
  },

  toggleRun() {
    if (app.runtime) app.runtime.setRunning(!app.runtime.running);
  },

  setTimeScale(k) {
    if (app.runtime) app.runtime.setTimeScale(k);
  },

  toggleLabels() {
    app.showLabels = !app.showLabels;
    ui.syncToggles();
  },

  toggleNoise() {
    if (app.runtime) app.runtime.setNoise(!app.runtime.noise);
  },

  /** 触发浏览器下载 */
  download(name, text, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  /** 测试用：命名物体（或杠杆尺局部坐标 '[x,y,z]'）加世界偏移后的屏幕位置 */
  screenOf(name, offset = [0, 0, 0]) {
    const v = new THREE.Vector3();
    if (name.startsWith('[')) app.view.group.getObjectByName('lever-beam').localToWorld(v.set(...JSON.parse(name)));
    else app.view.group.getObjectByName(name).getWorldPosition(v);
    v.x += offset[0]; v.y += offset[1]; v.z += offset[2];
    v.project(stage.camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  },
};

const ui = new UI({ stage, app });

function route() {
  const m = /^#exp=([\w-]+)$/.exec(location.hash);
  if (!(m && app.open(m[1]))) app.back();
}
window.addEventListener('hashchange', route);

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLElement && e.target.matches('input, select, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    ui.closeModals();
    return;
  }
  if (!app.runtime || ui.anyModalOpen) return;
  if (k === ' ') {
    e.preventDefault();
    app.toggleRun();
  } else if (k === 'r') app.reset();
  else if (k === 'l') app.toggleLabels();
  else if (k === 'h' || k === '?') ui.toggleHelp();
  else if (k === '1') app.setView('front');
  else if (k === '2') app.setView('iso');
  else if (k === '3') app.setView('top');
});

window.addEventListener('pagehide', () => app.runtime?.flush());

function resize() {
  stage.setSize(window.innerWidth, window.innerHeight);
  if (app.runtime) app.applyViewOffset();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let frames = 0;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / tween.dur);
    const k = ease(tween.t);
    stage.camera.position.lerpVectors(tween.p0, tween.p1, k);
    stage.controls.target.lerpVectors(tween.t0, tween.t1, k);
    if (tween.t >= 1) tween = null;
  }
  if (app.runtime) {
    app.runtime.step(dt);
    app.view.sync(app.runtime.state, dt);
    app.view.setAnnotations?.(app.showLabels);
    app.pointer.update();
  }
  ui.update(dt);
  stage.render();
  if (++frames === 2) {
    document.getElementById('loading').classList.add('done');
    window.__ready = true;
  }
  requestAnimationFrame(frame);
}

route();
requestAnimationFrame(frame);
window.__lab = { THREE, stage, app, ui, BENCHES };
```

- [ ] **Step 4: 写 `src/ui.js`（外壳部分；右侧面板与数据弹窗在 Task 8 补）**

```js
// 界面：首页、顶栏、底栏、浮标、提示、弹窗
import { BENCHES } from './benches/index.js';
import { BenchRuntime } from './core/runtime.js';
import { disposeTree } from './core/kit.js';

const $ = (s, root = document) => root.querySelector(s);
const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

export class UI {
  constructor({ stage, app }) {
    this.stage = stage;
    this.app = app;
    this.bench = null;
    this.runtime = null;
    this.view = null;
    this.tags = new Map();
    this.liveTimer = 0;
    this.home = $('#home');
    this.lab = $('#lab');
    this.labelsBox = $('#labels');
    this.toasts = $('#toasts');
    this.cardsBuilt = false;
    this._bind();
  }

  get anyModalOpen() {
    return [...document.querySelectorAll('.modal')].some((m) => !m.hidden);
  }

  _bind() {
    $('#btn-back').addEventListener('click', () => this.app.back());
    $('#btn-record').addEventListener('click', () => this.app.record());
    $('#btn-reset').addEventListener('click', () => this.app.reset());
    $('#btn-run').addEventListener('click', () => this.app.toggleRun());
    $('#btn-labels').addEventListener('click', () => this.app.toggleLabels());
    $('#btn-noise').addEventListener('click', () => this.app.toggleNoise());
    $('#btn-help').addEventListener('click', () => this.toggleHelp());
    $('#help-close').addEventListener('click', () => this.toggleHelp(false));
    for (const b of document.querySelectorAll('#speed button')) {
      b.addEventListener('click', () => {
        this.app.setTimeScale(Number(b.dataset.speed));
        this.syncSpeed();
      });
    }
    for (const b of document.querySelectorAll('#views button')) b.addEventListener('click', () => this.app.setView(b.dataset.view));
    for (const m of document.querySelectorAll('.modal')) m.addEventListener('pointerdown', (e) => { if (e.target === m) m.hidden = true; });
  }

  // ───────────── 首页 ─────────────

  showHome() {
    this.bench = this.runtime = this.view = null;
    this.lab.hidden = true;
    this.home.hidden = false;
    this._clearTags();
    if (!this.cardsBuilt) {
      this._buildCards();
      this.cardsBuilt = true;
    }
  }

  _buildCards() {
    for (const [grade, box] of [['初中', $('#cards-junior')], ['高中', $('#cards-senior')]]) {
      box.innerHTML = '';
      for (const b of BENCHES.filter((x) => x.grade === grade)) {
        const card = el('button', `card${b.ready ? '' : ' soon'}`);
        card.type = 'button';
        card.dataset.id = b.id;
        card.disabled = !b.ready;
        card.innerHTML = `<span class="thumb">${b.ready ? '<img alt="">' : '<i>敬请期待</i>'}</span><span class="name">${b.name}</span><span class="goal">${b.goal}</span>`;
        if (b.ready) card.addEventListener('click', () => this.app.open(b.id));
        box.appendChild(card);
      }
    }
    this._renderThumbs();
  }

  /** 用 3D 舞台给每个可用的试验台拍一张缩略图 */
  _renderThumbs() {
    for (const b of BENCHES) {
      if (!b.ready) continue;
      const runtime = new BenchRuntime(b.module, { save: false });
      for (let i = 0; i < 720; i++) runtime.sim.step(runtime.state, 1 / 240);   // 预演 3 s，让器材处于自然状态
      const view = b.module.build({ state: runtime.state, scene: this.stage.scene, hotspot: (s) => s, readouts: () => runtime.readouts() });
      view.sync(runtime.state, 0);
      const url = this.stage.thumbnail(view.group, { w: 360, h: 240 });
      view.group.removeFromParent();
      disposeTree(view.group);
      const img = $(`.card[data-id="${b.id}"] img`);
      if (img) img.src = url;
    }
  }

  // ───────────── 试验台 ─────────────

  showLab(bench, runtime, view) {
    this.bench = bench;
    this.runtime = runtime;
    this.view = view;
    this.home.hidden = true;
    this.lab.hidden = false;
    $('#lab-title').textContent = bench.name;
    $('#lab-grade').textContent = bench.grade;
    this._clearTags();
    this.setView('front');
    this.syncRun();
    this.syncSpeed();
    this.syncToggles();
    this.onRuntime();
  }

  /** 运行时每次发事件都会调用 */
  onRuntime() {
    const n = this.runtime ? this.runtime.rows.length : 0;
    const badge = $('#data-count');
    badge.hidden = n === 0;
    badge.textContent = String(n);
    this.syncRun();
    this.syncToggles();
  }

  syncRun() {
    const b = $('#btn-run');
    const running = !this.runtime || this.runtime.running;
    b.textContent = running ? '暂停' : '开始';
    b.classList.toggle('on', !running);
  }

  syncSpeed() {
    const k = this.runtime ? this.runtime.timeScale : 1;
    for (const b of document.querySelectorAll('#speed button')) b.classList.toggle('on', Number(b.dataset.speed) === k);
  }

  syncToggles() {
    $('#btn-labels').classList.toggle('on', this.app.showLabels);
    $('#btn-noise').classList.toggle('on', !this.runtime || this.runtime.noise);
  }

  setView(name) {
    for (const b of document.querySelectorAll('#views button')) b.classList.toggle('on', b.dataset.view === name);
  }

  toggleHelp(force) {
    const m = $('#help');
    m.hidden = !(force ?? m.hidden);
  }

  closeModals() {
    for (const m of document.querySelectorAll('.modal')) m.hidden = true;
  }

  toast(text, kind = '') {
    const t = el('div', `toast ${kind}`);
    t.textContent = text;
    this.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2400);
    setTimeout(() => t.remove(), 2800);
  }

  // ───────────── 3D 浮标 ─────────────

  _clearTags() {
    for (const tag of this.tags.values()) tag.remove();
    this.tags.clear();
  }

  _updateLabels() {
    const { view, runtime, showLabels } = this.app;
    if (!view || !showLabels) {
      this.labelsBox.hidden = true;
      return;
    }
    this.labelsBox.hidden = false;
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    const seen = new Set();
    for (const l of view.labels(runtime.state)) {
      seen.add(l.id);
      let tag = this.tags.get(l.id);
      if (!tag) {
        tag = el('div', 'label');
        this.labelsBox.appendChild(tag);
        this.tags.set(l.id, tag);
      }
      const v = l.position.clone().project(this.stage.camera);
      const x = r.left + ((v.x + 1) / 2) * r.width;
      const y = r.top + ((1 - v.y) / 2) * r.height;
      if (v.z > 1 || x < 0 || y < 0 || x > r.width || y > r.height) {
        tag.hidden = true;
        continue;
      }
      tag.hidden = false;
      if (tag.textContent !== l.text) tag.textContent = l.text;
      tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
    }
    for (const [id, tag] of this.tags) {
      if (!seen.has(id)) {
        tag.remove();
        this.tags.delete(id);
      }
    }
  }

  update(dt) {
    this._updateLabels();
  }
}
```

- [ ] **Step 5: 写 `tools/test-app.mjs`（外壳部分）**

```js
// 完整应用的端到端测试（外壳）
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = [
  process.env.CHROME_PATH,
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => p && fs.existsSync(p));
execFileSync(process.execPath, [path.join(root, 'build.mjs')], { stdio: 'inherit' });
const url = pathToFileURL(path.join(root, 'dist/index.html')).href;
fs.mkdirSync(path.join(root, 'shots'), { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--allow-file-access-from-files', '--hide-scrollbars', '--mute-audio', '--window-size=1440,900'],
});
const errors = [];
let failed = false;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed = true;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console.error]', m.text()); } });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  const lab = (fn, ...a) => page.evaluate(fn, ...a);

  // 首页
  const cards = await page.$$eval('.card', (els) => els.map((e) => ({ id: e.dataset.id, disabled: e.disabled })));
  check('首页 10 张卡片，9 张置灰', cards.length === 10 && cards.filter((c) => c.disabled).length === 9, JSON.stringify(cards));
  check('杠杆卡片有缩略图', await page.$eval('.card[data-id="lever"] img', (img) => img.src.startsWith('data:image/png') && img.naturalWidth > 0));
  await page.screenshot({ path: path.join(root, 'shots/app-home.png') });

  // 进入杠杆
  await page.click('.card[data-id="lever"]');
  await page.waitForFunction(() => !document.getElementById('lab').hidden);
  check('地址栏带 #exp=lever', (await lab(() => location.hash)) === '#exp=lever');
  check('标题', (await page.$eval('#lab-title', (e) => e.textContent)) === '探究杠杆的平衡条件');
  await page.waitForFunction(() => window.__lab.app.runtime.readouts().find((x) => x.key === 'status').text === '右端下沉', { timeout: 30000 });
  await page.screenshot({ path: path.join(root, 'shots/app-lab.png') });

  // 开始 / 暂停 / 空格
  await page.click('#btn-run');
  check('点「暂停」后停止', (await lab(() => window.__lab.app.runtime.running)) === false && (await page.$eval('#btn-run', (e) => e.textContent)) === '开始');
  await page.keyboard.press('Space');
  check('空格恢复运行', (await lab(() => window.__lab.app.runtime.running)) === true);

  // 速度、视角、开关
  await page.click('#speed button[data-speed="0.25"]');
  check('慢放', (await lab(() => window.__lab.app.runtime.timeScale)) === 0.25);
  const p0 = await lab(() => window.__lab.stage.camera.position.toArray());
  await page.click('#views button[data-view="iso"]');
  await sleep(1300);
  const p1 = await lab(() => window.__lab.stage.camera.position.toArray());
  check('切到斜视', Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) > 20, `${p0} → ${p1}`);
  await page.click('#views button[data-view="front"]');
  await page.click('#btn-labels');
  await sleep(200);
  check('关标注后浮标隐藏', (await lab(() => window.__lab.app.showLabels)) === false && (await page.$eval('#labels', (e) => e.hidden)) === true);
  await page.click('#btn-labels');
  await page.click('#btn-noise');
  check('关读数误差', (await lab(() => window.__lab.app.runtime.noise)) === false);

  // 帮助弹窗与 Esc
  await page.keyboard.press('h');
  check('H 打开帮助', (await page.$eval('#help', (e) => e.hidden)) === false);
  await page.keyboard.press('Escape');
  check('Esc 关闭弹窗', (await page.$eval('#help', (e) => e.hidden)) === true);

  // 返回
  await page.click('#btn-back');
  check('返回首页，场景里没有杠杆模型', (await page.$eval('#home', (e) => e.hidden)) === false && (await lab(() => window.__lab.stage.scene.children.filter((c) => c.name === 'lever').length)) === 0);

  // 未知实验回到首页
  await page.goto(`${url}#exp=nope`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  check('未知的 #exp 回到首页', (await page.$eval('#home', (e) => e.hidden)) === false && (await lab(() => location.hash)) === '');

  check('没有页面错误', errors.length === 0, errors.join(' | '));
} catch (e) {
  failed = true;
  console.error('[test-app error]', e.message);
} finally {
  await browser.close();
}
console.log(failed ? 'FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
```

- [ ] **Step 6: 构建、运行、看图**

```powershell
npm run build
node tools/test-app.mjs
```

预期：`ALL PASSED`。再用 `read_image` 看 `shots/app-home.png` 与 `shots/app-lab.png`：

- 首页：标题、两组卡片、杠杆卡片有 3D 缩略图，其余 9 张置灰显示"敬请期待"；排版整齐，没有溢出。
- 试验台：顶栏、右侧面板（Task 8 之前是空的）、底栏就位；杠杆居中在面板左侧的空白区域，没有被面板挡住；浮标 F₁、l₁ 等显示在正确位置（此时没有钩码，所以没有浮标）。
- 不合格就改 CSS 再截图。

- [ ] **Step 7: 提交**

```powershell
git add -A
git commit -m "feat: 首页、路由与试验台外壳（顶栏/底栏/浮标/提示）"
```

---

### Task 8: 右侧面板与数据弹窗

**Files:**
- Modify: `src/ui.js`、`src/styles.css`（按需微调）

**Interfaces:**
- Consumes: `UI` 外壳（Task 7）；`runtime` 的 `readouts()`、`getControl/setControl`、`toggleStep`、`conclude()`、`rows`、`chartPoints(chart)`、`csvText()`、`removeRow`、`clearRows`（Task 3）；`linearFit`、`drawChart`（Task 3）。
- Produces: `UI` 新增方法 `_renderPanel()`、`_renderControls()`、`_stepControl(c, dir)`、`syncControls()`、`_updateReadouts()`、`renderConclusion()`、`toggleData(force?)`、`_renderData()`、`exportCSV()`；面板与数据弹窗的 DOM（见 Task 7 的 id 清单）。

- [ ] **Step 1: 在 `src/ui.js` 顶部补导入**

```js
import { linearFit, drawChart } from './core/chart.js';
```

- [ ] **Step 2: 补事件绑定**

在 `_bind()` 末尾追加：

```js
    $('#btn-data').addEventListener('click', () => this.toggleData());
    $('#data-close').addEventListener('click', () => this.toggleData(false));
    $('#data-record').addEventListener('click', () => this.app.record());
    $('#data-export').addEventListener('click', () => this.exportCSV());
    $('#data-clear').addEventListener('click', () => {
      if (this.runtime) this.runtime.clearRows();
      this.toast('实验数据已清空。');
    });
```

- [ ] **Step 3: `showLab` 与 `onRuntime` 接上面板**

`showLab()` 末尾（`this.onRuntime();` 之前）加一行 `this._renderPanel();`。`onRuntime()` 末尾加：

```js
    this.syncControls();
    this.renderConclusion();
    if (this.runtime && !$('#data').hidden) this._renderData();
    if (this.runtime && this.runtime.saveOk === false && !this.warnedSave) {
      this.warnedSave = true;
      this.toast('浏览器不允许本机保存，请用「数据」里的「导出 CSV」备份。', 'warn');
    }
```

- [ ] **Step 4: 加面板与数据弹窗的方法**

在 `update(dt)` 之前插入：

```js
  // ───────────── 右侧面板 ─────────────

  _renderPanel() {
    const { bench, runtime } = this;
    $('#p-goal').innerHTML = `<h2><span>实验目的</span><em>GOAL</em></h2><p>${bench.goal}</p><p class="muted">器材：${bench.apparatus.join('、')}</p>`;

    const steps = $('#p-steps');
    steps.innerHTML = '<h2><span>实验步骤</span><em>STEPS</em></h2>';
    const ol = el('ol', 'steps');
    bench.steps.forEach((text, i) => {
      const li = el('li');
      const label = el('label');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = !!runtime.steps[i];
      box.addEventListener('change', () => runtime.toggleStep(i));
      label.append(box, el('span', '', text));
      li.appendChild(label);
      ol.appendChild(li);
    });
    steps.appendChild(ol);

    this._renderControls();
    $('#p-readouts').innerHTML = '<h2><span>实时读数</span><em>LIVE</em></h2><dl class="readouts" id="readouts"></dl>';
    $('#p-conclusion').innerHTML = '<h2><span>结论</span><em>CONCLUSION</em></h2><button class="btn" id="btn-conclude" type="button">得出结论</button><p class="conclusion" id="conclusion"></p>';
    $('#btn-conclude').addEventListener('click', () => runtime.conclude());
    this.renderConclusion();
    this._updateReadouts();
  }

  _renderControls() {
    const box = $('#p-controls');
    box.innerHTML = '<h2><span>调节</span><em>CONTROLS</em></h2>';
    this.controlEls = [];
    for (const c of this.bench.controls) {
      const row = el('div', `field field-${c.kind}`);
      row.appendChild(el('span', 'field-label', c.unit ? `${c.label} / ${c.unit}` : c.label));
      let input;
      if (c.kind === 'select') {
        input = el('select');
        c.options.forEach((v, i) => input.appendChild(new Option(c.labels ? c.labels[i] : String(v), String(v))));
        input.addEventListener('change', () => this.runtime.setControl(c.path, Number(input.value)));
      } else if (c.kind === 'choice') {
        input = el('div', 'seg');
        c.options.forEach((v, i) => {
          const b = el('button', '', String(c.labels ? c.labels[i] : v));
          b.type = 'button';
          b.dataset.value = String(v);
          b.addEventListener('click', () => this.runtime.setControl(c.path, Number(b.dataset.value)));
          input.appendChild(b);
        });
      } else if (c.kind === 'stepper') {
        input = el('div', 'stepper');
        const minus = el('button', '', '−');
        const out = el('output');
        const plus = el('button', '', '+');
        minus.type = plus.type = 'button';
        minus.addEventListener('click', () => this._stepControl(c, -1));
        plus.addEventListener('click', () => this._stepControl(c, 1));
        input.append(minus, out, plus);
        input.out = out;
      } else if (c.kind === 'range') {
        input = el('input');
        input.type = 'range';
        input.min = c.min;
        input.max = c.max;
        input.step = c.step;
        input.addEventListener('input', () => this.runtime.setControl(c.path, Number(input.value)));
      } else {
        input = el('input');
        input.type = 'checkbox';
        input.addEventListener('change', () => this.runtime.setControl(c.path, input.checked));
      }
      row.appendChild(input);
      box.appendChild(row);
      this.controlEls.push({ c, input });
    }
    this.syncControls();
  }

  _stepControl(c, dir) {
    const cur = Number(this.runtime.getControl(c.path)) || 0;
    const next = Math.min(c.max, Math.max(c.min, cur + dir * (c.step ?? 1)));
    this.runtime.setControl(c.path, next);
  }

  /** 把 state 里的值写回控件（热点、快捷键、重置都可能改了 ops） */
  syncControls() {
    if (!this.controlEls || !this.runtime) return;
    for (const { c, input } of this.controlEls) {
      const v = this.runtime.getControl(c.path);
      if (c.kind === 'select') {
        if (document.activeElement !== input) input.value = String(v);
      } else if (c.kind === 'choice') {
        for (const b of input.children) b.classList.toggle('on', Number(b.dataset.value) === v);
      } else if (c.kind === 'stepper') {
        input.out.textContent = String(v);
      } else if (c.kind === 'range') {
        if (document.activeElement !== input) input.value = String(v);
      } else {
        input.checked = !!v;
      }
    }
  }

  _updateReadouts() {
    if (!this.runtime) return;
    const dl = $('#readouts');
    if (!dl) return;
    const list = this.runtime.readouts();
    const sig = list.map((r) => r.key).join(',');
    if (dl.dataset.sig !== sig) {
      dl.dataset.sig = sig;
      dl.innerHTML = '';
      for (const r of list) dl.append(el('dt', '', r.label), el('dd'));
    }
    list.forEach((r, i) => {
      const dd = dl.children[i * 2 + 1];
      const text = r.text !== undefined ? r.text : `${r.value.toFixed(r.digits ?? 2)}${r.unit ? ` ${r.unit}` : ''}`;
      if (dd.textContent !== text) dd.textContent = text;
      dd.className = r.key === 'status' ? (r.text === '平衡' ? 'ok' : r.text === '摆动中' ? 'wait' : 'warn') : r.key === 'over' ? 'warn' : '';
    });
  }

  renderConclusion() {
    const p = $('#conclusion');
    if (!p || !this.runtime) return;
    const c = this.runtime.conclusion;
    p.className = `conclusion ${c ? (c.ok ? 'ok' : 'fail') : ''}`;
    p.textContent = c ? c.text : '记录几组数据后点上面的按钮。';
  }

  // ───────────── 数据弹窗 ─────────────

  toggleData(force) {
    const m = $('#data');
    m.hidden = !(force ?? m.hidden);
    if (!m.hidden) this._renderData();
  }

  _renderData() {
    const { bench, runtime } = this;
    if (!runtime) return;
    const cols = bench.table.columns;
    const thead = $('#data-thead');
    thead.innerHTML = '';
    const hr = el('tr');
    hr.appendChild(el('th', '', '#'));
    for (const c of cols) hr.appendChild(el('th', '', c.unit ? `${c.label} / ${c.unit}` : c.label));
    hr.appendChild(el('th', '', ''));
    thead.appendChild(hr);

    const tbody = $('#data-tbody');
    tbody.innerHTML = '';
    if (!runtime.rows.length) {
      const tr = el('tr', 'empty');
      const td = el('td');
      td.colSpan = cols.length + 2;
      td.textContent = '还没有数据。调好器材后点「记录」。';
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
    runtime.rows.forEach((r, i) => {
      const tr = el('tr');
      tr.appendChild(el('td', '', String(i + 1)));
      for (const c of cols) {
        const v = r[c.key];
        tr.appendChild(el('td', c.key === 'status' && v !== '平衡' ? 'warn' : '', typeof v === 'number' ? v.toFixed(c.digits ?? 2) : String(v ?? '')));
      }
      const td = el('td');
      const x = el('button', 'row-del', '×');
      x.type = 'button';
      x.title = '删除这一行';
      x.addEventListener('click', () => runtime.removeRow(i));
      td.appendChild(x);
      tr.appendChild(td);
      tbody.appendChild(tr);
    });

    const chart = bench.charts[0];
    const pts = chart ? runtime.chartPoints(chart) : [];
    $('#data-empty').hidden = !chart || pts.length > 0;
    $('#data-hint').textContent = chart ? `${chart.title}：只画平衡的组，共 ${pts.length} 组。` : '这个实验没有图线。';
    $('#data-export').disabled = !runtime.rows.length;
    $('#data-clear').disabled = !runtime.rows.length;
    if (chart) {
      const fit = chart.fit === 'none' ? null : linearFit(pts, { origin: chart.fit === 'origin' });
      requestAnimationFrame(() => drawChart($('#data-chart'), { points: pts, fit, origin: chart.fit === 'origin', xLabel: chart.xLabel, yLabel: chart.yLabel }));
    }
  }

  exportCSV() {
    if (!this.runtime || !this.runtime.rows.length) {
      this.toast('还没有实验数据可导出。');
      return;
    }
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
    this.app.download(`mechanics-lab-${this.bench.id}-${stamp}.csv`, this.runtime.csvText(), 'text/csv;charset=utf-8');
    this.toast(`已导出 ${this.runtime.rows.length} 条数据（CSV 文件）。`);
  }
```

- [ ] **Step 5: `update(dt)` 加读数刷新**

把 Task 7 里的 `update(dt)` 换成：

```js
  update(dt) {
    this._updateLabels();
    this.liveTimer += dt;
    if (this.liveTimer >= 0.1) {
      this.liveTimer = 0;
      this._updateReadouts();
    }
  }
```

- [ ] **Step 6: 扩充 `tools/test-app.mjs`**

在"帮助弹窗与 Esc"之前插入：

```js
  // 右侧面板：控件与读数
  check('面板有目的、步骤、调节、读数、结论五段', (await page.$$eval('#panel section', (els) => els.length)) === 5);
  check('步骤清单 5 条', (await page.$$eval('#p-steps li', (els) => els.length)) === 5);
  await page.click('#p-steps li:nth-child(1) input');
  check('勾选步骤', (await lab(() => window.__lab.app.runtime.steps[0])) === true);
  check('读数面板显示状态', (await page.$eval('#readouts dd:last-child', (e) => e.textContent)) === '右端下沉');

  // 用面板调平并挂钩码（等价于 3D 操作）
  const field = (label) => page.evaluateHandle((label) => [...document.querySelectorAll('#p-controls .field')].find((f) => f.querySelector('.field-label').textContent.startsWith(label)), label);
  const choose = async (label, value) => {
    for (const b of await (await field(label)).$$('.seg button')) if ((await b.evaluate((e) => e.dataset.value)) === String(value)) await b.click();
  };
  const step = async (label, times) => {
    const btn = await (await field(label)).$('.stepper button:last-child');
    for (let i = 0; i < times; i++) await btn.click();
  };
  // 先把螺母调平（3D 拖螺母在 Task 9 的全流程里测），这里只测面板
  await lab(() => { const r = window.__lab.app.runtime; r.setControl('ops.nutL', -1.5); r.setControl('ops.nutR', -1.5); });
  await step('左侧钩码', 2);
  await choose('左侧位置', 10);
  await step('右侧钩码', 1);
  await choose('右侧位置', 20);
  await page.waitForFunction(() => window.__lab.app.runtime.readouts().find((x) => x.key === 'status').text === '平衡', { timeout: 30000 });
  check('面板读数：F₁ = 1.00 N，l₁ = 10.0 cm', (await page.$eval('#readouts dd:nth-of-type(1)', (e) => e.textContent)) === '1.00 N' && (await page.$eval('#readouts dd:nth-of-type(2)', (e) => e.textContent)) === '10.0 cm');
  await page.select('#p-controls select', '9.8');
  check('g 下拉框', (await lab(() => window.__lab.app.runtime.getControl('params.g'))) === 9.8);
  await page.select('#p-controls select', '10');

  // 记录、角标、数据弹窗
  await page.click('#btn-record');
  check('记录后角标为 1', (await page.$eval('#data-count', (e) => e.textContent)) === '1' && (await page.$eval('#data-count', (e) => e.hidden)) === false);
  await page.click('#btn-data');
  check('数据表 1 行', (await page.$$eval('#data-tbody tr', (els) => els.length)) === 1);
  check('图线已画出', await page.$eval('#data-chart', (c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n > 2000;
  }));
  await page.screenshot({ path: path.join(root, 'shots/app-data.png') });
  await page.click('#data-close');
  check('结论：数据不足', (await page.click('#btn-conclude'), await page.$eval('#conclusion', (e) => e.textContent)).includes('不足 3 组'));
```

在"返回"之前插入：

```js
  // 删行与重置
  await page.click('#btn-data');
  await page.click('#data-tbody .row-del');
  check('删行后表格为空', (await page.$$eval('#data-tbody tr.empty', (els) => els.length)) === 1);
  await page.click('#data-close');
  await page.click('#btn-reset');
  check('重置：钩码清零，g 保留', (await lab(() => { const r = window.__lab.app.runtime; return r.getControl('ops.left.n') === 0 && r.getControl('ops.right.n') === 0 && r.getControl('params.g') === 10; })) === true);
```

- [ ] **Step 7: 构建、运行、看图**

```powershell
npm run build
node tools/test-app.mjs
```

预期：`ALL PASSED`。用 `read_image` 看 `shots/app-lab.png` 与 `shots/app-data.png`：右侧面板五段齐全、读数对齐；数据弹窗里表格与图线（散点、拟合线、坐标轴名称）清晰。

- [ ] **Step 8: 提交**

```powershell
git add -A
git commit -m "feat: 右侧面板（目的/步骤/调节/读数/结论）与数据弹窗（表格/图线/CSV）"
```

---

### Task 9: 端到端全流程与回归

**Files:**
- Modify: `tools/test-app.mjs`

**Interfaces:**
- Consumes: 完整应用（Task 7、8）；`app.screenOf`（Task 7）。
- Produces: `tools/test-app.mjs` 覆盖规格 9.3 的全流程；退出码 0 表示通过。

- [ ] **Step 1: 在 `tools/test-app.mjs` 的"返回"之前插入全流程**

```js
  // ── 完整学生流程：3D 操作 + 面板 + 记录 + 结论 + 存档 ──
  const status = () => lab(() => window.__lab.app.runtime.readouts().find((x) => x.key === 'status').text);
  const waitStatus = (want) => page.waitForFunction((want) => window.__lab.app.runtime.readouts().find((x) => x.key === 'status').text === want, { timeout: 30000, polling: 100 }, want);
  const screenOf = (name, offset = [0, 0, 0]) => lab((name, offset) => window.__lab.app.screenOf(name, offset), name, offset);
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 14 });
    await page.mouse.up();
  };
  const hole = async (x) => {
    const p = await screenOf(`[${x},-3.35,0.36]`);
    await page.mouse.click(p.x, p.y);
  };

  // 重置后从初始状态开始：右端偏重
  await page.click('#btn-back');
  await page.click('.card[data-id="lever"]');
  await waitStatus('右端下沉');

  // 3D：拖两个螺母各左移 1.5 cm 调平
  await drag(await screenOf('nutR'), await screenOf('nutR', [-1.5, 0, 0]));
  await waitStatus('右端下沉');
  await drag(await screenOf('nutL'), await screenOf('nutL', [-1.5, 0, 0]));
  await waitStatus('平衡');
  check('3D 调平', (await lab(() => window.__lab.app.runtime.getControl('ops.nutL') + window.__lab.app.runtime.getControl('ops.nutR'))) === -3);

  // 3D：点击挂孔记录三组
  const setups = [
    { lx: -10, ln: 2, rx: 20, rn: 1 },
    { lx: -10, ln: 3, rx: 15, rn: 2 },
    { lx: -5, ln: 4, rx: 20, rn: 1 },
  ];
  for (const { lx, ln, rx, rn } of setups) {
    await lab(() => { const r = window.__lab.app.runtime; r.setControl('ops.left.n', 0); r.setControl('ops.right.n', 0); });
    for (let i = 0; i < ln; i++) await hole(lx);
    for (let i = 0; i < rn; i++) await hole(rx);
    await waitStatus('平衡');
    await page.click('#btn-record');
  }
  check('记录了 3 组', (await lab(() => window.__lab.app.runtime.rows.length)) === 3);
  await page.click('#btn-conclude');
  const concl = await page.$eval('#conclusion', (e) => ({ text: e.textContent, ok: e.classList.contains('ok') }));
  check('得出结论：数据支持杠杆的平衡条件', concl.ok && concl.text.includes('F₁l₁ = F₂l₂'), concl.text);
  await page.screenshot({ path: path.join(root, 'shots/app-conclusion.png') });

  // 存档：刷新后恢复
  const before = await lab(() => JSON.stringify(window.__lab.app.runtime.serialize()));
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  const after = await lab(() => JSON.stringify(window.__lab.app.runtime.serialize()));
  check('刷新后存档恢复（参数、操作、记录、步骤）', before === after, `${before.slice(0, 120)} … ${after.slice(0, 120)}`);

  // 离开再回来：热点不叠加、模型不重复
  await page.click('#btn-back');
  await page.click('.card[data-id="lever"]');
  await lab(() => { const r = window.__lab.app.runtime; r.setControl('ops.left.n', 0); r.setControl('ops.right.n', 0); });
  await hole(-15);
  check('重进后点一次挂孔只加一个钩码', (await lab(() => window.__lab.app.runtime.getControl('ops.left.n'))) === 1);
  check('场景里只有一个杠杆模型', (await lab(() => window.__lab.stage.scene.children.filter((c) => c.name === 'lever').length)) === 1);

  // 小窗口：面板不挡画面中心，浮标不出界
  await page.setViewport({ width: 900, height: 600, deviceScaleFactor: 1 });
  await sleep(500);
  const geo = await lab(() => {
    const panel = document.getElementById('panel').getBoundingClientRect();
    const tags = [...document.querySelectorAll('#labels .label')].filter((t) => !t.hidden).map((t) => t.getBoundingClientRect());
    return { panelW: panel.width, vw: innerWidth, vh: innerHeight, tags: tags.map((r) => [r.left, r.top, r.right, r.bottom]) };
  });
  check('小窗口：面板宽度不超过窗口的 40%', geo.panelW <= geo.vw * 0.4, `panel ${geo.panelW} / ${geo.vw}`);
  check('小窗口：浮标都在窗口内', geo.tags.length > 0 && geo.tags.every(([l, t, r, b]) => l >= 0 && t >= 0 && r <= geo.vw && b <= geo.vh), JSON.stringify(geo.tags));
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
```

- [ ] **Step 2: 运行全量测试**

```powershell
npm test
node tools/test-probe.mjs
node tools/test-lever.mjs
node tools/test-app.mjs
```

预期：四套测试全部通过。若有失败，按失败信息定位修复；不允许删断言。

- [ ] **Step 3: 提交**

```powershell
git add -A
git commit -m "test: 端到端全流程（3D 操作、记录、结论、存档、重进、小窗口）"
```

---

### Task 10: 测力计物理内核

**Files:**
- Modify: `src/sim/lever.js`
- Test: `tests/lever.test.mjs`（追加）

**Interfaces:**
- Consumes: `quantize`（Task 2）。
- Produces: `sim/lever.js` 新增导出 `scaleForce(s) → { F, arm, over, ux, uy, px, py } | null`（`arm` 为支点到拉力作用线的垂直距离，m）；`state.ops.scale = { on, pos, hx, hy, init }`；`readouts` 在测力计启用时 `F2` 为测力计读数（分度 0.1 N）、`l2` 为力臂（分度 0.1 cm），超量程时多一项 `{ key: 'over', label: '量程', text: '超过量程' }`；`capture` 的 `mode` 为 `'scale'`。

- [ ] **Step 1: 追加失败测试**

在 `tests/lever.test.mjs` 末尾追加：

```js
/** 启用测力计：作用点 pos（cm），拉环在挂钩下方 len 厘米、偏右 dx 厘米 */
const withScale = (left, pos, len, dx = 0) => {
  const s = level({ left });
  s.ops.scale = { on: true, pos, hx: pos + dx, hy: lever.PIVOT_Y - 4.66 - len, init: true };
  return s;
};

test('测力计：竖直向下拉，平衡时 F·l = F₁·l₁', () => {
  const s = settle(withScale({ n: 2, pos: 15 }, 15, 13));     // 伸长 1 cm → 1 N × 15 cm = 1 N × 15 cm
  assert.equal(lever.status(s), '平衡');
  assert.ok(Math.abs(val(s, 'F2') - 1) < 1e-9);
  assert.ok(Math.abs(val(s, 'l2') - 15) < 1e-9);
  assert.ok(Math.abs(val(s, 'M1') - val(s, 'M2')) < 1e-9);
  assert.equal(lever.capture(s).mode, 'scale');
});

test('测力计：斜拉时力臂是支点到作用线的垂直距离', () => {
  // 挂钩在支点右 15 cm、下 4.66 cm；拉力 2 N（拉环距挂钩 14 cm），与竖直方向成 20°。
  // 力臂 = 15·cos20° − 4.66·sin20° = 12.5 cm，与左侧 2 个钩码 × 25 cm 平衡。
  const phi = (20 * Math.PI) / 180;
  const len = 14;
  const s = withScale({ n: 2, pos: 25 }, 15, len, len * Math.sin(phi));
  s.ops.scale.hy = lever.PIVOT_Y - 4.66 - len * Math.cos(phi);
  settle(s);
  assert.equal(lever.status(s), '平衡');
  assert.ok(Math.abs(val(s, 'F2') - 2) < 1e-6);
  assert.ok(Math.abs(val(s, 'l2') - 12.5) < 1e-6, `l2 = ${val(s, 'l2')}`);
  assert.ok(Math.abs(val(s, 'M1') - val(s, 'M2')) < 1e-6);
});

test('测力计：松弛时没有拉力，超量程时封顶 5 N 并提示', () => {
  const slack = withScale({ n: 0, pos: 15 }, 15, 10);           // 比原长还短
  assert.equal(lever.scaleForce(slack).F, 0);
  const over = withScale({ n: 0, pos: 15 }, 15, 20);            // 伸长 8 cm → 本应 8 N
  assert.equal(lever.scaleForce(over).F, 5);
  assert.equal(lever.scaleForce(over).over, true);
  assert.equal(lever.readouts(over).find((r) => r.key === 'over').text, '超过量程');
  assert.equal(lever.readouts(slack).find((r) => r.key === 'over'), undefined);
});

test('测力计：启用时右侧钩码清零；刚启用时拉环在挂钩正下方 14 cm', () => {
  const s = level({ left: { n: 1, pos: 10 }, right: { n: 3, pos: 20 } });
  s.ops.scale = { on: false, pos: 15, hx: 0, hy: 0, init: false };
  s.ops.scale.on = true;
  lever.sanitize(s);
  assert.equal(s.ops.right.n, 0);
  assert.equal(s.ops.scale.hx, 15);
  assert.ok(Math.abs(s.ops.scale.hy - (lever.PIVOT_Y - 4.66 - 14)) < 1e-9);
  s.ops.scale.on = false;
  lever.sanitize(s);
  s.ops.scale.on = true;
  lever.sanitize(s);
  assert.equal(s.ops.scale.init, true);
});

test('测力计：带读数误差的记录仍在结论容差内', () => {
  const phi = (20 * Math.PI) / 180;
  const rows = [
    [2, 15, 15, 13, 0],                        // 1 N × 15 cm
    [2, 25, 15, 14, 14 * Math.sin(phi)],       // 2 N × 12.5 cm（斜拉 20°）
    [3, 10, 10, 13.5, 0],                      // 1.5 N × 10 cm
  ].map(([ln, lp, pos, len, dx]) => {
    const s = withScale({ n: ln, pos: lp }, pos, len, dx);
    if (dx) s.ops.scale.hy = lever.PIVOT_Y - 4.66 - len * Math.cos(phi);
    return lever.capture(settle(s), true);
  });
  assert.equal(lever.conclude(rows).ok, true, JSON.stringify(rows));
  assert.equal(rows[0].mode, 'scale');
});
```

- [ ] **Step 2: 运行，确认失败**

```powershell
npm test
```

预期：FAIL（`scaleForce` 不存在或 `ops.scale` 未处理）。

- [ ] **Step 3: 改 `src/sim/lever.js`**

1. 常量区（`C_VISC` 之后）加：

```js
const K_SCALE = 100;                                // 测力计劲度系数（N/m）
const L0_SCALE = 0.12;                              // 测力计原长：挂钩到拉环（m）
const F_MAX = 5;                                    // 测力计量程（N）
const C_HAND = 0.06;                                // 测力计启用时的手部阻尼（N·m·s）
```

2. `createState()` 的 `ops` 改为：

```js
    ops: {
      nutL: 0, nutR: 0,
      left: { n: 0, pos: 10 },
      right: { n: 0, pos: 10 },
      scale: { on: false, pos: 15, hx: 15, hy: PIVOT_Y - D_HANG * 100 - 14, init: false },
    },
```

3. `sanitize()` 末尾（`return s;` 之前）加：

```js
  const sc = o.scale;
  sc.on = !!sc.on;
  sc.pos = nearestHole(+sc.pos || HOLES[0]);
  sc.hx = clamp(+sc.hx || 0, 0, 40);
  sc.hy = clamp(+sc.hy || 0, 2, 30);
  if (sc.on) {
    o.right.n = 0;
    if (!sc.init) {                                  // 刚启用：拉环放在挂钩正下方 14 cm（约 2 N）
      sc.hx = sc.pos;
      sc.hy = PIVOT_Y - D_HANG * 100 - 14;
      sc.init = true;
    }
  } else {
    sc.init = false;
  }
```

4. 在 `step()` 之前加：

```js
/**
 * 测力计：返回 { F, arm, over, ux, uy, px, py }，未启用返回 null。
 * arm = 支点到拉力作用线的垂直距离（m）；(px, py) 挂钩点，(ux, uy) 拉力方向单位向量（均相对支点）。
 */
export function scaleForce(s) {
  const sc = s.ops.scale;
  if (!sc || !sc.on) return null;
  const th = s.dyn.theta;
  const xs = sc.pos / 100;
  const px = xs * Math.cos(th) + D_HANG * Math.sin(th);
  const py = xs * Math.sin(th) - D_HANG * Math.cos(th);
  const dx = sc.hx / 100 - px;
  const dy = (sc.hy - PIVOT_Y) / 100 - py;
  const d = Math.hypot(dx, dy);
  const F = clamp(K_SCALE * (d - L0_SCALE), 0, F_MAX);
  const ux = d > 1e-9 ? dx / d : 0;
  const uy = d > 1e-9 ? dy / d : 0;
  return { F, arm: d > 1e-9 ? Math.abs(px * uy - py * ux) : 0, over: K_SCALE * (d - L0_SCALE) > F_MAX, ux, uy, px, py };
}
```

5. `step()` 里，把从 `let tau = …` 到 `for` 循环结束这一段（Task 2 写的那段）换成：

```js
  let tau = -g * stiffness(s) * Math.sin(theta);     // 恢复力矩
  let I = I_BEAM;
  let c = C_VISC;
  const sf = scaleForce(s);
  if (sf) {
    tau += sf.F * (sf.px * sf.uy - sf.py * sf.ux);    // 测力计力矩
    c += C_HAND;
  }
  const cs = Math.cos(theta);
  for (const { m, x } of ls) {
    tau -= m * g * x * cs;
    I += m * x * x;
  }
```

并把紧随其后的那行里的 `C_VISC` 换成 `c`：

```js
  else w += ((tau - TAU_F * Math.sign(w) - c * w) / I) * dt;
```

6. `readouts()` 的 `F2` / `l2` 改为：

```js
  const sf = scaleForce(s);
  const F2 = sf ? quantize(sf.F, 0.1, noise) : o.right.n * M_WEIGHT * g;
  const l2 = sf ? quantize(sf.arm * 100, 0.1, noise) : quantize(o.right.pos, 0.1, noise);
```

并把返回数组改成在 `status` 之前按需插入超量程提示：

```js
  const list = [
    { key: 'F1', label: 'F₁', value: F1, unit: 'N', digits: 2 },
    { key: 'l1', label: 'l₁', value: l1, unit: 'cm', digits: 1 },
    { key: 'F2', label: 'F₂', value: F2, unit: 'N', digits: 2 },
    { key: 'l2', label: 'l₂', value: l2, unit: 'cm', digits: 1 },
    { key: 'M1', label: 'F₁l₁', value: F1 * l1, unit: 'N·cm', digits: 2 },
    { key: 'M2', label: 'F₂l₂', value: F2 * l2, unit: 'N·cm', digits: 2 },
    { key: 'theta', label: '偏角', value: (s.dyn.theta * 180) / Math.PI, unit: '°', digits: 1 },
    { key: 'status', label: '状态', text: status(s) },
  ];
  if (sf && sf.over) list.splice(7, 0, { key: 'over', label: '量程', text: '超过量程' });
  return list;
```

7. `capture()` 里 `mode: 'weights'` 改为 `mode: s.ops.scale.on ? 'scale' : 'weights'`。

- [ ] **Step 4: 运行，确认全部通过**

```powershell
npm test
```

预期：4 个测试文件全部 PASS。

- [ ] **Step 5: 提交**

```powershell
git add -A
git commit -m "feat: 测力计物理内核（竖直拉、斜拉、超量程、读数误差容差）+ 单测"
```

---

### Task 11: 测力计模型与试验台测力计模式

**Files:**
- Create: `src/apparatus/spring-scale.js`
- Modify: `src/benches/lever.js`、`tools/test-lever.mjs`

**Interfaces:**
- Consumes: `sim/lever.js` 的 `scaleForce`（Task 10）；器材库与 kit（Task 1、5）。
- Produces:
  - `buildSpringScale({ range = 5, length = 12 }) → Group`：原点在挂钩挂点，沿 −Y 向下；`userData.setExtension(cm)` 设置伸长量（0–5）；`userData.ring` 为拉环对象（挂命中代理用）。
  - `src/benches/lever.js`：`controls` 增加 `{ path: 'ops.scale.on', label: '用弹簧测力计拉右侧', kind: 'toggle' }` 与 `{ path: 'ops.scale.pos', label: '测力计作用点', kind: 'choice', options: sim.HOLES, unit: 'cm' }`；右侧挂孔在测力计启用时改为移动测力计挂钩。

- [ ] **Step 1: 写 `src/apparatus/spring-scale.js`**

```js
// 圆筒弹簧测力计：量程 0–5 N，分度 0.1 N。原点在挂钩挂点，筒身沿 −Y 向下；
// 挂钩到拉环中心的距离 = length + 伸长量（cm），伸长量 = 拉力 / (1 N/cm)。
import * as THREE from 'three';
import { mesh, tubeGeometry, cylGeometry, latheGeometry } from '../core/kit.js';
import { M } from '../core/materials.js';
import { makeCanvas, toTexture, drawText, FONT_NUM } from '../core/textures.js';
import { HOOK } from './hook-weight.js';

/** 刻度板贴图：0–range N，0 刻度在上 */
function plateTexture({ range = 5, w = 0.9, h = 5.6, perN = 1, ppm = 90, bg = '#f3f0e6', fg = '#16181b' } = {}) {
  const W = Math.round(w * ppm);
  const H = Math.round(h * ppm);
  const [c, g] = makeCanvas(W, H);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = fg;
  const y0 = 0.3 * ppm;                     // 0 刻度距上沿
  for (let i = 0; i <= range * 10; i++) {
    const y = Math.round(y0 + (i / 10) * perN * ppm);
    const major = i % 10 === 0;
    const mid = i % 5 === 0;
    g.fillRect(0, y - (major ? 2 : 1), Math.round((major ? 0.42 : mid ? 0.32 : 0.2) * ppm), major ? 4 : 2);
    if (major) drawText(g, String(i / 10), W - Math.round(0.2 * ppm), y, { size: Math.round(0.36 * ppm), weight: 700, color: fg, font: FONT_NUM, align: 'right' });
  }
  drawText(g, 'N', W / 2, H - Math.round(0.2 * ppm), { size: Math.round(0.34 * ppm), weight: 700, color: fg, font: FONT_NUM });
  return toTexture(c, { aniso: 16 });
}

export function buildSpringScale({ range = 5, length = 12, perN = 1 } = {}) {
  const g = new THREE.Group();
  g.name = 'spring-scale';
  const topY = -0.9;                         // 筒身顶
  const capH = 0.8;
  const tubeTop = topY - capH;                // 玻璃筒上沿
  const tubeLen = 6.6;
  const tubeBot = tubeTop - tubeLen;          // 玻璃筒下沿
  const bodyBot = tubeBot - capH;             // 下盖底
  const zeroY = tubeTop - 0.3;                // 0 刻度位置

  // 挂钩：与钩码用同一套配合尺寸（HOOK），正好搁进尺身的羊眼
  const { arcR, wireR } = HOOK;
  const pts = [];
  for (let a = 215; a >= 0; a -= 15) pts.push([0, arcR * Math.sin((a * Math.PI) / 180), arcR * Math.cos((a * Math.PI) / 180)]);
  pts.push([0, -0.5, arcR], [0, -0.68, 0.13], [0, -0.74, 0.03], [0, -0.85, 0]);
  g.add(mesh(tubeGeometry(pts, wireR, { segments: 72, radial: 10 }), M.steel(), { name: 'hook' }));

  // 上盖、下盖
  g.add(mesh(latheGeometry([[0.0001, topY], [0.7, topY], [0.95, topY - 0.15], [0.95, tubeTop + 0.05], [0.8, tubeTop], [0.0001, tubeTop]], 40), M.aluminum(), { name: 'cap-top' }));
  g.add(mesh(latheGeometry([[0.0001, tubeBot], [0.8, tubeBot], [0.95, tubeBot - 0.05], [0.95, bodyBot + 0.15], [0.7, bodyBot], [0.0001, bodyBot]], 40), M.aluminum(), { name: 'cap-bottom' }));

  // 玻璃筒
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, tubeLen, 40, 1, true), M.glass());
  tube.position.y = (tubeTop + tubeBot) / 2;
  tube.name = 'tube';
  g.add(tube);

  // 刻度板（筒内，正面朝 +Z）
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTexture({ range, perN }), roughness: 0.7 });
  plateMat.userData.own = true;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 5.6), plateMat);
  plate.position.set(0, tubeTop - 2.8, -0.15);
  plate.name = 'plate';
  g.add(plate);

  // 弹簧：单位长度的螺旋线，按长度缩放
  const helix = [];
  const turns = 16;
  for (let i = 0; i <= turns * 16; i++) {
    const t = i / (turns * 16);
    helix.push([0.3 * Math.cos(t * turns * Math.PI * 2), -t, 0.3 * Math.sin(t * turns * Math.PI * 2)]);
  }
  const spring = mesh(tubeGeometry(helix, 0.035, { segments: 320, radial: 6 }), M.steel(), { name: 'spring' });
  spring.position.y = tubeTop - 0.15;
  g.add(spring);

  // 活动部分：指针 + 拉杆 + 拉环（随伸长量下移）
  const moving = new THREE.Group();
  moving.name = 'moving';
  const pointer = mesh(new THREE.BoxGeometry(0.86, 0.1, 0.16), M.plastic(0xc8201f), { pos: [0, 0, 0.02], name: 'pointer' });
  const rodLen = length + zeroY;                   // 指针（在 0 刻度）到拉环中心的距离
  const rod = mesh(cylGeometry(0.07, rodLen - 0.1, 12), M.steel(), { pos: [0, -rodLen, 0], name: 'rod' });
  const ring = mesh(new THREE.TorusGeometry(0.5, 0.08, 12, 36), M.steel(), { pos: [0, -rodLen, 0], name: 'ring' });
  moving.add(pointer, rod, ring);
  g.add(moving);

  g.userData.ring = ring;
  g.userData.setExtension = (cm) => {
    const ext = Math.min(range, Math.max(0, cm));
    moving.position.y = zeroY - ext * perN;
    spring.scale.y = Math.max(0.05, moving.position.y - spring.position.y);
  };
  g.userData.setExtension(0);
  return g;
}
```

- [ ] **Step 2: 改 `src/benches/lever.js`**

1. 导入：`import { buildSpringScale } from '../apparatus/spring-scale.js';`
2. `controls` 数组末尾加：

```js
    { path: 'ops.scale.on', label: '用弹簧测力计拉右侧', kind: 'toggle' },
    { path: 'ops.scale.pos', label: '测力计作用点', kind: 'choice', options: sim.HOLES, unit: 'cm' },
```

3. 挂孔的 `onClick` 开头加测力计分支：

```js
            onClick(s, ev) {
              if (sgn > 0 && s.ops.scale.on) { s.ops.scale.pos = h; return; }   // 测力计启用：右侧挂孔选作用点
              const w = s.ops[side];
```

4. 在"力臂标注"之后加测力计的模型、热点与标注：

```js
    // ── 弹簧测力计 ──
    const scale = buildSpringScale();
    scale.visible = false;
    group.add(scale);
    // 命中代理用贴在 z = 0 平面上的圆片（不用球）：拖拽平面正好是器材所在的竖直面，拉环不会因为视差而跳动
    const ringHits = new THREE.Group();
    for (const face of [1, -1]) {
      const disc = proxy(new THREE.CircleGeometry(1.4, 20), ringHits, 0, 0, 0);
      if (face < 0) disc.rotation.y = Math.PI;
    }
    scale.userData.ring.add(ringHits);
    ctx.hotspot({
      object: ringHits, kind: 'drag', plane: 'xy', priority: 3, label: '测力计拉环（拖动改变拉力的大小和方向）',
      onDrag(s, { point }) { s.ops.scale.hx = point.x; s.ops.scale.hy = point.y; },
    });
    // 作用线（细长条）与力臂（支点到作用线的垂线）
    const lineMat = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.55 });
    const armMat = new THREE.MeshBasicMaterial({ color: AMBER });
    const actionLine = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1, 0.1), lineMat);
    const armLine = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 0.2), armMat);
    actionLine.castShadow = armLine.castShadow = false;
    actionLine.visible = armLine.visible = false;
    group.add(actionLine, armLine);
```

5. `sync(s)` 末尾加：

```js
      // 测力计
      const sf = sim.scaleForce(s);
      scale.visible = !!sf;
      actionLine.visible = armLine.visible = false;
      if (sf) {
        const hookX = sf.px * 100;                             // 挂钩点（世界坐标，cm）
        const hookY = sim.PIVOT_Y + sf.py * 100;
        const d = Math.hypot(s.ops.scale.hx - hookX, s.ops.scale.hy - hookY);
        scale.position.set(hookX, hookY, 0);
        scale.rotation.z = Math.atan2(sf.ux, -sf.uy);            // 筒身（局部 −Y）指向拉环
        scale.userData.setExtension(sf.F);                        // 1 N/cm
        if (annotations) {
          actionLine.visible = true;
          actionLine.position.set(hookX + sf.ux * d * 0.5, hookY + sf.uy * d * 0.5, 0.4);
          actionLine.scale.y = d;
          actionLine.rotation.z = Math.atan2(sf.ux, -sf.uy);
          const foot = sf.px * sf.uy - sf.py * sf.ux;            // 支点到作用线的有向距离（m）
          const fx = sf.uy * foot, fy = -sf.ux * foot;           // 垂足（相对支点，m）
          armLine.visible = true;
          armLine.scale.x = Math.max(0.001, sf.arm * 100);
          armLine.position.set(fx * 50, sim.PIVOT_Y + fy * 50, 0.45);
          armLine.rotation.z = Math.atan2(fy, fx);
        }
      }
```

6. `labels(s)` 整个函数换成下面这个（右侧区分钩码与测力计）：

```js
    function labels(s) {
      const r = Object.fromEntries(ctx.readouts().map((x) => [x.key, x]));
      const out = [];
      const sf = sim.scaleForce(s);
      const left = s.ops.left;
      if (left.n) {
        const p = hangPoint(s, 'left', -1);
        out.push({ id: 'F1', text: `${r.F1.label} = ${fmt(r.F1.value, 2)} ${r.F1.unit}`, position: new THREE.Vector3(p.x, p.y - (left.n - 1) * WEIGHT.pitch + WEIGHT.bottomY - 0.9, 0) });
        out.push({ id: 'l1', text: `${r.l1.label} = ${fmt(r.l1.value, 1)} ${r.l1.unit}`, position: beamPoint(s, -left.pos / 2, BEAM.top + 1.1) });
      }
      if (sf) {
        const foot = sf.px * sf.uy - sf.py * sf.ux;
        out.push({ id: 'F2', text: `${r.F2.label} = ${fmt(r.F2.value, 1)} ${r.F2.unit}`, position: new THREE.Vector3(sf.px * 100 + sf.ux * 6 + 2.4, sim.PIVOT_Y + sf.py * 100 + sf.uy * 6, 0) });
        out.push({ id: 'l2', text: `${r.l2.label} = ${fmt(r.l2.value, 1)} ${r.l2.unit}`, position: new THREE.Vector3(sf.uy * foot * 50, sim.PIVOT_Y - sf.ux * foot * 50 + 1.1, 0) });
      } else if (s.ops.right.n) {
        const right = s.ops.right;
        const p = hangPoint(s, 'right', 1);
        out.push({ id: 'F2', text: `${r.F2.label} = ${fmt(r.F2.value, 2)} ${r.F2.unit}`, position: new THREE.Vector3(p.x, p.y - (right.n - 1) * WEIGHT.pitch + WEIGHT.bottomY - 0.9, 0) });
        out.push({ id: 'l2', text: `${r.l2.label} = ${fmt(r.l2.value, 1)} ${r.l2.unit}`, position: beamPoint(s, right.pos / 2, BEAM.top + 1.1) });
      }
      return out;
    }
```

7. 右侧力臂色条在测力计启用时隐藏：在 `sync` 的循环里把 `bar.visible = annotations && w.n > 0;` 改成 `bar.visible = annotations && w.n > 0 && !(side === 'right' && s.ops.scale.on);`。

- [ ] **Step 3: 截图并看图**

```powershell
node tools/shot.mjs --bench lever --out shots/lever-scale-1.png --ops "{\"nutL\":-1.5,\"nutR\":-1.5,\"scale\":{\"on\":true,\"pos\":15,\"hx\":15,\"hy\":9.34,\"init\":true},\"left\":{\"n\":2,\"pos\":15}}" --t 6
node tools/shot.mjs --bench lever --out shots/lever-scale-2.png --az -30 --el 22 --zoom 1.7 --ops "{\"nutL\":-1.5,\"nutR\":-1.5,\"scale\":{\"on\":true,\"pos\":15,\"hx\":22.74,\"hy\":11.67,\"init\":true},\"left\":{\"n\":2,\"pos\":25}}" --t 6
```

用 `read_image` 看：测力计挂在杠杆下方，挂钩穿过羊眼，筒身朝下指向拉环；刻度板上的 0–5 N 刻度与红色指针可读；指针位置与拉力相符；斜拉时作用线（青色细条）与力臂（琥珀色）画对，垂足在支点向作用线作垂线处；无穿模、报错。

- [ ] **Step 4: 给 `tools/test-lever.mjs` 追加测力计检查**

在"没有页面错误"之前插入：

```js
  // 9) 测力计：启用 → 竖直拉 2 N → 斜拉 → 调到平衡
  await page.evaluate(() => { const r = window.__bench.runtime; r.setControl('ops.scale.on', true); r.setControl('ops.left.n', 2); r.setControl('ops.left.pos', 15); });
  await page.waitForFunction(() => Math.abs(window.__bench.runtime.state.dyn.omega) < 1e-3, { timeout: 30000, polling: 100 });
  s = await snap();
  check('启用测力计：右侧钩码清零，拉环在挂钩下方，杠杆被拉向右侧', s.right.n === 0 && s.status === '右端下沉' && s.F2 > 0.5 && s.F2 < 2.3 && s.l2 > 12 && s.l2 < 15, `status = ${s.status}, F2 = ${s.F2}, l2 = ${s.l2}`);
  await drag(await screenOf('ring', [0, 0, 0]), await screenOf('[22.74,11.67,0]'));
  await page.waitForFunction(() => Math.abs(window.__bench.runtime.state.dyn.omega) < 1e-3, { timeout: 30000, polling: 100 });
  s = await snap();
  check('斜拉：拉力变小，杠杆不再平衡', s.status === '左端下沉' && s.F2 < 1.9, `status = ${s.status}, F2 = ${s.F2}, l2 = ${s.l2}`);
  await drag(await screenOf('ring', [0, 0, 0]), await screenOf('[15,10.34,0]'));
  await waitStatus('平衡');
  s = await snap();
  check('竖直拉到 1 N × 15 cm → 平衡', near(s.F2, 1, 0.11) && near(s.l2, 15, 0.11) && near(s.F1 * s.l1, s.F2 * s.l2, 1.6), `F2 = ${s.F2}, l2 = ${s.l2}`);
```

`screenOf` 在预览页里对 `'[x,y,z]'` 开头的是世界坐标，对其他名字取物体世界位置——`'ring'` 是测力计的拉环 ✓（`view.group.getObjectByName('ring')`）。预览页的 `screenOf` 已支持这两种写法。

- [ ] **Step 5: 运行**

```powershell
node tools/test-lever.mjs
node tools/test-app.mjs
```

预期：两套都 `ALL PASSED`。

- [ ] **Step 6: 提交**

```powershell
git add -A
git commit -m "feat: 弹簧测力计模型与杠杆试验台的测力计模式（竖直拉、斜拉、作用线与力臂标注）"
```

---

### Task 12: 收尾——README、CI 与全量验证

**Files:**
- Create: `README.md`、`.github/workflows/ci.yml`
- Modify: 按验证结果需要修改的源码

**Interfaces:**
- Consumes: 全部前序任务。
- Produces: 可交付的第一期：单文件 `dist/index.html`、全绿的三层验证、README 与 CI。

- [ ] **Step 1: 写 `README.md`**

```markdown
# 3D 力学实验室

用 Three.js（r187，WebGL2）做的网页：学生在写实的 3D 试验台上做初高中力学实验——操作器材、读数、记录数据、作图、得出结论。

## 运行

双击 `dist/index.html` 即可（单文件，自包含，不联网）。

## 开发

```powershell
npm install
npm run build            # → dist/index.html
npm run preview          # 另外为每个试验台构建 dist/preview-<id>.html
npm test                 # 物理内核与运行时的单测（纯 Node）
node tools/test-probe.mjs   # 热点交互探针（真实鼠标事件）
node tools/test-lever.mjs   # 杠杆试验台交互测试
node tools/test-app.mjs     # 完整应用端到端测试
node tools/shot.mjs --bench lever --out shots/lever-1.png
```

截图与端到端测试用本机 Chrome（`CHROME_PATH` 可覆盖），软件渲染，**一次只跑一个**。

## 实验

| 实验 | 年级 | 状态 |
| --- | --- | --- |
| 探究杠杆的平衡条件 | 初中 | 已开放 |
| 探究影响滑动摩擦力大小的因素 | 初中 | 敬请期待 |
| 探究斜面的机械效率 | 初中 | 敬请期待 |
| 验证阿基米德原理 | 初中 | 敬请期待 |
| 探究动能和势能的大小与哪些因素有关 | 初中 | 敬请期待 |
| 探究加速度与力、质量的关系 | 高中 | 敬请期待 |
| 探究平抛运动的特点 | 高中 | 敬请期待 |
| 探究单摆周期与哪些因素有关 | 高中 | 敬请期待 |
| 验证机械能守恒定律 | 高中 | 敬请期待 |
| 验证动量守恒定律 | 高中 | 敬请期待 |

## 目录

`src/sim/` 物理内核（纯 JS，Node 可测）· `src/benches/` 试验台 · `src/apparatus/` 器材模型 · `src/core/` 框架（舞台、运行时、热点交互、量具、存档、图表）· `tests/` · `tools/`。

设计文档与实现计划在 `docs/superpowers/`。

## 致谢

舞台、材质、零件工具与构建脚本改写自 [3D 物理电路实验室](https://github.com/HycJack/circuit-lab-3d)（MIT，Copyright (c) 2026 HycJack）。

## 许可

MIT
```

- [ ] **Step 2: 写 `.github/workflows/ci.yml`**

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

jobs:
  build:
    name: 构建与测试
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm

      - name: 安装依赖
        run: npm ci

      - name: 内核与运行时单测
        run: npm test

      - name: 构建单文件应用
        run: npm run build
```

- [ ] **Step 3: 全量验证**

```powershell
npm test
npm run build
node tools/test-probe.mjs
node tools/test-lever.mjs
node tools/test-app.mjs
node tools/shot.mjs --bench lever --out shots/final-lever-1.png
node tools/shot.mjs --bench lever --out shots/final-lever-2.png --az -30 --el 28 --zoom 1.5
```

预期：全部通过，无 `[pageerror]` / `[console.error]`。用 `read_image` 看最终截图与 `shots/app-home.png`、`shots/app-lab.png`、`shots/app-data.png`、`shots/app-conclusion.png`，确认画面写实、没有穿模与错位。

- [ ] **Step 4: 提交**

```powershell
git add -A
git commit -m "docs: README 与 CI；第一期全量验证通过"
```

