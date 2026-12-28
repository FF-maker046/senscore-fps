/* 近景表面均在本地生成。相同的涂层和纹理在四个模型之间共用。 */
import * as THREE from "../../vendor/three.module.min.js";
import { randomSequence } from "./geometry.js";

function pattern(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4);
  const random = randomSequence(718);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (x + width * y) * 4;
      const rgb = pixel(x, y, random);
      if (typeof rgb === "number") data[i] = data[i + 1] = data[i + 2] = rgb;
      else data.set(rgb, i);
      data[i + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(new Uint8Array(data.buffer), width, height);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function walnut(x, y, random) {
  const u = (x * 2 * Math.PI) / 512,
    v = (y * 2 * Math.PI) / 256;
  const grain = 17 * v + 2 * Math.sin(u * 2 + v) + 1.8 * Math.sin(u - v * 4) + 0.4 * Math.sin(4 * u + 7 * v);
  const pores = Math.pow(Math.abs(Math.cos(grain * 1.5)), 18);
  const level =
    193 + Math.sin(grain) * 28 + Math.sin(7 * v + u) * 18 + Math.cos(grain * 3) * 10 - 44 * pores + 30 * (random() - 0.5);
  return [level + 15, level, level - 15];
}

function coatedGlass(x, y) {
  const u = x / 128 - 1,
    v = y / 128 - 1;
  const opacity = 1 - Math.min(1, u * u + v * v);
  const reflection = Math.max(0, 1 - Math.abs(v - 0.34 + 0.46 * u) * 6);
  const sky = Math.max(0, v + 0.48 * u - 0.18);
  const shine = 170 * reflection * reflection + 110 * sky;
  return [8 + 38 * opacity + shine * 0.56, 12 + 90 * opacity + shine, 24 + 112 * opacity + 1.25 * shine];
}

function muzzleGlow(x, y, random) {
  const u = (x - 64) / 64,
    v = (y - 64) / 64;
  const a = Math.atan2(u, v);
  const r = Math.hypot(u, v);
  const streaks = Math.pow(Math.max(0, Math.cos(7 * a + 0.42 * Math.sin(4 * a))), 8);
  const glow = Math.max(0, 1 - r) ** 3;
  const flare = Math.max(0, 1 - r / (0.28 + 0.69 * streaks));
  const hot = Math.max(0, 1 - r * 4.5);
  const light = (glow + 1.6 * flare) * (0.66 + 0.34 * random());
  return [255 * light, 119 * light + 160 * hot, 25 * light + 180 * hot];
}

let shared;

export function viewFinishes() {
  if (shared) return shared;
  const steel = pattern(256, 256, (x, y, r) => 198 + 52 * r() + 9 * Math.sin(y * 11 + x * 0.09));
  const cloth = pattern(128, 128, (x, y, r) => {
    const weave = (x + y) % 6 < 3 ? Math.cos(x * 2) : Math.sin(y * 2);
    return 194 + 28 * weave + 34 * r() + (x % 32 < 2 || y % 32 < 2 ? -25 : 0);
  });
  const wood = pattern(512, 256, walnut);
  const lens = pattern(256, 256, coatedGlass);
  lens.colorSpace = THREE.SRGBColorSpace;
  function finish(map, metalness, roughness, bumpScale) {
    return new THREE.MeshStandardMaterial({
      map,
      metalness,
      roughness,
      bumpMap: map,
      bumpScale,
      vertexColors: true,
    });
  }
  shared = {
    metal: finish(steel, 0.48, 0.38, 0.008),
    grip: finish(steel, 0.12, 0.66, 0.012),
    wood: finish(wood, 0.05, 0.39, 0.018),
    cloth: finish(cloth, 0.01, 0.86, 0.027),
    lens: new THREE.MeshBasicMaterial({ map: lens, toneMapped: false }),
    flash: pattern(128, 128, muzzleGlow),
  };
  return shared;
}

// 枪模只随第一人称视角运动，独立布光使迎光、背光和转身时都能辨认轮廓。
export function buildViewScene(camera) {
  const scene = new THREE.Scene();
  scene.name = "第一人称";
  const light = (color, strength, x, y, z) => {
    const source = new THREE.DirectionalLight(color, strength);
    source.position.set(x, y, z);
    scene.add(source);
  };
  scene.add(new THREE.HemisphereLight(0xe8f4ff, 0xb5bfcb, 1.95));
  light(0xffedda, 2.35, -4, 6, 3);
  light(0xb2deff, 3.55, 3, 4, -5);
  light(0xceecff, 1.3, -6, 1, -4);
  const viewCamera = new THREE.PerspectiveCamera(camera.fov, camera.aspect, 0.025, 5);
  const weaponGroup = new THREE.Group();
  scene.add(weaponGroup);
  return { viewScene: scene, viewCamera, weaponGroup };
}
