/* 室内标定馆。静态结构按材质合批，移动靶的正面单独参与射线判定。 */
import * as THREE from "../../vendor/three.module.min.js";
import { Parts } from "./geometry.js";
import { createRangeTextures, paintedSurface } from "./range-textures.js";

export const EYE_HEIGHT = 1.62;
const PANEL_SIZE = 4.1;
const PANEL_MID = 2.2;
export const BULLSEYE_Y = 0.5 + (PANEL_MID - EYE_HEIGHT) / PANEL_SIZE;
const PI = Math.PI;
const steel = 0x435569,
  trim = 0x869bad,
  ink = 0x192631,
  orange = 0xf18b26;
const pale = 0xf3f4ea;

function graphic(map) {
  return new THREE.MeshBasicMaterial({ map, toneMapped: false });
}

function surface(parent, name, map, size, at, rot) {
  const face = new THREE.Mesh(new THREE.PlaneGeometry(...size), graphic(map));
  face.position.set(...at);
  if (rot) face.rotation.set(...rot);
  face.name = name;
  parent.add(face);
  return face;
}

function addStructure(scene, maps) {
  const frame = new Parts(),
    light = new Parts(),
    panels = new Parts(),
    windows = new Parts();
  const ceiling = new Parts(),
    ducts = new Parts();
  surface(scene, "标定道", maps.floor, [18, 46], [0, 0, -19], [-PI / 2, 0, 0]);
  surface(scene, "末端吸音墙", maps.end, [18, 7], [0, 3.5, -42]);
  surface(scene, "入口墙", maps.end, [18, 7], [0, 3.5, 4], [0, PI, 0]);
  // 结构开间从观察位后方延伸到尽头，封闭转身时曾经露空的后墙。
  for (let z = 3.5; z > -42; z -= 5) {
    const mid = z - 2.5;
    ceiling.add(new THREE.PlaneGeometry(18, 5.02), 0xffffff, [0, 7, mid], [PI / 2, 0, 0]);
    frame.box(ink, [0, 6.77, z], [18, 0.46, 0.18]);
    frame.box(steel, [0, 6.52, z], [18, 0.085, 0.42]);
    frame.box(trim, [0, 6.49, z + 0.21], [18, 0.028, 0.03]);
    for (const s of [-1, 1]) {
      panels.add(new THREE.PlaneGeometry(5.02, 4.08), 0xffffff, [s * 8.98, 2.04, mid], [0, (-s * PI) / 2, 0]);
      windows.add(new THREE.PlaneGeometry(5.02, 2.94), 0xffffff, [s * 8.96, 5.52, mid], [0, (-s * PI) / 2, 0]);
      frame.box(steel, [s * 8.74, 3.5, z], [0.48, 7, 0.36]);
      frame.box(ink, [s * 8.48, 3.5, z], [0.08, 7, 0.45]);
      frame.box(trim, [s * 8.43, 3.9, z + 0.15], [0.045, 5.1, 0.12]);
      frame.box(ink, [s * 8.58, 0.62, z], [0.83, 1.24, 0.76], 0.055);
      frame.box(orange, [s * 8.58, 1.09, z], [0.87, 0.1, 0.8]);
      for (const y of [0.3, 0.58, 0.86]) {
        frame.box(steel, [s * 8.12, y, z], [0.1, 0.18, 0.65], 0.013);
      }
      frame.box(steel, [s * 8.85, 4.05, mid], [0.38, 0.2, 5.04]);
      frame.box(steel, [s * 8.86, 5.47, mid], [0.22, 0.12, 5.04]);
      frame.link(steel, [s * 8.49, 4.48, z], [s * 6.42, 6.58, z], 0.154, 0.154, 4);
      frame.link(trim, [s * 8.43, 4.48, z + 0.12], [s * 6.42, 6.55, z + 0.12], 0.045, 0.045, 4);
      frame.link(steel, [s * 8.8, 4.08, z], [s * 8.8, 6.8, z - 5], 0.08, 0.08, 4);
      // 侧向护栏与暖色识别灯，不进入中央训练区域。
      frame.box(ink, [s * 8.66, 0.36, mid], [0.44, 0.72, 4.8]);
      frame.box(steel, [s * 8.6, 0.77, mid], [0.55, 0.1, 4.8]);
      light.box(0xffab55, [s * 8.405, 0.55, mid], [0.06, 0.057, 4.34]);
      frame.box(steel, [s * 8.76, 3.35, mid], [0.33, 0.28, 4.55]);
      frame.box(ink, [s * 8.56, 3.29, mid], [0.14, 0.18, 4.28]);
      light.box(0xfff1d8, [s * 8.49, 3.26, mid], [0.045, 0.06, 3.88]);
      // 通风筒、卡箍、分段灯槽与吊杆。
      ducts.tube(0x81919d, [s * 5.68, 6.24, mid], 0.39, 5.01, "z");
      for (const dz of [-1.8, 0, 1.8]) {
        ducts.tube(steel, [s * 5.68, 6.24, mid + dz], 0.411, 0.07, "z");
      }
      frame.box(steel, [s * 2.94, 6.11, mid], [0.52, 0.2, 5.02]);
      frame.box(ink, [s * 2.94, 5.99, mid], [0.45, 0.08, 4.72]);
      light.box(0xe5f7ff, [s * 2.94, 5.93, mid], [0.32, 0.07, 4.5]);
      frame.box(ink, [s * 2.94, 6.45, z], [0.07, 0.9, 0.09]);
      frame.box(ink, [s * 1.54, 6.45, mid], [0.14, 0.28, 5.02]);
      frame.box(orange, [s * 1.54, 6.34, z], [0.17, 0.055, 1.3]);
    }
    frame.box(steel, [0, 6.36, z], [3.2, 0.17, 0.37]);
    light.box(0xd9efff, [0, 6.26, z], [2.68, 0.065, 0.21]);
  }
  for (const side of [-1, 1]) {
    for (const d of [5, 10, 15, 20, 25, 30, 35]) {
      const z = -d;
      frame.box(ink, [8.57 * side, 2.61, z], [0.29, 0.98, 1.97], 0.04);
      // 将距离牌略转向观察位，在远处仍能辨认。
      const yaw = -side * 1.04;
      frame.box(ink, [8.07 * side, 2.6, z], [1.84, 0.91, 0.1], 0.034, [0, yaw, 0]);
      frame.box(orange, [8.06 * side, 2.14, z], [1.82, 0.047, 0.105], 0, [0, yaw, 0]);
    }
    frame.box(ink, [7.2 * side, 3, -41.88], [0.82, 6, 0.15]);
    light.box(0xffa439, [7.2 * side, 3.08, -41.73], [0.18, 5.08, 0.15]);
  }
  const numbers = new Parts();
  const signs = paintedSurface(512, 1792, (ctx, w) => {
    for (let row = 0; row < 7; row++) {
      ctx.fillStyle = "#142433";
      ctx.fillRect(0, row * 256, w, 256);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 171px Arial";
      ctx.fillStyle = "#f4f8fc";
      ctx.fillText(String(5 * (row + 1)).padStart(2, "0"), 194, row * 256 + 138);
      ctx.fillStyle = "#ffac46";
      ctx.font = "bold 106px Arial";
      ctx.fillText("M", 366, row * 256 + 160);
    }
  });
  for (let i = 0; i < 7; i++)
    for (const side of [-1, 1]) {
      const label = new THREE.PlaneGeometry(1.75, 0.84);
      const uv = label.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setY(j, (uv.getY(j) * 0.96 + 6.02 - i) / 7);
      numbers.add(label, 0xffffff, [side * 8.01, 2.6, -5 * (i + 1) + 0.035], [0, -side * 1.04, 0]);
    }
  numbers.mesh(scene, "距离牌", graphic(signs));
  panels.mesh(scene, "吸音墙板", graphic(maps.panels));
  windows.mesh(scene, "高侧采光窗", graphic(maps.windows));
  ceiling.mesh(scene, "顶棚", graphic(maps.ceiling));
  frame.mesh(scene, "立柱与桁架", new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.64, metalness: 0.12 }));
  ducts.mesh(scene, "筒体与卡箍", new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.2 }));
  light.mesh(scene, "灯槽", new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
}

function addMovingWall(scene, maps) {
  const sprayWallGroup = new THREE.Group();
  sprayWallGroup.name = "移动靶架";
  const frame = new Parts(),
    lit = new Parts();
  frame.box(ink, [0, 2.18, -0.19], [4.51, 4.32, 0.32], 0.055);
  frame.box(steel, [0, 0.1, -0.15], [4.95, 0.2, 0.95], 0.04);
  frame.box(ink, [0, 4.4, -0.04], [4.72, 0.28, 0.46], 0.052);
  lit.box(0xe0f3ff, [0, 4.37, 0.2], [3.62, 0.049, 0.025]);
  for (const s of [-1, 1]) {
    frame.box(steel, [2.196 * s, 2.23, 0.04], [0.252, 4.29, 0.28], 0.036);
    frame.box(orange, [2.196 * s, 2.49, 0.194], [0.162, 3.12, 0.036]);
    for (const y of [0.38, 4.04]) {
      frame.box(ink, [2.15 * s, y, 0.21], [0.43, 0.21, 0.12], 0.024);
      frame.tube(trim, [2.15 * s, y, 0.278], 0.054, 0.032, "z", 6);
    }
    frame.box(ink, [2.13 * s, 0.16, 0.05], [0.57, 0.32, 1.17], 0.07);
    frame.box(orange, [2.13 * s, 0.18, 0.633], [0.42, 0.09, 0.041]);
    lit.box(0xffab49, [2.05 * s, 4.4, 0.2], [0.27, 0.1, 0.03]);
  }
  frame.mesh(
    sprayWallGroup,
    "靶架包边",
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 })
  );
  lit.mesh(sprayWallGroup, "靶架灯带", new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const wallMesh = surface(sprayWallGroup, "计分靶面", maps.target, [PANEL_SIZE, PANEL_SIZE], [0, PANEL_MID, 0]);
  wallMesh.userData.isSprayWall = true;
  const shade = surface(sprayWallGroup, "靶架接触影", maps.shadow, [7.3, 2.9], [0, 0.004, -0.38], [-PI / 2, 0, 0]);
  shade.material.transparent = true;
  shade.material.depthWrite = false;
  sprayWallGroup.position.z = -15;
  scene.add(sprayWallGroup);
  return { sprayWallGroup, wallMesh, targetCenterLocal: new THREE.Vector3(0, EYE_HEIGHT, 0) };
}

export function buildRangeScene(scene) {
  const maps = createRangeTextures(BULLSEYE_Y);
  scene.background = new THREE.Color(0x91aabe);
  scene.fog = new THREE.FogExp2(0x819aac, 0.012);
  const sky = new THREE.HemisphereLight(0xdef1ff, 0xaab6c6, 1.85);
  const key = new THREE.DirectionalLight(0xfff2dc, 2.36);
  key.position.set(-6, 8, 5);
  const rim = new THREE.DirectionalLight(0xa7dcff, 1.96);
  rim.position.set(5, 4, -7);
  scene.add(sky, key, rim);
  addStructure(scene, maps);
  return { ...addMovingWall(scene, maps), bulletHoleTex: maps.hole, contactShadow: maps.contactShadow };
}
