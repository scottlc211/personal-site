const DURATION = 7.2;
const FRAME_INTERVAL = 1000 / 30;
const ART_WIDTH = 1672;
const ART_HEIGHT = 941;
const HOUSE_X = 836;
const HOUSE_Y = 370;
const FULL_TURN = 2 * Math.PI;
const CAMERA = 1250;
const NIGHT = "#140f14";
const LAUNCH = 5.7;

// 玻璃构件使用夕阳底图的坐标，合拢后的轮廓可以直接对接到同一栋小屋。
const panels = [
  { at: 1.37, from: [-550, -330], tilt: [-1.08, 1.5, -1.1], points: [[604, 313], [836, 144], [836, 167], [626, 331]] },
  { at: 1.59, from: [560, -288], tilt: [1.05, -1.45, 1.04], points: [[836, 144], [1057, 310], [1036, 328], [836, 167]] },
  { at: 1.81, from: [-640, 182], tilt: [-0.78, -1.32, 0.88], points: [[646, 308], [674, 315], [674, 483], [1000, 483], [1000, 507], [646, 507]] },
  { at: 2.01, from: [500, 310], tilt: [1.24, 1.16, -0.72], points: [[1000, 304], [1020, 321], [1020, 507], [1000, 507]] },
  { at: 2.19, from: [164, -400], tilt: [1.32, -1.52, 0.54], points: [[920, 207], [930, 183], [981, 183], [981, 251]] },
];
const rings = [
  { radius: 485, turn: 1.55, pitch: -0.63, yaw: 0.77, phase: -1.2, span: 0.85, color: "#ffd3aa", width: 3.2 },
  { radius: 421, turn: -1.9, pitch: 0.72, yaw: -1.2, phase: 0.7, span: 0.70, color: "#e9a571", width: 1.8 },
  { radius: 353, turn: 2.23, pitch: -1.12, yaw: 0.32, phase: 2.2, span: 0.92, color: "#ffdcb7", width: 1.2 },
];

const ramp = (time, from, to) => Math.max(0, Math.min(1, (time - from) / (to - from)));
const easeOut = (progress) => 1 - (1 - progress) ** 3;
const smooth = (progress) => progress * progress * (3 - 2 * progress);

const path = (ctx, points) => {
  ctx.beginPath();
  const [firstX, firstY] = points[0];
  ctx.moveTo(firstX, firstY);
  for (let index = 1; index < points.length; index++) {
    ctx.lineTo(points[index][0], points[index][1]);
  }
  ctx.closePath();
};

const glow = (ctx, x, y, radius, strength) => {
  if (strength <= 0) return;
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, "#fff2d9");
  light.addColorStop(0.12, "#ffce99");
  light.addColorStop(0.3, "rgba(245, 142, 76, 0.42)");
  light.addColorStop(1, "rgba(245, 142, 76, 0)");
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.fillStyle = light;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
};

const drawGlass = (ctx, time, fade) => {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.shadowColor = "#f9965c";
  for (const { at, from, tilt, points } of panels) {
    if (time < at) continue;
    const progress = ramp(time, at, at + 0.88);
    const remaining = 1 - smooth(progress);
    const [pivotX, pivotY] = points[0];
    const [pitch, yaw, roll] = tilt.map((angle) => angle * remaining);
    const cosPitch = Math.cos(pitch), sinPitch = Math.sin(pitch);
    const cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
    const cosRoll = Math.cos(roll), sinRoll = Math.sin(roll);
    const project = ([x, y], thickness) => {
      const dx = x - pivotX;
      const dy = y - pivotY;
      const flatX = dx * cosYaw + thickness * sinYaw;
      const depth = thickness * cosYaw - dx * sinYaw;
      const flatY = dy * cosPitch - depth * sinPitch;
      const z = dy * sinPitch + depth * cosPitch - 310 * remaining;
      const scale = CAMERA / (CAMERA - z);
      return [
        pivotX + from[0] * remaining + scale * (flatX * cosRoll - flatY * sinRoll),
        pivotY + from[1] * remaining + scale * (flatX * sinRoll + flatY * cosRoll),
      ];
    };
    const front = points.map((point) => project(point, 0));
    const back = points.map((point) => project(point, -18));
    const arrival = easeOut(ramp(progress, 0, 0.34));
    const glint = 1 - ramp(Math.abs(time - at - 0.76), 0, 0.22);
    ctx.globalAlpha = fade * arrival;
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(157, 79, 60, 0.56)";
    front.forEach((point, index) => {
      const next = (index + 1) % points.length;
      path(ctx, [point, front[next], back[next], back[index]]);
      ctx.fill();
    });
    const gradient = ctx.createLinearGradient(front[0][0] - 110, front[0][1] - 230, front[0][0] + 120, front[0][1] + 160);
    gradient.addColorStop(0, "rgba(128, 72, 65, 0.24)");
    gradient.addColorStop(0.52 - progress * 0.18, "rgba(255, 223, 177, 0.54)");
    gradient.addColorStop(1, "rgba(202, 113, 81, 0.23)");
    path(ctx, front);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.lineWidth = 1.4 + glint * 1.6;
    ctx.strokeStyle = "#ffdbb5";
    ctx.shadowBlur = 11 + glint * 12;
    ctx.stroke();
  }
  ctx.restore();
};

const drawOrbits = (ctx, time, fade, front) => {
  const alignment = smooth(ramp(time, 3.14, 4.42));
  const drift = (1 - alignment) * 1.65;
  ctx.save();
  ctx.translate(HOUSE_X, HOUSE_Y);
  ctx.rotate(-0.35);
  ctx.lineCap = "round";
  ctx.shadowColor = "#ffac70";
  ctx.shadowBlur = front ? 11 : 3;
  rings.forEach(({ radius, turn, pitch, yaw, phase, span, color, width }, index) => {
    const sweep = easeOut(ramp(time, 2.65 + index * 0.12, 3.62 + index * 0.15));
    if (sweep === 0) return;
    const angleX = 1.31 + (pitch - 1.31) * (1 - alignment);
    const angleY = yaw * (1 - alignment);
    const cosX = Math.cos(angleX);
    const sinX = Math.sin(angleX);
    const cosY = Math.cos(angleY);
    const sinY = Math.sin(angleY);
    const head = phase - turn * drift;
    const length = FULL_TURN * span * sweep;
    const steps = Math.ceil(78 * sweep);
    ctx.beginPath();
    let drawing = false;
    let tip;
    for (let step = 0; step <= steps; step++) {
      const angle = head + length * (1 - step / steps) * Math.sign(turn);
      const x = radius * Math.cos(angle);
      const y = radius * Math.sin(angle);
      const depth = y * sinX * cosY - x * sinY;
      const scale = CAMERA / (CAMERA - depth);
      const px = (x * cosY + y * sinX * sinY) * scale;
      const py = y * cosX * scale;
      if ((depth >= 0) !== front) {
        drawing = false;
        continue;
      }
      if (drawing) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
      drawing = true;
      if (step === 0) tip = [px, py];
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.globalAlpha = fade * (front ? 0.85 : 0.32);
    ctx.stroke();
    if (tip && front) {
      ctx.beginPath();
      ctx.arc(tip[0], tip[1], width + 0.9, 0, FULL_TURN);
      ctx.fillStyle = "#fff0d3";
      ctx.fill();
    }
  });
  ctx.restore();
};

const drawIgnition = (ctx, time, width, height, x, y) => {
  const opening = smooth(ramp(time, 0.53, 1.48));
  if (opening === 1) return;
  const upperEdge = y * (1 - opening);
  const lowerEdge = y + (height - y) * opening;
  ctx.fillStyle = NIGHT;
  ctx.fillRect(0, 0, width, upperEdge);
  ctx.fillRect(0, lowerEdge, width, height - lowerEdge);

  const edge = easeOut(ramp(time, 0.14, 0.52));
  const halfWidth = width * 0.58 * edge;
  if (halfWidth > 0) {
    const line = ctx.createLinearGradient(x - halfWidth, y, x + halfWidth, y);
    line.addColorStop(0, "rgba(236, 146, 95, 0)");
    line.addColorStop(0.35, "rgba(247, 174, 115, 0.55)");
    line.addColorStop(0.5, "#ffe4bd");
    line.addColorStop(0.65, "rgba(247, 174, 115, 0.55)");
    line.addColorStop(1, "rgba(236, 146, 95, 0)");
    ctx.save();
    ctx.globalAlpha = (1 - opening) * 0.76;
    ctx.fillStyle = line;
    ctx.shadowColor = "#ffac70";
    ctx.shadowBlur = 16;
    ctx.fillRect(x - halfWidth, upperEdge - 0.5, halfWidth * 2, 1);
    ctx.fillRect(x - halfWidth, lowerEdge, halfWidth * 2, 1);
    ctx.restore();
  }
  glow(ctx, x, y, 12 + 34 * edge, easeOut(ramp(time, 0.03, 0.2)) * (1 - opening));
};

export const startRoomBoot = (boot, scene, onComplete) => {
  const canvas = boot.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const wordmark = boot.querySelector(".room-boot__wordmark");
  const letters = [...wordmark.querySelectorAll(".room-boot__title span")];
  const subtitle = wordmark.querySelector(".room-boot__subtitle");
  // 坐标固定，每次播放的光尘走势相同。
  const motes = Array.from({ length: 144 }, (_, index) => ({
    x: ((index * 777 + 101) % 997) / 997 - 0.5,
    y: ((index * 379 + 257) % 991) / 991 - 0.5,
    depth: 0.24 + (index % 17) / 23,
    size: 0.7 + (index % 5) * 0.24,
  }));
  let view;
  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const cover = Math.max(width / ART_WIDTH, height / ART_HEIGHT);
    const cx = width / 2;
    const cy = (height - ART_HEIGHT * cover) / 2 + HOUSE_Y * cover;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const backdrop = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(width, height) * 0.56);
    backdrop.addColorStop(0, "#492c32");
    backdrop.addColorStop(0.45, "#271a22");
    backdrop.addColorStop(1, NIGHT);
    view = { width, height, dpr, cover, cx, cy, backdrop };
    wordmark.style.top = Math.min(cy + 270 * cover, height * 0.78) + "px";
  };

  const draw = (time) => {
    const { width, height, dpr, cover, cx, cy, backdrop } = view;
    const launch = ramp(time, LAUNCH, DURATION);
    const travel = launch * launch;
    const fade = 1 - smooth(ramp(time, LAUNCH, 6.45));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(cx - HOUSE_X * cover, cy - HOUSE_Y * cover);
    ctx.scale(cover, cover);
    const light = smooth(ramp(time, 3.32, 4.22)) * fade;
    if (light > 0) {
      // 玻璃先透出室内灯光，下一镜从这里打开到整幅江景。
      ctx.globalCompositeOperation = "destination-out";
      path(ctx, [[675, 313], [836, 181], [999, 307], [999, 481], [675, 481]]);
      ctx.fillStyle = "#000";
      ctx.globalAlpha = light * 0.94;
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
    drawOrbits(ctx, time, fade, false);
    drawGlass(ctx, time, fade);
    drawOrbits(ctx, time, fade, true);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "#ffdcbb";
    ctx.lineCap = "round";
    const distance = 1 + time * 0.035;
    for (const mote of motes) {
      const near = distance + travel * mote.depth * 3.25;
      const tail = near - travel * mote.depth * 0.57;
      ctx.globalAlpha = mote.depth * (0.52 + travel * 0.3) * (1 - launch ** 4);
      ctx.lineWidth = mote.size;
      ctx.beginPath();
      ctx.moveTo(cx + mote.x * width * tail, cy + mote.y * height * tail);
      ctx.lineTo(cx + mote.x * width * near + 0.3, cy + mote.y * height * near + 0.3);
      ctx.stroke();
    }
    ctx.restore();

    if (launch > 0) {
      const radius = Math.hypot(width, height) * (0.04 + 1.22 * smooth(launch));
      const aperture = ctx.createRadialGradient(cx, cy, radius * 0.6, cx, cy, radius);
      aperture.addColorStop(0, "#000");
      aperture.addColorStop(1, "transparent");
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = aperture;
      ctx.fillRect(0, 0, width, height);
      // 先从屋内揭开，再溶解画面四角，避免交接时残留暗边。
      ctx.globalAlpha = smooth(ramp(launch, 0.73, 0.99));
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
    drawIgnition(ctx, time, width, height, cx, cy);
    scene.style.setProperty("--boot-push", 1 + travel * 0.085);
    wordmark.style.opacity = 1 - smooth(ramp(launch, 0, 0.5));
    wordmark.style.transform = "translateX(-50%) scale(" + (1 + travel * 2) + ")";
    letters.forEach((letter, index) => {
      const at = 4.17 + index * 0.095;
      const entry = easeOut(ramp(time, at, at + 0.54));
      letter.style.opacity = entry;
      letter.style.transform = "translateY(" + (1 - entry) * 24 + "px) rotateX(" + (1 - entry) * -38 + "deg)";
    });
    subtitle.style.opacity = smooth(ramp(time, 4.71, 5.2));
  };

  resize();
  draw(0);
  window.addEventListener("resize", resize);
  const startedAt = performance.now();
  let lastFrame = startedAt;
  let frameId;
  const stop = () => {
    cancelAnimationFrame(frameId);
    window.removeEventListener("resize", resize);
    canvas.width = canvas.height = 0;
  };
  const tick = (now) => {
    const time = (now - startedAt) / 1000;
    if (time >= DURATION) {
      draw(DURATION);
      onComplete();
      return;
    }
    if (now - lastFrame >= FRAME_INTERVAL - 1) {
      draw(time);
      lastFrame = now;
    }
    frameId = requestAnimationFrame(tick);
  };
  frameId = requestAnimationFrame(tick);
  return stop;
};
