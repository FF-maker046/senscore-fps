/* 分区训练靶。所有可击中的装甲都直接使用可见网格，底座和状态条仅用于显示。 */
import * as THREE from "../../vendor/three.module.min.js";
import { Parts } from "./geometry.js";
import { EYE_HEIGHT } from "./range.js";

// 维持三个场景构造函数原有的导入入口。
export { buildRangeScene, EYE_HEIGHT } from "./range.js";
export { createWeaponViewModel } from "./view-models.js";

const armor = 0xe6ece7,
  trim = 0x99adba,
  slate = 0x435367,
  dark = 0x1c2837;
const rubber = 0x101923,
  orange = 0xff6c1e,
  yellow = 0xffad3f,
  glass = 0x11263a;
const sides = [-1, 1];
const visorY = EYE_HEIGHT * 1000;

function helmet(p) {
  const y = visorY;
  p.loft(
    orange,
    "y",
    [
      [y - 124, 0, 18, 124, 139],
      [y - 90, 0, 17, 190, 203],
      [y - 42, 0, 7, 235, 235],
      [y + 46, 0, 2, 242, 245],
      [y + 95, 0, 1, 211, 209],
      [y + 126, 0, 0, 159, 153],
      [y + 140, 0, 0, 87, 87],
    ],
    16,
    true
  );
  p.loft(
    glass,
    "y",
    [
      [y - 36, 0, 88, 153, 88],
      [y - 19, 0, 86, 211, 105],
      [y + 16, 0, 84, 213, 110],
      [y + 32, 0, 80, 190, 96],
    ],
    16,
    true
  );
  p.box(rubber, [0, y, 136], [143, 39, 12], 5);
  // 横向的琥珀光窗在低分辨率下仍围绕视平线。
  p.box(yellow, [0, y, 144], [119, 13, 5], 2);
  p.box(armor, [0, y, 147], [36, 13, 3], 1);
  p.box(slate, [0, y + 24, 132], [106, 4, 5], 1);
  p.box(dark, [0, y - 81, 103], [100, 52, 52], 12, [-0.32, 0, 0]);
  for (const s of sides) {
    p.tube(dark, [s * 115, y - 8, -3], 61, 30, "x", 14);
    p.tube(trim, [s * 132, y - 8, -3], 47, 11, "x", 14);
    p.tube(orange, [s * 138, y - 8, -3], 32, 8, "x", 12);
    p.tube(dark, [s * 143, y - 8, -3], 15, 5, "x", 8);
    p.box(orange, [s * 69, y - 57, 99], [46, 49, 39], 9, [0, -0.23 * s, 0.4 * s]);
    p.box(armor, [s * 48, y + 77, 104], [17, 53, 14], 5, [-0.45, 0, 0.09 * s]);
  }
  for (let i = -1; i <= 1; i++) p.box(rubber, [23 * i, y - 81, 129], [11, 32, 9], 3, [-0.32, 0, 0]);
}

function vest(p) {
  p.tube(dark, [0, 1475, 0], 68, 140, "y");
  p.tube(trim, [0, 1480, 0], 73, 19, "y");
  p.loft(
    dark,
    "y",
    [
      [1070, 0, -7, 282, 216],
      [1170, 0, -6, 335, 230],
      [1332, 0, -12, 411, 260],
      [1410, 0, -12, 386, 228],
      [1460, 0, -8, 252, 175],
    ],
    12,
    true
  );
  p.loft(
    armor,
    "y",
    [
      [1116, 0, 62, 238, 135],
      [1160, 0, 67, 306, 161],
      [1308, 0, 58, 382, 211],
      [1375, 0, 45, 352, 179],
      [1432, 0, 36, 244, 129],
    ],
    12,
    true
  );
  p.loft(
    slate,
    "y",
    [
      [1105, 0, 120, 199, 54],
      [1160, 0, 125, 263, 68],
      [1197, 0, 126, 283, 59],
    ],
    10,
    true
  );
  for (const s of sides) {
    p.box(slate, [s * 124, 1395, 84], [59, 114, 71], 12, [-0.48, 0, s * 0.45]);
    p.box(orange, [s * 126, 1401, 120], [30, 57, 12], 5, [-0.48, 0, s * 0.45]);
    p.box(dark, [s * 155, 1213, 102], [44, 112, 51], 12, [0, 0, -s * 0.25]);
    p.box(trim, [s * 145, 1157, 118], [35, 46, 34], 8, [0, 0, -s * 0.25]);
    p.tube(slate, [s * 115, 1349, 143], 8, 13, "z", 8);
    p.tube(trim, [s * 115, 1349, 151], 3, 4, "z", 6);
    p.box(dark, [s * 113, 1236, 149], [18, 6, 8], 1);
  }
  p.tube(dark, [0, 1281, 154], 101, 30, "z", 12);
  p.tube(orange, [0, 1281, 173], 84, 12, "z", 24);
  p.tube(rubber, [0, 1281, 181], 56, 7, "z", 24);
  p.tube(armor, [0, 1281, 186], 35, 7, "z", 20);
  p.tube(orange, [0, 1281, 191], 23, 7, "z", 20);
  for (let i = -1; i <= 1; i++) p.box(trim, [i * 17, 1144, 157], [8, 25, 6], 1, [0, 0, -0.35]);
}

function waist(p) {
  p.loft(
    dark,
    "y",
    [
      [797, 0, 0, 190, 172],
      [842, 0, 0, 326, 202],
      [933, 0, -3, 334, 221],
      [1005, 0, -5, 279, 186],
      [1107, 0, -5, 278, 196],
    ],
    12,
    true
  );
  for (let i = 0; i < 3; i++) p.box(i === 1 ? slate : trim, [0, 990 + i * 42, 89], [209 + i * 8, 34, 60], 12);
  p.box(rubber, [0, 936, 4], [366, 66, 233], 18);
  p.box(trim, [0, 935, 125], [117, 58, 35], 9);
  p.box(orange, [0, 935, 146], [69, 24, 8], 3);
  p.loft(
    slate,
    "y",
    [
      [790, 0, 62, 120, 86],
      [855, 0, 62, 200, 116],
      [902, 0, 62, 206, 106],
    ],
    10,
    true
  );
  for (const s of sides) p.box(dark, [s * 134, 903, 97], [87, 116, 81], 13, [0, s * 0.23, 0]);
}

function limbs(p, s) {
  // 前后脚错位，屈肘收腕，肩关节和膝关节采用外露转轴。
  const dz = s * 56;
  p.oval(dark, [213 * s, 1355, 0], [168, 177, 190]);
  p.link(slate, [217 * s, 1327, -5], [286 * s, 1111, -26], 70, 50);
  p.link(armor, [231 * s, 1284, -8], [272 * s, 1153, -23], 76, 61);
  p.box(orange, [247 * s, 1352, 7], [137, 142, 218], 32, [0, 0, 0.25 * s]);
  p.box(yellow, [245 * s, 1380, 113], [85, 20, 11], 4, [0, 0, 0.25 * s]);
  p.tube(slate, [s * 315, 1343, 3], 35, 14, "x", 10);
  p.tube(trim, [s * 323, 1343, 3], 22, 6, "x", 8);
  p.tube(dark, [s * 327, 1343, 3], 9, 6, "x", 6);
  p.tube(rubber, [285 * s, 1106, -19], 66, 113, "x", 12);
  p.tube(trim, [344 * s, 1106, -19], 41, 8, "x", 12);
  p.tube(dark, [349 * s, 1106, -19], 23, 6, "x", 8);
  p.link(dark, [287 * s, 1107, -19], [284 * s, 884, 117], 50, 41);
  p.link(armor, [288 * s, 1052, 13], [287 * s, 914, 99], 71, 50);
  p.box(trim, [288 * s, 1013, 118], [70, 85, 18], 7, [-0.44, 0, 0]);
  for (let i = 0; i < 3; i++) p.box(slate, [288 * s, 1030 - i * 17, 119 + i * 8], [46, 7, 8], 1, [-0.44, 0, 0]);
  p.link(orange, [287.3 * s, 954, 74], [287.1 * s, 930, 89], 60, 57);
  p.oval(dark, [276 * s, 851, 132], [100, 145, 122]);
  p.box(slate, [309 * s, 842, 133], [47, 81, 105], 18);
  for (let i = 0; i < 3; i++) p.box(rubber, [265 * s, 807, 92 + i * 35], [72, 61, 32], 11, [0, 0, 0.15 * s]);
  p.oval(slate, [244 * s, 861, 174], [51, 103, 48], [0.45, 0, 0]);

  p.link(dark, [103 * s, 836, 0], [168 * s, 489, dz + 44], 88, 59);
  p.loft(
    armor,
    "y",
    [
      [553, 156 * s, dz + 35, 136, 158],
      [581, 151 * s, dz + 29, 159, 182],
      [737, 118 * s, dz * 0.39, 179, 211],
      [794, 112 * s, dz * 0.22, 156, 182],
    ],
    10,
    true
  );
  p.loft(
    slate,
    "y",
    [
      [620, 143 * s, dz * 0.85 + 22, 174, 199],
      [645, 137 * s, dz * 0.75 + 19, 181, 204],
    ],
    10,
    true
  );
  p.tube(rubber, [167 * s, 489, dz + 42], 83, 148, "x", 12);
  p.box(slate, [167 * s, 499, dz + 106], [145, 142, 100], 31, [0, 0, 0.04 * s]);
  p.box(orange, [167 * s, 490, dz + 153], [89, 62, 20], 9);
  p.tube(dark, [s * 239, 489, dz + 42], 46, 12, "x", 10);
  p.tube(trim, [s * 247, 489, dz + 42], 24, 9, "x", 10);
  p.link(dark, [169 * s, 478, dz + 41], [202 * s, 172, dz - 12], 65, 43);
  p.loft(
    trim,
    "y",
    [
      [193, 202 * s, dz, 102, 118],
      [240, 196 * s, dz + 5, 125, 135],
      [386, 178 * s, dz + 23, 151, 152],
      [430, 174 * s, dz + 35, 127, 140],
    ],
    10,
    true
  );
  p.box(armor, [186 * s, 324, dz + 84], [85, 183, 37], 12, [0.13, 0, 0.09 * s]);
  p.box(slate, [186 * s, 344, dz + 105], [12, 89, 9], 3, [0.13, 0, 0.09 * s]);
  p.box(orange, [190 * s, 272, dz + 98], [44, 11, 7], 2, [0.13, 0, 0.09 * s]);
  p.tube(rubber, [201 * s, 166, dz - 4], 72, 77, "y", 10);
  p.box(dark, [201 * s, 124, dz + 45], [161, 116, 274], 32, [0, -0.09 * s, 0]);
  p.box(rubber, [201 * s, 80, dz + 54], [166, 42, 285], 13, [0, -0.09 * s, 0]);
  p.box(slate, [201 * s, 117, dz + 143], [149, 70, 119], 18, [0, -0.09 * s, 0]);
  p.box(trim, [196 * s, 113, dz + 202], [93, 9, 9], 2, [0, -0.09 * s, 0]);
}

function carriage(p) {
  p.tube(rubber, [0, 17, 0], 408, 34, "y", 32);
  p.tube(trim, [0, 40, 0], 391, 18, "y", 32);
  p.tube(slate, [0, 55, 0], 365, 15, "y", 32);
  p.ring(dark, [0, 61, 0], 326, 5, "y", 32);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    p.tube(trim, [349 * Math.sin(a), 63, 349 * Math.cos(a)], 9, 6, "y", 6);
  }
  for (const s of sides) {
    p.box(orange, [220 * s, 30, 323], [90, 31, 34], 6, [0, s * 0.6, 0]);
  }
}

let targetGeometry;

// 三个靶实例只共享几何体。材质各自独立，命中反馈不会串到其他靶上。
function shapes() {
  if (targetGeometry) return targetGeometry;
  targetGeometry = {};
  const groups = {
    head: helmet,
    chest: vest,
    stomach: waist,
    limb: (p) => sides.forEach((s) => limbs(p, s)),
    stand: carriage,
  };
  for (const [name, build] of Object.entries(groups)) {
    const parts = new Parts();
    build(parts);
    targetGeometry[name] = parts.geometry().scale(0.001, 0.001, 0.001);
  }
  return targetGeometry;
}

function addAccessories(group, shadowMap) {
  if (shadowMap) {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.85, 2.85),
      new THREE.MeshBasicMaterial({
        map: shadowMap,
        transparent: true,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0.445, 0.004, -0.545);
    group.add(shadow);
  }
  const bar = new THREE.Mesh(
    new THREE.PlaneGeometry(0.61, 0.066),
    new THREE.MeshBasicMaterial({
      color: 0x101c27,
      toneMapped: false,
    })
  );
  bar.position.set(0, 1.91, 0);
  group.add(bar);
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.036),
    new THREE.MeshBasicMaterial({
      color: 0x53edc1,
      toneMapped: false,
    })
  );
  fill.position.z = 0.005;
  bar.add(fill);
  // 状态条只出现在训练视图，近景检视不叠加 HUD。
  bar.layers.set(1);
  fill.layers.set(1);
  return { bar, fill };
}

export function createHumanTarget(id, maxHp = 100, shadowMap = null) {
  const group = new THREE.Group();
  group.name = "训练靶 " + (id + 1);
  group.userData.targetId = id;
  const hitMeshes = [];
  const zones = {};
  const chassis = new THREE.Group();
  group.add(chassis);
  for (const [zone, geometry] of Object.entries(shapes())) {
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.13,
      roughness: zone === "head" ? 0.35 : 0.6,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = zone;
    if (zone === "stand") {
      group.add(mesh);
      continue;
    }
    mesh.userData = { targetId: id, hitbox: zone };
    zones[zone] = material;
    chassis.add(mesh);
    hitMeshes.push(mesh);
  }
  const { bar, fill } = addAccessories(group, shadowMap);
  let highlight = null;
  function clearHighlight() {
    if (highlight) highlight.emissive.setHex(0);
    highlight = null;
  }

  const target = {
    id,
    group,
    hitMeshes,
    maxHp,
    hp: maxHp,
    alive: true,
    flashTimer: 0,
    spawnTime: performance.now(),
    strafeDir: Math.random() > 0.5 ? 1 : -1,
    strafeSpeed: 4.5,
    baseX: 0,
    baseZ: -15,
    minX: -4.2,
    maxX: 4.2,
    setHp(val) {
      this.hp = Math.max(0, Math.min(this.maxHp, val));
      const ratio = this.hp / this.maxHp;
      bar.visible = ratio > 0;
      fill.scale.x = ratio;
      fill.position.x = -0.28 * (1 - ratio);
      fill.material.color.setHex(ratio > 0.5 ? 0x53edc1 : ratio > 0.25 ? 0xffbc49 : 0xff5051);
    },
    flash(zone) {
      clearHighlight();
      highlight = zones[zone];
      if (!highlight) return;
      this.flashTimer = 0.14;
      highlight.emissive.setHex(zone === "head" ? 0xff4f1a : 0xf12317);
      highlight.emissiveIntensity = 1.6;
    },
    updateFlash(dt) {
      if (!highlight) return;
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      highlight.emissiveIntensity = (1.6 * this.flashTimer) / 0.14;
      if (!this.alive && this.flashTimer < 0.085) chassis.visible = false;
      if (this.flashTimer === 0) clearHighlight();
    },
    moveTo(x, z) {
      group.position.set(x, 0, z);
      group.rotation.y = Math.atan2(-x, -z);
      group.updateMatrixWorld(true);
    },
    reset(x, z, maxHpOverride = null) {
      if (maxHpOverride !== null) this.maxHp = maxHpOverride;
      this.baseX = x;
      this.baseZ = z;
      this.flashTimer = 0;
      clearHighlight();
      chassis.visible = group.visible = this.alive = true;
      this.moveTo(x, z);
      this.setHp(this.maxHp);
      this.spawnTime = performance.now();
    },
  };
  return target;
}
