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
    if (Array.isArray(t)) {
      // 数组：逐个元素按值拷贝，只收下类型与目标首元素一致的（目标为空时收 number / boolean / string）
      if (!Array.isArray(v)) continue;
      const want = typeof t[0];
      const ok = (x) => (want === 'undefined' ? ['number', 'boolean', 'string'].includes(typeof x) : typeof x === want);
      target[k] = v.filter(ok).map((x) => (x !== null && typeof x === 'object' ? clone(x) : x));
    } else if (t && typeof t === 'object') {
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
    this.dirtyWhilePaused = false;   // 暂停期间改过器材：状态没跟着走，恢复运行前不能记录
    this.timeScale = 1;
    this.acc = 0;
    this.conclusion = null;
    this.concluded = false;    // 得出过结论（哪怕结论是"证据不足"）
    this.stale = false;        // 得出结论之后数据又变了：结论要重新得出
    this.lastRemoved = null;   // 最近一次删除的行，供撤销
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
    if (!this.running) this.dirtyWhilePaused = true;
    this.emit('control');
  }

  /** 热点回调改完 ops 后调用 */
  touched() {
    this.sim.sanitize(this.state);
    if (!this.running) this.dirtyWhilePaused = true;
    this.emit('ops');
  }

  /** 每帧调用：累加时间，按固定步长推进内核 */
  step(dt) {
    if (!this.running) return;
    this.acc += Math.min(dt, 0.05) * this.timeScale;
    let n = 0;
    while (this.acc >= STEP && n < MAX_STEPS) {
      this.sim.step(this.state, STEP, this.noise);   // 第三个参数：读数误差开关（需要它的内核才用，其余内核忽略）
      this.acc -= STEP;
      n++;
    }
    if (n === MAX_STEPS) this.acc = 0;
  }

  setRunning(v) {
    this.running = !!v;
    if (this.running) this.dirtyWhilePaused = false;   // 恢复运行后状态会重新跟上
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
    if (!this.running) this.dirtyWhilePaused = true;
    this.emit('reset');
  }

  /** 记录一行；满 200 行时丢掉最旧的一行。返回 { row, dropped }（dropped = 这次有没有丢行） */
  record() {
    const row = this.bench.table.capture(this.state, this.noise);
    this.rows.push({ ...row, t: Date.now() });
    const dropped = this.rows.length > MAX_ROWS;
    if (dropped) this.rows.shift();
    this.conclusion = null;
    this.lastRemoved = null;
    if (this.concluded) this.stale = true;
    this.emit('rows');
    return { row, dropped };
  }

  removeRow(i) {
    const [row] = this.rows.splice(i, 1);
    this.lastRemoved = row ? { index: i, row } : null;   // 没有这一行就没什么可撤销的
    this.conclusion = null;
    if (this.concluded) this.stale = true;
    this.emit('rows');
  }

  /** 撤销最近一次删除：行回到原位（行数变少时回到末尾）。没有可撤销的返回 false */
  restoreRow() {
    const last = this.lastRemoved;
    if (!last) return false;
    this.lastRemoved = null;
    if (this.rows.length >= MAX_ROWS) this.rows.shift();   // 已经满了：像 record 一样挤掉最旧的一行
    this.rows.splice(Math.max(0, Math.min(last.index, this.rows.length)), 0, last.row);
    this.conclusion = null;               // 行集合又变了：与 record / removeRow 同样处理
    if (this.concluded) this.stale = true;
    this.emit('rows');
    return true;
  }

  clearRows() {
    this.rows.length = 0;
    this.conclusion = null;
    this.lastRemoved = null;
    if (this.concluded) this.stale = true;
    this.emit('rows');
  }

  conclude() {
    this.conclusion = this.bench.conclude(this.rows);
    this.concluded = true;
    this.stale = false;
    this.emit('conclusion');
    return this.conclusion;
  }

  toggleStep(i) {
    this.steps[i] = !this.steps[i];
    this.emit('steps');
  }

  /** 某张图的散点：{ x, y }[]，按 chart.filter 过滤。filter 可以写成 filter(row, state)，第二个参数是当前 state */
  chartPoints(chart) {
    const rows = chart.filter ? this.rows.filter((r) => chart.filter(r, this.state)) : this.rows;
    return rows.filter((r) => isNum(r[chart.x]) && isNum(r[chart.y])).map((r) => ({ x: r[chart.x], y: r[chart.y] }));
  }

  /** CSV 文本（带 BOM，Excel 可直接打开） */
  csvText() {
    const cols = this.bench.table.columns;
    const esc = (v) => {
      const s = String(v);
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    // 公式防护：以 = + - @ 开头的文本会被 Excel / WPS 当成公式执行，前面加一个撇号让它保持为文本。
    // 只管文本单元格：数值单元格（哪怕是负数）照常写数字
    const safeText = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
    // 列可以声明 blank(row)：这一行在这一列没有意义，单元格写「—」占位（表格用同一个谓词）
    const cell = (c, r) => {
      if (c.blank?.(r)) return '—';
      const v = r[c.key];
      return isNum(v) ? v.toFixed(c.digits ?? 2) : safeText(v ?? '');
    };
    const rows = [['序号', ...cols.map((c) => safeText(`${c.label}${c.unit ? `(${c.unit})` : ''}`))]];
    this.rows.forEach((r, i) => {
      rows.push([i + 1, ...cols.map((c) => cell(c, r))]);
    });
    return '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
  }

  serialize() {
    return { v: 1, params: clone(this.state.params), ops: clone(this.state.ops), rows: clone(this.rows), steps: [...this.steps], noise: this.noise };
  }

  /** 恢复存档；任何一段不合法就忽略那一段，不抛错。末尾调用可选的 bench.restore(state) 整理位置相关的 ops */
  restore(d) {
    if (!d || typeof d !== 'object') return;
    if (d.params && typeof d.params === 'object' && !Array.isArray(d.params)) mergeChecked(this.state.params, d.params);
    if (d.ops && typeof d.ops === 'object' && !Array.isArray(d.ops)) mergeChecked(this.state.ops, d.ops);
    if (Array.isArray(d.rows)) {
      const keys = this.bench.table.columns.map((c) => c.key);
      const ok = (v) => typeof v === 'string' || isNum(v);
      const complete = this.bench.table.fill;                       // 可选：给旧存档补上后来才有的列
      this.rows = d.rows
        .filter((r) => r && typeof r === 'object' && !Array.isArray(r) && keys.every((k) => r[k] === undefined || ok(r[k])))
        .map((r) => {
          const row = { ...r };
          if (complete && keys.some((k) => row[k] === undefined)) complete(row);   // 缺列的旧行：先补，补不上再按严格规则丢掉
          return row;
        })
        .filter((r) => keys.every((k) => ok(r[k])))
        .slice(-MAX_ROWS);
    }
    if (Array.isArray(d.steps)) this.steps = d.steps.map((v) => !!v);
    if (typeof d.noise === 'boolean') this.noise = d.noise;
    this.concluded = false;          // 存档里没有结论：恢复出来的数据算"还没得出过结论"
    this.stale = false;
    this.conclusion = null;          // 行集合换了：旧结论与旧的可撤销行都不再成立
    this.lastRemoved = null;
    this.bench.restore?.(this.state);   // 可选钩子：第一期的试验台没有这个字段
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
