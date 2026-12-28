// 斜面机械效率试验台（完整应用）的交互测试：真实鼠标事件
// 预览页没有面板、记录按钮与结论区，任务书里这几项只能在完整应用里测，所以这里打开 dist/index.html#exp=incline。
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
const nearAt = (p, q, tol = 0.01) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol;   // 两个世界坐标 [x, y] 的距离

// 规格 §3.2 / §5 的常量，独立写出（不取自内核）：板长 1 m，木块 100 g，钩码 50 g，g = 10 N/kg，木板 μ = 0.30，棉布 μ = 0.45
const HINGE_X = -50;                      // 铰链的世界 x（cm）
const X0 = 9;                             // 起点：木块挂钩离铰链 9 cm（内核 X0 = 0.09 m）
const HAND0 = X0 + 12;                    // 起点时手的位置（cm）：测力计原长 12 cm
const HOOK_X = 4.81;                      // 木块中心到挂钩挂点的距离（cm）
const TOP = { wood: 1.2, cotton: 1.35 };  // 板面高度（cm）
const MU = { wood: 0.30, cotton: 0.45 };
const weight = (n) => (0.100 + 0.050 * n) * 10;                                                        // 物重 G（N）
const idealF = (h, n, surface) => weight(n) * (h / 100 + MU[surface] * Math.sqrt(1 - (h / 100) ** 2));   // 匀速上坡的拉力（N）
/** 板上离铰链 x cm、离板面 y cm 的点的世界坐标 [x, y]（cm） */
const onBoard = (x, y, h, surface = 'wood') => {
  const th = Math.asin(h / 100);
  const up = TOP[surface] + y;
  return [HINGE_X + x * Math.cos(th) - up * Math.sin(th), x * Math.sin(th) + up * Math.cos(th)];
};
const SHORT = '沿斜面拉过的距离还不到 10 cm，再往上拉一点再记录';
const AT_TOP = '木块已到坡顶，把它拖回坡底再测';
const HINT = '调高度：拖动支架挂钩（或用面板滑块）；放回坡底：右键木块；换接触面：单击板面。';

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
  const waitLab = () => waitFor(() => window.__ready === true && !document.getElementById('lab').hidden && window.__lab?.app?.runtime?.bench?.id === 'incline', undefined, 180000);
  /** 在页面里把内核快进 sec 秒（1/240 s 定步长），再等两帧让模型与面板跟上 */
  const fastForward = async (sec) => {
    await lab((n) => { const r = window.__lab.app.runtime; for (let i = 0; i < n; i++) r.sim.step(r.state, 1 / 240); }, Math.round(sec * 240));
    await frames(2);
  };
  const waitStatus = (want) => waitFor((want) => window.__lab.app.runtime.readouts().find((x) => x.key === 'status').text === want, want);
  const waitPanelStatus = (want) => waitFor((want) => document.querySelector('#readouts dd:last-child')?.textContent === want, want);
  const waitHint = (want) => waitFor((want) => document.getElementById('record-hint').textContent === want, want);

  /** 内核状态 + 读数（读数已按量具模型取整；Fraw 是内核的真值） */
  const snap = () => lab(() => {
    const { runtime } = window.__lab.app;
    const o = runtime.state.ops, d = runtime.state.dyn;
    const r = Object.fromEntries(runtime.readouts().map((x) => [x.key, x.value ?? x.text]));
    return { ...r, n: o.n, h: o.h, surface: o.surface, hand: o.hand, motorOn: o.motor.on, speed: o.motor.speed, g: runtime.state.params.g, x: d.x, pullX: d.pull.x, Fraw: d.F, t: runtime.state.t, rows: runtime.rows.length, running: runtime.running };
  });
  /** 模型：斜面、木块、测力计、拉环、支架挂钩、铺垫、钩码的世界坐标与姿态 */
  const model = () => lab(() => {
    const { THREE, app } = window.__lab;
    const g = app.view.group;
    const at = (o) => o.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4));
    const incline = g.getObjectByName('incline');
    const board = g.getObjectByName('board');
    const block = g.getObjectByName('block');
    const scale = g.getObjectByName('spring-scale');
    const weights = g.getObjectByName('weights');
    // 木块后下角（局部 x = −4、y = 0）沿板离铰链多远（cm）：把世界坐标投影到板的方向上。≥ 0 表示木块整个在板面上
    block.updateWorldMatrix(true, false);
    const corner = block.localToWorld(new THREE.Vector3(-4, 0, 2.5));
    const th = incline.userData.angle;
    const rear = (corner.x - incline.position.x) * Math.cos(th) + (corner.y - incline.position.y) * Math.sin(th);
    return {
      height: incline.userData.height, angle: incline.userData.angle, top: incline.userData.top, rear: +rear.toFixed(4), rearY: +corner.y.toFixed(4),
      boardSurface: board.userData.surface, cotton: g.getObjectByName('pad-cotton').visible, towel: g.getObjectByName('pad-towel').visible,
      block: at(block), blockRot: block.rotation.z, hookLocal: block.userData.hookLocal.toArray(),
      hook: at(scale), ring: at(scale.userData.ring), scaleRot: scale.rotation.z,
      head: at(g.getObjectByName('support-hook')),
      weightsShown: weights.visible, weights: weights.children.map((w) => ({ shown: w.visible, pos: w.position.toArray(), rot: w.rotation.z })),
    };
  });
  /**
   * 屏幕位置：'world:[x,y,z]'，或 { name, local?, index? }（命名物体或它的第 index 个子物体的局部点），再加世界偏移。
   * 拖拽平面是竖直面 xy，所以目标点与抓取点取同一个 z。
   */
  const screenOf = (spec, offset = [0, 0, 0]) => lab((spec, offset) => {
    const { THREE, stage, app } = window.__lab;
    const v = new THREE.Vector3();
    if (typeof spec === 'string') v.set(...JSON.parse(spec.slice(6)));
    else {
      const obj = app.view.group.getObjectByName(spec.name);
      (spec.index === undefined ? obj : obj.children[spec.index]).localToWorld(v.set(...(spec.local || [0, 0, 0])));
    }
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
  /** 木块朝前的那个面上的一点（不在钩码后面） */
  const blockPoint = () => screenOf({ name: 'block', local: [0, 1.5, 2.5] });
  /** 板面上离铰链 x cm、横向 z cm 的一点：木块、测力计、拉环、支架挂钩都碰不到它 */
  const boardPoint = (x, z = 0) => lab((x, z) => {
    const { stage, app } = window.__lab;
    const v = app.view.group.getObjectByName('incline').userData.pointAt(x, 0);
    v.z = z;
    v.project(stage.camera);
    const r = stage.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }, x, z);
  /** 支架挂钩命中代理的正面（z = 7.15）上、托杆上方 1 cm 的一点：按在这里拖的就是挂钩 */
  const hookPoint = () => screenOf({ name: 'hook-hit', local: [0, 1, 7.15] });
  const hookPointUp = (dy) => screenOf({ name: 'hook-hit', local: [0, 1, 7.15] }, [0, dy, 0]);
  /** 拉环圆片的圆心（可再加沿斜面的世界偏移）。圆片比拉杆端面靠近相机 1 mm，圆心处拾取到的一定是拉环 */
  const ringPoint = (offset = [0, 0, 0]) => screenOf({ name: 'ring-hit' }, offset);
  const wirePoint = () => screenOf({ name: 'ring', local: [0, 0.5, 0.08] });   // 拉环钢丝的前表面
  const weightPoint = () => screenOf({ name: 'weights', index: 0, local: [0, -1.85, 0.8] });   // 最前面那只钩码的圆柱正面
  const labels = () => lab(() => [...document.querySelectorAll('#labels .label')].map((t) => ({ text: t.textContent, hidden: t.hidden })));
  const toggle = () => lab(() => document.querySelector('#p-controls .field-toggle input').checked);
  const sliderValue = () => lab(() => document.querySelector('#p-controls input[type="range"]').value);
  const speedRowHidden = () => lab(() => [...document.querySelectorAll('#p-controls .field')].find((f) => f.querySelector('.field-label').textContent.startsWith('速度')).hidden);
  const recordDisabled = () => lab(() => document.getElementById('btn-record').disabled);
  const stepPlus = async (times) => {
    const b = await page.$('#p-controls .field-stepper .stepper button:last-child');
    for (let i = 0; i < times; i++) await b.click();
  };
  /** 面板滑块：用真实鼠标点在轨道上，再用方向键补齐像素取整带来的偏差（步长 0.5 cm） */
  const setSlider = async (value) => {
    const box = await lab(() => {
      const e = document.querySelector('#p-controls input[type="range"]');
      e.scrollIntoView({ block: 'center' });
      const r = e.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height, min: Number(e.min), max: Number(e.max) };
    });
    const THUMB = 16;   // Chrome 滑块拇指的宽度（px）：拇指圆心在 [左 + 8, 右 − 8] 之间走
    await page.mouse.click(box.x + THUMB / 2 + ((value - box.min) / (box.max - box.min)) * (box.w - THUMB), box.y + box.h / 2);
    for (let i = 0; i < 40; i++) {
      const cur = Number(await sliderValue());
      if (cur === value) return;
      await page.keyboard.press(cur < value ? 'ArrowRight' : 'ArrowLeft');
    }
  };
  /** 逐帧读「记录」按钮旁的原因与禁用状态，直到原因里出现 want（或超时） */
  const watchGate = (want, ms = 120000) => lab((want, ms) => new Promise((res) => {
    const seen = [];
    const t0 = performance.now();
    const tick = () => {
      const { runtime } = window.__lab.app;
      const hint = document.getElementById('record-hint').textContent;
      const last = seen[seen.length - 1];
      if (!last || last.hint !== hint) seen.push({ hint, hint2: document.getElementById('data-record-hint').textContent, disabled: document.getElementById('btn-record').disabled, status: runtime.readouts().find((x) => x.key === 'status').text });
      if (hint.includes(want) || performance.now() - t0 > ms) res(seen);
      else requestAnimationFrame(tick);
    };
    tick();
  }), want, ms);

  // ── 1) 初始状态 ──
  await page.goto(`${url}#exp=incline`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await waitLab();
  await frames(2);
  let s = await snap();
  let m = await model();
  check('初始：h = 20、空木块、木板、木块在坡底、静止、示数为 0、手在 21 cm、电机是关的、效率显示「—」',
    s.status === '静止' && s.F === 0 && s.n === 0 && s.h === 20 && s.boardH === 20 && s.surface === 'wood' && s.surfaceLabel === '木板' && near(s.x, X0 / 100, 1e-12) && near(s.hand, HAND0, 1e-9) && s.motorOn === false && near(s.G, 1, 1e-9) && s.eta === 0, JSON.stringify(s));
  check(`初始模型：木块着地面中心在板上 ${X0 - HOOK_X} cm 处并随板倾斜，测力计沿斜面挂在挂钩上（挂钩在板上 ${X0} cm），拉环在板上 ${HAND0} cm 处`,
    nearAt(m.block, onBoard(X0 - HOOK_X, 0, 20)) && near(m.blockRot, Math.asin(0.2), 1e-12) && nearAt(m.hook, onBoard(X0, 1.5, 20)) && nearAt(m.ring, onBoard(HAND0, 1.5, 20)) && near(m.scaleRot, Math.PI / 2 + Math.asin(0.2), 1e-9) && !m.weightsShown, JSON.stringify(m));
  check(`起点时木块整个在板面上：后下角沿板离铰链 ${X0 - HOOK_X - 4} cm（≥ 0，不悬出板端）`, m.rear >= 0 && near(m.rear, X0 - HOOK_X - 4, 0.01), `后下角沿板 ${m.rear} cm，世界 y = ${m.rearY} cm`);
  let tags = await labels();
  check('初始浮标：F、G、η 三个，都可见；η 还没有意义，写「—」', tags.length === 3 && tags.every((t) => !t.hidden) && tags.map((t) => t.text).join(' | ') === 'F = 0.0 N | G = 1.00 N | η = —', JSON.stringify(tags));
  const ann = await lab(() => { const v = window.__lab.app.view; const st = window.__lab.app.runtime.state; const n = v.labels(st).length; v.setAnnotations(false); const off = v.labels(st).length; v.setAnnotations(true); return { n, off, on: v.labels(st).length }; });
  check('setAnnotations 关掉后不再给浮标', ann.n === 3 && ann.off === 0 && ann.on === 3, JSON.stringify(ann));
  check('面板：滑块在 20、提示语与任务书一致、「速度」行在电机关着时隐藏', (await sliderValue()) === '20' && (await lab(() => document.querySelector('#p-controls .control-hint').textContent)) === HINT && (await speedRowHidden()) === true);
  await waitHint('还没有匀速：静止');
  check('初始：记录按钮禁用，旁边写着「还没有匀速：静止」', (await recordDisabled()) === true);

  // ── 2) 暂停时拖动支架挂钩 / 木块 / 拉环：模型立即跟手，动力学不动 ──
  await page.click('#btn-run');
  const t0 = (await snap()).t;
  await frames(1);
  await drag(await hookPoint(), await hookPointUp(3));
  await frames(2);
  s = await snap(); m = await model();
  check('暂停时把支架挂钩拖高 3 cm：斜面模型立即跟手（h = 23，θ = asin 0.23），内核时间不走', s.running === false && s.t === t0 && s.h === 23 && m.height === 23 && near(m.angle, Math.asin(0.23), 1e-12), `t ${t0} → ${s.t}，h = ${s.h}，模型高度 ${m.height}`);
  const th = Math.asin(0.23);
  const along = (d) => [d * Math.cos(th), d * Math.sin(th), 0];   // 沿斜面 d cm 的世界偏移
  await drag(await blockPoint(), await screenOf({ name: 'block', local: [0, 1.5, 2.5] }, along(5)));
  await frames(2);
  s = await snap(); m = await model();
  check(`暂停时把木块沿斜面拖 5 cm：模型立即跟手（挂钩到板上 ${X0 + 5} cm），拉环退到 ${X0 + 17} cm，内核时间不走`, s.t === t0 && near(s.x, (X0 + 5) / 100, 1e-6) && near(s.hand, X0 + 17, 1e-4) && nearAt(m.block, onBoard(X0 + 5 - HOOK_X, 0, 23), 0.02) && nearAt(m.ring, onBoard(X0 + 17, 1.5, 23), 0.02), `t = ${s.t}，x = ${s.x}，hand = ${s.hand}，木块模型 ${m.block}`);
  await drag(await wirePoint(), await screenOf({ name: 'ring', local: [0, 0.5, 0.08] }, along(1)));
  s = await snap();
  check(`暂停时按在拉环钢丝上沿斜面拖 1 cm：手的目标移动 1 cm（${X0 + 17} → ${X0 + 18}）`, near(s.hand, X0 + 18, 0.01), `hand = ${s.hand}`);
  await frames(2);
  await drag(await ringPoint(), await ringPoint(along(2)));
  await frames(2);
  s = await snap(); m = await model();
  check(`暂停时按在拉环圆片的圆心沿斜面拖 2 cm：拉环模型立即跟手（手在 ${X0 + 20} cm，测力计按几何距离伸长 3 cm），内核时间不走`, s.t === t0 && near(s.hand, X0 + 20, 0.01) && nearAt(m.ring, onBoard(X0 + 20, 1.5, 23), 0.02), `t = ${s.t}，hand = ${s.hand}，拉环模型 ${m.ring}`);
  await page.click('#btn-run');
  await click(await blockPoint(), { button: 'right' });
  s = await snap();
  check(`恢复运行后右键木块：放回坡底（挂钩回到 ${X0} cm，手回到 ${HAND0} cm）`, s.running === true && near(s.x, X0 / 100, 1e-12) && s.hand >= HAND0 - 1e-9 && s.hand < HAND0 + 0.3 && s.F <= 0.1, `x = ${s.x}，hand = ${s.hand}，F = ${s.F}`);

  // ── 3) 面板滑块把高度调到 20（先拨到 10 看模型跟着变），再拖动支架挂钩到 30 ──
  await setSlider(10);
  await frames(2);
  s = await snap(); m = await model();
  check('面板滑块拨到 10：ops.h = 10，斜面模型跟着放平（θ = asin 0.1）', s.h === 10 && m.height === 10 && near(m.angle, Math.asin(0.1), 1e-12) && nearAt(m.hook, onBoard(X0, 1.5, 10)), `h = ${s.h}，模型高度 ${m.height}`);
  await setSlider(20);
  await frames(2);
  s = await snap();
  check('面板滑块拨到 20：ops.h = 20', s.h === 20 && (await sliderValue()) === '20', `h = ${s.h}`);
  await drag(await hookPoint(), await hookPointUp(10));
  await frames(2);
  s = await snap(); m = await model();
  check('拖动支架挂钩拖高 10 cm：ops.h = 30，斜面、木块、测力计、拉环都跟着走，面板滑块跟着回到 30；最陡时木块后下角仍在板面上、不碰铰链底板',
    s.h === 30 && m.height === 30 && near(m.angle, Math.asin(0.3), 1e-12) && nearAt(m.block, onBoard(X0 - HOOK_X, 0, 30)) && nearAt(m.hook, onBoard(X0, 1.5, 30)) && nearAt(m.ring, onBoard(HAND0, 1.5, 30))
    && near(m.scaleRot, Math.PI / 2 + Math.asin(0.3), 1e-9) && (await sliderValue()) === '30' && m.rear >= 0 && m.rearY > 0.3, `h = ${s.h}，模型高度 ${m.height}，滑块 ${await sliderValue()}，后下角沿板 ${m.rear} cm、y = ${m.rearY} cm`);

  // ── 4) 打开「匀速拖动」：匀速但拉过的距离不到 10 cm 时不能记录；拉过 10 cm 后 F ≈ 0.586 N，记录第 1 行 ──
  await page.click('#p-controls .field-toggle input');
  check('打开「匀速拖动」：电机开，「速度」行出现', (await snap()).motorOn === true && (await speedRowHidden()) === false);
  await fastForward(0.9);
  let gate = await watchGate('沿斜面拉过的距离还不到 10 cm');
  let g = gate[gate.length - 1];
  check('匀速但拉过的距离不到 10 cm：记录按钮禁用，旁边写着「沿斜面拉过的距离还不到 10 cm，再往上拉一点再记录」', g.hint === SHORT && g.hint2 === g.hint && g.disabled === true && g.status === '匀速', JSON.stringify(gate));
  await fastForward(3);
  await waitStatus('匀速');
  await waitPanelStatus('匀速');
  await waitHint('');
  s = await snap(); m = await model();
  check('空木块、h = 30、木板匀速上坡：dyn.F = G(sinθ + μk cosθ) = 0.586 N，面板读数在 {0.5, 0.6} 里，v = 4.0 cm/s，可以记录',
    near(s.Fraw, idealF(30, 0, 'wood'), 0.002) && [0.5, 0.6].includes(s.F) && near(s.G, 1, 1e-9) && near(s.v, 4, 0.051) && s.h === 30 && s.n === 0 && s.surfaceLabel === '木板' && (await recordDisabled()) === false, `dyn.F = ${s.Fraw}，面板 F = ${s.F}，v = ${s.v}，x = ${s.x}`);
  check('匀速时测力计模型跟着伸长：拉环在挂钩前方 12 + F 厘米（沿斜面）', nearAt(m.ring, onBoard(s.x * 100 + 12 + s.Fraw, 1.5, 30), 0.02) && nearAt(m.hook, onBoard(s.x * 100, 1.5, 30), 0.02), `拉环 ${m.ring}，挂钩 ${m.hook}，F = ${s.Fraw}`);
  tags = await labels();
  check('匀速时浮标：F = 面板读数，G = 1.00 N，η 是一个百分数', tags.length === 3 && tags.every((t) => !t.hidden) && tags[0].text === `F = ${s.F.toFixed(1)} N` && tags[1].text === 'G = 1.00 N' && /^η = \d+\.\d %$/.test(tags[2].text), JSON.stringify(tags));
  // 电机开着时目标领先手 v·τ：暂停不能把这段领先抹掉（否则拉环会跳、示数会变）。
  // 在页面里一次完成"点暂停 + 读状态"，中间不隔帧
  const paused = await lab(() => {
    const { THREE, app } = window.__lab;
    document.getElementById('btn-run').click();
    const ring = app.view.group.getObjectByName('spring-scale').userData.ring.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4));
    return { t: app.runtime.state.t, F: app.runtime.state.dyn.F, ring, running: app.runtime.running };
  });
  await frames(3);
  s = await snap(); m = await model();
  check('匀速时点「暂停」：拉环模型、示数都不变，内核时间不走', paused.running === false && s.running === false && s.t === paused.t && nearAt(m.ring, paused.ring, 5e-4) && s.Fraw === paused.F, `t = ${s.t}，拉环 ${paused.ring} → ${m.ring}，F = ${paused.F} → ${s.Fraw}`);
  await page.click('#btn-run');
  await frames(2);
  await waitStatus('匀速');
  await page.click('#btn-record');
  const row1 = await lab(() => window.__lab.app.runtime.rows[0]);
  check('点「记录」→ 1 行：G 1.00、木板、匀速、F 在 {0.5, 0.6} 里、s ≥ 10 cm、k ≈ 0.3', (await snap()).rows === 1 && near(row1.G, 1, 1e-9) && row1.surfaceLabel === '木板' && row1.surface === 'wood' && row1.status === '匀速' && [0.5, 0.6].includes(row1.F) && row1.s >= 10 && near(row1.k, 0.3, 0.02), JSON.stringify(row1));

  // ── 5) 右键木块放回坡底；单击板面 → 棉布；步进器加到 2 个钩码 → 匀速 → F ≈ 1.459 N，记录第 2 行 ──
  await click(await blockPoint(), { button: 'right' });
  s = await snap();
  check(`右键木块：放回坡底（挂钩回到 ${X0} cm，手回到 ${HAND0} cm 附近，电机还开着）`, near(s.x, X0 / 100, 1e-12) && s.hand >= HAND0 - 1e-9 && s.hand < HAND0 + 0.3 && s.motorOn === true, `x = ${s.x}，hand = ${s.hand}`);
  await click(await boardPoint(45));
  await frames(2);
  s = await snap(); m = await model();
  check('单击板面：木板 → 棉布，铺垫铺上、板面垫高到 1.35 cm', s.surface === 'cotton' && s.surfaceLabel === '棉布' && m.boardSurface === 'cotton' && m.cotton && !m.towel && near(m.top, 1.35, 1e-9), `surface = ${s.surface}，板面高 ${m.top}`);
  await stepPlus(2);
  await frames(2);
  await click(await weightPoint(), { button: 'right' });
  await frames(1);
  const n1 = (await snap()).n;
  await click(await weightPoint());
  await frames(2);
  s = await snap(); m = await model();
  check('步进器加到 2 个钩码；3D 里右键钩码减一个、单击钩码加一个：两只侧躺在木块上（x = −1.72，y = 顶面 + r，z = ±1.05）',
    n1 === 1 && s.n === 2 && near(s.G, 2, 1e-9) && m.weightsShown && m.weights[0].shown && m.weights[1].shown && !m.weights[2].shown && !m.weights[3].shown
    && near(m.weights[0].pos[0], -1.72, 1e-9) && near(m.weights[0].pos[1], 3.8, 1e-9) && near(m.weights[0].pos[2], 1.05, 1e-9) && near(m.weights[1].pos[2], -1.05, 1e-9) && near(m.weights[0].rot, Math.PI / 2, 1e-9), JSON.stringify(m.weights));
  await fastForward(4);
  await waitStatus('匀速');
  await waitPanelStatus('匀速');
  await waitHint('');
  s = await snap();
  check('2 个钩码、棉布匀速上坡：dyn.F = 2(sinθ + 0.45 cosθ) = 1.459 N', near(s.Fraw, idealF(30, 2, 'cotton'), 0.002) && near(s.G, 2, 1e-9) && s.n === 2 && s.surfaceLabel === '棉布' && (await recordDisabled()) === false, `dyn.F = ${s.Fraw}，面板 F = ${s.F}，x = ${s.x}`);
  await page.click('#btn-record');
  const row2 = await lab(() => window.__lab.app.runtime.rows[1]);
  check('记录第 2 行：G 2.00、棉布、匀速', (await snap()).rows === 2 && near(row2.G, 2, 1e-9) && row2.surfaceLabel === '棉布' && row2.surface === 'cotton' && row2.status === '匀速', JSON.stringify(row2));

  // ── 6) 右键木块放回坡底；单击板面回到木板（板面只有木板 ↔ 棉布两种状态，从棉布单击一次就是木板）；步进器加到 4 个钩码 → 匀速 → 记录第 3 行 ──
  await click(await blockPoint(), { button: 'right' });
  await click(await boardPoint(45));
  await frames(2);
  s = await snap();
  check('再次单击板面：棉布 → 木板', s.surface === 'wood' && s.surfaceLabel === '木板', `surface = ${s.surface}`);
  await stepPlus(2);
  await frames(2);
  s = await snap(); m = await model();
  check('步进器加到 4 个钩码：每层两只，第二层再高 2·r', s.n === 4 && near(s.G, 3, 1e-9) && m.weights[2].shown && m.weights[3].shown && near(m.weights[2].pos[1], 3 + 0.8 + 1.6, 1e-9) && near(m.weights[2].pos[2], 1.05, 1e-9) && near(m.weights[3].pos[1], 3 + 0.8 + 1.6, 1e-9) && near(m.weights[3].pos[2], -1.05, 1e-9), `n = ${s.n}，钩码 y = ${m.weights.map((w) => w.pos[1])}，z = ${m.weights.map((w) => w.pos[2])}`);
  await fastForward(4);
  await waitStatus('匀速');
  await waitPanelStatus('匀速');
  await waitHint('');
  s = await snap();
  check('4 个钩码、木板匀速上坡：dyn.F = 3(sinθ + 0.3 cosθ) = 1.759 N', near(s.Fraw, idealF(30, 4, 'wood'), 0.002) && near(s.G, 3, 1e-9) && s.n === 4 && s.surfaceLabel === '木板', `dyn.F = ${s.Fraw}，面板 F = ${s.F}，x = ${s.x}`);
  await page.click('#btn-record');
  const row3 = await lab(() => window.__lab.app.runtime.rows[2]);
  check('记录第 3 行：G 3.00、木板、匀速', (await snap()).rows === 3 && near(row3.G, 3, 1e-9) && row3.surfaceLabel === '木板' && row3.surface === 'wood' && row3.status === '匀速', JSON.stringify(row3));
  await page.keyboard.down('Shift');
  await click(await blockPoint());
  await page.keyboard.up('Shift');
  s = await snap();
  check('Shift+单击木块：放回坡底（触屏没有右键时的等价操作）', near(s.x, X0 / 100, 1e-12) && s.hand >= HAND0 - 1e-9 && s.hand < HAND0 + 0.3, `x = ${s.x}，hand = ${s.hand}`);

  // ── 7) 三组后「得出结论」 ──
  await page.click('#btn-conclude');
  const concl = await lab(() => {
    const e = document.getElementById('conclusion');
    const cs = getComputedStyle(e);
    const node = e.firstChild;                                   // 结论是一段文本，三行用 \n 连起来
    const parts = node.textContent.split('\n');
    const left = e.getBoundingClientRect().left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    // 每一行的第一个字离内容区左沿多远：分行显示时三行都从左沿起；不分行（white-space: normal）时第二、三行会接在前一行后面
    const starts = parts.map((_, i) => {
      const at = parts.slice(0, i).join('\n').length + (i ? 1 : 0);
      const r = document.createRange();
      r.setStart(node, at);
      r.setEnd(node, at + 1);
      return Math.round(r.getBoundingClientRect().left - left);
    });
    return { text: e.textContent, ok: e.classList.contains('ok'), whiteSpace: cs.whiteSpace, starts };
  });
  check('三组数据后点「得出结论」：文本含「不能省功」，三行各自起一行', concl.text.includes('不能省功') && concl.text.split('\n').length === 3 && concl.whiteSpace === 'pre-line' && concl.starts.every((x) => Math.abs(x) <= 2), `${concl.text.replace(/\n/g, ' ⏎ ')} ｜ white-space = ${concl.whiteSpace}，三行首字左偏 ${concl.starts}`);

  // ── 8) 数据表与图线 ──
  await page.click('#btn-data');
  const table = await lab(() => ({ head: [...document.querySelectorAll('#data-thead th')].map((e) => e.textContent), rows: [...document.querySelectorAll('#data-tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)), hint: document.getElementById('data-hint').textContent }));
  check('数据表 3 行，列与规格 5.5 一致；η–倾斜程度图只画当前接触面（木板）的 2 组',
    table.rows.length === 3 && table.head.join('|') === '#|G / N|h′ / cm|s / cm|F / N|W有 / J|W总 / J|η / %|接触面|状态|' && table.rows[0][1] === '1.00' && table.rows[0][8] === '木板' && table.rows[0][9] === '匀速'
    && table.rows[1][1] === '2.00' && table.rows[1][8] === '棉布' && table.rows[2][1] === '3.00' && table.rows[2][8] === '木板' && table.hint.includes('共 2 组'), JSON.stringify(table));
  await page.click('#data-close');

  // ── 9) 刷新后存档恢复（显式重载页面，所以这一项一定会跑）──
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await waitLab();
  await frames(2);
  s = await snap();
  check(`刷新后存档恢复：3 行数据、4 个钩码、高度 30、木板都在；木块回到坡底、电机是关的、手在 ${HAND0} cm`, s.rows === 3 && s.n === 4 && s.h === 30 && s.surface === 'wood' && near(s.x, X0 / 100, 1e-9) && s.motorOn === false && near(s.hand, HAND0, 1e-9) && (await toggle()) === false && (await sliderValue()) === '30', JSON.stringify({ rows: s.rows, n: s.n, h: s.h, surface: s.surface, x: s.x, hand: s.hand, motorOn: s.motorOn }));

  // ── 10) 拉到坡顶：电机自动关，记录被挡住并写明原因 ──
  await page.click('#p-controls .field-toggle input');
  await fastForward(25);
  s = await snap();
  check('木块到坡顶，电机自动关', s.status === '已到终点' && s.motorOn === false && near(s.x, 0.83, 1e-12), `x = ${s.x}，status = ${s.status}`);
  await waitFor(() => document.querySelector('#p-controls .field-toggle input').checked === false);
  await waitHint(AT_TOP);
  check('到坡顶时记录按钮禁用，旁边写着「木块已到坡顶，把它拖回坡底再测」，「速度」行随之隐藏', (await recordDisabled()) === true && (await speedRowHidden()) === true);

  check('没有页面错误', errors.length === 0, errors.join(' | '));
} catch (e) {
  failed = true;
  console.error('[test-incline error]', e.message);
} finally {
  await browser.close();
}
console.log(failed ? 'FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
