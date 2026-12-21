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
  /**
   * 数图线画布上的「墨迹」：接近数据点颜色 #f0a63a 的像素数、接近拟合线颜色 #48cfe0 的像素数（每通道 ±40）。
   * 不能数「非透明像素」：drawChart 会先给图框铺一层 rgba(255,255,255,0.022) 的底色，那也是非透明的，
   * 少画了数据点、没画拟合线也会通过；只数这两种颜色才是真的画了。
   */
  const chartInk = () => page.$eval('#data-chart', (c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let points = 0;
    let fit = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      if (Math.abs(r - 240) <= 40 && Math.abs(g - 166) <= 40 && Math.abs(b - 58) <= 40) points++;
      if (Math.abs(r - 72) <= 40 && Math.abs(g - 207) <= 40 && Math.abs(b - 224) <= 40) fit++;
    }
    return { points, fit };
  });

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
  const ink1 = await chartInk();
  check('图线已画出', ink1.points > 0, `数据点像素 ${ink1.points}，拟合线像素 ${ink1.fit}（只有一个点，不该有拟合线）`);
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
  // 清空数据要两次点击：第一次只把按钮换成确认，第二次才真的清空
  await page.click('#data-record');   // 记一行，让弹窗里有一行数据
  const rowsBefore = await lab(() => window.__lab.app.runtime.rows.length);
  await page.click('#data-clear');
  const armed = await lab(() => ({ rows: window.__lab.app.runtime.rows.length, label: document.getElementById('data-clear').textContent }));
  await page.click('#data-clear');
  const cleared = await lab(() => ({ rows: window.__lab.app.runtime.rows.length, empty: document.querySelectorAll('#data-tbody tr.empty').length, label: document.getElementById('data-clear').textContent }));
  check('清空数据：第一次点只确认，第二次点才清空', rowsBefore === 1 && armed.rows === 1 && armed.label === '再点一次确认清空' && cleared.rows === 0 && cleared.empty === 1 && cleared.label === '清空数据', `点一次：${JSON.stringify(armed)}；再点一次：${JSON.stringify(cleared)}`);
  await page.click('#data-close');
  await page.click('#btn-reset');
  check('重置：钩码清零，g 保留', (await lab(() => { const r = window.__lab.app.runtime; return r.getControl('ops.left.n') === 0 && r.getControl('ops.right.n') === 0 && r.getControl('params.g') === 10; })) === true);

  // ── 完整学生流程：3D 操作 + 面板 + 记录 + 结论 + 存档 ──
  const screenOf = (name, offset = [0, 0, 0]) => lab((name, offset) => window.__lab.app.screenOf(name, offset), name, offset);
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 14 });
    await page.mouse.up();
  };
  const hole = async (x) => {
    const p = await screenOf(`[${x},-3.35,0.36]`);
    await page.mouse.click(p.x, p.y);
  };
  /**
   * 等杠杆停到 want 状态。软件渲染约 1 帧/秒、主循环每帧最多推进 0.05 s 内核时间，等它自己摆停要几分钟：
   * 先在页面里把内核快进 10 s（仍是 1/240 s 定步长），再等两帧让模型同步到快进后的状态——后面按屏幕坐标
   * 拖螺母、点挂孔才点得准；最后等读数面板上的状态格变成 want（记录按钮的禁用状态跟它在同一次刷新里更新）。
   */
  const waitStatus = async (want) => {
    await lab(() => {
      const r = window.__lab.app.runtime;
      for (let i = 0; i < 2400; i++) r.sim.step(r.state, 1 / 240);
    });
    await frames(2);
    await page.waitForFunction((want) => document.querySelector('#readouts dd:last-child')?.textContent === want, { timeout: 180000, polling: 100 }, want);
  };

  // 重置后从初始状态开始：右端偏重
  await page.click('#btn-back');
  await page.click('.card[data-id="lever"]');
  // 帧循环真的在推进内核：前面的检查都是直接快进内核的，帧循环停了这里会暴露
  const t0 = await lab(() => window.__lab.app.runtime.state.t);
  await frames(3);
  const t1 = await lab(() => window.__lab.app.runtime.state.t);
  check('帧循环在推进内核', t1 > t0, `t：${t0.toFixed(3)} → ${t1.toFixed(3)}`);
  await waitStatus('右端下沉');

  // 3D：拖两个螺母各左移 1.5 cm 调平
  await drag(await screenOf('nutR'), await screenOf('nutR', [-1.5, 0, 0]));
  await waitStatus('右端下沉');
  await drag(await screenOf('nutL'), await screenOf('nutL', [-1.5, 0, 0]));
  await waitStatus('平衡');
  check('3D 调平', (await lab(() => window.__lab.app.runtime.getControl('ops.nutL') + window.__lab.app.runtime.getControl('ops.nutR'))) === -3);

  // 3D：点击挂孔记录三组
  const setups = [
    { lx: -10, ln: 2, rx: 20, rn: 1 },
    { lx: -10, ln: 3, rx: 15, rn: 2 },
    { lx: -25, ln: 2, rx: 25, rn: 2 },
  ];
  for (const { lx, ln, rx, rn } of setups) {
    await lab(() => { const r = window.__lab.app.runtime; r.setControl('ops.left.n', 0); r.setControl('ops.right.n', 0); });
    for (let i = 0; i < ln; i++) await hole(lx);
    for (let i = 0; i < rn; i++) await hole(rx);
    await waitStatus('平衡');
    await page.click('#btn-record');
  }
  check('记录了 3 组', (await lab(() => window.__lab.app.runtime.rows.length)) === 3);
  await page.click('#btn-conclude');
  const concl = await page.$eval('#conclusion', (e) => ({ text: e.textContent, ok: e.classList.contains('ok') }));
  check('得出结论：数据支持杠杆的平衡条件', concl.ok && concl.text.includes('F₁l₁ = F₂l₂'), concl.text);
  await page.screenshot({ path: path.join(root, 'shots/app-conclusion.png') });

  // 三组数据的三点图与拟合线：打开数据弹窗看图（只数点与线的墨迹，见 chartInk）
  await page.click('#btn-data');
  await frames(2);   // 图线是下一帧才画的
  const ink3 = await chartInk();
  check('三点图与拟合线已画出', ink3.points > 0 && ink3.fit > 0, `数据点像素 ${ink3.points}，拟合线像素 ${ink3.fit}`);
  await page.screenshot({ path: path.join(root, 'shots/app-data-fit.png') });
  await page.click('#data-close');

  // 存档：刷新后恢复（先把 g 改成 9.8，让「参数」这一半也真的被测到）
  await lab(() => window.__lab.app.runtime.setControl('params.g', 9.8));
  const before = await lab(() => JSON.stringify(window.__lab.app.runtime.serialize()));
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  const after = await lab(() => JSON.stringify(window.__lab.app.runtime.serialize()));
  check('刷新后存档恢复（参数、操作、记录、步骤）', before === after, before === after ? '刷新前后 serialize() 逐字节相同' : `before ${before} ｜ after ${after}`);

  // 离开再回来：热点不叠加、模型不重复
  await lab(() => { window.__oldPointer = window.__lab.app.pointer; });
  await page.click('#btn-back');
  await page.click('.card[data-id="lever"]');
  await frames(2);   // 刚进来时相机矩阵还没刷新（setView 只改了 position，要渲染一帧才更新），等两帧再按屏幕坐标点挂孔
  await lab(() => { const r = window.__lab.app.runtime; r.setControl('ops.left.n', 0); r.setControl('ops.right.n', 0); });
  const p = await screenOf('[-15,-3.35,0.36]');
  // 旧指针必须真的失效：它绑的是上一次会话的热点（对象已移出场景），按同一坐标拾取应当什么都拾不到
  const stale = await lab((p) => {
    const old = window.__oldPointer;
    const cur = window.__lab.app.pointer;
    return { same: old === cur, oldHits: old ? old.pick({ clientX: p.x, clientY: p.y }) !== null : null };
  }, p);
  check('重进后旧指针已失效', stale.same === false && stale.oldHits === false, JSON.stringify(stale));
  await page.mouse.click(p.x, p.y);
  check('重进后点一次挂孔只加一个钩码', (await lab(() => window.__lab.app.runtime.getControl('ops.left.n'))) === 1);
  check('场景里只有一个杠杆模型', (await lab(() => window.__lab.stage.scene.children.filter((c) => c.name === 'lever').length)) === 1);

  // 小窗口：面板不挡画面中心，浮标不出界、不压在面板上
  await hole(20);   // 右侧也挂一个：让 F₂、l₂ 两个浮标也出现，否则下面两条浮标检查只覆盖左半边
  await page.setViewport({ width: 900, height: 600, deviceScaleFactor: 1 });
  await frames(2);   // 视口变了要渲染一帧：画面重新居中、浮标重新定位
  const geo = await lab(() => {
    const panel = document.getElementById('panel').getBoundingClientRect();
    const tags = [...document.querySelectorAll('#labels .label')].filter((t) => !t.hidden).map((t) => t.getBoundingClientRect());
    return { panelW: panel.width, vw: innerWidth, vh: innerHeight, panel: [panel.left, panel.top, panel.right, panel.bottom], tags: tags.map((r) => [r.left, r.top, r.right, r.bottom]) };
  });
  check('小窗口：面板宽度不超过窗口的 40%', geo.panelW <= geo.vw * 0.4, `panel ${geo.panelW} / ${geo.vw}`);
  check('小窗口：浮标都在窗口内', geo.tags.length >= 4 && geo.tags.every(([l, t, r, b]) => l >= 0 && t >= 0 && r <= geo.vw && b <= geo.vh), `${geo.tags.length} 个浮标 ${JSON.stringify(geo.tags)}`);
  check('小窗口：浮标不压在右侧面板上', geo.tags.length >= 4 && geo.tags.every(([l, t, r, b]) => r <= geo.panel[0] || l >= geo.panel[2] || b <= geo.panel[1] || t >= geo.panel[3]), `${JSON.stringify(geo.tags)} vs 面板 ${JSON.stringify(geo.panel)}`);
  check('浮标层叠在面板之下', await lab(() => Number(getComputedStyle(document.getElementById('labels')).zIndex) < Number(getComputedStyle(document.getElementById('panel')).zIndex)));
  // 4:3 窗口：默认视角要把两个平衡螺母都留在面板左侧的空白区里（调平是第一步，螺母不能被挤出画面或压在面板下）
  await page.setViewport({ width: 1024, height: 768, deviceScaleFactor: 1 });
  await frames(3);   // 视口变了要重摆相机与画面偏移，等几帧再读屏幕坐标
  const nuts = await lab(() => ({ L: window.__lab.app.screenOf('nutL'), R: window.__lab.app.screenOf('nutR'), dockLeft: document.getElementById('panel').getBoundingClientRect().left }));
  check('1024×768：两个平衡螺母都在面板左侧的空白区内', nuts.L.x > 0 && nuts.L.x < nuts.dockLeft && nuts.R.x > 0 && nuts.R.x < nuts.dockLeft, JSON.stringify(nuts));
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });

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
