// 界面：首页、顶栏、底栏、浮标、提示、弹窗
import { BENCHES } from './benches/index.js';
import { BenchRuntime } from './core/runtime.js';
import { disposeTree } from './core/kit.js';
import { linearFit, drawChart } from './core/chart.js';
import { clearSave } from './core/store.js';

const $ = (s, root = document) => root.querySelector(s);
const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
/** 文字一律走 textContent：内容可能来自存档（表格单元格），不能当 HTML 解析 */
const txt = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.textContent = text;
  return e;
};
/**
 * 两步确认按钮：第一次点把文案换成 armed，3 秒内再点一次才执行 onConfirm；
 * 刚武装的 600 ms 内的点击不算数（双击的第二下），超时自动恢复 idle。
 * 返回 { armed, disarm }：期间做了别的操作就调用 disarm() 作废这次确认。
 */
function twoStep(btn, { idle, armed, onConfirm }) {
  let timer = 0;
  let armedAt = 0;
  const disarm = () => {
    clearTimeout(timer);
    timer = 0;
    btn.textContent = idle;
  };
  btn.addEventListener('click', () => {
    if (!timer) {
      btn.textContent = armed;
      armedAt = performance.now();
      timer = setTimeout(disarm, 3000);
    } else if (performance.now() - armedAt >= 600) {
      disarm();
      onConfirm();
    }
  });
  return { get armed() { return timer !== 0; }, disarm };
}

export class UI {
  constructor({ stage, app }) {
    this.stage = stage;
    this.app = app;
    this.bench = null;
    this.runtime = null;
    this.view = null;
    this.tags = new Map();
    this.liveTimer = 0;
    this.home = $('#home');
    this.lab = $('#lab');
    this.labelsBox = $('#labels');
    this.toasts = $('#toasts');
    this.cardsBuilt = false;
    this._bind();
  }

  get anyModalOpen() {
    return [...document.querySelectorAll('.modal')].some((m) => !m.hidden);
  }

  _bind() {
    $('#btn-back').addEventListener('click', () => this.app.back());
    $('#btn-record').addEventListener('click', () => this.app.record());
    $('#btn-reset').addEventListener('click', () => this.app.reset());
    $('#btn-run').addEventListener('click', () => this.app.toggleRun());
    $('#btn-labels').addEventListener('click', () => this.app.toggleLabels());
    $('#btn-noise').addEventListener('click', () => this.app.toggleNoise());
    $('#btn-help').addEventListener('click', () => this.toggleHelp());
    $('#help-close').addEventListener('click', () => this.toggleHelp(false));
    for (const b of document.querySelectorAll('#speed button')) {
      b.addEventListener('click', () => {
        this.app.setTimeScale(Number(b.dataset.speed));
        this.syncSpeed();
      });
    }
    for (const b of document.querySelectorAll('#views button')) b.addEventListener('click', () => this.app.setView(b.dataset.view));
    for (const m of document.querySelectorAll('.modal')) m.addEventListener('pointerdown', (e) => { if (e.target === m) m.hidden = true; });
    $('#btn-data').addEventListener('click', () => this.toggleData());
    $('#data-close').addEventListener('click', () => this.toggleData(false));
    $('#data-record').addEventListener('click', () => this.app.record());
    $('#data-export').addEventListener('click', () => this.exportCSV());
    // 清空数据分两步：第一次点只把按钮换成"再点一次确认清空"，3 秒内再点一次才真的清空；
    // 双击的第二下（武装后 600 ms 内）不算数；超时、开关弹窗、任何别的操作都会取消（见 _cancelClear）
    this.clearStep = twoStep($('#data-clear'), {
      idle: '清空数据',
      armed: '再点一次确认清空',
      onConfirm: () => {
        if (this.runtime) this.runtime.clearRows();
        this.toast('实验数据已清空。');
      },
    });
    // 首页页脚：共用机器上的存档一键清掉（同样两步确认）
    this.saveStep = twoStep($('#home-clear-save'), {
      idle: '清除本机存档',
      armed: '再点一次确认清除',
      onConfirm: () => {
        for (const b of BENCHES) clearSave(b.id);
        this.toast('已清除本机存档。');
      },
    });
  }

  // ───────────── 首页 ─────────────

  showHome() {
    this.bench = this.runtime = this.view = null;
    this.saveStep.disarm();   // 上一页留下的"再点一次确认清除"不算数
    this.lab.hidden = true;
    this.home.hidden = false;
    this._clearTags();
    if (!this.cardsBuilt) {
      this._buildCards();
      this.cardsBuilt = true;
    }
  }

  _buildCards() {
    for (const [grade, box] of [['初中', $('#cards-junior')], ['高中', $('#cards-senior')]]) {
      box.innerHTML = '';
      for (const b of BENCHES.filter((x) => x.grade === grade)) {
        const card = el('button', `card${b.ready ? '' : ' soon'}`);
        card.type = 'button';
        card.dataset.id = b.id;
        card.disabled = !b.ready;
        card.innerHTML = `<span class="thumb">${b.ready ? '<img alt="">' : '<i>敬请期待</i>'}</span><span class="name">${b.name}</span><span class="goal">${b.goal}</span>`;
        if (b.ready) card.addEventListener('click', () => this.app.open(b.id));
        box.appendChild(card);
      }
    }
    this._renderThumbs();
  }

  /** 用 3D 舞台给每个可用的试验台拍一张缩略图 */
  _renderThumbs() {
    for (const b of BENCHES) {
      if (!b.ready) continue;
      const runtime = new BenchRuntime(b.module, { save: false });
      for (let i = 0; i < 720; i++) runtime.sim.step(runtime.state, 1 / 240, runtime.noise);   // 预演 3 s，让器材处于自然状态
      const view = b.module.build({ state: runtime.state, scene: this.stage.scene, hotspot: (s) => s, readouts: () => runtime.readouts() });
      view.sync(runtime.state, 0);
      const url = this.stage.thumbnail(view.group, { w: 360, h: 240 });
      view.group.removeFromParent();
      disposeTree(view.group);
      const img = $(`.card[data-id="${b.id}"] img`);
      if (img) img.src = url;
    }
  }

  // ───────────── 试验台 ─────────────

  showLab(bench, runtime, view) {
    this.bench = bench;
    this.runtime = runtime;
    this.view = view;
    this._cancelClear();   // 换了试验台：上一个试验台的清空确认不算数
    this.saveStep.disarm();
    this.home.hidden = true;
    this.lab.hidden = false;
    $('#lab-title').textContent = bench.name;
    $('#lab-grade').textContent = bench.grade;
    this._clearTags();
    this.setView('front');
    this.syncRun();
    this.syncSpeed();
    this.syncToggles();
    this._renderPanel();
    this.onRuntime();
  }

  /** 运行时每次发事件都会调用 */
  onRuntime() {
    if (this.clearStep.armed) this._cancelClear();   // 确认期间做了别的操作（记录、调器材……）：这次清空作废
    if (this.undoToast && !this.runtime?.lastRemoved) { this.undoToast.dismiss(); this.undoToast = null; }   // 记录 / 清空 / 撤销之后已经没有可撤销的行
    const n = this.runtime ? this.runtime.rows.length : 0;
    const badge = $('#data-count');
    badge.hidden = n === 0;
    badge.textContent = String(n);
    this.syncRun();
    this.syncSpeed();
    this.syncToggles();
    this.syncControls();
    this.renderConclusion();
    if (this.runtime && !$('#data').hidden) this._renderData();
    if (this.runtime && this.runtime.saveOk === false && !this.warnedSave) {
      this.warnedSave = true;
      this.toast('浏览器不允许本机保存，请用「数据」里的「导出 CSV」备份。', 'warn');
    }
  }

  syncRun() {
    const b = $('#btn-run');
    const running = !this.runtime || this.runtime.running;
    b.textContent = running ? '暂停' : '开始';
    b.classList.toggle('on', !running);
  }

  syncSpeed() {
    const k = this.runtime ? this.runtime.timeScale : 1;
    for (const b of document.querySelectorAll('#speed button')) b.classList.toggle('on', Number(b.dataset.speed) === k);
  }

  syncToggles() {
    $('#btn-labels').classList.toggle('on', this.app.showLabels);
    $('#btn-noise').classList.toggle('on', !this.runtime || this.runtime.noise);
  }

  setView(name) {
    for (const b of document.querySelectorAll('#views button')) b.classList.toggle('on', b.dataset.view === name);
  }

  toggleHelp(force) {
    const m = $('#help');
    m.hidden = !(force ?? m.hidden);
  }

  closeModals() {
    for (const m of document.querySelectorAll('.modal')) m.hidden = true;
    this._cancelClear();   // Esc 关弹窗同样算"别的操作"
  }

  /**
   * 顶部提示。opts.action = { label, onClick } 时带一个动作按钮（点了就执行并收起这条提示）；opts.duration 是停留毫秒数。
   */
  toast(text, kind = '', { action = null, duration = 2800 } = {}) {
    const t = el('div', `toast ${kind}`);
    t.appendChild(document.createTextNode(text));
    let outTimer = 0;
    let killTimer = 0;
    const dismiss = () => {
      clearTimeout(outTimer);
      clearTimeout(killTimer);
      t.remove();
    };
    if (action) {
      const b = txt('button', 'toast-action', action.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        dismiss();
        action.onClick();
      });
      t.appendChild(b);
    }
    this.toasts.appendChild(t);
    outTimer = setTimeout(() => t.classList.add('out'), duration - 400);
    killTimer = setTimeout(() => t.remove(), duration);
    return { dismiss };                 // 调用方可以提前收起这条提示
  }

  // ───────────── 3D 浮标 ─────────────

  _clearTags() {
    for (const tag of this.tags.values()) tag.remove();
    this.tags.clear();
  }

  _updateLabels() {
    const { view, runtime, showLabels } = this.app;
    if (!view || !showLabels) {
      this.labelsBox.hidden = true;
      return;
    }
    this.labelsBox.hidden = false;
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    const seen = new Set();
    for (const l of view.labels(runtime.state)) {
      seen.add(l.id);
      let tag = this.tags.get(l.id);
      if (!tag) {
        tag = el('div', 'label');
        this.labelsBox.appendChild(tag);
        this.tags.set(l.id, tag);
      }
      const v = l.position.clone().project(this.stage.camera);
      const x = r.left + ((v.x + 1) / 2) * r.width;
      const y = r.top + ((1 - v.y) / 2) * r.height;
      if (v.z > 1 || x < 0 || y < 0 || x > r.width || y > r.height) {
        tag.hidden = true;
        continue;
      }
      tag.hidden = false;
      if (tag.textContent !== l.text) tag.textContent = l.text;
      tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
    }
    for (const [id, tag] of this.tags) {
      if (!seen.has(id)) {
        tag.remove();
        this.tags.delete(id);
      }
    }
  }

  // ───────────── 右侧面板 ─────────────

  _renderPanel() {
    const { bench, runtime } = this;
    $('#p-goal').innerHTML = `<h2><span>实验目的</span><em>GOAL</em></h2><p>${bench.goal}</p><p class="muted">器材：${bench.apparatus.join('、')}</p>`;

    const steps = $('#p-steps');
    steps.innerHTML = '<h2><span>实验步骤</span><em>STEPS</em></h2>';
    const ol = el('ol', 'steps');
    bench.steps.forEach((text, i) => {
      const li = el('li');
      const label = el('label');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = !!runtime.steps[i];
      box.addEventListener('change', () => runtime.toggleStep(i));
      label.append(box, el('span', '', text));
      li.appendChild(label);
      ol.appendChild(li);
    });
    steps.appendChild(ol);

    this._renderControls();
    $('#p-readouts').innerHTML = '<h2><span>实时读数</span><em>LIVE</em></h2><dl class="readouts" id="readouts"></dl>';
    $('#p-conclusion').innerHTML = '<h2><span>结论</span><button class="btn" id="btn-conclude" type="button">得出结论</button></h2><p class="conclusion" id="conclusion"></p>';
    // 得出结论后把结论文本滚进视野（立即滚动，测试才稳定）；renderConclusion() 本身不滚，它每次事件都会跑
    $('#btn-conclude').addEventListener('click', () => {
      runtime.conclude();
      $('#conclusion').scrollIntoView({ block: 'end' });
    });
    this.renderConclusion();
    this._updateReadouts();
  }

  _renderControls() {
    const box = $('#p-controls');
    box.innerHTML = '<h2><span>调节</span><em>CONTROLS</em></h2>';
    this.controlEls = [];
    for (const c of this.bench.controls) {
      const row = el('div', `field field-${c.kind}`);
      row.appendChild(el('span', 'field-label', c.unit ? `${c.label} / ${c.unit}` : c.label));
      let input;
      if (c.kind === 'select') {
        input = el('select');
        c.options.forEach((v, i) => input.appendChild(new Option(c.labels ? c.labels[i] : String(v), String(v))));
        input.addEventListener('change', () => this.runtime.setControl(c.path, Number(input.value)));
      } else if (c.kind === 'choice') {
        input = el('div', 'seg');
        c.options.forEach((v, i) => {
          const b = el('button', '', String(c.labels ? c.labels[i] : v));
          b.type = 'button';
          b.dataset.value = String(v);
          // 选项可以是数字（挂孔位置、速度），也可以是字符串（接触面、材料）：按声明的类型写入，Number('棉布') 是 NaN
          b.addEventListener('click', () => this.runtime.setControl(c.path, v));
          input.appendChild(b);
        });
      } else if (c.kind === 'stepper') {
        input = el('div', 'stepper');
        const minus = el('button', '', '−');
        const out = el('output');
        const plus = el('button', '', '+');
        minus.type = plus.type = 'button';
        minus.addEventListener('click', () => this._stepControl(c, -1));
        plus.addEventListener('click', () => this._stepControl(c, 1));
        input.append(minus, out, plus);
        input.out = out;
      } else if (c.kind === 'range') {
        input = el('input');
        input.type = 'range';
        input.min = c.min;
        input.max = c.max;
        input.step = c.step;
        input.addEventListener('input', () => this.runtime.setControl(c.path, Number(input.value)));
      } else {
        input = el('input');
        input.type = 'checkbox';
        input.addEventListener('change', () => this.runtime.setControl(c.path, input.checked));
      }
      row.appendChild(input);
      box.appendChild(row);
      this.controlEls.push({ c, input, row });
    }
    // 可选：只在 3D 里才有的操作，在这里说明（面板没有对应控件）
    if (this.bench.controlHint) box.appendChild(txt('p', 'muted control-hint', this.bench.controlHint));
    this.syncControls();
  }

  _stepControl(c, dir) {
    const cur = Number(this.runtime.getControl(c.path)) || 0;
    const next = Math.min(c.max, Math.max(c.min, cur + dir * (c.step ?? 1)));
    this.runtime.setControl(c.path, next);
  }

  /** 把 state 里的值写回控件（热点、快捷键、重置都可能改了 ops） */
  syncControls() {
    if (!this.controlEls || !this.runtime) return;
    for (const { c, input, row } of this.controlEls) {
      const v = this.runtime.getControl(c.path);
      if (c.disabledWhen) {
        // 这一行在某种模式下没有意义：整行隐藏并禁用（可选项，试验台按需声明）
        const off = this.runtime.getControl(c.disabledWhen.path) === c.disabledWhen.is;
        row.hidden = off;
        for (const el of row.querySelectorAll('input, button, select')) el.disabled = off;
      }
      if (c.kind === 'select') {
        if (document.activeElement !== input) input.value = String(v);
      } else if (c.kind === 'choice') {
        for (const b of input.children) b.classList.toggle('on', b.dataset.value === String(v));
      } else if (c.kind === 'stepper') {
        input.out.textContent = String(v);
      } else if (c.kind === 'range') {
        if (document.activeElement !== input) input.value = String(v);
      } else {
        input.checked = !!v;
      }
    }
  }

  _updateReadouts() {
    if (!this.runtime) return;
    // 内核可能在 step 里改了 ops 而没有发事件（例如木块到终点时电机自动关）：面板控件在这次 10 Hz 刷新里跟上。
    // 正在操作的控件不受影响：下拉框与滑杆在获得焦点时不回写，开关、步进器、分段按钮只是把状态写回去
    this.syncControls();
    const dl = $('#readouts');
    if (!dl) return;
    const list = this.runtime.readouts();
    const sig = list.map((r) => r.key).join(',');
    if (dl.dataset.sig !== sig) {
      dl.dataset.sig = sig;
      dl.innerHTML = '';
      for (const r of list) dl.append(el('dt', '', r.label), el('dd'));
    }
    // 内核出现非有限值：状态格改报「数值异常」，每次故障只提示一次（内核此时保持上一状态）
    // 只看真正存在的字段：以后没有 theta / omega 的试验台不该一直报「数值异常」
    const dyn = this.runtime.state.dyn || {};
    const fault = !!dyn.fault || [dyn.theta, dyn.omega].some((v) => v !== undefined && !Number.isFinite(v));
    if (fault && !this.faultShown) this.toast('数值异常，已保持上一状态；点「重置」恢复。', 'warn');
    this.faultShown = fault;
    list.forEach((r, i) => {
      const dd = dl.children[i * 2 + 1];
      if (fault && r.key === 'status') {
        if (dd.textContent !== '数值异常') dd.textContent = '数值异常';
        dd.className = 'warn';
        return;
      }
      const text = r.text !== undefined ? r.text : `${r.value.toFixed(r.digits ?? 2)}${r.unit ? ` ${r.unit}` : ''}`;
      if (dd.textContent !== text) dd.textContent = text;
      dd.className = r.key === 'status' ? (r.text === '平衡' ? 'ok' : r.text === '摆动中' ? 'wait' : 'warn') : r.key === 'over' ? 'warn' : '';
    });

    // 顶栏状态标签：面板被滚走时也能看见状态
    const chip = $('#lab-status');
    const st = list.find((r) => r.key === 'status');
    if (chip && st) {
      const chipText = fault ? '数值异常' : st.text;
      if (chip.textContent !== chipText) chip.textContent = chipText;
      chip.className = `status-chip ${fault ? 'warn' : st.text === '平衡' ? 'ok' : st.text === '摆动中' ? 'wait' : 'warn'}`;
      chip.hidden = false;
    }

    // 记录被挡住时只给一个原因（最要紧的那个），并写在按钮旁边：
    // 禁用的按钮在 Chrome 与触屏上不显示 title，学生看不到为什么点不了
    const swinging = list.find((r) => r.key === 'status')?.text === '摆动中';   // 摆动中记下的状态既不是平衡也不是不平衡
    const over = list.some((r) => r.key === 'over');                          // 超过量程：读数封顶在 5 N，不是真实的拉力
    const paused = !this.runtime.running && this.runtime.dirtyWhilePaused;   // 暂停时改过器材：杠杆没在走，状态可能"看着平衡"
    const gate = fault || paused ? '' : this.bench.recordGate?.(this.runtime.state);   // 试验台自己给的"现在不能记录的原因"（第一期没有这个字段；数值异常 / 暂停时不必再问）
    const reason = fault ? '数值异常' : paused ? '已暂停，器材有改动' : (typeof gate === 'string' && gate) || (over ? '超过量程' : swinging ? '摆动中' : '');
    const rec = $('#btn-record');
    const rec2 = $('#data-record');
    rec.disabled = rec2.disabled = reason !== '';
    rec.title = swinging ? '杠杆还在摆动，等它停下来再记录' : over ? '测力计超过量程，不能记录' : '把当前读数记入数据表';
    rec2.title = swinging ? '杠杆还在摆动，等它停下来再记录' : over ? '测力计超过量程，不能记录' : '记录一次';
    for (const id of ['#record-hint', '#data-record-hint']) {
      const hint = $(id);
      if (hint && hint.textContent !== reason) hint.textContent = reason;
    }
  }

  renderConclusion() {
    const p = $('#conclusion');
    if (!p || !this.runtime) return;
    const c = this.runtime.conclusion;
    p.className = `conclusion ${c ? (c.ok ? 'ok' : 'fail') : ''}`;
    p.textContent = c ? c.text : this.runtime.stale ? '数据有变化，请重新点「得出结论」。' : '记录几组数据后点上面的按钮。';
  }

  // ───────────── 数据弹窗 ─────────────

  toggleData(force) {
    const m = $('#data');
    m.hidden = !(force ?? m.hidden);
    this._cancelClear();   // 关弹窗算"别的操作"：没点第二次就不清空
    if (!m.hidden) this._renderData();
  }

  /** 收回"再点一次确认清空"：按钮恢复原样，计时器清掉 */
  _cancelClear() {
    this.clearStep.disarm();
  }

  /** 删一行，并给 5 秒撤销 */
  _deleteRow(i) {
    if (!this.runtime) return;
    this.runtime.removeRow(i);
    this.undoToast?.dismiss();            // 只留最新一条：旧提示里的「撤销」恢复的是后来删的那一行
    this.undoToast = this.toast(`已删除第 ${i + 1} 组数据`, '', { action: { label: '撤销', onClick: () => this.runtime?.restoreRow() }, duration: 5000 });
  }

  _renderData() {
    const { bench, runtime } = this;
    if (!runtime) return;
    const cols = bench.table.columns;
    const thead = $('#data-thead');
    thead.innerHTML = '';
    const hr = el('tr');
    hr.appendChild(txt('th', '', '#'));
    for (const c of cols) hr.appendChild(txt('th', '', c.unit ? `${c.label} / ${c.unit}` : c.label));
    hr.appendChild(txt('th', '', ''));
    thead.appendChild(hr);

    const tbody = $('#data-tbody');
    tbody.innerHTML = '';
    if (!runtime.rows.length) {
      const tr = el('tr', 'empty');
      const td = el('td');
      td.colSpan = cols.length + 2;
      td.textContent = '还没有数据。调好器材后点「记录」。';
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
    // 单元格文字一律 textContent（存档里可能是任意字符串）；列声明了 blank(row) 的写「—」，与 CSV 同一个谓词
    const cell = (c, r) => {
      if (c.blank?.(r)) return '—';
      const v = r[c.key];
      return typeof v === 'number' ? v.toFixed(c.digits ?? 2) : String(v ?? '');
    };
    runtime.rows.forEach((r, i) => {
      const tr = el('tr');
      tr.appendChild(txt('td', '', String(i + 1)));
      for (const c of cols) tr.appendChild(txt('td', c.key === 'status' && r[c.key] !== '平衡' ? 'warn' : '', cell(c, r)));
      const td = el('td');
      const x = el('button', 'row-del', '×');
      x.type = 'button';
      x.title = '删除这一行';
      x.addEventListener('click', () => this._deleteRow(i));
      td.appendChild(x);
      tr.appendChild(td);
      tbody.appendChild(tr);
    });

    const chart = bench.charts[0];
    const pts = chart ? runtime.chartPoints(chart) : [];
    const fit = chart && chart.fit !== 'none' ? linearFit(pts, { origin: chart.fit === 'origin' }) : null;
    const noFit = chart && chart.fit !== 'none' && pts.length >= 2 && !fit;   // 至少两个点却拟合不出来：横坐标全相同
    $('#data-empty').hidden = !chart || pts.length > 0;
    $('#data-hint').textContent = chart ? `${chart.title}：${chart.note ?? '只画平衡的组'}，共 ${pts.length} 组。${noFit ? '横坐标都相同，画不出拟合线。' : ''}` : '这个实验没有图线。';
    $('#data-export').disabled = !runtime.rows.length;
    $('#data-clear').disabled = !runtime.rows.length;
    if (chart) {
      requestAnimationFrame(() => drawChart($('#data-chart'), { points: pts, fit, origin: chart.fit === 'origin', xLabel: chart.xLabel, yLabel: chart.yLabel }));
    }
  }

  exportCSV() {
    if (!this.runtime || !this.runtime.rows.length) {
      this.toast('还没有实验数据可导出。');
      return;
    }
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
    this.app.download(`mechanics-lab-${this.bench.id}-${stamp}.csv`, this.runtime.csvText(), 'text/csv;charset=utf-8');
    this.toast(`已导出 ${this.runtime.rows.length} 条数据（CSV 文件）。`);
  }

  update(dt) {
    this._updateLabels();
    this.liveTimer += dt;
    if (this.liveTimer >= 0.1) {
      this.liveTimer = 0;
      this._updateReadouts();
    }
  }
}
