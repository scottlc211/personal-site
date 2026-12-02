import * as THREE from "three";

// 使用固定种子生成微纹理，避免刷新时改变木纹或布料表面。
const seededRandom = (seed) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

const canvasTexture = (width, height, paint, { color = true, repeat } = {}) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...repeat);
  }
  return texture;
};

// 中性的灰度贴图允许同一块木材保留纹理并适配不同光线。
const woodTexture = () => canvasTexture(1024, 512, (ctx, w, h) => {
  const random = seededRandom(24);
  ctx.fillStyle = "#e0e0e0";
  ctx.fillRect(0, 0, w, h);
  for (let line = 0; line < h * 1.5; line++) {
    const baseline = 2 + random() * (h - 4);
    const phase = random() * Math.PI * 2;
    const bend = 0.3 + random() * 3.7;
    ctx.strokeStyle = line % 3 === 0 ? "rgba(255,255,255,.17)" : `rgba(69,55,42,${0.05 + random() * 0.12})`;
    ctx.lineWidth = 0.3 + random() * 0.9;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const wave = Math.sin(x / w * Math.PI * 4 + phase) + Math.sin(x / w * Math.PI * 10 + phase) * 0.35;
      const py = baseline + bend * wave;
      if (x === 0) ctx.moveTo(x, py); else ctx.lineTo(x, py);
    }
    ctx.stroke();
  }
});

const stoneTexture = (tile = false) => canvasTexture(512, 512, (ctx, w, h) => {
  const random = seededRandom(241);
  ctx.fillStyle = "#dedbd6";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 110; i++) {
    const x = random() * w, y = random() * h;
    const radius = 10 + random() * 91;
    const mineral = ctx.createRadialGradient(x, y, 0, x, y, radius);
    mineral.addColorStop(0, i % 4 ? "rgba(138,132,127,.10)" : "rgba(255,255,255,.29)");
    mineral.addColorStop(1, "rgba(170,162,154,0)");
    ctx.fillStyle = mineral;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  ctx.filter = "blur(0.8px)";
  for (let i = 0; i < 21; i++) {
    const start = -h / 3 + random() * h * 1.7;
    const drift = 40 + random() * 110;
    const curve = random() * 31;
    ctx.lineWidth = 0.6 + random() * 3;
    ctx.strokeStyle = i % 3 ? "rgba(112,106,100,.17)" : "rgba(255,255,255,.38)";
    ctx.beginPath();
    ctx.moveTo(0, start);
    for (let x = 8; x <= w; x += 8) {
      const t = x / w;
      ctx.lineTo(x, start + drift * t + Math.sin(t * 9 + i) * curve + (random() - 0.5) * 6);
    }
    ctx.stroke();
  }
  ctx.filter = "none";
  if (tile) {
    ctx.strokeStyle = "rgba(95,87,81,.62)";
    ctx.lineWidth = 2.8;
    ctx.strokeRect(0, 0, w, h);
  }
}, { repeat: tile ? [8, 7] : undefined });

const surfaceGrain = (weave) => canvasTexture(128, 128, (ctx, w, h) => {
  const random = seededRandom(44);
  const pixels = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const grain = weave ? ((x + Math.floor(y / 2) * 2) % 4 < 2 ? 23 : -16) : 0;
      const tone = 128 + grain + (random() - 0.5) * 66;
      pixels.data.set([tone, tone, tone, 255], i);
    }
  }
  ctx.putImageData(pixels, 0, 0);
}, { color: false, repeat: weave ? [5, 5] : [13, 9] });

const rugTexture = () => canvasTexture(512, 384, (ctx, w, h) => {
  const random = seededRandom(96);
  ctx.fillStyle = "#d9d4c9";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 4; i++) {
    const inset = 18 + i * 4;
    ctx.strokeStyle = i === 0 || i === 3 ? "#85877d" : "#aba99d";
    ctx.lineWidth = i === 0 ? 2 : 1;
    ctx.strokeRect(inset, inset, w - 2 * inset, h - 2 * inset);
  }
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 3) {
      ctx.fillStyle = random() > 0.49 ? "rgba(255,255,255,.19)" : "rgba(62,58,49,.13)";
      ctx.fillRect(x + y % 3, y, 2, 1);
    }
  }
});

export const createRoomSurfaces = (anisotropy) => {
  const surfaces = {
    floor: stoneTexture(true),
    stone: stoneTexture(),
    wood: woodTexture(),
    plaster: surfaceGrain(false),
    weave: surfaceGrain(true),
    rug: rugTexture(),
  };
  Object.values(surfaces).forEach((map) => { map.anisotropy = anisotropy; });
  return surfaces;
};

// 窗后的远景使用低对比度的山脊和林线，深度由窗框及窗洞提供。
export const createWindowView = (night) => canvasTexture(768, 640, (ctx, w, h) => {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.78);
  sky.addColorStop(0, night ? "#17273d" : "#829dab");
  sky.addColorStop(0.54, night ? "#30405a" : "#c3d2d2");
  sky.addColorStop(1, night ? "#8a7c86" : "#ece3ca");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.23, h * 0.42, 0, w * 0.23, h * 0.42, w * 0.37);
  glow.addColorStop(0, night ? "#899bb94a" : "#fff4d4b0");
  glow.addColorStop(1, "#ffffff00");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const random = seededRandom(48);
  const ridges = night ? ["#616675", "#404e5f", "#303e4a", "#233039"] : ["#a5aeaa", "#849a97", "#647f77", "#526b61"];
  ridges.forEach((color, layer) => {
    const points = [];
    for (let x = 0; x <= w; x += 6) {
      const wave = Math.sin(x * 0.008 + layer * 1.6) * 25 + Math.sin(x * 0.017 - layer) * 16;
      points.push([x, h * (0.58 + layer * 0.084) + wave + random() * (4 + layer * 2)]);
    }
    ctx.beginPath();
    points.forEach(([x, y], index) => {
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (layer < 2) return;

    points.forEach(([x, y]) => {
      const height = 5 + random() * (layer * 8);
      const spread = height * (0.13 + random() * 0.15);
      ctx.beginPath();
      ctx.moveTo(x, y - height * 0.75);
      ctx.lineTo(x - spread, y + 4);
      ctx.lineTo(x + spread, y + 4);
      ctx.fill();
    });
  });
});

export const createContactShade = () => canvasTexture(64, 64, (ctx) => {
  const gradient = ctx.createRadialGradient(32, 32, 3, 32, 32, 32);
  gradient.addColorStop(0, "rgba(28,24,20,.54)");
  gradient.addColorStop(0.58, "rgba(28,24,20,.26)");
  gradient.addColorStop(1, "rgba(28,24,20,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
});
