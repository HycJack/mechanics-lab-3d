// 探究影响滑动摩擦力大小的因素 —— 表现层：建模、热点、把内核状态同步到模型
// 规格：docs/superpowers/specs/2026-12-25-mechanics-lab-stage2-design.md 第 4 节
import * as THREE from 'three';
import * as sim from '../sim/friction.js';
import { buildBoard } from '../apparatus/board.js';
import { buildBlock } from '../apparatus/block.js';
import { buildHookWeight, WEIGHT } from '../apparatus/hook-weight.js';
import { buildSpringScale } from '../apparatus/spring-scale.js';

const BOARD_X = -40;                              // 木板左端的世界 x（cm）：板身占 x ∈ [−40, 40]
const SURFACES = ['wood', 'cotton', 'towel'];     // 单击铺垫时按粗糙程度从低到高轮换
// 钩码侧躺在木块顶面：模型原点（钩子圆弧的圆心）放在木块局部 x = −1.72，钩码沿轴向占 [−0.27, 3.71]，中点正好落在木块中央。
// rotation.z = +π/2 把模型的 −Y 轴（钩码体）转到 +X，钩子留在 −x 一端；圆柱轴线离木块顶面一个半径
const WEIGHT_X = -1.72;
const WEIGHT_Z = [1.05, -1.05];                   // 平放时每层两只；侧放时每层一只（z = 0），第二层再高 2·r
const F_LABEL = { x: 5, y: 2.6 };                 // F 浮标：测力计筒身中点的正上方（cm）

export default {
  id: 'friction',
  name: '探究影响滑动摩擦力大小的因素',
  grade: '初中',
  goal: '滑动摩擦力的大小与哪些因素有关？',
  apparatus: ['长木板', '木块', '钩码', '弹簧测力计'],
  steps: [
    '把木板放平，木块平放，测力计水平钩住木块。',
    '打开「匀速拖动」，等木块匀速运动后读出测力计示数，点「记录」。',
    '在木块上加钩码（增大压力），重复第 2 步，至少做 3 组。',
    '保持压力不变，把接触面换成棉布、毛巾，各记录一次。',
    '保持压力和接触面不变，单击木块把它侧放，再记录一次。',
    '打开「数据」作图，关闭后点右侧的「得出结论」。',
  ],
  camera: { pos: [0, 34, 118], target: [0, 6, 0] },
  fitWidth: 96,                                   // 默认视角必须完整看到的宽度（cm）：整条木板 + 拉到头的拉环
  sim,
  controlHint: '平放 / 侧放：单击木块；放回起点：把木块拖回去。慢档 + 毛巾 + 3 个以上钩码时木块会时走时停（真实的粘滑现象），换中档或快档。',
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
    { path: 'ops.n', label: '钩码个数', kind: 'stepper', min: 0, max: sim.MAX_WEIGHTS, step: 1 },
    { path: 'ops.surface', label: '接触面', kind: 'choice', options: ['wood', 'cotton', 'towel'], labels: ['木板', '棉布', '毛巾'] },
    { path: 'ops.motor.on', label: '匀速拖动', kind: 'toggle' },
    { path: 'ops.motor.speed', label: '速度', kind: 'choice', options: [2, 4, 8], labels: ['慢', '中', '快'], unit: 'cm/s', disabledWhen: { path: 'ops.motor.on', is: false } },
  ],
  table: {
    columns: [
      { key: 'F', label: 'F', unit: 'N', digits: 1 },
      { key: 'N', label: 'N', unit: 'N', digits: 2 },
      { key: 'm', label: 'm', unit: 'g', digits: 0 },
      { key: 'surfaceLabel', label: '接触面' },
      { key: 'area', label: '接触面积', unit: 'cm²', digits: 0 },
      { key: 'status', label: '状态' },
    ],
    capture: (s, noise) => sim.capture(s, noise),
  },
  charts: [
    // 只画当前接触面、匀速的记录：三种接触面的点混在一张 F–N 图上会得出"同一压力下三个摩擦力"的错觉
    { title: 'F – N', x: 'N', y: 'F', fit: 'origin', xLabel: 'N / N', yLabel: 'F / N', note: '只画当前接触面、匀速的组', filter: (r, s) => r.status === '匀速' && r.surface === s.ops.surface },
  ],
  conclude: (rows) => sim.conclude(rows),

  /** 现在不能记录的原因；null 表示可以记录 */
  recordGate(state) {
    const st = sim.status(state);
    if (st === '匀速') return null;
    if (st === '已到终点') return '木块已到终点，把它拖回起点再测';
    const o = state.ops;
    // 这个组合在规格给定的模型里永远到不了匀速（Task 3 实测：停 0.25 s、猛冲 1 cm、再停住）；电机没开时不说这句
    if (o.motor.on && o.motor.speed === 2 && o.surface === 'towel' && o.n >= 3) return '慢档 + 毛巾 + 3 个以上钩码：木块走走停停（黏滑），示数不稳，换中档再记录';
    return `还没有匀速：${st}`;
  },

  /** 存档恢复后整理位置相关的 ops（规格 §4.3）：存档里没有木块位置，木块总从起点开始，手放回 22 cm、电机关掉 */
  restore(state) {
    state.ops.hand = (sim.X0 + sim.HAND_MIN) * 100;
    if (state.ops.motor) state.ops.motor.on = false;
  },

  build(ctx) {
    const { state } = ctx;
    const group = new THREE.Group();
    group.name = 'friction';

    const board = buildBoard({ surface: state.ops.surface });
    board.position.set(BOARD_X, 0, 0);
    group.add(board);

    const block = buildBlock({ face: state.ops.face });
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

    // ── 弹簧测力计：挂钩挂在木块挂钩上，筒身水平指向拉环 ──
    // 模型原点在挂钩挂点、筒身沿 −Y；绕 Z 转 +90° 后筒身沿 +X，刻度板仍朝 +Z（正对观察者）。
    // 测力计不挂在木块下面：木块整组是一个拖拽热点，挂在下面的话点筒身会被当成点木块。
    const scale = buildSpringScale();
    scale.rotation.z = Math.PI / 2;
    group.add(scale);

    // 看不见的命中代理：把小的可操作部位放大（网格本身保持 visible，材质的 visible = false）
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const proxy = (geo, parent) => {
      const m = new THREE.Mesh(geo, hitMat);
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
    const ringFront = proxy(new THREE.CircleGeometry(1.4, 20), ringHits);
    const ringBack = proxy(new THREE.CircleGeometry(1.4, 20), ringHits);
    ringBack.rotation.y = Math.PI;
    ring.add(ringHits);

    // ── 木块：拖动沿木板移动（抓取相对），单击换放法，右键 / Shift+单击放回起点 ──
    const grab = { x: 0, hand: 0 };
    ctx.hotspot({
      object: block, kind: 'drag', plane: 'xz', label: '木块（拖动：沿木板移动；单击：平放 / 侧放；右键或 Shift+单击：放回起点）',
      onDrag(s, { delta, first }) {
        if (first) grab.x = s.dyn.x;
        sim.place(s, grab.x + delta.x / 100);       // 内核用米；拉环跟着退到 12 cm 处
      },
      onClick(s, ev) {
        if (ev.button === 2 || ev.shiftKey) sim.place(s, sim.X0);
        else s.ops.face = s.ops.face === 'flat' ? 'side' : 'flat';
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

    // ── 拉环：拖动 = 移动手的位置 ──
    // 热点挂在拉环本体上（不只是圆片）：圆片在拉环的平面里，钢丝的前表面比它离相机更近，只挂圆片的话按在钢丝上反而拖不动
    ctx.hotspot({
      object: ring, kind: 'drag', plane: 'xz', priority: 3, label: '测力计拉环（左右拖动：移动手的位置）',
      onDrag(s, { delta, first }) {
        if (first) grab.hand = s.ops.hand;
        s.ops.hand = grab.hand + delta.x;           // ops 里的长度用厘米
        if (ctx.running && !ctx.running()) snapHand(s);   // 暂停时动力学不走：手直接跟到目标，模型才跟手
      },
    });
    // 筒身只挡点击、不做事：拾取只看热点对象，没有这一条时点到筒身会穿透到后面的木板，把接触面换掉
    ctx.hotspot({ object: scale, kind: 'click', priority: 1, label: '弹簧测力计（读数；拖着拉环移动手）' });

    // ── 木板 / 铺垫：单击换一种接触面 ──
    ctx.hotspot({
      object: board, kind: 'click', label: '木板 / 铺垫（单击：换一种接触面）',
      onClick(s) { s.ops.surface = SURFACES[(SURFACES.indexOf(s.ops.surface) + 1) % SURFACES.length]; },
    });

    let annotations = true;

    function sync(s) {
      if (s.ops.surface !== board.userData.surface) board.userData.setSurface(s.ops.surface);
      if (s.ops.face !== block.userData.face) block.userData.setFace(s.ops.face);
      const top = board.userData.top;               // 板面高度（含铺垫）
      const hook = block.userData.hookLocal;        // 挂钩挂点（木块局部）
      const hookX = s.dyn.x * 100 + BOARD_X;        // dyn.x 是木块挂钩的位置（m），不是木块中心
      block.position.set(hookX - hook.x, top, 0);
      const flat = s.ops.face === 'flat';
      weights.visible = s.ops.n > 0;
      for (let i = 0; i < items.length; i++) {
        const w = items[i];
        w.visible = i < s.ops.n;
        if (!w.visible) continue;
        const layer = flat ? i >> 1 : i;
        w.position.set(WEIGHT_X, block.userData.topY + WEIGHT.r * (1 + 2 * layer), flat ? WEIGHT_Z[i & 1] : 0);
      }
      scale.position.set(hookX, top + hook.y, 0);
      // 伸长量始终用内核的 dyn.F：暂停时它停在暂停那一刻（暂停中拖拉环由 snapHand 更新手的位置与 F）
      scale.userData.setExtension(s.dyn.F);         // 1 N/cm：拉环在挂钩前方 12 + F 厘米
    }

    function labels(s) {
      if (!annotations) return [];
      const r = Object.fromEntries(ctx.readouts().map((x) => [x.key, x]));
      const top = board.userData.top;
      const hook = block.userData.hookLocal;
      const hookX = s.dyn.x * 100 + BOARD_X;
      const blockX = hookX - hook.x;
      const stack = (s.ops.face === 'flat' ? Math.ceil(s.ops.n / 2) : s.ops.n) * 2 * WEIGHT.r;   // 钩码叠起来的高度
      return [
        { id: 'F', text: `F = ${r.F.value.toFixed(1)} ${r.F.unit}`, position: new THREE.Vector3(hookX + F_LABEL.x, top + hook.y + F_LABEL.y, 0) },
        { id: 'N', text: `N = ${r.N.value.toFixed(2)} ${r.N.unit}`, position: new THREE.Vector3(blockX, top + block.userData.topY + stack + 1.6, 0) },
        // 速度浮标放在木板前沿外的桌面上方：板面和木块上已经没有不压器材的地方
        { id: 'v', text: `v = ${r.v.value.toFixed(1)} ${r.v.unit}`, position: new THREE.Vector3(blockX, 0.4, 8) },
      ];
    }

    sync(state);
    return { group, sync, labels, setAnnotations(on) { annotations = !!on; } };
  },
};
