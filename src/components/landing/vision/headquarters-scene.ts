import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

/*
 * The owner's 3D model of the AhiBizz headquarters ("Sjedište · 3D", his artifact of 2026-12-02),
 * ported as it was: the sky dome, the lights, the bloom, the tuned materials, the camera views,
 * day, dusk and night, and the people walking. Nothing here touches the page beyond the element
 * it is given; dispose() gives back everything it made. The colours are the scene's own light and
 * sky, not interface colours, so they stay literal here.
 *
 * Only HeadquartersViewer imports this module, and only through next/dynamic, so three.js and
 * the model load when the picture comes near the screen.
 *
 * The scene stands inside the page: the mouse wheel scrolls the page unless Ctrl or Cmd is held,
 * and a finger moving up or down scrolls the page too (touch-action: pan-y); a sideways drag turns
 * the building. Over the whole screen (setFullscreen) the wheel and the fingers zoom freely.
 */

export type TimeOfDay = "dan" | "sumrak" | "noc";
export type ViewName = "ugao" | "ulaz" | "kafeterija" | "ptica";
/** What the camera does: the drive of the video, one of the views, or what the visitor chose. */
export type CameraMode = "tour" | ViewName | null;

export const timesOfDay: readonly TimeOfDay[] = ["dan", "sumrak", "noc"];
export const viewNames: readonly ViewName[] = ["ugao", "ulaz", "kafeterija", "ptica"];

export type SceneOptions = {
  modelUrl: string;
  /** The folder of draco_decoder.wasm and draco_wasm_wrapper.js, with a trailing slash. */
  decoderPath: string;
  timeOfDay: TimeOfDay;
  /** Under prefers-reduced-motion the drive does not run and nobody walks. */
  reducedMotion: boolean;
  /** "tour" starts the drive; a view name starts still at that view. */
  start: "tour" | ViewName;
  /** The model's size when the server does not say it, for the loading bar. */
  expectedBytes?: number;
  onProgress?: (loaded: number, total: number) => void;
  onModeChange?: (mode: CameraMode) => void;
  /** Kept for a still picture of the canvas (the poster). */
  preserveDrawingBuffer?: boolean;
  maxPixelRatio?: number;
};

export type HeadquartersScene = {
  /** Settles when the model is in the scene; rejects when it could not be loaded. */
  ready: Promise<void>;
  canvas: HTMLCanvasElement;
  setTime: (key: TimeOfDay) => void;
  goView: (name: ViewName, instant?: boolean) => void;
  startTour: () => void;
  /** Moves the walkers on by this many seconds, for a still picture. */
  advanceWalkers: (seconds: number) => void;
  renderOnce: () => void;
  /** Stops drawing while the picture is off the screen or the tab is hidden. */
  setPaused: (paused: boolean) => void;
  /** Over the whole screen the wheel and the fingers zoom without Ctrl or Cmd. */
  setFullscreen: (on: boolean) => void;
  dispose: () => void;
};

type Tween = {
  t: number;
  p0: THREE.Vector3;
  t0: THREE.Vector3;
  f0: number;
  p1: THREE.Vector3;
  t1: THREE.Vector3;
  f1: number;
  d: number;
  thenTour?: boolean;
};

type TimeSetting = {
  top: string;
  mid: string;
  glow: string;
  stars: number;
  fog: [string, number, number];
  hemi: [string, string, number];
  sun: [string, number, [number, number, number]];
  fill: number;
  exp: number;
  env: number;
  bloom: [number, number];
  win: number;
  inL: number;
  street: number;
  plaza: number;
  brand: number;
  lamp: number;
  panel: number;
  screen: number;
};

const TIMES: Record<TimeOfDay, TimeSetting> = {
  dan: {
    top: "#3d7cc9",
    mid: "#b7cfe4",
    glow: "#5c5446",
    stars: 0,
    fog: ["#b2c3d2", 170, 700],
    hemi: ["#d4e6ff", "#57584a", 0.95],
    sun: ["#fff2dc", 3.8, [60, 95, 70]],
    fill: 0.45,
    exp: 1.0,
    env: 1.0,
    bloom: [0.05, 1.0],
    win: 0,
    inL: 0.2,
    street: 0,
    plaza: 0,
    brand: 0.35,
    lamp: 0,
    panel: 0.35,
    screen: 0.8,
  },
  sumrak: {
    top: "#0c1118",
    mid: "#2a2e33",
    glow: "#c86a1e",
    stars: 0,
    fog: ["#1a1d21", 120, 420],
    hemi: ["#6b7f99", "#15181b", 0.55],
    sun: ["#ffb27a", 0.9, [-80, 18, -30]],
    fill: 0.25,
    exp: 1.35,
    env: 0.55,
    bloom: [0.32, 0.96],
    win: 1,
    inL: 1,
    street: 1,
    plaza: 1,
    brand: 1,
    lamp: 1,
    panel: 1,
    screen: 1,
  },
  noc: {
    top: "#02040a",
    mid: "#0a0e15",
    glow: "#121a2c",
    stars: 1,
    fog: ["#06080b", 90, 380],
    hemi: ["#2c3a5c", "#040506", 0.3],
    sun: ["#9fb6e0", 0.35, [50, 80, -40]],
    fill: 0.1,
    exp: 1.45,
    env: 0.3,
    bloom: [0.3, 0.94],
    win: 1.8,
    inL: 1.2,
    street: 1.3,
    plaza: 1.3,
    brand: 1.15,
    lamp: 1.2,
    panel: 1.15,
    screen: 1.1,
  },
};
const BASE = { inL: 16, street: 30, plaza: 10 };

const VIEWS: Record<
  ViewName,
  { p: [number, number, number]; t: [number, number, number]; fov: number }
> = {
  ugao: { p: [-24, 6.2, 26], t: [-7.5, 6.6, 8.5], fov: 40 },
  ulaz: { p: [21, 4.8, 33], t: [3, 6.2, 0], fov: 45 },
  kafeterija: { p: [13.2, 1.65, 6.2], t: [5.5, 1.3, -0.8], fov: 50 },
  ptica: { p: [-34, 38, 44], t: [3, 2, 0], fov: 42 },
};
const TOUR_S = 16;
const TOUR_TARGET = new THREE.Vector3(3, 6.2, 0);

// The video's camera path: pivot (3, 0, 0), angle -105° to 32°, height 4 to 13, radius 38 to 32.
function tourPose(u: number) {
  const e = u * u * (3 - 2 * u);
  const a = THREE.MathUtils.degToRad(-105 + 137 * e);
  const rr = 38 - 6 * e;
  const h = 4 + 9 * e;
  return new THREE.Vector3(3 + rr * Math.sin(a), h, rr * Math.cos(a));
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function emissiveGroup(name: string): "lamp" | "panel" | "screen" | "brand" {
  if (/^lamp/.test(name)) return "lamp";
  if (name === "panel") return "panel";
  if (name === "screen" || name === "bigScreen") return "screen";
  return "brand";
}

type Walker = {
  g: THREE.Group;
  lL: THREE.Group;
  lR: THREE.Group;
  aL: THREE.Group;
  aR: THREE.Group;
  path: WalkPath;
  d: number;
  dir: number;
  v: number;
  ph: number;
};
type WalkPath = { v: THREE.Vector3[]; L: number[]; len: number };

function makePath(points: [number, number, number][]): WalkPath {
  const v = points.map((p) => new THREE.Vector3(...p));
  const L = [0];
  let len = 0;
  v.forEach((point, i) => {
    if (i === 0) return;
    len += point.distanceTo(v[i - 1] as THREE.Vector3);
    L.push(len);
  });
  return { v, L, len };
}

function along(path: WalkPath, d: number) {
  const at = (i: number) => path.L[i] ?? 0;
  let i = 1;
  while (i < path.v.length - 1 && at(i) < d) i++;
  const a = path.v[i - 1] as THREE.Vector3;
  const b = path.v[i] as THREE.Vector3;
  const k = (d - at(i - 1)) / (at(i) - at(i - 1));
  return { p: a.clone().lerp(b, Math.min(1, Math.max(0, k))), dir: b.clone().sub(a).normalize() };
}

export function createHeadquartersScene(
  container: HTMLElement,
  options: SceneOptions,
): HeadquartersScene {
  const reduced = options.reducedMotion;
  // Phones and tablets get a lighter picture: fewer pixels and a smaller shadow map.
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  // The composer draws into its own buffers, so the canvas itself needs no antialiasing; the
  // smoothing comes from the composer's multisampled target below. Throws without WebGL.
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: "default",
    preserveDrawingBuffer: options.preserveDrawingBuffer ?? false,
  });
  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, options.maxPixelRatio ?? (coarse ? 1.25 : 1.75)),
  );
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.35;
  const canvas = renderer.domElement;
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.3, 900);
  camera.position.set(-30, 5, 26);

  // Dusk sky dome, the mood of the render.
  const skyUniforms = {
    top: { value: new THREE.Color("#0c1118") },
    mid: { value: new THREE.Color("#2a2e33") },
    glow: { value: new THREE.Color("#c86a1e") },
    stars: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader:
      "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: `varying vec3 vP; uniform vec3 top, mid, glow; uniform float stars;
      void main(){ float h = max(vP.y, 0.);
        vec3 c = mix(mid, top, smoothstep(.02, .45, h));
        float sun = pow(max(dot(normalize(vec2(vP.x, vP.z)), normalize(vec2(-1., -.35))), 0.), 3.);
        c += glow * (1. - smoothstep(0., .14, h)) * (.35 + .9 * sun);
        vec3 q = floor(vP * 260.); float st = fract(sin(dot(q, vec3(12.9, 78.2, 37.7))) * 43758.5);
        c += vec3(.85, .9, 1.) * stars * step(.9975, st) * smoothstep(.08, .3, h);
        if (vP.y < 0.) c = mid * .4;
        gl_FragColor = vec4(c, 1.); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), skyMat);
  scene.add(sky);
  const fog = new THREE.Fog("#1a1d21", 120, 420);
  scene.fog = fog;

  // Reflections from the sky.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(sky.clone());
  let envRT: THREE.WebGLRenderTarget | null = null;
  const rebuildEnv = () => {
    envRT?.dispose();
    envRT = pmrem.fromScene(envScene, 0.02);
    scene.environment = envRT.texture;
  };
  rebuildEnv();

  // Lights
  const hemi = new THREE.HemisphereLight("#6b7f99", "#15181b", 0.55);
  scene.add(hemi);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const sun = new THREE.DirectionalLight("#ffb27a", 0.9);
  sun.position.set(-80, 18, -30);
  scene.add(sun);
  sun.castShadow = true;
  const shadowSize = coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, {
    left: -45,
    right: 55,
    top: 45,
    bottom: -40,
    near: 1,
    far: 260,
  });
  sun.target.position.set(3, 0, 2);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight("#7fa0c8", 0.25);
  fill.position.set(40, 30, 60);
  scene.add(fill);
  // Warm light on each floor: the ceiling panels glow, these spill it onto floors and people.
  const inLights: THREE.PointLight[] = [];
  const streetLights: THREE.PointLight[] = [];
  for (const y of [3.1, 7.3, 11.5]) {
    for (const x of [-3, 5]) {
      const p = new THREE.PointLight("#ffdcb0", 16, 14, 1.7);
      p.position.set(x, y, 1);
      scene.add(p);
      inLights.push(p);
    }
  }
  for (const x of [-28, 15.5, 30, 44]) {
    const p = new THREE.PointLight("#ffd2a0", 30, 14, 1.8);
    p.position.set(x + 0.7, 4.6, 17.4);
    scene.add(p);
    streetLights.push(p);
  }
  const plaza = new THREE.PointLight("#7BE3B7", 10, 12, 2);
  plaza.position.set(3, 1.2, 12);
  scene.add(plaza);

  // Bloom, like the glare in the render.
  // Multisampled where WebGL 2 allows it (ignored elsewhere); resized with the composer.
  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }),
  );
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.4, 0.96);
  composer.addPass(bloom);
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  // Controls and the camera's views
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.target.copy(TOUR_TARGET);
  controls.minDistance = 2;
  controls.maxDistance = 140;
  controls.maxPolarAngle = Math.PI * 0.495;
  // The arrow keys move the picture once the canvas has the focus.
  controls.listenToKeyEvents(canvas as unknown as HTMLElement);

  // In the page the wheel belongs to the page: it zooms only with Ctrl or Cmd held. A finger
  // moving up or down scrolls the page; OrbitControls set touch-action: none, so it is put back.
  // These listeners run in the capture phase on the container, before OrbitControls' own.
  let freeZoom = false;
  let pointerType = "mouse";
  let touchPending = false;
  controls.enableZoom = false;
  canvas.style.touchAction = "pan-y";
  const onWheelCapture = (event: WheelEvent) => {
    controls.enableZoom = freeZoom || event.ctrlKey || event.metaKey;
  };
  let touchX = 0;
  let touchY = 0;
  const onPointerDownCapture = (event: PointerEvent) => {
    // A second finger on a waiting touch is a pinch: the drive stops (see onControlStart).
    if (touchPending && event.pointerType === "touch") {
      touchPending = false;
      stopCamera();
    }
    pointerType = event.pointerType;
    touchX = event.clientX;
    touchY = event.clientY;
    // Two fingers may pinch to zoom; the wheel rule above is for the mouse.
    controls.enableZoom = freeZoom || pointerType === "touch";
  };
  container.addEventListener("wheel", onWheelCapture, { capture: true, passive: true });
  container.addEventListener("pointerdown", onPointerDownCapture, { capture: true });

  function setFullscreen(on: boolean) {
    freeZoom = on;
    controls.enableZoom = on;
    canvas.style.touchAction = on ? "none" : "pan-y";
  }

  let mode: "tour" | "view" | "free" = "tour";
  let tourT = 0;
  let tween: Tween | null = null;
  const report = (m: CameraMode) => options.onModeChange?.(m);

  function goView(name: ViewName, instant = false) {
    const v = VIEWS[name];
    mode = "view";
    report(name);
    tween = {
      t: 0,
      p0: camera.position.clone(),
      t0: controls.target.clone(),
      f0: camera.fov,
      p1: new THREE.Vector3(...v.p),
      t1: new THREE.Vector3(...v.t),
      f1: v.fov,
      d: instant || reduced ? 0.01 : 1.6,
    };
    if (instant) {
      camera.position.copy(tween.p1);
      controls.target.copy(tween.t1);
      camera.fov = tween.f1;
      camera.updateProjectionMatrix();
      tween = null;
      mode = "free";
    }
  }

  function startTour() {
    if (reduced) return;
    mode = "tour";
    report("tour");
    // Carry on from the closest point on the path.
    let best = 0;
    let bd = 1e9;
    for (let i = 0; i <= 60; i++) {
      const d = tourPose(i / 60).distanceTo(camera.position);
      if (d < bd) {
        bd = d;
        best = i / 60;
      }
    }
    tourT = best * TOUR_S;
    tween = {
      t: 0,
      p0: camera.position.clone(),
      t0: controls.target.clone(),
      f0: camera.fov,
      p1: tourPose(best),
      t1: TOUR_TARGET.clone(),
      f1: 45,
      d: 1.2,
      thenTour: true,
    };
  }

  // Turning the picture by hand leaves the drive and any chosen view, so no button stays lit.
  const stopCamera = () => {
    mode = "free";
    tween = null;
    report(null);
  };
  // A finger that only scrolls the page past the picture must not stop the drive. The browser
  // sends a few moves before it takes a vertical swipe for the page (and cancels the pointer),
  // so for touch the drive stops only once the finger has clearly moved sideways.
  const onControlStart = () => {
    if (pointerType === "touch" && !freeZoom) touchPending = true;
    else stopCamera();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!touchPending) return;
    const dx = Math.abs(event.clientX - touchX);
    const dy = Math.abs(event.clientY - touchY);
    if (dx < 10 || dx <= dy) return;
    touchPending = false;
    stopCamera();
  };
  const onPointerEnd = () => {
    touchPending = false;
  };
  controls.addEventListener("start", onControlStart);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerEnd);
  canvas.addEventListener("pointercancel", onPointerEnd);
  // OrbitControls reports "start" only for the pointer, so the arrow keys stop the tour here.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key.startsWith("Arrow")) stopCamera();
  };
  canvas.addEventListener("keydown", onKeyDown);

  // Materials of the model
  const emissiveMats = new Set<THREE.Material>();
  const winU = { value: 1 };

  function cityWindows(m: THREE.Material) {
    // Lit windows on the city behind: the render's brick-pattern emission, as a shader tweak.
    m.onBeforeCompile = (s) => {
      s.uniforms.uWin = winU;
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vW;")
        .replace(
          "#include <worldpos_vertex>",
          "#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;",
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec3 vW;\nuniform float uWin;\nfloat h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }",
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          vec2 g = vec2((vW.x + vW.z) * .55, vW.y * .36);
          vec2 c = floor(g), f = fract(g);
          float win = step(.18, f.x) * step(f.x, .72) * step(.2, f.y) * step(f.y, .78) * step(1.2, vW.y);
          float on = step(.74, h21(c));
          totalEmissiveRadiance += vec3(1., .74, .45) * win * on * uWin * (.12 + .22 * h21(c + 7.));`,
        );
    };
  }

  function tuneMaterials(root: THREE.Object3D) {
    const glassLook = (m: THREE.Material, color: string, opacity: number) => {
      const g = new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.04,
        metalness: 0,
        transparent: true,
        opacity,
        envMapIntensity: 1.4,
        depthWrite: false,
        side: THREE.DoubleSide,
        specularIntensity: 1,
        ior: 1.45,
      });
      g.name = m.name;
      return g;
    };
    const cache = new Map<THREE.Material, THREE.Material>();
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.frustumCulled = true;
      o.castShadow = true;
      o.receiveShadow = true;
      const swap = (m: THREE.Material) => {
        const known = cache.get(m);
        if (known) return known;
        let n: THREE.Material = m;
        const nm = m.name || "";
        const std = m as THREE.MeshStandardMaterial;
        if (nm === "glass") n = glassLook(m, "#bfe0d6", 0.16);
        else if (nm === "glassInner") n = glassLook(m, "#ddf3ea", 0.12);
        else if (nm === "carGlass") {
          std.roughness = 0.05;
          std.metalness = 0.6;
        } else if (/^lamp/.test(nm)) std.emissiveIntensity = 6;
        else if (nm === "panel") std.emissiveIntensity = 1.7;
        else if (nm === "mint") std.emissiveIntensity = 3.2;
        else if (nm === "canopyGlow") std.emissiveIntensity = 1.6;
        else if (nm === "logoWhite") std.emissiveIntensity = 2.6;
        else if (nm === "logoMint") std.emissiveIntensity = 1.4;
        else if (nm === "signMint") std.emissiveIntensity = 1.2;
        else if (nm === "screen" || nm === "bigScreen") std.emissiveIntensity = 1.4;
        else if (nm === "asphalt") {
          std.roughness = 0.22;
          std.envMapIntensity = 1.6;
        } else if (/^(leaf|ivy|flower)$/.test(nm)) {
          m.side = THREE.DoubleSide;
          std.roughness = 0.75;
        } else if (/^city/.test(nm)) cityWindows(m);
        const ne = n as THREE.MeshStandardMaterial;
        if (ne.emissiveIntensity !== undefined) ne.userData.e0 = ne.emissiveIntensity;
        emissiveMats.add(n);
        cache.set(m, n);
        if (n !== m) m.dispose();
        return n;
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
      const first = Array.isArray(o.material) ? o.material[0] : o.material;
      if ((first?.name || "").startsWith("glass")) o.renderOrder = 2;
    });
  }

  // Day, dusk and night
  let current: TimeOfDay = options.timeOfDay;
  function setTime(key: TimeOfDay) {
    const T = TIMES[key];
    current = key;
    skyUniforms.top.value.set(T.top);
    skyUniforms.mid.value.set(T.mid);
    skyUniforms.glow.value.set(T.glow);
    skyUniforms.stars.value = T.stars;
    fog.color.set(T.fog[0]);
    fog.near = T.fog[1];
    fog.far = T.fog[2];
    hemi.color.set(T.hemi[0]);
    hemi.groundColor.set(T.hemi[1]);
    hemi.intensity = T.hemi[2];
    sun.color.set(T.sun[0]);
    sun.intensity = T.sun[1];
    sun.position.set(...T.sun[2]);
    fill.intensity = T.fill;
    renderer.toneMappingExposure = T.exp;
    (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = T.env;
    bloom.strength = T.bloom[0];
    bloom.threshold = T.bloom[1];
    winU.value = T.win;
    for (const l of inLights) l.intensity = BASE.inL * T.inL;
    for (const l of streetLights) l.intensity = BASE.street * T.street;
    plaza.intensity = BASE.plaza * T.plaza;
    for (const m of emissiveMats) {
      const s = m as THREE.MeshStandardMaterial;
      if (s.userData.e0 !== undefined && s.emissive?.getHex()) {
        s.emissiveIntensity = s.userData.e0 * T[emissiveGroup(s.name || "")];
      }
    }
    rebuildEnv();
    renderer.shadowMap.needsUpdate = true;
  }
  setTime(current);

  // People walking, apart from the model so they can move.
  const SKIN = ["#e8c1a0", "#d6a47c", "#b98160", "#8d5a3c", "#f0cfb4"];
  const HAIR = ["#1c1410", "#3b2a1e", "#5a4632", "#0f0f10", "#7a6a58"];
  const TOPS = [
    "#f2f2f0",
    "#2b3a55",
    "#8a9198",
    "#c9b79c",
    "#5a6b4e",
    "#7a2e3a",
    "#d8d2c8",
    "#3d4650",
    "#9fb8d0",
    "#1C2026",
  ];
  const BOTS = ["#1e2530", "#2e2e30", "#4b5563", "#6b5a48", "#1a1a1c"];
  const G = {
    leg: new THREE.BoxGeometry(0.15, 0.82, 0.17),
    torso: new THREE.BoxGeometry(0.42, 0.62, 0.24),
    arm: new THREE.BoxGeometry(0.1, 0.62, 0.12),
    hand: new THREE.BoxGeometry(0.09, 0.1, 0.1),
    head: new THREE.SphereGeometry(0.115, 16, 12),
    hair: new THREE.SphereGeometry(0.122, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    shoe: new THREE.BoxGeometry(0.15, 0.08, 0.27),
    bag: new THREE.BoxGeometry(0.08, 0.32, 0.36),
  };
  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string, roughness = 0.8) => {
    const key = `${color}/${roughness}`;
    let m = matCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness });
      matCache.set(key, m);
    }
    return m;
  };
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const pick = <T>(arr: readonly T[]) => arr[Math.floor(rnd() * arr.length)] as T;

  function person() {
    const g = new THREE.Group();
    const skin = mat(pick(SKIN), 0.55);
    const top = mat(pick(TOPS));
    const bot = mat(pick(BOTS));
    const shoe = mat("#121212", 0.5);
    g.scale.setScalar(0.93 + rnd() * 0.14);
    const limb = (
      geo: THREE.BufferGeometry,
      m: THREE.Material,
      x: number,
      y: number,
      len: number,
    ) => {
      const pv = new THREE.Group();
      pv.position.set(x, y, 0);
      const me = new THREE.Mesh(geo, m);
      me.position.y = -len / 2;
      pv.add(me);
      g.add(pv);
      return pv;
    };
    const lL = limb(G.leg, bot, -0.1, 0.86, 0.82);
    const lR = limb(G.leg, bot, 0.1, 0.86, 0.82);
    for (const l of [lL, lR]) {
      const sh = new THREE.Mesh(G.shoe, shoe);
      sh.position.set(0, -0.84, 0.04);
      l.add(sh);
    }
    const torso = new THREE.Mesh(G.torso, top);
    torso.position.y = 1.16;
    g.add(torso);
    const aL = limb(G.arm, top, -0.27, 1.44, 0.62);
    const aR = limb(G.arm, top, 0.27, 1.44, 0.62);
    for (const a of [aL, aR]) {
      const h = new THREE.Mesh(G.hand, skin);
      h.position.y = -0.66;
      a.add(h);
    }
    const head = new THREE.Mesh(G.head, skin);
    head.position.y = 1.62;
    g.add(head);
    const hair = new THREE.Mesh(G.hair, mat(pick(HAIR), 0.7));
    hair.position.y = 1.635;
    g.add(hair);
    if (rnd() < 0.35) {
      const b = new THREE.Mesh(G.bag, mat(pick(["#3a2d22", "#111", "#6b5a48"]), 0.6));
      b.position.set(0, -0.45, 0);
      aR.add(b);
    }
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    scene.add(g);
    return { g, lL, lR, aL, aR };
  }

  const PATHS = (
    [
      [
        [-45, 0.14, 17.25],
        [55, 0.14, 17.25],
      ],
      [
        [55, 0.14, 17.75],
        [-45, 0.14, 17.75],
      ],
      [
        [-45, 0.14, 27.4],
        [55, 0.14, 27.4],
      ],
      [
        [55, 0.14, 27.85],
        [-45, 0.14, 27.85],
      ],
      [
        [0.9, 0.04, 9.4],
        [0.9, 0.04, 16.6],
        [-6, 0.14, 17.3],
      ],
      [
        [-12, 0.04, 12.2],
        [-1.2, 0.04, 10.1],
      ],
      [
        [11, 0.14, 17.4],
        [9.6, 0.04, 12],
        [2.2, 0.04, 9.8],
      ],
    ] as [number, number, number][][]
  ).map(makePath);
  const PLAN: [number, number][] = [
    [0, 0],
    [0, 0.45],
    [1, 0.2],
    [1, 0.7],
    [2, 0.1],
    [2, 0.6],
    [3, 0.35],
    [3, 0.85],
    [4, 0],
    [4, 0.55],
    [5, 0.3],
    [6, 0.15],
    [6, 0.75],
  ];
  const walkers: Walker[] = PLAN.map(([pi, off]) => {
    const path = PATHS[pi] as WalkPath;
    return {
      ...person(),
      path,
      d: off * path.len,
      dir: 1,
      v: 1.15 + rnd() * 0.35,
      ph: rnd() * 6,
    };
  });
  function stepWalkers(dt: number) {
    for (const w of walkers) {
      w.d += w.v * dt * w.dir;
      if (w.d > w.path.len) {
        w.d = w.path.len;
        w.dir = -1;
      } else if (w.d < 0) {
        w.d = 0;
        w.dir = 1;
      }
      const { p, dir } = along(w.path, w.d);
      if (w.dir < 0) dir.negate();
      const sw = Math.sin(w.d * 3.1 * w.dir + w.ph);
      w.g.position.copy(p);
      w.g.position.y += Math.abs(Math.cos(w.d * 3.1 * w.dir + w.ph)) * 0.03;
      w.g.rotation.y = Math.atan2(dir.x, dir.z);
      w.lL.rotation.x = sw * 0.5;
      w.lR.rotation.x = -sw * 0.5;
      w.aL.rotation.x = -sw * 0.45;
      w.aR.rotation.x = sw * 0.35;
    }
  }
  stepWalkers(0);

  // Size follows the element the scene stands in.
  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    // A closing dialog has no size; the buffers keep the last one until it is gone.
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  // The model, streamed so the bar shows real progress.
  const abort = new AbortController();
  const draco = new DRACOLoader();
  draco.setDecoderPath(options.decoderPath);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  let disposed = false;

  async function loadModel() {
    const res = await fetch(options.modelUrl, { signal: abort.signal });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const total = Number(res.headers.get("content-length")) || options.expectedBytes || 0;
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      options.onProgress?.(got, Math.max(total, got));
    }
    const bytes = new Uint8Array(got);
    let at = 0;
    for (const part of parts) {
      bytes.set(part, at);
      at += part.length;
    }
    parts.length = 0;
    // A dialog closed during the download: do not start a decode nothing will wait for.
    if (disposed || abort.signal.aborted) throw new DOMException("Closed", "AbortError");
    const gltf = await loader.parseAsync(bytes.buffer, "");
    if (disposed) {
      disposeTree(gltf.scene);
      return;
    }
    tuneMaterials(gltf.scene);
    scene.add(gltf.scene);
    setTime(current);
  }

  if (options.start === "tour" && !reduced) {
    camera.position.copy(tourPose(0));
    report("tour");
  } else {
    goView(options.start === "tour" ? "ugao" : options.start, true);
  }

  const clock = new THREE.Clock();
  let frameId = 0;
  let paused = false;
  function frame() {
    if (disposed || paused) {
      frameId = 0;
      return;
    }
    const dt = Math.min(clock.getDelta(), 0.1);
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.d);
      const k = ease(tween.t);
      camera.position.lerpVectors(tween.p0, tween.p1, k);
      controls.target.lerpVectors(tween.t0, tween.t1, k);
      camera.fov = THREE.MathUtils.lerp(tween.f0, tween.f1, k);
      camera.updateProjectionMatrix();
      if (tween.t >= 1) {
        const then = tween.thenTour;
        tween = null;
        if (then) mode = "tour";
        else if (mode === "view") mode = "free";
      }
    } else if (mode === "tour" && !reduced) {
      tourT += dt;
      // Forth and back, like a looped video.
      const c = (tourT / TOUR_S) % 2;
      const u = c < 1 ? c : 2 - c;
      camera.position.copy(tourPose(u));
      controls.target.copy(TOUR_TARGET);
    }
    if (!reduced) stepWalkers(dt);
    controls.update();
    // Nothing is drawn while the element has no size (the bloom's buffers would be empty).
    if (container.clientWidth > 0 && container.clientHeight > 0) composer.render();
    frameId = requestAnimationFrame(frame);
  }
  frameId = requestAnimationFrame(frame);

  function setPaused(next: boolean) {
    if (next === paused || disposed) return;
    paused = next;
    if (paused) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    } else if (!frameId) {
      // The time away is not played back: the drive carries on where it stopped.
      clock.getDelta();
      frameId = requestAnimationFrame(frame);
    }
  }

  const ready = loadModel();

  function disposeTree(root: THREE.Object3D) {
    const materials = new Set<THREE.Material>();
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
      }
    });
    for (const m of materials) {
      for (const value of Object.values(m)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      m.dispose();
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    abort.abort();
    cancelAnimationFrame(frameId);
    observer.disconnect();
    controls.removeEventListener("start", onControlStart);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerEnd);
    canvas.removeEventListener("pointercancel", onPointerEnd);
    canvas.removeEventListener("keydown", onKeyDown);
    container.removeEventListener("wheel", onWheelCapture, { capture: true });
    container.removeEventListener("pointerdown", onPointerDownCapture, { capture: true });
    controls.dispose();
    disposeTree(scene);
    disposeTree(envScene);
    for (const g of Object.values(G)) g.dispose();
    for (const m of matCache.values()) m.dispose();
    for (const m of emissiveMats) m.dispose();
    envRT?.dispose();
    pmrem.dispose();
    renderPass.dispose();
    bloom.dispose();
    outputPass.dispose();
    composer.dispose();
    draco.dispose();
    for (const l of [sun, fill]) l.shadow.map?.dispose();
    renderer.renderLists.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }

  return {
    ready,
    canvas,
    setTime,
    goView,
    startTour,
    advanceWalkers: (seconds) => {
      for (let i = 0; i < seconds * 30; i++) stepWalkers(1 / 30);
    },
    renderOnce: () => {
      controls.update();
      composer.render();
    },
    setPaused,
    setFullscreen,
    dispose,
  };
}
