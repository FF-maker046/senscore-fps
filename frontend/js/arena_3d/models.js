/* 程序化 3D 战术靶场、4 把第一人称 CS2 枪模与可判定爆头区人形靶 */

import * as THREE from "../../vendor/three.module.min.js";

function makeCanvasTexture(width, height, drawFn, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX > 1 || repeatY > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createEnvironmentTextures() {
  const floorTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(0, 0, w, h);
      // 细腻水泥斑点
      for (let i = 0; i < 2400; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const a = 0.03 + Math.random() * 0.05;
        ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.strokeStyle = "rgba(148,163,184,0.22)";
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
      ctx.strokeStyle = "rgba(148,163,184,0.1)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
    },
    9,
    20
  );

  const wallTex = makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = "#2b3544";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      // 战术琥珀色腰线
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(0, h * 0.62, w, 10);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(0, h * 0.68, w, h * 0.32);
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, w, h);
    },
    5,
    1
  );

  const sprayTargetTex = makeCanvasTexture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = "#dbe2ea";
    ctx.fillRect(0, 0, w, h);

    // 细网格刻度
    ctx.strokeStyle = "rgba(30, 41, 59, 0.14)";
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // 粗十字基准线
    const cx = w / 2;
    const cy = h * 0.56;
    ctx.strokeStyle = "rgba(15, 23, 42, 0.35)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.stroke();

    // 同心圆标靶
    const rings = [
      { r: 290, stroke: "#334155", fill: "rgba(30,41,59,0.04)" },
      { r: 205, stroke: "#0ea5e9", fill: "rgba(14,165,233,0.06)" },
      { r: 120, stroke: "#f59e0b", fill: "rgba(245,158,11,0.10)" },
      { r: 52, stroke: "#ef4444", fill: "rgba(239,68,68,0.18)" },
    ];
    for (const ring of rings) {
      ctx.beginPath();
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
      ctx.fillStyle = ring.fill;
      ctx.fill();
      ctx.strokeStyle = ring.stroke;
      ctx.lineWidth = 6;
      ctx.stroke();
    }

    // 中心红点
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fillStyle = "#dc2626";
    ctx.fill();

    // 顶部标题
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 36px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SENSCORE 压枪标靶墙 · AIM CENTER", cx, 64);

    // 外框警示条
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 22;
    ctx.strokeRect(11, 11, w - 22, h - 22);
  });

  const bulletHoleTex = makeCanvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w * 0.45);
    g.addColorStop(0.0, "rgba(8, 10, 14, 0.96)");
    g.addColorStop(0.32, "rgba(24, 24, 28, 0.92)");
    g.addColorStop(0.55, "rgba(65, 62, 58, 0.55)");
    g.addColorStop(1.0, "rgba(65, 62, 58, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  const makeLabelTex = (text, bg = "#0f172a", color = "#fbbf24") =>
    makeCanvasTexture(256, 80, (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = color;
      ctx.font = "bold 40px Consolas, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, w / 2, h / 2 + 2);
    });

  return { floorTex, wallTex, sprayTargetTex, bulletHoleTex, makeLabelTex };
}

/**
 * 构建明亮通透的 CS2 现代战术训练场
 */
export function buildRangeScene(scene) {
  const textures = createEnvironmentTextures();
  scene.background = new THREE.Color(0x16202e);
  scene.fog = new THREE.Fog(0x16202e, 28, 56);

  // 光照：半球光 + 方向主光 + 靶墙聚光补光
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 1.15);
  hemi.position.set(0, 12, 0);
  scene.add(hemi);

  const dirLight = new THREE.DirectionalLight(0xfff4e0, 1.25);
  dirLight.position.set(6, 11, 5);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 1024;
  dirLight.shadow.mapSize.height = 1024;
  dirLight.shadow.camera.near = 1;
  dirLight.shadow.camera.far = 50;
  dirLight.shadow.camera.left = -14;
  dirLight.shadow.camera.right = 14;
  dirLight.shadow.camera.top = 12;
  dirLight.shadow.camera.bottom = -12;
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
  rimLight.position.set(-7, 5, -20);
  scene.add(rimLight);

  // 地面 (18m 宽 x 44m 长)
  const floorGeo = new THREE.PlaneGeometry(18, 44);
  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.floorTex,
    roughness: 0.85,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -20);
  floor.receiveShadow = true;
  scene.add(floor);

  // 两侧墙与后墙
  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.wallTex,
    roughness: 0.88,
    metalness: 0.06,
  });
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 44), wallMat);
  leftWall.position.set(-9, 3.5, -20);
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 44), wallMat);
  rightWall.position.set(9, 3.5, -20);
  rightWall.receiveShadow = true;
  scene.add(rightWall);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(18.4, 7, 0.4), wallMat);
  backWall.position.set(0, 3.5, -42);
  backWall.receiveShadow = true;
  scene.add(backWall);

  // 天花板与钢梁灯带
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 });
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(18, 44), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 7, -20);
  scene.add(ceiling);

  const beamMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  for (let z = -4; z >= -38; z -= 6.8) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(18, 0.35, 0.35), beamMat);
    beam.position.set(0, 6.75, z);
    scene.add(beam);

    const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(8, 0.08, 0.16), stripMat);
    lightStrip.position.set(0, 6.54, z);
    scene.add(lightStrip);
  }

  // 地面距离标线 & 侧墙距离牌 (10m / 15m / 25m / 35m)
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.72 });
  for (const dist of [10, 15, 25, 35]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(17.2, 0.08), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.008, -dist);
    scene.add(line);

    const lblMat = new THREE.MeshBasicMaterial({ map: textures.makeLabelTex(`${dist}m`) });
    const leftSign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), lblMat);
    leftSign.rotation.y = Math.PI / 2;
    leftSign.position.set(-8.76, 1.35, -dist);
    scene.add(leftSign);

    const rightSign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), lblMat);
    rightSign.rotation.y = -Math.PI / 2;
    rightSign.position.set(8.76, 1.35, -dist);
    scene.add(rightSign);
  }

  // 3D 可移动距离压枪靶墙（含精准中心点：眼高 y=1.62m，与 CS2 视平线一致）
  const sprayWallGroup = new THREE.Group();
  const wallGeo = new THREE.BoxGeometry(4.4, 4.4, 0.24);
  const wallBodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75, metalness: 0.25 });
  const wallBody = new THREE.Mesh(wallGeo, wallBodyMat);
  wallBody.position.set(0, 2.2, -0.12);
  wallBody.castShadow = true;
  wallBody.receiveShadow = true;
  sprayWallGroup.add(wallBody);

  const targetFaceGeo = new THREE.PlaneGeometry(4.1, 4.1);
  const targetFaceMat = new THREE.MeshStandardMaterial({
    map: textures.sprayTargetTex,
    roughness: 0.9,
    metalness: 0.04,
  });
  const wallMesh = new THREE.Mesh(targetFaceGeo, targetFaceMat);
  wallMesh.position.set(0, 2.05, 0.005);
  wallMesh.receiveShadow = true;
  wallMesh.userData = { isSprayWall: true };
  sprayWallGroup.add(wallMesh);

  // 靶墙底部金属支架
  const baseStand = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.14, 0.9), beamMat);
  baseStand.position.set(0, 0.07, -0.12);
  sprayWallGroup.add(baseStand);

  sprayWallGroup.position.set(0, 0, -15);
  scene.add(sprayWallGroup);

  // 靶墙专属暖白补光
  const wallSpot = new THREE.PointLight(0xffffff, 1.1, 18);
  wallSpot.position.set(0, 4.2, 2.2);
  sprayWallGroup.add(wallSpot);

  return {
    sprayWallGroup,
    wallMesh,
    bulletHoleTex: textures.bulletHoleTex,
    // 理想靶心红点在 sprayWallGroup 局部坐标系的位置（canvas cy=0.56 -> 向上/向下偏移）
    targetCenterLocal: new THREE.Vector3(0, 2.05 + (0.5 - 0.56) * 4.1, 0.01),
  };
}

/**
 * 构建第一人称精细程序化 3D 武器模型
 */
export function createWeaponViewModel(weaponId) {
  const root = new THREE.Group();
  const muzzleAnchor = new THREE.Object3D();

  const metalDark = new THREE.MeshStandardMaterial({ color: 0x1e232c, metalness: 0.78, roughness: 0.34 });
  const metalSteel = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.85, roughness: 0.28 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4521, roughness: 0.65, metalness: 0.05 });
  const polymerMat = new THREE.MeshStandardMaterial({ color: 0x262f3d, roughness: 0.72, metalness: 0.15 });
  const awpGreen = new THREE.MeshStandardMaterial({ color: 0x465a3c, roughness: 0.62, metalness: 0.18 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, metalness: 0.9, roughness: 0.1, emissive: 0x0369a1, emissiveIntensity: 0.4 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });

  const addPart = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    root.add(m);
    return m;
  };

  if (weaponId === "ak47") {
    // 机匣
    addPart(new THREE.BoxGeometry(0.055, 0.085, 0.38), metalDark, 0, 0, -0.14);
    // 防尘盖
    addPart(new THREE.CylinderGeometry(0.027, 0.027, 0.28, 12), metalSteel, 0, 0.036, -0.09, Math.PI / 2);
    // 木质护木
    addPart(new THREE.BoxGeometry(0.052, 0.068, 0.22), woodMat, 0, 0.005, -0.42);
    // 木质枪托
    addPart(new THREE.BoxGeometry(0.044, 0.085, 0.20), woodMat, 0, -0.025, 0.12, -0.15);
    // 枪管与导气管
    addPart(new THREE.CylinderGeometry(0.011, 0.012, 0.38, 10), metalDark, 0, 0.015, -0.68, Math.PI / 2);
    addPart(new THREE.CylinderGeometry(0.010, 0.010, 0.20, 10), metalSteel, 0, 0.042, -0.52, Math.PI / 2);
    // 准星护翼
    addPart(new THREE.BoxGeometry(0.022, 0.042, 0.018), metalDark, 0, 0.042, -0.82);
    // 标志性弯弹匣
    addPart(new THREE.BoxGeometry(0.032, 0.14, 0.065), metalDark, 0, -0.10, -0.22, -0.25);
    addPart(new THREE.BoxGeometry(0.030, 0.11, 0.062), metalSteel, 0, -0.21, -0.26, -0.48);
    // 握把
    addPart(new THREE.BoxGeometry(0.034, 0.10, 0.048), woodMat, 0, -0.09, -0.02, 0.28);
    // 战术手套装饰
    addPart(new THREE.BoxGeometry(0.072, 0.068, 0.11), gloveMat, -0.02, -0.04, -0.42);
    muzzleAnchor.position.set(0, 0.02, -0.89);
  } else if (weaponId === "m4a4") {
    addPart(new THREE.BoxGeometry(0.054, 0.086, 0.36), metalDark, 0, 0, -0.14);
    // 导轨护木
    addPart(new THREE.BoxGeometry(0.050, 0.060, 0.25), polymerMat, 0, 0.008, -0.43);
    addPart(new THREE.BoxGeometry(0.024, 0.016, 0.56), metalSteel, 0, 0.050, -0.26);
    // 枪管
    addPart(new THREE.CylinderGeometry(0.010, 0.011, 0.32, 10), metalDark, 0, 0.014, -0.68, Math.PI / 2);
    // 伸缩枪托
    addPart(new THREE.BoxGeometry(0.042, 0.088, 0.18), polymerMat, 0, -0.018, 0.12);
    // 直弹匣
    addPart(new THREE.BoxGeometry(0.030, 0.18, 0.058), metalSteel, 0, -0.12, -0.22, -0.10);
    // 握把
    addPart(new THREE.BoxGeometry(0.032, 0.10, 0.045), polymerMat, 0, -0.09, -0.02, 0.26);
    addPart(new THREE.BoxGeometry(0.072, 0.066, 0.11), gloveMat, -0.02, -0.035, -0.42);
    muzzleAnchor.position.set(0, 0.016, -0.85);
  } else if (weaponId === "m4a1s") {
    addPart(new THREE.BoxGeometry(0.048, 0.078, 0.34), metalDark, 0, 0, -0.14);
    addPart(new THREE.CylinderGeometry(0.024, 0.026, 0.26, 12), polymerMat, 0, 0.010, -0.42, Math.PI / 2);
    // 经典长消音器
    addPart(new THREE.CylinderGeometry(0.019, 0.019, 0.34, 14), metalDark, 0, 0.014, -0.74, Math.PI / 2);
    addPart(new THREE.BoxGeometry(0.040, 0.082, 0.17), polymerMat, 0, -0.016, 0.12);
    // 紧凑 20 发直弹匣
    addPart(new THREE.BoxGeometry(0.028, 0.14, 0.052), metalSteel, 0, -0.10, -0.22, -0.08);
    addPart(new THREE.BoxGeometry(0.030, 0.095, 0.042), polymerMat, 0, -0.085, -0.02, 0.25);
    addPart(new THREE.BoxGeometry(0.068, 0.062, 0.10), gloveMat, -0.02, -0.035, -0.42);
    muzzleAnchor.position.set(0, 0.016, -0.92);
  } else {
    // AWP 军绿狙击步枪
    addPart(new THREE.BoxGeometry(0.056, 0.092, 0.56), awpGreen, 0, -0.01, -0.18);
    // 重型枪管 + 制退器
    addPart(new THREE.CylinderGeometry(0.014, 0.017, 0.62, 12), metalDark, 0, 0.024, -0.72, Math.PI / 2);
    addPart(new THREE.BoxGeometry(0.032, 0.028, 0.075), metalSteel, 0, 0.024, -1.03);
    // 狙击镜
    addPart(new THREE.CylinderGeometry(0.026, 0.022, 0.34, 14), metalDark, 0, 0.088, -0.24, Math.PI / 2);
    addPart(new THREE.CylinderGeometry(0.030, 0.026, 0.07, 14), metalDark, 0, 0.088, -0.42, Math.PI / 2);
    addPart(new THREE.CircleGeometry(0.020, 14), lensMat, 0, 0.088, -0.068);
    // 镜架环
    addPart(new THREE.BoxGeometry(0.034, 0.045, 0.025), metalSteel, 0, 0.055, -0.16);
    addPart(new THREE.BoxGeometry(0.034, 0.045, 0.025), metalSteel, 0, 0.055, -0.32);
    // 枪托与弹匣
    addPart(new THREE.BoxGeometry(0.046, 0.098, 0.24), awpGreen, 0, -0.02, 0.20);
    addPart(new THREE.BoxGeometry(0.034, 0.09, 0.07), metalDark, 0, -0.09, -0.20);
    muzzleAnchor.position.set(0, 0.026, -1.08);
  }

  root.add(muzzleAnchor);

  // 枪口火焰精灵
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), flashMat);
  muzzleFlash.position.copy(muzzleAnchor.position);
  muzzleFlash.scale.set(1.0, 1.0, 1.8);
  root.add(muzzleFlash);

  return { root, muzzleAnchor, muzzleFlash, flashMat };
}

/**
 * 构建按 CS2 真实人物比例 (1.80m) 建模的 3D 战术人形靶
 * 头部/胸甲/腹部/四肢拥有独立 userData.hitbox 用于精确爆头与伤害判定
 */
export function createHumanTarget(id, maxHp = 100) {
  const group = new THREE.Group();
  group.userData = { targetId: id };

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3b495e, roughness: 0.65, metalness: 0.22 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.35 });
  const limbMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72, metalness: 0.12 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0x78350f,
    emissiveIntensity: 0.25,
    roughness: 0.42,
    metalness: 0.28,
  });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.4 });

  const hitMeshes = [];
  const register = (mesh, hitbox) => {
    mesh.userData = { targetId: id, hitbox };
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    hitMeshes.push(mesh);
    return mesh;
  };

  // 底座（不计伤害）
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.06, 18), baseMat);
  stand.position.set(0, 0.03, 0);
  stand.receiveShadow = true;
  group.add(stand);

  // 双腿 (y: 0.06 ~ 0.86)
  register(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.80, 0.16), limbMat), "limb").position.set(-0.12, 0.46, 0);
  register(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.80, 0.16), limbMat), "limb").position.set(0.12, 0.46, 0);

  // 腹腰 (y: 0.86 ~ 1.08)
  register(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.20), bodyMat), "stomach").position.set(0, 0.97, 0);

  // 战术防弹胸甲 (y: 1.08 ~ 1.46)
  const chest = register(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.38, 0.24), vestMat), "chest");
  chest.position.set(0, 1.27, 0);
  // 胸口战术标识条
  const patch = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  patch.position.set(0, 1.32, 0.124);
  group.add(patch);

  // 双臂
  register(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.56, 0.12), limbMat), "limb").position.set(-0.29, 1.18, 0);
  register(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.56, 0.12), limbMat), "limb").position.set(0.29, 1.18, 0);

  // 头部（醒目战术橙头盔 + 爆头环，y ≈ 1.62m，严格与 CS2 视平线一致）
  const head = register(new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 14), headMat), "head");
  head.position.set(0, 1.62, 0);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.17, 0.012, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.72 })
  );
  ring.position.set(0, 1.62, 0);
  group.add(ring);

  // 悬浮血条
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
  );
  hpBg.position.set(0, 1.92, 0);
  group.add(hpBg);

  const hpFillMat = new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide });
  const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.036), hpFillMat);
  hpFill.position.set(0, 1.92, 0.005);
  group.add(hpFill);

  const targetObj = {
    id,
    group,
    hitMeshes,
    hp: maxHp,
    maxHp,
    alive: true,
    flashTimer: 0,
    spawnTime: performance.now(),
    strafePhase: Math.random() * Math.PI * 2,
    strafeDir: Math.random() > 0.5 ? 1 : -1,
    strafeSpeed: 4.5,
    baseX: 0,
    baseZ: -15,
    minX: -4.2,
    maxX: 4.2,
    headMat,
    chestMat: vestMat,
    bodyMat,
    setHp(val) {
      this.hp = Math.max(0, Math.min(this.maxHp, val));
      const ratio = this.hp / this.maxHp;
      hpFill.scale.x = Math.max(0.001, ratio);
      hpFill.position.x = -0.26 * (1 - ratio);
      hpFillMat.color.setHex(ratio > 0.5 ? 0x10b981 : ratio > 0.25 ? 0xf59e0b : 0xf43f5e);
    },
    flash(isHead) {
      this.flashTimer = 0.14;
      if (isHead) {
        this.headMat.color.setHex(0xffffff);
        this.headMat.emissive.setHex(0xef4444);
        this.headMat.emissiveIntensity = 0.9;
      } else {
        this.chestMat.color.setHex(0xef4444);
      }
    },
    updateFlash(dt) {
      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - dt);
        if (this.flashTimer === 0) {
          this.headMat.color.setHex(0xf59e0b);
          this.headMat.emissive.setHex(0x78350f);
          this.headMat.emissiveIntensity = 0.25;
          this.chestMat.color.setHex(0x1e293b);
        }
      }
    },
    reset(newX, newZ, maxHpOverride = null) {
      if (maxHpOverride !== null) this.maxHp = maxHpOverride;
      this.baseX = newX;
      this.baseZ = newZ;
      this.group.position.set(newX, 0, newZ);
      this.group.rotation.x = 0;
      this.group.visible = true;
      this.alive = true;
      this.setHp(this.maxHp);
      this.spawnTime = performance.now();
    },
  };

  targetObj.setHp(maxHp);
  return targetObj;
}
