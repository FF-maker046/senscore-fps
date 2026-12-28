import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "../frontend/vendor/three.module.min.js";
import { createHumanTarget } from "../frontend/js/arena_3d/models.js";
import { createWeaponViewModel } from "../frontend/js/arena_3d/view-models.js";
import { buildViewScene } from "../frontend/js/arena_3d/finishes.js";
import { EYE_HEIGHT, BULLSEYE_Y } from "../frontend/js/arena_3d/range.js";
import { ShotEffects } from "../frontend/js/arena_3d/effects.js";
import { WEAPON_ORDER, CS2_VFOV_HIP } from "../frontend/js/arena_3d/weapons.js";

const eye = new THREE.Vector3(0, EYE_HEIGHT, 0);
const aim = (target, x, y) => {
  const direction = new THREE.Vector3(x, y, target.group.position.z).sub(eye).normalize();
  return new THREE.Raycaster(eye, direction).intersectObjects(target.hitMeshes, false)[0]?.object.userData;
};

test("visible geometry determines hits, including gaps, at all practice distances", () => {
  const target = createHumanTarget(2);
  assert.equal(target.hitMeshes.length, 4);
  assert.equal(2.2 + (0.5 - BULLSEYE_Y) * 4.1, EYE_HEIGHT);
  for (const distance of [10, 15, 25, 34]) {
    target.reset(0, -distance);
    for (const [x, y, hitbox] of [
      [0, 1.62, "head"],
      [0, 1.29, "chest"],
      [0, 0.98, "stomach"],
      [0.28, 1.12, "limb"],
      [-0.17, 0.49, "limb"],
    ]) {
      assert.deepEqual(aim(target, x, y), { targetId: 2, hitbox });
    }
    for (const [x, y] of [
      [0, 1.91],
      [0, 0.5],
      [0, 0.03],
      [0.29, 1.6],
      [0.4, 1.29],
    ]) {
      assert.equal(aim(target, x, y), undefined, "status, base and empty areas must be excluded");
    }
    target.moveTo(-4.2, -distance);
    assert.equal(aim(target, -4.2, EYE_HEIGHT)?.hitbox, "head");
    assert.equal(aim(target, 0, EYE_HEIGHT), undefined);
  }
});

test("targets share geometry but have independent health and hit feedback after respawn", () => {
  const first = createHumanTarget(0),
    second = createHumanTarget(1);
  first.reset(0, -15);
  const limb = (t) => t.hitMeshes.find((m) => m.userData.hitbox === "limb");
  assert.equal(limb(first).geometry, limb(second).geometry);
  first.flash("limb");
  assert.notEqual(limb(first).material.emissive.getHex(), 0);
  assert.equal(limb(second).material.emissive.getHex(), 0);
  first.setHp(-50);
  first.alive = false;
  first.updateFlash(0.06);
  assert.equal(first.hp, 0);
  assert.equal(second.hp, 100);
  assert.equal(limb(first).parent.visible, false);
  first.reset(1, -14, 400);
  assert.equal(first.hp, 400);
  assert.equal(limb(first).parent.visible, true);
  assert.equal(limb(first).material.emissive.getHex(), 0);
  assert.equal(aim(first, 1, 1.62)?.hitbox, "head");
});

test("all view models have finite indexed geometry, bounded batches and a visible muzzle", () => {
  const camera = new THREE.PerspectiveCamera(CS2_VFOV_HIP, 16 / 9, 0.05, 100);
  const { weaponGroup, viewCamera } = buildViewScene(camera);
  weaponGroup.position.set(0.253, -0.233, -0.335);
  weaponGroup.rotation.set(0.042, 0.135, -0.03, "YXZ");
  const lengths = new Set();
  for (const weapon of WEAPON_ORDER) {
    const model = createWeaponViewModel(weapon);
    weaponGroup.add(model.root);
    model.poseArms();
    let draws = 0,
      triangles = 0;
    model.root.traverse((obj) => {
      if (!obj.isMesh) return;
      draws++;
      const g = obj.geometry;
      const count = g.attributes.position.count;
      for (const attr of Object.values(g.attributes)) {
        assert.equal(attr.count, count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      assert.ok(g.index.array.every((i) => i < count));
      triangles += g.index.count / 3;
    });
    assert.ok(draws <= 10 && triangles < 35000);
    assert.equal(model.muzzleFlash.visible, false);
    assert.ok(model.muzzleAnchor.position.equals(model.muzzleFlash.position));
    assert.ok(model.magazine.geometry.boundingSphere.radius > 0);
    lengths.add(model.muzzleAnchor.position.z);
    const tip = model.muzzleAnchor.getWorldPosition(new THREE.Vector3()).project(viewCamera);
    assert.ok(tip.x > 0 && tip.x < 0.45 && tip.y < -0.05 && tip.y > -0.6);
    weaponGroup.remove(model.root);
  }
  assert.equal(lengths.size, WEAPON_ORDER.length);
});

test("bullet marks reuse a fixed pool and stay attached to the moving target", () => {
  const scene = new THREE.Scene();
  const wallMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 4.1));
  wallMesh.position.set(0, 2.2, -15);
  scene.add(wallMesh);
  const fx = new ShotEffects(scene, { wallMesh, bulletHoleTex: null });
  const buffer = fx.holes.instanceMatrix;
  for (let i = 0; i < 151; i++) fx.mark(new THREE.Vector3(i / 100, EYE_HEIGHT, -15), 0.08);
  assert.equal(fx.holes.count, 150);
  assert.equal(fx.holes.instanceMatrix, buffer);
  assert.equal(wallMesh.children.length, 1);
  const matrix = new THREE.Matrix4();
  fx.holes.getMatrixAt(0, matrix);
  wallMesh.position.z = -25;
  const center = wallMesh.localToWorld(new THREE.Vector3().setFromMatrixPosition(matrix));
  assert.ok(center.distanceTo(new THREE.Vector3(1.5, EYE_HEIGHT, -24.996)) < 1e-6);
  fx.clear();
  assert.equal(fx.holes.count, 0);
  assert.equal(fx.holes.visible, false);
});

test("tracers start at the latest posed muzzle and particles expire without new meshes", () => {
  const scene = new THREE.Scene(),
    wallMesh = new THREE.Object3D();
  const camera = new THREE.PerspectiveCamera();
  camera.position.copy(eye);
  camera.rotation.set(0.31, 0.69, 0, "YXZ");
  const { weaponGroup } = buildViewScene(camera);
  const anchor = new THREE.Object3D();
  weaponGroup.add(anchor);
  anchor.position.set(0, 0, -0.9);
  const fx = new ShotEffects(scene, { wallMesh, bulletHoleTex: null });
  const count = scene.children.length;
  const end = new THREE.Vector3(0, 1, -15);
  fx.trace(end);
  fx.impact(end, new THREE.Vector3(0, 0, 1), 0xff9933);
  weaponGroup.position.set(0.26, -0.24, -0.33);
  fx.update(0.01, camera, anchor);
  const position = fx.tracer.geometry.attributes.position;
  const from = new THREE.Vector3().fromBufferAttribute(position, 0);
  assert.ok(from.distanceTo(camera.localToWorld(new THREE.Vector3(0.26, -0.24, -1.23))) < 1e-6);
  assert.equal(fx.debris.visible, true);
  fx.update(0.5, camera, anchor);
  assert.equal(fx.tracer.visible, false);
  assert.equal(fx.debris.visible, false);
  assert.equal(scene.children.length, count);
});
