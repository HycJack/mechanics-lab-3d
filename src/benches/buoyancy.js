// 验证阿基米德原理 —— 表现层：建模、热点、把内核状态同步到模型
// 规格：docs/superpowers/specs/2026-12-25-mechanics-lab-stage2-design.md 第 6 节
import * as THREE from 'three';
import * as sim from '../sim/buoyancy.js';
import { buildRetortStand, RETORT } from '../apparatus/retort-stand.js';
import { buildOverflowCan, CAN, liquidMaterial } from '../apparatus/overflow-can.js';
import { buildBucket, BUCKET } from '../apparatus/bucket.js';
import { buildCylinder, CYLINDER } from '../apparatus/cylinder.js';
import { buildSpringScale } from '../apparatus/spring-scale.js';
import { mesh, latheGeometry, cylGeometry } from '../core/kit.js';
import { M, own } from '../core/materials.js';
import { labelTexture } from '../core/textures.js';

const STAND = { x: -5, z: -1.15 };                 // 铁架台底座中心：横杆在立柱前方 1.15 cm，这样横杆、溢水杯、小桶都落在 z = 0 的竖直面里
const THREAD = 6;                                   // 细线长度（cm）
const SCALE_LEN = 12;                               // 测力计原长：挂钩挂点到拉环圆心（cm）
const SPOUT_OFFSET = 1.5;                           // 小桶中心在杯嘴出水点之外 1.5 cm：水流从提梁旁边落进桶里
const SURFACE = RETORT.baseTop + CAN.spoutY;        // 满杯液面的世界高度（cm）：溢水杯坐在底座顶面上
const CAN_TOP = RETORT.baseTop + CAN.height;        // 杯口高度
const CYLINDER_POS = [14, 0, 0];                    // 量筒：底座右侧的桌面上
const STREAM_TIME = 0.6;                            // 最后一次溢水后水流还显示多久（s）
const DUMP_DRAG = 3;                                // 把小桶拖开多远算"倒掉"（cm）：触屏没有右键，这是倒掉小桶的触摸路径
// 三件器皿各占一条 renderOrder 带，器皿内部仍是器材自己的 0–3（玻璃背面 → 液体 → 玻璃正面 → 刻度）。
// 玻璃和液体都不写深度，画得晚的盖在上面：按"溢水杯 → 小桶 → 量筒"的顺序画，恰好是默认视角与右前方斜视时由远到近的顺序
// （三件器皿在默认视角里互不重叠；相机绕到左前方时这个固定顺序不会重排，差别只在重叠处谁盖谁）。
const BAND = { can: 0, bucket: 4, cylinder: 8 };
const STREAM_ORDER = BAND.bucket + 2.5;             // 水流落在桶里：画在桶的液体之后、玻璃正面之前
const LABEL = { G: { x: 5.2, y: 3 }, Fp: { x: 5.2, y: 5 }, Gd: { x: -5.4, y: 5 }, V: { x: 6.3 } };   // 浮标相对器材的偏移（cm）

/** 物块：带倒角的金属圆柱，侧面刻字 */
function buildBody({ r, h }, material, text, ink) {
  const g = new THREE.Group();
  const c = 0.12;
  g.add(mesh(latheGeometry([[0.0001, 0], [r - c, 0], [r, c], [r, h - c], [r - c, h], [0.0001, h]], 56), material, { name: 'body' }));
  const tex = labelTexture({ lines: [{ text, size: 110, weight: 700 }], w: 256, h: 160, bg: null, fg: ink });
  const mat = own(new THREE.MeshStandardMaterial({ map: tex, transparent: true, metalness: 0.3, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const band = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.006, r + 0.006, Math.min(1.3, h * 0.4), 24, 1, true, -0.6, 1.2), mat);
  band.position.y = h / 2;
  band.name = 'label';
  g.add(band);
  return g;
}

export default {
  id: 'buoyancy',
  name: '验证阿基米德原理',
  grade: '初中',
  goal: '浸在液体中的物体受到的浮力，与它排开的液体所受的重力有什么关系？',
  apparatus: ['铁架台', '弹簧测力计', '溢水杯', '小桶', '量筒', '物块（铝圆柱 / 铁圆柱）', '液体（水 / 盐水 / 酒精）'],
  steps: [
    '溢水杯装满液体；把物块提到液面上方，读出物重 G。',
    '把物块慢慢浸入液体一半深，小桶接住溢出的液体。',
    '把小桶挂到测力计 B 下，读出排开液体的重力 G排。',
    '单击小桶，把液体倒入量筒，读出体积 V，点「记录」。',
    '单击量筒倒掉里面的液体；把物块提出液面、等溢水杯补满，改变浸入深度（浸没、只浸四分之一），重复第 2–4 步；再换一种液体或物块做一组。',
    '打开「数据」作图，关闭后点右侧的「得出结论」。',
  ],
  camera: { pos: [0, 36, 112], target: [0, 22, 0] },
  fitWidth: 84,                                   // 默认视角必须完整看到的宽度（cm）：底座左沿到量筒右侧的 V 浮标
  sim,
  controlHint: '升降物块：上下拖动测力计 A 或物块。称重、倒入量筒：单击小桶。倒掉小桶里的液体：右键、Shift+单击，或把小桶拖开。倒掉量筒里的液体：单击量筒。',
  controls: [
    { path: 'params.g', label: 'g', kind: 'select', options: [10, 9.8], unit: 'N/kg' },
    { path: 'ops.liquid', label: '液体', kind: 'choice', options: Object.keys(sim.LIQUIDS), labels: Object.values(sim.LIQUIDS).map((l) => l.label) },
    { path: 'ops.object', label: '物块', kind: 'choice', options: Object.keys(sim.OBJECTS), labels: Object.values(sim.OBJECTS).map((o) => o.label) },
  ],
  table: {
    columns: [
      { key: 'G', label: 'G', unit: 'N', digits: 1 },
      { key: 'Fp', label: 'F′', unit: 'N', digits: 1 },
      { key: 'Fb', label: 'F浮', unit: 'N', digits: 2 },
      { key: 'Gd', label: 'G排', unit: 'N', digits: 1 },
      { key: 'V', label: 'V', unit: 'mL', digits: 0 },
      { key: 'liquidLabel', label: '液体' },
      { key: 'status', label: '状态' },
    ],
    capture: (s, noise) => sim.capture(s, noise),
  },
  charts: [
    { title: 'F浮 – G排', x: 'Gd', y: 'Fb', fit: 'origin', xLabel: 'G排 / N', yLabel: 'F浮 / N', note: '只画可记录的组', filter: (r) => r.status === '可记录' },
  ],
  conclude: (rows) => sim.conclude(rows),

  /** 现在不能记录的原因；null 表示可以记录 */
  recordGate(state) {
    return sim.recordGate(state);
  },

  /** 存档恢复后整理位置相关的 ops（规格 §6.3）：物块回到空气中、小桶和量筒倒空、测量作废；液体与物块的选择保留 */
  restore(state) {
    const { liquid, object } = state.ops ?? {};
    sim.reset(state);                             // 内核的 reset 把 ops 整个换成默认值，液体与物块也会回到水 / 铝圆柱
    state.ops.liquid = liquid;                    // 所以把这两项选择放回去（非法取值由随后的 sanitize 归一）
    state.ops.object = object;
  },

  build(ctx) {
    const { state } = ctx;
    const group = new THREE.Group();
    group.name = 'buoyancy';

    // ── 铁架台：溢水杯坐在底座上、杯轴在横杆 A 的挂点正下方；小桶在杯嘴下方；量筒在底座右侧 ──
    const retort = buildRetortStand();
    retort.position.set(STAND.x, 0, STAND.z);
    const armA = retort.userData.armPoint(0);       // 横杆 A 的挂点：x、z 不变，高度每帧由 setArmHeight 改
    const armB = retort.userData.armPoint(1);       // 横杆 B 的挂点：不动
    const can = buildOverflowCan();
    can.position.set(armA.x, RETORT.baseTop, armA.z);
    const spout = can.userData.spout;               // 杯嘴出水点（世界坐标）
    const bucket = buildBucket();
    const cylinder = buildCylinder();
    cylinder.position.set(...CYLINDER_POS);
    for (const [vessel, base] of [[can, BAND.can], [bucket, BAND.bucket], [cylinder, BAND.cylinder]]) {
      vessel.traverse((o) => { if (o.isMesh) o.renderOrder += base; });
    }
    // 溢水杯的刻度印在正面正中，正好挡在杯里的物块前面：把这片贴图往左转 30°（只转贴图，杯体与杯嘴不动）
    can.getObjectByName('scale').rotation.y = -0.52;
    group.add(retort, can, bucket, cylinder);

    // ── 两支测力计：拉环套在横杆末端的细段上，挂钩朝下 ──
    const scaleA = buildSpringScale();
    const scaleB = buildSpringScale();
    scaleA.name = 'spring-scale-a';
    scaleB.name = 'spring-scale-b';
    for (const s of [scaleA, scaleB]) {
      s.rotation.z = Math.PI;                       // 筒身朝上、挂钩朝下
      s.userData.ring.rotation.y = Math.PI / 2;     // 环面垂直于横杆（横杆沿 x），拉环才套得上
    }
    group.add(scaleA, scaleB);

    // ── 物块：原点在底面中心；顶面上是 6 cm 细线（细线顶端在测力计 A 的挂钩上）和一个小挂环 ──
    const object = new THREE.Group();
    object.name = 'object';
    const hang = new THREE.Group();
    hang.name = 'hang';
    const bodies = {
      al: buildBody(sim.OBJECTS.al, M.aluminum(), '铝', '#4b4e53'),
      fe: buildBody(sim.OBJECTS.fe, own(new THREE.MeshStandardMaterial({ color: 0x6c7076, metalness: 1, roughness: 0.52 })), '铁', '#16171a'),
    };
    bodies.al.name = 'object-al';
    bodies.fe.name = 'object-fe';
    const thread = mesh(cylGeometry(0.035, THREAD, 8), own(new THREE.MeshStandardMaterial({ color: 0xe6dfcc, roughness: 0.9 })), { name: 'thread' });
    const eye = new THREE.Group();
    eye.add(mesh(cylGeometry(0.08, 0.24, 12), M.steel(), { name: 'eye-stem' }));
    eye.add(mesh(new THREE.TorusGeometry(0.2, 0.06, 10, 28), M.steel(), { pos: [0, 0.42, 0], name: 'eye-ring' }));
    hang.add(thread, eye);
    // 看不见的命中代理：把细线包起来，触屏上按在细线上也能拖
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const threadHit = new THREE.Mesh(new THREE.BoxGeometry(1.6, THREAD, 1.6).translate(0, THREAD / 2, 0), hitMat);
    threadHit.name = 'thread-hit';
    threadHit.castShadow = threadHit.receiveShadow = false;
    hang.add(threadHit);
    object.add(bodies.al, bodies.fe, hang);
    group.add(object);

    // ── 溢水的水流：从出水点竖直落进小桶（单位高度的细圆柱，按长度缩放）──
    const streamGeo = new THREE.CylinderGeometry(0.11, 0.11, 1, 12);
    streamGeo.translate(0, 0.5, 0);
    const stream = new THREE.Mesh(streamGeo, liquidMaterial(state.ops.liquid));
    stream.name = 'stream';
    stream.renderOrder = STREAM_ORDER;
    stream.castShadow = stream.receiveShadow = false;
    stream.visible = false;
    group.add(stream);

    // ── 热点 ──
    // 物块 / 测力计 A：上下拖动 = 改变浸入深度（抓取相对：按下时记下深度，之后按位移改）
    const grab = { depth: 0 };
    const dragDepth = (s, { delta, first }) => {
      if (first) grab.depth = s.ops.depth;
      s.ops.depth = grab.depth - delta.y;           // 向下拖 = 浸入更深；夹回 [0, 6] 由内核的 sanitize 负责
    };
    ctx.hotspot({ object, kind: 'drag', plane: 'xy', label: '物块（上下拖动：浸入 / 提出液面）', onDrag: dragDepth });
    ctx.hotspot({ object: scaleA, kind: 'drag', plane: 'xy', label: '测力计 A（上下拖动：升降物块）', onDrag: dragDepth });

    // 小桶：单击 = 挂到测力计 B 下 / 挂着时倒入量筒；右键、Shift+单击或拖开 = 倒掉桶里的液体。
    // 桶是空的且没挂着时不触发：刚倒入量筒的一行还在记录途中，右键不该把它作废
    const dump = (s) => { if (s.ops.bucketVol > 0 || s.ops.hung) sim.emptyBucket(s); };
    ctx.hotspot({
      object: bucket, kind: 'drag', plane: 'view',
      label: '小桶（单击：挂到测力计 B 下称重；再单击：把液体倒入量筒；右键、Shift+单击或拖开：倒掉桶里的液体）',
      onClick(s, ev) {
        if (ev.button === 2 || ev.shiftKey) dump(s);
        else if (s.ops.hung) sim.pour(s);
        else sim.toggleHung(s);
      },
      onDrag(s, { delta }) { if (Math.hypot(delta.x, delta.y, delta.z) > DUMP_DRAG) dump(s); },
    });

    // 量筒：单击 = 倒掉里面的液体
    ctx.hotspot({ object: cylinder, kind: 'click', label: '量筒（单击：倒掉里面的液体）', onClick(s) { sim.emptyCylinder(s); } });
    // 测力计 B 只给悬停提示，不做事
    ctx.hotspot({ object: scaleB, kind: 'click', label: '测力计 B（读数：排开液体的重力）' });

    let annotations = true;
    const cells = () => Object.fromEntries(ctx.readouts().map((x) => [x.key, x]));
    /**
     * 面板的读数误差开关。契约的 ctx 里没有它（只有 state / scene / hotspot / readouts / running），
     * 而测力计的指针要和面板读数一致，所以从面板读数反推：runtime.readouts() 就是 sim.readouts(state, noise)，
     * 逐格与两种开关下的结果比较，全等的那一种就是当前开关。两种都全等（这个状态下读数与开关无关）时返回 null。
     */
    const noiseFlag = (s) => {
      const live = ctx.readouts();
      const same = (flag) => {
        const list = sim.readouts(s, flag);
        return list.length === live.length && list.every((c, i) => c.value === live[i].value && c.text === live[i].text);
      };
      const on = same(true), off = same(false);
      return on === off ? null : on;
    };
    const at = { top: 0, hookA: 0, hookB: 0 };       // 同步时记下的位置，浮标用
    let lastBucketVol = state.ops.bucketVol;
    let streamLeft = 0;

    function sync(s, dt = 0) {
      const o = s.ops;
      const obj = sim.OBJECTS[o.object];
      const r = cells();
      // 液体：溢水杯始终装满到杯嘴（物块提出液面后补满；浸入时多出来的从杯嘴溢出）
      if (can.userData.liquid !== o.liquid) {
        for (const v of [can, bucket, cylinder]) v.userData.setLiquid(o.liquid);
        stream.material = liquidMaterial(o.liquid);
      }
      can.userData.surfaceY = CAN.spoutY;
      // 物块与测力计 A：物块底部在液面下 depth，细线 6 cm 不变；横杆 A 跟着下放，拉环正好挂在挂点上
      const extA = r.Fp.value;                       // 面板的 F′ 就是 scaleA(state, noise)（空气中是记下的物重）
      const bottom = SURFACE - o.depth;
      const hookA = bottom + obj.h + THREAD;
      object.position.set(armA.x, bottom, armA.z);
      bodies.al.visible = o.object === 'al';
      bodies.fe.visible = o.object === 'fe';
      hang.position.y = obj.h;
      retort.userData.setArmHeight(0, hookA + SCALE_LEN + extA);
      scaleA.position.set(armA.x, hookA, armA.z);
      scaleA.userData.setExtension(extA);            // 1 N/cm
      // 测力计 B 与小桶：没挂时指针在 0；挂着时按当前开关取读数（开关反推不出来时用已称得的 G排，再不行按默认的"打开"）
      const flag = noiseFlag(s);
      const extB = !o.hung ? 0 : flag !== null ? sim.scaleB(s, flag) : r.Gd.text ? sim.scaleB(s, true) : r.Gd.value;
      scaleB.position.set(armB.x, armB.y - SCALE_LEN - extB, armB.z);
      scaleB.userData.setExtension(extB);
      if (o.hung) bucket.position.set(armB.x, scaleB.position.y - BUCKET.handleTopY, armB.z);   // 提梁顶上的挂环挂在测力计 B 的挂钩上
      else bucket.position.set(spout.x + SPOUT_OFFSET, RETORT.baseTop, spout.z);                 // 坐在底座上、杯嘴出水点之外 1.5 cm
      bucket.userData.setVolume(o.bucketVol);
      cylinder.userData.setVolume(o.cylVol);
      // 溢水的水流：桶在杯嘴下方且桶里的液体比上一帧多了，就显示一小会儿
      if (!o.hung && o.bucketVol > lastBucketVol + 1e-9) streamLeft = STREAM_TIME;
      lastBucketVol = o.bucketVol;
      streamLeft = Math.max(0, streamLeft - dt);
      const surfaceY = bucket.position.y + BUCKET.floor + bucket.userData.level;
      stream.visible = streamLeft > 0 && !o.hung;
      stream.position.set(spout.x, surfaceY, spout.z);
      stream.scale.y = Math.max(0.01, spout.y - surfaceY);
      at.top = bottom + obj.h;
      at.hookA = hookA;
      at.hookB = scaleB.position.y;
    }

    function labels() {
      if (!annotations) return [];
      const r = cells();
      return [
        { id: 'G', text: r.G.text ? 'G = —' : `G = ${r.G.value.toFixed(1)} N`, position: new THREE.Vector3(armA.x + LABEL.G.x, Math.max(at.top + LABEL.G.y, CAN_TOP + 2.5), 0) },
        { id: 'Fp', text: `F′ = ${r.Fp.value.toFixed(1)} N`, position: new THREE.Vector3(armA.x + LABEL.Fp.x, at.hookA + LABEL.Fp.y, 0) },
        { id: 'Gd', text: r.Gd.text ? 'G排 = —' : `G排 = ${r.Gd.value.toFixed(1)} N`, position: new THREE.Vector3(armB.x + LABEL.Gd.x, at.hookB + LABEL.Gd.y, 0) },
        { id: 'V', text: r.V.text ? 'V = —' : `V = ${r.V.value.toFixed(0)} mL`, position: new THREE.Vector3(CYLINDER_POS[0] + LABEL.V.x, Math.max(3, CYLINDER.footH + CYLINDER.floor + cylinder.userData.level), 0) },
      ];
    }

    sync(state);
    return { group, sync, labels, setAnnotations(on) { annotations = !!on; } };
  },
};
