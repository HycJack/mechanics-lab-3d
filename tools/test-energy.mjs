// 动能和势能试验台（完整应用）的交互测试：真实点击释放、记录、改高度 / 配重、得出结论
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
const near = (a, b, tol = 0.012) => Math.abs(a - b) <= tol;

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

  await page.goto(`${url}#exp=energy`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  await frames(2);
  check('进入动能和势能试验台', (await lab(() => location.hash)) === '#exp=energy' && (await page.$eval('#lab-title', (e) => e.textContent)) === '探究动能和势能的大小与哪些因素有关');
  check('面板五段、调节项 4 个', (await page.$$eval('#panel section', (els) => els.length)) === 5 && (await page.$$eval('#p-controls .field', (els) => els.length)) === 4);
  check('初始状态：等待释放', (await status()) === '等待释放');
  check('初始记录按钮禁用', await page.$eval('#btn-record', (b) => b.disabled));

  const runOnce = async () => {
    await lab(() => {
      const r = window.__lab.app.runtime;
      for (let i = 0; i < 240 * 10 && r.state.dyn.phase !== 'done'; i++) r.sim.step(r.state, 1 / 240, r.noise);
    });
    await frames(2);
  };
  const record = async () => {
    await page.click('#btn-record');
    await frames(1);
  };

  // 第 1 组：m = 200 g，h = 20 cm
  await page.click('.field-toggle input');
  await runOnce();
  check('释放后经过光电门', (await status()) === '已过光电门');
  const r1 = await lab(() => Object.fromEntries(window.__lab.app.runtime.readouts().map((x) => [x.key, x])));
  check('v 读数正确（h = 20 cm，Δh = 15 cm，v = sqrt(2gΔh)）', near(r1.v.value, Math.sqrt(2 * 10 * 0.15), 0.011), `${r1.v.value}`);
  check('Ek ≈ Ep', Math.abs(r1.Ek.value - r1.Ep.value) <= r1.Ep.value * 0.05, `${r1.Ek.value} / ${r1.Ep.value}`);
  await record();
  check('记录第一组', (await lab(() => window.__lab.app.runtime.rows.length)) === 1);

  // 第 2 组：保持 200 g，把斜面高度改到 30 cm
  await lab(() => {
    const input = document.querySelector('#p-controls .field-range input');
    input.value = '30';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await frames(2);
  check('改高度后自动回到释放点', (await status()) === '等待释放');
  await page.click('.field-toggle input');
  await runOnce();
  const r2 = await lab(() => Object.fromEntries(window.__lab.app.runtime.readouts().map((x) => [x.key, x])));
  check('高度增大，过门速度增大', r2.v.value > r1.v.value + 0.2, `${r1.v.value} → ${r2.v.value}`);
  await record();
  check('记录第二组', (await lab(() => window.__lab.app.runtime.rows.length)) === 2);

  // 第 3 组：高度回到 20 cm，加一只配重（300 g）
  await lab(() => {
    const input = document.querySelector('#p-controls .field-range input');
    input.value = '20';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await frames(1);
  await page.click('#p-controls .field-stepper button:last-child');
  await frames(1);
  await page.click('.field-toggle input');
  await runOnce();
  const r3 = await lab(() => Object.fromEntries(window.__lab.app.runtime.readouts().map((x) => [x.key, x])));
  check('加配重后质量 300 g，速度与 200 g 时相同', r3.m.value === 300 && near(r3.v.value, r1.v.value, 0.011), `${r3.m.value} g / ${r3.v.value}`);
  await record();
  check('记录第三组', (await lab(() => window.__lab.app.runtime.rows.length)) === 3);

  // 结论
  await page.click('#btn-conclude');
  await frames(1);
  const concl = await lab(() => ({ ok: window.__lab.app.runtime.conclusion?.ok, text: window.__lab.app.runtime.conclusion?.text || '' }));
  check('三组数据（两种质量、两种高度）得出结论', concl.ok === true && concl.text.includes('动能') && concl.text.includes('重力势能'), concl.text);

  await page.screenshot({ path: path.join(root, 'shots/energy.png') });
  check('无页面错误', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
if (failed || errors.length) process.exit(1);
