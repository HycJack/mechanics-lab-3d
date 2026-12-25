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
  page.setDefaultNavigationTimeout(180000);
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

  // 拖拽热点的按下不算拖拽：轻点（移动不超过 4 px）不触发 onDrag，状态不变；松手时 onEnd 照常收尾
  await page.evaluate(() => {
    const log = (window.__dragLog = []);
    for (const hs of window.__bench.hotspots) {
      if (hs.kind !== 'drag') continue;
      const { onDrag, onEnd } = hs;
      hs.onDrag = (s, info) => { log.push({ label: hs.label, first: info.first }); onDrag?.(s, info); };
      hs.onEnd = (s) => { log.push({ label: hs.label, end: true }); onEnd?.(s); };
    }
  });
  const dragLog = () => page.evaluate(() => window.__dragLog.splice(0));
  const tapAt = await screenOf('blockA');
  const beforeTap = await ops();
  await page.mouse.click(tapAt.x, tapAt.y);
  let log = await dragLog();
  check('轻点拖拽热点：不触发 onDrag，onEnd 照常收尾，状态不变', log.length === 1 && log[0].end === true && JSON.stringify(await ops()) === JSON.stringify(beforeTap), JSON.stringify(log));
  // 真正拖动：恰好一次 first: true（位移从按下点累计），其后都是 first: false，松手时 onEnd 一次
  const x0 = (await ops()).x;
  await dragBy('blockA', [2, 0, 0]);
  log = await dragLog();
  const drags = log.filter((e) => e.end !== true);
  const ends = log.filter((e) => e.end === true);
  check('真正拖动：恰好一次 first: true，其后都是 first: false，松手时 onEnd 一次',
    drags.length >= 2 && drags[0].first === true && drags.slice(1).every((e) => e.first === false) && ends.length === 1 && log[log.length - 1].end === true,
    JSON.stringify(log));
  check('拖拽 2 cm 生效（位移从按下点累计）', near((await ops()).x, x0 + 2), `x: ${x0} → ${(await ops()).x}`);
  await page.evaluate(() => { window.__dragLog.length = 0; });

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
