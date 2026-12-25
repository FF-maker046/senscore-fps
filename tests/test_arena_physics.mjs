import test from "node:test";
import assert from "node:assert/strict";

import {
  WEAPONS,
  computeMouseDeltaDeg,
  diagnoseSensitivity,
  getRecoilOffsetAtShot,
} from "../frontend/js/arena_3d/weapons.js";

test("weapon spray patterns match magazine sizes", () => {
  assert.equal(WEAPONS.ak47.pattern.length, 30);
  assert.equal(WEAPONS.m4a4.pattern.length, 30);
  assert.equal(WEAPONS.m4a1s.pattern.length, 20);
  assert.equal(WEAPONS.awp.pattern.length, 5);
  // AK-47 经典先上扬再左拉再右拉
  assert.ok(WEAPONS.ak47.pattern[8][1] > 6.5, "AK-47 第 9 发应达到高点");
  assert.ok(WEAPONS.ak47.pattern[14][0] < -3.0, "AK-47 第 15 发应明显左偏");
  assert.ok(WEAPONS.ak47.pattern[22][0] > 3.0, "AK-47 第 23 发应明显右偏");
});

test("computeMouseDeltaDeg matches exact CS2 360 degree turn", () => {
  const counts360 = 360.0 / (1.0 * 0.022); // 16363.63636...
  const res = computeMouseDeltaDeg(counts360, 0, 1.0, 0.022, 90.0, 1.0);
  assert.ok(Math.abs(res.dYawDeg - 360.0) < 1e-4, `期望 360°，实际 ${res.dYawDeg}`);
  assert.equal(res.scale, 1.0);
});

test("AWP 1x scope 0% MDH (0.818933) matches tan(20)/tan(45)", () => {
  const expectedScale = Math.tan((20 * Math.PI) / 180) / Math.tan((45 * Math.PI) / 180);
  const res = computeMouseDeltaDeg(100, 0, 1.0, 0.022, 40.0, 0.818933);
  assert.ok(Math.abs(res.scale - expectedScale) < 1e-5, `期望 ${expectedScale}，实际 ${res.scale}`);
});

test("getRecoilOffsetAtShot returns negated counter vector", () => {
  const rec = getRecoilOffsetAtShot("ak47", 14);
  assert.equal(rec.counterYawDeg, -rec.yawDeg);
  assert.equal(rec.counterPitchDeg, -rec.pitchDeg);
});

test("diagnoseSensitivity detects lower / higher / keep accurately", () => {
  const tooLowSamples = Array.from({ length: 10 }, () => ({ errYawDeg: 0.1, errPitchDeg: -1.4 }));
  const dLower = diagnoseSensitivity({ spraySamples: tooLowSamples, currentSens: 1.2 });
  assert.equal(dLower.ready, true);
  assert.equal(dLower.direction, "lower");
  assert.ok(dLower.suggestedSens < 1.2);

  const tooHighSamples = Array.from({ length: 10 }, () => ({ errYawDeg: 0.1, errPitchDeg: 1.5 }));
  const dHigher = diagnoseSensitivity({ spraySamples: tooHighSamples, currentSens: 0.8 });
  assert.equal(dHigher.ready, true);
  assert.equal(dHigher.direction, "higher");
  assert.ok(dHigher.suggestedSens > 0.8);

  const goodSamples = Array.from({ length: 10 }, () => ({ errYawDeg: 0.1, errPitchDeg: 0.1 }));
  const dKeep = diagnoseSensitivity({
    spraySamples: goodSamples,
    flickStats: { overshoots: 2, undershoots: 2 },
    currentSens: 1.0,
  });
  assert.equal(dKeep.direction, "keep");
  assert.ok(dKeep.sprayScore >= 95);
});
