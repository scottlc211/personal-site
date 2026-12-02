/* ============================================================
   3D 卧室场景
   - Three.js WebGL 渲染房间、家具与昼夜光照
   - CSS3DRenderer 将 iframe(site.html)对齐到显示器屏幕
   - 「进入屏幕」:相机推进 → 全屏接管 iframe
   ============================================================ */
import * as THREE from "three";
import { CSS3DObject, CSS3DRenderer } from "three/addons/renderers/CSS3DRenderer.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createContactShade, createRoomSurfaces, createWindowView } from "./room-surfaces.js";

/* ---------- 常量 ---------- */
// 显示器屏幕可视区(世界单位)与 portal 像素尺寸
const SCREEN_W = 1.68;
const SCREEN_H = 0.99;
const SCREEN_CENTER = new THREE.Vector3(0, 1.87, 0.075);
const PORTAL_PX_W = 1280;
const DESK_SURFACE = 1.155;
const CABINET_TOP = 1.24;

const CAM_HOME_POS = new THREE.Vector3(-2.45, 3.12, 7.15);
const CAM_HOME_TARGET = new THREE.Vector3(0.29, 1.24, -0.22);
const homeFov = (aspect) => THREE.MathUtils.lerp(65, 50, THREE.MathUtils.smoothstep(aspect, 0.74, 1.45));

/* ---------- 主题配色 ---------- */
const FINISHES = {
  floor: 0xc3a384, wall: 0xdcd8ce, wallSide: 0xbebbb2, trim: 0xe2ded2,
  desk: 0xc7a381, deskDark: 0x333838,
  chair: 0x5a6260, chairSeat: 0x657369, chairBase: 0x373e3e,
  dark: 0x292e2e, screenBezel: 0x232828,
  keyboard: 0x53605a, keycap: 0xd6cfc1,
  bookA: 0x8b5344, bookB: 0x515f56, bookC: 0xb1a282,
  cup: 0x667d80, straw: 0xefede5,
  pot: 0x9a7662, soil: 0x4b3b30, leaf: 0x647556, stem: 0x485940,
  nsBody: 0x25292b, nsLeft: 0x477979, nsRight: 0xa95645,
  bin: 0xa6a69a, note: 0xe8e1d1,
  rug: 0xd6d1c5, shelf: 0xb69474, pegboard: 0x7b8178,
  drawer: 0x99795f, drawerDark: 0x483d35,
  sofa: 0x9daca0, cushion: 0xc5ba9f,
  lampBase: 0x6f5c4a, lampShade: 0xffdfb1,
};

const THEMES = {
  classic: {
    label: "Classic",
    hemi: 1.77, sky: 0xf8f9ff, sun: 1.92, sunColor: 0xffefd7,
    fill: 0.66, lamp: 0.45, deskLight: 0.25, shadeGlow: 0.08, exposure: 1.09,
  },
  dark: {
    label: "Dark",
    hemi: 0.57, sky: 0xa5bce5, sun: 0.34, sunColor: 0xb8cef2,
    fill: 0.27, lamp: 8.5, deskLight: 8, shadeGlow: 1.15, exposure: 1.0,
  },
};

let themeName = "classic";

/* ---------- DOM ---------- */
const container = document.getElementById("room-scene");
const statusEl = document.querySelector("[data-status]");
const enterBtn = document.querySelector("[data-enter]");
const backBtn = document.querySelector("[data-back]");
const styleBtn = document.querySelector("[data-style-toggle]");
const portalEl = document.querySelector("[data-portal]");
const iframeEl = portalEl.querySelector("iframe");
const tooltipEl = document.querySelector("[data-tooltip]");
const posterViewerEl = document.querySelector("[data-poster-viewer]");
const posterViewerImg = posterViewerEl.querySelector(".poster-viewer__img");

const reportLoading = (progress, message) => {
  window.dispatchEvent(new CustomEvent("room:loading", { detail: { progress, message } }));
};
reportLoading(15, "正在构建房间与光线…");

// 音乐不参与首屏进度，海报与 glTF 模型加载失败时也可以进入小屋。
const visualAssets = new THREE.LoadingManager();
let visualAssetsQueued = false;
visualAssets.onStart = () => { visualAssetsQueued = true; };
visualAssets.onProgress = (_url, loaded, total) => {
  reportLoading(30 + Math.round(48 * loaded / total), "正在布置家具与装饰…");
};

// 系统「减少动画」偏好:关闭鼠标视差、加速相机过渡、跳过悬停缩放
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;

// 房间内可交互物件登记表(唱片机/台灯/海报),由 pickInteractive 统一拾取
const interactives = [];
let lampGroup = null;       // 台灯:点击开关灯(= 切换 Classic/Dark 主题)
let posterMesh = null;      // 墙上海报:点击看大图
let posterSrc = null;       // () => 当前海报可展示的图片地址

/* 状态提示条:显示一段文字,片刻后自动淡出 */
let statusTimer;
const flashStatus = (text, duration = 2600) => {
  statusEl.textContent = text;
  statusEl.classList.remove("is-hidden");
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => statusEl.classList.add("is-hidden"), duration);
};

/* ---------- 渲染器 ---------- */
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(homeFov(innerWidth / innerHeight), innerWidth / innerHeight, 0.08, 36);
camera.position.copy(CAM_HOME_POS);
let needsRender = true;

const cssRenderer = new CSS3DRenderer();
cssRenderer.setSize(innerWidth, innerHeight);
cssRenderer.domElement.classList.add("css3d-layer");
cssRenderer.domElement.style.zIndex = "1";
container.appendChild(cssRenderer.domElement);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
const resizeWebGL = () => {
  // 限制高分屏的总渲染像素，避免 PBR 材质拖慢相机过渡。
  const pixelBudget = 2_300_000;
  const scale = Math.sqrt(pixelBudget / (innerWidth * innerHeight));
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75, scale));
  renderer.setSize(innerWidth, innerHeight);
};
resizeWebGL();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// 房间大部分模型不移动，视差与相机推进时复用阴影贴图。
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.domElement.style.position = "absolute";
renderer.domElement.style.inset = "0";
renderer.domElement.style.zIndex = "2";
renderer.domElement.style.pointerEvents = "none";
container.appendChild(renderer.domElement);

/* ---------- PBR 材质 ---------- */
const surfaces = createRoomSurfaces(Math.min(renderer.capabilities.getMaxAnisotropy(), 8));
const mat = (key, extra = {}) => new THREE.MeshStandardMaterial({
  color: FINISHES[key], roughness: 0.75, ...extra,
});
const timber = (key) => mat(key, { map: surfaces.wood, roughness: 0.58 });
const textile = (key) => mat(key, { bumpMap: surfaces.weave, bumpScale: 0.013, roughness: 0.98 });
const plaster = (key) => mat(key, { bumpMap: surfaces.plaster, bumpScale: 0.014, roughness: 0.98 });
const metal = (key) => mat(key, { metalness: 0.35, roughness: 0.43 });

const M = {
  floor: mat("floor", { map: surfaces.floor, bumpMap: surfaces.floor, bumpScale: 0.009, roughness: 0.68 }),
  wall: plaster("wall"), wallSide: plaster("wallSide"), trim: mat("trim"),
  desk: timber("desk"), deskDark: metal("deskDark"),
  chair: textile("chair"), chairSeat: textile("chairSeat"), chairBase: metal("chairBase"),
  dark: mat("dark", { roughness: 0.46 }), screenBezel: metal("screenBezel"),
  keyboard: mat("keyboard"), keycap: mat("keycap"),
  bookA: mat("bookA"), bookB: mat("bookB"), bookC: mat("bookC"),
  cup: mat("cup", { roughness: 0.3 }), straw: mat("straw"),
  pot: mat("pot", { roughness: 0.83 }), soil: mat("soil"),
  leaf: mat("leaf", { roughness: 0.62 }), stem: mat("stem"),
  nsBody: mat("nsBody"), nsLeft: mat("nsLeft"), nsRight: mat("nsRight"),
  bin: mat("bin", { side: THREE.DoubleSide }), note: mat("note"),
  rug: textile("rug"), shelf: timber("shelf"), pegboard: plaster("pegboard"),
  drawer: timber("drawer"), drawerDark: mat("drawerDark"),
  sofa: textile("sofa"), cushion: textile("cushion"),
  lampBase: metal("lampBase"),
  lampShade: mat("lampShade", { emissive: 0xffaa5f, side: THREE.DoubleSide }),
};

/* ---------- 灯光 ---------- */
const hemi = new THREE.HemisphereLight(0xf4f8ff, 0x928575);
const sun = new THREE.DirectionalLight(0xffedd4);
sun.position.set(-7, 4.6, 1.65);
sun.target.position.set(0.55, 0.65, 0.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -5.8, right: 5.8, top: 5, bottom: -5, near: 0.5, far: 21 });
sun.shadow.bias = -0.00015;
sun.shadow.normalBias = 0.022;
sun.shadow.radius = 3;

const fill = new THREE.DirectionalLight(0xdedfff);
fill.position.set(2.5, 4.5, 5);
const lampLight = new THREE.PointLight(0xffb270, 1, 5.5);
lampLight.position.set(3.96, 1.76, 1.07);
const deskLight = new THREE.SpotLight(0xffc796, 1, 4, Math.PI / 3, 0.8);
deskLight.position.set(0, 2.40, 0.132);
deskLight.target.position.set(0, DESK_SURFACE, 0.53);
const deskDiffuser = new THREE.MeshStandardMaterial({
  color: 0xb9b5aa, emissive: 0xffc68d, roughness: 0.57,
});
scene.add(hemi, sun, sun.target, fill, lampLight, deskLight);
scene.add(deskLight.target);

/* ---------- 几何工具 ---------- */
const meshAt = (parent, geometry, material, position, shadow = true) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.fromArray(position);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};
const box = (material, position, [w, h, d], { shadow = true, ry = 0, radius = 0, parent = scene } = {}) => {
  const geometry = radius > 0
    ? new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2, h / 2, d / 2))
    : new THREE.BoxGeometry(w, h, d);
  const mesh = meshAt(parent, geometry, material, position, shadow);
  mesh.rotation.y = ry;
  return mesh;
};
const cyl = (material, position, [rt, rb, h, seg = 24], { shadow = true, open = false, parent = scene } = {}) =>
  meshAt(parent, new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), material, position, shadow);

// 补足窗光阴影照不到的接触区域，比如柜脚下和墙根。
const shadeMaterial = new THREE.MeshBasicMaterial({
  map: createContactShade(), transparent: true, depthWrite: false, opacity: 0.68,
});
const contactShade = (x, z, width, depth, y = 0.005) => {
  const mesh = meshAt(scene, new THREE.PlaneGeometry(width, depth), shadeMaterial, [x, y, z], false);
  mesh.rotation.x = -Math.PI / 2;
};

/* ---------- 房间与窗户 ---------- */
const windowViews = { classic: createWindowView(false), dark: createWindowView(true) };
const windowView = new THREE.MeshBasicMaterial({ map: windowViews.classic, toneMapped: false });
{
  const floor = meshAt(scene, new THREE.PlaneGeometry(9.3, 12), M.floor, [0.5, 0, 4.76], false);
  floor.rotation.x = -Math.PI / 2;
  const ceiling = meshAt(scene, new THREE.PlaneGeometry(8.6, 12), M.wall, [0.5, 4.98, 4.76], false);
  ceiling.rotation.x = Math.PI / 2;
  box(M.wall, [0.49, 2.5, -1.24], [8.62, 5, 0.18], { shadow: false });
  box(M.wallSide, [4.79, 2.5, 4.75], [0.18, 5, 12], { shadow: false });

  // 左墙四段围合出真实窗洞，窗光可以穿过开口产生窗框投影。
  const left = -3.78;
  const windowZ = 1.26, windowY = 2.46, width = 2.95, height = 2.72;
  const minZ = windowZ - width / 2, maxZ = windowZ + width / 2;
  const minY = windowY - height / 2, maxY = windowY + height / 2;
  box(M.wallSide, [left, 2.5, (-1.23 + minZ) / 2], [0.18, 5, minZ + 1.23]);
  box(M.wallSide, [left, 2.5, (10.75 + maxZ) / 2], [0.18, 5, 10.75 - maxZ]);
  box(M.wallSide, [left, minY / 2, windowZ], [0.18, minY, width]);
  box(M.wallSide, [left, (maxY + 5) / 2, windowZ], [0.18, 5 - maxY, width]);

  box(M.trim, [0.5, 0.071, -1.12], [8.38, 0.14, 0.055], { shadow: false, radius: 0.009 });
  for (const x of [-3.66, 4.67]) {
    box(M.trim, [x, 0.071, 4.8], [0.055, 0.14, 11.8], { shadow: false, radius: 0.009 });
  }

  const windowFrame = new THREE.Group();
  windowFrame.position.set(-3.7, windowY, windowZ);
  windowFrame.rotation.y = Math.PI / 2;
  scene.add(windowFrame);
  const frame = (material, pos, size) => box(material, pos, size, { parent: windowFrame, radius: 0.014 });
  frame(M.shelf, [0, -height / 2, 0.04], [width + 0.2, 0.075, 0.36]);
  for (const x of [-width / 2, width / 2]) frame(M.trim, [x, 0, -0.02], [0.17, height + 0.12, 0.20]);
  frame(M.trim, [0, height / 2, -0.02], [width, 0.15, 0.20]);
  for (const x of [-width / 2 + 0.095, 0, width / 2 - 0.095]) {
    frame(M.screenBezel, [x, 0, -0.075], [0.058, height - 0.12, 0.105]);
  }
  for (const y of [-height / 2 + 0.065, height / 2 - 0.065, -0.58]) {
    frame(M.screenBezel, [0, y, -0.075], [width - 0.15, 0.054, 0.105]);
  }
  const view = meshAt(windowFrame, new THREE.PlaneGeometry(4.9, 3.45), windowView, [0.3, 0.0, -0.26], false);
  view.receiveShadow = false;
}

/* ---------- 内置几何体开关 ----------
 * 用现成 .glb 模型替换某件家具时,把对应开关改为 false,
 * 并在文件末尾的 PROPS 里登记模型(见 README「使用 3D 模型素材」)。 */
const BUILTIN = {
  desk: true, chair: true, monitor: true, keyboard: false, mouse: false,
  note: true, books: true, cup: false, plant: false, console: false,
  bin: true, poster: true, apple: true, rug: true,
};

/* ---------- 桌子 ---------- */
if (BUILTIN.desk) {
  box(M.desk, [0, DESK_SURFACE - 0.053, 0.20], [4.05, 0.106, 1.62], { radius: 0.046 });
  for (const x of [-1.72, 1.72]) {
    box(M.deskDark, [x, 0.53, -0.17], [0.12, 1.02, 0.13], { radius: 0.023 });
    box(M.deskDark, [x, 0.052, 0.23], [0.14, 0.074, 1.2], { radius: 0.025 });
    box(M.deskDark, [x, DESK_SURFACE - 0.135, 0.2], [0.18, 0.058, 1.3], { radius: 0.017 });
    for (const z of [-0.22, 0.69]) {
      box(M.dark, [x, 0.027, z], [0.14, 0.054, 0.13], { radius: 0.014 });
      contactShade(x, z, 0.39, 0.31);
    }
  }
  box(M.deskDark, [0, 0.975, -0.18], [3.46, 0.087, 0.087], { radius: 0.021 });
  box(M.chair, [0.14, DESK_SURFACE + 0.006, 0.58], [1.85, 0.012, 0.51], { radius: 0.005 });
}

/* ---------- 显示器 + CSS3D 屏幕 ---------- */
let portalObj;
const SCREEN_ASPECT = SCREEN_W / SCREEN_H;
// 调整 portal 像素尺寸(不触发 iframe 重载,仅重排):房间远景用低逻辑分辨率,
// 进入屏幕后提升到视口尺寸保证文字 1:1 清晰
const setPortalPixels = (pxW) => {
  const pxH = Math.round(pxW / SCREEN_ASPECT);
  portalEl.style.width = `${pxW}px`;
  portalEl.style.height = `${pxH}px`;
  portalObj.scale.setScalar(SCREEN_W / pxW);
};
const dockPortalPixels = () => {
  const pxW = Math.round(Math.min(innerWidth, innerHeight * SCREEN_ASPECT));
  setPortalPixels(Math.max(800, pxW));
};
if (BUILTIN.monitor) {
  const panel = new THREE.MeshPhysicalMaterial({
    color: 0x252a2a, roughness: 0.45, metalness: 0.22, clearcoat: 0.32,
  });
  box(M.screenBezel, [0, DESK_SURFACE + 0.021, 0.02], [0.54, 0.042, 0.38], { radius: 0.018 });
  box(M.screenBezel, [0, DESK_SURFACE + 0.28, -0.083], [0.102, 0.55, 0.075], { radius: 0.017 });
  box(M.dark, [0, SCREEN_CENTER.y - 0.045, -0.05], [1.6, 0.86, 0.10], { radius: 0.035 });
  box(panel, [0, SCREEN_CENTER.y, 0.025], [1.75, 1.058, 0.091], { radius: 0.022 });
  const powerLed = new THREE.MeshBasicMaterial({ color: 0xa9dbbd });
  box(powerLed, [0.80, SCREEN_CENTER.y - 0.513, 0.071], [0.015, 0.004, 0.003], { shadow: false });
  box(M.screenBezel, [0, 2.402, 0.074], [0.116, 0.050, 0.104], { radius: 0.012 });
  box(M.screenBezel, [0, 2.433, 0.128], [0.66, 0.049, 0.062], { radius: 0.014 });
  box(deskDiffuser, [0, 2.410, 0.136], [0.595, 0.005, 0.028], { shadow: false });
}
{
  // punch-through:此面把 WebGL 像素清为透明,透出下层 CSS3D iframe
  const hole = new THREE.Mesh(
    new THREE.PlaneGeometry(SCREEN_W, SCREEN_H),
    new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: THREE.NoBlending, side: THREE.DoubleSide })
  );
  hole.position.copy(SCREEN_CENTER);
  scene.add(hole);

  // CSS3D portal 对齐到屏幕
  portalObj = new CSS3DObject(portalEl);
  portalObj.position.copy(SCREEN_CENTER);
  scene.add(portalObj);
  setPortalPixels(PORTAL_PX_W);
  // 供 CSS 在屏幕模式下按 contain 尺寸铺放 portal
  document.documentElement.style.setProperty("--screen-aspect", String(SCREEN_ASPECT));
  portalEl.setAttribute("aria-hidden", "false");
  portalEl.classList.add("is-mounted");
}

/* ---------- 键盘 / 鼠标 / 便签 ---------- */
if (BUILTIN.keyboard) {
  box(M.keyboard, [-0.1, DESK_SURFACE + 0.028, 0.58], [1.28, 0.056, 0.37]);
  const cols = 13, rows = 4;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      box(M.keycap,
        [-0.1 - 0.555 + 0.0925 * c + 0.02 * (r % 2), DESK_SURFACE + 0.062, 0.442 + 0.082 * r],
        [0.072, 0.022, 0.062], { shadow: false });
  box(M.keycap, [-0.1, DESK_SURFACE + 0.062, 0.442 + 0.082 * 4 - 0.02], [0.5, 0.022, 0.06], { shadow: false }); // 空格
}
if (BUILTIN.mouse) {
  const mouse = box(M.dark, [0.92, DESK_SURFACE + 0.035, 0.55], [0.155, 0.062, 0.24]);
  mouse.rotation.y = -0.22;
}
if (BUILTIN.note) {
  const note = box(M.note, [-1.18, DESK_SURFACE + 0.006, 0.62], [0.24, 0.008, 0.24], { shadow: false });
  note.rotation.y = 0.3;
}

/* ---------- 书堆 + 饮料杯 ---------- */
if (BUILTIN.books) {
  const stack = [
    [M.bookA, 0.74, 0.085, 0.5, 0.1],
    [M.bookB, 0.68, 0.075, 0.46, -0.16],
    [M.bookC, 0.6, 0.08, 0.42, 0.06],
  ];
  let y = DESK_SURFACE;
  stack.forEach(([m, w, h, d, ry]) => {
    const book = new THREE.Group();
    book.position.set(-1.5, y + h / 2, 0.44);
    book.rotation.y = ry;
    scene.add(book);
    box(M.note, [0.009, 0, 0.004], [w - 0.045, h - 0.017, d - 0.028], { parent: book });
    for (const sign of [-1, 1]) {
      box(m, [0, sign * (h - 0.012) / 2, 0], [w, 0.012, d], { parent: book, radius: 0.005 });
    }
    box(m, [-w / 2 + 0.009, 0, 0], [0.018, h - 0.012, d], { parent: book, radius: 0.007 });
    y += h;
  });
}
if (BUILTIN.cup) {
  cyl(M.cup, [-0.9, DESK_SURFACE + 0.115, 0.56], [0.088, 0.072, 0.23, 18]);
  const straw = cyl(M.straw, [-0.87, DESK_SURFACE + 0.3, 0.54], [0.012, 0.012, 0.24, 8], { shadow: false });
  straw.rotation.z = -0.35;
  const lemon = cyl(M.keycap, [-0.975, DESK_SURFACE + 0.21, 0.58], [0.05, 0.05, 0.014, 12], { shadow: false });
  lemon.rotation.x = Math.PI / 2;
  lemon.rotation.z = 0.4;
}

/* ---------- 盆栽 ---------- */
if (BUILTIN.plant) {
  cyl(M.pot, [1.38, DESK_SURFACE + 0.085, 0.02], [0.105, 0.082, 0.17, 16]);
  cyl(M.soil, [1.38, DESK_SURFACE + 0.172, 0.02], [0.095, 0.095, 0.012, 16], { shadow: false });
  cyl(M.stem, [1.38, DESK_SURFACE + 0.28, 0.02], [0.013, 0.016, 0.22, 8]);
  const leafGeo = new THREE.SphereGeometry(0.085, 10, 8);
  [[1.3, 0.44, 0.02, 0.9], [1.46, 0.47, 0.06, 1.1], [1.38, 0.52, -0.04, 0.8]].forEach(([x, y, z, s]) => {
    const leaf = new THREE.Mesh(leafGeo, M.leaf);
    leaf.position.set(x, DESK_SURFACE + y, z);
    leaf.scale.set(s, s * 0.62, s * 0.75);
    leaf.castShadow = true;
    scene.add(leaf);
  });
}

/* ---------- 游戏机(平放,双色手柄) ---------- */
if (BUILTIN.console) {
  const g = new THREE.Group();
  g.position.set(1.42, DESK_SURFACE, 0.28);
  g.rotation.y = -0.45;
  const dock = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.07), M.nsBody);
  dock.position.y = 0.1;
  dock.castShadow = true;
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.17, 0.075), M.nsLeft);
  left.position.set(-0.205, 0.105, 0);
  left.castShadow = true;
  const right = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.17, 0.075), M.nsRight);
  right.position.set(0.205, 0.105, 0);
  right.castShadow = true;
  const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.15), M.screenBezel);
  screenFace.position.set(0, 0.105, 0.037);
  g.add(dock, left, right, screenFace);
  scene.add(g);
}

/* ---------- 办公椅 ---------- */
if (BUILTIN.chair) {
  const g = new THREE.Group();
  g.position.set(0.32, BUILTIN.rug ? 0.027 : 0, 1.85);
  g.rotation.y = 0.18;
  scene.add(g);
  const part = (material, pos, size, radius) => box(material, pos, size, { parent: g, radius });
  part(M.chairBase, [0, 0.535, 0], [0.66, 0.095, 0.65], 0.044);
  part(M.chairSeat, [0, 0.62, -0.015], [0.71, 0.133, 0.7], 0.065);
  part(M.chairBase, [0, 0.76, 0.325], [0.13, 0.42, 0.09], 0.042).rotation.x = 0.12;
  const back = new THREE.Group();
  back.position.set(0, 1.075, 0.345);
  back.rotation.x = 0.15;
  g.add(back);
  box(M.chairBase, [0, 0, 0], [0.71, 0.73, 0.136], { parent: back, radius: 0.066 });
  box(M.chairSeat, [0, -0.012, -0.062], [0.64, 0.656, 0.12], { parent: back, radius: 0.058 });
  box(M.chair, [0, -0.016, 0.05], [0.62, 0.635, 0.075], { parent: back, radius: 0.035 });
  for (const x of [-0.36, 0.36]) {
    part(M.chairBase, [x, 0.74, 0.104], [0.056, 0.29, 0.077], 0.026).rotation.x = -0.14;
    part(M.dark, [x, 0.887, 0.018], [0.095, 0.053, 0.385], 0.025);
  }
  cyl(M.chairBase, [0, 0.30, 0], [0.051, 0.075, 0.38], { parent: g });
  cyl(M.lampBase, [0, 0.475, 0], [0.032, 0.032, 0.20], { parent: g });
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5;
    const [x, z] = [Math.cos(angle), Math.sin(angle)];
    part(M.chairBase, [x * 0.24, 0.138, z * 0.24], [0.5, 0.055, 0.074], 0.026).rotation.y = -angle;
    const wheel = cyl(M.dark, [x * 0.46, 0.058, z * 0.46], [0.058, 0.058, 0.067, 16], { parent: g });
    wheel.rotation.set(Math.PI / 2, 0, angle);
  }
  contactShade(g.position.x, g.position.z, 1.38, 1.20, g.position.y + 0.004);
}

/* ---------- 垃圾桶 ---------- */
if (BUILTIN.bin) {
  cyl(M.bin, [-1.37, 0.225, 0.24], [0.192, 0.15, 0.45, 32], { open: true });
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.151, 32), M.bin);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.set(-1.37, 0.012, 0.24);
  scene.add(bottom);
}

/* ---------- 墙饰:海报(data.js 的 room.posterImage 可替换图片) ---------- */
if (BUILTIN.poster) {
  // 内置手绘海报(默认,也是图片加载失败时的回退)
  const cv = document.createElement("canvas");
  cv.width = 512; cv.height = 680;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#f5ecd8";
  ctx.fillRect(0, 0, 512, 680);
  ctx.strokeStyle = "#3aa8a0";
  ctx.lineWidth = 58;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(200, 300, 150, Math.PI * 0.7, Math.PI * 1.75);
  ctx.stroke();
  ctx.fillStyle = "#d4608c";
  ctx.beginPath();
  ctx.arc(350, 420, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e8b84a";
  ctx.beginPath();
  ctx.moveTo(120, 560); ctx.lineTo(230, 470); ctx.lineTo(255, 590);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#1c1813";
  ctx.font = "700 54px 'Space Grotesk', sans-serif";
  ctx.fillText("KEEP", 60, 110);
  ctx.fillText("MAKING", 60, 168);
  ctx.font = "500 20px 'JetBrains Mono', monospace";
  ctx.fillStyle = "#a47a3d";
  ctx.fillText("- room / works -", 60, 630);
  const fallbackTex = new THREE.CanvasTexture(cv);
  fallbackTex.colorSpace = THREE.SRGBColorSpace;

  const POSTER_H = 1.22;
  const posterMat = new THREE.MeshStandardMaterial({ map: fallbackTex, roughness: 0.85 });
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.92, POSTER_H), posterMat);
  poster.position.set(-1.92, 2.4, -1.082);
  poster.receiveShadow = true;
  scene.add(poster);
  posterMesh = poster;
  posterSrc = () => cv.toDataURL("image/png");      // 默认导出内置手绘海报
  const frameGroup = new THREE.Group();
  poster.add(frameGroup);
  box(M.screenBezel, [0, 0, -0.024], [1.00, POSTER_H + 0.08, 0.042], { parent: frameGroup, radius: 0.009 });
  for (const x of [-0.48, 0.48]) {
    box(M.dark, [x, 0, 0.006], [0.038, POSTER_H + 0.08, 0.039], { parent: frameGroup, radius: 0.006 });
  }
  for (const y of [-(POSTER_H + 0.04) / 2, (POSTER_H + 0.04) / 2]) {
    box(M.dark, [0, y, 0.006], [1.0, 0.038, 0.039], { parent: frameGroup, radius: 0.006 });
  }

  // 配置了自定义图片:加载成功后替换,并按图片宽高比调整海报比例(高度不变)
  const customUrl = window.SITE_DATA?.room?.posterImage;
  if (customUrl) {
    new THREE.TextureLoader(visualAssets).load(
      customUrl,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = surfaces.floor.anisotropy;
        posterMat.map = tex;
        posterMat.needsUpdate = true;
        const aspect = tex.image.width / tex.image.height;
        poster.scale.x = Math.min(1.5, aspect / (0.92 / POSTER_H));   // 过宽的图最多放大 1.5 倍
        posterSrc = () => customUrl;                // 大图查看直接用原图
        renderer.shadowMap.needsUpdate = true;
        needsRender = true;
      },
      undefined,
      () => console.warn(`海报图片加载失败,已回退内置海报: ${customUrl}`)
    );
  }
}

/* ---------- 墙饰:体素苹果 ---------- */
if (BUILTIN.apple) {
  // 0 空，1 红，3 高光，4 叶，5 枝
  const pattern = [
    [0, 0, 0, 5, 0, 4, 0],
    [0, 0, 0, 5, 4, 4, 0],
    [0, 1, 1, 1, 1, 1, 0],
    [1, 3, 1, 1, 1, 1, 1],
    [1, 3, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1],
    [0, 1, 1, 0, 1, 1, 0],
  ];
  const colors = { 1: 0x994d3f, 3: 0xc47c65, 4: 0x71806b, 5: 0x695541 };
  const blocks = Object.fromEntries(Object.entries(colors).map(([i, color]) => [
    i, new THREE.MeshStandardMaterial({ color, roughness: 0.64 }),
  ]));
  const size = 0.057;
  const tile = new RoundedBoxGeometry(size * 0.98, size * 0.98, 0.018, 1, 0.004);
  const g = new THREE.Group();
  box(M.dark, [0, 0, -0.017], [0.54, 0.56, 0.042], { parent: g, radius: 0.009 });
  box(M.note, [0, 0, 0.005], [0.48, 0.50, 0.013], { parent: g, radius: 0.006 });
  pattern.forEach((row, ry) =>
    row.forEach((v, cx) => {
      if (!v) return;
      meshAt(g, tile, blocks[v], [(cx - 3) * size, (3 - ry) * size, 0.02]);
    })
  );
  g.position.set(-0.80, 2.93, -1.093);
  scene.add(g);
}

/* ---------- 书架(左侧,靠后墙) ---------- */
{
  const SX = -2.95, SZ = -0.72;              // 书架中心
  const W = 1.0, D = 0.42, H = 3.3;
  box(M.shelf, [SX - W / 2 + 0.03, H / 2, SZ], [0.06, H, D]);        // 侧板
  box(M.shelf, [SX + W / 2 - 0.03, H / 2, SZ], [0.06, H, D]);
  box(M.shelf, [SX, H - 0.03, SZ], [W, 0.06, D]);                     // 顶板
  box(M.shelf, [SX, 0.05, SZ], [W, 0.1, D]);                          // 底座
  box(M.wallSide, [SX, H / 2, SZ - D / 2 + 0.01], [W - 0.1, H - 0.1, 0.03], { shadow: false }); // 背板
  const levels = [0.72, 1.38, 2.04, 2.7];
  levels.forEach((y) => box(M.shelf, [SX, y, SZ], [W - 0.1, 0.05, D]));
  contactShade(SX, SZ + 0.15, 1.45, 0.86);

  // 每层杂物:书组 / 储物盒 / 小相框
  const bookRow = (y, x0, mats) => mats.forEach((m, i) =>
    box(m, [SX + x0 + i * 0.085, y + 0.19, SZ + 0.02], [0.07, 0.33, 0.24], { ry: i % 2 ? 0.06 : -0.03 }));
  bookRow(2.7, -0.28, [M.bookB, M.bookA, M.keycap, M.bookC]);
  bookRow(1.38, -0.3, [M.bookC, M.keycap, M.bookB]);
  box(M.note, [SX + 0.22, 2.7 + 0.14, SZ + 0.02], [0.3, 0.24, 0.26]);          // 白盒
  box(M.bookC, [SX + 0.2, 1.38 + 0.11, SZ + 0.04], [0.26, 0.18, 0.22]);        // 黄盒
  box(M.note, [SX - 0.2, 0.72 + 0.16, SZ + 0.02], [0.34, 0.3, 0.26]);          // 大白盒
  box(M.keycap, [SX + 0.22, 0.72 + 0.1, SZ + 0.04], [0.24, 0.18, 0.2]);
  const print = (x, y, width, height, angle) => {
    const frame = new THREE.Group();
    frame.position.set(x, y + height / 2, SZ + 0.03);
    frame.rotation.set(-0.10, angle, 0);
    scene.add(frame);
    box(M.dark, [0, 0, 0], [width, height, 0.029], { parent: frame, radius: 0.009 });
    box(M.note, [0, 0, 0.015], [width * 0.86, height * 0.88, 0.004], { parent: frame });
    const motif = meshAt(frame, new THREE.CircleGeometry(width * 0.21, 28), M.bookA, [0, 0.025, 0.019], false);
    motif.scale.y = 1.15;
  };
  cyl(M.keycap, [SX - 0.22, 2.04 + 0.145, SZ + 0.02], [0.064, 0.09, 0.24, 28]);
  print(SX + 0.20, 2.066, 0.21, 0.28, -0.15);
  print(SX - 0.25, H - 0.001, 0.30, 0.39, 0.12);
  cyl(M.pot, [SX + 0.28, H + 0.081, SZ + 0.075], [0.122, 0.09, 0.164, 28]);
  cyl(M.soil, [SX + 0.28, H + 0.155, SZ + 0.075], [0.11, 0.10, 0.018, 24]);
  const leafGeometry = new THREE.SphereGeometry(1, 12, 8);
  const vine = (lean, length) => {
    const stem = new THREE.CatmullRomCurve3([
      new THREE.Vector3(SX + 0.28, H + 0.149, SZ + 0.075),
      new THREE.Vector3(SX + 0.28 + lean * 0.44, H + 0.21, SZ + 0.178),
      new THREE.Vector3(SX + 0.28 + lean * 0.7, H - 0.07, SZ + 0.26),
      new THREE.Vector3(SX + 0.28 + lean, H - length, SZ + 0.24),
    ]);
    meshAt(scene, new THREE.TubeGeometry(stem, 16, 0.007, 5), M.stem, [0, 0, 0]);
    for (let i = 0; i < 7; i++) {
      const center = stem.getPoint(0.10 + i * 0.145);
      const side = i % 2 === 0 ? 1 : -1;
      const leaf = meshAt(scene, leafGeometry, M.leaf, [center.x + side * 0.043, center.y, center.z + 0.005]);
      const size = 1 - i * 0.067;
      leaf.scale.set(0.078 * size, 0.032 * size, 0.011 * size);
      leaf.rotation.set(0.19 + 0.12 * side, 0.29 * side, -0.52 * side);
    }
  };
  vine(0.13, 0.53);
  vine(-0.17, 0.39);
}

/* ---------- 木格栅与挂架(显示器右上方) ---------- */
{
  const PX = 2.06, PY = 2.52, PZ = -1.04;
  box(M.pegboard, [PX, PY, PZ - 0.069], [1.65, 1.82, 0.065], { radius: 0.024 });
  const slat = new RoundedBoxGeometry(0.082, 1.74, 0.038, 1, 0.009);
  for (let i = -6; i <= 6; i++) {
    meshAt(scene, slat, M.shelf, [PX + i * 0.119, PY, PZ - 0.018]);
  }
  box(M.deskDark, [PX, PY + 0.19, PZ + 0.105], [1.43, 0.052, 0.24], { radius: 0.015 });
  cyl(M.pot, [PX - 0.47, PY + 0.329, PZ + 0.09], [0.097, 0.069, 0.224]);
  box(M.note, [PX - 0.24, PY + 0.26, PZ + 0.09], [0.19, 0.08, 0.16], { radius: 0.012 });
  // 挂着的耳机:头梁 + 两耳罩
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 16, Math.PI), M.dark);
  band.position.set(PX + 0.28, PY - 0.18, PZ + 0.08);
  scene.add(band);
  [[PX + 0.13, PY - 0.26], [PX + 0.43, PY - 0.26]].forEach(([x, y]) => {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 14), M.dark);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(x, y, PZ + 0.08);
    cup.castShadow = true;
    scene.add(cup);
  });
}

/* ---------- 五斗柜 + 台灯(右墙) ---------- */
{
  const CX = 4.05, CZ = 0.65;
  const g = new THREE.Group();
  g.position.set(CX, 0, CZ);
  g.rotation.y = -Math.PI / 2;               // 面朝 -x(房间内)
  const cbox = (material, pos, size, radius) => box(material, pos, size, { parent: g, radius });
  cbox(M.drawerDark, [0, 0.68, 0], [1.59, 1.027, 0.56], 0.039);
  cbox(M.drawer, [0, 1.215, 0], [1.68, 0.05, 0.66], 0.024);
  for (const x of [-0.77, 0.77]) {
    cbox(M.drawer, [x, 0.68, 0], [0.079, 1.03, 0.635], 0.016);
    for (const z of [-0.23, 0.23]) {
      cbox(M.deskDark, [x * 0.86, 0.082, z], [0.093, 0.164, 0.093], 0.026);
    }
  }
  for (const y of [0.34, 0.678, 1.015]) {
    cbox(M.drawer, [0, y, 0.292], [1.435, 0.32, 0.063], 0.02);
    cbox(M.screenBezel, [0, y + 0.067, 0.337], [0.36, 0.022, 0.035], 0.01);
  }
  scene.add(g);
  contactShade(CX - 0.09, CZ, 0.98, 1.96);

  // 金属灯杆与双面灯罩，整个灯具保持可点击。
  lampGroup = new THREE.Group();
  lampGroup.position.set(CX - 0.02, CABINET_TOP, CZ + 0.42);
  cyl(M.lampBase, [0, 0.027, 0], [0.137, 0.146, 0.054], { parent: lampGroup });
  cyl(M.lampBase, [0, 0.21, 0], [0.022, 0.028, 0.37], { parent: lampGroup });
  cyl(M.lampShade, [0, 0.52, 0], [0.128, 0.218, 0.30, 40], { shadow: false, open: true, parent: lampGroup });
  for (const [y, radius] of [[0.37, 0.214], [0.67, 0.129]]) {
    meshAt(lampGroup, new THREE.TorusGeometry(radius, 0.006, 8, 40), M.lampBase, [0, y, 0], false).rotation.x = Math.PI / 2;
  }
  // 点击热区:罩住台灯的隐形盒(Raycaster 不检查 visible,可命中但不渲染)
  const lampHit = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.71, 0.47), new THREE.MeshBasicMaterial());
  lampHit.visible = false;
  lampHit.position.y = 0.35;
  lampGroup.add(lampHit);
  scene.add(lampGroup);
  // bauhaus 风相框
  const fcv = document.createElement("canvas");
  fcv.width = 128; fcv.height = 160;
  const fc = fcv.getContext("2d");
  fc.fillStyle = "#f3eee2"; fc.fillRect(0, 0, 128, 160);
  fc.fillStyle = "#1c1813";
  fc.font = "700 16px 'Space Grotesk', sans-serif";
  fc.fillText("bauhaus", 22, 28);
  fc.beginPath(); fc.arc(64, 92, 34, 0, 7); fc.stroke();
  fc.lineWidth = 3;
  for (let i = 0; i < 5; i++) { fc.beginPath(); fc.arc(64, 92, 30 - i * 6, Math.PI * 0.2 * i, Math.PI * (1.1 + 0.15 * i)); fc.stroke(); }
  const ftex = new THREE.CanvasTexture(fcv);
  ftex.colorSpace = THREE.SRGBColorSpace;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.03), new THREE.MeshStandardMaterial({ map: ftex, roughness: 0.82 }));
  frame.position.set(CX + 0.1, 1.47, CZ - 0.35);
  frame.rotation.y = -Math.PI / 2 + 0.15;
  frame.castShadow = true;
  scene.add(frame);
}

/* ---------- 唱片机 + 背景音乐(五斗柜台面,点击播放/暂停) ----------
 * THREE.PositionalAudio 空间音频:声音从唱片机位置发出,随相机远近自然衰减。
 * 音源与曲名在 data.js 的 room.music 配置;播放时唱片旋转、飘出音符。
 * 单曲写 {src,title} 自动循环;多曲写 {tracks:[{src,title},...]},
 * 按需加载、播完自动下一首,双击唱片机手动切歌。 */
const rawMusic = window.SITE_DATA?.room?.music || {};
const musicTracks = Array.isArray(rawMusic.tracks) && rawMusic.tracks.length
  ? rawMusic.tracks
  : [{ src: rawMusic.src || "assets/media/bgm.mp3", title: rawMusic.title || "" }];
const music = { group: null, disc: null, notes: [], sound: null, ready: false, vol: 0.85, index: 0, switching: false };
const trackBuffers = [];
const audioLoader = new THREE.AudioLoader();
const loadTrack = (i, done) => {
  if (trackBuffers[i]) { done(trackBuffers[i]); return; }
  audioLoader.load(
    musicTracks[i].src,
    (buffer) => { trackBuffers[i] = buffer; done(buffer); },
    undefined,
    () => console.warn(`背景音乐加载失败: ${musicTracks[i].src}`)
  );
};
const nextTrack = () => {
  if (musicTracks.length < 2 || !music.sound) return;
  music.switching = true;
  music.index = (music.index + 1) % musicTracks.length;
  const t = musicTracks[music.index];
  loadTrack(music.index, (buffer) => {
    if (music.sound.isPlaying) music.sound.stop();
    music.sound.setBuffer(buffer);
    music.sound.play();
    music.switching = false;
    flashStatus(t.title ? `♪ 正在播放:${t.title}` : "♪ 已切到下一首", 3600);
  });
};
{
  const g = new THREE.Group();
  g.position.set(4.05, CABINET_TOP, 0.55);     // 五斗柜台面中段
  g.rotation.y = -Math.PI / 2 + 0.1;           // 与柜子同朝向,微转更生动
  const part = (geo, m, [x, y, z]) => {
    const mm = new THREE.Mesh(geo, m);
    mm.position.set(x, y, z);
    mm.castShadow = true;
    g.add(mm);
    return mm;
  };
  part(new THREE.BoxGeometry(0.44, 0.07, 0.34), M.lampBase, [0, 0.035, 0]);                    // 木质机身
  const disc = part(new THREE.CylinderGeometry(0.135, 0.135, 0.012, 24), M.dark, [-0.05, 0.078, 0]); // 黑胶
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.013, 16), M.nsRight);  // 唱片标签
  label.position.y = 0.002;
  disc.add(label);
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 8), M.keycap);     // 中轴
  pin.position.y = 0.012;
  disc.add(pin);
  part(new THREE.CylinderGeometry(0.024, 0.028, 0.05, 10), M.chairBase, [0.16, 0.095, -0.1]);  // 唱臂基座
  const arm = part(new THREE.BoxGeometry(0.014, 0.012, 0.19), M.chairBase, [0.075, 0.118, -0.06]);
  arm.rotation.y = -1.12;                       // 唱臂从基座斜伸到唱片上方
  part(new THREE.BoxGeometry(0.03, 0.02, 0.05), M.chairBase, [-0.01, 0.112, -0.02]);           // 唱头
  part(new THREE.CylinderGeometry(0.02, 0.022, 0.025, 10), M.keycap, [0.17, 0.082, 0.11]);     // 旋钮
  // 点击热区:罩住整机的隐形盒(Raycaster 不检查 visible,可命中但不渲染)
  const hit = part(new THREE.BoxGeometry(0.6, 0.42, 0.5), new THREE.MeshBasicMaterial(), [0, 0.16, 0]);
  hit.visible = false;
  hit.castShadow = false;

  // 音符贴图(播放时从唱片上方飘出,颜色随主题)
  const ncv = document.createElement("canvas");
  ncv.width = ncv.height = 128;
  const nc = ncv.getContext("2d");
  nc.font = "700 92px 'Space Grotesk', serif";
  nc.textAlign = "center";
  nc.textBaseline = "middle";
  nc.fillStyle = "#fff";
  nc.fillText("♪", 64, 66);
  const noteTex = new THREE.CanvasTexture(ncv);
  for (let i = 0; i < 3; i++) {
    const sm = new THREE.SpriteMaterial({
      map: noteTex, color: FINISHES.nsRight,
      transparent: true, opacity: 0, depthWrite: false,
    });
    const sp = new THREE.Sprite(sm);
    sp.scale.setScalar(0.14);
    sp.userData.t = i / 3;
    sp.userData.noPick = true;   // 音符只是视觉反馈,不参与点击拾取(避免挡住后面的台灯)
    sp.position.set(-0.05, 0.2, 0);
    g.add(sp);
    music.notes.push(sp);
  }
  scene.add(g);
  music.group = g;
  music.disc = disc;

  // 空间音频挂到唱片机上
  const listener = new THREE.AudioListener();
  camera.add(listener);
  const sound = new THREE.PositionalAudio(listener);
  sound.setRefDistance(2.6);
  sound.setRolloffFactor(0.9);
  sound.setVolume(music.vol);
  g.add(sound);
  music.sound = sound;
  loadTrack(0, (buffer) => {
    sound.setBuffer(buffer);
    sound.setLoop(musicTracks.length === 1);       // 单曲循环;多曲播完自动切下一首
    music.ready = true;
  });
  sound.onEnded = () => {
    sound.isPlaying = false;
    if (musicTracks.length > 1 && !music.switching) nextTrack();
  };
}

const toggleMusic = () => {
  if (!music.ready) { flashStatus("背景音乐还没就绪(加载中或文件缺失)"); return; }
  const ctx = music.sound.context;
  if (ctx.state === "suspended") ctx.resume();   // 浏览器自动播放策略:须由用户手势解锁
  if (music.sound.isPlaying) {
    music.sound.pause();
    flashStatus("♪ 音乐已暂停");
  } else {
    music.sound.play();
    const title = musicTracks[music.index].title;
    flashStatus(title ? `♪ 正在播放:${title}` : "♪ 正在播放 — 再点唱片机暂停", 3600);
  }
};

/* ---------- 可交互物件:统一拾取 / 悬停提示 / 点击分发 ----------
 * 每项:root(拾取根节点)、tip(悬停提示文案)、onClick、可选 onDblClick */
interactives.push({
  root: music.group,
  tip: () =>
    music.sound?.isPlaying
      ? "♪ 点击暂停音乐"
      : musicTracks.length > 1 ? "♪ 点击播放音乐(双击切歌)" : "♪ 点击播放音乐",
  onClick: toggleMusic,
  onDblClick: musicTracks.length > 1 ? nextTrack : null,
});
if (lampGroup) interactives.push({
  root: lampGroup,
  tip: () => (themeName === "classic" ? "点击关灯,进入深夜模式" : "点击开灯,回到白日模式"),
  onClick: () => applyTheme(themeName === "classic" ? "dark" : "classic"),
});
if (posterMesh) interactives.push({
  root: posterMesh,
  tip: () => "点击欣赏墙上海报",
  onClick: () => openPosterViewer(),
});

const pickRay = new THREE.Raycaster();
const pickPointer = new THREE.Vector2();
const pickInteractive = (x, y) => {
  pickPointer.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  pickRay.setFromCamera(pickPointer, camera);
  // 多个物件同时命中时取离相机最近的,userData.noPick 的网格(如音符)不参与
  let best = null;
  let bestDist = Infinity;
  for (const it of interactives) {
    const hit = pickRay.intersectObject(it.root, true).find((h) => !h.object.userData.noPick);
    if (hit && hit.distance < bestDist) { best = it; bestDist = hit.distance; }
  }
  return best;
};

/* 悬停:换鼠标指针 + 提示气泡 + 物件轻微放大 */
const HOVER_SCALE = 1.035;
let hoverItem = null;
const clearHover = () => {
  if (hoverItem?.root.userData.hoverScaled) {
    hoverItem.root.scale.divideScalar(HOVER_SCALE);
    hoverItem.root.userData.hoverScaled = false;
    needsRender = true;
  }
  hoverItem = null;
  tooltipEl.hidden = true;
  document.body.style.cursor = "";
};
const updateHover = (x, y) => {
  const item = mode === "room" && !enterBtn.disabled && posterViewerEl.hidden ? pickInteractive(x, y) : null;
  if (item !== hoverItem) {
    clearHover();
    hoverItem = item;
    if (item && !REDUCED_MOTION) {
      item.root.scale.multiplyScalar(HOVER_SCALE);
      item.root.userData.hoverScaled = true;
      needsRender = true;
    }
  }
  if (item) {
    document.body.style.cursor = "pointer";
    tooltipEl.textContent = item.tip();
    tooltipEl.hidden = false;
    tooltipEl.style.left = `${Math.min(x + 16, innerWidth - tooltipEl.offsetWidth - 12)}px`;
    tooltipEl.style.top = `${Math.min(y + 20, innerHeight - 46)}px`;
  }
};

/* 海报大图查看 */
const openPosterViewer = () => {
  if (!posterSrc) return;
  posterViewerImg.src = posterSrc();
  posterViewerEl.hidden = false;
  clearHover();
};
const closePosterViewer = () => { posterViewerEl.hidden = true; };
posterViewerEl.addEventListener("click", (e) => {
  if (e.target.closest("[data-poster-close]")) closePosterViewer();
});

addEventListener("pointerdown", (e) => {
  if (mode !== "room" || enterBtn.disabled || !posterViewerEl.hidden) return;
  pickInteractive(e.clientX, e.clientY)?.onClick?.();
});
addEventListener("dblclick", (e) => {
  if (mode !== "room" || enterBtn.disabled || !posterViewerEl.hidden) return;
  pickInteractive(e.clientX, e.clientY)?.onDblClick?.();
});

/* ---------- 沙发、茶几与地毯 ---------- */
{
  const g = new THREE.Group();
  g.position.set(-2.91, 0, 3.52);
  g.rotation.y = 0.96;
  scene.add(g);
  const upholstery = (material, pos, size, radius) => box(material, pos, size, { parent: g, radius });
  upholstery(M.sofa, [0, 0.30, 0], [1.97, 0.36, 0.96], 0.12);
  upholstery(M.sofa, [0, 0.62, -0.37], [1.88, 0.71, 0.25], 0.11).rotation.x = -0.14;
  for (const x of [-0.89, 0.89]) {
    upholstery(M.sofa, [x, 0.53, 0.021], [0.22, 0.46, 0.86], 0.106);
    for (const z of [-0.34, 0.34]) {
      upholstery(M.deskDark, [x * 0.88, 0.092, z], [0.073, 0.185, 0.073], 0.024);
    }
  }
  for (const x of [-0.42, 0.42]) {
    upholstery(M.sofa, [x, 0.512, 0.072], [0.81, 0.17, 0.705], 0.075);
    upholstery(M.sofa, [x, 0.747, -0.243], [0.80, 0.47, 0.20], 0.095).rotation.x = -0.17;
  }
  const throwPillow = upholstery(M.cushion, [-0.59, 0.71, -0.112], [0.39, 0.37, 0.14], 0.069);
  throwPillow.rotation.set(-0.26, -0.16, -0.20);
  contactShade(-2.91, 3.52, 1.62, 2.06);

  const tableX = -1.58, tableZ = 3.67;
  const tableY = BUILTIN.rug ? 0.027 : 0;
  contactShade(tableX, tableZ, 1.48, 1.21, tableY + 0.005);
  cyl(M.shelf, [tableX, tableY + 0.455, tableZ], [0.53, 0.51, 0.06, 48]);
  cyl(M.deskDark, [tableX, tableY + 0.236, tableZ], [0.067, 0.09, 0.40, 32]);
  cyl(M.deskDark, [tableX, tableY + 0.027, tableZ], [0.34, 0.35, 0.054, 40]);
  box(M.note, [tableX - 0.16, tableY + 0.503, tableZ - 0.06], [0.34, 0.039, 0.255], { ry: 0.24, radius: 0.01 });
  box(M.bookB, [tableX - 0.16, tableY + 0.525, tableZ - 0.06], [0.35, 0.011, 0.265], { ry: 0.24, radius: 0.005 });
  cyl(M.pot, [tableX + 0.18, tableY + 0.55, tableZ + 0.085], [0.06, 0.05, 0.13, 30], { open: true });
  cyl(M.soil, [tableX + 0.18, tableY + 0.55, tableZ + 0.085], [0.054, 0.054, 0.012, 28]);
  const mugHandle = new THREE.TorusGeometry(0.036, 0.008, 8, 24);
  meshAt(scene, mugHandle, M.pot, [tableX + 0.248, tableY + 0.55, tableZ + 0.085]);

  if (BUILTIN.rug) {
    // 顶面与封边分别建模，边框图案不会拉伸到地毯侧面。
    const rugX = 0.2, rugZ = 2.25;
    box(M.rug, [rugX, 0.013, rugZ], [4.86, 0.025, 3.75], { shadow: false, radius: 0.011 });
    const rugTop = textile("rug");
    rugTop.map = surfaces.rug;
    const rug = meshAt(scene, new THREE.PlaneGeometry(4.839, 3.729), rugTop, [rugX, 0.026, rugZ], false);
    rug.rotation.x = -Math.PI / 2;
  }
}

/* ---------- 可选:加载现成 .glb 模型素材 ----------
 * 1. 把模型放到 assets/models/(推荐 CC0 素材:Poly Pizza、Kenney、Quaternius)
 * 2. 在下方 PROPS 登记:url、position(落点)、targetSize(最长边,世界单位,桌高≈1.155)
 * 3. 把 BUILTIN 里对应的内置几何体关掉
 * 示例:
 *   { url: "assets/models/keyboard.glb", position: [-0.1, DESK_SURFACE, 0.58],
 *     targetSize: 1.3, rotationY: 0, alignBottom: true },
 */
const PROPS = [
  {
    url: "assets/models/Keyboard.glb",
    position: [-0.1, DESK_SURFACE, 0.58],
    targetSize: 1.3,
  },
  {
    url: "assets/models/Cup.glb",
    position: [-0.9, DESK_SURFACE, 0.56],
    targetSize: 0.26,
  },
  {
    url: "assets/models/Plant.glb",
    position: [1.28, DESK_SURFACE, 0.08],
    targetHeight: 0.55,
  },
  {
    url: "assets/models/Switch.glb",
    position: [1.66, DESK_SURFACE, 0.34],
    targetSize: 0.44,
    rotationY: 2.7,                         // 屏幕面转向相机
  },
  {
    url: "assets/models/mouse.glb",
    position: [0.92, DESK_SURFACE, 0.55],
    targetSize: 0.24,
    rotationY: Math.PI - 0.25,              // 按键端朝向使用者
  },
];

/* 模型染色:tint 为数字则整体染色;为对象则按 mesh 名(正则)分部件染色,
 * 例如 { "Plane": 0x9c6b45 } 只把名字含 Plane 的部件染成木色 */
const applyTint = (root, tint) => {
  if (tint == null) return;
  root.traverse((c) => {
    if (!c.isMesh) return;
    const recolor = (color) => {
      c.material = c.material.clone();
      c.material.color.set(color);
    };
    if (typeof tint === "number") { recolor(tint); return; }
    for (const [pattern, color] of Object.entries(tint)) {
      if (new RegExp(pattern, "i").test(c.name)) { recolor(color); break; }
    }
  });
};

const gltfLoader = new GLTFLoader(visualAssets);
PROPS.forEach((p) => {
  gltfLoader.load(
    p.url,
    (gltf) => {
      const obj = gltf.scene;
      // 内层只旋转,外层 wrapper 负责缩放/定位 —— 保证 targetFootprint 沿世界轴生效
      const wrapper = new THREE.Group();
      wrapper.name = "prop:" + p.url;
      if (p.rotationY) obj.rotation.y = p.rotationY;
      wrapper.add(obj);
      wrapper.updateMatrixWorld(true);
      const box3 = new THREE.Box3().setFromObject(wrapper);
      const size = box3.getSize(new THREE.Vector3());
      let sx, sy, sz;
      if (p.targetHeight || p.targetFootprint) {
        sy = (p.targetHeight || size.y) / size.y;
        sx = p.targetFootprint ? p.targetFootprint[0] / size.x : sy;
        sz = p.targetFootprint ? p.targetFootprint[1] / size.z : sy;
      } else {
        sx = sy = sz = (p.targetSize || 1) / Math.max(size.x, size.y, size.z);
      }
      wrapper.scale.set(p.mirrorX ? -sx : sx, sy, sz);   // 负缩放镜像,three 自动修正面朝向
      wrapper.updateMatrixWorld(true);
      box3.setFromObject(wrapper);
      const center = box3.getCenter(new THREE.Vector3());
      wrapper.position.set(
        p.position[0] - center.x,
        p.position[1] - (p.alignBottom !== false ? box3.min.y : center.y),
        p.position[2] - center.z
      );
      wrapper.traverse((c) => {
        if (c.isMesh) { c.castShadow = p.castShadow !== false; c.receiveShadow = true; }
      });
      applyTint(wrapper, p.tint);
      scene.add(wrapper);
      renderer.shadowMap.needsUpdate = true;
      needsRender = true;
    },
    undefined,
    (err) => console.warn(`模型加载失败: ${p.url}`, err)
  );
});

/* ---------- 主题切换 ---------- */
const syncFrameTheme = () => {
  // 房间主题同步到屏幕里的作品集页面(site.js 监听 message)
  try {
    iframeEl.contentWindow?.postMessage(
      { type: "room-theme", theme: themeName === "dark" ? "dark" : "light" }, "*"
    );
  } catch { /* ignore */ }
};
const applyTheme = (name, sync = true) => {
  themeName = name;
  const t = THEMES[name];
  hemi.intensity = t.hemi;
  hemi.color.set(t.sky);
  sun.intensity = t.sun;
  sun.color.set(t.sunColor);
  fill.intensity = t.fill;
  lampLight.intensity = t.lamp;
  deskLight.intensity = t.deskLight;
  M.lampShade.emissiveIntensity = t.shadeGlow;
  deskDiffuser.emissiveIntensity = t.shadeGlow * 1.3;
  renderer.toneMappingExposure = t.exposure;
  windowView.map = windowViews[name];
  document.body.classList.toggle("theme-dark", name === "dark");
  styleBtn.textContent = `Style: ${t.label}`;
  styleBtn.setAttribute("aria-pressed", String(name === "dark"));
  needsRender = true;
  if (sync) syncFrameTheme();
};
applyTheme(themeName, false);
styleBtn.addEventListener("click", () =>
  applyTheme(themeName === "classic" ? "dark" : "classic")
);

/* ---------- 相机:滚轮/按钮统一的推进模型 ----------
 * zoom ∈ [0,1]:0 = 房间全景,1 = 贴到屏幕前(自动进入屏幕模式)。
 * 滚轮向前滚 → 推近;向后滚 → 拉远;点击「进入屏幕」= 目标直接设为 1。 */
const target = CAM_HOME_TARGET.clone();
const mouse = { x: 0, y: 0 };
const smooth = { x: 0, y: 0 };
const homeP = new THREE.Vector3();
const dockP = new THREE.Vector3();
let mode = "room";              // room | screen
let zoomTarget = 0;
let zoomCur = 0;
let portalHiRes = false;

addEventListener("pointermove", (e) => {
  mouse.x = (e.clientX / innerWidth) * 2 - 1;
  mouse.y = (e.clientY / innerHeight) * 2 - 1;
  updateHover(e.clientX, e.clientY);
});

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// 相机到屏幕的对焦距离:contain 模式 —— 屏幕完整入画,黑色边框自然形成画框
const screenDockDistance = () => {
  const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
  const dV = SCREEN_H / 2 / Math.tan(halfFov);
  const dH = SCREEN_W / 2 / (Math.tan(halfFov) * camera.aspect);
  return Math.max(dV, dH) * 1.012;
};

// 推近过半时提升 iframe 分辨率保证清晰,拉远后降回,避免反复重排
const setHiRes = (on) => {
  if (on === portalHiRes) return;
  portalHiRes = on;
  if (on) dockPortalPixels(); else setPortalPixels(PORTAL_PX_W);
};

const finishEnter = () => {
  mode = "screen";
  document.body.classList.add("screen-mode");
  backBtn.hidden = false;
  clearHover();
};

const enterScreen = () => {
  if (mode !== "room") return;
  zoomTarget = 1;
};

const leaveScreen = () => {
  if (mode !== "screen") return;
  mode = "room";
  document.body.classList.remove("screen-mode");
  backBtn.hidden = true;
  zoomTarget = 0;
};

// 滚轮推进:向下滚拉近(与网页"向下滚进入内容"直觉一致),滚满自动进入屏幕;向上滚拉远
addEventListener("wheel", (e) => {
  if (mode !== "room" || enterBtn.disabled || !posterViewerEl.hidden) return;
  const dy = e.deltaMode === 1 ? e.deltaY * 33
    : e.deltaMode === 2 ? e.deltaY * innerHeight
    : e.deltaY;
  zoomTarget = THREE.MathUtils.clamp(zoomTarget + dy * 0.0008, 0, 1);
}, { passive: true });

// 屏幕模式:代理 iframe 滚动(3D transform 中的 iframe 滚轮默认滚动在 Chrome 失效),
// 并支持对称退出手势 —— 已在顶部时继续向上滚,累计一定量后退回房间
let exitAccum = 0;
const onFrameWheel = (e) => {
  if (mode !== "screen") return;
  const win = iframeEl.contentWindow;
  if (!win) return;
  const dy = e.deltaMode === 1 ? e.deltaY * 33
    : e.deltaMode === 2 ? e.deltaY * win.innerHeight
    : e.deltaY;
  const wasAtTop = win.scrollY <= 0;
  e.preventDefault();
  win.scrollBy({ top: dy, behavior: "instant" });
  if (wasAtTop && dy < 0) {
    exitAccum += -dy;
    if (exitAccum > 320) { exitAccum = 0; leaveScreen(); }
  } else {
    exitAccum = 0;
  }
};
// module 加载晚于 iframe load 时也要能绑上;重复绑定同一函数引用会被浏览器去重
const bindExitGesture = () => {
  try {
    iframeEl.contentWindow?.addEventListener("wheel", onFrameWheel, { passive: false });
  } catch { /* 跨域时静默跳过 */ }
};
iframeEl.addEventListener("load", () => {
  bindExitGesture();
  // 房间处于深夜模式时,让屏幕里的页面跟着变暗;白日模式尊重页面自身的主题偏好
  if (themeName === "dark") syncFrameTheme();
});
bindExitGesture();

enterBtn.addEventListener("click", enterScreen);
backBtn.addEventListener("click", leaveScreen);
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!posterViewerEl.hidden) { closePosterViewer(); return; }
  if (mode === "screen") leaveScreen();
});

/* ---------- resize ---------- */
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = homeFov(camera.aspect);
  camera.updateProjectionMatrix();
  resizeWebGL();
  cssRenderer.setSize(innerWidth, innerHeight);
  if (portalHiRes) dockPortalPixels();
  needsRender = true;
});

/* ---------- 加载完成 ---------- */
let markFirstFrame;
const firstFrameReady = new Promise((resolve) => { markFirstFrame = resolve; });
reportLoading(30, "正在布置家具与装饰…");
const propsReady = new Promise((resolve) => {
  if (!visualAssetsQueued) {
    resolve();
    return;
  }
  // 模型与海报可在后台继续加载。不要因个别摆件过慢而卡住入口。
  const finish = () => {
    clearTimeout(timeout);
    visualAssets.onLoad = undefined;
    visualAssets.onProgress = undefined;
    resolve();
  };
  const timeout = setTimeout(finish, 2800);
  visualAssets.onLoad = finish;
}).then(() => reportLoading(80, "正在准备作品集屏幕…"));
const iframeReady = new Promise((resolve) => {
  const frame = iframeEl.contentDocument;
  if (frame?.readyState === "complete" && frame.URL !== "about:blank") {
    resolve();
    return;
  }
  const finish = () => {
    clearTimeout(timeout);
    iframeEl.removeEventListener("load", finish);
    resolve();
  };
  const timeout = setTimeout(finish, 3500);
  iframeEl.addEventListener("load", finish, { once: true });
});

Promise.all([propsReady, iframeReady]).then(() => {
  reportLoading(94, "正在呈现小屋…");
  return firstFrameReady;
}).then(() => {
  enterBtn.disabled = false;
  reportLoading(100, "小屋已准备好。");
  flashStatus("向下滚动进入屏幕,滚到顶再向上滚可退出;唱片机、台灯、墙上海报都可以点一点", 8000);
});

/* ---------- 渲染循环 ---------- */
let previousFrame = performance.now();
const tick = (now) => {
  requestAnimationFrame(tick);
  const dt = Math.min(Math.max(now - previousFrame, 0), 80) / 1000;
  previousFrame = now;

  const previousZoom = zoomCur;
  zoomCur = THREE.MathUtils.damp(zoomCur, zoomTarget, REDUCED_MOTION ? 21 : 5.4, dt);
  if (Math.abs(zoomTarget - zoomCur) < 0.0004) zoomCur = zoomTarget;
  if (mode === "room" && zoomTarget === 1 && zoomCur > 0.988) {
    zoomCur = 1;
    finishEnter();
  }
  setHiRes(mode === "screen" || zoomTarget > 0.45);

  // 鼠标视差,随推近逐渐衰减(reduced-motion 偏好下禁用)
  smooth.x = Math.abs(mouse.x - smooth.x) < 0.003 ? mouse.x : THREE.MathUtils.damp(smooth.x, mouse.x, 4, dt);
  smooth.y = Math.abs(mouse.y - smooth.y) < 0.003 ? mouse.y : THREE.MathUtils.damp(smooth.y, mouse.y, 4, dt);
  const sway = REDUCED_MOTION ? 0 : Math.max(0, 1 - zoomCur * 1.35);
  homeP.set(
    CAM_HOME_POS.x + smooth.x * 0.28 * sway,
    CAM_HOME_POS.y - smooth.y * 0.16 * sway,
    CAM_HOME_POS.z
  );
  dockP.set(SCREEN_CENTER.x, SCREEN_CENTER.y, SCREEN_CENTER.z + screenDockDistance());

  const k = easeInOut(zoomCur);
  homeP.lerp(dockP, k);
  needsRender ||= previousZoom !== zoomCur || camera.position.distanceToSquared(homeP) > 0.00000004;
  camera.position.copy(homeP);
  target.lerpVectors(CAM_HOME_TARGET, SCREEN_CENTER, k);
  camera.lookAt(target);

  // 唱片机:播放时唱片旋转、音符上飘;屏幕模式下音量渐弱不抢注意力
  if (music.sound) {
    const targetVolume = mode === "screen" ? 0.3 : 0.85;
    if (Math.abs(targetVolume - music.vol) > 0.001) {
      music.vol = THREE.MathUtils.damp(music.vol, targetVolume, 3.1, dt);
      music.sound.setVolume(music.vol);
    }
  }
  if (music.sound?.isPlaying) {
    music.disc.rotation.y -= dt * 2.7;
    music.notes.forEach((sp, i) => {
      const t = (sp.userData.t = (sp.userData.t + dt * 0.27) % 1);
      sp.position.set(-0.05 + Math.sin(t * 6 + i * 2.1) * 0.08, 0.15 + t * 0.55, 0);
      sp.material.opacity = Math.sin(Math.PI * t) * 0.9;
    });
    needsRender = true;
  } else if (music.notes[0]?.material.opacity > 0) {
    music.notes.forEach((sp) => (sp.material.opacity = 0));
    needsRender = true;
  }

  if (needsRender) {
    renderer.render(scene, camera);
    cssRenderer.render(scene, camera);
    needsRender = false;
    if (markFirstFrame) {
      markFirstFrame();
      markFirstFrame = null;
    }
  }
};
requestAnimationFrame(tick);
