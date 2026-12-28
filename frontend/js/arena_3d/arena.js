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
  WEAPON_ORDER,
  WEAPONS,
  analyzeSprayBurst,
  computeSimulatedMouseDeltaDeg,
  diagnoseSensitivity,
  getRecoilOffsetAtShot,
  summarizeCalibrationRounds,
} from "./weapons.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const SIM_DPI_PRESETS = [400, 800, 1600, 3200];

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

    // 靶场状态
    this.mode = "calibrate"; // "calibrate" | "spray" | "flick" | "tracking" | "awp_flick"
    this.weaponId = "ak47";
    this.wallDist = 15;
    this.showGuide = false;
    this.followRecoil = false;
    this.muted = false;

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
    this.flickStats = { kills: 0, overshoots: 0, undershoots: 0, headshots: 0, totalHits: 0, totalShots: 0 };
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
        </div>

        <div class="segmented" id="arenaWeaponSeg">
          <button class="seg-btn active" data-w="ak47">1 · AK-47</button>
          <button class="seg-btn" data-w="m4a4">2 · M4A4</button>
          <button class="seg-btn" data-w="m4a1s">3 · M4A1-S</button>
          <button class="seg-btn cyan" data-w="awp">4 · AWP</button>
        </div>

        <div class="segmented" id="arenaDistSeg">
          <button class="seg-btn" data-d="10">10m</button>
          <button class="seg-btn active" data-d="15">15m</button>
          <button class="seg-btn" data-d="25">25m</button>
        </div>
      </div>

      <!-- 主布局：3D 视口 + 右侧实时复盘调敏面板 -->
      <div class="arena-main-grid">
        <div class="arena-stage" id="arenaStage">
          <canvas id="arenaCanvas"></canvas>

          <!-- 顶部半透明 HUD -->
          <div class="arena-hud-top">
            <div class="hud-pill mono"><span id="hudWeapon">AK-47</span> · <strong id="hudAmmo">30 / 30</strong></div>
            <div class="hud-pill mono"><span id="hudDpiTag">DPI 800 (1:1)</span> · Sens <strong id="hudSens" style="color:var(--amber)">1.0000</strong> · eDPI <strong id="hudEdpi">800</strong> · <strong id="hudCm">51.95</strong> cm/360°</div>
            <div class="hud-pill mono">爆头率 <strong id="hudHsRate" style="color:var(--emerald)">0%</strong> · 击杀 <strong id="hudKills">0</strong></div>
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
            <span><kbd>R</kbd> 换弹</span>
            <span><kbd>I</kbd> 检视</span>
            <span><kbd>Esc</kbd> 释放鼠标</span>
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
              <h2 class="card-title">辅助与开关</h2>
            </div>
            <div class="row-inline">
              <button class="btn btn-sm btn-ghost" id="arenaGuideBtn">压枪引导圈 (G)</button>
              <button class="btn btn-sm btn-ghost" id="arenaFollowBtn">准星随弹道 (F)</button>
            </div>
            <details class="arena-controls">
              <summary>靶场快捷键</summary>
              <div>左键开火 · 右键切换 AWP 倍率</div>
              <div>1–4 切枪 · I 检视 · R 换弹清孔</div>
              <div>V 切换模拟 DPI · [ ] 微调灵敏度</div>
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
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = w / h;
    this.viewCamera.updateProjectionMatrix();
    this.previewCamera.aspect = w / h;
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

    document.getElementById("arenaClearBtn").addEventListener("click", () => this._resetStats());
    document.getElementById("arenaInspectBtn").addEventListener("click", () => this._inspectWeapon());
    document.getElementById("arenaMuteBtn").addEventListener("click", () => this.toggleMute());
    document.getElementById("arenaFullscreenBtn").addEventListener("click", () => this._toggleFullscreen());

    document.getElementById("arenaGuideBtn").addEventListener("click", () => this.toggleGuide());
    document.getElementById("arenaFollowBtn").addEventListener("click", () => this.toggleFollowRecoil());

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

      if (e.code === "Digit1") this.switchWeapon("ak47");
      else if (e.code === "Digit2") this.switchWeapon("m4a4");
      else if (e.code === "Digit3") this.switchWeapon("m4a1s");
      else if (e.code === "Digit4") this.switchWeapon("awp");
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
      flick: ["人形靶拉枪", "在靶间转移准星，击倒 3 个靶后查看诊断。", "开始拉枪"],
      tracking: ["移动跟枪", "持续追踪移动目标，尽量让准星保持在头部。", "开始跟枪"],
      awp_flick: ["AWP 开镜甩狙", "用右键切换倍率，瞄准目标后按左键射击。", "开始甩狙"],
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

    if (mode === "calibrate") {
      if (this.weaponId === "awp") this.switchWeapon("ak47");
      this.rangeEnv.sprayWallGroup.position.z = -this.wallDist;
      this.targets[0].group.visible = false;
      this.targets[1].group.visible = false;
      this.targets[2].group.visible = false;
      this.targets[0].alive = false;
      this.targets[1].alive = false;
      this.targets[2].alive = false;
      // 定敏模式默认关闭引导圈，测出真实手部压枪习惯
      if (this.showGuide) this.toggleGuide();
    } else if (mode === "spray") {
      this.rangeEnv.sprayWallGroup.position.z = -this.wallDist;
      this.targets[0].reset(3.2, -this.wallDist + 0.5, 100);
      this.targets[1].group.visible = false;
      this.targets[2].group.visible = false;
      this.targets[1].alive = false;
      this.targets[2].alive = false;
    } else if (mode === "flick") {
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
    this.flickStats = { kills: 0, overshoots: 0, undershoots: 0, headshots: 0, totalHits: 0, totalShots: 0 };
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
    if (this.inspectStartTs !== null) {
      this.inspectStartTs = null;
      this._poseWeapon(now);
    }
    this.ammo -= 1;
    this.flickStats.totalShots += 1;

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

    // 先按扣扳机时的开镜状态取散布，再自动退镜。
    const spread = w.hasScope && this.scopeLevel === 0 ? w.hipInaccuracyDeg : w.inaccuracyDeg;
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
            if (this.mode === "flick" || this.mode === "awp_flick") {
              if (this.yawPeakPassedTarget) this.flickStats.overshoots += 1;
              else this.flickStats.undershoots += 1;
            }
            this._updateDiagnosisUI();
            const modeRevision = this.modeRevision;
            const spawnTime = target.spawnTime;
            setTimeout(() => {
              if (this.modeRevision !== modeRevision || target.alive || target.spawnTime !== spawnTime) return;
              this.previewDirty = true;
              if (this.mode === "spray" && target.id === 0) target.reset(3.2, -this.wallDist + 0.5, 100);
              else if (this.mode === "flick" || this.mode === "awp_flick" || this.mode === "tracking") this._respawnSingleTarget(target);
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
      body.innerHTML = `<strong>${window.SensAPI.esc(flickDiag.summary)}</strong><br/>${window.SensAPI.esc(flickDiag.detail)}`;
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

    // 跟随弹道准星偏移
    const ch = document.getElementById("arenaCrosshair");
    if (ch) {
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
