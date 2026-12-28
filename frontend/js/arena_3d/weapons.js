/* CS2 武器弹道、视角物理换算与智能调敏诊断模块（纯 ES Module，兼容浏览器与 Node 单测） */

export const CS2_HIP_FOV_43 = 90.0;
const verticalFov = (horizontal43) =>
  (360 / Math.PI) * Math.atan(Math.tan(horizontal43 * Math.PI / 360) * 3 / 4);
export const CS2_VFOV_HIP = verticalFov(CS2_HIP_FOV_43);
export const CS2_VFOV_AWP_1X = verticalFov(40);
export const CS2_VFOV_AWP_2X = verticalFov(10);
const DEFAULT_PITCH = 0.022;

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
    moveInaccuracyDeg: 2.5,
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
    moveInaccuracyDeg: 2.1,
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
    moveInaccuracyDeg: 1.9,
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
    moveInaccuracyDeg: 4.5,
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
  usps: {
    id: "usps",
    name: "USP-S",
    slot: 5,
    rpm: 352,
    fireIntervalMs: 170,
    magSize: 12,
    reloadMs: 1350,
    auto: false,
    hasScope: false,
    suppressed: true,
    inaccuracyDeg: 0.05,
    hipInaccuracyDeg: 0.05,
    moveInaccuracyDeg: 1.5,
    viewpunchRatio: 0.34,
    recoveryRate: 11.5,
    damage: { head: 140, chest: 35, stomach: 43, limb: 26 },
    pattern: [
      [0.0, 0.0],
      [0.04, 0.42],
      [0.08, 0.90],
      [-0.05, 1.35],
      [0.07, 1.72],
      [-0.09, 2.02],
      [0.10, 2.25],
      [-0.06, 2.40],
      [0.06, 2.50],
      [-0.08, 2.56],
      [0.05, 2.60],
      [-0.04, 2.62],
    ],
  },
  deagle: {
    id: "deagle",
    name: "Desert Eagle",
    slot: 6,
    rpm: 267,
    fireIntervalMs: 225,
    magSize: 7,
    reloadMs: 1650,
    auto: false,
    hasScope: false,
    suppressed: false,
    inaccuracyDeg: 0.07,
    hipInaccuracyDeg: 0.07,
    moveInaccuracyDeg: 3.4,
    viewpunchRatio: 0.72,
    recoveryRate: 6.2,
    damage: { head: 231, chest: 58, stomach: 72, limb: 43 },
    pattern: [
      [0.0, 0.0],
      [0.12, 1.65],
      [-0.18, 3.15],
      [0.24, 4.30],
      [-0.22, 5.10],
      [0.28, 5.65],
      [-0.16, 5.95],
    ],
  },
};

export const WEAPON_ORDER = ["ak47", "m4a4", "m4a1s", "awp", "usps", "deagle"];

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
  // m_yaw 只调节水平转向。工作台未提供 m_pitch，垂直轴使用默认系数。
  const dPitchDeg = Number(movementY || 0) * sens * DEFAULT_PITCH * scale;
  return { dYawDeg, dPitchDeg, scale };
}

// 1080p 16:9 实际水平 FOV 106.2602047° 中心每像素对应视角
const HFOV_16_9_DEG = (2 * Math.atan(Math.tan((CS2_HIP_FOV_43 * Math.PI) / 360) * (16 / 9) / (4 / 3)) * 180) / Math.PI;
export const DEG_PER_PIXEL_1080P =
  (Math.atan(Math.tan((HFOV_16_9_DEG * Math.PI) / 360) / 960) * 180) / Math.PI;

/**
 * 模拟 DPI 速度缩放与低 DPI 亚计数离散阶梯颗粒感
 * - 速度按 dpiRatio = simDpi / hardwareDpi 实时缩放
 * - 使用残差累加器将位移量化为整数虚拟 count，还原低 DPI 阶梯颗粒感且长程位移无损
 */
export function computeSimulatedMouseDeltaDeg({
  movementX = 0,
  movementY = 0,
  hardwareDpi = 800,
  simDpi = 800,
  sensitivity = 1.0,
  mYaw = 0.022,
  scopeFov43 = 90.0,
  zoomRatio = 1.0,
  accum = { x: 0, y: 0 },
} = {}) {
  const hw = Number(hardwareDpi) > 0 ? Number(hardwareDpi) : 800;
  const sim = Number(simDpi) > 0 ? Number(simDpi) : hw;
  const sens = Number(sensitivity) > 0 ? Number(sensitivity) : 1.0;
  const yawCoef = Number(mYaw) > 0 ? Number(mYaw) : 0.022;
  const dpiRatio = sim / hw;

  accum.x = (Number(accum.x) || 0) + Number(movementX || 0) * dpiRatio;
  accum.y = (Number(accum.y) || 0) + Number(movementY || 0) * dpiRatio;
  const virtualCountsX = Math.trunc(accum.x);
  const virtualCountsY = Math.trunc(accum.y);
  accum.x -= virtualCountsX;
  accum.y -= virtualCountsY;

  const { dYawDeg, dPitchDeg, scale } = computeMouseDeltaDeg(
    virtualCountsX,
    virtualCountsY,
    sens,
    yawCoef,
    scopeFov43,
    zoomRatio
  );
  const stepDeg = sens * yawCoef * scale;
  const pixelsPerStep1080 = stepDeg / DEG_PER_PIXEL_1080P;

  return {
    dYawDeg,
    dPitchDeg,
    scale,
    dpiRatio,
    virtualCountsX,
    virtualCountsY,
    stepDeg,
    pixelsPerStep1080,
  };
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
  const hasOnTarget = typeof flickStats.onTarget === "number";
  const nOvershoot = flickStats.overshoots || 0;
  const nUndershoot = flickStats.undershoots || 0;
  const nOnTarget = hasOnTarget ? flickStats.onTarget : 0;
  const nFlick = hasOnTarget ? nOvershoot + nUndershoot + nOnTarget : nOvershoot + nUndershoot;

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

  const overshootRate = nFlick > 0 ? nOvershoot / nFlick : 0;
  const undershootRate = nFlick > 0 ? nUndershoot / nFlick : 0;
  const onTargetRate = nFlick > 0 ? nOnTarget / nFlick : 0;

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
      onTargetRate,
      summary: "样本采集中",
      detail: "请先在 3D 靶场压完至少 5 发弹道或击杀 3 个拉枪目标，系统将自动诊断你的灵敏度是否合适。",
    };
  }

  let direction = "keep";
  let deltaPct = 0;
  let summary = "当前灵敏度手感非常均衡";
  let detail = "";

  // 区分有无 onTarget 统计的合理判定阈值
  const flickThresh = hasOnTarget ? 0.42 : 0.55;
  const tooFastByFlick = nFlick >= 3 && overshootRate >= flickThresh && overshootRate > undershootRate;
  const tooSlowByFlick = nFlick >= 3 && undershootRate >= flickThresh && undershootRate > overshootRate;
  const tooFastBySpray = nSpray >= 5 && meanPitchErr < -0.65;
  const tooSlowBySpray = nSpray >= 5 && meanPitchErr > 0.65;

  if (tooFastByFlick || tooFastBySpray) {
    direction = "lower";
    const strength = Math.max(
      tooFastByFlick ? (overshootRate - 0.3) * 0.22 : 0,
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
      tooSlowByFlick ? (undershootRate - 0.3) * 0.22 : 0,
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
        : hasOnTarget
        ? `一次精准到位率 ${Math.round(onTargetRate * 100)}%（过冲 ${Math.round(overshootRate * 100)}% / 欠冲 ${Math.round(undershootRate * 100)}%），正处于黄金舒适区。`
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
    onTargetRate,
    summary,
    detail,
  };
}

function _clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * 基于最小二乘回归反推压枪灵敏度增益
 * 样本格式：{ shotIdx, reqPitchDeg, reqYawDeg, userPitchDeg, userYawDeg, errYawDeg, errPitchDeg }
 * - reqPitchDeg = -recoilPitchDeg（负值表示需要向下压）
 * - reqYawDeg = +recoilYawDeg（射线使用 camYaw - recoilYaw，向左移动可增大 camYaw）
 */
export function analyzeSprayBurst({
  samples = [],
  weaponId = "ak47",
  currentSens = 1.0,
  dpi = 800,
  mYaw = 0.022,
}) {
  const sens = Number(currentSens) > 0 ? Number(currentSens) : 1.0;
  const dpiVal = Number(dpi) > 0 ? Number(dpi) : 800;
  const yawCoef = Number(mYaw) > 0 ? Number(mYaw) : 0.022;
  const cmOf = (s) => 914.4 / (dpiVal * s * yawCoef);

  const validV = samples.filter((s) => Math.abs(Number(s.reqPitchDeg || 0)) >= 0.8);
  if (validV.length < 4) {
    return {
      ready: false,
      direction: "pending",
      weaponId,
      dpi: dpiVal,
      mYaw: yawCoef,
      sampleCount: samples.length,
      currentSens: sens,
      recommendedSens: sens,
      recommendedEdpi: Number((sens * dpiVal).toFixed(1)),
      recommendedCm360: Number(cmOf(sens).toFixed(2)),
      deltaPct: 0,
      verticalCompletionPct: 0,
      horizontalCompletionPct: null,
      meanPitchErr: 0,
      meanYawErr: 0,
      meanRadiusDeg: 0,
      sprayScore: 0,
      summary: "有效压枪样本不足",
      detail: "请连续按住左键扫射至少 6~8 发，并尝试下拉控枪。",
    };
  }

  let sumReqP2 = 0;
  let sumUserP2 = 0;
  let sumCrossP = 0;
  for (const s of validV) {
    const rp = Number(s.reqPitchDeg || 0);
    const up = Number(s.userPitchDeg || 0);
    sumReqP2 += rp * rp;
    sumUserP2 += up * up;
    sumCrossP += up * rp;
  }

  let sumErrP = 0;
  let sumErrY = 0;
  let sumRad = 0;
  for (const s of samples) {
    const ep = Number(s.errPitchDeg || 0);
    const ey = Number(s.errYawDeg || 0);
    sumErrP += ep;
    sumErrY += ey;
    sumRad += Math.hypot(ey, ep);
  }
  const nAll = Math.max(1, samples.length);
  const meanPitchErr = sumErrP / nAll;
  const meanYawErr = sumErrY / nAll;
  const meanRadiusDeg = sumRad / nAll;
  const sprayScore = Math.max(0, Math.min(100, Math.round(100 - meanRadiusDeg * 18)));

  const verticalCompletion = sumReqP2 > 1e-6 ? sumCrossP / sumReqP2 : 0;
  const verticalCompletionPct = Math.round(verticalCompletion * 100);

  if (verticalCompletion < 0.15) {
    return {
      ready: true,
      direction: "no_control",
      weaponId,
      dpi: dpiVal,
      mYaw: yawCoef,
      sampleCount: samples.length,
      currentSens: sens,
      recommendedSens: sens,
      recommendedEdpi: Number((sens * dpiVal).toFixed(1)),
      recommendedCm360: Number(cmOf(sens).toFixed(2)),
      deltaPct: 0,
      verticalCompletionPct,
      horizontalCompletionPct: null,
      meanPitchErr: Number(meanPitchErr.toFixed(3)),
      meanYawErr: Number(meanYawErr.toFixed(3)),
      meanRadiusDeg: Number(meanRadiusDeg.toFixed(3)),
      sprayScore,
      summary: "未检测到明显下拉压枪动作",
      detail: `当前纵向完成度仅 ${verticalCompletionPct}%，请按平时习惯下拉压枪扫射 8~15 发后再反推灵敏度。`,
    };
  }

  const gainY = sumUserP2 > 1e-6 ? sumCrossP / sumUserP2 : 1.0;

  // 横向样本回归（需要进入左右横拉阶段，|reqYaw| >= 0.8 且至少 4 发）
  const validH = samples.filter((s) => Math.abs(Number(s.reqYawDeg || 0)) >= 0.8);
  let horizontalCompletionPct = null;
  let rawGain = gainY;
  if (validH.length >= 4) {
    let sumReqY2 = 0;
    let sumUserY2 = 0;
    let sumCrossY = 0;
    for (const s of validH) {
      const ry = Number(s.reqYawDeg || 0);
      const uy = Number(s.userYawDeg || 0);
      sumReqY2 += ry * ry;
      sumUserY2 += uy * uy;
      sumCrossY += uy * ry;
    }
    if (sumReqY2 > 1e-6) {
      const hComp = sumCrossY / sumReqY2;
      horizontalCompletionPct = Math.round(hComp * 100);
      if (hComp >= 0.2 && sumUserY2 > 0.5) {
        const gainX = _clamp(sumCrossY / sumUserY2, 0.5, 1.8);
        rawGain = 0.72 * gainY + 0.28 * gainX;
      }
    }
  }

  // 阻尼限幅避免单次跳变过猛
  const clamped = _clamp(rawGain, 0.65, 1.45);
  const dampedGain = 1 + (clamped - 1) * 0.85;

  let direction = "keep";
  let recommendedSens = sens;
  let deltaPct = 0;
  let summary = "当前灵敏度与你的压枪习惯高度匹配";
  let detail = `纵向压枪完成度 ${verticalCompletionPct}%${horizontalCompletionPct !== null ? ` · 横向 ${horizontalCompletionPct}%` : ""}，散布半径 ${meanRadiusDeg.toFixed(2)}°。`;

  if (Math.abs(dampedGain - 1) >= 0.035) {
    direction = dampedGain > 1 ? "higher" : "lower";
    recommendedSens = Number(_clamp(sens * dampedGain, 0.1, 15.0).toFixed(4));
    deltaPct = Math.round(((recommendedSens - sens) / sens) * 100);
    const signStr = deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`;
    if (direction === "higher") {
      summary = `建议上调灵敏度至 ${recommendedSens.toFixed(4)} (${signStr})`;
      detail = `你自然下拉幅度偏小（纵向仅压住 ${verticalCompletionPct}%），提升灵敏度后按同样手势即可把弹道稳稳压回中心。`;
    } else {
      summary = `建议下调灵敏度至 ${recommendedSens.toFixed(4)} (${signStr})`;
      detail = `你自然下拉幅度偏大（纵向拉到 ${verticalCompletionPct}% 易压过头），降低灵敏度后控枪更稳更细腻。`;
    }
  }

  return {
    ready: true,
    direction,
    weaponId,
    dpi: dpiVal,
    mYaw: yawCoef,
    sampleCount: samples.length,
    currentSens: sens,
    recommendedSens,
    recommendedEdpi: Number((recommendedSens * dpiVal).toFixed(1)),
    recommendedCm360: Number(cmOf(recommendedSens).toFixed(2)),
    deltaPct,
    verticalCompletionPct,
    horizontalCompletionPct,
    meanPitchErr: Number(meanPitchErr.toFixed(3)),
    meanYawErr: Number(meanYawErr.toFixed(3)),
    meanRadiusDeg: Number(meanRadiusDeg.toFixed(3)),
    sprayScore,
    summary,
    detail,
  };
}

/**
 * 汇总多轮压枪定敏结果，选出综合得分最佳的一轮并给出最终黄金灵敏度
 */
export function summarizeCalibrationRounds(rounds = []) {
  const usable = rounds.filter((r) => r && r.ready && r.direction !== "no_control");
  if (usable.length === 0) {
    return null;
  }

  const scored = usable.map((r, idx) => {
    const score = Number(r.sprayScore || 0) - Math.abs(Number(r.verticalCompletionPct || 100) - 100) * 0.45;
    return { ...r, roundIndex: idx + 1, compositeScore: Number(score.toFixed(2)) };
  });

  scored.sort((a, b) => b.compositeScore - a.compositeScore);
  const bestRound = scored[0];
  const latest = usable[usable.length - 1];
  const first = usable[0];

  // 若最佳轮仍偏离理想区，结合最新一轮回归建议给出最终微调值
  const baseSens = bestRound.direction === "keep" ? bestRound.currentSens : bestRound.recommendedSens;
  const finalSens = Number(
    _clamp(
      latest.direction !== "keep" ? baseSens * 0.65 + latest.recommendedSens * 0.35 : baseSens,
      0.1,
      15.0
    ).toFixed(4)
  );
  const { dpi, mYaw } = bestRound;
  const finalEdpi = Number((finalSens * dpi).toFixed(1));
  const finalCm360 = Number((914.4 / (dpi * finalSens * mYaw)).toFixed(2));
  const improvementScore = Number(bestRound.sprayScore || 0) - Number(first.sprayScore || 0);

  let verdict = `推荐黄金灵敏度 ${finalSens.toFixed(4)}（eDPI ${Math.round(finalEdpi)} / ${finalCm360} cm/360°）`;
  if (bestRound.direction === "keep" && bestRound.sprayScore >= 75) {
    verdict = `已收敛！黄金灵敏度 ${finalSens.toFixed(4)}，你的控枪匹配度极高`;
  }

  return {
    roundCount: usable.length,
    bestRound,
    finalSens,
    finalEdpi,
    finalCm360,
    improvementScore,
    verdict,
    rankedRounds: scored,
  };
}

/**
 * 基于拉枪命中前最近 450ms 的视角轨迹，科学区分：
 * - "micro"     : 起始就在目标附近（< 1.2°），微调而非拉枪
 * - "overshoot" : 先越过靶心 (> 0.45°) 再折返拉回
 * - "undershoot": 在距靶心 > 1.3° 处显著减速停顿后再二次补拉
 * - "on_target" : 一次平滑精准拉到目标
 */
export function classifyFlickTrajectory(samples = [], targetYawDeg = 0, targetPitchDeg = 0) {
  if (!Array.isArray(samples) || samples.length < 3) return "on_target";

  const errs = samples.map((s) => ({
    ts: Number(s.ts || 0),
    dy: Number(s.yawDeg || 0) - targetYawDeg,
    dp: Number(s.pitchDeg || 0) - targetPitchDeg,
  }));
  const startDist = Math.hypot(errs[0].dy, errs[0].dp);
  if (startDist < 1.2) return "micro";

  // 1) 过冲检测：相对初始接近方向越过零点且最大越过量 > 0.45°
  const initSign = errs[0].dy >= 0 ? 1 : -1;
  let maxPastYaw = 0;
  for (const e of errs) {
    if (e.dy * initSign < 0) {
      maxPastYaw = Math.max(maxPastYaw, Math.abs(e.dy));
    }
  }
  if (maxPastYaw > 0.45) return "overshoot";

  // 2) 欠冲二次补拉检测：角速度先达峰值，随后在距靶心 > 1.3° 处跌破峰值 22% 再加速
  const speeds = [];
  for (let i = 1; i < errs.length; i++) {
    const dt = Math.max(0.004, (errs[i].ts - errs[i - 1].ts) / 1000);
    const dMove = Math.hypot(errs[i].dy - errs[i - 1].dy, errs[i].dp - errs[i - 1].dp);
    const dist = Math.hypot(errs[i].dy, errs[i].dp);
    speeds.push({ v: dMove / dt, dist });
  }
  if (speeds.length >= 3) {
    let peak = 0;
    let peakIdx = 0;
    for (let i = 0; i < speeds.length; i++) {
      if (speeds[i].v > peak) {
        peak = speeds[i].v;
        peakIdx = i;
      }
    }
    if (peak > 12) {
      let dippedFar = false;
      for (let i = peakIdx + 1; i < speeds.length; i++) {
        if (!dippedFar && speeds[i].dist > 1.3 && speeds[i].v < peak * 0.22) {
          dippedFar = true;
        } else if (dippedFar && speeds[i].v > peak * 0.35) {
          return "undershoot";
        }
      }
    }
  }

  return "on_target";
}

export const PLAYER_MAX_SPEED = 5.2;
export const PLAYER_STOP_THRESHOLD = PLAYER_MAX_SPEED * 0.34;

/**
 * 复刻 CS2 地面走位加速、松键摩擦与反向急停（Counter-Strafing）物理
 */
export function stepPlayerMovement(state, input, dt) {
  const safeDt = Math.max(0, Math.min(0.05, Number(dt) || 0));
  const fwd = (input?.forward ? 1 : 0) - (input?.back ? 1 : 0);
  const str = (input?.right ? 1 : 0) - (input?.left ? 1 : 0);

  if (fwd === 0 && str === 0 && Math.abs(state.vx) < 1e-4 && Math.abs(state.vz) < 1e-4) {
    state.vx = 0;
    state.vz = 0;
    return { speed: 0, isAccurateStop: true, isCounterStrafing: false };
  }

  // 根据当前水平朝向把 WASD 转成世界方向向量
  const yawRad = ((Number(state.yawDeg) || 0) * Math.PI) / 180;
  const sinY = Math.sin(yawRad);
  const cosY = Math.cos(yawRad);
  let wishX = str * cosY - fwd * sinY;
  let wishZ = -fwd * cosY - str * sinY;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 0) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  const prevSpeed = Math.hypot(state.vx, state.vz);
  const dot = wishLen > 0 ? wishX * state.vx + wishZ * state.vz : 0;
  const isCounterStrafing = wishLen > 0 && prevSpeed > 0.6 && dot < -0.25;

  if (wishLen === 0) {
    // 松键自然摩擦减速
    const drop = 22.0 * safeDt;
    const newSpeed = Math.max(0, prevSpeed - drop);
    const scale = prevSpeed > 0 ? newSpeed / prevSpeed : 0;
    state.vx *= scale;
    state.vz *= scale;
  } else {
    // 反向急停拥有极高的主动制动力
    const accel = isCounterStrafing ? 68.0 : 34.0;
    state.vx += wishX * accel * safeDt;
    state.vz += wishZ * accel * safeDt;
    const curSpeed = Math.hypot(state.vx, state.vz);
    if (curSpeed > PLAYER_MAX_SPEED) {
      const s = PLAYER_MAX_SPEED / curSpeed;
      state.vx *= s;
      state.vz *= s;
    }
  }

  state.x = _clamp(state.x + state.vx * safeDt, -5.2, 5.2);
  state.z = _clamp(state.z + state.vz * safeDt, -3.2, 2.2);
  const speed = Math.hypot(state.vx, state.vz);
  return {
    speed,
    isAccurateStop: speed <= PLAYER_STOP_THRESHOLD,
    isCounterStrafing,
  };
}
