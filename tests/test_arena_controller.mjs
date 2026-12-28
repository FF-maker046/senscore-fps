import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera } from "../frontend/vendor/three.module.min.js";
import { Arena3DController } from "../frontend/js/arena_3d/arena.js";
import { buildViewScene } from "../frontend/js/arena_3d/finishes.js";
import { createWeaponViewModel } from "../frontend/js/arena_3d/models.js";
import { WEAPONS, computeSimulatedMouseDeltaDeg } from "../frontend/js/arena_3d/weapons.js";

// 使用真实的相机、射线和采样流程，无需 WebGL 上下文或浏览器存储。
function createArena(t) {
  const storage = new Map();
  const overlay = { classList: { toggle() {} } };
  const browser = {
    localStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    document: {
      getElementById: (id) => ["awpScopeOverlay", "arenaCrosshair"].includes(id) ? overlay : null,
      querySelectorAll: () => [],
    },
    window: { SensAPI: { toast() {} } },
  };
  for (const [key, value] of Object.entries(browser)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  const arena = new Arena3DController();
  arena.camera = new PerspectiveCamera();
  arena.rangeEnv = { sprayWallGroup: { visible: false } };
  arena.audio.setMuted(true);
  arena.initialized = true;
  return arena;
}

function fireBurst(arena, control = 1) {
  // 不等待回正或手动复位，逐发抵消指定比例的弹道偏移。
  for (const [yaw, pitch] of WEAPONS[arena.weaponId].pattern.slice(0, 9)) {
    arena.camYawDeg = yaw * control;
    arena.camPitchDeg = -pitch * control;
    arena.lastShotTs = -Infinity;
    arena._tryFire();
  }
  arena._finalizeBurstIfReady();
}

test("inspection and reload animate the view model without redirecting the first shot", (t) => {
  const arena = createArena(t);
  Object.assign(arena, buildViewScene(arena.camera));
  const model = createWeaponViewModel("ak47");
  arena.weaponModels.ak47 = model;
  arena.weaponGroup.add(model.root);
  t.mock.method(Math, "random", () => 0.5);
  arena._inspectWeapon();
  arena._poseWeapon(arena.inspectStartTs + 1000);
  assert.equal(arena.inspecting, true);
  assert.ok(arena.weaponGroup.rotation.y > 1);
  assert.equal(arena.ammo, 30);

  arena.lastShotTs = -Infinity;
  arena._tryFire();
  assert.equal(arena.inspecting, false);
  assert.ok(arena.weaponGroup.rotation.y < 0.2);
  assert.equal(arena.ammo, 29);
  assert.equal(arena.raycaster.ray.direction.z, -1);

  arena._reload();
  arena._inspectWeapon();
  assert.equal(arena.inspectStartTs, null);
  arena._poseWeapon(arena.reloadEndTs - WEAPONS.ak47.reloadMs / 2);
  assert.ok(model.magazine.position.y < -300);
  arena._poseWeapon(arena.reloadEndTs);
  assert.equal(model.magazine.position.length(), 0);
});

test("a short tap does not suppress the next burst before recoil recovery", (t) => {
  const arena = createArena(t);
  for (let i = 0; i < 2; i++) {
    arena.lastShotTs = -Infinity;
    arena._tryFire();
  }
  arena._finalizeBurstIfReady();
  assert.equal(arena.calRounds.length, 0);
  fireBurst(arena);
  assert.equal(arena.calRounds.length, 1);
  assert.equal(arena.calRounds[0].sampleCount, 8);
  assert.equal(arena.calRounds[0].sprayScore, 100);
});

test("custom m_yaw affects only horizontal motion, including while scoped", () => {
  for (const scopeFov43 of [90, 40, 10]) {
    const result = computeSimulatedMouseDeltaDeg({
      movementX: 100, movementY: -100, mYaw: 0.0165, scopeFov43, zoomRatio: 0.8,
    });
    const scale = scopeFov43 === 90 ? 1 : scopeFov43 / 90 * 0.8;
    assert.ok(Math.abs(result.dYawDeg - 1.65 * scale) < 1e-10);
    assert.ok(Math.abs(result.dPitchDeg + 2.2 * scale) < 1e-10);
  }
});

test("simulated DPI changes keep hardware DPI and discard fractional counts", (t) => {
  const arena = createArena(t);
  arena.dpiAccum = { x: 0.5, y: -0.5 };
  arena.syncParams({ dpi: 1600 });
  assert.equal(arena.params.hardware_dpi, 800);
  assert.deepEqual(arena.dpiAccum, { x: 0, y: 0 });
  arena.setHardwareDpi(831);
  arena._setSimDpi(400, false);
  assert.equal(arena.params.dpi, 400);
  assert.equal(arena.params.hardware_dpi, 831);
  assert.equal(new Arena3DController().params.hardware_dpi, 831);
});

test("AWP selects spread at trigger time before leaving either scope", (t) => {
  const arena = createArena(t);
  arena.mode = "awp_flick";
  arena.switchWeapon("awp");
  t.mock.method(Math, "random", () => 0.75);
  for (const level of [1, 2, 0]) {
    arena.scopeLevel = level;
    arena.lastShotTs = -Infinity;
    arena._tryFire();
    const pitch = Math.asin(arena.raycaster.ray.direction.y) * 180 / Math.PI;
    const spread = level ? WEAPONS.awp.inaccuracyDeg : WEAPONS.awp.hipInaccuracyDeg;
    assert.ok(Math.abs(pitch - 0.5 * spread) < 1e-9);
    assert.equal(arena.scopeLevel, 0);
  }
});

test("three valid rounds use unrounded DPI and custom yaw, then freeze until reset", (t) => {
  const arena = createArena(t);
  arena.syncParams({ dpi: 831, sensitivity: 0.5684, m_yaw: 0.0165 });
  fireBurst(arena, 0);
  assert.equal(arena.calRounds.length, 0);
  arena._resetCalibration();
  for (let i = 0; i < 3; i++) fireBurst(arena);
  const result = arena.calSummary;
  assert.equal(result.finalSens, 0.5684);
  assert.equal(result.finalEdpi, 472.3);
  // 用已舍入的 eDPI 反推会得到 117.34 cm。
  assert.equal(result.finalCm360, 117.33);
  arena.ammo = WEAPONS.ak47.magSize;
  fireBurst(arena, 0.6);
  assert.equal(arena.calSummary, result);
  assert.equal(arena.calRounds.length, 3);
  assert.equal(arena.pendingRecSens, result.finalSens);
  arena._resetCalibration();
  assert.equal(arena.calSummary, null);
  assert.equal(arena.pendingRecSens, null);
  assert.equal(arena.calRounds.length, 0);
});

test("accepting a suggestion preserves the round, changing setup clears it", (t) => {
  const arena = createArena(t);
  fireBurst(arena, 0.75);
  const recommended = arena.pendingRecSens;
  assert.ok(recommended > 1);
  arena._acceptRecommendedSens();
  arena.syncParams({ sensitivity: recommended });
  assert.equal(arena.params.sensitivity, recommended);
  assert.equal(arena.calRounds.length, 1);
  assert.equal(arena.pendingRecSens, null);
  arena.syncParams({ m_yaw: 0.0165 });
  assert.equal(arena.calRounds.length, 0);
  fireBurst(arena, 0.75);
  arena.switchWeapon("m4a4");
  assert.equal(arena.calRounds.length, 0);
  assert.equal(arena.pendingRecSens, null);
});
