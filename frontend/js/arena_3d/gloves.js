import * as THREE from "../../vendor/three.module.min.js";
import { Parts } from "./geometry.js";

const seam = 0x111923,
  glove = 0x283543,
  pad = 0x465465,
  edge = 0x718090;
const sleeve = 0x394755,
  fold = 0x27313b,
  amber = 0xe39132;
const FORWARD = new THREE.Vector3(0, 0, 1);

// 前臂以腕部为原点，检视时腕部随护木转动，肘部始终在画面外。
function makeSleeve(material) {
  const pieces = new Parts();
  const cloth = [
    [51, 0, 0, 90, 87],
    [64, 0, 0, 119, 106],
    [74, 0, 0, 123, 117],
    [81, -2, 0, 113, 111],
    [99, -3, 2, 124, 121],
    [110, 1, -1, 113, 108],
    [122, -1, -2, 114, 112],
    [162, 1, 0, 133, 124],
    [196, 2, 2, 145, 138],
    [210, 0, 1, 142, 132],
    [236, 3, 1, 151, 142],
    [262, 0, 0, 149, 143],
    [295, 1, 0, 166, 155],
    [355, 2, -4, 169, 163],
    [470, 4, -6, 177, 170],
    [710, 5, -8, 190, 188],
  ];
  pieces.loft(sleeve, "z", cloth, 16);
  pieces.loft(
    glove,
    "z",
    [
      [-19, 0, 0, 69, 66],
      [0, 0, 0, 87, 84],
      [61, 0, 0, 94, 92],
      [68, 0, 0, 89, 85],
    ],
    16
  );
  pieces.tube(seam, [0, 0, 32], 48, 34, "z", 20);
  pieces.tube(pad, [0, 0, 32], 49, 25, "z", 20);
  for (const z of [17, 46]) pieces.ring(edge, [0, 0, z], 48, 1.1);
  pieces.box(glove, [-7, 46, 32], [56, 12, 35], 5);
  pieces.box(fold, [-7, 53, 32], [42, 5, 25], 2);
  for (let x = -15; x < 8; x += 8) pieces.box(amber, [x, 56, 32], [4, 1.2, 14], 0, [0, -0.38, 0]);
  for (let i = 3; i < cloth.length - 1; i++) {
    const point = ([z, x, y, w, h]) => [x - w * 0.403, y + h * 0.29, z];
    pieces.link(fold, point(cloth[i]), point(cloth[i + 1]), 2.7, 2.7, 6);
  }
  pieces.projectUV(0.009);
  return new THREE.Mesh(pieces.geometry(), material);
}

function supportHand(parts, at, wide) {
  const r = wide ? 42 : 36;
  parts.oval(glove, [-34, -55, at + 12], [102, 78, 135], [0.2, -0.19, -0.38], 18);
  parts.oval(glove, [-58, -69, at + 49], [80, 77, 92], [0.26, -0.34, 0], 16);
  parts.oval(pad, [-69, -44, at + 19], [24, 52, 87], [0.23, -0.12, -0.32], 14);
  // 四指自掌心绕过护木下沿，指节位于远侧，拇指贴合近侧。
  for (let i = 0; i < 4; i++) {
    const z = at - 45 + i * 26,
      y = -36 - (i === 3 ? 4 : 0);
    const width = 13 - (i === 3 ? 2 : 0);
    parts.link(glove, [-44, y - 13, z + 3], [r - 12, y - 11, z], width + 2, width);
    parts.oval(pad, [r - 12, y - 10, z], [31, 31, width * 1.9]);
    parts.link(glove, [r - 9, y - 12, z], [r, y + 17, z - 4], width, width - 1);
    parts.oval(glove, [r - 1, y + 17, z - 4], [22, 29, width * 1.85]);
    parts.oval(pad, [-43, y - 24, z], [44, 22, width * 1.65], [0, 0, 0.3]);
  }
  parts.oval(glove, [-51, -21, at + 4], [48, 80, 65], [-0.5, 0, -0.16], 16);
  parts.link(glove, [-51, -4, at - 2], [-r - 7, 12, at - 46], 19, 16);
  parts.oval(glove, [-r - 7, 12, at - 50], [33, 33, 46], [0.12, -0.09, 0], 16);
  parts.oval(pad, [-r - 19, 13, at - 49], [11, 19, 31], [0.12, -0.09, 0]);
  parts.oval(pad, [-63, -5, at - 10], [13, 29, 33], [-0.79, 0, 0]);
  parts.link(edge, [-68, -29, at + 29], [-64, -17, at - 4], 1.3, 1.3, 6);
  return [-61, -75, at + 53];
}

function rearHand(parts) {
  parts.oval(glove, [36, -99, -13], [70, 125, 91], [-0.17, 0, 0.2], 16);
  parts.oval(pad, [60, -102, 10], [50, 80, 91], [-0.41, 0.38, 0]);
  for (let i = 0; i < 3; i++) {
    const y = -88 - 23 * i,
      z = -55 + 6 * i;
    parts.link(glove, [34, y, z + 12], [-12, y, z], 13, 13);
    parts.oval(glove, [-16, y, z + 5], [29, 26, 36], [0, 0.25, 0]);
    parts.oval(glove, [-23, y - 1, z + 22], [24, 25, 46], [0, -0.19, -0.03]);
    parts.oval(pad, [-32, y, z + 23], [9, 17, 30], [0, -0.13, 0]);
  }
  parts.link(glove, [36, -70, -24], [20, -63, -92], 12.5, 11);
  parts.link(glove, [20, -63, -92], [0, -65, -102], 11, 10);
  parts.oval(glove, [-20, -59, -26], [36, 41, 89], [-0.25, 0.35, 0]);
  return [53, -107, 24];
}

export function addHands(root, material, frontZ, wide) {
  const support = new THREE.Group();
  support.position.z = frontZ;
  root.add(support);
  const front = new Parts(),
    rear = new Parts();
  const wrists = [supportHand(front, 0, wide), rearHand(rear)];
  front.projectUV(0.014);
  front.mesh(support, "支撑手套", material);
  rear.projectUV(0.014);
  rear.mesh(root, "持枪手套", material);
  const left = makeSleeve(material);
  const right = new THREE.Mesh(left.geometry, material);
  left.name = "支撑臂";
  right.name = "持枪臂";
  const arms = [left, right];
  arms.forEach((arm, i) => {
    arm.position.set(...wrists[i]);
    (i === 0 ? support : root).add(arm);
  });
  const elbows = [new THREE.Vector3(-0.32, -0.47, 0.12), new THREE.Vector3(0.56, -0.52, 0.14)];
  const local = new THREE.Vector3();
  return (reach = 0, magazine = null) => {
    // 支撑手先绕开护木，再握住弹匣并跟随它移动。
    const arc = 4 * reach * (1 - reach);
    support.position.set(-43 * arc, -95 * reach - 57 * arc, frontZ - (frontZ + 202) * reach);
    support.rotation.set(1.14 * reach, 0, 0);
    if (magazine && reach > 0) {
      support.position.add(magazine.position);
      support.rotation.z = magazine.rotation.z;
    }
    arms.forEach((arm, i) => {
      arm.parent.worldToLocal(local.copy(elbows[i]));
      const length = local.sub(arm.position).length();
      arm.quaternion.setFromUnitVectors(FORWARD, local.normalize());
      arm.scale.z = length / 710;
    });
  };
}
