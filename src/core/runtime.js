// 试验台运行时：持有状态，按固定步长推进内核，管理控件、记录、结论与存档。不引用 Three.js。
import { loadSave, writeSave } from './store.js';

const STEP = 1 / 240;      // 固定步长（s）
const MAX_STEPS = 60;      // 单帧最多补多少步（对应 0.25 s）
const MAX_ROWS = 200;

const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
function setPath(obj, path, value) {
  const ks = path.split('.');
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
  o[ks[ks.length - 1]] = value;
}
/** 只把类型与目标一致的叶子合并进去；形状不对或多余的键原样跳过（存档可能被改坏） */
function mergeChecked(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (!(k in target)) continue;
    const t = target[k];
    if (t && typeof t === 'object' && !Array.isArray(t)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) mergeChecked(t, v);
    } else if (typeof t === 'number') {
      if (typeof v === 'number' && Number.isFinite(v)) target[k] = v;
    } else if (typeof t === 'boolean') {
      if (typeof v === 'boolean') target[k] = v;
    } else if (typeof t === 'string') {
      if (typeof v === 'string') target[k] = v;
    }
  }
  return target;
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export class BenchRuntime {
  /**
   * @param {object} bench 实验模块（见规格 4.1）
   * @param {{ save?: boolean }} o  save = false 时不读写存档（测试、缩略图用）
   */
  constructor(bench, { save = true } = {}) {
    this.bench = bench;
    this.sim = bench.sim;
    this.save = save;
    this.state = this.sim.createState();
    this.rows = [];
    this.steps = [];
    this.noise = true;          // 读数误差：默认打开
    this.running = true;
    this.timeScale = 1;
    this.acc = 0;
    this.conclusion = null;
    this.saveOk = true;
    this.listeners = new Set();
    this.timer = 0;
    const saved = save ? loadSave(bench.id) : null;
    if (saved) this.restore(saved);
    this.sim.sanitize(this.state);
    if (save) this.saveOk = writeSave(bench.id, this.serialize());
  }

  /** 订阅事件，返回取消订阅函数。事件种类：control / ops / run / timeScale / noise / reset / rows / conclusion / steps */
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(kind) {
    for (const fn of this.listeners) fn(kind);
    this.persistSoon();
  }

  /** 读数（已按量具模型取整，带误差开关） */
  readouts() {
    return this.sim.readouts(this.state, this.noise);
  }

  getControl(path) {
    return getPath(this.state, path);
  }

  /** 面板控件写入 */
  setControl(path, value) {
    setPath(this.state, path, value);
    this.sim.sanitize(this.state);
    this.conclusion = null;
    this.emit('control');
  }

  /** 热点回调改完 ops 后调用 */
  touched() {
    this.sim.sanitize(this.state);
    this.conclusion = null;
    this.emit('ops');
  }

  /** 每帧调用：累加时间，按固定步长推进内核 */
  step(dt) {
    if (!this.running) return;
    this.acc += Math.min(dt, 0.05) * this.timeScale;
    let n = 0;
    while (this.acc >= STEP && n < MAX_STEPS) {
      this.sim.step(this.state, STEP);
      this.acc -= STEP;
      n++;
    }
    if (n === MAX_STEPS) this.acc = 0;
  }

  setRunning(v) {
    this.running = !!v;
    this.emit('run');
  }

  setTimeScale(k) {
    this.timeScale = k;
    this.emit('timeScale');
  }

  setNoise(v) {
    this.noise = !!v;
    this.emit('noise');
  }

  /** 器材恢复原状；记录与步骤勾选保留 */
  reset() {
    this.sim.reset(this.state);
    this.sim.sanitize(this.state);
    this.conclusion = null;
    this.emit('reset');
  }

  record() {
    const row = this.bench.table.capture(this.state, this.noise);
    this.rows.push({ ...row, t: Date.now() });
    if (this.rows.length > MAX_ROWS) this.rows.shift();
    this.conclusion = null;
    this.emit('rows');
    return row;
  }

  removeRow(i) {
    this.rows.splice(i, 1);
    this.conclusion = null;
    this.emit('rows');
  }

  clearRows() {
    this.rows.length = 0;
    this.conclusion = null;
    this.emit('rows');
  }

  conclude() {
    this.conclusion = this.bench.conclude(this.rows);
    this.emit('conclusion');
    return this.conclusion;
  }

  toggleStep(i) {
    this.steps[i] = !this.steps[i];
    this.emit('steps');
  }

  /** 某张图的散点：{ x, y }[]，按 chart.filter 过滤 */
  chartPoints(chart) {
    const rows = chart.filter ? this.rows.filter(chart.filter) : this.rows;
    return rows.filter((r) => isNum(r[chart.x]) && isNum(r[chart.y])).map((r) => ({ x: r[chart.x], y: r[chart.y] }));
  }

  /** CSV 文本（带 BOM，Excel 可直接打开） */
  csvText() {
    const cols = this.bench.table.columns;
    const esc = (v) => {
      const s = String(v);
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = [['序号', ...cols.map((c) => `${c.label}${c.unit ? `(${c.unit})` : ''}`)]];
    this.rows.forEach((r, i) => {
      rows.push([i + 1, ...cols.map((c) => (isNum(r[c.key]) ? r[c.key].toFixed(c.digits ?? 2) : r[c.key] ?? ''))]);
    });
    return '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
  }

  serialize() {
    return { v: 1, params: clone(this.state.params), ops: clone(this.state.ops), rows: clone(this.rows), steps: [...this.steps], noise: this.noise };
  }

  /** 恢复存档；任何一段不合法就忽略那一段，不抛错 */
  restore(d) {
    if (!d || typeof d !== 'object') return;
    if (d.params && typeof d.params === 'object' && !Array.isArray(d.params)) mergeChecked(this.state.params, d.params);
    if (d.ops && typeof d.ops === 'object' && !Array.isArray(d.ops)) mergeChecked(this.state.ops, d.ops);
    if (Array.isArray(d.rows)) {
      const keys = this.bench.table.columns.map((c) => c.key);
      this.rows = d.rows.filter((r) => r && typeof r === 'object' && keys.every((k) => typeof r[k] === 'string' || isNum(r[k]))).slice(-MAX_ROWS);
    }
    if (Array.isArray(d.steps)) this.steps = d.steps.map((v) => !!v);
    if (typeof d.noise === 'boolean') this.noise = d.noise;
  }

  persistSoon() {
    if (!this.save) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }

  /** 立即写存档（离开页面前调用） */
  flush() {
    clearTimeout(this.timer);
    if (this.save) this.saveOk = writeSave(this.bench.id, this.serialize());
  }
}
