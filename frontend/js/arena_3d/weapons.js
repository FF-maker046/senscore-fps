/* CS2 武器弹道、视角物理换算与智能调敏诊断模块（纯 ES Module，兼容浏览器与 Node 单测） */

export const CS2_HIP_FOV_43 = 90.0;
export const CS2_VFOV_HIP = 73.73979529168804; // 对应 4:3 基准 90° HFOV
export const CS2_VFOV_AWP_1X = 30.5389098863574; // 对应 4:3 基准 40° HFOV
export const CS2_VFOV_AWP_2X = 7.51058250406564; // 对应 4:3 基准 10° HFOV

/**
 * 每把武器的 pattern[i] = [yawDeg, pitchDeg] 表示第 i+1 发相对当前准星的累计弹道偏移（度）
 * +pitchDeg 表示子弹向上飘，+yawDeg 表示子弹向右偏
 */
export const WEAPONS = {
  ak47: {
    id: "ak47",
    name: "AK-47",
    slot: 1,
    rpm: 600,
    fireIntervalMs: 100,
    magSize: 30,
    reloadMs: 1600,
    auto: true,
    hasScope: false,
    suppressed: false,
    inaccuracyDeg: 0.14,
    hipInaccuracyDeg: 0.14,
    viewpunchRatio: 0.48,
    recoveryRate: 8.5,
    damage: { head: 143, chest: 36, stomach: 45, limb: 27 },
    pattern: [
      [0.0, 0.0],
      [0.05, 0.65],
      [0.12, 1.55],
      [0.18, 2.75],
      [0.14, 4.10],
      [0.08, 5.45],
      [0.35, 6.45],
      [0.95, 7.05],
      [1.45, 7.20],
      [0.80, 7.15],
      [-0.45, 6.95],
      [-1.75, 6.85],
      [-2.80, 6.75],
      [-3.35, 6.65],
      [-3.60, 6.60],
      [-3.15, 6.55],
      [-2.20, 6.50],
      [-1.05, 6.48],
      [0.35, 6.52],
      [1.65, 6.60],
      [2.65, 6.70],
      [3.30, 6.75],
      [3.50, 6.72],
      [3.05, 6.68],
      [2.15, 6.65],
      [1.10, 6.62],
      [0.20, 6.60],
      [-0.35, 6.58],
      [-0.70, 6.56],
      [-0.80, 6.55],
    ],
  },
  m4a4: {
    id: "m4a4",
    name: "M4A4",
    slot: 2,
    rpm: 666,
    fireIntervalMs: 90,
    magSize: 30,
    reloadMs: 1500,
    auto: true,
    hasScope: false,
    suppressed: false,
    inaccuracyDeg: 0.11,
    hipInaccuracyDeg: 0.11,
    viewpunchRatio: 0.45,
    recoveryRate: 9.2,
    damage: { head: 131, chest: 33, stomach: 41, limb: 24 },
    pattern: [
      [0.0, 0.0],
      [0.03, 0.50],
      [0.06, 1.25],
      [0.05, 2.25],
      [0.10, 3.35],
      [0.22, 4.35],
      [0.45, 5.10],
      [0.75, 5.55],
      [0.95, 5.68],
      [0.50, 5.62],
      [-0.40, 5.52],
      [-1.35, 5.45],
      [-2.15, 5.40],
      [-2.65, 5.36],
      [-2.85, 5.35],
      [-2.40, 5.38],
      [-1.60, 5.42],
      [-0.65, 5.48],
      [0.35, 5.52],
      [1.25, 5.55],
      [2.05, 5.58],
      [2.55, 5.60],
      [2.70, 5.58],
      [2.30, 5.55],
      [1.65, 5.50],
      [0.85, 5.48],
      [0.15, 5.46],
      [-0.35, 5.45],
      [-0.75, 5.44],
      [-0.90, 5.44],
    ],
  },
  m4a1s: {
    id: "m4a1s",
    name: "M4A1-S",
    slot: 3,
    rpm: 600,
    fireIntervalMs: 100,
    magSize: 20,
    reloadMs: 1450,
    auto: true,
    hasScope: false,
    suppressed: true,
    inaccuracyDeg: 0.08,
    hipInaccuracyDeg: 0.08,
    viewpunchRatio: 0.42,
    recoveryRate: 10.0,
    damage: { head: 135, chest: 38, stomach: 47, limb: 28 },
    pattern: [
      [0.0, 0.0],
      [0.02, 0.40],
      [0.04, 1.00],
      [0.08, 1.80],
      [0.14, 2.65],
      [0.24, 3.40],
      [0.38, 3.95],
      [0.50, 4.22],
      [0.32, 4.25],
      [-0.15, 4.20],
      [-0.72, 4.14],
      [-1.28, 4.10],
      [-1.68, 4.08],
      [-1.85, 4.06],
      [-1.60, 4.08],
      [-1.10, 4.10],
      [-0.45, 4.12],
      [0.25, 4.14],
      [0.82, 4.16],
      [1.15, 4.18],
    ],
  },
  awp: {
    id: "awp",
    name: "AWP",
    slot: 4,
    rpm: 41,
    fireIntervalMs: 1450,
    magSize: 5,
    reloadMs: 2100,
    auto: false,
    hasScope: true,
    suppressed: false,
    scopeLevels: [40.0, 10.0],
    inaccuracyDeg: 0.02,
    hipInaccuracyDeg: 2.8,
    viewpunchRatio: 0.85,
    recoveryRate: 5.5,
    damage: { head: 459, chest: 115, stomach: 143, limb: 85 },
    pattern: [
      [0.0, 0.0],
      [0.0, 0.0],
      [0.0, 0.0],
      [0.0, 0.0],
      [0.0, 0.0],
    ],
  },
};

export const WEAPON_ORDER = ["ak47", "m4a4", "m4a1s", "awp"];

/**
 * 严格按 CS2 鼠标灵敏度公式计算单帧视角角度增量（度）
 * 腰射：dYaw = movementX * sensitivity * mYaw
 * 开镜：额外乘 (scopeFov43 / 90) * zoomRatio
 */
export function computeMouseDeltaDeg(
  movementX,
  movementY,
  sensitivity,
  mYaw = 0.022,
  scopeFov43 = 90.0,
  zoomRatio = 1.0
) {
  const sens = Number(sensitivity) > 0 ? Number(sensitivity) : 1.0;
  const yawCoef = Number(mYaw) > 0 ? Number(mYaw) : 0.022;
  const fov43 = Number(scopeFov43) > 0 ? Number(scopeFov43) : CS2_HIP_FOV_43;
  const zRatio = Number(zoomRatio) > 0 ? Number(zoomRatio) : 1.0;
  const isScoped = fov43 < CS2_HIP_FOV_43 - 0.1;
  const scale = isScoped ? (fov43 / CS2_HIP_FOV_43) * zRatio : 1.0;
  const dYawDeg = Number(movementX || 0) * sens * yawCoef * scale;
  const dPitchDeg = Number(movementY || 0) * sens * yawCoef * scale;
  return { dYawDeg, dPitchDeg, scale };
}

/**
 * 获取某把武器第 shotIndex 发（0-indexed）的累计弹道偏移与理想压枪引导反向角度
 */
export function getRecoilOffsetAtShot(weaponId, shotIndex) {
  const weapon = WEAPONS[weaponId] || WEAPONS.ak47;
  const pat = weapon.pattern;
  const idx = Math.max(0, Math.min(pat.length - 1, Math.floor(shotIndex)));
  const [yawDeg, pitchDeg] = pat[idx];
  return {
    yawDeg,
    pitchDeg,
    counterYawDeg: -yawDeg,
    counterPitchDeg: -pitchDeg,
  };
}

/**
 * 根据 3D 靶场实测的压枪偏移样本与拉枪过冲/欠冲统计，给出智能调敏诊断建议
 */
export function diagnoseSensitivity({ spraySamples = [], flickStats = {}, currentSens = 1.0 }) {
  const sens = Number(currentSens) > 0 ? Number(currentSens) : 1.0;
  const nSpray = spraySamples.length;
  const nFlick = (flickStats.overshoots || 0) + (flickStats.undershoots || 0);

  // 计算压枪指标
  let meanPitchErr = 0;
  let meanYawErr = 0;
  let meanRadiusDeg = 0;
  let sprayScore = null;
  if (nSpray > 0) {
    let sumP = 0;
    let sumY = 0;
    let sumR = 0;
    for (const s of spraySamples) {
      const py = Number(s.errPitchDeg || 0);
      const yx = Number(s.errYawDeg || 0);
      sumP += py;
      sumY += yx;
      sumR += Math.hypot(yx, py);
    }
    meanPitchErr = sumP / nSpray;
    meanYawErr = sumY / nSpray;
    meanRadiusDeg = sumR / nSpray;
    // 0.25° 以内接近满分，超过 4° 逐渐降分
    sprayScore = Math.max(0, Math.min(100, Math.round(100 - meanRadiusDeg * 20)));
  }

  const overshootRate = nFlick > 0 ? (flickStats.overshoots || 0) / nFlick : 0;
  const undershootRate = nFlick > 0 ? (flickStats.undershoots || 0) / nFlick : 0;

  if (nSpray < 5 && nFlick < 3) {
    return {
      ready: false,
      direction: "pending",
      suggestedSens: sens,
      deltaPct: 0,
      meanPitchErr,
      meanYawErr,
      meanRadiusDeg,
      sprayScore,
      overshootRate,
      undershootRate,
      summary: "样本采集中",
      detail: "请先在 3D 靶场压完至少 5 发弹道或击杀 3 个拉枪目标，系统将自动诊断你的灵敏度是否合适。",
    };
  }

  let direction = "keep";
  let deltaPct = 0;
  let summary = "当前灵敏度手感非常均衡";
  let detail = "";

  // 压枪明显压过头 (+pitch 代表偏高，-pitch 代表压过头偏低) 或拉枪频繁过冲 -> 下调
  const tooFastByFlick = nFlick >= 3 && overshootRate >= 0.55;
  const tooSlowByFlick = nFlick >= 3 && undershootRate >= 0.55;
  const tooFastBySpray = nSpray >= 5 && meanPitchErr < -0.65;
  const tooSlowBySpray = nSpray >= 5 && meanPitchErr > 0.65;

  if (tooFastByFlick || tooFastBySpray) {
    direction = "lower";
    const strength = Math.max(
      tooFastByFlick ? (overshootRate - 0.45) * 0.22 : 0,
      tooFastBySpray ? Math.min(0.12, Math.abs(meanPitchErr) * 0.04) : 0
    );
    deltaPct = -Math.max(4, Math.min(12, Math.round(strength * 100) || 6));
    summary = `建议略微下调灵敏度 (${deltaPct}%)`;
    const reasons = [];
    if (tooFastByFlick) reasons.push(`拉枪过冲率偏高 (${Math.round(overshootRate * 100)}%)`);
    if (tooFastBySpray) reasons.push(`压枪平均偏低 ${Math.abs(meanPitchErr).toFixed(2)}°（易压过头）`);
    detail = `${reasons.join("，")}。适当降低灵敏度能显著提升微调稳定性与锁头精度。`;
  } else if (tooSlowByFlick || tooSlowBySpray) {
    direction = "higher";
    const strength = Math.max(
      tooSlowByFlick ? (undershootRate - 0.45) * 0.22 : 0,
      tooSlowBySpray ? Math.min(0.12, Math.abs(meanPitchErr) * 0.04) : 0
    );
    deltaPct = Math.max(4, Math.min(12, Math.round(strength * 100) || 6));
    summary = `建议略微上调灵敏度 (+${deltaPct}%)`;
    const reasons = [];
    if (tooSlowByFlick) reasons.push(`拉枪欠冲率偏高 (${Math.round(undershootRate * 100)}%)`);
    if (tooSlowBySpray) reasons.push(`压枪平均偏高 +${meanPitchErr.toFixed(2)}°（后坐力偏难拉下）`);
    detail = `${reasons.join("，")}。适当提高灵敏度可让压枪下拉更轻松、大角度转身更果断。`;
  } else {
    detail =
      nSpray >= 5
        ? `当前平均弹着散布半径 ${meanRadiusDeg.toFixed(2)}°（纵向均值 ${meanPitchErr >= 0 ? "+" : ""}${meanPitchErr.toFixed(2)}°），控枪非常稳定！`
        : `拉枪过冲 ${Math.round(overshootRate * 100)}% / 欠冲 ${Math.round(undershootRate * 100)}%，正处于舒适黄金区。`;
  }

  const suggestedSens = Number(Math.max(0.1, sens * (1 + deltaPct / 100)).toFixed(4));
  return {
    ready: true,
    direction,
    suggestedSens,
    deltaPct,
    meanPitchErr,
    meanYawErr,
    meanRadiusDeg,
    sprayScore,
    overshootRate,
    undershootRate,
    summary,
    detail,
  };
}
