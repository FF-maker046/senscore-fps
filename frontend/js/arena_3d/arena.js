/* SensCore 3D 实景 CS2 压枪与调敏靶场主控制器 */

import * as THREE from "../../vendor/three.module.min.js";
import { TacticalAudio } from "./audio.js";
import { buildRangeScene, createHumanTarget, createWeaponViewModel, EYE_HEIGHT } from "./models.js";
import { buildViewScene } from "./finishes.js";
import { ShotEffects } from "./effects.js";
import {
  CS2_VFOV_AWP_1X,
  CS2_VFOV_AWP_2X,
  CS2_VFOV_HIP,
  DEG_PER_PIXEL_1080P,
  PLAYER_MAX_SPEED,
  WEAPON_ORDER,
  WEAPONS,
  analyzeSprayBurst,
  classifyFlickTrajectory,
  computeSimulatedMouseDeltaDeg,
  diagnoseSensitivity,
  getRecoilOffsetAtShot,
  stepPlayerMovement,
  summarizeCalibrationRounds,
} from "./weapons.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const SIM_DPI_PRESETS = [400, 800, 1600, 3200];
const DEFAULT_CROSSHAIR = {
  color: "#22ff77",
  size: 7,
  gap: 3,
  thickness: 2,
  dot: true,
  dynamic: true,
};

export class Arena3DController {
  constructor() {
    this.initialized = false;
    this.isActiveView = true;
    this.isLocked = false;
    this.rafId = null;
    this.lastFrameTs = 0;
    this.previewDirty = true;

    // 读取用户保存的硬件基准 DPI
    let savedHwDpi = 800;
    try {
      const raw = Number(localStorage.getItem("senscore_hw_dpi"));
      if (Number.isFinite(raw) && raw > 0) savedHwDpi = raw;
    } catch (_) {}

    // 同步自 CS2 工作台的核心参数（dpi 作为靶场模拟测试 DPI，hardware_dpi 为鼠标驱动实际 DPI）
    this.params = {
      hardware_dpi: savedHwDpi,
      dpi: savedHwDpi,
      sensitivity: 1.0,
      zoom_ratio: 0.818933,
      m_yaw: 0.022,
    };

    // 模拟 DPI 亚计数残差累加器（还原低 DPI 阶梯颗粒感）
    this.dpiAccum = { x: 0, y: 0 };

    // 准星定制（持久化 localStorage）
    let savedCh = { ...DEFAULT_CROSSHAIR };
    try {
      const raw = JSON.parse(localStorage.getItem("senscore_crosshair") || "null");
      if (raw && typeof raw === "object") savedCh = { ...savedCh, ...raw };
    } catch (_) {}
    this.crosshairCfg = savedCh;

    // 靶场状态
    this.mode = "calibrate"; // "calibrate" | "spray" | "flick" | "tracking" | "awp_flick" | "challenge"
    this.weaponId = "ak47";
    this.wallDist = 15;
    this.aspectSim = "auto"; // "auto" | "4:3" | "16:10"
    this.theaterMode = false;
    this.showGuide = false;
    this.followRecoil = false;
    this.muted = false;

    // 玩家走位与急停状态
    this.moveKeys = { forward: false, back: false, left: false, right: false };
    this.playerMove = { x: 0, z: 0, vx: 0, vz: 0, speed: 0, isAccurateStop: true };
    this.lastMovingTs = 0;
    this.stopShotsTotal = 0;
    this.stopShotsAccurate = 0;

    // 60 秒挑战模式状态
    this.challengeActive = false;
    this.challengeEndTs = 0;
    this.challengeScore = 0;
    this.challengeFinished = null;
    this.lastKillTs = 0;

    // PSA 靶场 AB 盲测状态
    this.psaTrial = null;

    // 视角与武器物理
    this.camYawDeg = 0;
    this.camPitchDeg = 0;
    this.burstStartYaw = 0;
    this.burstStartPitch = 0;
    this.hasBurstAnchor = false;
    this.scopeLevel = 0; // 0=腰射, 1=AWP 1x, 2=AWP 2x
    this.ammo = WEAPONS.ak47.magSize;
    this.reloading = false;
    this.autoReloadTimer = null;
    this.modeRevision = 0;
    this.reloadEndTs = 0;
    this.firing = false;
    this.lastShotTs = 0;
    this.sprayIndex = 0;
    this.recoilYawDeg = 0;
    this.recoilPitchDeg = 0;
    this.viewKickPitch = 0;
    this.viewKickYaw = 0;
    this.weaponRecoilZ = 0;
    this.weaponRecoilPitch = 0;
    this.inspectStartTs = null;
    this.inspecting = false;
    this.previewTarget = null;
    this.flashTimer = 0;
    this.hitmarkerTimer = 0;
    this.hitmarkerHead = false;
    this.sensBannerTimer = 0;

    // 统计与定敏样本
    this.currentBurstSamples = [];
    this.lastBurstSamples = [];
    this.spraySamples = [];
    this.calRounds = [];
    this.calTargetRounds = 3;
    this.calSummary = null;
    this.lastSprayReport = null;
    this.pendingRecSens = null;
    this.flickStats = {
      kills: 0,
      overshoots: 0,
      undershoots: 0,
      onTarget: 0,
      micro: 0,
      headshots: 0,
      totalHits: 0,
      totalShots: 0,
      ttkSamples: [],
    };
    this.aimTrail = [];
    this.lastYawSign = 0;
    this.yawPeakPassedTarget = false;
    this.activeFlickTargetId = null;
    this.lastDiagnosis = null;

    // Three.js 对象
    this.scene = null;
    this.camera = null;
    this.previewCamera = null;
    this.viewCamera = null;
    this.viewScene = null;
    this.renderer = null;
    this.rangeEnv = null;
    this.weaponGroup = null;
    this.weaponModels = {};
    this.targets = [];
    this.effects = null;
    this.raycaster = new THREE.Raycaster();
    this.resizeObserver = null;

    this.audio = new TacticalAudio();
  }

  init() {
    const root = document.getElementById("view-arena");
    if (!root) return;
    this._renderLayout(root);
    try {
      this._initThree();
    } catch (err) {
      console.error("靶场初始化失败", err);
      root.innerHTML = `
        <h1 class="page-title">3D 靶场暂不可用</h1>
        <p class="notice amber">无法初始化 3D 画面。请检查浏览器的图形加速和 WebGL 支持，重新启动后再试。</p>
        <button class="btn btn-amber" id="arenaOpenStudio">继续使用 CS2 精调工作台</button>`;
      document.getElementById("arenaOpenStudio").onclick = () => window.SensApp.switchView("view-cs2");
      return;
    }
    this._bindUIEvents();
    this._bindInputEvents();
    this._applyMode("calibrate", false);
    this._applyCrosshairStyle();
    this._updateHud();
    this._drawScatterCanvas();
    this._updateDiagnosisUI();
    this.initialized = true;
    this.lastFrameTs = performance.now();
    this._loop(this.lastFrameTs);
  }

  _renderLayout(root) {
    root.innerHTML = `
      <div class="page-header arena-header">
        <div>
          <h1 class="page-title">3D 实景 CS2 压枪与调敏靶场</h1>
          <p class="page-subtitle">离线模拟训练 · 先核对硬件 DPI，再用三轮扫射测试灵敏度</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-ghost" id="arenaTheaterBtn">↔ 宽屏沉浸</button>
          <button class="btn btn-ghost" id="arenaInspectBtn">检视枪模 (I)</button>
          <button class="btn btn-ghost" id="arenaClearBtn">清孔 / 重置统计</button>
          <button class="btn btn-ghost" id="arenaMuteBtn">🔊 音效开</button>
          <button class="btn btn-amber" id="arenaFullscreenBtn">⛶ 全屏靶场</button>
        </div>
      </div>

      <!-- 模式 & 武器 & 靶距快捷条 -->
      <div class="arena-toolbar">
        <div class="segmented" id="arenaModeSeg">
          <button class="seg-btn active" data-mode="calibrate">🎯 智能压枪定敏 (3轮)</button>
          <button class="seg-btn" data-mode="spray">自由压枪墙</button>
          <button class="seg-btn" data-mode="flick">人形靶拉枪</button>
          <button class="seg-btn" data-mode="tracking">移动跟枪</button>
          <button class="seg-btn cyan" data-mode="awp_flick">AWP 开镜甩狙</button>
          <button class="seg-btn amber-seg" data-mode="challenge">⏱ 60秒挑战</button>
        </div>

        <div class="segmented" id="arenaWeaponSeg">
          <button class="seg-btn active" data-w="ak47">1 · AK-47</button>
          <button class="seg-btn" data-w="m4a4">2 · M4A4</button>
          <button class="seg-btn" data-w="m4a1s">3 · M4A1-S</button>
          <button class="seg-btn cyan" data-w="awp">4 · AWP</button>
          <button class="seg-btn" data-w="usps">5 · USP-S</button>
          <button class="seg-btn" data-w="deagle">6 · 沙鹰</button>
        </div>

        <div class="segmented" id="arenaDistSeg">
          <button class="seg-btn" data-d="10">10m</button>
          <button class="seg-btn active" data-d="15">15m</button>
          <button class="seg-btn" data-d="25">25m</button>
        </div>
      </div>

      <!-- PSA 同场 AB 盲测专属浮层 -->
      <div class="psa-trial-bar hidden" id="arenaPsaBar">
        <div class="psa-trial-info">
          <span class="badge badge-cyan" id="arenaPsaRoundTag">PSA 第 1 / 7 轮 AB 盲测</span>
          <span class="mono" id="arenaPsaCurrentText">当前试打：A 低敏</span>
          <span class="card-hint">靶场内按 <kbd>Q</kbd> 秒切高低敏 · <kbd>Z</kbd> 选低敏 · <kbd>X</kbd> 选高敏</span>
        </div>
        <div class="row-inline">
          <button class="btn btn-xs btn-cyan" id="arenaPsaToggleBtn">切换 A/B (Q)</button>
          <button class="btn btn-xs btn-ghost" id="arenaPsaPickLowBtn">选低敏更稳 (Z)</button>
          <button class="btn btn-xs btn-amber" id="arenaPsaPickHighBtn">选高敏更跟手 (X)</button>
          <button class="btn btn-xs btn-rose" id="arenaPsaExitBtn">退出盲测</button>
        </div>
      </div>

      <!-- 主布局：3D 视口 + 右侧实时复盘调敏面板 -->
      <div class="arena-main-grid" id="arenaMainGrid">
        <div class="arena-stage" id="arenaStage">
          <canvas id="arenaCanvas"></canvas>

          <!-- 顶部半透明 HUD -->
          <div class="arena-hud-top">
            <div class="hud-pill mono"><span id="hudWeapon">AK-47</span> · <strong id="hudAmmo">30 / 30</strong></div>
            <div class="hud-pill mono"><span id="hudDpiTag">DPI 800 (1:1)</span> · Sens <strong id="hudSens" style="color:var(--amber)">1.0000</strong> · eDPI <strong id="hudEdpi">800</strong> · <strong id="hudCm">51.95</strong> cm/360°</div>
            <div class="hud-pill mono"><span id="hudChallengeTag" class="hidden" style="color:#fde047;margin-right:6px">60.0s · 0分</span>爆头率 <strong id="hudHsRate" style="color:var(--emerald)">0%</strong> · 击杀 <strong id="hudKills">0</strong></div>
          </div>

          <!-- 压枪快捷调敏浮动提示 -->
          <div class="arena-sens-toast hidden mono" id="arenaSensToast"></div>

          <!-- 伤害跳字容器 -->
          <div class="arena-dmg-layer" id="arenaDmgLayer"></div>

          <!-- AWP 全屏光学狙击镜 -->
          <div class="awp-scope hidden" id="awpScopeOverlay">
            <div class="scope-vline"></div>
            <div class="scope-hline"></div>
            <div class="scope-dot"></div>
          </div>

          <!-- 压枪幽灵引导点（青色圈，显示下一发应该压向的位置） -->
          <div class="recoil-guide hidden" id="recoilGuideDot"></div>

          <!-- CS2 十字准星 -->
          <div class="crosshair" id="arenaCrosshair">
            <span class="ch-line ch-top"></span>
            <span class="ch-line ch-bottom"></span>
            <span class="ch-line ch-left"></span>
            <span class="ch-line ch-right"></span>
            <span class="ch-dot"></span>
          </div>

          <!-- 命中反馈 Hitmarker -->
          <div class="hitmarker hidden" id="arenaHitmarker">
            <span></span><span></span><span></span><span></span>
          </div>

          <!-- 底部快捷键提示条 -->
          <div class="arena-hud-bottom">
            <span><kbd>WASD</kbd> 走位/急停</span>
            <span><kbd>1-6</kbd> 切枪</span>
            <span><kbd>R</kbd> 换弹</span>
            <span><kbd>I</kbd> 检视</span>
            <span><kbd>Esc</kbd> 释放鼠标</span>
            <span id="hudStopStat" class="mono">急停 --</span>
          </div>

          <!-- 预览时保留中心视野，点画面或按钮均可进入训练。 -->
          <div class="arena-lock-overlay" id="arenaLockOverlay">
            <div class="lock-card">
              <div class="lock-title" id="arenaLockTitle"></div>
              <button class="btn btn-amber btn-sm" id="arenaEnterBtn">开始压枪定敏</button>
              <div class="lock-sub" id="arenaLockTip"></div>
              <button class="arena-preview-target hidden" id="arenaTargetBtn" aria-pressed="false">近看人形靶</button>
            </div>
          </div>
        </div>

        <!-- 右侧：实时参数 + 2D 散布复盘 + 智能调敏 -->
        <div class="stack arena-side">
          <div class="card">
            <div class="card-title-row" style="margin-bottom:10px">
              <h2 class="card-title">模拟 DPI & 实时调敏</h2>
              <span class="badge badge-amber">真实缩放速度</span>
            </div>

            <div class="field">
              <label for="arenaHwDpiInput">硬件 DPI（请按鼠标驱动设置填写）</label>
              <input class="input mono" id="arenaHwDpiInput" type="number" min="50" max="30000" step="50" value="${this.params.hardware_dpi}" />
            </div>

            <div class="field mt-12" style="margin-top:9px">
              <div class="row-inline" style="justify-content:space-between">
                <label for="arenaDpiInput" style="margin:0">模拟 DPI（V 切换）</label>
                <button class="btn btn-xs btn-ghost" id="arenaMatchCmBtn" title="保持当前 cm/360° 不变，自动换算 sensitivity">等速换算 sens</button>
              </div>
              <div class="row-inline" style="margin-top:4px;gap:6px">
                <input class="input mono" id="arenaDpiInput" type="number" min="50" max="30000" step="50" style="width:86px" value="${this.params.dpi}" />
                <div class="segmented" id="arenaSimDpiQuick" style="padding:3px;gap:3px">
                  ${SIM_DPI_PRESETS.map(
                    (d) => `<button class="seg-btn ${d === this.params.dpi ? "active" : ""}" style="padding:4px 7px;font-size:11.5px" data-sdpi="${d}">${d}</button>`
                  ).join("")}
                </div>
              </div>
            </div>

            <div class="notice dpi-feel-box" id="arenaDpiFeelInfo">1.00× 硬件速度 · 计算中...</div>

            <div class="field mt-12" style="margin-top:10px">
              <label>sensitivity（游戏内灵敏度）</label>
              <input class="input mono" id="arenaSensInput" type="number" min="0.05" max="20" step="0.01" value="${this.params.sensitivity}" />
            </div>
            <div class="row-inline mt-12" style="margin-top:8px">
              <button class="btn btn-xs btn-ghost" data-anudge="-0.05">-0.05</button>
              <button class="btn btn-xs btn-ghost" data-anudge="-0.01">-0.01</button>
              <button class="btn btn-xs btn-ghost" data-anudge="0.01">+0.01</button>
              <button class="btn btn-xs btn-ghost" data-anudge="0.05">+0.05</button>
            </div>
            <div class="grid-2 mt-12" style="gap:10px;margin-top:10px">
              <div class="field">
                <label>zoom_ratio</label>
                <input class="input mono" id="arenaZoomInput" type="number" min="0.1" max="5" step="0.0001" value="${this.params.zoom_ratio}" />
              </div>
              <div class="field">
                <label>m_yaw</label>
                <input class="input mono" id="arenaMyawInput" type="number" min="0.005" max="0.1" step="0.001" value="${this.params.m_yaw}" />
              </div>
            </div>
            <div class="row-inline mt-12" style="margin-top:8px">
              <button class="btn btn-xs btn-ghost" id="arenaZoom081Btn">0.818933 (0%MDH)</button>
              <button class="btn btn-xs btn-ghost" id="arenaZoom10Btn">1.0 (经典)</button>
            </div>
            <div class="stack" style="gap:6px;margin-top:8px">
              <button class="btn btn-xs btn-amber" id="arenaCopyCmdBtn" style="width:100%">复制模拟档 CS2 命令</button>
              <button class="btn btn-xs btn-cyan hidden" id="arenaCopyHwEqCmdBtn" style="width:100%">复制免改鼠标驱动等效命令</button>
            </div>
          </div>

          <div class="card">
            <div class="card-title-row" style="margin-bottom:8px">
              <h2 class="card-title">辅助、拉伸与准星</h2>
            </div>
            <div class="row-inline">
              <button class="btn btn-sm btn-ghost" id="arenaGuideBtn">压枪引导圈 (G)</button>
              <button class="btn btn-sm btn-ghost" id="arenaFollowBtn">准星随弹道 (F)</button>
            </div>
            <div class="field mt-12" style="margin-top:9px">
              <label for="arenaAspectSim">3D 视野拉伸模拟</label>
              <select class="select mono" id="arenaAspectSim" style="padding:6px 9px;font-size:12px">
                <option value="auto">原生画布比例 (无拉伸)</option>
                <option value="4:3">4:3 拉伸 (如 1280×960)</option>
                <option value="16:10">16:10 拉伸 (如 1680×1050)</option>
              </select>
            </div>
            <details class="arena-controls" id="arenaCrosshairDetails">
              <summary>CS2 准星定制</summary>
              <div class="ch-editor">
                <div class="row-inline" style="gap:5px">
                  ${["#22ff77", "#22d3ee", "#facc15", "#ffffff", "#fb7185"]
                    .map(
                      (c) => `<button class="ch-swatch ${c === this.crosshairCfg.color ? "active" : ""}" data-ch-color="${c}" style="background:${c}" aria-label="准星颜色 ${c}"></button>`
                    )
                    .join("")}
                </div>
                <label>长度 <span class="mono" id="chSizeVal">${this.crosshairCfg.size}</span>
                  <input type="range" id="chSize" min="3" max="16" step="1" value="${this.crosshairCfg.size}" />
                </label>
                <label>间距 <span class="mono" id="chGapVal">${this.crosshairCfg.gap}</span>
                  <input type="range" id="chGap" min="0" max="12" step="1" value="${this.crosshairCfg.gap}" />
                </label>
                <label>粗细 <span class="mono" id="chThickVal">${this.crosshairCfg.thickness}</span>
                  <input type="range" id="chThick" min="1" max="4" step="1" value="${this.crosshairCfg.thickness}" />
                </label>
                <div class="row-inline" style="justify-content:space-between;margin-top:4px">
                  <label class="ch-check"><input type="checkbox" id="chDot" ${this.crosshairCfg.dot ? "checked" : ""} /> 中心点</label>
                  <label class="ch-check"><input type="checkbox" id="chDyn" ${this.crosshairCfg.dynamic ? "checked" : ""} /> 移动扩散</label>
                </div>
                <button class="btn btn-xs btn-ghost" id="chCopyCmdBtn" style="width:100%;margin-top:6px">复制 CS2 准星命令</button>
              </div>
            </details>
            <details class="arena-controls">
              <summary>靶场快捷键</summary>
              <div>左键开火 · 右键切换 AWP 倍率</div>
              <div>WASD 走位与反向急停 (Counter-Strafe)</div>
              <div>1–6 切枪（含 USP-S / 沙鹰） · I 检视</div>
              <div>R 换弹清孔 · V 切换模拟 DPI · [ ] 微调</div>
              <div>PSA 盲测：Q 切换 A/B · Z 选低 · X 选高</div>
              <div>E 采纳建议 · M 静音 · Esc 释放鼠标</div>
            </details>
          </div>
        </div>

        <div class="arena-review">
          <div class="card" id="arenaScatterCard">
            <div class="card-title-row" style="margin-bottom:8px">
              <h2 class="card-title">2D 弹道对比复盘</h2>
              <span class="mono badge badge-cyan" id="arenaSprayScoreBadge">评分 --</span>
            </div>
            <canvas id="arenaScatterCanvas" width="260" height="190" class="scatter-canvas"></canvas>
            <div class="card-hint" id="arenaScatterMeta">灰虚线为原始弹道，彩点为本轮偏移</div>
          </div>

          <div class="card" id="arenaDiagCard">
            <div class="card-title-row" style="margin-bottom:6px">
              <h2 class="card-title" id="arenaDiagTitle">智能压枪定敏推荐</h2>
              <span class="badge badge-amber" id="arenaDiagBadge">第 1 / 3 轮</span>
            </div>
            <div class="comp-bar-wrap" id="arenaCompletion">
              <div class="comp-bar-head">
                <span>纵向压枪完成度</span>
                <span class="mono" id="arenaCompPctText">--</span>
              </div>
              <div class="comp-bar-track">
                <div class="comp-bar-mid"></div>
                <div class="comp-bar-fill" id="arenaCompBarFill" style="width:0%"></div>
              </div>
              <div class="comp-bar-ticks">
                <span>偏慢/压不住</span>
                <span>100% 黄金</span>
                <span>偏快/压过头</span>
              </div>
            </div>
            <div class="notice" id="arenaDiagBody" role="status"></div>
            <div id="arenaCalRoundsList" class="cal-rounds-list"></div>
            <div class="stack" style="gap:6px;margin-top:10px">
              <button class="btn btn-emerald hidden" id="arenaApplyDiagBtn" style="width:100%">一键应用建议灵敏度 (E)</button>
              <div class="row-inline hidden" id="arenaCalFinalActions">
                <button class="btn btn-xs btn-amber" id="arenaSaveCalProfileBtn" style="flex:1">保存至手感库</button>
                <button class="btn btn-xs btn-ghost" id="arenaRestartCalBtn" style="flex:1">重测 3 轮</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  _initThree() {
    const canvas = document.getElementById("arenaCanvas");
    const stage = document.getElementById("arenaStage");
    const w = Math.max(320, stage.clientWidth || 860);
    const h = Math.max(240, stage.clientHeight || 520);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CS2_VFOV_HIP, w / h, 0.05, 100);
    this.camera.rotation.order = "YXZ";
    this.camera.layers.enable(1);
    this.camera.position.set(0, EYE_HEIGHT, 0);
    this.scene.add(this.camera);
    this.previewCamera = new THREE.PerspectiveCamera(36, w / h, 0.05, 100);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    canvas.addEventListener("webglcontextrestored", () => { this.previewDirty = true; });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.rangeEnv = buildRangeScene(this.scene);
    this.effects = new ShotEffects(this.scene, this.rangeEnv);

    Object.assign(this, buildViewScene(this.camera));

    for (const wid of WEAPON_ORDER) {
      const m = createWeaponViewModel(wid);
      m.root.visible = wid === this.weaponId;
      this.weaponModels[wid] = m;
      this.weaponGroup.add(m.root);
    }

    // 预建 3 个 3D 战术人形靶
    for (let i = 0; i < 3; i++) {
      const t = createHumanTarget(i, 100, this.rangeEnv.contactShadow);
      this.targets.push(t);
      this.scene.add(t.group);
    }

    this.resizeObserver = new ResizeObserver(() => this._resize());
    this.resizeObserver.observe(stage);
  }

  _resize() {
    if (!this.renderer || !this.camera) return;
    const stage = document.getElementById("arenaStage");
    if (!stage) return;
    const w = Math.max(320, stage.clientWidth || 860);
    const h = Math.max(240, stage.clientHeight || 520);
    const aspect = this.aspectSim === "4:3" ? 4 / 3 : this.aspectSim === "16:10" ? 16 / 10 : w / h;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = w / h;
    this.viewCamera.updateProjectionMatrix();
    this.previewCamera.aspect = aspect;
    this.previewCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.previewDirty = true;
  }

  _bindUIEvents() {
    document.getElementById("arenaEnterBtn").addEventListener("click", () => this.requestLock());
    document.getElementById("arenaTargetBtn").addEventListener("click", () => {
      this._previewHuman(!this.previewTarget);
    });
    document.getElementById("arenaCanvas").addEventListener("click", () => {
      if (!this.isLocked) this.requestLock();
    });

    document.getElementById("arenaModeSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mode]");
      if (!btn) return;
      this._applyMode(btn.dataset.mode, true);
    });

    document.getElementById("arenaWeaponSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-w]");
      if (!btn) return;
      this.switchWeapon(btn.dataset.w);
    });

    document.getElementById("arenaDistSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-d]");
      if (!btn) return;
      this.wallDist = Number(btn.dataset.d);
      this._previewHuman(false);
      this.rangeEnv.sprayWallGroup.position.z = -this.wallDist;
      this.rangeEnv.sprayWallGroup.updateMatrixWorld(true);
      if (this.mode === "spray") this.targets[0].reset(3.2, -this.wallDist + 0.5, 100);
      this._clearBulletHoles();
      document.querySelectorAll("#arenaDistSeg .seg-btn").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.d) === this.wallDist);
      });
    });

    document.getElementById("arenaTheaterBtn").addEventListener("click", () => this.toggleTheater());
    document.getElementById("arenaClearBtn").addEventListener("click", () => this._resetStats());
    document.getElementById("arenaInspectBtn").addEventListener("click", () => this._inspectWeapon());
    document.getElementById("arenaMuteBtn").addEventListener("click", () => this.toggleMute());
    document.getElementById("arenaFullscreenBtn").addEventListener("click", () => this._toggleFullscreen());

    document.getElementById("arenaGuideBtn").addEventListener("click", () => this.toggleGuide());
    document.getElementById("arenaFollowBtn").addEventListener("click", () => this.toggleFollowRecoil());

    document.getElementById("arenaAspectSim").addEventListener("change", (e) => {
      this.aspectSim = e.target.value;
      this._resize();
      window.SensAPI.toast(
        this.aspectSim === "auto" ? "已恢复原生画面比例" : `已启用 ${this.aspectSim} 拉伸视野模拟`,
        "ok"
      );
    });

    document.querySelectorAll("[data-ch-color]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.crosshairCfg.color = btn.dataset.chColor;
        document.querySelectorAll("[data-ch-color]").forEach((b) => b.classList.toggle("active", b === btn));
        this._saveAndApplyCrosshair();
      });
    });
    for (const [id, key, valId] of [
      ["chSize", "size", "chSizeVal"],
      ["chGap", "gap", "chGapVal"],
      ["chThick", "thickness", "chThickVal"],
    ]) {
      document.getElementById(id).addEventListener("input", (e) => {
        this.crosshairCfg[key] = Number(e.target.value);
        document.getElementById(valId).textContent = e.target.value;
        this._saveAndApplyCrosshair();
      });
    }
    document.getElementById("chDot").addEventListener("change", (e) => {
      this.crosshairCfg.dot = e.target.checked;
      this._saveAndApplyCrosshair();
    });
    document.getElementById("chDyn").addEventListener("change", (e) => {
      this.crosshairCfg.dynamic = e.target.checked;
      this._saveAndApplyCrosshair();
    });
    document.getElementById("chCopyCmdBtn").addEventListener("click", () => {
      const c = this.crosshairCfg;
      const r = parseInt(c.color.slice(1, 3), 16);
      const g = parseInt(c.color.slice(3, 5), 16);
      const b = parseInt(c.color.slice(5, 7), 16);
      const cmd = `cl_crosshairsize ${(c.size * 0.45).toFixed(1)}; cl_crosshairgap ${c.gap - 4}; cl_crosshairthickness ${(c.thickness * 0.5).toFixed(1)}; cl_crosshairdot ${c.dot ? 1 : 0}; cl_crosshaircolor 5; cl_crosshaircolor_r ${r}; cl_crosshaircolor_g ${g}; cl_crosshaircolor_b ${b}`;
      window.SensAPI.copyText(cmd, " CS2 准星命令");
    });

    document.getElementById("arenaPsaToggleBtn").addEventListener("click", () => this._togglePsaSide());
    document.getElementById("arenaPsaPickLowBtn").addEventListener("click", () => this._choosePsaSide("low"));
    document.getElementById("arenaPsaPickHighBtn").addEventListener("click", () => this._choosePsaSide("high"));
    document.getElementById("arenaPsaExitBtn").addEventListener("click", () => this.exitPsaTrial());

    const pushParam = (changes) => {
      this.syncParams(changes);
      window.CS2Studio?.applySettings(changes);
    };

    const inputs = {
      arenaHwDpiInput: "hardware_dpi", arenaDpiInput: "dpi", arenaSensInput: "sensitivity",
      arenaZoomInput: "zoom_ratio", arenaMyawInput: "m_yaw",
    };
    for (const [id, key] of Object.entries(inputs)) {
      const input = document.getElementById(id);
      input.addEventListener("blur", () => {
        if (!(input.valueAsNumber > 0)) input.value = this.params[key];
      });
    }

    document.getElementById("arenaHwDpiInput").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      if (v > 0) this.setHardwareDpi(v);
    });
    document.getElementById("arenaDpiInput").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      if (v > 0) pushParam({ dpi: v });
    });
    document.getElementById("arenaSimDpiQuick").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sdpi]");
      if (!btn) return;
      this._setSimDpi(parseFloat(btn.dataset.sdpi), true);
    });
    document.getElementById("arenaMatchCmBtn").addEventListener("click", () => {
      // 等速换算：保持当前物理 cm/360° 不变，把 sensitivity 折算到硬件基准 DPI
      const eqSens = Number((this.params.sensitivity * (this.params.dpi / this.params.hardware_dpi)).toFixed(4));
      if (eqSens <= 0) return window.SensAPI.toast("等效灵敏度过小，请核对 DPI", "err");
      pushParam({ dpi: this.params.hardware_dpi, sensitivity: eqSens });
      window.SensAPI.toast(`已等速换算至 ${this.params.hardware_dpi} DPI × ${eqSens.toFixed(4)}`, "ok");
    });
    document.getElementById("arenaSensInput").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      if (v > 0) pushParam({ sensitivity: v });
    });
    document.getElementById("arenaZoomInput").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      if (v > 0) pushParam({ zoom_ratio: v, zoom_mode: "custom" });
    });
    document.getElementById("arenaMyawInput").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      if (v > 0) pushParam({ m_yaw: v });
    });

    document.querySelectorAll("[data-anudge]").forEach((btn) => {
      btn.addEventListener("click", () => this._nudgeSens(parseFloat(btn.dataset.anudge)));
    });

    document.getElementById("arenaZoom081Btn").addEventListener("click", () => {
      pushParam({ zoom_ratio: 0.818933, zoom_mode: "mdh_0" });
      window.SensAPI.toast("已设为 0% MDH 系数 0.818933", "ok");
    });
    document.getElementById("arenaZoom10Btn").addEventListener("click", () => {
      pushParam({ zoom_ratio: 1, zoom_mode: "classic_1" });
      window.SensAPI.toast("已设为经典 1.0 系数", "ok");
    });
    document.getElementById("arenaCopyCmdBtn").addEventListener("click", () => {
      const cmd = `sensitivity ${this.params.sensitivity}; zoom_sensitivity_ratio ${this.params.zoom_ratio}; m_yaw ${this.params.m_yaw}`;
      window.SensAPI.copyText(cmd, `模拟档 (${this.params.dpi} DPI) CS2 命令`);
    });
    document.getElementById("arenaCopyHwEqCmdBtn").addEventListener("click", () => {
      const eqSens = Number((this.params.sensitivity * (this.params.dpi / this.params.hardware_dpi)).toFixed(4));
      if (eqSens <= 0) return window.SensAPI.toast("等效灵敏度过小，请核对 DPI", "err");
      const cmd = `sensitivity ${eqSens}; zoom_sensitivity_ratio ${this.params.zoom_ratio}; m_yaw ${this.params.m_yaw}`;
      window.SensAPI.copyText(cmd, `免改驱动等效 (${this.params.hardware_dpi} DPI) CS2 命令`);
    });

    document.getElementById("arenaApplyDiagBtn").addEventListener("click", () => {
      this._acceptRecommendedSens();
    });

    document.getElementById("arenaSaveCalProfileBtn").addEventListener("click", () => {
      this._saveCalibratedProfile();
    });

    document.getElementById("arenaRestartCalBtn").addEventListener("click", () => {
      this._resetCalibration();
    });
  }

  _bindInputEvents() {
    document.addEventListener("pointerlockchange", () => {
      const canvas = document.getElementById("arenaCanvas");
      this.isLocked = document.pointerLockElement === canvas;
      this.previewDirty = true;
      const overlay = document.getElementById("arenaLockOverlay");
      if (overlay) overlay.classList.toggle("hidden", this.isLocked);
      if (!this.isLocked) {
        this.firing = false;
        this.moveKeys = { forward: false, back: false, left: false, right: false };
        this._finalizeBurstIfReady();
      }
    });

    document.addEventListener("mousemove", (e) => {
      if (!this.isLocked || !this.isActiveView) return;
      const scopeFov43 = this._currentScopeFov43();
      const { dYawDeg, dPitchDeg } = computeSimulatedMouseDeltaDeg({
        movementX: e.movementX,
        movementY: e.movementY,
        hardwareDpi: this.params.hardware_dpi,
        simDpi: this.params.dpi,
        sensitivity: this.params.sensitivity,
        mYaw: this.params.m_yaw,
        scopeFov43,
        zoomRatio: this.params.zoom_ratio,
        accum: this.dpiAccum,
      });
      this.camYawDeg -= dYawDeg;
      this.camPitchDeg = Math.max(-85, Math.min(85, this.camPitchDeg - dPitchDeg));
      const now = performance.now();
      this.aimTrail.push({ ts: now, yawDeg: this.camYawDeg, pitchDeg: this.camPitchDeg });
      while (this.aimTrail.length > 0 && now - this.aimTrail[0].ts > 500) this.aimTrail.shift();
      this._trackFlickOvershoot(dYawDeg);
    });

    document.addEventListener("mousedown", (e) => {
      if (!this.isLocked || !this.isActiveView) return;
      this.audio.unlock();
      if (e.button === 0) {
        this.firing = true;
        this._tryFire();
      } else if (e.button === 2) {
        this._cycleScope();
      }
    });

    document.addEventListener("mouseup", (e) => {
      if (e.button === 0 && this.firing) {
        this.firing = false;
        this._finalizeBurstIfReady();
      }
    });

    document.addEventListener("contextmenu", (e) => {
      if (this.isLocked) e.preventDefault();
    });

    document.addEventListener("keydown", (e) => {
      if (!this.isActiveView) return;
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;

      if (e.code === "KeyW") this.moveKeys.forward = true;
      else if (e.code === "KeyS") this.moveKeys.back = true;
      else if (e.code === "KeyA") this.moveKeys.left = true;
      else if (e.code === "KeyD") this.moveKeys.right = true;
      else if (e.code === "Digit1") this.switchWeapon("ak47");
      else if (e.code === "Digit2") this.switchWeapon("m4a4");
      else if (e.code === "Digit3") this.switchWeapon("m4a1s");
      else if (e.code === "Digit4") this.switchWeapon("awp");
      else if (e.code === "Digit5") this.switchWeapon("usps");
      else if (e.code === "Digit6") this.switchWeapon("deagle");
      else if (e.code === "KeyQ" && this.psaTrial && !e.repeat) this._togglePsaSide();
      else if (e.code === "KeyZ" && this.psaTrial && !e.repeat) this._choosePsaSide("low");
      else if (e.code === "KeyX" && this.psaTrial && !e.repeat) this._choosePsaSide("high");
      else if (e.code === "KeyI" && !e.repeat) this._inspectWeapon();
      else if (e.code === "Escape" && this.previewTarget) this._previewHuman(false);
      else if (e.code === "KeyR") { this._finalizeBurstIfReady(); this._reload(); this._clearBulletHoles(); }
      else if (e.code === "KeyE") this._acceptRecommendedSens();
      else if (e.code === "KeyV") this._cycleSimDpi();
      else if (e.code === "KeyG") this.toggleGuide();
      else if (e.code === "KeyF") this.toggleFollowRecoil();
      else if (e.code === "KeyM") this.toggleMute();
      else if (e.code === "BracketLeft") this._nudgeSens(e.shiftKey ? -0.01 : -0.05);
      else if (e.code === "BracketRight") this._nudgeSens(e.shiftKey ? 0.01 : 0.05);
    });

    document.addEventListener("keyup", (e) => {
      if (e.code === "KeyW") this.moveKeys.forward = false;
      else if (e.code === "KeyS") this.moveKeys.back = false;
      else if (e.code === "KeyA") this.moveKeys.left = false;
      else if (e.code === "KeyD") this.moveKeys.right = false;
    });
  }

  async requestLock() {
    const canvas = document.getElementById("arenaCanvas");
    if (!canvas) return;
    this._previewHuman(false);
    this.inspectStartTs = null;
    this.audio.unlock();
    try {
      await canvas.requestPointerLock({ unadjustedMovement: true });
    } catch (err) {
      if (err.name === "NotSupportedError") {
        try {
          await canvas.requestPointerLock();
          return;
        } catch (_) {}
      }
      window.SensAPI.toast("无法锁定鼠标，请点击画面重试或检查浏览器权限", "err");
    }
  }

  _toggleFullscreen() {
    const stage = document.getElementById("arenaStage");
    if (!stage) return;
    if (!document.fullscreenElement) {
      stage.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  _currentScopeFov43() {
    const w = WEAPONS[this.weaponId];
    if (!w.hasScope || this.scopeLevel === 0) return 90.0;
    return w.scopeLevels[this.scopeLevel - 1] || 90.0;
  }

  _cycleScope() {
    const w = WEAPONS[this.weaponId];
    if (!w.hasScope) return;
    this.inspectStartTs = null;
    this.scopeLevel = (this.scopeLevel + 1) % 3;
    this.audio.playScope();
    this._applyCameraFov();
  }

  _applyCameraFov() {
    if (!this.camera) return;
    this.previewDirty = true;
    const isScoped = this.scopeLevel > 0 && WEAPONS[this.weaponId].hasScope;
    this.camera.fov = this.scopeLevel === 1 ? CS2_VFOV_AWP_1X : this.scopeLevel === 2 ? CS2_VFOV_AWP_2X : CS2_VFOV_HIP;
    this.camera.updateProjectionMatrix();

    document.getElementById("awpScopeOverlay").classList.toggle("hidden", !isScoped);
    document.getElementById("arenaCrosshair").classList.toggle("hidden", isScoped);
    if (this.weaponGroup) this.weaponGroup.visible = !isScoped;
  }

  switchWeapon(wid) {
    if (!WEAPONS[wid]) return;
    this._previewHuman(false);
    if (this.mode === "calibrate" && wid === "awp") {
      this._applyMode("awp_flick");
      return;
    }
    const changed = wid !== this.weaponId;
    this.inspectStartTs = null;
    this.weaponRecoilZ = this.weaponRecoilPitch = this.flashTimer = 0;
    clearTimeout(this.autoReloadTimer);
    this.weaponId = wid;
    this.scopeLevel = 0;
    this.reloading = false;
    this.firing = false;
    this.sprayIndex = 0;
    this.currentBurstSamples = [];
    this.hasBurstAnchor = false;
    this.ammo = WEAPONS[wid].magSize;
    if (changed) this._resetStats();
    this._applyCameraFov();

    for (const k of WEAPON_ORDER) {
      if (this.weaponModels[k]) this.weaponModels[k].root.visible = k === wid;
    }
    document.querySelectorAll("#arenaWeaponSeg .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.w === wid);
    });
    this._updateHud();
  }

  _applyMode(mode, notify = true) {
    this._previewHuman(false);
    document.getElementById("arenaTargetBtn").classList.toggle("hidden", mode === "calibrate");
    this.inspectStartTs = null;
    this.modeRevision++;
    clearTimeout(this.autoReloadTimer);
    this.mode = mode;
    const [title, tip, action] = {
      calibrate: ["三轮压枪定敏", "下拉扫射 8～15 发，松开后按 E 采纳建议。", "开始定敏"],
      spray: ["自由压枪墙", "选择靶距，按 G 查看压枪引导，按 R 换弹清孔。", "开始压枪"],
      flick: ["人形靶拉枪", "在靶间转移准星，击倒 3 个靶后查看科学轨迹诊断。", "开始拉枪"],
      tracking: ["移动跟枪", "持续追踪移动目标，可按 A/D 配合急停练习。", "开始跟枪"],
      awp_flick: ["AWP 开镜甩狙", "用右键切换倍率，瞄准目标后按左键射击。", "开始甩狙"],
      challenge: ["60 秒限时挑战", "60 秒内尽可能多地精准爆头，成绩自动记入排行榜。", "开始 60 秒挑战"],
    }[mode];
    document.getElementById("arenaLockTitle").textContent = title;
    document.getElementById("arenaLockTip").textContent = tip;
    document.getElementById("arenaEnterBtn").textContent = action;
    document.getElementById("arenaDiagTitle").textContent = title + " · 训练反馈";
    const wallMode = mode === "spray" || mode === "calibrate";
    document.getElementById("arenaScatterCard").classList.toggle("hidden", !wallMode);
    document.getElementById("arenaCompletion").classList.toggle("hidden", !wallMode);
    document.querySelectorAll("#arenaModeSeg .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === mode);
    });

    this.rangeEnv.sprayWallGroup.visible = wallMode;
    document.getElementById("arenaDistSeg").classList.toggle("hidden", !wallMode);
    this.scopeLevel = 0;
    this._applyCameraFov();
    this._resetCalibration();
    this.camYawDeg = 0;
    this.camPitchDeg = 0;
    this.playerMove = { x: 0, z: 0, vx: 0, vz: 0, speed: 0, isAccurateStop: true };
    if (this.camera) this.camera.position.set(0, EYE_HEIGHT, 0);
    this.challengeActive = false;
    this.challengeScore = 0;
    this.challengeFinished = null;
    this.aimTrail = [];
    document.getElementById("hudChallengeTag")?.classList.toggle("hidden", mode !== "challenge");

    if (mode === "calibrate") {
      if (this.weaponId === "awp") this.switchWeapon("ak47");
      this.rangeEnv.sprayWallGroup.position.z = -this.wallDist;
      this.targets[0].group.visible = false;
      this.targets[1].group.visible = false;
      this.targets[2].group.visible = false;
      this.targets[0].alive = false;
      this.targets[1].alive = false;
      this.targets[2].alive = false;
      if (this.showGuide) this.toggleGuide();
    } else if (mode === "spray") {
      this.rangeEnv.sprayWallGroup.position.z = -this.wallDist;
      this.targets[0].reset(3.2, -this.wallDist + 0.5, 100);
      this.targets[1].group.visible = false;
      this.targets[2].group.visible = false;
      this.targets[1].alive = false;
      this.targets[2].alive = false;
    } else if (mode === "flick" || mode === "challenge") {
      this._spawnFlickTargets();
    } else if (mode === "tracking") {
      this.targets[0].reset(0, -16, 400);
      this.targets[0].strafeSpeed = 4.2;
      this.targets[1].group.visible = false;
      this.targets[2].group.visible = false;
      this.targets[1].alive = false;
      this.targets[2].alive = false;
    } else if (mode === "awp_flick") {
      this.switchWeapon("awp");
      this._spawnAwpTargets();
    }

    this.rangeEnv.sprayWallGroup.updateMatrixWorld(true);
    if (notify) window.SensAPI.toast(`已切换至：${document.querySelector(`#arenaModeSeg [data-mode="${mode}"]`)?.textContent || mode}`, "ok");
    this._updateHud();
  }

  _spawnFlickTargets() {
    const xs = [-4.2, 0.0, 4.2];
    for (let i = 0; i < 3; i++) {
      this.targets[i].reset(xs[i] + (Math.random() - 0.5) * 1.4, -(13 + Math.random() * 8), 100);
    }
    this._pickNearestFlickTarget();
  }

  _spawnAwpTargets() {
    const xs = [-5.5, 0.5, 5.2];
    for (let i = 0; i < 3; i++) {
      this.targets[i].reset(xs[i] + (Math.random() - 0.5) * 1.5, -(22 + Math.random() * 11), 100);
    }
    this._pickNearestFlickTarget();
  }

  _respawnSingleTarget(t) {
    const minZ = this.mode === "awp_flick" ? 21 : 12;
    const maxZ = this.mode === "awp_flick" ? 34 : 23;
    let x = (Math.random() - 0.5) * (this.mode === "awp_flick" ? 13 : 9.6);
    // 尽量避免与已有存活目标重叠
    for (let tries = 0; tries < 8; tries++) {
      const overlap = this.targets.some((o) => o !== t && o.alive && Math.abs(o.group.position.x - x) < 1.8);
      if (!overlap) break;
      x = (Math.random() - 0.5) * (this.mode === "awp_flick" ? 13 : 9.6);
    }
    const z = -(minZ + Math.random() * (maxZ - minZ));
    const maxHp = this.mode === "tracking" ? 400 : 100;
    t.reset(x, z, maxHp);
    this._pickNearestFlickTarget();
  }

  _pickNearestFlickTarget() {
    this.activeFlickTargetId = null;
    this.yawPeakPassedTarget = false;
    this.lastYawSign = 0;
    const alive = this.targets.filter((t) => t.alive);
    if (alive.length > 0) this.activeFlickTargetId = alive[0].id;
  }

  _trackFlickOvershoot(dYawDeg) {
    if (this.mode !== "flick" && this.mode !== "awp_flick") return;
    if (Math.abs(dYawDeg) < 0.02) return;
    const target = this.targets.find((t) => t.id === this.activeFlickTargetId && t.alive);
    if (!target) return;

    const targetYawDeg = Math.atan2(-target.group.position.x, -target.group.position.z) * RAD2DEG;
    const err = this.camYawDeg - targetYawDeg;
    const sign = err >= 0 ? 1 : -1;
    if (this.lastYawSign !== 0 && sign !== this.lastYawSign && Math.abs(err) < 8) {
      this.yawPeakPassedTarget = true;
    }
    this.lastYawSign = sign;
  }

  _reload() {
    this._previewHuman(false);
    const w = WEAPONS[this.weaponId];
    if (this.reloading) return;
    this.reloading = true;
    this.inspectStartTs = null;
    this.firing = false;
    this.scopeLevel = 0;
    this._applyCameraFov();
    this.reloadEndTs = performance.now() + w.reloadMs;
    this.sprayIndex = 0;
    this.audio.playReload();
    this._updateHud();
  }

  _nudgeSens(delta) {
    const next = Math.max(0.05, Math.min(20, Number((this.params.sensitivity + delta).toFixed(4))));
    this.syncParams({ sensitivity: next });
    this._showSensToast(`sensitivity ${next.toFixed(4)} (${delta > 0 ? "+" : ""}${delta})`);
    if (window.CS2Studio && window.CS2Studio.applySettings) {
      window.CS2Studio.applySettings({ sensitivity: next });
    }
  }

  _showSensToast(text, durationSec = 1.8) {
    const el = document.getElementById("arenaSensToast");
    if (!el) return;
    el.textContent = text;
    el.classList.remove("hidden");
    this.sensBannerTimer = durationSec;
  }

  toggleGuide() {
    this.showGuide = !this.showGuide;
    const btn = document.getElementById("arenaGuideBtn");
    btn.className = `btn btn-sm ${this.showGuide ? "btn-cyan" : "btn-ghost"}`;
    btn.textContent = `${this.showGuide ? "✓ " : ""}压枪引导圈 (G)`;
  }

  toggleFollowRecoil() {
    this.followRecoil = !this.followRecoil;
    const btn = document.getElementById("arenaFollowBtn");
    btn.className = `btn btn-sm ${this.followRecoil ? "btn-amber" : "btn-ghost"}`;
    btn.textContent = `${this.followRecoil ? "✓ " : ""}准星随弹道 (F)`;
  }

  toggleMute() {
    this.muted = !this.muted;
    this.audio.setMuted(this.muted);
    document.getElementById("arenaMuteBtn").textContent = this.muted ? "🔇 已静音" : "🔊 音效开";
  }

  _resetCalibration() {
    clearTimeout(this.autoReloadTimer);
    this.ammo = WEAPONS[this.weaponId].magSize;
    this.reloading = false;
    this._resetStats();
  }

  _resetStats() {
    this._clearBulletHoles();
    this.spraySamples = [];
    this.currentBurstSamples = [];
    this.lastBurstSamples = [];
    this.lastSprayReport = null;
    this.pendingRecSens = null;
    this.calRounds = [];
    this.calSummary = null;
    this.flickStats = {
      kills: 0,
      overshoots: 0,
      undershoots: 0,
      onTarget: 0,
      micro: 0,
      headshots: 0,
      totalHits: 0,
      totalShots: 0,
      ttkSamples: [],
    };
    this.aimTrail = [];
    this.stopShotsTotal = 0;
    this.stopShotsAccurate = 0;
    this.challengeActive = false;
    this.challengeScore = 0;
    this.challengeFinished = null;
    this.lastKillTs = 0;
    this.lastYawSign = 0;
    this.yawPeakPassedTarget = false;
    this.hasBurstAnchor = false;
    this.firing = false;
    this.sprayIndex = 0;
    this.recoilYawDeg = 0;
    this.recoilPitchDeg = 0;
    this.viewKickPitch = this.viewKickYaw = 0;
    this.weaponRecoilZ = this.weaponRecoilPitch = this.flashTimer = 0;
    this.sensBannerTimer = 0;
    document.getElementById("arenaSensToast")?.classList.add("hidden");
    this._drawScatterCanvas();
    this._updateDiagnosisUI();
    this._updateHud();
  }

  _acceptRecommendedSens() {
    const targetSens = this.pendingRecSens;
    if (!targetSens || targetSens <= 0 || this.firing) return;
    clearTimeout(this.autoReloadTimer);
    const prev = this.params.sensitivity;
    this.params.sensitivity = Number(targetSens.toFixed(4));
    const sensEl = document.getElementById("arenaSensInput");
    if (sensEl) sensEl.value = this.params.sensitivity;
    this._updateHud();
    if (window.CS2Studio && window.CS2Studio.applySettings) {
      window.CS2Studio.applySettings({
        dpi: this.params.dpi,
        sensitivity: this.params.sensitivity,
        zoom_ratio: this.params.zoom_ratio,
        m_yaw: this.params.m_yaw,
      });
    }
    this.pendingRecSens = null;
    this.lastSprayReport = null;
    this.spraySamples = [];
    if (this.mode !== "calibrate") this._resetStats();
    // 清孔并满弹，方便立刻测试下一轮手感
    this._clearBulletHoles();
    this.ammo = WEAPONS[this.weaponId].magSize;
    this.reloading = false;
    this.sprayIndex = 0;
    this.hasBurstAnchor = false;
    this.currentBurstSamples = [];
    this._updateDiagnosisUI();
    this._updateHud();
    this._showSensToast(`已采纳 ${prev.toFixed(4)} → ${this.params.sensitivity.toFixed(4)}，请继续扫射验证`, 2.6);
    window.SensAPI.toast(`已应用并同步至 CS2 工作台: ${this.params.sensitivity.toFixed(4)}`, "ok");
  }

  async _saveCalibratedProfile() {
    const studio = window.CS2Studio?.getState();
    const sens = this.calSummary ? this.calSummary.finalSens : this.params.sensitivity;
    const cm360 = Number((914.4 / (this.params.dpi * sens * this.params.m_yaw)).toFixed(2));
    const edpi = Number((this.params.dpi * sens).toFixed(1));
    try {
      await window.SensAPI.post("/api/profiles", {
        name: `3D压枪定敏 ${WEAPONS[this.weaponId].name} (${this.params.dpi}×${sens.toFixed(3)})`,
        game_id: "cs2",
        dpi: this.params.dpi,
        sensitivity: sens,
        zoom_ratio: this.params.zoom_ratio,
        zoom_mode: studio?.zoom_mode || "custom",
        m_yaw: this.params.m_yaw,
        res_w: studio?.res_w,
        res_h: studio?.res_h,
        aspect_mode: studio?.aspect_mode,
        cm_360: cm360,
        edpi,
        note: `由 SensCore 3D 靶场压枪回归实测生成 (${this.calRounds.length} 轮)`,
      });
      window.SensAPI.toast(`已保存 ${sens.toFixed(4)} 并设为下次启动的默认档位`, "ok");
      if (window.ProfilesView) window.ProfilesView.reload();
    } catch (err) {
      window.SensAPI.toast(err.message, "err");
    }
  }

  _finalizeBurstIfReady() {
    const batch = this.currentBurstSamples;
    this.currentBurstSamples = [];
    this.hasBurstAnchor = false;
    // 定敏和压枪墙按一次按住左键划分一组样本，快速再次开火也从第 1 发建立锚点。
    if (this.mode === "calibrate" || this.mode === "spray") this.sprayIndex = 0;
    if (WEAPONS[this.weaponId].hasScope || batch.length < 6 || this.calSummary) return;
    this.lastBurstSamples = batch;

    const report = analyzeSprayBurst({
      samples: batch,
      weaponId: this.weaponId,
      currentSens: this.params.sensitivity,
      dpi: this.params.dpi,
      mYaw: this.params.m_yaw,
    });
    this.lastSprayReport = report;

    if (report.ready) {
      if (report.direction === "higher" || report.direction === "lower") {
        this.pendingRecSens = report.recommendedSens;
        this._showSensToast(
          `完成度 ${report.verticalCompletionPct}% · 建议 ${report.recommendedSens.toFixed(4)} (${report.deltaPct > 0 ? "+" : ""}${report.deltaPct}%) · 按 [E] 采纳`,
          4.2
        );
      } else if (report.direction === "keep") {
        this.pendingRecSens = null;
        this._showSensToast(
          `🎯 控枪极稳！完成度 ${report.verticalCompletionPct}% · 评分 ${report.sprayScore}`,
          3.2
        );
      } else {
        this.pendingRecSens = null;
        this._showSensToast("未检测到明显下拉压枪，请下拉控枪再试", 2.8);
      }

      // 定敏模式下记录每一轮并判断是否完成 3 轮
      if (this.mode === "calibrate" && report.direction !== "no_control") {
        this.calRounds.push(report);
        if (this.calRounds.length >= this.calTargetRounds) {
          this.calSummary = summarizeCalibrationRounds(this.calRounds);
          if (this.calSummary) {
            this.pendingRecSens = this.calSummary.finalSens;
            this._showSensToast(
              `🏆 3 轮完成！黄金灵敏度 ${this.calSummary.finalSens.toFixed(4)} · 按 [E] 应用`,
              5.0
            );
          }
        }
      }
    }

    this._drawScatterCanvas();
    this._updateDiagnosisUI();
  }

  _clearBulletHoles() {
    this.effects?.clear();
    this.previewDirty = true;
  }

  _tryFire() {
    if (this.reloading) return;
    const w = WEAPONS[this.weaponId];
    const now = performance.now();
    if (now - this.lastShotTs < w.fireIntervalMs) return;
    if (this.ammo <= 0) {
      this._reload();
      return;
    }

    this.lastShotTs = now;
    if (this.mode === "challenge" && !this.challengeActive && !this.challengeFinished) {
      this.challengeActive = true;
      this.challengeEndTs = now + 60000;
      this.lastKillTs = now;
    }
    if (this.inspectStartTs !== null) {
      this.inspectStartTs = null;
      this._poseWeapon(now);
    }
    this.ammo -= 1;
    this.flickStats.totalShots += 1;

    if (this.lastMovingTs > 0 && now - this.lastMovingTs < 450) {
      this.stopShotsTotal += 1;
      if (this.playerMove.isAccurateStop) this.stopShotsAccurate += 1;
    }

    // 起枪第 1 发记录基准锚点
    const shotIdx = this.sprayIndex;
    if (shotIdx === 0) {
      this.burstStartYaw = this.camYawDeg;
      this.burstStartPitch = this.camPitchDeg;
      this.hasBurstAnchor = true;
      this.currentBurstSamples = [];
    }

    // 弹道偏移
    const rec = getRecoilOffsetAtShot(this.weaponId, shotIdx);
    this.recoilYawDeg = rec.yawDeg;
    this.recoilPitchDeg = rec.pitchDeg;
    this.sprayIndex = Math.min(w.pattern.length - 1, this.sprayIndex + 1);

    // 只要不是单发狙且 shotIdx >= 1，无论命中靶墙还是人形靶均记录压枪物理样本
    if (!w.hasScope && (this.mode === "calibrate" || this.mode === "spray") && this.hasBurstAnchor && shotIdx >= 1) {
      const reqPitchDeg = -rec.pitchDeg;
      const reqYawDeg = rec.yawDeg;
      const userPitchDeg = this.camPitchDeg - this.burstStartPitch;
      const userYawDeg = this.camYawDeg - this.burstStartYaw;
      const errPitchDeg = this.camPitchDeg + rec.pitchDeg - this.burstStartPitch;
      const errYawDeg = this.burstStartYaw - (this.camYawDeg - rec.yawDeg);
      const sample = { shotIdx, reqPitchDeg, reqYawDeg, userPitchDeg, userYawDeg, errYawDeg, errPitchDeg };
      this.currentBurstSamples.push(sample);
      this.spraySamples.push(sample);
      if (this.spraySamples.length > 60) this.spraySamples.shift();
      this._drawScatterCanvas();
    }

    // 武器回弹与镜头震动
    this.weaponRecoilZ = w.id === "awp" ? 0.14 : 0.065;
    this.weaponRecoilPitch = w.id === "awp" ? 0.18 : 0.06;
    this.viewKickPitch = rec.pitchDeg * w.viewpunchRatio * 0.25 + (w.id === "awp" ? 2.2 : 0.25);
    this.viewKickYaw = rec.yawDeg * w.viewpunchRatio * 0.2;
    this.flashTimer = 0.045;

    this.audio.playShot(this.weaponId);

    const baseSpread = w.hasScope && this.scopeLevel === 0 ? w.hipInaccuracyDeg : w.inaccuracyDeg;
    const movePenalty = this.playerMove.isAccurateStop
      ? 0
      : (w.moveInaccuracyDeg || 2.0) * Math.min(1, this.playerMove.speed / PLAYER_MAX_SPEED);
    const spread = baseSpread + movePenalty;
    if (w.hasScope && this.scopeLevel > 0) {
      this.scopeLevel = 0;
      this._applyCameraFov();
    }

    // 随机基础散布（AWP 未开镜大散布）
    const jitterYaw = (Math.random() - 0.5) * 2 * spread;
    const jitterPitch = (Math.random() - 0.5) * 2 * spread;

    // 计算真实射出方向（相机朝向 + 累计弹道偏移 + 散布）
    const aimEuler = new THREE.Euler(
      (this.camPitchDeg + this.recoilPitchDeg + jitterPitch) * DEG2RAD,
      (this.camYawDeg - this.recoilYawDeg + jitterYaw) * DEG2RAD,
      0,
      "YXZ"
    );
    const shotDir = new THREE.Vector3(0, 0, -1).applyEuler(aimEuler).normalize();
    this.raycaster.set(this.camera.position, shotDir);

    // 收集可击中对象
    const candidates = [];
    for (const t of this.targets) {
      if (t.alive) candidates.push(...t.hitMeshes);
    }
    if (this.rangeEnv.sprayWallGroup.visible) {
      candidates.push(this.rangeEnv.wallMesh);
    }

    const hits = this.raycaster.intersectObjects(candidates, false);
    let endPt = this.camera.position.clone().addScaledVector(shotDir, 45);
    if (hits.length > 0) {
      const hit = hits[0];
      endPt = hit.point.clone();

      if (hit.object.userData && hit.object.userData.isSprayWall) {
        this.effects.mark(hit.point, w.hasScope ? 0.14 : 0.08);
        this.effects.impact(hit.point, hit.face.normal, 0xfbbf24);
        this._updateDiagnosisUI();
      } else if (hit.object.userData && hit.object.userData.hitbox) {
        const { targetId, hitbox } = hit.object.userData;
        const target = this.targets.find((t) => t.id === targetId && t.alive);
        if (target) {
          const isHead = hitbox === "head";
          const dmg = w.damage[hitbox] || 30;
          target.setHp(target.hp - dmg);
          target.flash(hitbox);
          this.flickStats.totalHits += 1;
          if (isHead) this.flickStats.headshots += 1;
          this.audio.playHit(isHead);
          this._triggerHitmarker(isHead);
          this.effects.impact(hit.point, shotDir.clone().negate(), isHead ? 0xf43f5e : 0x38bdf8);
          this._spawnDmgPopup(hit.point, isHead ? `HEAD ${dmg}` : `${dmg}`, isHead);

          if (target.hp <= 0) {
            target.alive = false;
            this.flickStats.kills += 1;
            let flickKind = "on_target";
            if (this.mode === "flick" || this.mode === "awp_flick" || this.mode === "challenge") {
              const dx = target.group.position.x - this.camera.position.x;
              const dz = target.group.position.z - this.camera.position.z;
              const dy = EYE_HEIGHT - this.camera.position.y;
              const targetYaw = Math.atan2(-dx, -dz) * RAD2DEG;
              const targetPitch = Math.atan2(dy, Math.hypot(dx, dz)) * RAD2DEG;
              flickKind = classifyFlickTrajectory(this.aimTrail, targetYaw, targetPitch);
              if (flickKind === "overshoot") this.flickStats.overshoots += 1;
              else if (flickKind === "undershoot") this.flickStats.undershoots += 1;
              else if (flickKind === "on_target") this.flickStats.onTarget += 1;
              else this.flickStats.micro += 1;
              if (this.lastKillTs > 0) {
                const ttk = Math.min(4000, Math.max(80, now - this.lastKillTs));
                this.flickStats.ttkSamples.push(ttk);
              }
              this.lastKillTs = now;
              this.aimTrail = [];
            }
            if (this.mode === "challenge" && this.challengeActive) {
              this.challengeScore += (isHead ? 120 : 100) + (flickKind === "on_target" ? 25 : 0);
            }
            this._updateDiagnosisUI();
            const modeRevision = this.modeRevision;
            const spawnTime = target.spawnTime;
            setTimeout(() => {
              if (this.modeRevision !== modeRevision || target.alive || target.spawnTime !== spawnTime) return;
              this.previewDirty = true;
              if (this.mode === "spray" && target.id === 0) target.reset(3.2, -this.wallDist + 0.5, 100);
              else if (
                this.mode === "flick" ||
                this.mode === "awp_flick" ||
                this.mode === "tracking" ||
                this.mode === "challenge"
              ) this._respawnSingleTarget(target);
            }, this.mode === "tracking" ? 300 : 120);
          }
        }
      }
    }

    this.effects?.trace(endPt);
    if (this.ammo === 0) {
      this._finalizeBurstIfReady();
      this.autoReloadTimer = setTimeout(() => this._reload(), 120);
    }
    this._updateHud();
  }

  _triggerHitmarker(isHead) {
    this.hitmarkerTimer = 0.14;
    this.hitmarkerHead = isHead;
    const el = document.getElementById("arenaHitmarker");
    if (!el) return;
    el.classList.remove("hidden");
    el.classList.toggle("headshot", isHead);
  }

  _spawnDmgPopup(worldPos, text, isHead) {
    const layer = document.getElementById("arenaDmgLayer");
    const stage = document.getElementById("arenaStage");
    if (!layer || !stage || !this.camera) return;
    const proj = worldPos.clone().project(this.camera);
    const x = (proj.x * 0.5 + 0.5) * stage.clientWidth;
    const y = (-proj.y * 0.5 + 0.5) * stage.clientHeight;
    const el = document.createElement("div");
    el.className = `dmg-pop mono ${isHead ? "head" : ""}`;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.textContent = text;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 620);
  }

  _projectOffsetToScreen(yawDegOffset, pitchDegOffset) {
    const stage = document.getElementById("arenaStage");
    if (!stage || !this.camera) return { x: 0, y: 0 };
    const halfH = stage.clientHeight / 2;
    const f = halfH / Math.tan((this.camera.fov * DEG2RAD) / 2);
    const dx = Math.tan(yawDegOffset * DEG2RAD) * f;
    const dy = -Math.tan(pitchDegOffset * DEG2RAD) * f;
    return { x: dx, y: dy };
  }

  _drawScatterCanvas() {
    const canvas = document.getElementById("arenaScatterCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#060a11";
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h * 0.56;
    const scale = 15; // px per degree

    // 同心圆参考
    ctx.strokeStyle = "rgba(148,163,184,0.14)";
    ctx.lineWidth = 1;
    for (const deg of [1, 2, 4]) {
      ctx.beginPath();
      ctx.arc(cx, cy, deg * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.stroke();

    // 灰色虚线：当前武器如果不压枪的原始弹道轨迹
    const weapon = WEAPONS[this.weaponId];
    if (weapon && !weapon.hasScope) {
      ctx.save();
      ctx.strokeStyle = "rgba(148,163,184,0.34)";
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      weapon.pattern.forEach(([yDeg, pDeg], idx) => {
        const px = Math.max(4, Math.min(w - 4, cx + yDeg * scale));
        const py = Math.max(4, Math.min(h - 4, cy - pDeg * scale));
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 中心红点
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // 优先展示最近一轮完整压枪轨迹，否则显示实时当前连射轨迹
    const plotSamples =
      this.currentBurstSamples.length >= 2
        ? this.currentBurstSamples
        : this.lastBurstSamples.length >= 2
        ? this.lastBurstSamples
        : this.spraySamples;

    if (plotSamples.length >= 2) {
      ctx.strokeStyle = "rgba(34,211,238,0.45)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      plotSamples.forEach((s, idx) => {
        const x = Math.max(4, Math.min(w - 4, cx + s.errYawDeg * scale));
        const y = Math.max(4, Math.min(h - 4, cy - s.errPitchDeg * scale));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    for (let i = 0; i < plotSamples.length; i++) {
      const s = plotSamples[i];
      const x = Math.max(4, Math.min(w - 4, cx + s.errYawDeg * scale));
      const y = Math.max(4, Math.min(h - 4, cy - s.errPitchDeg * scale));
      const dist = Math.hypot(s.errYawDeg, s.errPitchDeg);
      ctx.fillStyle = dist < 1.2 ? "#10b981" : dist < 2.5 ? "#f59e0b" : "#f43f5e";
      ctx.beginPath();
      ctx.arc(x, y, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _updateDiagnosisUI() {
    const rep = this.lastSprayReport;
    const flickDiag = diagnoseSensitivity({
      spraySamples: this.mode === "spray" ? this.spraySamples : [],
      flickStats: this.flickStats,
      currentSens: this.params.sensitivity,
    });
    this.lastDiagnosis = flickDiag;

    const scoreBadge = document.getElementById("arenaSprayScoreBadge");
    if (scoreBadge) {
      const sc = rep && rep.ready ? rep.sprayScore : flickDiag.sprayScore;
      scoreBadge.textContent = sc !== null && sc !== undefined ? `评分 ${sc}` : "评分 --";
    }

    // 纵向压枪完成度进度条（0% ~ 180% 映射，100% 居中）
    const pctText = document.getElementById("arenaCompPctText");
    const barFill = document.getElementById("arenaCompBarFill");
    if (pctText && barFill) {
      if (rep && rep.ready) {
        const pct = rep.verticalCompletionPct;
        pctText.textContent = `${pct}%`;
        barFill.style.width = `${Math.min(100, Math.max(4, (pct / 200) * 100))}%`;
        barFill.style.background =
          pct >= 88 && pct <= 112 ? "#10b981" : pct < 88 ? "#22d3ee" : "#f59e0b";
      } else {
        pctText.textContent = "--";
        barFill.style.width = "0%";
      }
    }

    const badge = document.getElementById("arenaDiagBadge");
    const body = document.getElementById("arenaDiagBody");
    const btn = document.getElementById("arenaApplyDiagBtn");
    const listEl = document.getElementById("arenaCalRoundsList");
    const finalActs = document.getElementById("arenaCalFinalActions");
    if (!badge || !body || !btn) return;

    // 渲染 3 轮定敏历史列表
    if (listEl) {
      if (this.calRounds.length === 0) {
        listEl.innerHTML = "";
      } else {
        listEl.innerHTML = this.calRounds
          .map(
            (r, i) => `
          <div class="cal-round-row mono">
            <span>第 ${i + 1} 轮 · ${r.currentSens.toFixed(3)}</span>
            <span>完成 ${r.verticalCompletionPct}% · ${r.sprayScore}分</span>
            <strong style="color:var(--amber)">→ ${r.recommendedSens.toFixed(3)}</strong>
          </div>
        `
          )
          .join("");
      }
    }

    if (finalActs) {
      finalActs.classList.toggle("hidden", !this.calSummary);
    }

    if (this.mode === "challenge" && this.challengeFinished) {
      const f = this.challengeFinished;
      badge.className = "badge badge-emerald";
      badge.textContent = "挑战完成";
      body.className = "notice emerald";
      body.innerHTML = `<strong>本局得分 ${f.score} 分</strong>（击杀 ${f.kills}）<br/>命中率 <span class="mono">${f.accuracy_pct}%</span> · 爆头率 <span class="mono">${f.headshot_pct}%</span> · 一次到位 <span class="mono">${f.on_target_pct}%</span> · 均 TTK <span class="mono">${Math.round(f.avg_ttk_ms)}ms</span><br/>成绩已写入「手感库」排行榜。`;
      btn.textContent = "再战一局 (60s)";
      btn.classList.remove("hidden");
      btn.onclick = () => this._applyMode("challenge", false);
      return;
    } else if (btn.onclick) {
      btn.onclick = null;
    }

    // 优先显示 3 轮完成后的最终黄金总结
    if (this.calSummary) {
      badge.className = "badge badge-emerald";
      badge.textContent = "3 轮已完成";
      body.className = "notice emerald";
      body.innerHTML = `<strong>${window.SensAPI.esc(this.calSummary.verdict)}</strong><br/>最佳一轮评分 ${this.calSummary.bestRound.sprayScore} 分${this.calSummary.improvementScore > 0 ? `（较首轮提升 +${this.calSummary.improvementScore} 分）` : ""}。按 <kbd>E</kbd> 或点下方按钮即可应用并同步 CS2 工作台。`;
      btn.textContent = `应用推荐灵敏度 ${this.calSummary.finalSens.toFixed(4)} (E)`;
      btn.classList.toggle("hidden", this.pendingRecSens === null);
      if (this.pendingRecSens === null) {
        body.textContent = `已应用 ${this.calSummary.finalSens.toFixed(4)} · ${this.calSummary.finalCm360} cm/360°。可继续练习、保存档位或重新测试。`;
      }
      return;
    }

    if (rep && rep.ready) {
      if (rep.direction === "no_control") {
        badge.className = "badge badge-rose";
        badge.textContent = "需要下拉压枪";
        body.className = "notice rose";
        body.textContent = rep.detail;
        btn.classList.add("hidden");
      } else if (rep.direction === "keep") {
        badge.className = "badge badge-emerald";
        badge.textContent = this.mode === "calibrate" ? `第 ${Math.min(this.calRounds.length + 1, this.calTargetRounds)}/3 轮` : "区间舒适";
        body.className = "notice emerald";
        body.innerHTML = `<strong>${window.SensAPI.esc(rep.summary)}</strong><br/>${window.SensAPI.esc(rep.detail)}`;
        btn.classList.add("hidden");
      } else {
        badge.className = "badge badge-cyan";
        badge.textContent = rep.direction === "lower" ? "建议降敏" : "建议升敏";
        body.className = "notice amber";
        body.innerHTML = `<strong>${window.SensAPI.esc(rep.summary)}</strong><br/>${window.SensAPI.esc(rep.detail)}<br/>预估：<span class="mono">eDPI ${Math.round(rep.recommendedEdpi)} / ${rep.recommendedCm360} cm/360°</span>`;
        btn.textContent = `一键应用 ${rep.recommendedSens.toFixed(4)} (E)`;
        btn.classList.remove("hidden");
      }
      return;
    }

    if (flickDiag.ready) {
      badge.className = flickDiag.direction === "keep" ? "badge badge-emerald" : "badge badge-cyan";
      badge.textContent = flickDiag.direction === "keep" ? "拉枪稳定" : flickDiag.direction === "lower" ? "拉枪过冲" : "拉枪欠冲";
      body.className = flickDiag.direction === "keep" ? "notice emerald" : "notice amber";
      const avgTtk =
        this.flickStats.ttkSamples && this.flickStats.ttkSamples.length > 0
          ? Math.round(this.flickStats.ttkSamples.reduce((a, b) => a + b, 0) / this.flickStats.ttkSamples.length)
          : null;
      body.innerHTML = `<strong>${window.SensAPI.esc(flickDiag.summary)}</strong><br/>${window.SensAPI.esc(flickDiag.detail)}${avgTtk ? `<br/>平均击杀耗时 (TTK)：<span class="mono">${avgTtk} ms</span>` : ""}`;
      if (flickDiag.direction === "keep") {
        this.pendingRecSens = null;
        btn.classList.add("hidden");
      } else {
        this.pendingRecSens = flickDiag.suggestedSens;
        btn.textContent = `一键应用 ${flickDiag.suggestedSens.toFixed(4)} (E)`;
        btn.classList.remove("hidden");
      }
      return;
    }

    badge.className = "badge badge-amber";
    badge.textContent = this.mode === "calibrate" ? `第 ${Math.min(this.calRounds.length + 1, this.calTargetRounds)} / 3 轮` : "等待样本";
    body.className = "notice";
    body.textContent = this.mode === "tracking" ? "跟随移动目标练习，观察击杀数和爆头率。"
      : this.mode === "flick" || this.mode === "awp_flick" ? "击杀至少 3 个人形靶，查看拉枪诊断。"
      : "对准靶墙按平时习惯扫射 8~15 发并松开左键，系统将根据压枪动作估算灵敏度。";
    btn.classList.add("hidden");
  }

  _syncSimDpiActive() {
    document.querySelectorAll("#arenaSimDpiQuick .seg-btn").forEach((b) => {
      b.classList.toggle("active", parseFloat(b.dataset.sdpi) === this.params.dpi);
    });
  }

  _setSimDpi(newDpi, syncToStudio = true) {
    if (!(newDpi > 0)) return;
    this.syncParams({ dpi: newDpi });

    const ratio = this.params.dpi / this.params.hardware_dpi;
    const pxPerStep = (this.params.sensitivity * this.params.m_yaw) / DEG_PER_PIXEL_1080P;
    this._showSensToast(
      `模拟 ${newDpi} DPI · ${ratio.toFixed(2)}× 速度 · ${pxPerStep.toFixed(2)} px/步`,
      2.2
    );

    if (syncToStudio && window.CS2Studio && window.CS2Studio.applySettings) {
      window.CS2Studio.applySettings({
        dpi: this.params.dpi,
        sensitivity: this.params.sensitivity,
        zoom_ratio: this.params.zoom_ratio,
        m_yaw: this.params.m_yaw,
      });
    }
  }

  _cycleSimDpi() {
    const idx = SIM_DPI_PRESETS.indexOf(this.params.dpi);
    const next = SIM_DPI_PRESETS[(idx + 1) % SIM_DPI_PRESETS.length];
    this._setSimDpi(next, true);
  }

  _updateHud() {
    const w = WEAPONS[this.weaponId];
    const ratio = this.params.dpi / this.params.hardware_dpi;
    const edpi = this.params.dpi * this.params.sensitivity;
    const cm360 = 914.4 / (this.params.dpi * this.params.sensitivity * this.params.m_yaw);
    const hsRate =
      this.flickStats.totalHits > 0
        ? Math.round((this.flickStats.headshots / this.flickStats.totalHits) * 100)
        : 0;
    const pxPerStep = (this.params.sensitivity * this.params.m_yaw) / DEG_PER_PIXEL_1080P;

    const set = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    set("hudWeapon", this.reloading ? `${w.name} 换弹中` : w.name);
    set("hudAmmo", `${this.ammo} / ${w.magSize}`);
    set(
      "hudDpiTag",
      Math.abs(ratio - 1) < 0.005
        ? `DPI ${this.params.dpi} (1:1)`
        : `模拟DPI ${this.params.dpi} (${ratio.toFixed(2)}×)`
    );
    set("hudSens", this.params.sensitivity.toFixed(4));
    set("hudEdpi", edpi.toFixed(0));
    set("hudCm", cm360.toFixed(2));
    set("hudHsRate", `${hsRate}%`);
    set("hudKills", String(this.flickStats.kills));
    const stopEl = document.getElementById("hudStopStat");
    if (stopEl) {
      if (this.stopShotsTotal > 0) {
        const pct = Math.round((this.stopShotsAccurate / this.stopShotsTotal) * 100);
        stopEl.textContent = `急停精准 ${pct}%`;
      } else {
        stopEl.textContent = "急停 --";
      }
    }
    const chlTag = document.getElementById("hudChallengeTag");
    if (chlTag && this.mode === "challenge") {
      const remain = this.challengeActive ? Math.max(0, (this.challengeEndTs - performance.now()) / 1000) : (this.challengeFinished ? 0 : 60);
      chlTag.textContent = `${remain.toFixed(1)}s · ${this.challengeScore}分`;
    }

    // 更新右侧体感与颗粒度状态条
    const feelEl = document.getElementById("arenaDpiFeelInfo");
    if (feelEl) {
      const grainText =
        pxPerStep <= 0.55
          ? "极度丝滑"
          : pxPerStep <= 1.0
          ? "正常无跳格"
          : "有像素阶梯颗粒感";
      const extraNote =
        ratio > 1.005
          ? `<br/><span style="color:var(--text-dim)">倍速已生效；物理采样上限由硬件 ${this.params.hardware_dpi} DPI 决定</span>`
          : ratio < 0.995
          ? `<br/><span style="color:#67e8f9">已启用低 DPI 亚计数累加量化，真实还原颗粒感</span>`
          : "";
      feelEl.className = `notice dpi-feel-box ${pxPerStep > 1.0 ? "amber" : Math.abs(ratio - 1) > 0.005 ? "emerald" : ""}`;
      feelEl.innerHTML = `<strong class="mono">${ratio.toFixed(2)}×</strong> 硬件速度 · <span class="mono">${pxPerStep.toFixed(2)} px/步</span>（${grainText}）${extraNote}`;
    }

    // 控制免改鼠标驱动等效命令按钮显隐
    const eqBtn = document.getElementById("arenaCopyHwEqCmdBtn");
    if (eqBtn) {
      const isDiff = Math.abs(ratio - 1) > 0.005;
      eqBtn.classList.toggle("hidden", !isDiff);
      if (isDiff) {
        const eqSens = Number((this.params.sensitivity * ratio).toFixed(4));
        eqBtn.textContent = `复制免改驱动等效命令 (${this.params.hardware_dpi} DPI × ${eqSens.toFixed(4)})`;
      }
    }
  }

  // 近看只切换渲染用的相机，不移动人形靶，也不修改训练相机的视角与倍率。
  _previewHuman(enable) {
    if (!enable && !this.previewTarget) return;
    if (enable && (this.isLocked || this.reloading || this.mode === "calibrate")) return;
    const target = this.targets[1]?.alive ? this.targets[1] : this.targets.find((t) => t.alive);
    this.previewTarget = enable && target ? target : null;
    if (this.previewTarget) {
      this.inspectStartTs = null;
      const at = (x, y, z) => target.group.localToWorld(new THREE.Vector3(x, y, z));
      this.previewCamera.position.copy(at(1.4, 1.32, 3.64));
      this.previewCamera.lookAt(at(-0.25, 0.99, 0.08));
    }
    this.previewDirty = true;
    const button = document.getElementById("arenaTargetBtn");
    const active = Boolean(this.previewTarget);
    button.textContent = active ? "返回全景" : "近看人形靶";
    button.setAttribute("aria-pressed", String(active));
    document.getElementById("arenaStage").classList.toggle("previewing-target", active);
  }

  _inspectWeapon() {
    if (this.reloading || this.firing) return;
    this._previewHuman(false);
    if (this.scopeLevel) {
      this.scopeLevel = 0;
      this._applyCameraFov();
    }
    this.inspectStartTs = this.inspectStartTs === null ? performance.now() : null;
  }

  // 仅修改近景姿态，不改变准星、真实相机、弹道或采样坐标。
  _poseWeapon(ts) {
    const model = this.weaponModels[this.weaponId];
    const duration = 3200;
    const elapsed = this.inspectStartTs === null ? duration : ts - this.inspectStartTs;
    if (elapsed >= duration) this.inspectStartTs = null;
    const inspecting = this.inspectStartTs !== null;
    if (this.inspecting !== inspecting) {
      this.inspecting = inspecting;
      document.getElementById("arenaStage")?.classList.toggle("inspecting", inspecting);
    }
    if (!model || !this.weaponGroup.visible) return;
    const { smoothstep } = THREE.MathUtils;
    const inspect = smoothstep(elapsed, 0, 480) * smoothstep(duration - elapsed, 0, 460);
    const progress = this.reloading ? 1 - (this.reloadEndTs - ts) / WEAPONS[this.weaponId].reloadMs : 0;
    const reload = smoothstep(progress, 0, 0.25) * smoothstep(1 - progress, 0, 0.27);
    const drop = smoothstep(progress, 0.25, 0.48) * smoothstep(1 - progress, 0.27, 0.48);
    const narrow = Math.max(0, 1.55 - this.viewCamera.aspect);
    this.weaponGroup.position.set(
      0.253 - 0.09 * narrow - 0.12 * inspect,
      -0.224 + 0.165 * inspect - 0.027 * reload - (this.weaponId === "awp" ? 0.041 : 0.009) * (1 - inspect),
      -0.335 + this.weaponRecoilZ * 0.6 - (0.343 + narrow * 0.48) * inspect - 0.06 * reload
    );
    this.weaponGroup.rotation.set(
      0.042 + this.weaponRecoilPitch * 0.76 - 0.15 * reload,
      0.135 + 1.11 * inspect + 0.23 * reload,
      -0.03 + inspect * (0.37 * Math.sin(elapsed * 0.0026) - 0.1) - 0.62 * reload,
      "YXZ"
    );
    model.magazine.position.set(-45 * drop, -325 * drop, -15 * drop);
    model.magazine.rotation.z = -0.17 * drop;
    model.poseArms(reload, model.magazine);
    model.muzzleFlash.visible = this.flashTimer > 0;
    if (model.muzzleFlash.visible) {
      model.flashMat.opacity = this.flashTimer / 0.045;
      model.flashMat.rotation += 1.7;
    }
  }

  _loop(ts) {
    this.rafId = null;
    if (!this.isActiveView) return;
    this.rafId = requestAnimationFrame((t) => this._loop(t));
    // 预览静止时保留上一帧，只有跟枪、受击和提示倒计时需要继续低频更新。
    if (!this.isLocked && !this.reloading && this.inspectStartTs === null && !this.inspecting && !this.previewDirty) {
      const animating = (this.mode === "tracking" && !this.previewTarget) || this.sensBannerTimer > 0 || this.hitmarkerTimer > 0 ||
        (this.lastShotTs > 0 && ts - this.lastShotTs < 1200);
      if (!animating || ts - this.lastFrameTs < 100) return;
    }
    this.previewDirty = false;

    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastFrameTs) / 1000));
    this.lastFrameTs = ts;
    const w = WEAPONS[this.weaponId];

    // 换弹完成
    if (this.reloading && ts >= this.reloadEndTs) {
      this.reloading = false;
      this.ammo = w.magSize;
      this._updateHud();
    }

    // 60 秒挑战赛倒计时结束结算
    if (this.mode === "challenge" && this.challengeActive) {
      if (ts >= this.challengeEndTs) {
        this._finishChallenge();
      } else {
        const chlTag = document.getElementById("hudChallengeTag");
        if (chlTag) chlTag.textContent = `${Math.max(0, (this.challengeEndTs - ts) / 1000).toFixed(1)}s · ${this.challengeScore}分`;
      }
    }

    // WASD 走位与反向急停（仅锁定鼠标时生效，不按键静止在原点）
    if (this.isLocked && !this.previewTarget) {
      const stepState = {
        x: this.playerMove.x,
        z: this.playerMove.z,
        vx: this.playerMove.vx,
        vz: this.playerMove.vz,
        yawDeg: this.camYawDeg,
      };
      const mv = stepPlayerMovement(stepState, this.moveKeys, dt);
      if (mv.speed > 0 || this.playerMove.speed > 0) {
        this.playerMove.x = stepState.x;
        this.playerMove.z = stepState.z;
        this.playerMove.vx = stepState.vx;
        this.playerMove.vz = stepState.vz;
        this.playerMove.speed = mv.speed;
        this.playerMove.isAccurateStop = mv.isAccurateStop;
        if (!mv.isAccurateStop) this.lastMovingTs = ts;
        this.camera.position.set(stepState.x, EYE_HEIGHT, stepState.z);
      }
    }

    // 按住左键自动连发
    if (this.firing && this.isLocked && w.auto && !this.reloading) {
      this._tryFire();
    }

    // 后坐力自然回正
    if (!this.firing || ts - this.lastShotTs > w.fireIntervalMs * 1.45) {
      const rec = Math.exp(-w.recoveryRate * dt);
      this.recoilYawDeg *= rec;
      this.recoilPitchDeg *= rec;
      if (Math.abs(this.recoilPitchDeg) < 0.08 && Math.abs(this.recoilYawDeg) < 0.08) {
        this.sprayIndex = 0;
        this.hasBurstAnchor = false;
        this.recoilYawDeg = 0;
        this.recoilPitchDeg = 0;
      }
    }

    // 镜头回弹衰减
    const kickRec = Math.exp(-14 * dt);
    this.viewKickPitch *= kickRec;
    this.viewKickYaw *= kickRec;
    this.camera.rotation.set(
      (this.camPitchDeg + this.viewKickPitch) * DEG2RAD,
      (this.camYawDeg - this.viewKickYaw) * DEG2RAD,
      0,
      "YXZ"
    );

    // 武器后座动画
    this.weaponRecoilZ *= Math.exp(-16 * dt);
    this.weaponRecoilPitch *= Math.exp(-14 * dt);
    this._poseWeapon(ts);
    // 先显示当帧的闪光，避免低帧率下整次闪光都被时间步长抵消。
    this.flashTimer = Math.max(0, this.flashTimer - dt);

    // 移动跟枪模式：3D 人形靶按 CS2 速度急停左右晃动
    if (this.mode === "tracking" && !this.previewTarget) {
      const t0 = this.targets[0];
      if (t0 && t0.alive) {
        if (Math.random() < dt * 0.9) t0.strafeDir *= -1;
        let nx = t0.group.position.x + t0.strafeDir * t0.strafeSpeed * dt;
        if (nx < t0.minX) { nx = t0.minX; t0.strafeDir = 1; }
        if (nx > t0.maxX) { nx = t0.maxX; t0.strafeDir = -1; }
        t0.moveTo(nx, t0.baseZ);
      }
    }

    // 目标受击闪红恢复
    for (const t of this.targets) t.updateFlash(dt);

    const muzzle = this.weaponGroup.visible ? this.weaponModels[this.weaponId].muzzleAnchor : null;
    this.effects.update(dt, this.camera, muzzle);

    // Hitmarker 与调敏提示衰减
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) document.getElementById("arenaHitmarker")?.classList.add("hidden");
    }
    if (this.sensBannerTimer > 0) {
      this.sensBannerTimer -= dt;
      if (this.sensBannerTimer <= 0) document.getElementById("arenaSensToast")?.classList.add("hidden");
    }

    // 跟随弹道准星偏移 + 移动/开火动态扩散
    const ch = document.getElementById("arenaCrosshair");
    if (ch) {
      const dynExpand = this.crosshairCfg.dynamic
        ? (this.playerMove.isAccurateStop ? 0 : Math.min(12, this.playerMove.speed * 2.2)) +
          Math.min(8, this.weaponRecoilPitch * 60)
        : 0;
      ch.style.setProperty("--ch-gap", `${(this.crosshairCfg.gap + dynExpand).toFixed(1)}px`);
      if (this.followRecoil) {
        const off = this._projectOffsetToScreen(this.recoilYawDeg, this.recoilPitchDeg);
        ch.style.transform = `translate(calc(-50% + ${off.x.toFixed(1)}px), calc(-50% + ${off.y.toFixed(1)}px))`;
      } else {
        ch.style.transform = "translate(-50%, -50%)";
      }
    }

    // 压枪幽灵引导点：相对于起枪锚点精确提示下一发应该把准星拉向哪儿
    const guide = document.getElementById("recoilGuideDot");
    if (guide) {
      const show = this.showGuide && !w.hasScope && this.hasBurstAnchor && this.sprayIndex > 0;
      guide.classList.toggle("hidden", !show);
      if (show) {
        const nextRec = getRecoilOffsetAtShot(this.weaponId, this.sprayIndex);
        const needYawDeg = this.camYawDeg - (this.burstStartYaw + nextRec.yawDeg);
        const needPitchDeg = this.burstStartPitch - nextRec.pitchDeg - this.camPitchDeg;
        const off = this._projectOffsetToScreen(needYawDeg, needPitchDeg);
        guide.style.transform = `translate(calc(-50% + ${off.x.toFixed(1)}px), calc(-50% + ${off.y.toFixed(1)}px))`;
      }
    }

    this.renderer.info.reset();
    this.renderer.clear();
    this.renderer.render(this.scene, this.previewTarget ? this.previewCamera : this.camera);
    if (!this.previewTarget && this.weaponGroup.visible) {
      this.renderer.clearDepth();
      this.renderer.render(this.viewScene, this.viewCamera);
    }
  }

  toggleTheater() {
    this.theaterMode = !this.theaterMode;
    document.getElementById("arenaMainGrid")?.classList.toggle("theater", this.theaterMode);
    const btn = document.getElementById("arenaTheaterBtn");
    if (btn) btn.textContent = this.theaterMode ? "⤡ 退出宽屏" : "↔ 宽屏沉浸";
    this._resize();
  }

  _saveAndApplyCrosshair() {
    try {
      localStorage.setItem("senscore_crosshair", JSON.stringify(this.crosshairCfg));
    } catch (_) {}
    this._applyCrosshairStyle();
  }

  _applyCrosshairStyle() {
    const ch = document.getElementById("arenaCrosshair");
    if (!ch) return;
    const c = this.crosshairCfg;
    ch.style.setProperty("--ch-color", c.color);
    ch.style.setProperty("--ch-size", `${c.size}px`);
    ch.style.setProperty("--ch-gap", `${c.gap}px`);
    ch.style.setProperty("--ch-thick", `${c.thickness}px`);
    const dot = ch.querySelector(".ch-dot");
    if (dot) dot.style.display = c.dot ? "block" : "none";
  }

  async _finishChallenge() {
    this.challengeActive = false;
    this.firing = false;
    if (document.pointerLockElement) document.exitPointerLock?.();
    const totalShots = Math.max(1, this.flickStats.totalShots);
    const totalHits = Math.max(0, this.flickStats.totalHits);
    const flickTotal = this.flickStats.overshoots + this.flickStats.undershoots + this.flickStats.onTarget;
    const avgTtk =
      this.flickStats.ttkSamples.length > 0
        ? this.flickStats.ttkSamples.reduce((a, b) => a + b, 0) / this.flickStats.ttkSamples.length
        : 0;
    const payload = {
      score: this.challengeScore,
      kills: this.flickStats.kills,
      accuracy_pct: Number(((totalHits / totalShots) * 100).toFixed(1)),
      headshot_pct: totalHits > 0 ? Number(((this.flickStats.headshots / totalHits) * 100).toFixed(1)) : 0,
      on_target_pct: flickTotal > 0 ? Number(((this.flickStats.onTarget / flickTotal) * 100).toFixed(1)) : 0,
      avg_ttk_ms: Math.round(avgTtk),
      dpi: this.params.dpi,
      sensitivity: this.params.sensitivity,
      cm_360: Number((914.4 / (this.params.dpi * this.params.sensitivity * this.params.m_yaw)).toFixed(2)),
      weapon_id: this.weaponId,
    };
    this.challengeFinished = payload;
    this._updateDiagnosisUI();
    this._showSensToast(`⏱ 挑战结束！得分 ${payload.score} 分`, 4.0);
    try {
      await window.SensAPI.post("/api/arena/challenges", payload);
      if (window.ProfilesView && window.ProfilesView.reload) window.ProfilesView.reload();
    } catch (_) {}
  }

  startPsaTrial(cfg) {
    this.psaTrial = { ...cfg, activeSide: "low" };
    this._applyMode("flick", false);
    this.syncParams({ dpi: cfg.dpi, m_yaw: cfg.mYaw, sensitivity: cfg.low.sensitivity });
    this._renderPsaTrialBar();
    window.SensApp?.switchView("view-arena");
    this._showSensToast(`PSA R${cfg.roundNumber}: A 低敏 (${cfg.low.sensitivity.toFixed(4)}) · 按 Q 秒切`, 3.0);
  }

  _renderPsaTrialBar() {
    const bar = document.getElementById("arenaPsaBar");
    if (!bar) return;
    if (!this.psaTrial) {
      bar.classList.add("hidden");
      return;
    }
    const t = this.psaTrial;
    bar.classList.remove("hidden");
    const isLow = t.activeSide === "low";
    const cur = isLow ? t.low : t.high;
    document.getElementById("arenaPsaRoundTag").textContent = `PSA 第 ${t.roundNumber} / ${t.totalRounds} 轮 AB 盲测`;
    document.getElementById("arenaPsaCurrentText").textContent = `当前：${isLow ? "A 低敏" : "B 高敏"} (${cur.sensitivity.toFixed(4)} / ${cur.cm_360}cm)`;
    document.getElementById("arenaPsaToggleBtn").textContent = isLow ? "切至 B 高敏 (Q)" : "切至 A 低敏 (Q)";
  }

  _togglePsaSide() {
    if (!this.psaTrial) return;
    this.psaTrial.activeSide = this.psaTrial.activeSide === "low" ? "high" : "low";
    const cur = this.psaTrial.activeSide === "low" ? this.psaTrial.low : this.psaTrial.high;
    this.params.sensitivity = cur.sensitivity;
    const el = document.getElementById("arenaSensInput");
    if (el) el.value = cur.sensitivity;
    this._updateHud();
    this._renderPsaTrialBar();
    this._showSensToast(
      `当前试打 ${this.psaTrial.activeSide === "low" ? "A 低敏" : "B 高敏"}: ${cur.sensitivity.toFixed(4)}`,
      1.8
    );
  }

  async _choosePsaSide(side) {
    if (!this.psaTrial) return;
    const cb = this.psaTrial.onChoose;
    if (typeof cb === "function") {
      const next = await cb(side);
      if (next && !next.is_finished && next.round) {
        this.psaTrial = {
          ...this.psaTrial,
          roundNumber: next.round.round_number,
          totalRounds: next.round.total_rounds,
          low: next.round.low,
          high: next.round.high,
          activeSide: "low",
        };
        this.params.sensitivity = next.round.low.sensitivity;
        const el = document.getElementById("arenaSensInput");
        if (el) el.value = next.round.low.sensitivity;
        this._updateHud();
        this._renderPsaTrialBar();
        this._showSensToast(`已进入第 ${next.round.round_number} 轮 · 当前 A 低敏 ${next.round.low.sensitivity.toFixed(4)}`, 2.4);
      } else {
        this.exitPsaTrial(true);
      }
    }
  }

  exitPsaTrial(returnToPsa = false) {
    const exitCb = this.psaTrial?.onExit;
    this.psaTrial = null;
    this._renderPsaTrialBar();
    if (returnToPsa) {
      if (document.pointerLockElement) document.exitPointerLock?.();
      window.SensApp?.switchView("view-psa");
    }
    if (typeof exitCb === "function") exitCb();
  }

  onViewActive(active) {
    this.isActiveView = Boolean(active);
    if (!active && this.isLocked) {
      document.exitPointerLock?.();
    }
    if (active && this.initialized) {
      this.lastFrameTs = performance.now();
      this._resize();
      if (this.rafId === null) this._loop(this.lastFrameTs);
    }
  }

  setHardwareDpi(dpi) {
    if (!(dpi > 0 && Number.isFinite(dpi))) return;
    this.syncParams({ hardware_dpi: dpi });
    try { localStorage.setItem("senscore_hw_dpi", String(dpi)); } catch (_) {}
  }

  syncParams(next) {
    if (!next) return;
    const previous = { ...this.params };
    for (const key of Object.keys(this.params)) {
      const value = Number(next[key]);
      if (Number.isFinite(value) && value > 0) this.params[key] = value;
    }
    const dpiChanged = previous.dpi !== this.params.dpi || previous.hardware_dpi !== this.params.hardware_dpi;
    if (dpiChanged) this.dpiAccum = { x: 0, y: 0 };
    if (!this.initialized) return;
    if (dpiChanged || previous.sensitivity !== this.params.sensitivity || previous.m_yaw !== this.params.m_yaw) {
      // E 采纳建议时已更新本地灵敏度，工作台回传相同值不会清空正在进行的三轮记录。
      this._resetStats();
    }
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el && document.activeElement !== el) el.value = v;
    };
    setVal("arenaHwDpiInput", this.params.hardware_dpi);
    setVal("arenaDpiInput", this.params.dpi);
    setVal("arenaSensInput", this.params.sensitivity);
    setVal("arenaZoomInput", this.params.zoom_ratio);
    setVal("arenaMyawInput", this.params.m_yaw);
    this._syncSimDpiActive();
    this._updateHud();
  }
}

if (typeof window !== "undefined") {
  window.Arena3D = new Arena3DController();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => window.Arena3D.init());
  } else {
    window.Arena3D.init();
  }
}
