import * as THREE from "../../vendor/three.module.min.js";

const MAX_HOLES = 150;
const MAX_SPARKS = 36;
const TRACER_DURATION = 0.06;

function segments(capacity) {
  const geometry = new THREE.BufferGeometry();
  for (const key of ["position", "color"]) {
    const buffer = new THREE.BufferAttribute(new Float32Array(capacity * 6), 3);
    geometry.setAttribute(key, buffer.setUsage(THREE.DynamicDrawUsage));
  }
  const lines = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      toneMapped: false,
    })
  );
  lines.frustumCulled = false;
  lines.visible = false;
  return lines;
}

// 保持实例缓冲区大小不变，连续训练时不重复分配或销毁 GPU 资源。
export class ShotEffects {
  constructor(scene, range) {
    this.holes = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: range.bulletHoleTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      MAX_HOLES
    );
    this.holes.name = "弹孔";
    this.holes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.holes.frustumCulled = false;
    range.wallMesh.add(this.holes);
    this.stamp = new THREE.Object3D();
    this.tracer = segments(1);
    this.tracer.geometry.attributes.color.setXYZ(0, 1, 0.54, 0.12).setXYZ(1, 1, 0.89, 0.55);
    this.start = new THREE.Vector3();
    this.debris = segments(MAX_SPARKS);
    this.sparks = Array.from({ length: MAX_SPARKS }, () => ({
      position: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      color: new THREE.Color(),
      life: 0,
    }));
    scene.add(this.tracer, this.debris);
    this.clear();
  }

  clear() {
    this.nextHole = this.holes.count = 0;
    this.nextSpark = this.tracerLife = 0;
    this.holes.visible = this.debris.visible = this.tracer.visible = false;
    for (const spark of this.sparks) spark.life = 0;
  }

  mark(point, size) {
    this.holes.parent.worldToLocal(this.stamp.position.copy(point));
    this.stamp.position.z = 0.004;
    this.stamp.rotation.z = Math.random() * 2 * Math.PI;
    this.stamp.scale.setScalar(size);
    this.stamp.updateMatrix();
    this.holes.setMatrixAt(this.nextHole, this.stamp.matrix);
    this.nextHole = (this.nextHole + 1) % MAX_HOLES;
    this.holes.count = Math.min(this.holes.count + 1, MAX_HOLES);
    this.holes.instanceMatrix.needsUpdate = true;
    this.holes.visible = true;
  }

  trace(end) {
    // 当前所有武器的发射间隔都大于曳光持续时间。
    this.tracerLife = TRACER_DURATION;
    this.tracer.geometry.attributes.position.setXYZ(1, end.x, end.y, end.z);
  }

  impact(point, normal, color) {
    for (let i = 0; i < 7; i++) {
      const p = this.sparks[this.nextSpark];
      this.nextSpark = (this.nextSpark + 1) % MAX_SPARKS;
      p.position.copy(point);
      p.velocity.copy(normal).multiplyScalar(1.1 + Math.random() * 2.2);
      p.velocity.x += (Math.random() - 0.5) * 4.2;
      p.velocity.y += Math.random() * 3.5 - 0.6;
      p.life = 0.12 + Math.random() * 0.19;
      p.color.setHex(color);
    }
  }

  update(dt, camera, muzzleAnchor) {
    this.tracerLife = Math.max(0, this.tracerLife - dt);
    this.tracer.visible = this.tracerLife > 0 && !!muzzleAnchor;
    if (this.tracer.visible) {
      // 在两台相机都已更新后才换算枪口坐标，避免换弹或检视后沿用上一帧。
      camera.localToWorld(muzzleAnchor.getWorldPosition(this.start));
      const position = this.tracer.geometry.attributes.position;
      position.setXYZ(0, this.start.x, this.start.y, this.start.z);
      position.needsUpdate = true;
      this.tracer.material.opacity = (0.75 * this.tracerLife) / TRACER_DURATION;
    }

    const { position, color } = this.debris.geometry.attributes;
    let n = 0;
    for (const p of this.sparks) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      p.velocity.y -= 9.81 * dt;
      p.position.addScaledVector(p.velocity, dt);
      const a = Math.min(1, p.life * 8),
        { x, y, z } = p.position,
        v = p.velocity;
      position.setXYZ(n, x, y, z);
      position.setXYZ(n + 1, x - v.x * 0.026, y - v.y * 0.026, z - v.z * 0.026);
      const { r, g, b } = p.color;
      color.setXYZ(n, r * a, g * a, b * a);
      color.setXYZ(n + 1, r * a * 0.45, g * a * 0.38, b * a * 0.25);
      n += 2;
    }
    this.debris.visible = n > 0;
    if (n) {
      this.debris.geometry.setDrawRange(0, n);
      position.needsUpdate = color.needsUpdate = true;
    }
  }
}
