import * as THREE from "three";

export const APARTMENT = {
  left: -6.62, right: 6.75, back: -1.15, front: 12.8, height: 4.42,
  glassLeft: -1.70, glassRight: 6.51, glassBottom: 0.09, glassTop: 3.94,
};

export const buildApartment = ({ scene, meshAt, box, materials: M, windowView, coveGlow }) => {
  const { left, right, back, front, height, glassLeft, glassRight, glassBottom, glassTop } = APARTMENT;
  const width = right - left;
  const depth = front - back;
  const centerX = (left + right) / 2;
  const centerZ = (back + front) / 2;
  const glassCenter = (glassLeft + glassRight) / 2;
  const glassWidth = glassRight - glassLeft;
  const glassHeight = glassTop - glassBottom;

  const floor = meshAt(scene, new THREE.PlaneGeometry(width + 0.02, depth), M.floor, [centerX, 0, centerZ], false);
  floor.rotation.x = -Math.PI / 2;
  box(M.wall, [centerX, height + 0.06, centerZ], [width, 0.12, depth], { shadow: false });
  for (const x of [left - 0.062, right + 0.062]) {
    box(M.wallSide, [x, height / 2, centerZ], [0.12, height, depth], { shadow: false });
  }
  box(M.drawerDark, [(left + glassLeft) / 2, height / 2, back - 0.076],
    [glassLeft - left, height, 0.152]);
  box(M.wallSide, [(glassRight + right) / 2, height / 2, back - 0.076],
    [right - glassRight, height, 0.152]);
  box(M.wall, [glassCenter, (height + glassTop) / 2, back - 0.076],
    [glassWidth, height - glassTop, 0.152]);
  box(M.stone, [glassCenter, glassBottom / 2, back + 0.015],
    [glassWidth, glassBottom, 0.45], { radius: 0.021 });

  // 整面玻璃共享同一张远景。平面位于窗框外侧，移动镜头时窗框会产生视差。
  const panorama = meshAt(scene, new THREE.PlaneGeometry(glassWidth + 1.32, glassHeight + 0.56),
    windowView, [glassCenter + 0.12, (glassTop + glassBottom) / 2, back - 0.53], false);
  panorama.receiveShadow = false;
  const frameZ = back - 0.02;
  for (const y of [glassBottom + 0.035, glassTop - 0.037]) {
    box(M.screenBezel, [glassCenter, y, frameZ], [glassWidth, 0.075, 0.115]);
  }
  for (let i = 0; i <= 5; i++) {
    const x = glassLeft + glassWidth * i / 5;
    const profile = i === 0 || i === 5 ? 0.092 : 0.041;
    box(M.screenBezel, [x, (glassBottom + glassTop) / 2, frameZ], [profile, glassHeight, 0.13]);
  }

  // 纱帘在两端成束。相位与厚度的变化表现出真实折布。
  const curtain = new THREE.BufferGeometry();
  const positions = [], indices = [], coordinates = [];
  const steps = 56;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = (t - 0.5) * 0.62;
    const z = Math.cos(t * Math.PI * 14) * 0.058;
    positions.push(x * 1.10, 0, z * 1.12, x * 0.93, glassTop - 0.13, z);
    coordinates.push(t, 0, t, 1);
    if (i < steps) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  curtain.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  curtain.setAttribute("uv", new THREE.Float32BufferAttribute(coordinates, 2));
  curtain.setIndex(indices);
  curtain.computeVertexNormals();
  for (const x of [glassLeft + 0.15, glassRight - 0.13]) {
    meshAt(scene, curtain, M.curtain, [x, 0.045, back + 0.13]);
  }

  // 无主灯吊顶。外圈降板遮住发光条，灯带只在内缘露出细线。
  for (const [z, inside] of [[back + 0.28, 1], [front - 0.28, -1]]) {
    box(M.wall, [centerX, 4.105, z], [width, 0.22, 0.56], { radius: 0.055, shadow: false });
    box(coveGlow, [centerX, 4.232, z + inside * 0.254], [width - 0.33, 0.033, 0.046], { shadow: false });
  }
  for (const [x, inside] of [[left + 0.29, 1], [right - 0.29, -1]]) {
    box(M.wall, [x, 4.105, centerZ], [0.58, 0.22, depth - 0.53], { radius: 0.055, shadow: false });
    box(coveGlow, [x + inside * 0.266, 4.232, centerZ], [0.036, 0.033, depth - 0.9], { shadow: false });
    box(M.stone, [x - inside * 0.265, 0.063, centerZ], [0.040, 0.13, depth], { shadow: false });
  }

  const trim = new THREE.CylinderGeometry(0.084, 0.084, 0.028, 18);
  const lens = new THREE.CircleGeometry(0.054, 18);
  for (const z of [0.22, 3.57, 7.10]) {
    for (const x of [-4.95, -1.2, 2.15, 5.55]) {
      meshAt(scene, trim, M.screenBezel, [x, height - 0.018, z], false);
      meshAt(scene, lens, coveGlow, [x, height - 0.036, z], false).rotation.x = Math.PI / 2;
    }
  }
  return panorama;
};

// 圆弧坐垫与靠背使用同一圆心，分段缝隙和倒角在近处也可见。
const upholsteryArc = (inner, outer, from, to, depth, bevel) => {
  const shape = new THREE.Shape();
  const steps = Math.max(5, Math.ceil((to - from) * 19));
  for (let i = 0; i <= steps; i++) {
    const angle = from + (to - from) * i / steps;
    const x = Math.sin(angle) * outer, y = -Math.cos(angle) * outer;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const angle = from + (to - from) * i / steps;
    shape.lineTo(Math.sin(angle) * inner, -Math.cos(angle) * inner);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, steps: 1,
  });
};

export const buildLivingRoom = ({ scene, box, cyl, meshAt, materials: M, rugMaterial, coveGlow, contactShade }) => {
  const rugX = 2.08, rugZ = 2.65;
  const hasRug = rugMaterial !== null;
  const furnishingY = hasRug ? 0.027 : 0;
  if (hasRug) {
    box(M.rug, [rugX, 0.013, rugZ], [6.65, 0.024, 4.65], { shadow: false, radius: 0.009 });
    const rug = meshAt(scene, new THREE.PlaneGeometry(6.63, 4.63), rugMaterial, [rugX, 0.026, rugZ], false);
    rug.rotation.x = -Math.PI / 2;
  }
  const sofaX = 1.40, sofaZ = 1.35;
  const arc = (material, inner, outer, from, to, y, height, bevel) => {
    const cushion = meshAt(scene, upholsteryArc(inner, outer, from, to, height, bevel),
      material, [sofaX, y + furnishingY, sofaZ]);
    cushion.rotation.x = -Math.PI / 2;
  };
  arc(M.dark, 2.02, 3.01, -0.93, 0.82, 0.045, 0.12, 0.034);
  arc(M.sofa, 1.96, 3.04, -0.96, 0.85, 0.195, 0.24, 0.085);
  const breakpoints = [-0.96, -0.51, -0.05, 0.40, 0.85];
  for (let i = 0; i < breakpoints.length - 1; i++) {
    const from = breakpoints[i] + 0.015, to = breakpoints[i + 1] - 0.015;
    arc(M.sofa, 1.98, 2.79, from, to, 0.455, 0.115, 0.046);
    arc(M.sofa, 2.78, 3.035, from, to, 0.50, 0.40, 0.046);
  }
  const cushion = box(M.cushion, [-0.48, 0.78 + furnishingY, 2.93], [0.47, 0.41, 0.20], { radius: 0.098, ry: -0.6 });
  cushion.rotation.x = 0.26;
  contactShade(1.4, 3.91, 5.23, 1.80, furnishingY + 0.003);

  const tableX = 1.66, tableZ = 2.06;
  const tableY = furnishingY + 0.42;
  box(M.stone, [tableX, tableY, tableZ], [1.90, 0.095, 1.16], { radius: 0.046, ry: -0.13 });
  box(M.deskDark, [tableX, furnishingY + 0.18, tableZ], [1.37, 0.35, 0.71], { radius: 0.095, ry: -0.13 });
  box(M.bookB, [tableX + 0.44, tableY + 0.067, tableZ + 0.09], [0.37, 0.036, 0.31], { radius: 0.012, ry: 0.21 });
  box(M.note, [tableX + 0.40, tableY + 0.091, tableZ + 0.08], [0.31, 0.018, 0.24], { radius: 0.008, ry: 0.32 });
  cyl(M.trim, [tableX - 0.44, tableY + 0.055, tableZ + 0.10], [0.16, 0.16, 0.021, 30]);
  cyl(M.pot, [tableX - 0.12, tableY + 0.18, tableZ - 0.12], [0.081, 0.12, 0.265, 30]);
  addLeaves(scene, meshAt, cyl, M, [tableX - 0.12, tableY + 0.25, tableZ - 0.12], 0.48);
  contactShade(tableX, tableZ, 2.35, 1.65, furnishingY + 0.004);

  // 河景边的焦糖色单椅，以及右侧的石材餐桌和细杆吊灯。
  const armchair = new THREE.Group();
  armchair.position.set(3.92, furnishingY, 1.10);
  armchair.rotation.y = -0.41;
  scene.add(armchair);
  const chair = (material, position, size, radius) => box(material, position, size, { parent: armchair, radius });
  chair(M.leather, [0, 0.52, 0], [0.96, 0.28, 0.86], 0.13);
  chair(M.leather, [0, 0.82, -0.34], [0.95, 0.84, 0.25], 0.12).rotation.x = -0.21;
  for (const x of [-0.43, 0.43]) {
    chair(M.leather, [x, 0.69, 0.04], [0.16, 0.23, 0.70], 0.073);
    for (const z of [-0.29, 0.30]) {
      chair(M.deskDark, [x * 0.83, 0.21, z], [0.046, 0.43, 0.052], 0.019).rotation.z = -x * 0.44;
    }
  }
  const diningX = 5.20, diningZ = 2.84;
  cyl(M.stone, [diningX, 1.02, diningZ], [0.92, 0.90, 0.096, 60]);
  cyl(M.shelf, [diningX, 0.53, diningZ], [0.35, 0.44, 0.95, 40]);
  cyl(M.trim, [diningX, 0.04, diningZ], [0.46, 0.46, 0.075, 40]);
  cyl(M.pot, [diningX, 1.22, diningZ], [0.087, 0.13, 0.31, 30]);
  addLeaves(scene, meshAt, cyl, M, [diningX, 1.34, diningZ], 0.66);
  for (const z of [diningZ - 0.84, diningZ + 0.81]) {
    const inward = z < diningZ ? 1 : -1;
    const chairZ = z - inward * 0.14;
    box(M.sofa, [diningX - 0.59, 0.58, chairZ], [0.61, 0.14, 0.61], { radius: 0.061 });
    box(M.sofa, [diningX - 0.59, 0.82, chairZ - inward * 0.26], [0.61, 0.52, 0.14], { radius: 0.066 });
    for (const x of [diningX - 0.80, diningX - 0.38]) {
      for (const dz of [-0.21, 0.21]) {
        cyl(M.deskDark, [x, 0.26, chairZ + dz], [0.034, 0.022, 0.52, 12]);
      }
    }
  }
  for (const x of [diningX - 0.38, diningX + 0.38]) {
    cyl(M.trim, [x, 3.99, diningZ], [0.012, 0.012, 0.83, 12], { shadow: false });
  }
  box(M.trim, [diningX, 3.58, diningZ], [1.37, 0.06, 0.25], { radius: 0.026, shadow: false });
  box(coveGlow, [diningX, 3.548, diningZ], [1.20, 0.012, 0.18], { radius: 0.004, shadow: false });

  cyl(M.stone, [-1.30, 0.23, 0.23], [0.29, 0.245, 0.46, 40]);
  cyl(M.soil, [-1.30, 0.46, 0.23], [0.26, 0.26, 0.022, 28]);
  addLeaves(scene, meshAt, cyl, M, [-1.30, 0.45, 0.23], 2.05);
};

const addLeaves = (scene, meshAt, cyl, M, [x, y, z], height) => {
  const leafShape = new THREE.SphereGeometry(1, 10, 7);
  for (let i = 0; i < 8; i++) {
    const angle = i * 2.39996;
    const length = height * (0.54 + 0.43 * ((i * 7 % 9) / 8));
    const spread = length * (0.17 + (i % 4) * 0.067);
    const tip = new THREE.Vector3(x + Math.cos(angle) * spread, y + length, z + Math.sin(angle) * spread);
    const root = new THREE.Vector3(x, y, z);
    const axis = tip.clone().sub(root);
    const center = root.clone().addScaledVector(axis, 0.5);
    const stem = cyl(M.stem, center.toArray(), [0.006, 0.010, axis.length(), 6], { shadow: false });
    stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
    for (let j = 0; j < 4; j++) {
      const point = root.clone().lerp(tip, 0.53 + j * 0.15);
      const offset = j % 2 ? 0.055 : -0.055;
      const leaf = meshAt(scene, leafShape, j % 2 ? M.leaf : M.bookB, [point.x + offset, point.y, point.z]);
      leaf.scale.set(height * 0.05, height * 0.092, height * 0.012);
      leaf.rotation.set(0.39, angle, (j % 2 ? 1 : -1) * 0.68);
    }
  }
};
