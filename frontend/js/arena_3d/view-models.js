/* 第一人称外观模型。以局部毫米作为美术单位，根节点统一缩放到场景坐标。 */
import * as THREE from "../../vendor/three.module.min.js";
import { Parts } from "./geometry.js";
import { viewFinishes } from "./finishes.js";
import { addHands } from "./gloves.js";

const black = 0x141a21,
  dark = 0x26303a,
  steel = 0x475565,
  silver = 0x8895a1;
const body = 0x303946,
  rubber = 0x1c242c,
  cream = 0xf3edcf,
  orange = 0xfaaa42;
const sides = [-1, 1];

function pin(p, x, y, z, radius = 4) {
  p.tube(steel, [x, y, z], radius, 3, "x", 12);
  p.tube(black, [x + Math.sign(x) * 1.6, y, z], radius * 0.54, 1, "x", 6);
}

function rail(p, top, from, to, spacing = 15) {
  p.box(dark, [0, top - 6, (from + to) / 2], [24, 10, to - from + 3], 2);
  for (let z = from + 5; z < to; z += spacing) {
    p.box(steel, [0, top, z], [34, 9, spacing * 0.64], 1.7);
  }
}

function triggerGroup(p, grip, color) {
  grip.loft(
    color,
    "y",
    [
      [-165, 0, 2, 40, 53],
      [-161, 0, 2, 45, 58],
      [-149, 0, 0, 44, 57],
      [-91, 0, -17, 39, 54],
      [-68, 0, -23, 42, 52],
      [-39, 0, -23, 48, 65],
    ],
    12,
    true
  );
  p.box(dark, [0, -87, -94], [16, 8, 92], 3);
  p.box(body, [0, -65, -137], [16, 45, 9], 3);
  p.link(steel, [0, -81, -83], [0, -69, -77], 5, 5);
  p.link(steel, [0, -69, -77], [0, -39, -87], 5, 7);
}

function muzzle(p, z, y) {
  p.tube(black, [0, y, z + 32], 17, 63);
  p.tube(steel, [0, y, z + 61], 19, 8);
  for (let i = 0; i < 3; i++) {
    p.tube(body, [0, y, z + 9 + i * 16], 19, 11);
  }
  p.tube(black, [0, y, z], 13, 2);
}

function frontSight(p, z, y, wing) {
  p.tube(dark, [0, y, z], 20, 38);
  p.box(body, [0, y + 23, z], [21, 42, 18], 3);
  p.box(steel, [0, y + 41, z], [32, 10, 16], 2);
  for (const s of sides) {
    p.box(body, [s * 14, y + 50, z], [5, 23, 14], 1, [0, 0, -s * 0.14]);
  }
  p.tube(silver, [0, y + 48, z], 2.2, 13, "y", 8);
  p.tube(cream, [0, y + 55, z], 2.4, 3, "y", 8);
  if (wing) p.link(body, [0, y + 41, z], [0, y + 10, z + 51], 7, 9, 6);
}

function curvedMagazine(p) {
  const rows = [
    [-286, -307],
    [-265, -287],
    [-226, -256],
    [-181, -232],
    [-146, -220],
    [-97, -212],
    [-46, -210],
  ];
  p.loft(
    dark,
    "y",
    rows.map(([y, z]) => [y, 0, z, 47, 89]),
    12,
    true
  );
  for (const s of sides) {
    for (const shift of [-29, -10, 10, 29]) {
      const point = ([y, z]) => [22 * s, y, z + shift];
      for (let i = 1; i < rows.length; i++) {
        p.link(steel, point(rows[i - 1]), point(rows[i]), 3.1, 3.1, 6);
      }
    }
  }
  p.box(black, [0, -284, -307], [51, 13, 94], 3);
  p.box(steel, [0, -277, -301], [49, 4, 91], 1.5);
  p.box(black, [0, -91, -211], [51, 12, 92], 2);
}

function addAk({ metal: p, wood, mag }) {
  const walnut = 0xb95c2c,
    mahogany = 0x924121;
  triggerGroup(p, wood, mahogany);
  curvedMagazine(mag);
  // 冲压轮廓与圆弧顶盖。折边、铆钉和瞄具保留独立的高光。
  p.box(body, [0, -11, -136], [66, 76, 340], 6);
  p.box(dark, [0, -43, -140], [69, 13, 323], 3);
  p.loft(
    steel,
    "z",
    [
      [-268, 0, 24, 55, 50],
      [-253, 0, 25, 65, 58],
      [-214, 0, 25, 68, 61],
      [-35, 0, 25, 68, 61],
      [14, 0, 20, 67, 57],
      [27, 0, 17, 64, 48],
      [33, 0, 14, 61, 40],
    ],
    20
  );
  p.box(dark, [0, 20, -116], [71, 21, 294], 4);
  p.box(black, [0, 27, 31], [22, 17, 12], 3);
  p.box(steel, [0, 28, 38], [17, 11, 6], 2);
  for (const z of [-225, -171, -114, -58]) {
    p.ring(body, [0, 24, z], 32, 2.7, "z", 22, Math.PI);
    p.ring(steel, [0, 24, z + 2.4], 32, 1.4, "z", 22, Math.PI);
  }
  for (const s of sides) {
    p.box(black, [34 * s, 8, -134], [3, 6, 327], 1);
    p.box(silver, [35 * s, 28, -120], [2, 1.4, 265]);
    p.box(dark, [33 * s, -16, -202], [5, 24, 65], 2);
    p.box(steel, [35 * s, -15, -202], [4, 18, 54], 2);
    p.box(dark, [34 * s, -8, -75], [6, 17, 100], 2);
    for (const [y, z] of [
      [-31, -13],
      [-15, -26],
      [-23, -120],
      [-14, -271],
      [-33, -282],
    ]) {
      pin(p, s * 34, y, z, 5);
    }
    p.tube(black, [s * 36, -4, -67], 8, 5, "x");
    p.box(steel, [s * 39, -4, -95], [4, 8, 58], 1.5, [0.08, 0, 0]);
    p.box(orange, [s * 36, -24, -74], [2, 3, 9]);
  }
  p.box(body, [0, 23, -286], [60, 58, 88], 6);
  p.box(steel, [0, 52, -277], [37, 9, 79], 2, [-0.052, 0, 0]);
  p.box(black, [0, 58, -272], [16, 4, 53], 1);
  p.box(body, [0, 62, -254], [49, 14, 16], 2);
  for (const s of sides) {
    p.box(silver, [s * 13, 68, -254], [16, 8, 15], 1.8);
    p.box(cream, [s * 7.5, 66, -246], [2, 4, 1]);
    pin(p, s * 29, 26, -302, 7);
  }
  for (let z = -304; z < -269; z += 7) p.box(silver, [0, 60, z], [10, 1.5, 2]);
  // 分体护木，木纹顺着表面纵向延伸。
  wood.loft(
    walnut,
    "z",
    [
      [-551, 0, -6, 56, 51],
      [-540, 0, -5, 67, 64],
      [-513, 0, -4, 73, 67],
      [-477, 0, -3, 75, 69],
      [-393, 0, -4, 72, 68],
      [-355, 0, -6, 78, 79],
      [-323, 0, -5, 76, 77],
      [-304, 0, -2, 64, 66],
    ],
    16,
    true
  );
  p.tube(dark, [0, 35, -474], 15, 298);
  wood.loft(
    0xc57137,
    "z",
    [
      [-532, 0, 33, 47, 32],
      [-522, 0, 34, 57, 39],
      [-503, 0, 35, 59, 40],
      [-356, 0, 35, 60, 40],
      [-341, 0, 33, 55, 39],
      [-333, 0, 33, 48, 31],
    ],
    14,
    true
  );
  for (const s of sides) {
    p.box(mahogany, [s * 34, 14, -427], [6, 9, 161], 2);
    for (let z = -511; z < -359; z += 31) p.box(black, [s * 31, 24, z], [4, 9, 22], 2);
  }
  p.box(dark, [0, -1, -312], [76, 77, 19], 6);
  p.box(steel, [0, -1, -547], [68, 70, 18], 7);
  p.tube(body, [0, 35, -536], 25, 15);
  p.tube(dark, [0, 8, -677], 13, 285);
  p.tube(body, [0, 35, -590], 18, 61);
  p.link(dark, [0, 35, -614], [0, 9, -660], 16, 17);
  for (const z of [-618, -652]) p.tube(steel, [0, 8, z], 18, 13);
  frontSight(p, -774, 8, false);
  muzzle(p, -864, 8);
  wood.loft(
    walnut,
    "z",
    [
      [25, 0, -16, 53, 69],
      [58, 0, -24, 57, 75],
      [93, 0, -35, 62, 74],
      [141, 0, -38, 69, 91],
      [262, 0, -51, 74, 138],
      [288, 0, -52, 74, 146],
    ],
    16,
    true
  );
  p.box(black, [0, -52, 294], [76, 148, 18], 7);
  p.box(dark, [0, -13, 35], [68, 79, 16], 4);
  return { tip: [0, 8, -864], frontZ: -438 };
}

function addM4({ metal: p, grip, mag }, silenced) {
  const coat = silenced ? 0x365158 : 0x485361;
  const mark = silenced ? 0x72cfce : 0xf1a547;
  triggerGroup(p, grip, rubber);
  p.box(body, [0, -10, -135], [65, 66, 320], 6);
  p.box(coat, [0, 12, -137], [72, 67, 315], 8);
  p.box(dark, [0, 32, -136], [56, 26, 319], 6);
  p.box(coat, [0, -43, -209], [73, 59, 113], 7, [-0.08, 0, 0]);
  p.box(body, [0, -69, -212], [78, 17, 119], 4, [-0.08, 0, 0]);
  p.box(black, [0, 11, -5], [84, 12, 34], 3);
  p.box(steel, [0, 14, 21], [94, 9, 22], 2);
  p.box(body, [0, 24, 12], [82, 12, 26], 3);
  for (const s of sides) {
    p.box(black, [36 * s, 11, -140], [3, 13, 201], 1.3);
    p.box(body, [37 * s, 12, -88], [4, 9, 64], 1.4);
    p.box(steel, [36 * s, 13, -244], [6, 19, 51], 2);
    p.box(dark, [34 * s, -12, -144], [5, 58, 19], 2);
    p.box(steel, [38 * s, -13, -146], [7, 43, 11], 2);
    for (const [y, z] of [
      [-17, -91],
      [-30, -29],
      [-6, -271],
      [28, -108],
    ])
      pin(p, 34 * s, y, z);
    p.tube(steel, [35 * s, -18, -58], 10, 9, "x");
    p.box(dark, [41 * s, -23, -47], [6, 9, 35], 2, [0.41, 0, 0]);
    p.tube(mark, [35 * s, -24, -76], 2.8, 4, "x");
    // 侧面嵌板与涂色刻线。
    p.box(dark, [36 * s, -38, -211], [4, 35, 76], 1.6);
    for (let k = 0; k < 3; k++) p.box(mark, [39 * s, -38, -227 + 11 * k], [2, 18, 5], 0, [0.42, 0, 0]);
    for (let k = 0; k < 3; k++) p.box(silver, [39 * s, -33 - 5 * k, -191], [2, 1.7, 21]);
  }
  // 觇孔与折叠支座。
  rail(p, 49, -290, 2);
  p.box(dark, [0, 54, -66], [56, 13, 53], 3);
  p.box(body, [0, 64, -65], [39, 20, 29], 4);
  p.ring(black, [0, 78, -66], 11, 4, "z", 18);
  for (const s of sides) {
    p.box(coat, [s * 19, 74, -65], [8, 28, 26], 2.5);
    pin(p, s * 24, 71, -65, 6);
    p.box(mark, [s * 16, 83, -51], [4, 5, 2]);
  }
  p.tube(body, [0, 10, 114], 26, 206);
  p.tube(steel, [0, 10, 48], 29, 18);
  grip.loft(
    coat,
    "z",
    [
      [106, 0, 7, 58, 63],
      [127, 0, 7, 76, 74],
      [230, 0, 4, 84, 80],
      [257, 0, -6, 81, 103],
    ],
    12,
    true
  );
  p.link(body, [0, -5, 119], [0, -85, 248], 18, 25, 6);
  grip.box(rubber, [0, -32, 260], [81, 149, 32], 9);
  const low = silenced ? -184 : -248;
  mag.loft(
    steel,
    "y",
    [
      [low, 0, -237, 48, 81],
      [low + 21, 0, -233, 48, 81],
      [-116, 0, -218, 48, 83],
      [-57, 0, -211, 48, 83],
    ],
    12,
    true
  );
  mag.box(black, [0, low, -237], [55, 13, 92], 3);
  mag.box(coat, [0, low + 14, -235], [53, 12, 88], 3);
  for (const s of sides) {
    for (let z = -28; z <= 28; z += 14) {
      mag.link(body, [s * 23, -80, -212 + z], [s * 23, low + 23, -233 + z], 3, 3, 6);
    }
  }
  p.tube(black, [0, 13, -309], 41, 33);
  p.tube(steel, [0, 13, -299], 42, 6);
  p.tube(dark, [0, 13, -569], 13, 519);
  if (silenced) {
    grip.loft(
      coat,
      "z",
      [
        [-544, 0, 11, 60, 63],
        [-535, 0, 11, 65, 68],
        [-344, 0, 12, 80, 82],
        [-316, 0, 12, 79, 81],
      ],
      16
    );
    for (let i = 0; i < 15; i++) {
      const z = -528 + i * 14;
      grip.tube(body, [0, 11, z], 35 + i * 0.47, 6, "z", 18);
      if (i % 2 === 0) p.box(black, [0, 45 + i * 0.47, z], [17, 4, 7], 1);
    }
    frontSight(p, -562, 13, true);
    p.tube(black, [0, 13, -753], 24, 320, "z", 24);
    p.tube(coat, [0, 13, -779], 26, 250, "z", 24);
    for (let i = 0; i < 7; i++) p.tube(steel, [0, 13, -622 - i * 7], 26, 3, "z", 24);
    for (const z of [-901, -870, -689]) p.tube(body, [0, 13, z], 27, 8, "z", 24);
    p.tube(mark, [0, 13, -677], 26.5, 4, "z", 24);
    return { tip: [0, 13, -915], frontZ: -425, wide: true };
  }
  p.box(coat, [0, 8, -462], [73, 77, 301], 13);
  rail(p, 49, -612, -320);
  p.box(black, [0, -33, -462], [31, 9, 278], 2);
  for (const s of sides) {
    p.box(body, [37 * s, 5, -463], [7, 29, 253], 3);
    for (let z = -585; z < -332; z += 26) {
      p.box(black, [36 * s, 27, z], [5, 10, 18], 2);
      p.box(black, [36 * s, -14, z], [5, 9, 18], 2);
      p.box(steel, [40 * s, 6, z], [7, 19, 14], 2);
    }
    for (let z = -594; z < -320; z += 125) pin(p, 38 * s, 19, z, 4.5);
  }
  p.tube(dark, [0, 11, -616], 38, 14);
  frontSight(p, -652, 13, true);
  muzzle(p, -858, 13);
  return { tip: [0, 13, -858], frontZ: -453, wide: true };
}

function addOptic(p, root, finishes) {
  const cy = 109;
  p.tube(body, [0, cy, -260], 29, 390, "z", 28);
  p.tube(dark, [0, cy, -427], 56, 112, "z", 28);
  p.tube(body, [0, cy, -338], 56, 73, "z", 28, 30);
  for (const z of [-472, -453, -383]) p.tube(black, [0, cy, z], 57.5, 8, "z", 28);
  for (const z of [-292, -116]) {
    p.box(black, [0, 59, z], [51, 26, 41], 4);
    p.box(steel, [0, 70, z], [40, 23, 33], 3);
    p.tube(black, [0, cy, z], 36, 33, "z", 28);
    p.tube(steel, [0, cy, z], 36.8, 22, "z", 28);
    for (const s of sides) {
      p.box(dark, [s * 34, cy, z], [18, 15, 35], 3);
      pin(p, s * 44, cy, z, 5);
    }
  }
  p.box(dark, [0, cy, -201], [75, 67, 68], 11);
  for (const axis of ["x", "y"]) {
    const at = (d) => (axis === "x" ? [-d, cy, -201] : [0, cy + d, -201]);
    p.tube(black, at(41), 29, 26, axis, 24);
    p.tube(steel, at(51), 30, 12, axis, 24);
    p.tube(dark, at(59), 27, 6, axis, 24);
    p.tube(black, at(62), 19, 3, axis, 24);
    p.tube(silver, at(64), 7, 2, axis, 8);
    for (let i = 0; i < 20; i++) {
      const a = (Math.PI * i) / 10,
        u = 30 * Math.sin(a),
        v = 30 * Math.cos(a);
      const pos = axis === "y" ? [u, cy + 51, -201 + v] : [-51, cy + u, -201 + v];
      p.tube(i % 5 === 0 ? cream : dark, pos, 1.65, i % 5 === 0 ? 13 : 8, axis, 6);
    }
  }
  p.tube(body, [0, cy, -77], 30, 43, "z", 28, 43);
  p.tube(black, [0, cy, -13], 44, 94, "z", 32);
  p.tube(steel, [0, cy, -24], 47, 38, "z", 32);
  for (let i = 0; i < 32; i++) {
    const a = (Math.PI * i) / 16;
    p.tube(dark, [46.5 * Math.cos(a), cy + 46.5 * Math.sin(a), -25], 2.8, 33, "z", 6);
  }
  p.tube(orange, [0, cy, 0], 44.3, 3, "z", 32);
  for (const z of [12, 22, 30]) p.tube(dark, [0, cy, z], 46, 6, "z", 32);
  p.ring(steel, [0, cy, 34], 43, 3, "z", 36);
  p.ring(black, [0, cy, 36], 38, 4, "z", 36);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(36, 40), finishes.lens);
  lens.name = "目镜镀膜";
  lens.position.set(0, cy, 34.5);
  root.add(lens);
}

function addAwp({ metal: p, grip, mag, root, finishes }) {
  const olive = 0x66724b,
    deep = 0x424e32;
  triggerGroup(p, grip, olive);
  grip.loft(
    olive,
    "z",
    [
      [-562, 0, -14, 68, 55],
      [-544, 0, -12, 88, 74],
      [-486, 0, -12, 92, 81],
      [-274, 0, -13, 92, 95],
      [-152, 0, -19, 85, 92],
      [-124, 0, -16, 76, 70],
      [-83, 0, -11, 76, 55],
      [38, 0, -14, 74, 61],
      [65, 0, -18, 75, 59],
    ],
    12,
    true
  );
  grip.box(olive, [0, -29, 177], [81, 69, 262], 10);
  grip.box(deep, [0, -63, 233], [80, 126, 119], 10);
  grip.box(rubber, [0, -59, 296], [84, 144, 35], 10);
  grip.box(rubber, [0, 12, 166], [89, 45, 180], 12);
  grip.box(olive, [0, -124, 122], [64, 31, 235], 8);
  p.tube(black, [0, 23, -503], 21, 987, "z", 24);
  p.tube(body, [0, 24, -166], 30, 395, "z", 24);
  p.tube(steel, [0, 24, -365], 33, 51, "z", 24);
  p.tube(black, [0, 23, -539], 27, 85, "z", 22);
  p.tube(steel, [0, 23, -962], 24, 20);
  p.box(steel, [0, 23, -1028], [56, 54, 112], 9);
  for (const s of sides) {
    p.box(deep, [44 * s, -12, -413], [9, 36, 220], 3);
    for (let z = -490; z < -330; z += 31) p.box(black, [s * 48, -12, z], [6, 16, 23], 2);
    for (const z of [-524, -312, -251, -171]) pin(p, s * 46, -16, z, 7);
    p.box(black, [s * 40, -17, -195], [11, 29, 54], 4);
    p.box(olive, [s * 45, -17, -195], [6, 22, 47], 2);
    for (let z = -1057; z < -984; z += 28) p.box(black, [28 * s, 23, z], [5, 29, 14], 2);
  }
  p.tube(silver, [0, 24, 28], 31, 21);
  p.tube(dark, [0, 24, 43], 25, 10);
  p.link(steel, [19, 22, 12], [72, -18, 53], 9, 8);
  p.oval(black, [75, -18, 55], [40, 40, 40], undefined, 16);
  mag.box(dark, [0, -90, -209], [58, 90, 100], 5);
  mag.box(black, [0, -133, -209], [63, 15, 105], 4);
  rail(p, 52, -335, -60);
  addOptic(p, root, finishes);
  return { tip: [0, 23, -1084], frontZ: -436, wide: true };
}

function addFlash(root, tip, silenced) {
  const flashMat = new THREE.SpriteMaterial({
    map: viewFinishes().flash,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const muzzleFlash = new THREE.Sprite(flashMat);
  muzzleFlash.name = "枪口闪光";
  muzzleFlash.position.set(...tip);
  muzzleFlash.visible = false;
  muzzleFlash.scale.setScalar(silenced ? 95 : 295);
  root.add(muzzleFlash);
  return { muzzleFlash, flashMat };
}

function addUsps({ metal: p, grip, mag }) {
  // USP-S 消音战术手枪（独立短握柄 + 滑套 + 长圆柱消音器）
  grip.loft(
    rubber,
    "y",
    [
      [-148, 0, -24, 34, 52],
      [-115, 0, -30, 38, 56],
      [-65, 0, -38, 40, 58],
      [-20, 0, -44, 42, 62],
    ],
    10,
    true
  );
  // 下机匣与扳机护圈
  p.box(dark, [0, -14, -142], [38, 30, 224], 5);
  p.box(dark, [0, -48, -94], [14, 7, 74], 2);
  p.box(body, [0, -32, -130], [14, 32, 8], 2);
  p.link(steel, [0, -43, -84], [0, -22, -88], 4, 4);
  // 金属滑套
  p.box(steel, [0, 14, -148], [36, 36, 232], 4);
  p.box(black, [0, 18, -124], [38, 12, 54], 2);
  for (const s of sides) {
    for (let z = -66; z > -104; z -= 8) p.box(dark, [18.5 * s, 14, z], [2, 24, 4], 1);
    p.box(dark, [19 * s, 2, -162], [3, 6, 42], 1);
  }
  // 缺口照门与准星
  p.box(black, [0, 36, -54], [24, 10, 14], 2);
  p.box(cream, [0, 37, -48], [5, 5, 2]);
  p.box(black, [0, 36, -248], [8, 12, 12], 1.5);
  p.box(cream, [0, 38, -242], [4, 4, 2]);
  // 标志性长消音器
  p.tube(black, [0, 14, -398], 18, 250, "z", 22);
  p.tube(dark, [0, 14, -278], 19, 18, "z", 22);
  p.tube(steel, [0, 14, -520], 19, 6, "z", 22);
  // 独立可动弹匣
  mag.box(dark, [0, -90, -34], [28, 114, 42], 3, [0.18, 0, 0]);
  mag.box(black, [0, -148, -24], [32, 12, 48], 3);
  return { tip: [0, 14, -526], frontZ: -110, wide: false };
}

function addDeagle({ metal: p, grip, mag }) {
  const chrome = 0xc5ced6,
    brushed = 0x9aa6b2;
  // 沙漠之鹰大口径手枪（宽厚三角枪管 + 亮银拉丝滑套 + 粗壮握柄）
  grip.loft(
    rubber,
    "y",
    [
      [-156, 0, -24, 44, 64],
      [-118, 0, -30, 48, 68],
      [-68, 0, -38, 50, 72],
      [-22, 0, -45, 52, 74],
    ],
    10,
    true
  );
  // 粗壮亮银下机匣与扳机护圈
  p.box(brushed, [0, -14, -172], [48, 36, 268], 5);
  p.box(dark, [0, -54, -104], [18, 9, 86], 2);
  p.box(body, [0, -34, -146], [18, 38, 10], 2);
  p.link(black, [0, -48, -94], [0, -24, -98], 5, 5);
  // 标志性三角形重枪管与滑套
  p.box(chrome, [0, 22, -214], [46, 48, 250], 5);
  p.box(chrome, [0, 22, -92], [50, 48, 116], 5);
  p.box(dark, [0, 48, -220], [22, 6, 232], 1.5);
  p.tube(black, [0, 24, -344], 13, 14, "z", 16);
  for (const s of sides) {
    for (let z = -60; z > -106; z -= 9) p.box(dark, [25.5 * s, 22, z], [2.5, 30, 4], 1);
    p.box(black, [23.5 * s, 28, -220], [2.5, 8, 148], 1);
    pin(p, s * 24, -14, -124, 4);
  }
  // 瞄具
  p.box(black, [0, 52, -58], [28, 11, 16], 2);
  p.box(black, [0, 53, -320], [10, 14, 16], 2);
  p.box(orange, [0, 55, -312], [5, 5, 2]);
  // 独立大口径弹匣
  mag.box(dark, [0, -96, -34], [36, 122, 50], 3, [0.16, 0, 0]);
  mag.box(black, [0, -158, -24], [40, 14, 56], 3);
  return { tip: [0, 24, -352], frontZ: -116, wide: false };
}

export function createWeaponViewModel(weaponId) {
  const root = new THREE.Group();
  root.name = weaponId;
  root.scale.setScalar(0.001);
  const finishes = viewFinishes();
  const parts = { root, finishes, metal: new Parts(), grip: new Parts(), mag: new Parts(), wood: new Parts() };
  const shape =
    weaponId === "ak47"
      ? addAk(parts)
      : weaponId === "awp"
      ? addAwp(parts)
      : weaponId === "usps"
      ? addUsps(parts)
      : weaponId === "deagle"
      ? addDeagle(parts)
      : addM4(parts, weaponId === "m4a1s");
  for (const [name, label, u, v] of [
    ["metal", "金属件", 0.006, 0.006],
    ["grip", "复合材料", 0.009, 0.009],
    ["wood", "木饰面", 0.00235, 0.005],
  ]) {
    if (!parts[name].indices.length) continue;
    parts[name].projectUV(u, v);
    parts[name].mesh(root, label, finishes[name]);
  }
  parts.mag.projectUV(0.007);
  const magazine = parts.mag.mesh(root, "弹匣", finishes.metal);
  const poseArms = addHands(root, finishes.cloth, shape.frontZ, shape.wide);
  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(...shape.tip);
  root.add(muzzleAnchor);
  const flash = addFlash(root, shape.tip, weaponId === "m4a1s" || weaponId === "usps");
  return { root, muzzleAnchor, magazine, poseArms, ...flash };
}
