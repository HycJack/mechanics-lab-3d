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
  // 刚进来杠杆还在摆：记录按钮必须是灰的（快进内核之前测）
  await frames(3);
  check('摆动中时记录按钮禁用', await page.$eval('#btn-record', (b) => b.disabled));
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

  // 右侧面板：控件与读数
  check('面板有目的、步骤、调节、读数、结论五段', (await page.$$eval('#panel section', (els) => els.length)) === 5);
  const dockFit = await page.$eval('#panel', (p) => ({ ok: p.scrollHeight <= p.clientHeight + 1, scrollHeight: p.scrollHeight, clientHeight: p.clientHeight }));
  check('初始状态下面板一屏放得下（1440×900）', dockFit.ok, `scrollHeight ${dockFit.scrollHeight} / clientHeight ${dockFit.clientHeight}`);
  check('步骤清单 5 条', (await page.$$eval('#p-steps li', (els) => els.length)) === 5);
  await page.click('#p-steps li:nth-child(1) input');
  check('勾选步骤', (await lab(() => window.__lab.app.runtime.steps[0])) === true);
  // 读数面板每 0.1 s（画面时间）刷新一次：等面板上的状态格跟上内核再读
  await page.waitForFunction(() => document.querySelector('#readouts dd:last-child')?.textContent === '右端下沉', { timeout: 60000, polling: 100 });
  check('读数面板显示状态', (await page.$eval('#readouts dd:last-child', (e) => e.textContent)) === '右端下沉');

  // 用面板调平并挂钩码（等价于 3D 操作）
  const field = (label) => page.evaluateHandle((label) => [...document.querySelectorAll('#p-controls .field')].find((f) => f.querySelector('.field-label').textContent.startsWith(label)), label);
  const choose = async (label, value) => {
    for (const b of await (await field(label)).$$('.seg button')) if ((await b.evaluate((e) => e.dataset.value)) === String(value)) await b.click();
  };
  const step = async (label, times) => {
    const btn = await (await field(label)).$('.stepper button:last-child');
    for (let i = 0; i < times; i++) await btn.click();
  };
  // 先把螺母调平（3D 拖螺母在 Task 9 的全流程里测），这里只测面板
  await lab(() => { const r = window.__lab.app.runtime; r.setControl('ops.nutL', -1.5); r.setControl('ops.nutR', -1.5); });
  await step('左侧钩码', 2);
  await choose('左侧位置', 10);
  await step('右侧钩码', 1);
  await choose('右侧位置', 20);
  // 无头软件渲染约 1 帧/秒，主循环每帧最多推进 0.05 s 内核时间，30 s 等不到摆停：
  // 先在页面里把内核快进 10 s（仍是 1/240 s 定步长），再等面板上的状态格变成「平衡」
  await lab(() => {
    const r = window.__lab.app.runtime;
    for (let i = 0; i < 2400; i++) r.sim.step(r.state, 1 / 240);
  });
  await page.waitForFunction(() => document.querySelector('#readouts dd:last-child')?.textContent === '平衡', { timeout: 180000, polling: 100 });
  check('面板读数：F₁ = 1.00 N，l₁ = 10.0 cm', (await page.$eval('#readouts dd:nth-of-type(1)', (e) => e.textContent)) === '1.00 N' && (await page.$eval('#readouts dd:nth-of-type(2)', (e) => e.textContent)) === '10.0 cm');
  await page.select('#p-controls select', '9.8');
  check('g 下拉框', (await lab(() => window.__lab.app.runtime.getControl('params.g'))) === 9.8);
  await page.select('#p-controls select', '10');

  // 记录、角标、数据弹窗
  await page.click('#btn-record');
  check('记录后角标为 1', (await page.$eval('#data-count', (e) => e.textContent)) === '1' && (await page.$eval('#data-count', (e) => e.hidden)) === false);
  await page.click('#btn-data');
  check('数据表 1 行', (await page.$$eval('#data-tbody tr', (els) => els.length)) === 1);
  await frames(2);   // 图线是下一帧才画的
  check('图线已画出', await page.$eval('#data-chart', (c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n > 2000;
  }));
  await page.screenshot({ path: path.join(root, 'shots/app-data.png') });
  await page.click('#data-close');
  check('结论：数据不足', (await page.click('#btn-conclude'), await page.$eval('#conclusion', (e) => e.textContent)).includes('不足 3 组'));
  check('得出结论后结论文本完整可见', await page.$eval('#conclusion', (e) => {
    const r = e.getBoundingClientRect();
    const d = document.getElementById('panel').getBoundingClientRect();
    return r.top >= d.top - 1 && r.bottom <= d.bottom + 1;
  }));
  check('顶栏状态标签', (await page.$eval('#lab-status', (e) => e.textContent)) === '平衡');

  // 帮助弹窗与 Esc
  await page.keyboard.press('h');
  check('H 打开帮助', (await page.$eval('#help', (e) => e.hidden)) === false);
  await page.keyboard.press('Escape');
  check('Esc 关闭弹窗', (await page.$eval('#help', (e) => e.hidden)) === true);

  // 删行与重置
  await page.click('#btn-data');
  await page.click('#data-tbody .row-del');
  check('删行后表格为空', (await page.$$eval('#data-tbody tr.empty', (els) => els.length)) === 1);
  await page.click('#data-close');
  await page.click('#btn-reset');
  check('重置：钩码清零，g 保留', (await lab(() => { const r = window.__lab.app.runtime; return r.getControl('ops.left.n') === 0 && r.getControl('ops.right.n') === 0 && r.getControl('params.g') === 10; })) === true);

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
