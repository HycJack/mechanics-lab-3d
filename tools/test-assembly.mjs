// 自由组装台（杠杆）交互测试：真实拖放支架、杠杆尺、钩码，记录、得出结论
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

try {
  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(180000);
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console.error]', m.text()); } });
  const lab = (fn, ...a) => page.evaluate(fn, ...a);
  const frames = (n = 2) => lab((n) => new Promise((res) => {
    const tick = () => (n-- > 0 ? requestAnimationFrame(tick) : res());
    tick();
  }), n);
  const status = () => lab(() => window.__lab.app.runtime.readouts().find((r) => r.key === 'status').text);
  const state = () => lab(() => JSON.parse(JSON.stringify(window.__lab.app.runtime.state.ops)));
  const screenOf = (wx, wy) => lab((wx, wy) => {
    const { THREE, stage } = window.__lab;
    const v = new THREE.Vector3(wx, wy, 0).project(stage.camera);
    const r = stage.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }, wx, wy);
  const drag = async (from, to, steps = 16) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps });
    await page.mouse.up();
    await frames(1);
  };
  const clickWorld = async (wx, wy) => {
    await page.mouse.click((await screenOf(wx, wy)).x, (await screenOf(wx, wy)).y);
    await frames(1);
  };

  await page.goto(`${url}#exp=assembly`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  await frames(2);
  check('进入自由组装台', (await lab(() => location.hash)) === '#exp=assembly' && (await page.$eval('#lab-title', (e) => e.textContent)) === '自由组装：杠杆');
  check('初始状态：还没有放支架', (await status()) === '还没有放支架');
  check('初始记录按钮禁用', await page.$eval('#btn-record', (b) => b.disabled));

  // 1. 支架：从零件盘 (-92, 0) 拖到台面中央
  await drag(await screenOf(-46, 1), await screenOf(0, 1));
  check('支架拖到台面中央放下了', (await state()).placed.stand === true && (await status()) === '把杠杆尺装到支架上');

  // 2. 杠杆尺：从 (-46, 5.2) 拖到支点 (0, 28)
  await drag(await screenOf(30, 2.7), await screenOf(0, 25.5));
  check('杠杆尺装到支架上了', (await state()).placed.beam === true && (await status()) === '平衡');

  // 3. 挂两只钩码到两侧 10 cm 孔，平衡
  await drag(await screenOf(-24, 2.1), await screenOf(-10, 24.65));
  await drag(await screenOf(-19, 2.1), await screenOf(10, 24.65));
  let ops = await state();
  check('左右各挂一只钩码（10 cm 孔）', ops.left.n === 1 && ops.left.pos === 10 && ops.right.n === 1 && ops.right.pos === 10 && (await status()) === '平衡', JSON.stringify(ops));
  await page.waitForFunction('!document.querySelector("#btn-record").disabled', { timeout: 5000 });
  check('平衡时可以记录', !(await page.$eval('#btn-record', (b) => b.disabled)));
  await page.click('#btn-record');
  await frames(1);
  check('记录第一组', (await lab(() => window.__lab.app.runtime.rows.length)) === 1 && (await lab(() => window.__lab.app.runtime.rows[0].status)) === '平衡');

  // 4. 第三只钩码挂到左侧 5 cm 孔：左侧 2 只 × 5 cm = 右侧 1 只 × 10 cm
  await drag(await screenOf(-24, 2.1), await screenOf(-5, 24.65));
  ops = await state();
  check('加钩码后仍平衡（2 × 5 = 1 × 10）', ops.left.n === 2 && ops.left.pos === 5 && ops.right.n === 1 && (await status()) === '平衡', JSON.stringify(ops));
  await page.click('#btn-record');
  await frames(1);
  check('记录第二组', (await lab(() => window.__lab.app.runtime.rows.length)) === 2 && (await lab(() => window.__lab.app.runtime.rows[1].F1)) === 1);

  // 5. 第四只钩码挂到右侧 5 cm 孔：两侧各 2 只 × 5 cm
  await drag(await screenOf(-24, 2.1), await screenOf(5, 24.65));
  ops = await state();
  check('右侧也加一只后仍平衡（2 × 5 = 2 × 5）', ops.left.n === 2 && ops.right.n === 2 && ops.right.pos === 5 && (await status()) === '平衡', JSON.stringify(ops));
  await page.click('#btn-record');
  await frames(1);
  check('记录第三组', (await lab(() => window.__lab.app.runtime.rows.length)) === 3);
  await page.click('#btn-conclude');
  await frames(1);
  const conclusion = await page.$eval('#conclusion', (e) => ({ text: e.textContent, cls: e.className }));
  check('三组数据得出结论', /F₁l₁ = F₂l₂/.test(conclusion.text) && conclusion.cls.includes('ok'), conclusion.text);

  // 6. 单击挂着的钩码取下
  const before = await state();
  const wp = await lab(() => {
    const { THREE, stage, app } = window.__lab;
    const w = app.view.group.getObjectByName('chain-left').children[0];
    const v = w.localToWorld(new THREE.Vector3(0, -0.8, 0)).project(stage.camera);
    const r = stage.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  });
  await page.mouse.click(wp.x, wp.y);
  await frames(1);
  const after = await state();
  check('单击挂着的钩码取下', after.left.n === before.left.n - 1, `${before.left.n} → ${after.left.n}`);

  await page.screenshot({ path: path.join(root, 'shots/assembly.png') });
  check('无页面错误', errors.length === 0, errors.join('; '));
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  if (failed) process.exit(1);
  console.log('ALL PASS');
}
