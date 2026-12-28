import test from "node:test";
import assert from "node:assert/strict";

import {
  WEAPONS,
  WEAPON_ORDER,
  analyzeSprayBurst,
  classifyFlickTrajectory,
  computeMouseDeltaDeg,
  computeSimulatedMouseDeltaDeg,
  diagnoseSensitivity,
  getRecoilOffsetAtShot,
  stepPlayerMovement,
  summarizeCalibrationRounds,
} from "../frontend/js/arena_3d/weapons.js";

test("weapon spray patterns match magazine sizes", () => {
  assert.deepEqual(WEAPON_ORDER, ["ak47", "m4a4", "m4a1s", "awp", "usps", "deagle"]);
  assert.equal(WEAPONS.ak47.pattern.length, 30);
  assert.equal(WEAPONS.m4a4.pattern.length, 30);
  assert.equal(WEAPONS.m4a1s.pattern.length, 20);
  assert.equal(WEAPONS.awp.pattern.length, 5);
  assert.equal(WEAPONS.usps.pattern.length, 12);
  assert.equal(WEAPONS.deagle.pattern.length, 7);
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

function buildBurstSamples(ratio) {
  return WEAPONS.ak47.pattern.slice(1, 18).map(([yDeg, pDeg], i) => {
    const reqPitchDeg = -pDeg;
    const reqYawDeg = yDeg;
    const userPitchDeg = reqPitchDeg * ratio;
    const userYawDeg = reqYawDeg * ratio;
    return {
      shotIdx: i + 1,
      reqPitchDeg,
      reqYawDeg,
      userPitchDeg,
      userYawDeg,
      errPitchDeg: userPitchDeg - reqPitchDeg,
      errYawDeg: reqYawDeg - userYawDeg,
    };
  });
}

test("analyzeSprayBurst computes least-squares recommendation accurately", () => {
  // 压不住（只压了 75%）-> 推荐升敏（约 1/0.75 = 1.333，阻尼后约 1.28）
  const under = analyzeSprayBurst({
    samples: buildBurstSamples(0.75),
    weaponId: "ak47",
    currentSens: 1.0,
    dpi: 800,
    mYaw: 0.022,
  });
  assert.equal(under.ready, true);
  assert.equal(under.direction, "higher");
  assert.equal(under.verticalCompletionPct, 75);
  assert.ok(under.recommendedSens > 1.2 && under.recommendedSens < 1.35);

  // 压过头（压了 130%）-> 推荐降敏
  const over = analyzeSprayBurst({
    samples: buildBurstSamples(1.3),
    weaponId: "ak47",
    currentSens: 1.2,
    dpi: 800,
    mYaw: 0.022,
  });
  assert.equal(over.ready, true);
  assert.equal(over.direction, "lower");
  assert.equal(over.verticalCompletionPct, 130);
  assert.ok(over.recommendedSens < 1.05 && over.recommendedSens > 0.85);

  // 几乎未下拉压枪 -> no_control
  const none = analyzeSprayBurst({
    samples: buildBurstSamples(0.05),
    weaponId: "ak47",
    currentSens: 1.0,
  });
  assert.equal(none.ready, true);
  assert.equal(none.direction, "no_control");

  // 精准压枪（100%）-> keep
  const perfect = analyzeSprayBurst({
    samples: buildBurstSamples(1.0),
    weaponId: "ak47",
    currentSens: 1.0,
  });
  assert.equal(perfect.ready, true);
  assert.equal(perfect.direction, "keep");
  assert.equal(perfect.sprayScore, 100);
});

test("summarizeCalibrationRounds selects best round and converges", () => {
  const r1 = analyzeSprayBurst({ samples: buildBurstSamples(0.75), currentSens: 1.0, dpi: 800 });
  const r2 = analyzeSprayBurst({ samples: buildBurstSamples(0.92), currentSens: 1.2, dpi: 800 });
  const r3 = analyzeSprayBurst({ samples: buildBurstSamples(0.99), currentSens: 1.26, dpi: 800 });
  const sum = summarizeCalibrationRounds([r1, r2, r3]);
  assert.ok(sum !== null);
  assert.equal(sum.roundCount, 3);
  assert.equal(sum.bestRound.roundIndex, 3);
  assert.ok(Math.abs(sum.finalSens - 1.26) < 0.02);
  assert.ok(sum.improvementScore > 0);
});

test("computeSimulatedMouseDeltaDeg scales speed and simulates low-DPI quantization", () => {
  // hardware 800 vs sim 1600 -> 恰好 2 倍角度
  const r800 = computeSimulatedMouseDeltaDeg({
    movementX: 10,
    movementY: 0,
    hardwareDpi: 800,
    simDpi: 800,
    sensitivity: 1.0,
    mYaw: 0.022,
    accum: { x: 0, y: 0 },
  });
  const r1600 = computeSimulatedMouseDeltaDeg({
    movementX: 10,
    movementY: 0,
    hardwareDpi: 800,
    simDpi: 1600,
    sensitivity: 1.0,
    mYaw: 0.022,
    accum: { x: 0, y: 0 },
  });
  assert.equal(r1600.dpiRatio, 2);
  assert.ok(Math.abs(r1600.dYawDeg - r800.dYawDeg * 2) < 1e-9);

  // 低 DPI 阶梯颗粒感：hardware 800, sim 400 -> 第 1 次微移无跳动，第 2 次输出完整 1 步
  const lowAccum = { x: 0, y: 0 };
  const step1 = computeSimulatedMouseDeltaDeg({
    movementX: 1,
    movementY: 0,
    hardwareDpi: 800,
    simDpi: 400,
    sensitivity: 1.0,
    mYaw: 0.022,
    accum: lowAccum,
  });
  assert.equal(step1.dYawDeg, 0);
  assert.ok(Math.abs(lowAccum.x - 0.5) < 1e-9);

  const step2 = computeSimulatedMouseDeltaDeg({
    movementX: 1,
    movementY: 0,
    hardwareDpi: 800,
    simDpi: 400,
    sensitivity: 1.0,
    mYaw: 0.022,
    accum: lowAccum,
  });
  assert.ok(Math.abs(step2.dYawDeg - 0.022) < 1e-9);
  assert.equal(lowAccum.x, 0);

  // 1000 次微移累计总量必须无损等于 0.5 倍
  const accLong = { x: 0, y: 0 };
  let totalYaw = 0;
  for (let i = 0; i < 1000; i++) {
    totalYaw += computeSimulatedMouseDeltaDeg({
      movementX: 1,
      movementY: 0,
      hardwareDpi: 800,
      simDpi: 400,
      sensitivity: 1.0,
      mYaw: 0.022,
      accum: accLong,
    }).dYawDeg;
  }
  assert.ok(Math.abs(totalYaw - 500 * 0.022) < 1e-9);
});

test("classifyFlickTrajectory distinguishes on_target, overshoot, undershoot and micro", () => {
  assert.equal(
    classifyFlickTrajectory([{ ts: 0, yawDeg: 0.4, pitchDeg: 0 }, { ts: 50, yawDeg: 0.1, pitchDeg: 0 }, { ts: 100, yawDeg: 0, pitchDeg: 0 }], 0, 0),
    "micro"
  );
  assert.equal(
    classifyFlickTrajectory(
      [
        { ts: 0, yawDeg: -10, pitchDeg: 0 },
        { ts: 80, yawDeg: -4, pitchDeg: 0 },
        { ts: 160, yawDeg: 1.5, pitchDeg: 0 },
        { ts: 240, yawDeg: 0, pitchDeg: 0 },
      ],
      0,
      0
    ),
    "overshoot"
  );
  assert.equal(
    classifyFlickTrajectory(
      [
        { ts: 0, yawDeg: -12, pitchDeg: 0 },
        { ts: 60, yawDeg: -5, pitchDeg: 0 },
        { ts: 120, yawDeg: -4.8, pitchDeg: 0 },
        { ts: 180, yawDeg: -4.7, pitchDeg: 0 },
        { ts: 240, yawDeg: 0, pitchDeg: 0 },
      ],
      0,
      0
    ),
    "undershoot"
  );
  assert.equal(
    classifyFlickTrajectory(
      [
        { ts: 0, yawDeg: -10, pitchDeg: 0 },
        { ts: 80, yawDeg: -4, pitchDeg: 0 },
        { ts: 160, yawDeg: 0, pitchDeg: 0 },
      ],
      0,
      0
    ),
    "on_target"
  );
});

test("stepPlayerMovement applies counter-strafe braking faster than coast friction", () => {
  const coast = { x: 0, z: 0, vx: 5.0, vz: 0, yawDeg: 0 };
  const stop = { x: 0, z: 0, vx: 5.0, vz: 0, yawDeg: 0 };
  stepPlayerMovement(coast, { left: false, right: false }, 0.05);
  const res = stepPlayerMovement(stop, { left: true, right: false }, 0.05);
  assert.equal(res.isCounterStrafing, true);
  assert.ok(stop.vx < coast.vx, "反向急停应明显快于松键摩擦");
});
