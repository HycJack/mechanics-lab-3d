// 热点交互：射线拾取、悬停提示、单击与拖拽
import * as THREE from 'three';

const CLICK_SLOP = 4; // px：移动不超过它算点击
const _n = new THREE.Vector3();
const _v = new THREE.Vector3();

/** 对象及其所有祖先是否可见（隐藏的热点不参与拾取） */
function isShown(obj) {
  for (let o = obj; o; o = o.parent) if (!o.visible) return false;
  return true;
}

export class Pointer {
  /**
   * @param {{ stage: object, hotspots: Array<object>, state: object, tip: HTMLElement, onTouch?: () => void }} o
   *   hotspots 由实验的 build() 通过 ctx.hotspot() 注册：
   *   { object, kind: 'click'|'drag', label, plane?: 'view'|'xy'|'xz', priority?,
   *     onClick?(state, ev), onDrag?(state, { point, delta, first }), onEnd?(state) }
   *   onTouch：每次点击或拖拽回调之后调用（运行时据此 sanitize 并通知界面）
   */
  constructor({ stage, hotspots, state, tip, onTouch }) {
    this.stage = stage;
    this.canvas = stage.renderer.domElement;
    this.controls = stage.controls;
    this.hotspots = hotspots;
    this.state = state;
    this.tip = tip;
    this.onTouch = onTouch || (() => {});
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.down = null;
    this.hoverEvent = null;
    this.wasEnabled = true;
    this.canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  dispose() {
    this.canvas.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    this.canvas.style.cursor = '';
    this._showTip('', 0, 0);
  }

  _setRay(e) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.stage.camera);
  }

  /** 命中的最近热点：{ hs, point }（世界坐标）或 null。只考虑可见的热点。 */
  pick(e) {
    this._setRay(e);
    const map = new Map();
    const roots = [];
    for (const hs of this.hotspots) {
      if (!hs.object || !isShown(hs.object)) continue;
      roots.push(hs.object);
      hs.object.traverse((o) => {
        const cur = map.get(o);
        if (!cur || (hs.priority || 0) >= (cur.priority || 0)) map.set(o, hs);
      });
    }
    const hits = this.raycaster.intersectObjects(roots, true);
    if (!hits.length) return null;
    const hs = map.get(hits[0].object);
    return hs ? { hs, point: hits[0].point.clone() } : null;
  }

  /** 指针射线与拖拽平面的交点（没有则 null） */
  _planePoint(e, plane, grab, target) {
    this._setRay(e);
    const ray = this.raycaster.ray;
    if (plane === 'xy') _n.set(0, 0, 1);
    else if (plane === 'xz') _n.set(0, 1, 0);
    else this.stage.camera.getWorldDirection(_n);
    const denom = _n.dot(ray.direction);
    if (Math.abs(denom) < 1e-5) return null;
    const t = _v.copy(grab).sub(ray.origin).dot(_n) / denom;
    if (t < 0) return null;
    return target.copy(ray.origin).addScaledVector(ray.direction, t);
  }

  onDown = (e) => {
    if (e.target !== this.canvas) return;
    const hit = this.pick(e);
    if (!hit) return;
    this.wasEnabled = this.controls.enabled;
    this.controls.enabled = false;
    this.down = { hs: hit.hs, grab: hit.point, x: e.clientX, y: e.clientY, moved: false, ev: { shiftKey: e.shiftKey, button: e.button } };
    this.canvas.style.cursor = hit.hs.kind === 'click' ? 'pointer' : 'grabbing';
    this._showTip('', 0, 0);
    if (hit.hs.kind === 'drag') {
      hit.hs.onDrag?.(this.state, { point: hit.point.clone(), delta: new THREE.Vector3(), first: true });
      this.onTouch();
    }
  };

  onMove = (e) => {
    const d = this.down;
    if (!d) {
      this.hoverEvent = e;
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > CLICK_SLOP) d.moved = true;
    if (!d.moved || d.hs.kind !== 'drag') return;
    const p = this._planePoint(e, d.hs.plane || 'view', d.grab, new THREE.Vector3());
    if (!p) return;
    d.hs.onDrag?.(this.state, { point: p.clone(), delta: p.clone().sub(d.grab), first: false });
    this.onTouch();
  };

  onUp = () => {
    const d = this.down;
    if (!d) return;
    this.down = null;
    this.controls.enabled = this.wasEnabled;
    this.canvas.style.cursor = '';
    if (!d.moved) d.hs.onClick?.(this.state, d.ev);
    if (d.hs.kind === 'drag') d.hs.onEnd?.(this.state);
    this.onTouch();
  };

  /** 每帧调用：处理悬停（光标与提示） */
  update() {
    if (this.down || !this.hoverEvent) return;
    const e = this.hoverEvent;
    this.hoverEvent = null;
    if (e.target !== this.canvas) {
      this.canvas.style.cursor = '';
      this._showTip('', 0, 0);
      return;
    }
    const hit = this.pick(e);
    if (!hit) {
      this.canvas.style.cursor = '';
      this._showTip('', 0, 0);
      return;
    }
    this.canvas.style.cursor = hit.hs.kind === 'click' ? 'pointer' : 'grab';
    this._showTip(hit.hs.label || '', e.clientX, e.clientY);
  }

  _showTip(text, x, y) {
    const tip = this.tip;
    if (!tip) return;
    if (!text) {
      tip.classList.remove('on');
      return;
    }
    tip.textContent = text;
    tip.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 18)}px)`;
    tip.classList.add('on');
  }
}
