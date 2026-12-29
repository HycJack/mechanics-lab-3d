// 阿基米德原理试验台（完整应用）的交互测试：真实鼠标事件
// 预览页没有面板、记录按钮与结论区，任务书里这几项只能在完整应用里测，所以这里打开 dist/index.html#exp=buoyancy。
// 无头软件渲染约 1 帧/秒、主循环每帧最多推进 0.05 s 内核时间：等待一律"在页面里快进内核 + 等条件"，不用固定时长。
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

// Linux（GitHub runner 的容器）没有可用的沙箱，/dev/shm 也小
const LINUX_ARGS = process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [];
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [...LINUX_ARGS, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--allow-file-access-from-files', '--hide-scrollbars', '--mute-audio', '--window-size=1440,900'],
});
const errors = [];
let failed = false;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed = true;
};
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
const nearAt = (p, q, tol = 0.01) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= tol;   // 两个世界坐标的距离（cm）
const isStep = (v, step) => typeof v === 'number' && Math.abs(v / step - Math.round(v / step)) < 1e-9;   // 读数落在分度上

// 规格 §6.1 与器材尺寸，独立写出（不取自内核）：铝圆柱 r = 2 cm、h = 5 cm、170 g；铁圆柱 r = 1.6 cm、h = 3.15 cm；
// g = 10 N/kg；水 1.00、盐水 1.10、酒精 0.80 g/cm³；溢水杯满杯液面在杯底上 8 cm，坐在 2.3 cm 高的底座顶面上
const OBJ = { al: { r: 2, h: 5, m: 0.170 }, fe: { r: 1.6, h: 3.15, m: 0.200 } };
const RHO = { water: 1.00, brine: 1.10, alcohol: 0.80 };
const G = 10;
const BASE_TOP = 2.3;
const SURFACE = BASE_TOP + 8;                      // 满杯液面的世界高度 10.3 cm
const THREAD = 6;                                  // 细线长度
const SCALE_LEN = 12;                              // 测力计原长（挂钩挂点到拉环圆心）
const ARM_B = [5.9, 39.5, 0];                      // 横杆 B 的挂点（铁架台在 x = −5：立柱在 x = −15.8，两根横杆的挂点离立柱 7.2 / 21.7）
const HANDLE_TOP = 9.34;                           // 小桶提梁挂点离桶底的高度
const CYL = [14, 0, 0];                            // 量筒位置
// 杯嘴出水点：离杯轴 10 cm；管膛在内壁处的最低点在满杯液面上，管子向下斜 20°，口沿最低点比溢水口低 len·sin20°
const SPOUT = (() => {
  const tilt = (20 * Math.PI) / 180;
  const len = (10 + 0.5 * Math.sin(tilt) - 5) / Math.cos(tilt);
  return [ARM_B[0] - 14.5 + 10, SURFACE - len * Math.sin(tilt), 0];   // 杯轴在横杆 A 的挂点正下方：x = 5.9 − 14.5 = −8.6
})();
const BUCKET_REST = [SPOUT[0] + 1.5, BASE_TOP, 0];  // 小桶坐在底座上，中心在出水点之外 1.5 cm
const displaced = (object, depth) => Math.PI * OBJ[object].r ** 2 * Math.min(depth, OBJ[object].h);   // 排开体积 V（mL）
const weightOf = (object) => OBJ[object].m * G;                                                           // 物重 G（N）
const liquidWeight = (liquid, v) => (RHO[liquid] * G * v) / 1000;                                        // 排开液体的重力（N，真值）
const ST = {
  air: '物块在空气中',
  noG: '还没有测物重（把物块提到液面上）',
  mismatch: '小桶里的液体与浸入深度不对应（把物块提出液面、倒掉小桶里的液体，再重新下放）',
  weigh: '小桶还没挂到测力计 B 称重',
  full: '量筒装不下了（先单击量筒倒掉里面的液体）',
  notPoured: '还没把桶里的液体倒入量筒',
  ok: '可记录',
};
const HINT = '升降物块：上下拖动测力计 A 或物块。称重、倒入量筒：单击小桶。倒掉小桶里的液体：右键、Shift+单击，或把小桶拖开。倒掉量筒里的液体：单击量筒。';

try {
  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(180000);   // 软件渲染慢，30 s 的默认导航超时不够
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console.error]', m.text()); } });

  const lab = (fn, ...a) => page.evaluate(fn, ...a);
  /** 等 n 帧画面（无头软件渲染约 1 帧/秒）：模型与面板要等下一帧才同步到内核状态 */
  const frames = (n = 2) => lab((n) => new Promise((res) => {
    const tick = () => (n-- > 0 ? requestAnimationFrame(tick) : res());
    tick();
  }), n);
  const waitFor = (fn, arg, timeout = 120000) => page.waitForFunction(fn, { timeout, polling: 100 }, arg);
  const waitLab = () => waitFor(() => window.__ready === true && !document.getElementById('lab').hidden && window.__lab?.app?.runtime?.bench?.id === 'buoyancy', undefined, 180000);
  /** 在页面里把内核快进 sec 秒（1/240 s 定步长，读数误差开关照运行时当前的来），再等两帧让模型与面板跟上 */
  const fastForward = async (sec) => {
    await lab((n) => { const r = window.__lab.app.runtime; for (let i = 0; i < n; i++) r.sim.step(r.state, 1 / 240, r.noise); }, Math.round(sec * 240));
    await frames(2);
  };
  const waitStatus = (want) => waitFor((want) => window.__lab.app.runtime.readouts().find((x) => x.key === 'status').text === want, want);
  const waitPanelStatus = (want) => waitFor((want) => document.querySelector('#readouts dd:last-child')?.textContent === want, want);
  const waitHint = (want) => waitFor((want) => document.getElementById('record-hint').textContent === want, want);

  /** 内核状态 + 读数（读数已按量具模型取整；没测的量是 '—'） */
  const snap = () => lab(() => {
    const { runtime } = window.__lab.app;
    const o = runtime.state.ops, d = runtime.state.dyn;
    const r = Object.fromEntries(runtime.readouts().map((x) => [x.key, x.text ?? x.value]));
    return { ...r, liquid: o.liquid, object: o.object, depth: o.depth, hung: o.hung, bucketVol: o.bucketVol, cylVol: o.cylVol, gAir: d.gAir, spilled: d.spilled, weighed: d.weighed, poured: d.poured, g: runtime.state.params.g, t: runtime.state.t, rows: runtime.rows.length, running: runtime.running, noise: runtime.noise };
  });
  /** 模型：铁架台、溢水杯、物块、两支测力计、小桶、量筒、水流的世界坐标与液面；指针位置换算成伸长量（cm） */
  const model = () => lab((scaleLen) => {
    const { THREE, app } = window.__lab;
    const { runtime, view } = app;
    const st = runtime.state;
    const g = view.group;
    const at = (o) => o.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4));
    const retort = g.getObjectByName('retort-stand');
    const can = g.getObjectByName('overflow-can');
    const bucket = g.getObjectByName('bucket');
    const cylinder = g.getObjectByName('cylinder');
    const a = g.getObjectByName('spring-scale-a');
    const b = g.getObjectByName('spring-scale-b');
    const obj = g.getObjectByName('object');
    const stream = g.getObjectByName('stream');
    const armA = retort.userData.armPoint(0).toArray();
    const armB = retort.userData.armPoint(1).toArray();
    const hookA = at(a), hookB = at(b);
    return {
      armA, armB, surface: can.position.y + can.userData.surfaceY, canLiquid: can.userData.liquid, spout: can.userData.spout.toArray(),
      obj: at(obj), hangY: obj.getObjectByName('hang').position.y, al: g.getObjectByName('object-al').visible, fe: g.getObjectByName('object-fe').visible,
      hookA, ringA: at(a.userData.ring), extA: +(armA[1] - scaleLen - hookA[1]).toFixed(4),
      hookB, ringB: at(b.userData.ring), extB: +(armB[1] - scaleLen - hookB[1]).toFixed(4),
      bucket: at(bucket), bucketVol: bucket.userData.volume, bucketLevel: bucket.userData.level, bucketLiquid: bucket.userData.liquid,
      cyl: at(cylinder), cylVol: cylinder.userData.volume, cylLiquid: cylinder.userData.liquid,
      stream: stream.visible, streamLen: stream.scale.y, streamX: stream.position.x,
      scaleA: runtime.sim.scaleA(st, runtime.noise), scaleB: runtime.sim.scaleB(st, runtime.noise),   // 指针应当指的读数
      scaleAoff: runtime.sim.scaleA(st, false), scaleBoff: runtime.sim.scaleB(st, false),              // 关掉读数误差时的读数
    };
  }, SCALE_LEN);
  /**
   * 屏幕位置：{ name, local }（命名物体的局部点）再加世界偏移。
   * 物块与测力计 A 的拖拽平面是竖直面 xy，所以目标点与抓取点取同一个 z。
   */
  const screenOf = (spec, offset = [0, 0, 0]) => lab((spec, offset) => {
    const { THREE, stage, app } = window.__lab;
    const v = app.view.group.getObjectByName(spec.name).localToWorld(new THREE.Vector3(...spec.local));
    v.x += offset[0]; v.y += offset[1]; v.z += offset[2];
    v.project(stage.camera);
    const r = stage.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }, spec, offset);
  const drag = async (from, to, { release = true, steps = 14 } = {}) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps });
    if (release) await page.mouse.up();
  };
  const click = async (pt, opts) => { await page.mouse.click(pt.x, pt.y, opts); };
  // 抓取点：测力计 A 玻璃筒正面（局部 y = −5，翻转后在上方 5 cm）、物块正面、小桶正面、量筒正面
  const SCALE_A = { name: 'spring-scale-a', local: [0, -5, 0.85] };
  const OBJECT = { name: 'object', local: [0, 2.5, 2.05] };
  const BUCKET = { name: 'bucket', local: [0, 3, 3.7] };
  const CYLINDER = { name: 'cylinder', local: [0, 10, 1.5] };
  /** 真实鼠标拖动测力计 A：竖直方向 dy cm（向下为正） */
  const dragScaleA = (dy) => lab((dy) => {
    const { THREE, stage, app } = window.__lab;
    const v = app.view.group.getObjectByName('spring-scale-a').localToWorld(new THREE.Vector3(0, -5, 0.85));
    const p = (y) => { const w = v.clone(); w.y += y; w.project(stage.camera); const r = stage.renderer.domElement.getBoundingClientRect(); return { x: r.left + ((w.x + 1) / 2) * r.width, y: r.top + ((1 - w.y) / 2) * r.height }; };
    return { from: p(0), to: p(-dy) };
  }, dy).then(({ from, to }) => drag(from, to));
  /** 物块在液面上时下放 dy cm，并等内核跟上（溢水记账、读数稳定） */
  const lower = async (dy) => { await dragScaleA(dy); await fastForward(0.6); };
  /** 把物块提出液面（多拖 1 cm，深度夹到 0），并等内核跟上（溢水杯补满） */
  const raise = async () => { const d = (await snap()).depth; await dragScaleA(-(d + 1)); await fastForward(0.6); };
  /** 挂上小桶 → 等读数稳定 → 倒入量筒 → 等状态变成可记录；返回挂上并稳定后的状态 */
  const weighAndPour = async () => {
    await click(await screenOf(BUCKET));
    await fastForward(0.6);
    const hung = await snap();
    await click(await screenOf(BUCKET));
    await fastForward(0.6);
    await waitStatus(ST.ok);
    return hung;
  };
  const labels = () => lab(() => [...document.querySelectorAll('#labels .label')].map((t) => ({ text: t.textContent, hidden: t.hidden })));
  const recordDisabled = () => lab(() => document.getElementById('btn-record').disabled);
  const choiceOn = (label, value) => lab((label, value) => {
    const row = [...document.querySelectorAll('#p-controls .field')].find((f) => f.querySelector('.field-label').textContent === label);
    return row.querySelector(`button[data-value="${value}"]`).classList.contains('on');
  }, label, value);
  /** 面板分段按钮：用真实鼠标点 */
  const clickChoice = async (label, value) => {
    const pt = await lab((label, value) => {
      const row = [...document.querySelectorAll('#p-controls .field')].find((f) => f.querySelector('.field-label').textContent === label);
      const b = row.querySelector(`button[data-value="${value}"]`);
      b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, label, value);
    await page.mouse.click(pt.x, pt.y);
  };
  /** 一行记录是否与当时的读数一致（读数误差打开时每个读数最多差一格：0.1 N、2 mL） */
  const rowOk = (row, s) => {
    const v = displaced(s.object, s.depth);
    const fp = weightOf(s.object) - liquidWeight(s.liquid, v);
    return row.status === ST.ok && row.liquidLabel === s.liquidLabel
      && isStep(row.G, 0.1) && Math.abs(row.G - weightOf(s.object)) <= 0.1 + 1e-9
      && isStep(row.Fp, 0.1) && Math.abs(row.Fp - fp) <= 0.1 + 1e-9
      && near(row.Fb, Math.round((row.G - row.Fp) * 100) / 100, 1e-9)
      && isStep(row.Gd, 0.1) && Math.abs(row.Gd - liquidWeight(s.liquid, v)) <= 0.1 + 1e-9
      && isStep(row.V, 2) && Math.abs(row.V - v) <= 2 + 1e-9;
  };

  // ── 1) 初始状态 ──
  await page.goto(`${url}#exp=buoyancy`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await waitLab();
  await frames(2);
  let s = await snap();
  let m = await model();
  check('初始：物块在空气中、还没测物重（读数面板 G、G排、V 都是「—」）、小桶没挂、桶和量筒是空的',
    s.status === ST.air && s.G === '—' && s.Gd === '—' && s.V === '—' && s.depth === 0 && s.hung === false && s.bucketVol === 0 && s.cylVol === 0 && s.liquid === 'water' && s.object === 'al' && s.g === 10 && s.noise === true, JSON.stringify(s));
  check('初始模型：物块（铝圆柱）底部正好在满杯液面上（y = 10.3），细线 6 cm，测力计 A 的拉环挂在横杆 A 的挂点上，指针在 scaleA(state, noise)；小桶坐在底座上、中心在出水点之外 1.5 cm；量筒在底座右侧；没有水流',
    near(m.surface, SURFACE, 1e-9) && near(m.obj[1], SURFACE, 1e-3) && m.al && !m.fe && near(m.hangY, 5, 1e-9) && near(m.hookA[1] - m.obj[1] - m.hangY, THREAD, 1e-3) && nearAt(m.ringA, m.armA, 1e-3) && near(m.extA, m.scaleA, 1e-3) && nearAt(m.armB, ARM_B, 1e-3) && nearAt(m.ringB, m.armB, 1e-3) && near(m.extB, 0, 1e-3)
    && nearAt(m.bucket, BUCKET_REST, 1e-3) && m.bucketVol === 0 && nearAt(m.cyl, CYL, 1e-3) && m.cylVol === 0 && nearAt(m.spout, SPOUT, 1e-3) && !m.stream, JSON.stringify(m));
  let tags = await labels();
  check('初始浮标：G、F′、G排、V 四个，都可见；没测的量写「—」', tags.length === 4 && tags.every((t) => !t.hidden) && tags[0].text === 'G = —' && tags[1].text === `F′ = ${s.Fp.toFixed(1)} N` && tags[2].text === 'G排 = —' && tags[3].text === 'V = —', JSON.stringify(tags));
  const ann = await lab(() => { const v = window.__lab.app.view; const st = window.__lab.app.runtime.state; const n = v.labels(st).length; v.setAnnotations(false); const off = v.labels(st).length; v.setAnnotations(true); return { n, off, on: v.labels(st).length }; });
  check('setAnnotations 关掉后不再给浮标', ann.n === 4 && ann.off === 0 && ann.on === 4, JSON.stringify(ann));
  check('面板：g 的下拉框在 10、「液体」选中水、「物块」选中铝圆柱、提示语与任务书一致', (await lab(() => document.querySelector('#p-controls select').value)) === '10' && (await choiceOn('液体', 'water')) && (await choiceOn('物块', 'al')) && (await lab(() => document.querySelector('#p-controls .control-hint').textContent)) === HINT);
  await waitHint(ST.air);
  check('初始：记录按钮禁用，旁边写着「物块在空气中」', (await recordDisabled()) === true);

  // ── 2) 测物重：物块在液面上方等读数稳定 ──
  await fastForward(0.6);
  s = await snap();
  check('物块在液面上等读数稳定：记下物重 G（170 g × 10 N/kg = 1.7 N，0.1 N 分度，读数误差打开时最多差一格）', s.gAir !== null && isStep(s.G, 0.1) && Math.abs(s.G - 1.7) <= 0.1 + 1e-9 && s.status === ST.air, `G = ${s.G} N`);

  // ── 3) 真实鼠标拖动测力计 A：物块下放 2.5 cm → 桶里有液体，状态从「物块在空气中」变为「小桶还没挂到测力计 B 称重」──
  await dragScaleA(2.5);
  await frames(2);
  s = await snap();
  m = await model();
  check('拖动测力计 A 下放 2.5 cm：ops.depth = 2.5（像素取整 ±0.1）；物块底部在液面下 2.5 cm，细线仍是 6 cm，横杆 A 跟着下放、测力计 A 的拉环仍挂在挂点上，指针在 scaleA(state, noise)',
    near(s.depth, 2.5, 0.1) && near(m.obj[1], SURFACE - s.depth, 1e-3) && near(m.hookA[1] - m.obj[1] - m.hangY, THREAD, 1e-3) && nearAt(m.ringA, m.armA, 1e-3) && near(m.extA, m.scaleA, 1e-3) && near(m.armA[1], SURFACE - s.depth + 5 + THREAD + SCALE_LEN + m.scaleA, 1e-3),
    `depth = ${s.depth.toFixed(3)}，物块底部 y = ${m.obj[1]}，横杆 A 挂点 y = ${m.armA[1]}，指针 ${m.extA} cm（读数 ${m.scaleA} N）`);
  await fastForward(0.05);
  s = await snap();
  m = await model();
  const v1 = displaced('al', s.depth);
  check('物块下放后内核记账：溢出的液体进小桶（V = π·2²·depth ≈ 31.4 mL），溢水杯仍是满的；杯嘴到小桶之间有一道水流',
    near(s.bucketVol, v1, 1e-6) && near(s.spilled, v1, 1e-6) && near(m.bucketVol, v1, 1e-6) && near(m.surface, SURFACE, 1e-9) && m.stream && near(m.streamX, SPOUT[0], 1e-3) && near(m.streamLen, SPOUT[1] - (BASE_TOP + 0.25 + m.bucketLevel), 1e-3), `桶里 ${s.bucketVol.toFixed(3)} mL，水流长 ${m.streamLen} cm`);
  await fastForward(0.6);
  await waitStatus(ST.weigh);
  await waitPanelStatus(ST.weigh);
  s = await snap();
  check('状态从「物块在空气中」变为「小桶还没挂到测力计 B 称重」', s.status === ST.weigh && s.gAir !== null && s.weighed === null, `状态 = ${s.status}`);
  await waitFor(() => window.__lab.app.view.group.getObjectByName('stream').visible === false);
  check('不再溢水后水流消失', (await model()).stream === false);

  // ── 4) 单击小桶 → 挂上；再单击 → 倒入量筒；状态可记录；点「记录」→ 1 行 ──
  await click(await screenOf(BUCKET));
  await frames(2);
  s = await snap();
  m = await model();
  check('单击小桶：挂到测力计 B 下——提梁顶的挂环在测力计 B 的挂钩上，测力计 B 的拉环在横杆 B 的挂点上，指针在 scaleB(state, noise)',
    s.hung === true && nearAt(m.bucket, [ARM_B[0], m.hookB[1] - HANDLE_TOP, 0], 1e-3) && near(m.bucket[1] + HANDLE_TOP, m.hookB[1], 1e-3) && nearAt(m.ringB, m.armB, 1e-3) && near(m.extB, m.scaleB, 1e-3) && near(m.scaleB, liquidWeight('water', v1), 0.1 + 1e-9), `小桶底部 y = ${m.bucket[1]}，指针 ${m.extB} cm（读数 ${m.scaleB} N）`);
  await fastForward(0.6);
  await waitStatus(ST.notPoured);
  s = await snap();
  check('挂上后等读数稳定：记下 G排（ρgV = 0.314 N，0.1 N 分度，最多差一格）；状态「还没把桶里的液体倒入量筒」', s.weighed !== null && s.weighed.v === s.bucketVol && isStep(s.Gd, 0.1) && Math.abs(s.Gd - liquidWeight('water', v1)) <= 0.1 + 1e-9 && s.status === ST.notPoured, `G排 = ${s.Gd} N`);
  await click(await screenOf(BUCKET));
  await fastForward(0.6);
  await waitStatus(ST.ok);
  await waitPanelStatus(ST.ok);
  await waitHint('');
  s = await snap();
  m = await model();
  check('再单击小桶：液体倒入量筒（量筒读数 = 31.4 mL，按 2 mL 分度读），小桶放回杯嘴下方且是空的；状态「可记录」，记录按钮可用',
    s.hung === false && s.bucketVol === 0 && near(s.cylVol, v1, 1e-6) && s.poured !== null && near(s.poured.v, v1, 1e-6) && s.status === ST.ok && nearAt(m.bucket, BUCKET_REST, 1e-3) && m.bucketVol === 0 && near(m.cylVol, v1, 1e-6) && (await recordDisabled()) === false, `量筒 ${s.cylVol.toFixed(3)} mL，读数 V = ${s.V} mL，状态 = ${s.status}`);
  await page.click('#btn-record');
  const row1 = await lab(() => window.__lab.app.runtime.rows[0]);
  check('点「记录」→ 1 行：G、F′、F浮 = G − F′、G排、V、液体、状态，与读数面板一致', (await snap()).rows === 1 && rowOk(row1, s), JSON.stringify(row1));

  // ── 5) 把物块拖回液面 → 状态「物块在空气中」；记录按钮禁用并写明原因 ──
  await raise();
  await waitStatus(ST.air);
  await waitPanelStatus(ST.air);
  await waitHint(ST.air);
  s = await snap();
  m = await model();
  check('把物块拖回液面：状态「物块在空气中」，记录按钮禁用，旁边写着「物块在空气中」；这一行的称重与量筒读数作废，溢水杯补满',
    s.depth === 0 && s.status === ST.air && (await recordDisabled()) === true && s.weighed === null && s.poured === null && s.spilled === 0 && near(m.obj[1], SURFACE, 1e-3) && nearAt(m.ringA, m.armA, 1e-3), `depth = ${s.depth}，状态 = ${s.status}`);
  tags = await labels();
  check('浮标跟着走：G 已有读数，G排 与 V 回到「—」', tags[0].text === `G = ${s.G.toFixed(1)} N` && tags[2].text === 'G排 = —' && tags[3].text === 'V = —', JSON.stringify(tags));

  // ── 6) 面板换液体 → 小桶、量筒清空 ──
  await clickChoice('液体', 'brine');
  await fastForward(0.05);                        // 只走一步：上下文变化在这一步里生效，物重还没来得及重测
  s = await snap();
  m = await model();
  check('面板把液体换成盐水：小桶、量筒清空，物重要重新测（G 回到「—」），三件器皿的液体都换成盐水',
    s.liquid === 'brine' && s.liquidLabel === '盐水' && s.bucketVol === 0 && s.cylVol === 0 && s.gAir === null && s.G === '—' && s.weighed === null && s.poured === null && (await choiceOn('液体', 'brine')) && m.canLiquid === 'brine' && m.bucketLiquid === 'brine' && m.cylLiquid === 'brine' && m.bucketVol === 0 && m.cylVol === 0, `液体 = ${s.liquidLabel}，桶 ${s.bucketVol} mL，量筒 ${s.cylVol} mL`);
  await fastForward(0.6);
  s = await snap();
  check('物块在液面上等读数稳定：新液体下重新记下物重 G', s.gAir !== null && isStep(s.G, 0.1) && Math.abs(s.G - 1.7) <= 0.1 + 1e-9, `G = ${s.G} N`);

  // ── 7) 右键小桶 → 倒掉桶里的液体；把物块提出液面再下放 → 可以重新称重 ──
  await fastForward(0.6);                          // 物块在液面上：重新测物重
  await lower(2.5);
  s = await snap();
  check('盐水、下放 2.5 cm：桶里有液体，状态「小桶还没挂到测力计 B 称重」', near(s.bucketVol, displaced('al', s.depth), 1e-6) && s.status === ST.weigh, `桶里 ${s.bucketVol.toFixed(3)} mL`);
  await click(await screenOf(BUCKET), { button: 'right' });
  await frames(2);
  s = await snap();
  m = await model();
  check('右键小桶：倒掉桶里的液体（小桶还在杯嘴下方、没挂）', s.bucketVol === 0 && s.hung === false && s.weighed === null && m.bucketVol === 0 && nearAt(m.bucket, BUCKET_REST, 1e-3), `桶里 ${s.bucketVol} mL`);
  await raise();
  await lower(2.5);
  await drag(await screenOf(BUCKET), await screenOf(BUCKET, [5, 0, 0]));
  await frames(2);
  s = await snap();
  check('触屏没有右键：把小桶拖开 5 cm 同样倒掉桶里的液体（桶是空的、没挂时不触发）', near(s.depth, 2.5, 0.1) && s.bucketVol === 0 && s.hung === false, `桶里 ${s.bucketVol} mL`);
  await raise();
  await lower(2.5);
  await page.keyboard.down('Shift');
  await click(await screenOf(BUCKET));
  await page.keyboard.up('Shift');
  await frames(2);
  s = await snap();
  check('Shift+单击小桶：同样倒掉桶里的液体', s.bucketVol === 0 && s.hung === false, `桶里 ${s.bucketVol} mL`);
  await raise();
  await lower(2.5);
  s = await snap();
  check('把物块提出液面再下放：桶里又是这一轮排开的液体，可以重新称重', near(s.bucketVol, displaced('al', s.depth), 1e-6) && s.status === ST.weigh, `桶里 ${s.bucketVol.toFixed(3)} mL，状态 = ${s.status}`);
  await weighAndPour();
  await waitPanelStatus(ST.ok);
  await waitHint('');
  s = await snap();
  await page.click('#btn-record');
  const row2 = await lab(() => window.__lab.app.runtime.rows[1]);
  check('重新称重、倒入量筒后记录第 2 行（盐水）', (await snap()).rows === 2 && rowOk(row2, s) && row2.liquidLabel === '盐水', JSON.stringify(row2));
  // 每记完一组先把量筒倒掉（规格 6.7 第 5 步）：量筒是累加的，不倒掉的话下一组的 V 就是两轮的总量
  await click(await screenOf(CYLINDER));
  await fastForward(0.6);
  s = await snap();
  check('第 2 行记完后单击量筒：倒掉里面的液体（这一行的量筒读数作废）', s.cylVol === 0 && s.poured === null && (await model()).cylVol === 0, `量筒 ${s.cylVol} mL`);

  // ── 8) 量筒里已有 60 mL 以上时再倒 → 倒不进去，状态写「量筒装不下了」 ──
  await raise();
  await lower(5.2);                                 // 浸没：V = π·2²·5 = 62.8 mL
  s = await snap();
  check('物块浸没：桶里 62.8 mL', near(s.depth, 5.2, 0.1) && near(s.bucketVol, Math.PI * 4 * 5, 1e-6), `depth = ${s.depth.toFixed(3)}，桶里 ${s.bucketVol.toFixed(3)} mL`);
  await weighAndPour();
  await waitPanelStatus(ST.ok);
  await waitHint('');
  s = await snap();
  await page.click('#btn-record');
  const row3 = await lab(() => window.__lab.app.runtime.rows[2]);
  check('记录第 3 行（浸没，V ≈ 62.8 mL）', (await snap()).rows === 3 && rowOk(row3, s), JSON.stringify(row3));
  await raise();
  await lower(5.2);
  await click(await screenOf(BUCKET));              // 挂上
  await fastForward(0.6);
  await click(await screenOf(BUCKET));              // 再点：量筒里已有 62.8 mL，倒不进去
  await fastForward(0.6);
  await waitStatus(ST.full);
  await waitPanelStatus(ST.full);
  await waitHint(ST.full);
  s = await snap();
  m = await model();
  check('量筒里已有 62.8 mL 时再倒：倒不进去（量筒、桶里的体积都不变，小桶还挂着），状态「量筒装不下了（先单击量筒倒掉里面的液体）」，记录按钮禁用',
    s.hung === true && near(s.cylVol, Math.PI * 4 * 5, 1e-6) && near(s.bucketVol, Math.PI * 4 * 5, 1e-6) && s.poured === null && s.status === ST.full && (await recordDisabled()) === true && near(m.cylVol, s.cylVol, 1e-6) && near(m.bucketVol, s.bucketVol, 1e-6), `量筒 ${s.cylVol.toFixed(3)} mL，桶里 ${s.bucketVol.toFixed(3)} mL，状态 = ${s.status}`);
  await click(await screenOf(CYLINDER));            // 单击量筒：倒掉
  await fastForward(0.6);
  await waitStatus(ST.notPoured);
  s = await snap();
  check('单击量筒：倒掉里面的液体，状态回到「还没把桶里的液体倒入量筒」', s.cylVol === 0 && s.poured === null && s.hung === true && s.status === ST.notPoured && (await model()).cylVol === 0, `量筒 ${s.cylVol} mL，状态 = ${s.status}`);
  await click(await screenOf(BUCKET));              // 再点一次小桶：这次倒得进去
  await fastForward(0.6);
  await waitStatus(ST.ok);
  s = await snap();
  check('量筒倒空后再点一次小桶：倒进去了，状态「可记录」', s.hung === false && near(s.cylVol, Math.PI * 4 * 5, 1e-6) && s.status === ST.ok, `量筒 ${s.cylVol.toFixed(3)} mL，状态 = ${s.status}`);

  // ── 9) 三组后「得出结论」 ──
  await page.click('#btn-conclude');
  const concl = await lab(() => ({ text: document.getElementById('conclusion').textContent, ok: document.getElementById('conclusion').classList.contains('ok') }));
  const diffs = [row1, row2, row3].map((r) => +(Math.abs(r.Fb - r.Gd)).toFixed(2));
  check('三组数据后点「得出结论」：文本含「F浮 = G排」（每行 |F浮 − G排| ≤ 0.2 N，两组 V 相差 ≥ 5 mL）', concl.ok && concl.text.includes('F浮 = G排') && diffs.every((d) => d <= 0.2 + 1e-9) && Math.abs(row3.V - row1.V) >= 5, `${concl.text} ｜ 三行的 |F浮 − G排| = ${diffs.join(' / ')} N，V = ${[row1.V, row2.V, row3.V].join(' / ')} mL`);

  // ── 10) 数据表与图线 ──
  await page.click('#btn-data');
  const table = await lab(() => ({ head: [...document.querySelectorAll('#data-thead th')].map((e) => e.textContent), rows: [...document.querySelectorAll('#data-tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)), hint: document.getElementById('data-hint').textContent }));
  check('数据表 3 行，列与规格 6.5 一致；F浮 – G排 图画 3 组', table.rows.length === 3 && table.head.join('|') === '#|G / N|F′ / N|F浮 / N|G排 / N|V / mL|液体|状态|' && table.rows[0][6] === '水' && table.rows[1][6] === '盐水' && table.rows[2][6] === '盐水' && table.rows.every((r) => r[7] === ST.ok) && table.hint.includes('共 3 组'), JSON.stringify(table));
  await page.click('#data-close');

  // ── 11) 刷新后存档恢复（显式重载页面，所以这一项一定会跑）──
  // 先把物块提出液面（带着浸没的物块换物块，桶里会留下上一轮液体的两倍体积），再换酒精、换铁圆柱
  await raise();
  await clickChoice('液体', 'alcohol');
  await clickChoice('物块', 'fe');
  await fastForward(0.6);
  await lower(3);                                   // 铁圆柱 r = 1.6：V = π·1.6²·depth ≈ 24.1 mL
  const d3 = (await snap()).depth;
  await weighAndPour();                             // 量筒里 24.1 mL
  await raise();
  await lower(2);                                   // 桶里再有 π·1.6²·2 ≈ 16.1 mL
  s = await snap();
  m = await model();
  check('重载前：酒精、铁圆柱、物块浸入 2 cm、桶里 16.1 mL、量筒里 24.1 mL、3 行数据', s.liquid === 'alcohol' && s.object === 'fe' && near(s.depth, 2, 0.1) && near(s.bucketVol, displaced('fe', s.depth), 1e-6) && near(s.cylVol, displaced('fe', d3), 1e-6) && s.rows === 3 && m.fe && !m.al && near(m.hangY, 3.15, 1e-9), `depth = ${s.depth.toFixed(3)}，桶里 ${s.bucketVol.toFixed(3)} mL，量筒 ${s.cylVol.toFixed(3)} mL`);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await waitLab();
  await frames(2);
  s = await snap();
  m = await model();
  check('刷新后存档恢复：物块在空气中、小桶和量筒是空的、测量作废；液体（酒精）与物块（铁圆柱）的选择、3 行数据都还在',
    s.depth === 0 && s.hung === false && s.bucketVol === 0 && s.cylVol === 0 && s.gAir === null && s.weighed === null && s.poured === null && s.liquid === 'alcohol' && s.object === 'fe' && s.liquidLabel === '酒精' && s.rows === 3 && s.status === ST.air
    && (await choiceOn('液体', 'alcohol')) && (await choiceOn('物块', 'fe')) && m.fe && !m.al && near(m.obj[1], SURFACE, 1e-3) && nearAt(m.bucket, BUCKET_REST, 1e-3) && m.bucketVol === 0 && m.cylVol === 0 && m.canLiquid === 'alcohol', JSON.stringify({ depth: s.depth, hung: s.hung, bucketVol: s.bucketVol, cylVol: s.cylVol, liquid: s.liquid, object: s.object, rows: s.rows }));

  // ── 12) 暂停时拖动：模型立即跟手，内核时间不走；恢复运行后内核跟上 ──
  await fastForward(0.6);
  await page.click('#btn-run');
  const t0 = (await snap()).t;
  await dragScaleA(3);
  await frames(2);
  s = await snap();
  m = await model();
  check('暂停时把测力计 A 拖下 3 cm：模型立即跟手（物块底部在液面下 3 cm、横杆 A 跟着下放、指针在 scaleA(state, noise)），内核时间不走、桶里还没有液体',
    s.running === false && s.t === t0 && near(s.depth, 3, 0.1) && near(m.obj[1], SURFACE - s.depth, 1e-3) && nearAt(m.ringA, m.armA, 1e-3) && near(m.extA, m.scaleA, 1e-3) && s.bucketVol === 0, `t ${t0} → ${s.t}，depth = ${s.depth.toFixed(3)}，物块底部 y = ${m.obj[1]}`);
  await page.click('#btn-run');
  await fastForward(0.6);
  s = await snap();
  check('恢复运行后内核跟上：溢出的液体进小桶（铁圆柱 V = π·1.6²·depth ≈ 24.1 mL）', s.running === true && near(s.bucketVol, displaced('fe', s.depth), 1e-6), `桶里 ${s.bucketVol.toFixed(3)} mL`);

  // ── 13) 读数误差开关：指针跟着面板的开关走 ──
  // 换一个两种开关下读数都不同的状态（酒精、铁圆柱浸入 1.25 cm：F′ 带误差 2.0 N / 不带 1.9 N，G排 带误差 0 / 不带 0.1 N），小桶挂上
  await click(await screenOf(BUCKET), { button: 'right' });   // 倒掉上一轮桶里的液体
  await raise();
  await lower(1.25);
  await click(await screenOf(BUCKET));
  await fastForward(0.6);
  s = await snap();
  m = await model();
  const onA = m.extA, onB = m.extB;
  check('读数误差打开时：两支测力计的指针在 scaleA / scaleB(state, true)（与面板的 F′、G排 一致），并且与不带误差的读数各差一格',
    near(s.depth, 1.25, 0.1) && near(m.extA, m.scaleA, 1e-3) && near(m.extB, m.scaleB, 1e-3) && near(m.scaleA, s.Fp, 1e-9) && near(m.scaleB, s.Gd, 1e-9) && m.scaleA !== m.scaleAoff && m.scaleB !== m.scaleBoff,
    `指针 ${m.extA} / ${m.extB} cm；不带误差的读数是 ${m.scaleAoff} / ${m.scaleBoff} N`);
  await page.click('#btn-noise');
  await fastForward(0.6);
  s = await snap();
  m = await model();
  check('关掉「读数误差」：两支测力计的指针都移到不带误差的读数上（与面板的 F′、G排 一致）',
    s.noise === false && near(m.extA, m.scaleAoff, 1e-3) && near(m.extB, m.scaleBoff, 1e-3) && near(m.scaleAoff, s.Fp, 1e-9) && near(m.scaleBoff, s.Gd, 1e-9) && m.extA !== onA && m.extB !== onB,
    `指针 ${onA} / ${onB} → ${m.extA} / ${m.extB} cm（读数 ${m.scaleAoff} / ${m.scaleBoff} N）`);
  await page.click('#btn-noise');
  await fastForward(0.6);
  m = await model();
  check('再打开「读数误差」：指针回到带误差的读数上', m.extA === onA && m.extB === onB && near(m.extA, m.scaleA, 1e-3) && near(m.extB, m.scaleB, 1e-3), `指针 ${m.extA} / ${m.extB} cm`);

  // ── 14) 物块本身是拖拽热点；空桶挂在测力计 B 下时单击只是放回；空桶没挂时拖开不触发 ──
  await click(await screenOf(BUCKET), { button: 'right' });   // 倒掉这一轮桶里的液体（挂着的桶随之放回杯嘴下方）
  await raise();
  await frames(2);
  s = await snap();
  check('收尾：物块提出液面、小桶空着放在杯嘴下方', s.depth === 0 && s.hung === false && s.bucketVol === 0, JSON.stringify({ depth: s.depth, hung: s.hung, bucketVol: s.bucketVol }));
  // 空桶、没挂：拖开 5 cm 不触发（刚倒入量筒的一行还在记录途中，拖开不该把它作废）
  await drag(await screenOf(BUCKET), await screenOf(BUCKET, [5, 0, 0]));
  await frames(2);
  s = await snap(); m = await model();
  check('空桶没挂时拖开 5 cm：不触发，状态不变', s.hung === false && s.bucketVol === 0 && nearAt(m.bucket, BUCKET_REST, 1e-3), `hung = ${s.hung}，桶里 ${s.bucketVol}`);
  // 空桶挂上：单击 → 挂到测力计 B 下；再单击 → 只是放回（桶是空的，倒不进量筒）
  await click(await screenOf(BUCKET));
  await fastForward(0.6);
  s = await snap();
  const hungEmpty = s.hung === true && s.bucketVol === 0;
  const cylBefore = s.cylVol;
  await click(await screenOf(BUCKET));
  await frames(2);
  s = await snap(); m = await model();
  check('空桶挂在测力计 B 下时单击：只是放回杯嘴下方（不倒入量筒）', hungEmpty && s.hung === false && s.bucketVol === 0 && s.cylVol === cylBefore && nearAt(m.bucket, BUCKET_REST, 1e-3), `hung = ${s.hung}，量筒 ${cylBefore} → ${s.cylVol}`);
  // 物块本身也是拖拽热点：拖物块下放 2 cm
  await drag(await screenOf(OBJECT), await screenOf(OBJECT, [0, -2, 0]));
  await fastForward(0.6);
  s = await snap();
  check('拖动物块本身下放 2 cm：浸入深度 = 2 cm', near(s.depth, 2, 0.1), `depth = ${s.depth.toFixed(3)}`);

  check('没有页面错误', errors.length === 0, errors.join(' | '));
} catch (e) {
  failed = true;
  console.error('[test-buoyancy error]', e.message);
} finally {
  await browser.close();
}
console.log(failed ? 'FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
