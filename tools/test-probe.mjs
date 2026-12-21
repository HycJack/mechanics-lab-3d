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
