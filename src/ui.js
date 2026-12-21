// 界面：首页、顶栏、底栏、浮标、提示、弹窗
import { BENCHES } from './benches/index.js';
import { BenchRuntime } from './core/runtime.js';
import { disposeTree } from './core/kit.js';

const $ = (s, root = document) => root.querySelector(s);
const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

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
  }

  // ───────────── 首页 ─────────────

  showHome() {
    this.bench = this.runtime = this.view = null;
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
      for (let i = 0; i < 720; i++) runtime.sim.step(runtime.state, 1 / 240);   // 预演 3 s，让器材处于自然状态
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
    this.home.hidden = true;
    this.lab.hidden = false;
    $('#lab-title').textContent = bench.name;
    $('#lab-grade').textContent = bench.grade;
    this._clearTags();
    this.setView('front');
    this.syncRun();
    this.syncSpeed();
    this.syncToggles();
    this.onRuntime();
  }

  /** 运行时每次发事件都会调用 */
  onRuntime() {
    const n = this.runtime ? this.runtime.rows.length : 0;
    const badge = $('#data-count');
    badge.hidden = n === 0;
    badge.textContent = String(n);
    this.syncRun();
    this.syncSpeed();
    this.syncToggles();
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
  }

  toast(text, kind = '') {
    const t = el('div', `toast ${kind}`);
    t.textContent = text;
    this.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2400);
    setTimeout(() => t.remove(), 2800);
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

  update(dt) {
    this._updateLabels();
  }
}
