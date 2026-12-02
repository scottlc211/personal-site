import * as THREE from "three";

const WIDTH = 1280;
const HEIGHT = 757;
const TRAFFIC_TOP = 463;
const FRAME_INTERVAL = 1 / 30;

// 用落日底图的坐标标定两条车道。靠镜头的一侧向右驶离，另一侧向左驶近。
const ROAD = [
  // x, 远侧车道 y, 近侧车道 y, 桥面宽度
  [-34, 755, 790, 52], [0, 746, 780, 51], [150, 708, 739, 48],
  [300, 668, 696, 45], [450, 628, 652, 41], [600, 587, 609, 37],
  [750, 550, 567, 30], [900, 511, 524, 25], [1020, 486, 492, 15],
];
const ROAD_START = ROAD[0][0];
const ROAD_END = ROAD[ROAD.length - 1][0];
const LANES = [
  { column: 1, direction: -1, duration: 57, phases: [0.13, 0.36, 0.60, 0.84] },
  { column: 2, direction: 1, duration: 53, phases: [0.19, 0.46, 0.76] },
];
const PAINT = ["#dedbd1", "#8b9ba0", "#bca992", "#657080", "#a66859"];
const TOWERS = [
  [[368, 594], [432, 584], [438, 616], [425, 625], [369, 639]],
  [[555, 567], [602, 565], [604, 626], [586, 640], [547, 636], [553, 621]],
  [[996, 470], [1013, 470], [1013, 503], [996, 504]],
];

const pointOnLane = (x, column) => {
  const index = ROAD.findIndex(([endX], i) => i > 0 && x <= endX);
  const start = ROAD[index - 1];
  const end = ROAD[index];
  const t = (x - start[0]) / (end[0] - start[0]);
  return {
    y: THREE.MathUtils.lerp(start[column], end[column], t),
    angle: Math.atan2(end[column] - start[column], end[0] - start[0]),
    scale: THREE.MathUtils.lerp(start[3], end[3], t) / 51,
  };
};

export const createBridgeTraffic = (panorama) => {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT - TRAFFIC_TOP;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const { width, height } = panorama.geometry.parameters;
  const stripHeight = height * canvas.height / HEIGHT;
  const overlay = new THREE.Mesh(new THREE.PlaneGeometry(width, stripHeight), new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, toneMapped: false,
  }));
  overlay.position.set(0, (stripHeight - height) / 2, 0.002);
  overlay.visible = false;
  panorama.add(overlay);

  // 按桥塔轮廓裁切车身，车辆经过时会逐渐被塔身遮住。
  const visibleRoad = new Path2D();
  visibleRoad.rect(0, TRAFFIC_TOP, WIDTH, canvas.height);
  for (const [first, ...rest] of TOWERS) {
    visibleRoad.moveTo(...first);
    rest.forEach(([x, y]) => visibleRoad.lineTo(x, y));
    visibleRoad.closePath();
  }

  let elapsed = 0;
  let sincePaint = FRAME_INTERVAL;

  const drawVehicle = (x, lane, variant) => {
    const { y, angle, scale } = pointOnLane(x, lane.column);
    const length = (variant === 1 ? 21 : 16) * scale;
    const width = length * 0.37;
    ctx.save();
    ctx.globalAlpha = 1 - THREE.MathUtils.smoothstep(x, ROAD_END - 44, ROAD_END);
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(lane.direction, 1);
    ctx.fillStyle = "rgba(33,29,28,.54)";
    ctx.fillRect(-length * 0.46, -width * 0.22, length * 0.96, width * 0.76);
    ctx.fillStyle = PAINT[variant % PAINT.length];
    ctx.beginPath();
    ctx.roundRect(-length * 0.5, -width * 0.61, length, width, width * 0.22);
    ctx.fill();
    ctx.fillStyle = "#4f5960";
    ctx.beginPath();
    ctx.moveTo(-length * 0.29, -width * 0.49);
    ctx.lineTo(length * 0.17, -width * 0.49);
    ctx.lineTo(length * 0.25, width * 0.11);
    ctx.lineTo(-length * 0.31, width * 0.11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  return {
    setVisible(visible) { overlay.visible = visible; },
    update(dt) {
      if (!overlay.visible) return false;
      elapsed += dt;
      sincePaint += dt;
      if (sincePaint < FRAME_INTERVAL) return false;
      sincePaint %= FRAME_INTERVAL;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(0, -TRAFFIC_TOP);
      ctx.clip(visibleRoad, "evenodd");
      LANES.forEach((lane, laneIndex) => {
        lane.phases.forEach((offset, index) => {
          const phase = THREE.MathUtils.euclideanModulo(offset + elapsed * lane.direction / lane.duration, 1);
          // 用透视关系换算屏幕位移，近处移动较快，远处逐渐缩短步长。
          const perspective = 2.3 * phase / (1 + 1.3 * phase);
          const x = THREE.MathUtils.lerp(ROAD_START, ROAD_END, perspective);
          drawVehicle(x, lane, index + laneIndex * 3);
        });
      });
      ctx.restore();
      texture.needsUpdate = true;
      return true;
    },
  };
};
