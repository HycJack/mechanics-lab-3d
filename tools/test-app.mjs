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
// 无头软件渲染只有约 1 帧/秒，主循环每帧最多推进 0.05 s 内核时间、镜头飞行 0.8 s 要飞十几帧：
// 凡是"等画面变化"的步骤都改成等条件成立（poll 间隔 100 ms），不用固定的睡眠。
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console.error]', m.text()); } });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  const lab = (fn, ...a) => page.evaluate(fn, ...a);
  /** 等 n 帧画面（每帧约 1 s） */
  const frames = (n = 2) => lab((n) => new Promise((res) => {
    const tick = () => (n-- > 0 ? requestAnimationFrame(tick) : res());
    tick();
  }), n);

  // 首页
  const cards = await page.$$eval('.card', (els) => els.map((e) => ({ id: e.dataset.id, disabled: e.disabled })));
  check('首页 10 张卡片，9 张置灰', cards.length === 10 && cards.filter((c) => c.disabled).length === 9, JSON.stringify(cards));
  check('杠杆卡片有缩略图', await page.$eval('.card[data-id="lever"] img', (img) => img.src.startsWith('data:image/png') && img.naturalWidth > 0));
  // 载入遮罩要 0.7 s 才淡出：等它完全透明再截图，否则首页截图会蒙着一层灰
  await page.waitForFunction(() => getComputedStyle(document.getElementById('loading')).opacity === '0', { timeout: 60000, polling: 100 });
  await page.screenshot({ path: path.join(root, 'shots/app-home.png') });

  // 进入杠杆
  await page.click('.card[data-id="lever"]');
  await page.waitForFunction(() => !document.getElementById('lab').hidden);
  check('地址栏带 #exp=lever', (await lab(() => location.hash)) === '#exp=lever');
  check('标题', (await page.$eval('#lab-title', (e) => e.textContent)) === '探究杠杆的平衡条件');
  // 杠杆自己摆停要几分钟：先在页面里把内核快进 10 s（仍是 1/240 s 定步长），再等两帧让模型同步
  await lab(() => {
    const r = window.__lab.app.runtime;
    for (let i = 0; i < 2400; i++) r.sim.step(r.state, 1 / 240);
  });
  await frames(2);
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
  await page.waitForFunction((p0) => {
    const p = window.__lab.stage.camera.position;
    return Math.hypot(p.x - p0[0], p.y - p0[1], p.z - p0[2]) > 20;
  }, { timeout: 180000, polling: 100 }, p0);
  const p1 = await lab(() => window.__lab.stage.camera.position.toArray());
  check('切到斜视', Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) > 20, `${p0} → ${p1}`);
  await page.click('#views button[data-view="front"]');
  await page.click('#btn-labels');
  await page.waitForFunction(() => document.getElementById('labels').hidden === true, { timeout: 60000, polling: 100 });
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
