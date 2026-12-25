// 舞台：渲染器、相机、轨道控制、环境光照、后期（辉光）
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const BG_COLOR = 0x0b0c0e;
const MAX_PIXELS = 2.6e6;      // 渲染像素上限：后期管线的 HDR 目标 + 辉光的各级缓冲都按它分配，超出就降低像素比

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{pixelRatio?:number, post?:boolean}} o
 */
export function createStage(canvas, { pixelRatio = Math.min(window.devicePixelRatio || 1, 2), post = true } = {}) {
  // 走后期管线时画布自己的多重采样是白费的（合成器的渲染目标自带 4× MSAA），只在不后期时开
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !post, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_COLOR);
  scene.fog = new THREE.Fog(BG_COLOR, 230, 480);

  // 基于房间环境的图像照明（给金属、塑料提供真实反射）
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.03).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  room.dispose?.();

  const camera = new THREE.PerspectiveCamera(30, 1, 1, 1200);
  camera.position.set(0, 70, 96);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.target.set(0, 0, 3);
  controls.minDistance = 14;
  controls.maxDistance = 260;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  controls.rotateSpeed = 0.65;
  controls.zoomSpeed = 0.9;
  controls.panSpeed = 0.8;
  controls.screenSpacePanning = false;

  // 后期：HDR 渲染 → 辉光 → 色调映射输出
  // 阈值取 2.5：普通受光表面不会泛光，只有自发光（灯泡、LED，强度远大于 1）和金属强高光才泛光
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.38, 0.55, 2.5);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const stage = {
    renderer, scene, camera, controls, composer, bloom,
    usePost: post,
    basePixelRatio: pixelRatio,     // 构造时的像素比；setSize 按像素上限在它之下浮动
    width: 1, height: 1,

    setSize(w, h) {
      stage.width = w;
      stage.height = h;
      const pr = Math.min(stage.basePixelRatio, Math.sqrt(MAX_PIXELS / (w * h)));
      renderer.setPixelRatio(pr);
      composer.setPixelRatio(pr);
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },

    render() {
      controls.update();
      if (stage.usePost) composer.render();
      else renderer.render(scene, camera);
    },

    /**
     * 把一个对象单独渲染成透明底缩略图（元件箱图标用）
     * @returns {string} data URL
     */
    thumbnail(object, { w = 240, h = 190, az = 34, el = 26, fov = 26 } = {}) {
      const sc = new THREE.Scene();
      sc.environment = scene.environment;
      sc.environmentIntensity = 0.85;
      const key = new THREE.DirectionalLight(0xfff2e0, 2.6);
      key.position.set(-4, 7, 5);
      sc.add(key);
      sc.add(object);
      const box = new THREE.Box3().setFromObject(object);
      const c = box.getCenter(new THREE.Vector3());
      const r = box.getSize(new THREE.Vector3()).length() / 2;
      const cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 500);
      const dist = (r / Math.sin((fov * Math.PI) / 360)) * 0.92;
      const a = (az * Math.PI) / 180;
      const e = (el * Math.PI) / 180;
      cam.position.set(c.x + dist * Math.cos(e) * Math.sin(a), c.y + dist * Math.sin(e), c.z + dist * Math.cos(e) * Math.cos(a));
      cam.lookAt(c);
      const prev = { w: stage.width, h: stage.height, pr: renderer.getPixelRatio(), clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
      renderer.setPixelRatio(1);
      renderer.setSize(w * 2, h * 2, false);   // 2× 超采样：缩略图直接画到画布、不经过带 MSAA 的后期管线，放大一倍再由浏览器缩小显示，边缘不锯齿
      renderer.setClearColor(0x000000, 0);
      renderer.render(sc, cam);
      const url = renderer.domElement.toDataURL('image/png');
      sc.remove(object);
      renderer.setPixelRatio(prev.pr);
      renderer.setSize(prev.w, prev.h, false);
      renderer.setClearColor(prev.clear, prev.alpha);   // 透明底只用于这张缩略图：主画面的清屏色与不透明度要还原
      return url;
    },
  };
  return stage;
}
