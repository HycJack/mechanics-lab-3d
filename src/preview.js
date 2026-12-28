// 单个试验台预览（开发用）：由 tools/shot.mjs 构建并截图
//   ?az=0&el=12&zoom=1&ops={}&params={}&t=0&noise=0&bench=0
import * as THREE from 'three';
import { createStage } from './core/stage.js';
import { buildBench } from './core/bench.js';
import { BenchRuntime } from './core/runtime.js';
import { Pointer } from './core/pointer.js';
import bench from 'virtual:bench';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const json = (k) => {
  if (!q.has(k)) return {};
  try {
    return JSON.parse(q.get(k));
  } catch (e) {
    console.error(`参数 ${k} 不是合法 JSON`, e);
    return {};
  }
};
const deep = (t, s) => {
  for (const [k, v] of Object.entries(s || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && t[k] && typeof t[k] === 'object') deep(t[k], v);
    else t[k] = v;
  }
  return t;
};

const stage = createStage(document.getElementById('c'), { pixelRatio: 1 });
if (q.get('bench') !== '0') buildBench(stage.scene);

const runtime = new BenchRuntime(bench, { save: false });
deep(runtime.state.params, json('params'));
deep(runtime.state.ops, json('ops'));
runtime.sim.sanitize(runtime.state);
if (q.get('noise') === '0') runtime.setNoise(false);

const hotspots = [];
const view = bench.build({
  state: runtime.state,
  scene: stage.scene,
  hotspot: (spec) => { hotspots.push(spec); return spec; },
  readouts: () => runtime.readouts(),
  noise: () => runtime.noise,
});
stage.scene.add(view.group);

// 相机：以 bench.camera 为基准；?az / ?el（度）覆盖方位角 / 仰角，?zoom 拉近
const cam = bench.camera || { pos: [0, 40, 90], target: [0, 14, 0] };
const target = new THREE.Vector3(...cam.target);
const off = new THREE.Vector3(...cam.pos).sub(target);
const dist0 = off.length();
const az = q.has('az') ? (num('az', 0) * Math.PI) / 180 : Math.atan2(off.x, off.z);
const el = q.has('el') ? (num('el', 0) * Math.PI) / 180 : Math.asin(off.y / dist0);
const dist = dist0 / num('zoom', 1);
stage.controls.enabled = false;
stage.controls.target.copy(target);
stage.camera.position.set(target.x + dist * Math.cos(el) * Math.sin(az), target.y + dist * Math.sin(el), target.z + dist * Math.cos(el) * Math.cos(az));
stage.camera.lookAt(target);

const pointer = new Pointer({ stage, hotspots, state: runtime.state, tip: document.getElementById('tip'), onTouch: () => runtime.touched() });

function resize() {
  stage.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

// 预演 t 秒（不等真实时间）
for (let t = 0; t < num('t', 0); t += 1 / 240) runtime.sim.step(runtime.state, 1 / 240, runtime.noise);
view.sync(runtime.state, 0);

let last = performance.now();
let frames = 0;
function loop() {
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  runtime.step(dt);
  view.sync(runtime.state, dt);
  pointer.update();
  stage.render();
  if (++frames === 3) window.__ready = true;
  requestAnimationFrame(loop);
}
loop();

window.__bench = { THREE, stage, runtime, view, pointer, hotspots, bench };
