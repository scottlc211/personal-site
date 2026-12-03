/* ============================================================
   3D 江景公寓
   - Three.js WebGL 渲染房间、家具与昼夜光照
   - CSS3DRenderer 将 iframe(site.html)对齐到显示器屏幕
   - 「进入屏幕」:相机推进 → 全屏接管 iframe
   ============================================================ */
import * as THREE from "three";
import { CSS3DObject, CSS3DRenderer } from "three/addons/renderers/CSS3DRenderer.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createContactShade, createRoomSurfaces, createWindowView } from "./room-surfaces.js";
import { buildApartment, buildLivingRoom } from "./room-apartment.js";
import { createBridgeTraffic } from "./room-traffic.js";
import { createRiverNightLighting } from "./room-river-night.js";

/* ---------- 常量 ---------- */
// 显示器屏幕可视区(世界单位)与 portal 像素尺寸
const SCREEN_W = 2.32;
const SCREEN_H = 1.368;
const DESK_X = -3.93;
const SCREEN_CENTER = new THREE.Vector3(DESK_X, 2.10, -0.89);
const PORTAL_PX_W = 1280;
const DESK_SURFACE = 1.155;
const CABINET_TOP = 1.18;
const CABINET_X = 6.18;
const CABINET_Z = 0.41;
const POSTER_X = -5.83;

const CAM_HOME_POS = new THREE.Vector3(-1.41, 2.85, 9.67);
const CAM_HOME_TARGET = new THREE.Vector3(0.33, 1.79, 0.33);
const CAM_ENTRY_POS = new THREE.Vector3(-1.75, 2.90, 10.27);
const homeFov = (aspect) => THREE.MathUtils.lerp(75, 49, THREE.MathUtils.smoothstep(aspect, 0.74, 1.60));
const deskPosition = ([x, y, z]) => [DESK_X + x, y, z];

/* ---------- 主题配色 ---------- */
const FINISHES = {
  floor: 0xc1b3a4, wall: 0xcfc0b1, wallSide: 0xb7a694, trim: 0xa4815c,
  stone: 0xd7c9bb, curtain: 0xaaa092, leather: 0x9e613b,
  desk: 0xbb9878, deskDark: 0x342822,
  chair: 0x57473e, chairSeat: 0x9b8476, chairBase: 0x3c3028,
  dark: 0x352a24, screenBezel: 0x231e1b,
  keyboard: 0x53605a, keycap: 0xd6cfc1,
  bookA: 0x8b5344, bookB: 0x515f56, bookC: 0xb1a282,
  cup: 0x667d80, straw: 0xefede5,
  pot: 0x9a7662, soil: 0x4b3b30, leaf: 0x647556, stem: 0x485940,
  nsBody: 0x25292b, nsLeft: 0x477979, nsRight: 0xa95645,
  bin: 0xa6a69a, note: 0xe8e1d1,
  rug: 0xc4b5a4, shelf: 0x66503d,
  drawer: 0x9b785d, drawerDark: 0x604637,
  sofa: 0xcfbfb0, cushion: 0x665449,
  lampBase: 0x6f5c4a, lampShade: 0xffdfb1,
};

const THEMES = {
  classic: {
    label: "落日",
    hemi: 1.92, sky: 0xfff0e9, sun: 1.84, sunColor: 0xffd7a8,
    fill: 0.96, lamp: 2.5, deskLight: 1.8, shadeGlow: 0.53, cove: 1.65, exposure: 1.16,
  },
  dark: {
    label: "夜间",
    hemi: 0.85, sky: 0xccc8df, sun: 0.26, sunColor: 0xb8cef2,
    fill: 0.54, lamp: 7.0, deskLight: 3.7, shadeGlow: 1.05, cove: 3.6, exposure: 1.1,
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
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const REDUCED_MOTION = motionPreference.matches;

// 房间内可交互物件登记表(唱片机/台灯/海报),由 pickInteractive 统一拾取
const interactives = [];
let lampGroup = null;       // 点击台灯可切换日间/夜间灯光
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
  floor: mat("floor", { map: surfaces.floor, bumpMap: surfaces.floor, bumpScale: 0.006, roughness: 0.43 }),
  stone: mat("stone", { map: surfaces.stone, bumpMap: surfaces.stone, bumpScale: 0.007, roughness: 0.44 }),
  curtain: textile("curtain"), leather: mat("leather", { roughness: 0.55 }),
  wall: plaster("wall"), wallSide: plaster("wallSide"), trim: metal("trim"),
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
  rug: textile("rug"), shelf: timber("shelf"),
  drawer: timber("drawer"), drawerDark: timber("drawerDark"),
  sofa: textile("sofa"), cushion: textile("cushion"),
  lampBase: metal("lampBase"),
  lampShade: mat("lampShade", { emissive: 0xffaa5f, side: THREE.DoubleSide }),
};
M.curtain.side = THREE.DoubleSide;

/* ---------- 灯光 ---------- */
const hemi = new THREE.HemisphereLight(0xf4f8ff, 0x928575);
const sun = new THREE.DirectionalLight(0xffedd4);
sun.position.set(5.7, 4.0, -5.40);
sun.target.position.set(-0.70, 0.30, 4.12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -8.1, right: 8.1, top: 7.2, bottom: -7.2, near: 0.5, far: 26 });
sun.shadow.bias = -0.00015;
sun.shadow.normalBias = 0.022;
sun.shadow.radius = 3;

const fill = new THREE.DirectionalLight(0xffe3cd);
fill.position.set(-2.5, 4.5, 5);
const lampLight = new THREE.PointLight(0xffb270, 1, 5.5);
lampLight.position.set(CABINET_X - 0.1, CABINET_TOP + 0.52, CABINET_Z + 0.42);
const deskLight = new THREE.SpotLight(0xffc796, 1, 4, Math.PI / 3, 0.8);
deskLight.position.set(DESK_X, 2.90, -0.39);
deskLight.target.position.set(DESK_X, DESK_SURFACE, 0.53);
const deskDiffuser = new THREE.MeshStandardMaterial({
  color: 0xb9b5aa, emissive: 0xffc68d, roughness: 0.57,
});
const coveGlow = new THREE.MeshBasicMaterial({ color: 0xffd3a3, toneMapped: false });
const coveLights = [[-5.83, 3.7, 0.0], [-2.95, 3.94, -0.04], [0.75, 3.94, -0.04], [4.20, 3.94, -0.04], [5.20, 3.51, 2.84]].map(([x, y, z]) => {
  const light = new THREE.PointLight(0xffc493, 1, 4.2, 2);
  light.position.set(x, y, z);
  scene.add(light);
  return light;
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

/* ---------- 江景与公寓结构 ---------- */
const windowViews = {
  classic: createWindowView(false),
  dark: createWindowView(true),
};
const windowView = new THREE.MeshBasicMaterial({ map: windowViews.classic, toneMapped: false });
const panorama = buildApartment({ scene, meshAt, box, materials: M, windowView, coveGlow });
const traffic = createBridgeTraffic(panorama);
const nightLighting = createRiverNightLighting();
let hasEveningView = false;
const updateWindowView = () => {
  windowView.map = windowViews[themeName];
  panorama.material = themeName === "dark" && nightLighting.ready ? nightLighting.material : windowView;
  traffic.setVisible(themeName === "classic" && hasEveningView);
  traffic.update(0);
  needsRender = true;
};
const riverLoader = new THREE.TextureLoader(visualAssets);
for (const [theme, file] of [["classic", "evening"], ["dark", "night"]]) {
  riverLoader.load(new URL(`../img/river/yingwuzhou-${file}.webp`, import.meta.url).href, (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = surfaces.floor.anisotropy;
    if (theme === "dark") {
      nightLighting.setMap(texture);
    } else {
      hasEveningView = true;
    }
    const fallback = windowViews[theme];
    windowViews[theme] = texture;
    if (themeName === theme) updateWindowView();
    fallback.dispose();
  }, undefined, (error) => console.warn("江景加载失败，使用内置远景", error));
}
riverLoader.load(new URL("../img/river/yingwuzhou-night-lights.webp", import.meta.url).href, (mask) => {
  nightLighting.setMask(mask);
  if (themeName === "dark") updateWindowView();
}, undefined, (error) => console.warn("江景灯光载入失败，使用静态夜景", error));

/* ---------- 内置几何体开关 ----------
 * 用现成 .glb 模型替换某件家具时,把对应开关改为 false,
 * 并在文件末尾的 PROPS 里登记模型(见 README「使用 3D 模型素材」)。 */
const BUILTIN = {
  desk: true, chair: true, monitor: true, keyboard: false, mouse: false,
  note: true, books: true, cup: false, plant: false, console: false,
  bin: true, poster: true, rug: true,
};

/* ---------- 桌子 ---------- */
if (BUILTIN.desk) {
  box(M.shelf, deskPosition([0, 0.54, -0.78]), [3.72, 1.06, 0.58], { radius: 0.032 });
  box(M.stone, deskPosition([0, DESK_SURFACE - 0.042, 0.02]), [3.78, 0.084, 1.64], { radius: 0.036 });
  box(M.trim, deskPosition([0, DESK_SURFACE - 0.079, 0.817]), [3.66, 0.013, 0.017], { radius: 0.005 });
  for (const x of [-1.54, 1.54]) {
    box(M.drawerDark, deskPosition([x, 0.53, -0.13]), [0.52, 1.06, 1.20], { radius: 0.034 });
    for (const y of [0.40, 0.72]) {
      box(M.trim, deskPosition([x, y, 0.473]), [0.42, 0.015, 0.009], { radius: 0.004 });
    }
    contactShade(DESK_X + x, 0.21, 0.85, 0.96);
  }
  box(M.chair, deskPosition([0.13, DESK_SURFACE + 0.006, 0.56]), [1.84, 0.012, 0.49], { radius: 0.005 });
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
  box(M.stone, deskPosition([0, 2.36, -1.075]), [2.76, 2.42, 0.13], { radius: 0.020 });
  box(M.screenBezel, deskPosition([0, SCREEN_CENTER.y, SCREEN_CENTER.z - 0.042]),
    [SCREEN_W + 0.105, SCREEN_H + 0.105, 0.076], { radius: 0.018 });
  box(M.shelf, deskPosition([0, 3.628, -0.90]), [2.89, 0.11, 0.43], { radius: 0.019 });
  box(deskDiffuser, deskPosition([0, 3.569, -0.815]), [2.66, 0.012, 0.032], { shadow: false });
  box(deskDiffuser, deskPosition([0, 1.318, -0.965]), [2.67, 0.016, 0.037], { shadow: false });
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
  box(M.keyboard, deskPosition([-0.1, DESK_SURFACE + 0.028, 0.58]), [1.28, 0.056, 0.37]);
  const cols = 13, rows = 4;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      box(M.keycap,
        deskPosition([-0.1 - 0.555 + 0.0925 * c + 0.02 * (r % 2), DESK_SURFACE + 0.062, 0.442 + 0.082 * r]),
        [0.072, 0.022, 0.062], { shadow: false });
  box(M.keycap, deskPosition([-0.1, DESK_SURFACE + 0.062, 0.442 + 0.082 * 4 - 0.02]), [0.5, 0.022, 0.06], { shadow: false }); // 空格
}
if (BUILTIN.mouse) {
  const mouse = box(M.dark, deskPosition([0.92, DESK_SURFACE + 0.035, 0.55]), [0.155, 0.062, 0.24]);
  mouse.rotation.y = -0.22;
}
if (BUILTIN.note) {
  const note = box(M.note, deskPosition([-1.18, DESK_SURFACE + 0.006, 0.62]), [0.24, 0.008, 0.24], { shadow: false });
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
    book.position.fromArray(deskPosition([-1.5, y + h / 2, 0.44]));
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
  cyl(M.cup, deskPosition([-0.9, DESK_SURFACE + 0.115, 0.56]), [0.088, 0.072, 0.23, 18]);
  const straw = cyl(M.straw, deskPosition([-0.87, DESK_SURFACE + 0.3, 0.54]), [0.012, 0.012, 0.24, 8], { shadow: false });
  straw.rotation.z = -0.35;
  const lemon = cyl(M.keycap, deskPosition([-0.975, DESK_SURFACE + 0.21, 0.58]), [0.05, 0.05, 0.014, 12], { shadow: false });
  lemon.rotation.x = Math.PI / 2;
  lemon.rotation.z = 0.4;
}

/* ---------- 盆栽 ---------- */
if (BUILTIN.plant) {
  cyl(M.pot, deskPosition([1.38, DESK_SURFACE + 0.085, 0.02]), [0.105, 0.082, 0.17, 16]);
  cyl(M.soil, deskPosition([1.38, DESK_SURFACE + 0.172, 0.02]), [0.095, 0.095, 0.012, 16], { shadow: false });
  cyl(M.stem, deskPosition([1.38, DESK_SURFACE + 0.28, 0.02]), [0.013, 0.016, 0.22, 8]);
  const leafGeo = new THREE.SphereGeometry(0.085, 10, 8);
  [[1.3, 0.44, 0.02, 0.9], [1.46, 0.47, 0.06, 1.1], [1.38, 0.52, -0.04, 0.8]].forEach(([x, y, z, s]) => {
    const leaf = new THREE.Mesh(leafGeo, M.leaf);
    leaf.position.fromArray(deskPosition([x, DESK_SURFACE + y, z]));
    leaf.scale.set(s, s * 0.62, s * 0.75);
    leaf.castShadow = true;
    scene.add(leaf);
  });
}

/* ---------- 游戏机(平放,双色手柄) ---------- */
if (BUILTIN.console) {
  const g = new THREE.Group();
  g.position.fromArray(deskPosition([1.42, DESK_SURFACE, 0.28]));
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
  g.position.set(DESK_X + 0.20, 0, 1.71);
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
  cyl(M.bin, deskPosition([-1.12, 0.225, 0.24]), [0.155, 0.123, 0.45, 32], { open: true });
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.123, 32), M.bin);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.fromArray(deskPosition([-1.12, 0.012, 0.24]));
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
  poster.position.set(POSTER_X, 2.39, -0.977);
  poster.receiveShadow = true;
  scene.add(poster);
  posterMesh = poster;
  posterSrc = () => cv.toDataURL("image/png");      // 默认导出内置手绘海报
  const frameGroup = new THREE.Group();
  poster.add(frameGroup);
  box(M.shelf, [POSTER_X, 2.37, -1.10], [1.27, 1.60, 0.16], { radius: 0.025, shadow: false });
  box(M.screenBezel, [0, 0, -0.024], [1.00, POSTER_H + 0.08, 0.042], { parent: frameGroup, radius: 0.009 });
  for (const x of [-0.48, 0.48]) {
    box(M.dark, [x, 0, 0.006], [0.038, POSTER_H + 0.08, 0.039], { parent: frameGroup, radius: 0.006 });
  }
  for (const y of [-(POSTER_H + 0.04) / 2, (POSTER_H + 0.04) / 2]) {
    box(M.dark, [0, y, 0.006], [1.0, 0.038, 0.039], { parent: frameGroup, radius: 0.006 });
  }
  box(M.trim, [POSTER_X, 3.13, -0.95], [0.83, 0.040, 0.13], { radius: 0.014 });
  box(coveGlow, [POSTER_X, 3.106, -0.92], [0.74, 0.012, 0.044], { shadow: false });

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

/* ---------- 暖光展示柜 ---------- */
{
  const gx = -2.18;
  box(M.shelf, [gx, 2.06, -1.02], [0.75, 3.18, 0.21], { radius: 0.026 });
  for (const x of [gx - 0.37, gx + 0.37]) {
    box(M.drawerDark, [x, 2.06, -0.83], [0.07, 3.18, 0.47], { radius: 0.018 });
  }
  for (const [i, y] of [0.52, 1.16, 1.84, 2.49, 3.13, 3.62].entries()) {
    box(M.drawerDark, [gx, y, -0.83], [0.73, 0.075, 0.46], { radius: 0.013 });
    if (i > 0) box(coveGlow, [gx, y - 0.041, -0.64], [0.63, 0.016, 0.018], { shadow: false });
    if (i === 5) continue;
    for (let j = 0; j < 3; j++) {
      const h = 0.20 + (i + j * 2) % 5 * 0.037;
      box([M.note, M.bookB, M.bookA][(i + j) % 3], [gx - 0.23 + j * 0.07, y + 0.043 + h / 2, -0.79],
        [0.055, h, 0.19], { radius: 0.006, ry: j * 0.1 });
    }
    cyl(i % 2 ? M.pot : M.stone, [gx + 0.17, y + 0.148, -0.79],
      [0.065 + i % 2 * 0.030, 0.084, 0.22, 20], { shadow: false });
  }
}

/* ---------- 五斗柜 + 台灯(右墙) ---------- */
{
  const CX = CABINET_X, CZ = CABINET_Z;
  const g = new THREE.Group();
  g.position.set(CX, 0, CZ);
  g.rotation.y = -Math.PI / 2;               // 面朝 -x(房间内)
  const cbox = (material, pos, size, radius) => box(material, pos, size, { parent: g, radius });
  cbox(M.drawerDark, [0, 0.62, 0], [1.59, 1.027, 0.56], 0.039);
  cbox(M.drawer, [0, CABINET_TOP - 0.025, 0], [1.68, 0.05, 0.66], 0.024);
  for (const x of [-0.77, 0.77]) {
    cbox(M.drawer, [x, 0.62, 0], [0.079, 1.03, 0.635], 0.016);
    for (const z of [-0.23, 0.23]) {
      cbox(M.deskDark, [x * 0.86, 0.082, z], [0.093, 0.164, 0.093], 0.026);
    }
  }
  for (const y of [0.28, 0.618, 0.955]) {
    cbox(M.drawer, [0, y, 0.292], [1.435, 0.32, 0.063], 0.02);
    cbox(M.trim, [0, y + 0.067, 0.337], [0.36, 0.022, 0.035], 0.01);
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
  g.position.set(CABINET_X, CABINET_TOP, CABINET_Z - 0.15);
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
  tip: () => (themeName === "classic" ? "点击切换江畔夜景" : "点击切换落日江景"),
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

/* ---------- 开放式客厅 ---------- */
const rugMaterial = BUILTIN.rug ? textile("rug") : null;
if (rugMaterial) rugMaterial.map = surfaces.rug;
buildLivingRoom({ scene, box, cyl, meshAt, materials: M, rugMaterial, coveGlow, contactShade });

/* ---------- 可选:加载现成 .glb 模型素材 ----------
 * 1. 把模型放到 assets/models/(推荐 CC0 素材:Poly Pizza、Kenney、Quaternius)
 * 2. 在下方 PROPS 登记:url、position(落点)、targetSize(最长边,世界单位,桌高≈1.155)
 * 3. 把 BUILTIN 里对应的内置几何体关掉
 * 示例:
 *   { url: "assets/models/keyboard.glb", position: deskPosition([-0.1, DESK_SURFACE, 0.58]),
 *     targetSize: 1.3, rotationY: 0, alignBottom: true },
 */
const PROPS = [
  {
    url: "assets/models/Keyboard.glb",
    position: deskPosition([-0.1, DESK_SURFACE, 0.58]),
    targetSize: 1.3,
  },
  {
    url: "assets/models/Cup.glb",
    position: deskPosition([-0.9, DESK_SURFACE, 0.56]),
    targetSize: 0.26,
  },
  {
    url: "assets/models/Plant.glb",
    position: deskPosition([1.28, DESK_SURFACE, 0.08]),
    targetHeight: 0.55,
  },
  {
    url: "assets/models/Switch.glb",
    position: deskPosition([1.59, DESK_SURFACE, 0.38]),
    targetSize: 0.44,
    rotationY: 2.7,                         // 屏幕面转向相机
  },
  {
    url: "assets/models/mouse.glb",
    position: deskPosition([0.92, DESK_SURFACE, 0.55]),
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
  coveLights.forEach((light) => { light.intensity = t.cove; });
  coveGlow.color.set(name === "dark" ? 0xffc28a : 0xffddb6);
  M.lampShade.emissiveIntensity = t.shadeGlow;
  deskDiffuser.emissiveIntensity = t.shadeGlow * 1.3;
  renderer.toneMappingExposure = t.exposure;
  updateWindowView();
  document.body.classList.toggle("theme-dark", name === "dark");
  styleBtn.textContent = `灯光 · ${t.label}`;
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
let introStarted;
const introDuration = 1280;
// 开场短片和资源并行加载，在遮罩真正揭开时才开始移动镜头。
window.addEventListener("room:reveal", () => {
  introStarted = performance.now();
  flashStatus("向下滚动进入屏幕,滚到顶再向上滚可退出;唱片机、台灯、墙上海报都可以点一点", 8000);
}, { once: true });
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
  reportLoading(100, "小屋已准备好。");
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
  const introProgress = motionPreference.matches ? 1 : THREE.MathUtils.clamp((now - (introStarted ?? now)) / introDuration, 0, 1);
  const entryWeight = (1 - THREE.MathUtils.smoothstep(introProgress, 0, 1)) * (1 - zoomCur);
  homeP.set(
    CAM_HOME_POS.x + smooth.x * 0.28 * sway,
    CAM_HOME_POS.y - smooth.y * 0.16 * sway,
    CAM_HOME_POS.z
  );
  homeP.lerp(CAM_ENTRY_POS, entryWeight);
  dockP.set(SCREEN_CENTER.x, SCREEN_CENTER.y, SCREEN_CENTER.z + screenDockDistance());

  const k = easeInOut(zoomCur);
  homeP.lerp(dockP, k);
  needsRender ||= previousZoom !== zoomCur || camera.position.distanceToSquared(homeP) > 0.00000004;
  camera.position.copy(homeP);
  target.lerpVectors(CAM_HOME_TARGET, SCREEN_CENTER, k);
  camera.lookAt(target);

  // 阅读作品集、查看海报或切换到后台时暂停窗景动画。
  if (!motionPreference.matches && !document.hidden && mode === "room" &&
      zoomCur < 0.46 && posterViewerEl.hidden && !enterBtn.disabled) {
    if (themeName === "classic" && traffic.update(dt)) needsRender = true;
    if (themeName === "dark" && nightLighting.ready && nightLighting.update(dt)) needsRender = true;
  }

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
