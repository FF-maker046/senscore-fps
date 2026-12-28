/* 靶道的程序化表面。静态明暗、磨痕和标线只在初始化时生成一次。 */
import * as THREE from "../../vendor/three.module.min.js";
import { randomSequence } from "./geometry.js";

export function paintedSurface(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  // 混凝土等表面需要读取像素叠加纹理，避免初始化时在 GPU 和 CPU 之间来回拷贝。
  draw(canvas.getContext("2d", { willReadFrequently: true }), width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function grain(ctx, amount, seed) {
  const { width, height } = ctx.canvas;
  const rng = randomSequence(seed);
  const pixels = ctx.getImageData(0, 0, width, height);
  const data = pixels.data;
  for (let n = 0; n < data.length; n += 4) {
    const noise = (rng() - 0.5) * amount;
    data[n] += noise;
    data[n + 1] += noise;
    data[n + 2] += noise;
  }
  ctx.putImageData(pixels, 0, 0);
}

function pool(ctx, x, y, rx, ry, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(1, "transparent");
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function gradient(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [stop, color] of stops) g.addColorStop(stop, color);
  return g;
}

function floorMap(ctx, w, h) {
  const rng = randomSequence(616);
  ctx.save();
  // 横向 ±9 米，纵向由起点后 4 米延伸至 42 米。
  ctx.setTransform(w / 18, 0, 0, -h / 46, w / 2, (42 * h) / 46);
  ctx.fillStyle = "#59646c";
  ctx.fillRect(-9, -4, 18, 46);
  for (let d = -5; d < 43; d += 2.5) {
    for (let x = -9; x < 9; x += 2) {
      ctx.fillStyle = "rgba(8,22,36," + (0.04 + 0.1 * rng()) + ")";
      ctx.fillRect(x, d, 2, 2.5);
      ctx.strokeStyle = "#242f3abc";
      ctx.lineWidth = 0.021;
      ctx.strokeRect(x, d, 2, 2.5);
      ctx.strokeStyle = "#dde6ef32";
      ctx.lineWidth = 0.012;
      ctx.strokeRect(x + 0.022, d + 0.022, 1.956, 2.456);
    }
  }
  for (let i = 0; i < 800; i++) {
    pool(ctx, rng() * 18 - 9, rng() * 46 - 4, rng() * 1.6 + 0.2, rng() * 1.8 + 0.1, i % 2 ? "#24354023" : "#c7cfd316");
  }
  // 观察位固定，在地面烘焙天窗亮斑和钢梁留下的斜影。
  for (let z = -5; z < 42; z += 5) {
    ctx.save();
    ctx.transform(1, 0.33, 0, 1, 0, z);
    ctx.fillStyle = gradient(ctx, -9, 0, 9, 0, [
      [0, "#e8f8ff00"],
      [0.18, "#ecfaff66"],
      [0.6, "#bfe1ff18"],
      [1, "#bfe1ff00"],
    ]);
    for (let i = 0; i < 3; i++) ctx.fillRect(-9, 0.3 + i * 1.37, 18, 1.29);
    ctx.restore();
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.fillStyle = "#1425366e";
    ctx.fillRect(2.75, -4, 0.6, 46);
    for (let d = -4; d < 42; d += 0.23) {
      ctx.fillStyle = "#111e2b8c";
      ctx.fillRect(2.82, d, 0.46, 0.075);
    }
    for (const [x, width, fill] of [
      [2.67, 0.044, "#e3e4db"],
      [3.4, 0.082, "#e1923c"],
      [6.05, 0.05, "#c3d2d1"],
      [7.3, 1.5, "#202e39"],
    ]) {
      ctx.fillStyle = fill;
      ctx.fillRect(x, -4, width, 46);
    }
    for (let d = 0; d < 42; d++) {
      ctx.fillStyle = d % 5 ? "#aabfc7" : "#ffa435";
      ctx.fillRect(2.66 - (d % 5 ? 0.14 : 0.42), d, d % 5 ? 0.14 : 0.42, 0.04);
      ctx.fillRect(5.83, d, 0.22, 0.04);
    }
    for (let d = 5; d < 42; d += 5) {
      ctx.fillStyle = "#b6d4ed55";
      ctx.fillRect(0, d, 6.04, 0.042);
      pool(ctx, 2.02, d * 0.24, 0.42, 1.6, "#c2e3ff33");
      pool(ctx, 6.6, d - 0.3, 2.2, 2.9, "#d6e6ef33");
    }
    ctx.fillStyle = gradient(ctx, 0, 0, 8.8, 0, [
      [0, "#08122200"],
      [0.8, "#08122200"],
      [1, "#030a12fa"],
    ]);
    ctx.fillRect(0, -4, 9, 46);
    ctx.restore();
  }
  for (let d = 5; d <= 40; d += 5) {
    ctx.save();
    ctx.translate(0, d);
    ctx.scale(1, -1);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f1ede0b3";
    ctx.font = "bold 0.55px Arial";
    for (const s of [-1, 1]) ctx.fillText(String(d).padStart(2, "0"), 1.88 * s, 0.59);
    ctx.restore();
  }
  for (let i = 0; i < 3200; i++) {
    const x = rng() * 18 - 9,
      d = rng() * 46 - 4;
    ctx.fillStyle = i % 2 ? "#252b3326" : "#c8d8e020";
    ctx.fillRect(x, d, 0.012 + rng() * 0.08, rng() * 0.28);
  }
  ctx.restore();
  grain(ctx, 24, 0x4321);
}

function panelMap(ctx, w, h) {
  // 每块 5 × 4 米。暖色墙裙、拼缝、阴角和吸音板。
  ctx.fillStyle = gradient(ctx, 0, 0, 0, h, [
    [0, "#536575"],
    [0.12, "#b6c3c8"],
    [0.48, "#93a7b4"],
    [0.75, "#7c8990"],
    [1, "#4b5560"],
  ]);
  ctx.fillRect(0, 0, w, h);
  const rng = randomSequence(328);
  for (let i = 0; i < 100; i++) {
    pool(ctx, w * rng(), h * rng(), rng() * 160 + 1, rng() * 220 + 1, i % 2 ? "#3e484f20" : "#ded3c614");
  }
  ctx.fillStyle = "#394b5c";
  ctx.fillRect(0, 315, w, h);
  ctx.fillStyle = "#ed872a";
  ctx.fillRect(0, 259, w, 51);
  ctx.fillStyle = "#edf0e3";
  ctx.fillRect(0, 304, w, 4);
  for (let x = 0; x <= w; x += w / 4) {
    ctx.fillStyle = "#10151d8a";
    ctx.fillRect(x - 2, 0, 3, h);
    ctx.fillStyle = "#d8e3e74a";
    ctx.fillRect(x + 2, 0, 2, h);
    ctx.fillStyle = "#15232f9e";
    for (const y of [40, 215, 334]) {
      ctx.beginPath();
      ctx.arc(x + 18, y, 3, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  for (let x = 0; x < w; x += 9) {
    ctx.fillStyle = "#14202f7d";
    ctx.fillRect(x, 350, 4, 140);
  }
  ctx.fillStyle = gradient(ctx, 0, 0, w, 0, [
    [0, "#0b1425cc"],
    [0.17, "#10192100"],
    [0.83, "#10192100"],
    [1, "#0b1425cc"],
  ]);
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = gradient(ctx, 0, 350, 0, h, [
    [0, "#10192100"],
    [1, "#07121aee"],
  ]);
  ctx.fillRect(0, 350, w, h - 350);
  grain(ctx, 27, 98);
}

function skylightMap(ctx, w, h) {
  ctx.fillStyle = gradient(ctx, 0, 0, 0, h, [
    [0, "#75acce"],
    [0.66, "#d3edff"],
    [1, "#faffff"],
  ]);
  ctx.fillRect(0, 0, w, h);
  const rng = randomSequence(148);
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = "#849aac29";
    ctx.fillRect(rng() * w, h * (0.5 + rng() * 0.41), rng() * 80, h);
  }
  for (let x = 0; x < w; x += w / 6) {
    ctx.fillStyle = "#ffffff22";
    ctx.fillRect(x + 3, 0, w / 12, h);
    ctx.fillStyle = "#4d667a";
    ctx.fillRect(x, 0, 5, h);
  }
  ctx.fillStyle = gradient(ctx, 0, 0, 0, h, [
    [0, "#1328408a"],
    [0.15, "#14243600"],
    [0.91, "#15283700"],
    [1, "#22324491"],
  ]);
  ctx.fillRect(0, 0, w, h);
}

function ceilingMap(ctx, w, h) {
  ctx.fillStyle = gradient(ctx, 0, 0, 0, h, [
    [0, "#202d39"],
    [0.42, "#627481"],
    [1, "#263645"],
  ]);
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 16) {
    ctx.fillStyle = "#0e192977";
    ctx.fillRect(x, 0, 8, h);
    ctx.fillStyle = "#ccd7e444";
    ctx.fillRect(x + 8, 0, 2, h);
  }
  for (let x = 0; x <= w; x += w / 4) {
    ctx.fillStyle = "#18232f";
    ctx.fillRect(x, 0, 7, h);
  }
}

function endMap(ctx, w, h) {
  ctx.fillStyle = "#2f4051";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 12; i++) {
    const x = (i * w) / 12;
    ctx.fillStyle = "#122231";
    ctx.fillRect(x, 0, 6, h);
    ctx.fillStyle = "#5e7180";
    ctx.fillRect(x + 6, 0, 2, h);
    pool(ctx, x + w / 24, h * 0.38, 120, 300, "#8297ab55");
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#d9e4ef";
  ctx.font = "900 76px Arial";
  ctx.fillText("S E N S C O R E", w / 2, h * 0.32);
  ctx.fillStyle = "#ff9836";
  ctx.fillRect(w / 2 - 55, h * 0.39, 110, 9);
  ctx.fillStyle = "#18232d";
  ctx.fillRect(0, h * 0.89, w, h * 0.11);
  for (let y = h * 0.55; y < h * 0.9; y += 12) {
    ctx.fillStyle = "#09152544";
    ctx.fillRect(0, y, w, 4);
  }
  grain(ctx, 12, 782);
}

function sprayMap(ctx, w, h, centerY) {
  ctx.fillStyle = "#e6ebea";
  ctx.fillRect(0, 0, w, h);
  const cx = w * 0.5,
    cy = h * centerY;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "#4a62752a";
  for (let i = -22; i <= 22; i++) {
    ctx.fillRect(-w / 2, i * 32 - 1, w, 2);
    ctx.fillRect(i * 32 - 1, -h, 2, h * 2);
  }
  ctx.fillStyle = "#354b5d80";
  ctx.fillRect(-w / 2, -2, w, 4);
  ctx.fillRect(-2, -h, 4, h * 2);
  for (const [r, fill, edge, thick] of [
    [302, "#f4f3ed77", "#24364b", 7],
    [245, "#e2ebefa1", "#5b7185", 4],
    [183, "#1c3044", "#23374a", 4],
    [131, "#293f53", "#90a7b6", 4],
    [74, "#ee602b", "#f5f3df", 6],
    [24, "#c62c18", "#f9eeda", 5],
  ]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = thick;
    ctx.strokeStyle = edge;
    ctx.stroke();
  }
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = "#172e45";
    ctx.fillRect(-6, 283, 12, 53);
    ctx.fillStyle = "#f6efe2";
    ctx.fillRect(-3, 95, 6, 84);
    ctx.rotate(Math.PI / 2);
  }
  ctx.restore();
  ctx.fillStyle = "#223347";
  ctx.fillRect(0, 0, w, 98);
  ctx.fillStyle = "#fe963a";
  ctx.fillRect(0, 0, 153, 98);
  ctx.fillStyle = "#192530";
  ctx.font = "900 64px Arial";
  ctx.fillText("01", 37, 72);
  ctx.fillStyle = "#f7fafb";
  ctx.font = "bold 44px Arial";
  ctx.fillText("SENSCORE", 184, 66);
  ctx.fillStyle = "#d7e0e3";
  ctx.font = "bold 28px Consolas";
  ctx.fillText("PRECISION  /  4.1 M", 685, 61);
  for (const s of [-1, 1]) {
    const x = cx + 418 * s;
    ctx.fillStyle = "#24384c";
    for (let i = -15; i <= 9; i++) {
      ctx.fillRect(x, cy + i * 32 - 2, (i % 5 ? 18 : 37) * s, i % 5 ? 3 : 6);
    }
    for (const y of [218, cy, 904]) {
      ctx.fillStyle = "#273d4e";
      ctx.fillRect(x - 60 * s, y - 4, 40 * s, 8);
      ctx.fillRect(x - 40 * s - 4, y - 20, 8, 40);
    }
  }
  ctx.strokeStyle = "#1d3144";
  ctx.lineWidth = 12;
  ctx.strokeRect(0, 0, w, h);
  grain(ctx, 12, 142);
}

// 按主光方向在地面预烘焙软投影，靶座处最深，向远端逐渐变淡。
function targetShadow(ctx) {
  ctx.save();
  ctx.translate(88, 177);
  ctx.transform(1, 0, 0.75, -0.625, 0, 0);
  ctx.filter = "blur(6px)";
  ctx.fillStyle = gradient(ctx, 0, 0, 0, 160, [
    [0, "#06101d96"],
    [1, "#0b172344"],
  ]);
  ctx.beginPath();
  ctx.rect(-19, 71, 38, 55);
  for (const s of [-1, 1]) {
    ctx.rect(s * 15 - 7, 4, 14, 74);
    ctx.rect(s * 22 - 6, 77, 12, 42);
  }
  ctx.rect(-7, 124, 14, 13);
  ctx.arc(0, 145, 12, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
  pool(ctx, 88, 177, 66, 59, "#010612f0");
}

export function createRangeTextures(centerY) {
  const floor = paintedSurface(1152, 2944, floorMap);
  const panels = paintedSurface(640, 512, panelMap);
  const windows = paintedSurface(768, 256, skylightMap);
  const ceiling = paintedSurface(1024, 320, ceilingMap);
  const end = paintedSurface(1536, 608, endMap);
  const target = paintedSurface(1024, 1024, (ctx, w, h) => sprayMap(ctx, w, h, centerY));
  const shadow = paintedSurface(128, 128, (ctx) => pool(ctx, 64, 64, 64, 64, "#010612ed"));
  const contactShadow = paintedSurface(256, 256, targetShadow);
  const hole = paintedSurface(64, 64, (ctx) => {
    pool(ctx, 32, 32, 32, 32, "#000000e0");
    const rng = randomSequence(41);
    ctx.beginPath();
    for (let i = 0; i <= 23; i++) {
      const angle = (i / 23) * Math.PI * 2;
      const r = 13 + rng() * 7;
      ctx.lineTo(32 + Math.cos(angle) * r, 32 + Math.sin(angle) * r);
    }
    ctx.closePath();
    ctx.fillStyle = "#13181a";
    ctx.fill();
    ctx.strokeStyle = "#9e948a";
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  return { floor, panels, windows, ceiling, end, target, shadow, contactShadow, hole };
}
