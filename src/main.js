// 3D 力学实验室 —— 入口：首页/试验台路由、试验台会话、主循环
import * as THREE from 'three';
import { createStage } from './core/stage.js';
import { buildBench } from './core/bench.js';
import { disposeTree } from './core/kit.js';
import { BenchRuntime } from './core/runtime.js';
import { Pointer } from './core/pointer.js';
import { BENCHES, getBench } from './benches/index.js';
import { UI } from './ui.js';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const HOME_VIEW = { pos: [0, 88, 118], target: [0, 0, 2] };

const canvas = document.getElementById('stage');
let stage;
try {
  stage = createStage(canvas);
} catch (e) {
  document.querySelector('#loading .loading-text').textContent = '这个浏览器不支持 WebGL2，无法显示 3D 实验台。请换用新版 Chrome 或 Edge。';
  throw e;
}
buildBench(stage.scene);

let tween = null;
function fly(pos, target, dur = 0.8) {
  tween = { t: 0, dur, p0: stage.camera.position.clone(), p1: new THREE.Vector3(...pos), t0: stage.controls.target.clone(), t1: new THREE.Vector3(...target) };
}
stage.controls.addEventListener('start', () => (tween = null));

const app = {
  stage,
  bench: null,
  runtime: null,
  view: null,
  pointer: null,
  showLabels: true,

  /** 进入某个试验台；id 不可用时返回 false */
  open(id) {
    const bench = getBench(id);
    if (!bench) return false;
    app.close();
    const runtime = new BenchRuntime(bench);
    const hotspots = [];
    const view = bench.build({
      state: runtime.state,
      scene: stage.scene,
      hotspot: (spec) => { hotspots.push(spec); return spec; },
      readouts: () => runtime.readouts(),
    });
    stage.scene.add(view.group);
    const pointer = new Pointer({ stage, hotspots, state: runtime.state, tip: document.getElementById('tip'), onTouch: () => runtime.touched() });
    app.bench = bench;
    app.runtime = runtime;
    app.view = view;
    app.pointer = pointer;
    runtime.on(() => ui.onRuntime());
    if (location.hash !== `#exp=${id}`) history.replaceState(null, '', `#exp=${id}`);
    ui.showLab(bench, runtime, view);
    app.applyViewOffset();
    app.setView('front', true);
    return true;
  },

  /** 离开当前试验台：释放模型、热点与存档定时器 */
  close() {
    if (!app.view) return;
    app.pointer.dispose();
    app.view.group.removeFromParent();
    disposeTree(app.view.group);
    app.runtime.flush();
    app.bench = app.runtime = app.view = app.pointer = null;
  },

  back() {
    app.close();
    stage.camera.clearViewOffset();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    fly(HOME_VIEW.pos, HOME_VIEW.target);
    ui.showHome();
  },

  /** 右侧面板占掉的宽度：把画面中心左移半个面板宽，让器材居中在空白区域 */
  applyViewOffset() {
    const dock = document.getElementById('panel');
    const dw = dock ? dock.getBoundingClientRect().width : 0;
    stage.camera.setViewOffset(stage.width, stage.height, dw / 2, 0, stage.width, stage.height);
  },

  setView(name, instant = false) {
    if (!app.bench) return;
    const cam = app.bench.camera;
    const target = new THREE.Vector3(...cam.target);
    const off = new THREE.Vector3(...cam.pos).sub(target);
    const dist = off.length();
    const az0 = Math.atan2(off.x, off.z);
    const el0 = Math.asin(off.y / dist);
    const az = name === 'iso' ? az0 + (35 * Math.PI) / 180 : az0;
    const el = name === 'top' ? (85 * Math.PI) / 180 : name === 'iso' ? (25 * Math.PI) / 180 : el0;
    const pos = [target.x + dist * Math.cos(el) * Math.sin(az), target.y + dist * Math.sin(el), target.z + dist * Math.cos(el) * Math.cos(az)];
    if (instant) {
      tween = null;
      stage.camera.position.set(...pos);
      stage.controls.target.copy(target);
    } else fly(pos, target.toArray());
    ui.setView(name);
  },

  record() {
    if (!app.runtime) return;
    app.runtime.record();
    ui.toast(`已记录第 ${app.runtime.rows.length} 组数据。`);
  },

  reset() {
    if (!app.runtime) return;
    app.runtime.reset();
    ui.toast('器材已恢复原状。');
  },

  toggleRun() {
    if (app.runtime) app.runtime.setRunning(!app.runtime.running);
  },

  setTimeScale(k) {
    if (app.runtime) app.runtime.setTimeScale(k);
  },

  toggleLabels() {
    app.showLabels = !app.showLabels;
    ui.syncToggles();
  },

  toggleNoise() {
    if (app.runtime) app.runtime.setNoise(!app.runtime.noise);
  },

  /** 触发浏览器下载 */
  download(name, text, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  /** 测试用：命名物体（或杠杆尺局部坐标 '[x,y,z]'）加世界偏移后的屏幕位置 */
  screenOf(name, offset = [0, 0, 0]) {
    const v = new THREE.Vector3();
    if (name.startsWith('[')) app.view.group.getObjectByName('lever-beam').localToWorld(v.set(...JSON.parse(name)));
    else app.view.group.getObjectByName(name).getWorldPosition(v);
    v.x += offset[0]; v.y += offset[1]; v.z += offset[2];
    v.project(stage.camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  },
};

const ui = new UI({ stage, app });

function route() {
  const m = /^#exp=([\w-]+)$/.exec(location.hash);
  if (!(m && app.open(m[1]))) app.back();
}
window.addEventListener('hashchange', route);

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLElement && e.target.matches('input, select, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    ui.closeModals();
    return;
  }
  if (!app.runtime || ui.anyModalOpen) return;
  if (k === ' ') {
    e.preventDefault();
    app.toggleRun();
  } else if (k === 'r') app.reset();
  else if (k === 'l') app.toggleLabels();
  else if (k === 'h' || k === '?') ui.toggleHelp();
  else if (k === '1') app.setView('front');
  else if (k === '2') app.setView('iso');
  else if (k === '3') app.setView('top');
});

window.addEventListener('pagehide', () => app.runtime?.flush());

function resize() {
  stage.setSize(window.innerWidth, window.innerHeight);
  if (app.runtime) app.applyViewOffset();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let frames = 0;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / tween.dur);
    const k = ease(tween.t);
    stage.camera.position.lerpVectors(tween.p0, tween.p1, k);
    stage.controls.target.lerpVectors(tween.t0, tween.t1, k);
    if (tween.t >= 1) tween = null;
  }
  if (app.runtime) {
    app.runtime.step(dt);
    app.view.sync(app.runtime.state, dt);
    app.view.setAnnotations?.(app.showLabels);
    app.pointer.update();
  }
  ui.update(dt);
  stage.render();
  if (++frames === 2) {
    document.getElementById('loading').classList.add('done');
    window.__ready = true;
  }
  requestAnimationFrame(frame);
}

route();
requestAnimationFrame(frame);
window.__lab = { THREE, stage, app, ui, BENCHES };
