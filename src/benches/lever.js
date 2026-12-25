// 探究杠杆的平衡条件 —— 表现层：建模、热点、把内核状态同步到模型
import * as THREE from 'three';
import * as sim from '../sim/lever.js';
import { buildStand } from '../apparatus/stand.js';
import { buildLeverBeam, BEAM } from '../apparatus/lever-beam.js';
import { buildHookWeight, WEIGHT, HOOK, eyeCenterY } from '../apparatus/hook-weight.js';
import { buildSpringScale } from '../apparatus/spring-scale.js';

const AMBER = 0xf0a63a;
const CYAN = 0x48cfe0;
const EYE = -eyeCenterY(-BEAM.hangDrop);                            // 羊眼中心在支点下方的距离（cm）
const HANG = HOOK.arcR - HOOK.wireR + HOOK.eyeR - HOOK.eyeWireR;    // 羊眼中心到挂点的距离（cm）
const fmt = (v, d) => String(Number(v.toFixed(d)));
const nearestHole = (v) => sim.HOLES.reduce((b, h) => (Math.abs(h - v) < Math.abs(b - v) ? h : b), sim.HOLES[0]);
const holeLabel = (h, sgn, scaleOn) => `${sgn < 0 ? '左' : '右'}侧挂孔 ${h} cm（${scaleOn ? '单击：把测力计挂钩移到这个孔' : '单击：挂到这里；再点：加一个；右键：减一个'}）`;
const modeLabel = (mode) => (mode === 'scale' ? '测力计' : '钩码');
const SIDES = [['left', -1], ['right', 1]];                     // 每帧都要用：别在 sync 里现建数组
const F2_SIDE = 5.2;                                            // 测力计 F₂ 浮标离筒身轴线的距离（cm，垂直于筒身）：筒半径 0.95 + 浮标半宽
// 测力计松弛（没拉力）时 F₂ 与 l₂ 都没有意义：表格与 CSV 用同一个谓词写成「—」
const slackScale = (r) => r.mode === 'scale' && r.F2 === 0;

export default {
  id: 'lever',
  name: '探究杠杆的平衡条件',
  grade: '初中',
  goal: '找出杠杆平衡时动力、动力臂、阻力、阻力臂之间的关系。',
  apparatus: ['杠杆尺', '钩码', '弹簧测力计'],
  steps: [
    '调节平衡螺母，使杠杆在水平位置平衡。',
    '在支点左侧挂钩码（阻力 F₁），记下钩码重和力臂 l₁。',
    '在支点右侧挂钩码（或用弹簧测力计拉），使杠杆在水平位置平衡，记下 F₂ 和 l₂。',
    '改变力和力臂，重复实验，至少记录 3 组数据。',
    '打开「数据」作图，关闭后点右侧的「得出结论」。',
  ],
  camera: { pos: [0, 31, 128], target: [0, 16, 0] },
  fitWidth: 72,                                                // 默认视角必须完整看到的宽度（cm）：螺杆两端 + 螺母
  sim,
  controlHint: '平衡螺母：在 3D 里拖动杠杆两端的螺母来调平。',
  /** 打开「读数误差」时给学生的提醒：只在测力计没启用、误差开关看不出区别时说 */
  noiseNote: (state) => (state.ops.scale.on ? '' : '钩码的重和挂孔位置都是整数读数，不会带读数误差；用弹簧测力计时读数会带误差。'),
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
    { path: 'ops.left.n', label: '左侧钩码', kind: 'stepper', min: 0, max: sim.MAX_WEIGHTS, step: 1 },
    { path: 'ops.left.pos', label: '左侧位置', kind: 'choice', options: sim.HOLES, unit: 'cm' },
    { path: 'ops.right.n', label: '右侧钩码', kind: 'stepper', min: 0, max: sim.MAX_WEIGHTS, step: 1, disabledWhen: { path: 'ops.scale.on', is: true } },
    { path: 'ops.right.pos', label: '右侧位置', kind: 'choice', options: sim.HOLES, unit: 'cm', disabledWhen: { path: 'ops.scale.on', is: true } },
    { path: 'ops.scale.on', label: '用弹簧测力计拉右侧', kind: 'toggle' },
    { path: 'ops.scale.pos', label: '测力计作用点', kind: 'choice', options: sim.HOLES, unit: 'cm', disabledWhen: { path: 'ops.scale.on', is: false } },
  ],
  table: {
    columns: [
      { key: 'F1', label: 'F₁', unit: 'N', digits: 2 },
      { key: 'l1', label: 'l₁', unit: 'cm', digits: 1 },
      { key: 'F2', label: 'F₂', unit: 'N', digits: 2, blank: slackScale },
      { key: 'l2', label: 'l₂', unit: 'cm', digits: 1, blank: slackScale },
      { key: 'M1', label: 'F₁l₁', unit: 'N·cm', digits: 2 },
      { key: 'M2', label: 'F₂l₂', unit: 'N·cm', digits: 2 },
      { key: 'modeLabel', label: '方式' },                     // 结论的容差随方式变，学生要看得见这一组用的是哪一种
      { key: 'status', label: '状态' },
    ],
    capture: (s, noise) => {
      const row = sim.capture(s, noise);
      return { ...row, modeLabel: modeLabel(row.mode) };
    },
    // 旧存档没有「方式」列：按 mode 补（没有 mode 的更旧存档按钩码算）
    fill: (row) => { if (row.modeLabel === undefined) row.modeLabel = modeLabel(row.mode); },
  },
  charts: [
    { title: 'F₁l₁ – F₂l₂', x: 'M2', y: 'M1', fit: 'origin', xLabel: 'F₂l₂ / (N·cm)', yLabel: 'F₁l₁ / (N·cm)', filter: (r) => r.status === '平衡' },
  ],
  conclude: (rows) => sim.conclude(rows),

  build(ctx) {
    const { state } = ctx;
    const group = new THREE.Group();
    group.name = 'lever';
    const stand = buildStand({ pivotY: sim.PIVOT_Y });
    const beam = buildLeverBeam({ holes: sim.HOLES });
    beam.position.set(0, sim.PIVOT_Y, 0);
    group.add(stand, beam);

    // 看不见的命中代理：把小的可操作部位放大
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const proxy = (geo, parent, x, y, z) => {
      const m = new THREE.Mesh(geo, hitMat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = false;
      parent.add(m);
      return m;
    };

    // ── 轻推：拖动尺面（先登记，挂孔/螺母的代理优先级更高）──
    const push = { a0: 0, th0: 0 };
    ctx.hotspot({
      object: beam, kind: 'drag', plane: 'xy', label: '杠杆（上下拖动轻推）',
      onDrag(s, { point, first }) {
        const a = Math.atan2(point.y - sim.PIVOT_Y, point.x);
        if (first) { push.a0 = a; push.th0 = s.dyn.theta; }
        // 方位角之差折算到 (−π, π]：指针越过支点高度的那条射线时两个 atan2 会差出 2π，不折算就会被夹到限位
        let da = a - push.a0;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        s.dyn.theta = THREE.MathUtils.clamp(push.th0 + da, -sim.THETA_MAX, sim.THETA_MAX);
        s.dyn.omega = 0;
        s.dyn.held = true;
      },
      onEnd(s) { s.dyn.held = false; },
    });

    // ── 平衡螺母 ──
    const nutStart = { L: 0, R: 0 };
    for (const side of ['L', 'R']) {
      const key = side === 'L' ? 'nutL' : 'nutR';
      const hit = proxy(new THREE.SphereGeometry(1.3, 12, 8), beam.getObjectByName(key), 0, 0, 0);
      ctx.hotspot({
        object: hit, kind: 'drag', plane: 'xy', priority: 1, label: '平衡螺母（左右拖动）',
        onDrag(s, { delta, first }) {
          if (first) nutStart[side] = s.ops[key];
          s.ops[key] = nutStart[side] + delta.x * Math.cos(s.dyn.theta) + delta.y * Math.sin(s.dyn.theta);
        },
      });
    }

    // ── 挂孔：单击加钩码，右键或 Shift+单击减 ──
    const rightHoles = [];                                         // 测力计启用时右侧挂孔改选作用点，提示文字跟着换
    for (const h of sim.HOLES) {
      for (const sgn of [-1, 1]) {
        const side = sgn < 0 ? 'left' : 'right';
        for (const face of [1, -1]) {
          // 命中代理半径 0.9 cm（默认视角约 23 px）：孔距 5 cm 互不重叠，杠杆摆动时也点得中，触屏手指也够得着
          const disc = proxy(new THREE.CircleGeometry(0.9, 20), beam, sgn * h, BEAM.holeY, face * (BEAM.thick / 2 + 0.06));
          if (face < 0) disc.rotation.y = Math.PI;
          const hs = ctx.hotspot({
            object: disc, kind: 'click', priority: 1,
            label: holeLabel(h, sgn, false),
            onClick(s, ev) {
              if (sgn > 0 && s.ops.scale.on) { s.ops.scale.pos = h; return; }   // 测力计启用：右侧挂孔选作用点
              const w = s.ops[side];
              if (ev.button === 2 || ev.shiftKey) {
                w.n = Math.max(0, w.n - 1);
              } else if (w.n === 0 || w.pos !== h) {
                w.pos = h;                       // 钩码挪到这个孔；一个都没有就挂上一个
                if (w.n === 0) w.n = 1;
              } else {
                w.n = w.n >= sim.MAX_WEIGHTS ? 0 : w.n + 1;
              }
            },
          });
          if (sgn > 0) rightHoles.push({ hs, h });
        }
      }
    }

    // ── 钩码：沿尺身拖动换孔，拖到本侧两端以外取下 ──
    const chains = {};
    const wStart = {};                                              // 每次拖动开始时记住 { pos, n, took }
    for (const [side, sgn] of SIDES) {
      const g = new THREE.Group();
      g.name = `chain-${side}`;
      const items = [];
      for (let i = 0; i < sim.MAX_WEIGHTS; i++) {
        const w = buildHookWeight();
        g.add(w);
        items.push(w);
        ctx.hotspot({
          object: w, kind: 'drag', plane: 'xy', priority: 2, label: '钩码（沿尺身拖动换孔，拖到两端外取下）',
          onDrag(s, { delta, first }) {
            const st = wStart[side] || (wStart[side] = { pos: 0, n: 0, took: false });
            if (first) { st.pos = s.ops[side].pos; st.n = s.ops[side].n; st.took = false; }
            const x = st.pos + sgn * (delta.x * Math.cos(s.dyn.theta) + delta.y * Math.sin(s.dyn.theta));
            if (x < 3 || x > 31) {
              if (s.ops[side].n > 0) st.took = true;                // 这次拖动把钩码取下了
              s.ops[side].n = 0;
            } else {
              s.ops[side].pos = nearestHole(x);
              if (st.took) s.ops[side].n = st.n;                    // 又拖回尺身上：把这次拖动取下的钩码原样挂回
            }
          },
        });
      }
      group.add(g);
      chains[side] = { g, items };
    }

    // ── 力臂标注：尺身上沿的两条色条 ──
    const bars = {};
    for (const [side, color] of [['left', AMBER], ['right', CYAN]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.16, 0.34), new THREE.MeshBasicMaterial({ color }));
      bar.position.set(0, BEAM.top + 0.12, 0);
      bar.castShadow = false;
      beam.add(bar);
      bars[side] = bar;
    }
    let annotations = true;
    let holeTipOn = false;

    // ── 弹簧测力计 ──
    const scale = buildSpringScale();
    scale.visible = false;
    group.add(scale);
    // 命中代理用贴在 z = 0 平面上的圆片（不用球）：拖拽平面正好是器材所在的竖直面，拉环不会因为视差而跳动
    const ringHits = new THREE.Group();
    for (const face of [1, -1]) {
      const disc = proxy(new THREE.CircleGeometry(1.4, 20), ringHits, 0, 0, 0);
      if (face < 0) disc.rotation.y = Math.PI;
    }
    scale.userData.ring.add(ringHits);
    const ringStart = { x: 0, y: 0 };
    ctx.hotspot({
      object: ringHits, kind: 'drag', plane: 'xy', priority: 3, label: '测力计拉环（拖动改变拉力的大小和方向）',
      onDrag(s, { delta, first }) {
        if (first) { ringStart.x = s.ops.scale.hx; ringStart.y = s.ops.scale.hy; }   // 抓取相对：按下时拉环不跳到指针底下
        s.ops.scale.hx = ringStart.x + delta.x;
        s.ops.scale.hy = ringStart.y + delta.y;
      },
    });
    // 作用线（虚线，从垂足或挂钩画到拉环）、力臂（支点到作用线的垂线）与垂足处的直角标记。
    // 都放在 z = 1.0：玻璃筒前壁在 z = 0.82 且写深度，标注放在筒里会被筒壁挡住
    const DASH_MAX = 40;
    const lineMat = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.55 });
    const armMat = new THREE.MeshBasicMaterial({ color: AMBER });
    const actionLine = new THREE.Group();
    actionLine.name = 'action-line';
    for (let i = 0; i < DASH_MAX; i++) actionLine.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.1), lineMat));
    const armLine = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 0.2), armMat);
    armLine.name = 'arm-line';
    const corner = [1, 2].map((i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.07, 0.07), armMat);
      m.name = `right-angle-${i}`;
      return m;
    });
    armLine.castShadow = false;
    const marks = [actionLine, armLine, ...corner];
    for (const m of marks) m.visible = false;
    group.add(...marks);

    /** 某侧挂点的世界坐标：羊眼中心随尺身转动，挂点在羊眼最低点 */
    function hangPoint(s, side, sgn) {
      const th = s.dyn.theta;
      const x = sgn * s.ops[side].pos;
      return { x: x * Math.cos(th) + EYE * Math.sin(th), y: sim.PIVOT_Y + x * Math.sin(th) - EYE * Math.cos(th) - HANG };
    }

    let dashKey = '';                                                 // 上一次排过虚线的（挂钩、拉环、偏角、标注开关）

    function sync(s) {
      beam.rotation.z = s.dyn.theta;
      beam.userData.setNuts(s.ops.nutL, s.ops.nutR);
      for (const [side, sgn] of SIDES) {
        const w = s.ops[side];
        const { g, items } = chains[side];
        g.visible = w.n > 0;
        if (w.n) {
          const p = hangPoint(s, side, sgn);
          g.position.set(p.x, p.y, 0);
          items.forEach((m, i) => { m.visible = i < w.n; m.position.y = -i * WEIGHT.pitch; });
        }
        const bar = bars[side];
        bar.visible = annotations && w.n > 0 && !(side === 'right' && s.ops.scale.on);
        const from = Math.min(1.5, w.pos);                 // 色条从刀鞍板外沿起画，别埋进钢鞍板里
        bar.scale.x = Math.max(0.001, w.pos - from);
        bar.position.x = sgn * (w.pos + from) / 2;
      }

      // 测力计
      const sf = sim.scaleForce(s);
      scale.visible = !!sf;
      if (s.ops.scale.on !== holeTipOn) {                         // 右侧挂孔的用途变了，悬停提示跟着换
        holeTipOn = s.ops.scale.on;
        for (const { hs, h } of rightHoles) hs.label = holeLabel(h, 1, holeTipOn);
      }
      for (const m of marks) m.visible = false;
      if (sf) {
        const hookX = sf.px * 100;                             // 挂钩点（世界坐标，cm）
        const hookY = sim.PIVOT_Y + sf.py * 100;
        const d = Math.hypot(s.ops.scale.hx - hookX, s.ops.scale.hy - hookY) / 100;   // 挂钩到拉环（m）
        scale.position.set(hookX, hookY, 0);
        // 筒身（局部 −Y）始终指向拉环：松弛时也跟手，斜着拉时拉环才不会离开指针。
        // 只有方向退化（拉环正压在挂钩上）才让测力计自然下垂
        scale.rotation.z = sf.ux === 0 && sf.uy === 0 ? 0 : Math.atan2(sf.ux, -sf.uy);
        scale.userData.setExtension(sf.F);                      // 1 N/cm
        if (sf.F > 0 && annotations) {
          const foot = sf.px * sf.uy - sf.py * sf.ux;            // 支点到作用线的有向距离（m）
          const fx = sf.uy * foot, fy = -sf.ux * foot;           // 垂足（相对支点，m）
          const footX = fx * 100, footY = sim.PIVOT_Y + fy * 100;
          // 作用线：从垂足（若在挂钩后方）或挂钩画到拉环。超量程时拉环停在 5 N、手还在往前：线到拉环为止
          const t0 = Math.min(0, -(sf.px * sf.ux + sf.py * sf.uy));   // 垂足沿作用线的参数（m，负值在挂钩后方）
          const len = (Math.min(d, 0.12 + sf.F / 100) - t0) * 100;
          const n = Math.min(DASH_MAX, Math.floor(len));
          const rot = scale.rotation.z;
          // 虚线排布只取决于挂钩、拉环、偏角与标注开关：四者都没变就沿用上一帧的排布
          const key = `${hookX},${hookY},${s.ops.scale.hx},${s.ops.scale.hy},${s.dyn.theta},${annotations}`;
          if (key !== dashKey) {
            dashKey = key;
            actionLine.children.forEach((bar, i) => {
              bar.visible = i < n;
              if (i >= n) return;
              const t = t0 * 100 + (i + 0.5) * (len / n);
              bar.position.set(hookX + sf.ux * t, hookY + sf.uy * t, 1.0);
              bar.rotation.z = rot;
            });
          }
          actionLine.visible = n > 0;
          // 力臂：支点到垂足
          armLine.visible = true;
          armLine.scale.x = Math.max(0.001, sf.arm * 100);
          armLine.position.set(footX / 2, sim.PIVOT_Y + fy * 50, 1.0);
          armLine.rotation.z = Math.atan2(fy, fx);
          // 直角标记：垂足处一个 a = 0.6 cm 的方角——A 平行于力臂、沿作用线外移 a；B 平行于作用线、沿力臂外移 a。
          // A 若从垂足画起会整条埋在同色同 z 的力臂条里，方角就只剩一条边；力臂比 a 还短时方角会越过支点，不画
          const a = 0.6;
          if (sf.arm * 100 >= a) {
            const nx = -fx / sf.arm, ny = -fy / sf.arm;          // 垂足 → 支点（单位向量）
            corner[0].visible = corner[1].visible = true;
            corner[0].position.set(footX + sf.ux * a + (nx * a) / 2, footY + sf.uy * a + (ny * a) / 2, 1.0);
            corner[0].rotation.z = Math.atan2(ny, nx);
            corner[1].position.set(footX + nx * a + (sf.ux * a) / 2, footY + ny * a + (sf.uy * a) / 2, 1.0);
            corner[1].rotation.z = Math.atan2(sf.uy, sf.ux);
          }
        }
      }
    }

    /** 尺身局部坐标 → 世界坐标 */
    function beamPoint(s, x, y) {
      const c = Math.cos(s.dyn.theta);
      const sn = Math.sin(s.dyn.theta);
      return new THREE.Vector3(x * c - y * sn, sim.PIVOT_Y + x * sn + y * c, 0);
    }

    function labels(s) {
      const r = Object.fromEntries(ctx.readouts().map((x) => [x.key, x]));
      const out = [];
      const sf = sim.scaleForce(s);
      const left = s.ops.left;
      // 力臂浮标贴在臂的中点；臂很短（5 cm）时中点离支点太近，浮标会盖住刀承，所以离支点最少 6 cm
      if (left.n) {
        const p = hangPoint(s, 'left', -1);
        out.push({ id: 'F1', text: `${r.F1.label} = ${fmt(r.F1.value, 2)} ${r.F1.unit}`, position: new THREE.Vector3(p.x, p.y - (left.n - 1) * WEIGHT.pitch + WEIGHT.bottomY - 0.9, 0) });
        out.push({ id: 'l1', text: `${r.l1.label} = ${fmt(r.l1.value, 1)} ${r.l1.unit}`, position: beamPoint(s, -Math.max(left.pos / 2, 6), BEAM.top + 1.1) });
      }
      if (sf) {
        const foot = sf.px * sf.uy - sf.py * sf.ux;
        // F₂：文字取读数（超量程时是「> 5.0 N」，与面板一致）；位置沿垂直于筒身的方向让开，浮标不压在筒上
        const f2Text = r.F2.text !== undefined ? `${r.F2.label} ${r.F2.text}` : `${r.F2.label} = ${fmt(r.F2.value, 1)} ${r.F2.unit}`;
        out.push({ id: 'F2', text: f2Text, position: new THREE.Vector3(sf.px * 100 + sf.ux * 6 - sf.uy * F2_SIDE, sim.PIVOT_Y + sf.py * 100 + sf.uy * 6 + sf.ux * F2_SIDE, 0) });
        if (sf.F > 0) {
          // l₂：贴在力臂中点；力臂很短时离支点最少 6 cm（与 l₁ 一样），免得盖住刀承
          const dir = foot < 0 ? -1 : 1;                       // 支点 → 垂足 的方向（单位向量 = (uy, −ux)·dir）
          const half = Math.max(sf.arm * 50, 6);
          out.push({ id: 'l2', text: `${r.l2.label} = ${fmt(r.l2.value, 1)} ${r.l2.unit}`, position: new THREE.Vector3(sf.uy * dir * half, sim.PIVOT_Y - sf.ux * dir * half + 1.1, 0) });   // 没有拉力就没有力臂
        }
      } else if (s.ops.right.n) {
        const right = s.ops.right;
        const p = hangPoint(s, 'right', 1);
        out.push({ id: 'F2', text: `${r.F2.label} = ${fmt(r.F2.value, 2)} ${r.F2.unit}`, position: new THREE.Vector3(p.x, p.y - (right.n - 1) * WEIGHT.pitch + WEIGHT.bottomY - 0.9, 0) });
        out.push({ id: 'l2', text: `${r.l2.label} = ${fmt(r.l2.value, 1)} ${r.l2.unit}`, position: beamPoint(s, Math.max(right.pos / 2, 6), BEAM.top + 1.1) });
      }
      return out;
    }

    sync(state);
    return { group, sync, labels, setAnnotations(on) { annotations = !!on; } };
  },
};
