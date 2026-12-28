// 探究斜面的机械效率 —— 表现层：建模、热点、把内核状态同步到模型
// 规格：docs/superpowers/specs/2026-12-25-mechanics-lab-stage2-design.md 第 5 节
import * as THREE from 'three';
import * as sim from '../sim/incline.js';
import { buildIncline } from '../apparatus/incline.js';
import { buildBlock } from '../apparatus/block.js';
import { buildHookWeight, WEIGHT } from '../apparatus/hook-weight.js';
import { buildSpringScale } from '../apparatus/spring-scale.js';

const HINGE_X = -50;                              // 铰链的世界 x（cm）：板身占 x ∈ [−50, 50]，竖直刻度尺在 x ≈ 46–54，整套器材正好居中
// 钩码侧躺在木块顶面：模型原点（钩子圆弧的圆心）放在木块局部 x = −1.72，钩码沿轴向占 [−0.27, 3.71]，中点正好落在木块中央。
// rotation.z = +π/2 把模型的 −Y 轴（钩码体）转到 +X，钩子留在 −x 一端；圆柱轴线离木块顶面一个半径
const WEIGHT_X = -1.72;
const WEIGHT_Z = [1.05, -1.05];                   // 平放时每层两只，第二层再高 2·r
const F_LABEL = { x: 5, y: 2.6 };                 // F 浮标：测力计筒身中点的正上方（沿斜面 5 cm、离轴线 2.6 cm）
const ETA_LABEL = { x: -3, y: 5.2 };              // η 浮标：手的左上方（往左收一点：拉到坡顶时不压住竖直刻度尺；比 F 浮标高一行）
const SHORT_PULL = 0.10;                          // 沿斜面至少要拉过这么多（m）才让记录：s 太短时 h′ 的一格误差会主导效率

export default {
  id: 'incline',
  name: '探究斜面的机械效率',
  grade: '初中',
  goal: '斜面的机械效率与哪些因素有关？',
  apparatus: ['斜面木板', '竖直刻度尺', '木块', '钩码', '弹簧测力计'],
  steps: [
    '拖动支架挂钩，把斜面调到 10 cm 高。',
    '打开「匀速拖动」，木块匀速上坡后读出 F、s、h′，点「记录」。',
    '把斜面调到 20 cm、30 cm，各记录一次。',
    '斜面保持 20 cm，在木块上加 2 个、4 个钩码（物重 2 N、3 N），各记录一次。',
    '单击板面换成棉布，重复第 2、3 步。',
    '打开「数据」作图，关闭后点右侧的「得出结论」。',
  ],
  camera: { pos: [18, 40, 124], target: [0, 12, 0] },
  fitWidth: 110,                                  // 默认视角必须完整看到的宽度（cm）：铰链底座到竖直刻度尺（含拉到坡顶的拉环）
  sim,
  controlHint: '调高度：拖动支架挂钩（或用面板滑块）；放回坡底：右键木块；换接触面：单击板面。',
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
    { path: 'ops.h', label: '斜面高度', kind: 'range', min: sim.H_MIN, max: sim.H_MAX, step: sim.H_STEP, unit: 'cm' },
    { path: 'ops.n', label: '钩码个数', kind: 'stepper', min: 0, max: sim.MAX_WEIGHTS, step: 1 },
    { path: 'ops.motor.on', label: '匀速拖动', kind: 'toggle' },
    { path: 'ops.motor.speed', label: '速度', kind: 'choice', options: [2, 4, 8], labels: ['慢', '中', '快'], unit: 'cm/s', disabledWhen: { path: 'ops.motor.on', is: false } },
  ],
  table: {
    columns: [
      { key: 'G', label: 'G', unit: 'N', digits: 2 },
      { key: 'hGain', label: 'h′', unit: 'cm', digits: 1 },
      { key: 's', label: 's', unit: 'cm', digits: 1 },
      { key: 'F', label: 'F', unit: 'N', digits: 1 },
      { key: 'Wu', label: 'W有', unit: 'J', digits: 3 },
      { key: 'Wt', label: 'W总', unit: 'J', digits: 3 },
      { key: 'eta', label: 'η', unit: '%', digits: 1 },
      { key: 'surfaceLabel', label: '接触面' },
      { key: 'status', label: '状态' },
    ],
    capture: (s, noise) => sim.capture(s, noise),
  },
  charts: [
    // 只画当前接触面、匀速的记录：两种接触面的点混在一张 η–k 图上会得出"同一倾斜程度下两个效率"的错觉
    { title: 'η – 倾斜程度', x: 'k', y: 'eta', fit: 'none', xLabel: '倾斜程度 h′ / s', yLabel: 'η / %', note: '只画当前接触面、匀速的组', filter: (r, s) => r.status === '匀速' && r.surface === s.ops.surface },
  ],
  conclude: (rows) => sim.conclude(rows),

  /** 现在不能记录的原因；null 表示可以记录 */
  recordGate(state) {
    const st = sim.status(state);
    if (st === '匀速') {
      // s 太短时 h′ 只有几格，一格的读数误差就能让效率差出十几个百分点（内核 Task 6 的实测）
      return state.dyn.x - sim.X0 < SHORT_PULL ? '沿斜面拉过的距离还不到 10 cm，再往上拉一点再记录' : null;
    }
    if (st === '已到终点') return '木块已到坡顶，把它拖回坡底再测';
    return `还没有匀速：${st}`;
  },

  /** 存档恢复后整理位置相关的 ops（规格 §5.3）：存档里没有木块位置，木块总从坡底开始，手放回测力计原长处（X0 + HAND_MIN）、电机关掉 */
  restore(state) {
    state.ops.hand = (sim.X0 + sim.HAND_MIN) * 100;   // 常量取自内核：起点后移过（X0 = 0.09 m），不写死厘米数
    if (state.ops.motor) state.ops.motor.on = false;
  },

  build(ctx) {
    const { state } = ctx;
    const group = new THREE.Group();
    group.name = 'incline-bench';                  // 器材组自己叫 'incline'：整组不能同名，否则 getObjectByName('incline') 拿到的是这个空壳

    // 斜面：原点在铰链；pointAt(x, y) 给出板上离铰链 x cm、离板面 y cm 的点的世界坐标
    const incline = buildIncline({ height: state.ops.h, surface: state.ops.surface === 'cotton' ? 'cotton' : 'wood' });
    incline.position.set(HINGE_X, 0, 0);
    group.add(incline);

    const block = buildBlock();
    group.add(block);

    // ── 钩码：侧躺在木块顶面（竖着叠放会把上面一只压进木块里）──
    const weights = new THREE.Group();
    weights.name = 'weights';
    const items = [];
    for (let i = 0; i < sim.MAX_WEIGHTS; i++) {
      const w = buildHookWeight();
      w.rotation.z = Math.PI / 2;
      weights.add(w);
      items.push(w);
    }
    block.add(weights);

    // ── 弹簧测力计：挂钩挂在木块挂钩上，筒身沿斜面指向拉环 ──
    // 模型原点在挂钩挂点、筒身沿 −Y；绕 Z 转 90° + θ 后筒身沿斜面向上，刻度板仍朝 +Z（正对观察者）。
    // 测力计不挂在木块下面：木块整组是一个拖拽热点，挂在下面的话点筒身会被当成点木块。
    const scale = buildSpringScale();
    group.add(scale);

    // 看不见的命中代理：把小的可操作部位放大（网格本身保持 visible，材质的 visible = false）
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const proxy = (geo, parent, name) => {
      const m = new THREE.Mesh(geo, hitMat);
      m.name = name;
      m.castShadow = m.receiveShadow = false;
      parent.add(m);
      return m;
    };
    // 暂停时拖了拉环：动力学不走，手的低通状态直接跟到目标（夹在 sanitize 的同一范围里），示数按几何距离更新，
    // 面板读数与刻度一致。只在拖动时做——电机开着时目标领先手 v·τ，暂停的瞬间不能把这段领先抹掉
    const snapHand = (s) => {
      const x = s.dyn.x * 100;
      const h = Math.min(x + sim.HAND_MAX * 100, Math.max(x + sim.HAND_MIN * 100, s.ops.hand));
      s.dyn.pull.x = h / 100;
      s.dyn.pull.v = 0;
      s.dyn.F = Math.max(0, h - x - sim.HAND_MIN * 100);
    };
    // 拉环：贴在 z = 0 竖直面上的圆片（正反两面），跟随拉环移动
    const ring = scale.userData.ring;
    const ringHits = new THREE.Group();
    ringHits.name = 'ring-hit';
    ringHits.position.z = 0.1;                 // 圆片比拉杆端面靠近相机 1 mm：圆心与端面同深时，按在圆心会被筒身热点抢走
    proxy(new THREE.CircleGeometry(1.4, 20), ringHits, 'ring-hit-front');
    proxy(new THREE.CircleGeometry(1.4, 20), ringHits, 'ring-hit-back').rotation.y = Math.PI;
    ring.add(ringHits);
    // 支架挂钩：把托杆和一对挂钩包起来（钢丝只有 4 mm 粗，触屏按不准）。顶面只到挂钩弯头的上沿：
    // 再高就会挡住从相机射向板面近侧边缘的视线，木块经过支架时也会被它抢走
    const head = incline.userData.hook;
    const post = head.getObjectByName('hook-post');
    const hookHit = proxy(new THREE.BoxGeometry(1.6, 1, 2 * post.position.z + 1).translate(0, 0.5, 0), head, 'hook-hit');
    hookHit.position.y = -0.7;

    /** 沿斜面（向上为正）的位移（cm）：拖拽平面是竖直面 xy，位移投影到板的方向上 */
    const along = (delta) => delta.x * Math.cos(incline.userData.angle) + delta.y * Math.sin(incline.userData.angle);

    // ── 支架挂钩：上下拖动 = 调节斜面高度 ──
    const grab = { h: 0, x: 0, hand: 0 };
    ctx.hotspot({
      object: incline.userData.support, kind: 'drag', plane: 'xy', label: '支架挂钩（上下拖动：调节斜面高度 10–30 cm）',
      onDrag(s, { delta, first }) {
        if (first) grab.h = s.ops.h;
        s.ops.h = grab.h + delta.y;                 // ops 里的长度用厘米；内核的 sanitize 取 0.5 cm 一档并夹回 [10, 30]
      },
    });

    // ── 木块：拖动沿斜面移动（抓取相对），右键 / Shift+单击放回坡底 ──
    ctx.hotspot({
      object: block, kind: 'drag', plane: 'xy', label: '木块（拖动：沿斜面移动；右键或 Shift+单击：放回坡底）',
      onDrag(s, { delta, first }) {
        if (first) grab.x = s.dyn.x;
        sim.place(s, grab.x + along(delta) / 100);  // 内核用米；拉环跟着退到 12 cm 处
      },
      onClick(s, ev) {
        if (ev.button === 2 || ev.shiftKey) sim.place(s, sim.X0);
      },
    });

    // ── 钩码：单击加一个（满 4 个后再点清空），右键 / Shift+单击减一个 ──
    ctx.hotspot({
      object: weights, kind: 'click', priority: 2, label: '钩码（单击：加一个，满 4 个后再点清空；右键或 Shift+单击：减一个）',
      onClick(s, ev) {
        if (ev.button === 2 || ev.shiftKey) s.ops.n = Math.max(0, s.ops.n - 1);
        else s.ops.n = s.ops.n >= sim.MAX_WEIGHTS ? 0 : s.ops.n + 1;
      },
    });

    // ── 拉环：拖动 = 沿斜面移动手的位置 ──
    // 热点挂在拉环本体上（不只是圆片）：圆片在拉环的平面里，钢丝的前表面比它离相机更近，只挂圆片的话按在钢丝上反而拖不动
    ctx.hotspot({
      object: ring, kind: 'drag', plane: 'xy', priority: 3, label: '测力计拉环（沿斜面拖动：移动手的位置）',
      onDrag(s, { delta, first }) {
        if (first) grab.hand = s.ops.hand;
        s.ops.hand = grab.hand + along(delta);     // ops 里的长度用厘米
        if (ctx.running && !ctx.running()) snapHand(s);   // 暂停时动力学不走：手直接跟到目标，模型才跟手
      },
    });
    // 筒身只挡点击、不做事：拾取只看热点对象，没有这一条时点到筒身会穿透到后面的板面，把接触面换掉
    ctx.hotspot({ object: scale, kind: 'click', priority: 1, label: '弹簧测力计（读数；拖着拉环移动手）' });

    // ── 斜面板面：单击换一种接触面（木板 ↔ 棉布）──
    ctx.hotspot({
      object: incline.userData.board, kind: 'click', label: '斜面板面（单击：木板 ↔ 棉布）',
      onClick(s) { s.ops.surface = s.ops.surface === 'wood' ? 'cotton' : 'wood'; },
    });

    let annotations = true;
    const at = new THREE.Vector3();                 // pointAt 的输出缓冲（它返回世界坐标）

    function sync(s) {
      if (s.ops.surface !== incline.userData.surface) incline.userData.setSurface(s.ops.surface);
      if (s.ops.h !== incline.userData.height) incline.userData.setHeight(s.ops.h);
      const th = incline.userData.angle;
      const hook = block.userData.hookLocal;        // 挂钩挂点（木块局部）
      const x = s.dyn.x * 100;                      // dyn.x 是木块挂钩沿斜面的位置（m），不是木块中心
      block.position.copy(incline.userData.pointAt(x - hook.x, 0, at));   // 木块原点 = 着地面中心
      block.rotation.z = th;
      weights.visible = s.ops.n > 0;
      for (let i = 0; i < items.length; i++) {
        const w = items[i];
        w.visible = i < s.ops.n;
        if (!w.visible) continue;
        const layer = i >> 1;
        w.position.set(WEIGHT_X, block.userData.topY + WEIGHT.r * (1 + 2 * layer), WEIGHT_Z[i & 1]);
      }
      scale.position.copy(incline.userData.pointAt(x, hook.y, at));
      scale.rotation.z = Math.PI / 2 + th;
      hookHit.scale.y = post.scale.y + 1.15;        // 立杆长度随板面高度与倾角变，代理跟着长
      // 伸长量始终用内核的 dyn.F：暂停时它停在暂停那一刻（暂停中拖拉环由 snapHand 更新手的位置与 F）
      scale.userData.setExtension(s.dyn.F);         // 1 N/cm：拉环在挂钩前方 12 + F 厘米
    }

    function labels(s) {
      if (!annotations) return [];
      const r = Object.fromEntries(ctx.readouts().map((x) => [x.key, x]));
      const hook = block.userData.hookLocal;
      const x = s.dyn.x * 100;
      const stack = Math.ceil(s.ops.n / 2) * 2 * WEIGHT.r;   // 钩码叠起来的高度
      return [
        { id: 'F', text: `F = ${r.F.value.toFixed(1)} ${r.F.unit}`, position: incline.userData.pointAt(x + F_LABEL.x, hook.y + F_LABEL.y) },
        { id: 'G', text: `G = ${r.G.value.toFixed(2)} ${r.G.unit}`, position: incline.userData.pointAt(x - hook.x, block.userData.topY + stack + 1.6) },
        // 还没拉（总功为 0）时效率没有意义，读数是「—」，浮标也照着写
        { id: 'eta', text: r.eta.text ? 'η = —' : `η = ${r.eta.value.toFixed(1)} ${r.eta.unit}`, position: incline.userData.pointAt(s.dyn.pull.x * 100 + ETA_LABEL.x, hook.y + ETA_LABEL.y) },
      ];
    }

    sync(state);
    return { group, sync, labels, setAnnotations(on) { annotations = !!on; } };
  },
};
