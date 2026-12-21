import { createStage } from './core/stage.js';
import { buildBench } from './core/bench.js';

const canvas = document.getElementById('stage');
const stage = createStage(canvas);
buildBench(stage.scene);
stage.camera.position.set(0, 88, 118);
stage.controls.target.set(0, 0, 2);

function resize() { stage.setSize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let frames = 0;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  stage.render();
  if (++frames === 2) {
    document.getElementById('loading').classList.add('done');
    window.__ready = true;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__lab = { stage };
