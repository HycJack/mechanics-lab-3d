// 探究加速度与力、质量的关系 交互测试：释放、加钩码、加配重、记录、得出结论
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
  const readouts = () => lab(() => Object.fromEntries(window.__lab.app.runtime.readouts().map((x) => [x.key, x])));
  const runOnce = async () => {
    await lab(() => {
      const r = window.__lab.app.runtime;
      for (let i = 0; i < 240 * 30 && !r.state.dyn.aGate && r.state.dyn.phase !== 'done'; i++) r.sim.step(r.state, 1 / 240, r.noise);
    });
    await frames(2);
  };
  const record = async () => {
    await page.click('#btn-record');
    await frames(1);
  };
  const stepStepper = async (index, which, n = 1) => {
    for (let i = 0; i < n; i++) {
      const lists = await page.$$('#p-controls .field-stepper');
      const btn = await lists[index].$(which === 'last-child' ? 'button:last-child' : 'button:first-child');
      await btn.click();
      await frames(1);
    }
  };
  const hangPlus = (n = 1) => stepStepper(0, 'last-child', n);
  const hangMinus = (n = 1) => stepStepper(0, 'first-child', n);
  const weightPlus = (n = 1) => stepStepper(1, 'last-child', n);

  await page.goto(`${url}#exp=newton2`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  await frames(2);
  check('进入探究加速度与力、质量的关系', (await lab(() => location.hash)) === '#exp=newton2' && (await page.$eval('#lab-title', (e) => e.textContent)) === '探究加速度与力、质量的关系');
  check('初始状态：等待释放', (await status()) === '等待释放');
  check('初始记录按钮禁用', await page.$eval('#btn-record', (b) => b.disabled));
  check('面板调节项 4 个', (await page.$$eval('#p-controls .field', (els) => els.length)) === 4);

  // 第 1 组：1 只钩码，不放配重
  await page.click('.field-toggle input');
  await runOnce();
  check('释放后经过两个光电门', (await status()) === '已过两门');
  const r1 = await readouts();
  check('a 等于 F/M（1 只钩码）', Math.abs(r1.a.value - r1.F.value / r1.M.value) < 0.03, `a=${r1.a.value} F/M=${(r1.F.value / r1.M.value).toFixed(2)}`);
  await record();
  check('记录第一组', (await lab(() => window.__lab.app.runtime.rows.length)) === 1);

  // 第 2 组：质量不变，钩码加到 2 只
  await hangPlus();
  check('改钩码后回到起点', (await status()) === '等待释放');
  await page.click('.field-toggle input');
  await runOnce();
  const r2 = await readouts();
  check('质量不变、力增大后 a 增大', r2.M.value === r1.M.value && r2.F.value > r1.F.value && r2.a.value > r1.a.value, `${r1.a.value} → ${r2.a.value}`);
  await record();
  check('记录第二组', (await lab(() => window.__lab.app.runtime.rows.length)) === 2);

  // 第 3 组：钩码加到 3 只
  await hangPlus();
  await page.click('.field-toggle input');
  await runOnce();
  const r3 = await readouts();
  check('继续加钩码：a 继续增大', r3.a.value > r2.a.value, `${r2.a.value} → ${r3.a.value}`);
  await record();
  check('记录第三组', (await lab(() => window.__lab.app.runtime.rows.length)) === 3);

  // 第 4 组：钩码回到 1 只，加 2 只配重（M = 0.6 kg）
  await hangMinus(2);
  await weightPlus(2);
  await page.click('.field-toggle input');
  await runOnce();
  const r4 = await readouts();
  check('力接近不变、质量增大后 a 减小', Math.abs(r4.M.value - 0.6) < 1e-9 && r4.a.value < r1.a.value, `M=${r4.M.value} a ${r1.a.value} → ${r4.a.value}`);
  await record();
  check('记录第四组', (await lab(() => window.__lab.app.runtime.rows.length)) === 4);

  await page.click('#btn-conclude');
  await frames(1);
  const concl = await lab(() => ({ ok: window.__lab.app.runtime.conclusion?.ok, text: window.__lab.app.runtime.conclusion?.text || '' }));
  check('四组数据得出结论（a 与 F 成正比、与 M 成反比）', concl.ok === true && concl.text.includes('成正比') && concl.text.includes('反比'), concl.text);

  await page.screenshot({ path: path.join(root, 'shots/newton2.png') });
  check('无页面错误', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
if (failed || errors.length) process.exit(1);
console.log('ALL PASS');
