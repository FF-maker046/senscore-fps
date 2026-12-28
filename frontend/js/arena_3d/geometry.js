/* 局部坐标下造型，按材质与命中区域合并为索引网格。 */
import * as THREE from "../../vendor/three.module.min.js";

const TAU = Math.PI * 2;
const Y = new THREE.Vector3(0, 1, 0);
const directions = {
  x: [0, 0, -Math.PI / 2],
  y: [0, 0, 0],
  z: [Math.PI / 2, 0, 0],
};

export function randomSequence(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// 由多段截面放样。每行依次是轴向位置、横向偏移、纵向偏移、两条直径。
// Y 轴截面的偏移为 X、Z；Z 轴截面的偏移为 X、Y。
function loftGeometry(axis, rows, sides, square) {
  const positions = [],
    indices = [],
    uv = [];
  for (let i = 0; i < rows.length; i++) {
    const [along, u, v, w, h] = rows[i];
    for (let j = 0; j < sides; j++) {
      const angle = (TAU * j) / sides;
      const curve = (n) => (square ? Math.sign(n) * Math.pow(Math.abs(n), 0.52) : n);
      const a = u + w * 0.5 * curve(Math.cos(angle));
      const b = v + h * 0.5 * curve(Math.sin(angle)) * (axis === "y" ? -1 : 1);
      if (axis === "z") positions.push(a, b, along);
      else positions.push(a, along, b);
      uv.push(j / sides, i / (rows.length - 1));
      if (i === 0) continue;
      const low = (i - 1) * sides;
      const p = low + j,
        q = low + ((j + 1) % sides);
      indices.push(p, q, q + sides, p, q + sides, p + sides);
    }
  }
  // 单独的端盖顶点使切面边缘保持清晰。
  for (const end of [0, rows.length - 1]) {
    const start = positions.length / 3;
    const offset = end * sides * 3;
    positions.push(...positions.slice(offset, offset + sides * 3));
    for (let j = 0; j < sides; j++) uv.push(j / sides, end ? 1 : 0);
    for (let j = 1; j < sides - 1; j++) {
      if (end) indices.push(start, start + j, start + j + 1);
      else indices.push(start, start + j + 1, start + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 六个平面、十二条倒角和八个切角，共 44 个三角形。
function bevelGeometry(size, bevel) {
  const half = size.map((n) => n * 0.5);
  const inner = half.map((n) => n - Math.min(bevel, ...half.map((v) => v * 0.92)));
  const positions = [],
    indices = [],
    uv = [];
  function face(points) {
    const start = positions.length / 3;
    const [a, b, c] = points.map((p) => new THREE.Vector3(...p));
    if (b.sub(a).cross(c.sub(a)).dot(a) < 0) points.reverse();
    for (const p of points) {
      positions.push(...p);
      uv.push(p[0] + p[2], p[1]);
    }
    indices.push(start, start + 1, start + 2);
    if (points.length === 4) indices.push(start, start + 2, start + 3);
  }
  const signs = [-1, 1];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3,
      k = (i + 2) % 3;
    const corner = (x, y, z) => {
      const p = [];
      p[i] = x;
      p[j] = y;
      p[k] = z;
      return p;
    };
    for (const s of signs) {
      face(
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([u, v]) => corner(half[i] * s, inner[j] * u, inner[k] * v))
      );
      for (const t of signs) {
        face([
          corner(half[i] * s, inner[j] * t, -inner[k]),
          corner(half[i] * s, inner[j] * t, inner[k]),
          corner(inner[i] * s, half[j] * t, inner[k]),
          corner(inner[i] * s, half[j] * t, -inner[k]),
        ]);
      }
    }
  }
  for (const x of signs)
    for (const y of signs)
      for (const z of signs) {
        face([0, 1, 2].map((axis) => [x, y, z].map((sign, i) => sign * (i === axis ? half[i] : inner[i]))));
      }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export class Parts {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.uv = [];
    this.indices = [];
  }

  add(geo, color, at = [0, 0, 0], rotation) {
    if (rotation) {
      const q = rotation.isQuaternion ? rotation : new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation));
      geo.applyQuaternion(q);
    }
    geo.translate(...at);
    const { position, normal, uv } = geo.attributes;
    const start = this.positions.length / 3;
    const tint = new THREE.Color(color);
    for (let i = 0; i < position.count; i++) {
      this.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.uv.push(uv.getX(i), uv.getY(i));
      this.colors.push(tint.r, tint.g, tint.b);
    }
    if (geo.index) {
      for (const index of geo.index.array) this.indices.push(index + start);
    } else {
      for (let i = 0; i < position.count; i++) this.indices.push(i + start);
    }
  }

  box(color, at, size, bevel = 0, rotation) {
    this.add(bevel ? bevelGeometry(size, bevel) : new THREE.BoxGeometry(...size), color, at, rotation);
  }

  tube(color, at, radius, length, axis = "z", sides = 16, endRadius = radius) {
    this.add(new THREE.CylinderGeometry(endRadius, radius, length, sides), color, at, directions[axis]);
  }

  link(color, start, end, radius, endRadius = radius, sides = 10) {
    const a = new THREE.Vector3(...start),
      b = new THREE.Vector3(...end);
    const direction = b.clone().sub(a);
    const geo = new THREE.CylinderGeometry(endRadius, radius, direction.length(), sides);
    this.add(geo, color, a.lerp(b, 0.5).toArray(), new THREE.Quaternion().setFromUnitVectors(Y, direction.normalize()));
  }

  oval(color, at, size, rotation, sides = 12) {
    const geo = new THREE.SphereGeometry(0.5, sides, Math.max(6, sides / 2));
    geo.scale(...size);
    this.add(geo, color, at, rotation);
  }

  ring(color, at, radius, thickness, axis = "z", sides = 20, arc = TAU) {
    const rot = axis === "z" ? undefined : axis === "x" ? [0, Math.PI / 2, 0] : [-Math.PI / 2, 0, 0];
    this.add(new THREE.TorusGeometry(radius, thickness, 6, sides, arc), color, at, rot);
  }

  loft(color, axis, rows, sides = 12, squared = false) {
    this.add(loftGeometry(axis, rows, sides, squared), color);
  }

  // 通过同一套投影坐标保持相邻部件的纹理尺度一致。
  projectUV(scale, across = scale) {
    for (let i = 0, j = 0; i < this.positions.length; i += 3, j += 2) {
      const [x, y, z] = [this.positions[i], this.positions[i + 1], this.positions[i + 2]];
      this.uv[j] = (z + x * 0.43) * scale;
      this.uv[j + 1] = (y + x * 0.67) * across;
    }
  }

  geometry() {
    const geo = new THREE.BufferGeometry();
    for (const [key, data, size] of [
      ["position", this.positions, 3],
      ["normal", this.normals, 3],
      ["color", this.colors, 3],
      ["uv", this.uv, 2],
    ])
      geo.setAttribute(key, new THREE.Float32BufferAttribute(data, size));
    geo.setIndex(this.indices);
    geo.computeBoundingSphere();
    return geo;
  }

  mesh(parent, name, material) {
    const mesh = new THREE.Mesh(this.geometry(), material);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
}
