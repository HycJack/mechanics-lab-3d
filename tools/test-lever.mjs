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

// Linux（GitHub runner 的容器）没有可用的沙箱，/dev/shm 也小
const LINUX_ARGS = process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [];
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [...LINUX_ARGS, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--allow-file-access-from-files', '--hide-scrollbars', '--mute-audio', '--window-size=1100,760'],
});
const errors = [];
let failed = false;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed = true;
};
try {
  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(180000);   // 切到触屏（hasTouch 变化）时 Puppeteer 会隐式重载页面；软件渲染慢，30 s 的默认导航超时不够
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
  /** 命名物体、尺身局部坐标 '[x,y,z]' 或世界坐标 'world:[x,y,z]' 加世界偏移后的屏幕位置 */
  const screenOf = (name, offset = [0, 0, 0]) => page.evaluate((name, offset) => {
    const { THREE, stage, view } = window.__bench;
    const v = new THREE.Vector3();
    if (name.startsWith('world:')) v.set(...JSON.parse(name.slice(6)));
    else if (name.startsWith('[')) view.group.getObjectByName('lever-beam').localToWorld(v.set(...JSON.parse(name)));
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
  /**
   * 等到状态为 want，并且已经稳定了 0.4 s（内核时间）。
   * 无头软件渲染只有约 1 帧/秒，而运行时每帧最多推进 0.05 s 内核时间，按墙上时钟等 30 s 远远不够；
   * 杠杆摆到最高点的一瞬间角速度过零，状态也会短暂等于 want。所以等待期间用 4 倍速快进
   * （仍是 1/240 s 定步长，每帧 48 步），并要求状态连续保持 0.4 s——指针操作本身都在 1 倍速下进行。
   */
  const waitStatus = async (want) => {
    await page.evaluate(() => { window.__settle = null; window.__bench.runtime.setTimeScale(4); });
    try {
      await page.waitForFunction((want) => {
        const { runtime } = window.__bench;
        const ok = runtime.readouts().find((x) => x.key === 'status').text === want;
        const m = window.__settle || (window.__settle = { want: null, t: 0 });
        if (!ok || m.want !== want) { m.want = ok ? want : null; m.t = runtime.state.t; return false; }
        return runtime.state.t - m.t >= 0.4;
      }, { timeout: 300000, polling: 100 }, want);
    } finally {
      await page.evaluate(() => window.__bench.runtime.setTimeScale(1));
    }
  };
  /**
   * 等到杠杆静止（角速度连续 0.4 s 低于阈值，内核时间）；同 waitStatus，4 倍速快进。
   * 不能直接按墙上时钟等 |ω| < 1e-3：软件渲染约 1 帧/秒，30 s 只推进 1.5 s 内核时间，停不下来；
   * 而且刚改完 ops、下一帧还没跑时 ω 还是上一状态的 0，会立刻"通过"。
   */
  const waitStill = async () => {
    await page.evaluate(() => { window.__settle = null; window.__bench.runtime.setTimeScale(4); });
    try {
      await page.waitForFunction(() => {
        const { runtime } = window.__bench;
        const ok = Math.abs(runtime.state.dyn.omega) < 1e-3;
        const m = window.__settle || (window.__settle = { want: null, t: 0 });
        if (!ok || m.want !== 'still') { m.want = ok ? 'still' : null; m.t = runtime.state.t; return false; }
        return runtime.state.t - m.t >= 0.4;
      }, { timeout: 300000, polling: 100 });
    } finally {
      await page.evaluate(() => window.__bench.runtime.setTimeScale(1));
    }
  };
  const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
  /** 等 n 帧画面（无头软件渲染约 1 帧/秒）：模型要等下一帧才同步到内核状态 */
  const frames = (n = 2) => page.evaluate((n) => new Promise((res) => {
    const tick = () => (n-- > 0 ? requestAnimationFrame(tick) : res());
    tick();
  }), n);

  // 1) 初始：右端下沉
  await waitStatus('右端下沉');
  let s = await snap();
  check('初始右端下沉约 8.5°', s.theta < -0.13 && s.theta > -0.165, `θ = ${s.theta}`);

  // 1b) 左半段轻推：抓着 x = −25 的尺面向下拖 3 cm，指针会越过支点高度那条射线——
  //     方位角之差若不折算就会跳 2π，偏角被夹到限位（−15°）；折算后应当朝水平方向转约 7°
  const thStart = (await snap()).theta;
  await drag(await screenOf('[-25,-2.2,0.3]'), await screenOf('[-25,-2.2,0.3]', [0, -3, 0]), { release: false });
  await frames(2);   // 模型等一帧才同步到内核状态
  const nudge = await page.evaluate(() => {
    const { runtime, view } = window.__bench;
    return { theta: runtime.state.dyn.theta, held: runtime.state.dyn.held, rot: view.group.getObjectByName('lever-beam').rotation.z };
  });
  check('左半段轻推越过支点高度：朝水平方向转，模型跟着偏角', nudge.held && nudge.theta < 0 && nudge.theta > thStart - 0.1 && nudge.rot === nudge.theta, `θ₀ = ${thStart}, θ = ${nudge.theta}, rotation.z = ${nudge.rot}`);
  await page.mouse.up();
  await waitStatus('右端下沉');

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

  // 9) 测力计：启用 → 竖直拉 2 N → 斜拉 → 调到平衡
  await page.evaluate(() => { const r = window.__bench.runtime; r.setControl('ops.nutL', -1.5); r.setControl('ops.nutR', -1.5); });
  await page.evaluate(() => { const r = window.__bench.runtime; r.setControl('ops.scale.on', true); r.setControl('ops.left.n', 2); r.setControl('ops.left.pos', 15); });
  await waitStill();
  s = await snap();
  check('启用测力计：右侧钩码清零，拉环在挂钩下方，杠杆被拉向右侧', s.right.n === 0 && s.status === '右端下沉' && s.F2 > 0.5 && s.F2 < 2.3 && s.l2 > 12 && s.l2 < 15, `status = ${s.status}, F2 = ${s.F2}, l2 = ${s.l2}`);
  // 模型层：测力计可见、拉环在"手"上、作用线/力臂/直角标记都画出来；按住圆片上偏离圆心 1 cm 的点，拉环不跳到指针底下
  const model = () => page.evaluate(() => {
    const { THREE, view, runtime } = window.__bench;
    const sc = view.group.getObjectByName('spring-scale');
    const ring = sc.userData.ring.getWorldPosition(new THREE.Vector3());
    const hand = runtime.state.ops.scale;
    const shown = (name) => !!view.group.getObjectByName(name)?.visible;
    return { visible: sc.visible, F: runtime.sim.scaleForce(runtime.state).F, ring: [ring.x, ring.y], ringError: Math.hypot(ring.x - hand.hx, ring.y - hand.hy), action: shown('action-line'), arm: shown('arm-line'), corner: shown('right-angle-1') && shown('right-angle-2') };
  });
  const hand0 = (await snap()).scale;
  const off = await screenOf('ring', [0.8, 0.6, 0]);            // 圆片上偏离圆心 1 cm 的点
  const to = await screenOf('ring', [-1.2, 0.6, 0]);            // 从这个点向左拖 2 cm
  await page.mouse.move(off.x, off.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  const m = await model();
  await page.mouse.up();
  const hand1 = (await snap()).scale;
  const moved = Math.hypot(hand1.hx - hand0.hx, hand1.hy - hand0.hy);   // 手实际移动的距离：应当正好是拖动的 2 cm
  check('测力计模型：可见，拉环在手上，作用线、力臂与直角标记都画出；偏离圆心按下再拖 2 cm，拉环只移动 2 cm', m.visible && m.F > 0 && m.ringError < 0.05 && m.action && m.arm && m.corner && Math.abs(moved - 2) < 0.15, `F = ${m.F}, ringError = ${m.ringError}, moved = ${moved}, action = ${m.action}, arm = ${m.arm}, corner = ${m.corner}`);
  await drag(await screenOf('ring', [0, 0, 0]), await screenOf('world:[25,15,0]'));
  await waitStill();
  s = await snap();
  check('斜拉：拉力变小，杠杆不再平衡', s.status === '左端下沉' && s.F2 < 1.9, `status = ${s.status}, F2 = ${s.F2}, l2 = ${s.l2}`);
  await drag(await screenOf('ring', [0, 0, 0]), await screenOf('world:[15,10.34,0]'));
  await waitStatus('平衡');
  s = await snap();
  check('竖直拉到 1 N × 15 cm → 平衡', near(s.F2, 1, 0.11) && near(s.l2, 15, 0.11) && near(s.F1 * s.l1, s.F2 * s.l2, 1.6), `F2 = ${s.F2}, l2 = ${s.l2}`);

  check('没有页面错误', errors.length === 0, errors.join(' | '));
} catch (e) {
  failed = true;
  console.error('[test-lever error]', e.message);
} finally {
  await browser.close();
}
console.log(failed ? 'FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
