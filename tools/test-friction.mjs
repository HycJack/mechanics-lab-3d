// 滑动摩擦力试验台（完整应用）的交互测试：真实鼠标与触摸事件
// 预览页没有面板、记录按钮与结论区，任务书里这几项只能在完整应用里测，所以这里打开 dist/index.html#exp=friction。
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

// 规格 §3.2 的常量，独立写出（不取自内核）：木板 μ = 0.30，木块 100 g，钩码 50 g，g = 10 N/kg
const normal = (n) => (0.100 + 0.050 * n) * 10;     // 压力 N
const friction = (n) => 0.30 * normal(n);           // 木板上匀速时测力计的示数 = μ·N
const STICK_SLIP = '慢档 + 毛巾 + 3 个以上钩码：木块走走停停（黏滑），示数不稳，换中档再记录';

try {
  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(180000);   // 切到触屏（hasTouch 变化）时 Puppeteer 会隐式重载页面；软件渲染慢，30 s 的默认导航超时不够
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
  const waitLab = () => waitFor(() => window.__ready === true && !document.getElementById('lab').hidden && window.__lab?.app?.runtime?.bench?.id === 'friction', undefined, 180000);
  /** 在页面里把内核快进 sec 秒（1/240 s 定步长），再等两帧让模型与面板跟上 */
  const fastForward = async (sec) => {
    await lab((n) => { const r = window.__lab.app.runtime; for (let i = 0; i < n; i++) r.sim.step(r.state, 1 / 240); }, Math.round(sec * 240));
    await frames(2);
  };
  const waitStatus = (want) => waitFor((want) => window.__lab.app.runtime.readouts().find((x) => x.key === 'status').text === want, want);
  const waitPanelStatus = (want) => waitFor((want) => document.querySelector('#readouts dd:last-child')?.textContent === want, want);
  const waitHint = (want) => waitFor((want) => document.getElementById('record-hint').textContent === want, want);

  /** 内核状态 + 读数（读数已按量具模型取整） */
  const snap = () => lab(() => {
    const { runtime } = window.__lab.app;
    const o = runtime.state.ops, d = runtime.state.dyn;
    const r = Object.fromEntries(runtime.readouts().map((x) => [x.key, x.value ?? x.text]));
    return { ...r, n: o.n, face: o.face, surface: o.surface, hand: o.hand, motorOn: o.motor.on, speed: o.motor.speed, g: runtime.state.params.g, x: d.x, Fraw: d.F, t: runtime.state.t, rows: runtime.rows.length, running: runtime.running };
  });
  /** 模型：木块、测力计、拉环、铺垫、钩码的世界坐标与姿态 */
  const model = () => lab(() => {
    const { THREE, app } = window.__lab;
    const g = app.view.group;
    const at = (o) => o.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4));
    const block = g.getObjectByName('block');
    const board = g.getObjectByName('board');
    const scale = g.getObjectByName('spring-scale');
    const weights = g.getObjectByName('weights');
    return {
      block: at(block), hook: at(scale), ring: at(scale.userData.ring), scaleRot: scale.rotation.z,
      blockFace: block.userData.face, bodyRotX: block.getObjectByName('body').rotation.x, hookLocal: block.userData.hookLocal.toArray(),
      boardTop: board.userData.top, boardSurface: board.userData.surface, cotton: g.getObjectByName('pad-cotton').visible, towel: g.getObjectByName('pad-towel').visible,
      weightsShown: weights.visible, weights: weights.children.map((w) => ({ shown: w.visible, pos: w.position.toArray(), rot: w.rotation.z })),
    };
  });
  /**
   * 屏幕位置：'world:[x,y,z]'，或 { name, local?, index? }（命名物体或它的第 index 个子物体的局部点），再加世界偏移。
   * 拖拽平面是水平面，所以目标点与抓取点取同一个 y、同一个 z。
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
  /** 木块朝前的那个面上的一点（两种放法都点得中，而且不在钩码后面） */
  const blockPoint = async () => screenOf({ name: 'block', local: (await snap()).face === 'flat' ? [-2, 1.5, 2.5] : [-2, 2.5, 1.5] });
  /** 木板前沿附近的一点：在木块、测力计、拉环的轮廓之下，点它只会命中木板 / 铺垫 */
  const padPoint = () => screenOf('world:[0,1.2,5]');
  const labels = () => lab(() => [...document.querySelectorAll('#labels .label')].map((t) => ({ text: t.textContent, hidden: t.hidden })));
  const toggle = () => lab(() => document.querySelector('#p-controls .field-toggle input').checked);
  const speedRowHidden = () => lab(() => [...document.querySelectorAll('#p-controls .field')].find((f) => f.querySelector('.field-label').textContent.startsWith('速度')).hidden);
  /** 面板上某一行的分段按钮：按行标签与按钮的 data-value 找 */
  const choose = async (label, value) => {
    const row = await page.evaluateHandle((label) => [...document.querySelectorAll('#p-controls .field')].find((f) => f.querySelector('.field-label').textContent.startsWith(label)), label);
    for (const b of await row.$$('.seg button')) {
      if ((await b.evaluate((e) => e.dataset.value)) === String(value)) { await b.click(); return; }
    }
    throw new Error(`面板里没有 ${label} = ${value}`);
  };
  const stepPlus = async (times) => {
    const b = await page.$('#p-controls .field-stepper .stepper button:last-child');
    for (let i = 0; i < times; i++) await b.click();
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
  await page.goto(`${url}#exp=friction`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await waitLab();
  await frames(2);
  let s = await snap();
  let m = await model();
  check('初始：木块在起点、静止、示数为 0、平放、木板', s.status === '静止' && s.F === 0 && s.n === 0 && s.face === 'flat' && s.surface === 'wood' && near(s.x, 0.10, 1e-12), JSON.stringify(s));
  check('初始模型：木块在板面左端（原点 = 10 − 40 − 4.81），测力计水平挂在挂钩上，拉环在 12 cm 处', near(m.block[0], -34.81, 0.01) && near(m.block[1], 1.2, 1e-6) && near(m.hook[0], -30, 0.01) && near(m.hook[1], 2.7, 1e-6) && near(m.ring[0], -18, 0.01) && near(m.scaleRot, Math.PI / 2, 1e-9) && !m.weightsShown, JSON.stringify(m));
  let tags = await labels();
  check('初始浮标：F、N、v 三个，都可见', tags.length === 3 && tags.every((t) => !t.hidden) && tags.map((t) => t.text).join(' | ') === 'F = 0.0 N | N = 1.00 N | v = 0.0 cm/s', JSON.stringify(tags));
  const ann = await lab(() => { const v = window.__lab.app.view; const st = window.__lab.app.runtime.state; const n = v.labels(st).length; v.setAnnotations(false); const off = v.labels(st).length; v.setAnnotations(true); return { n, off, on: v.labels(st).length }; });
  check('setAnnotations 关掉后不再给浮标', ann.n === 3 && ann.off === 0 && ann.on === 3, JSON.stringify(ann));
  await waitHint('还没有匀速：静止');
  check('初始：记录按钮禁用，旁边写着「还没有匀速：静止」', (await lab(() => document.getElementById('btn-record').disabled)) === true);

  // ── 2) 暂停时拖动木块：模型立即跟手，动力学不动 ──
  await page.click('#btn-run');
  const t0 = (await snap()).t;
  await frames(1);
  await drag(await blockPoint(), await screenOf({ name: 'block', local: [-2, 1.5, 2.5] }, [5, 0, 0]));
  await frames(2);
  s = await snap(); m = await model();
  check('暂停时把木块拖 5 cm：模型立即跟手，内核时间不走', s.running === false && s.t === t0 && near(s.x, 0.15, 1e-6) && near(m.block[0], -29.81, 0.02), `t ${t0} → ${s.t}，x = ${s.x}，木块模型 x = ${m.block[0]}`);
  await drag(await blockPoint(), await screenOf('world:[-38.81,2.7,2.5]'));
  await frames(2);
  s = await snap();
  check('暂停时拖回起点（越界被夹回 0.10 m）', s.t === t0 && near(s.x, 0.10, 1e-12) && near(s.hand, 22, 1e-9), `x = ${s.x}，hand = ${s.hand}`);
  // 暂停时拖拉环：手的低通状态直接跟 ops.hand，拉环模型立即移动
  const ring0 = (await model()).ring[0];
  await drag(await screenOf({ name: 'ring-hit' }), await screenOf({ name: 'ring-hit' }, [2, 0, 0]));
  await frames(2);
  s = await snap(); m = await model();
  check('暂停时把拉环拖 2 cm：拉环模型立即跟手，内核时间不走', s.t === t0 && near(s.hand, 24, 1e-6) && near(m.ring[0], ring0 + 2, 0.05), `t = ${s.t}，hand = ${s.hand}，拉环模型 x ${ring0} → ${m.ring[0]}`);
  await drag(await screenOf({ name: 'ring-hit' }), await screenOf({ name: 'ring-hit' }, [-2, 0, 0]));
  await frames(2);
  await page.click('#btn-run');

  // ── 3) 面板打开「匀速拖动」：加速时不能记录；匀速后 F = 0.3 N ──
  await page.click('#speed button[data-speed="0.25"]');   // 慢放：加速阶段拉长，10 Hz 刷新的面板来得及显示
  await page.click('#p-controls .field-toggle input');
  let gate = await watchGate('加速');
  let g = gate[gate.length - 1];
  check('加速时记录按钮禁用，旁边写着「还没有匀速：加速」', g.hint === '还没有匀速：加速' && g.hint2 === g.hint && g.disabled === true && g.status === '加速', JSON.stringify(gate));
  await page.click('#speed button[data-speed="1"]');
  await fastForward(2);
  await waitStatus('匀速');
  await waitPanelStatus('匀速');
  await waitHint('');
  s = await snap(); m = await model();
  check('匀速后可以记录；F = μ·N = 0.30 × 1.00 = 0.3 N，v = 4.0 cm/s', near(s.F, friction(0), 1e-9) && near(s.N, normal(0), 1e-9) && s.m === 100 && s.area === 40 && near(s.v, 4, 0.051) && (await lab(() => document.getElementById('btn-record').disabled)) === false, `F = ${s.F}，N = ${s.N}，v = ${s.v}，x = ${s.x}`);
  check('匀速时测力计模型跟着伸长：拉环在挂钩前方 12 + F 厘米', near(m.ring[0], s.x * 100 - 40 + 12 + s.Fraw, 0.02) && near(m.hook[0], s.x * 100 - 40, 0.02), `拉环 x = ${m.ring[0]}，挂钩 x = ${m.hook[0]}，F = ${s.Fraw}`);
  tags = await labels();
  check('匀速时浮标：F = 0.3 N，v = 4.0 cm/s', tags.map((t) => t.text).join(' | ') === 'F = 0.3 N | N = 1.00 N | v = 4.0 cm/s' && tags.every((t) => !t.hidden), JSON.stringify(tags));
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
  check('匀速时点「暂停」：拉环模型、示数都不变，内核时间不走', paused.running === false && s.running === false && s.t === paused.t && near(m.ring[0], paused.ring[0], 5e-4) && s.Fraw === paused.F, `t = ${s.t}，拉环 x ${paused.ring[0]} → ${m.ring[0]}，F = ${paused.F} → ${s.Fraw}`);
  await page.click('#btn-run');
  await frames(2);
  await waitStatus('匀速');
  await page.click('#btn-record');
  const row1 = await lab(() => window.__lab.app.runtime.rows[0]);
  check('点「记录」→ 1 行：F 0.3、N 1.00、m 100、木板、40 cm²、匀速', (await snap()).rows === 1 && near(row1.F, 0.3, 1e-9) && row1.N === 1 && row1.m === 100 && row1.surfaceLabel === '木板' && row1.area === 40 && row1.status === '匀速' && row1.surface === 'wood', JSON.stringify(row1));

  // ── 4) 跑到终点：电机自动关，面板开关在 10 Hz 刷新里跟上；记录被挡住并写明原因 ──
  await fastForward(20);
  s = await snap();
  check('木块到终点，电机自动关', s.status === '已到终点' && s.motorOn === false && near(s.x, 0.70, 1e-12), `x = ${s.x}，status = ${s.status}`);
  await waitFor(() => document.querySelector('#p-controls .field-toggle input').checked === false);
  check('内核关掉电机后没有发事件，面板开关仍然弹回，「速度」行随之隐藏', (await toggle()) === false && (await speedRowHidden()) === true);
  await waitHint('木块已到终点，把它拖回起点再测');
  check('到终点时记录按钮禁用，旁边写着「木块已到终点，把它拖回起点再测」', (await lab(() => document.getElementById('btn-record').disabled)) === true);

  // ── 5) 步进器加到 2 个钩码；把木块拖回起点 ──
  await stepPlus(2);
  await frames(2);
  s = await snap(); m = await model();
  check('步进器加到 2 个钩码：两只侧躺在木块上（x = −1.72，y = 顶面 + r，z = ±1.05）', s.n === 2 && s.m === 200 && near(s.N, normal(2), 1e-9) && m.weightsShown && m.weights[0].shown && m.weights[1].shown && !m.weights[2].shown && !m.weights[3].shown
    && near(m.weights[0].pos[0], -1.72, 1e-9) && near(m.weights[0].pos[1], 3.8, 1e-9) && near(m.weights[0].pos[2], 1.05, 1e-9) && near(m.weights[1].pos[2], -1.05, 1e-9) && near(m.weights[0].rot, Math.PI / 2, 1e-9), JSON.stringify(m.weights));
  await drag(await blockPoint(), await screenOf('world:[-38.81,2.7,2.5]'));
  await frames(2);
  s = await snap(); m = await model();
  check('把木块拖回起点：位置、拉环、示数都归位', near(s.x, 0.10, 1e-12) && near(m.block[0], -34.81, 0.01) && near(s.hand, 22, 1e-9) && near(m.ring[0], -18, 0.01) && s.F === 0, `x = ${s.x}，hand = ${s.hand}，F = ${s.F}`);

  // ── 6) 拖动拉环（真实鼠标）：手移动、测力计跟着伸长 ──
  // 先按在拉环的钢丝上（圆片在钢丝后面，热点挂在拉环本体上才拖得动），再偏离圆心按在圆片上（抓取相对，按下时拉环不跳到指针底下）
  const hand0 = s.hand;
  const wire = { name: 'ring', local: [0, 0.5, 0.08] };   // 拉环最左侧钢丝的前表面
  await drag(await screenOf(wire), await screenOf(wire, [1, 0, 0]));
  s = await snap();
  check('按在拉环钢丝上拖 1 cm：手的目标移动 1 cm', near(s.hand - hand0, 1, 0.05), `hand ${hand0} → ${s.hand}`);
  await frames(2);
  const hand1 = (await snap()).hand;
  await drag(await screenOf({ name: 'ring-hit' }, [0.8, 0.6, 0]), await screenOf({ name: 'ring-hit' }, [2.3, 0.6, 0]));
  s = await snap();
  check('偏离圆心按下再拖 1.5 cm：手的目标正好再移动 1.5 cm（抓取相对）', near(s.hand - hand1, 1.5, 0.05), `hand ${hand1} → ${s.hand}`);
  await frames(2);
  s = await snap(); m = await model();
  check('测力计跟着伸长：拉环在挂钩前方 12 + F 厘米', s.Fraw > 0.2 && near(m.ring[0], s.x * 100 - 40 + 12 + s.Fraw, 0.02) && near(m.hook[0], s.x * 100 - 40, 0.02), `F = ${s.Fraw}，拉环 x = ${m.ring[0]}，挂钩 x = ${m.hook[0]}`);

  // ── 7) 再拖一次（面板开「匀速拖动」）：2 个钩码 → F = 0.6 N ──
  await page.click('#p-controls .field-toggle input');
  await fastForward(3);
  await waitStatus('匀速');
  await waitPanelStatus('匀速');
  await waitHint('');
  s = await snap();
  check('2 个钩码匀速：F = μ·N = 0.30 × 2.00 = 0.6 N', near(s.F, friction(2), 1e-9) && near(s.N, normal(2), 1e-9) && s.m === 200 && s.status === '匀速', `F = ${s.F}，N = ${s.N}，x = ${s.x}`);
  await page.click('#btn-record');
  const row2 = await lab(() => window.__lab.app.runtime.rows[1]);
  check('记录第 2 行：F 0.6、N 2.00、m 200', (await snap()).rows === 2 && near(row2.F, 0.6, 1e-9) && row2.N === 2 && row2.m === 200 && row2.status === '匀速', JSON.stringify(row2));
  await page.click('#p-controls .field-toggle input');   // 关掉电机
  await fastForward(2);
  await waitStatus('静止');

  // ── 8) 3D 热点：铺垫、木块放法、右键放回起点、钩码增减、筒身不误触 ──
  await page.mouse.click(...Object.values(await padPoint()));
  await frames(2);
  s = await snap(); m = await model();
  check('单击铺垫：木板 → 棉布', s.surface === 'cotton' && s.surfaceLabel === '棉布' && m.boardSurface === 'cotton' && m.cotton && !m.towel && near(m.boardTop, 1.35, 1e-9), `surface = ${s.surface}，板面高 ${m.boardTop}`);
  await page.mouse.click(...Object.values(await padPoint()));
  await frames(2);
  s = await snap(); m = await model();
  check('再单击铺垫：棉布 → 毛巾，木块跟着垫高', s.surface === 'towel' && s.surfaceLabel === '毛巾' && m.towel && !m.cotton && near(m.boardTop, 1.5, 1e-9) && near(m.block[1], 1.5, 1e-6), `surface = ${s.surface}，板面高 ${m.boardTop}，木块 y = ${m.block[1]}`);
  const body = await screenOf({ name: 'spring-scale', local: [0, -5, 0.95] });
  await page.mouse.click(body.x, body.y);
  await frames(2);
  s = await snap(); m = await model();
  check('点测力计筒身不会穿透到后面的木板、误换接触面', s.surface === 'towel' && s.face === 'flat' && m.boardSurface === 'towel', `surface = ${s.surface}，face = ${s.face}`);
  await page.mouse.click(...Object.values(await blockPoint()));
  await frames(2);
  s = await snap(); m = await model();
  check('单击木块：平放 → 侧放（面积 24 cm²），模型翻 90°，测力计跟到端面中央', s.face === 'side' && s.area === 24 && m.blockFace === 'side' && near(m.bodyRotX, Math.PI / 2, 1e-9) && near(m.hookLocal[1], 2.5, 1e-9) && near(m.hook[1], 4, 1e-6), `face = ${s.face}，area = ${s.area}，测力计 y = ${m.hook[1]}`);
  const xBefore = s.x;
  await page.mouse.click(...Object.values(await blockPoint()), { button: 'right' });
  await frames(2);
  s = await snap(); m = await model();
  check('右键木块：放回起点，拉环退到 12 cm 处', xBefore > 0.15 && near(s.x, 0.10, 1e-12) && near(m.block[0], -34.81, 0.01) && near(s.hand, 22, 1e-9) && near(m.ring[0], -18, 0.01) && s.F === 0, `x ${xBefore} → ${s.x}，hand = ${s.hand}`);
  const weightPoint = () => screenOf({ name: 'weights', index: 1, local: [0, -1.85, 0.8] });   // 最上面那只的圆柱正面
  await page.mouse.click(...Object.values(await weightPoint()));
  await frames(2);
  s = await snap(); m = await model();
  check('单击钩码：加一个（侧放时每层一只，第二层再高 2·r）', s.n === 3 && m.weights[2].shown && near(m.weights[1].pos[1], 5 + 0.8 + 1.6, 1e-9) && near(m.weights[2].pos[1], 5 + 0.8 + 3.2, 1e-9) && near(m.weights[1].pos[2], 0, 1e-9) && near(m.weights[2].pos[2], 0, 1e-9) && near(s.N, normal(3), 1e-9), `n = ${s.n}，N = ${s.N}，钩码 y = ${m.weights.map((w) => w.pos[1])}`);

  // ── 9) 慢档 + 毛巾 + 3 个钩码：从起点开始永远到不了匀速（黏滑），记录被挡住并写明原因 ──
  // （中途从快档切到慢档时木块可能不停顿地跟上去，所以这一项从"重置"后的起点做起：规格给定的模型里这个组合从静止起步必定黏滑）
  await page.click('#btn-reset');                 // 木块回起点、电机关、钩码清零、接触面木板（数据保留）
  await frames(2);
  await stepPlus(3);
  const pp = await padPoint();
  await page.mouse.click(pp.x, pp.y);             // 木板 → 棉布
  await frames(2);
  await page.mouse.click(pp.x, pp.y);             // 棉布 → 毛巾
  await frames(2);
  // 同一任务里开电机并选慢档：中间不隔帧，内核第一步就是慢档（速度行在电机关着时是隐藏的）
  await lab(() => {
    document.querySelector('#p-controls .field-toggle input').click();
    [...document.querySelectorAll('#p-controls .field')].find((f) => f.querySelector('.field-label').textContent.startsWith('速度')).querySelector('.seg button[data-value="2"]').click();
  });
  await fastForward(4);
  s = await snap();
  const gateText = await lab(() => window.__lab.app.bench.recordGate(window.__lab.app.runtime.state));
  check('慢档 + 毛巾 + 3 个钩码（从起点开始）：4 s 内到不了匀速，记录按钮旁写着黏滑的原因', s.status !== '匀速' && gateText === STICK_SLIP && s.speed === 2 && s.surface === 'towel' && s.n === 3 && (await lab(() => document.getElementById('btn-record').disabled)) === true, `status = ${s.status}，x = ${s.x}，原因 = ${gateText}`);
  await choose('速度', 4);
  await frames(3);
  s = await snap();
  check('点「中」：速度回到 4 cm/s', s.speed === 4, `speed = ${s.speed}`);
  await page.click('#p-controls .field-toggle input');   // 关掉电机
  await fastForward(2);
  await waitStatus('静止');
  await page.mouse.click(...Object.values(await blockPoint()));   // 平放 → 侧放：这一节之前木块是侧放的，后面的检查按侧放继续
  await frames(2);
  await page.mouse.click(...Object.values(await weightPoint()), { button: 'right' });
  await frames(2);
  s = await snap(); m = await model();
  await waitHint('还没有匀速：静止');
  check('右键钩码：减一个（3 → 2），记录按钮旁恢复「还没有匀速：静止」', s.n === 2 && !m.weights[2].shown, `n = ${s.n}`);
  await page.focus('#p-controls select');
  await lab(() => { document.querySelector('#p-controls select').value = '9.8'; });   // 学生刚选好、还没提交
  await frames(3);
  const sel = await lab(() => { const e = document.querySelector('#p-controls select'); return { focused: document.activeElement === e, value: e.value, g: window.__lab.app.runtime.state.params.g }; });
  check('10 Hz 刷新不改写正在操作的控件：下拉框保持焦点与未提交的值', sel.focused && sel.value === '9.8' && sel.g === 10, JSON.stringify(sel));
  await page.select('#p-controls select', '9.8');
  const g98 = (await snap()).N;
  await page.select('#p-controls select', '10');
  check('g 下拉框：9.8 → N = 1.96 N；改回 10', near(g98, 1.96, 1e-9) && (await snap()).g === 10, `g = 9.8 时 N = ${g98}`);

  // ── 10) 第三组：木板上、平放、4 个钩码 → F = 0.9 N ──
  await page.mouse.click(...Object.values(await padPoint()));   // 毛巾 → 木板
  await frames(2);
  await page.mouse.click(...Object.values(await blockPoint()));   // 侧放 → 平放
  await frames(2);
  await stepPlus(2);
  await frames(2);
  s = await snap(); m = await model();
  check('毛巾 → 木板、侧放 → 平放、步进器加到 4 个钩码（平放每层两只，第二层再高 2·r）', s.surface === 'wood' && s.face === 'flat' && s.area === 40 && s.n === 4 && near(m.boardTop, 1.2, 1e-9) && near(m.block[1], 1.2, 1e-6)
    && near(m.weights[2].pos[1], 3 + 0.8 + 1.6, 1e-9) && near(m.weights[2].pos[2], 1.05, 1e-9) && near(m.weights[3].pos[1], 3 + 0.8 + 1.6, 1e-9) && near(m.weights[3].pos[2], -1.05, 1e-9), `n = ${s.n}，area = ${s.area}，钩码 y = ${m.weights.map((w) => w.pos[1])}，z = ${m.weights.map((w) => w.pos[2])}`);
  await page.click('#p-controls .field-toggle input');
  await fastForward(3);
  await waitStatus('匀速');
  await waitPanelStatus('匀速');
  await waitHint('');
  s = await snap();
  check('4 个钩码匀速：F = μ·N = 0.30 × 3.00 = 0.9 N', near(s.F, friction(4), 1e-9) && near(s.N, normal(4), 1e-9) && s.m === 300 && s.status === '匀速', `F = ${s.F}，N = ${s.N}，x = ${s.x}`);
  await page.click('#btn-record');
  const row3 = await lab(() => window.__lab.app.runtime.rows[2]);
  check('记录第 3 行：F 0.9、N 3.00、m 300', (await snap()).rows === 3 && near(row3.F, 0.9, 1e-9) && row3.N === 3 && row3.m === 300 && row3.status === '匀速', JSON.stringify(row3));
  await page.click('#p-controls .field-toggle input');   // 关掉电机
  await fastForward(2);
  await waitStatus('静止');

  // ── 11) 面板「接触面」；图线按当前接触面过滤；数据表 ──
  const points = () => lab(() => window.__lab.app.runtime.chartPoints(window.__lab.app.bench.charts[0]).length);
  const pWood = await points();
  await choose('接触面', 'cotton');
  await frames(2);
  s = await snap(); m = await model();
  const surfOn = await lab(() => [...document.querySelectorAll('#p-controls .field')].find((f) => f.querySelector('.field-label').textContent.startsWith('接触面')).querySelector('.seg button.on')?.dataset.value);
  const pCotton = await points();
  await choose('接触面', 'wood');
  await frames(2);
  check('面板「接触面」：点棉布 → 棉布（按钮高亮、铺垫换好），F–N 图只剩 0 个点；点回木板 → 3 个点', s.surface === 'cotton' && surfOn === 'cotton' && m.boardSurface === 'cotton' && m.cotton && !m.towel && pWood === 3 && pCotton === 0 && (await points()) === 3 && (await snap()).surface === 'wood', `木板 ${pWood} 个点，棉布 ${pCotton} 个点，高亮的按钮 = ${surfOn}`);
  await page.click('#btn-data');
  const table = await lab(() => ({ head: [...document.querySelectorAll('#data-thead th')].map((e) => e.textContent), rows: [...document.querySelectorAll('#data-tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)), hint: document.getElementById('data-hint').textContent }));
  check('数据表 3 行，列与规格一致', table.rows.length === 3 && table.head.join('|') === '#|F / N|N / N|m / g|接触面|接触面积 / cm²|状态|' && table.rows[0].slice(1, 7).join('|') === '0.3|1.00|100|木板|40|匀速' && table.rows[2].slice(1, 7).join('|') === '0.9|3.00|300|木板|40|匀速', JSON.stringify(table));
  await page.click('#data-close');

  // ── 12) 刷新后存档恢复：显式重载页面（不依赖 Puppeteer 会不会自动重载），所以这一项一定会跑 ──
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await waitLab();
  await frames(2);
  s = await snap();
  check('刷新后存档恢复：3 行数据、4 个钩码、平放、木板都在；木块回到起点、电机是关的、手在 22 cm', s.rows === 3 && s.n === 4 && s.face === 'flat' && s.surface === 'wood' && near(s.x, 0.10, 1e-9) && s.motorOn === false && near(s.hand, 22, 1e-9) && (await toggle()) === false, JSON.stringify({ rows: s.rows, n: s.n, face: s.face, surface: s.surface, x: s.x, hand: s.hand, motorOn: s.motorOn }));

  // ── 13) 触屏：点一下木块切换放法（切到触屏时 Puppeteer 可能再重载一次，存档照样恢复）──
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1, hasTouch: true });
  await waitLab();
  await frames(2);
  s = await snap();
  const face0 = s.face;
  const tp = await blockPoint();
  await page.touchscreen.tap(tp.x, tp.y);
  await frames(2);
  s = await snap(); m = await model();
  check('触屏点一下木块：平放 ↔ 侧放', s.face === (face0 === 'flat' ? 'side' : 'flat') && m.blockFace === s.face && s.area === (s.face === 'side' ? 24 : 40), `face ${face0} → ${s.face}，area = ${s.area}`);

  // ── 13) 三组数据后得出结论 ──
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
  check('三组数据后点「得出结论」：文本含「压力越大」，三行各自起一行', concl.text.startsWith('数据支持：压力越大') && concl.text.split('\n').length === 3 && concl.whiteSpace === 'pre-line' && concl.starts.every((x) => Math.abs(x) <= 2), `${concl.text.replace(/\n/g, ' ⏎ ')} ｜ white-space = ${concl.whiteSpace}，三行首字左偏 ${concl.starts}`);

  check('没有页面错误', errors.length === 0, errors.join(' | '));
} catch (e) {
  failed = true;
  console.error('[test-friction error]', e.message);
} finally {
  await browser.close();
}
console.log(failed ? 'FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
