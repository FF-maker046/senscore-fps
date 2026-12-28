/* 任意未知 FPS 游戏通用标定（Raw Input / 物理尺量）与真实 DPI 校准 */

window.CalibratorView = (function () {
  const state = {
    tab: "raw", // "raw" | "manual" | "dpi"
    rawResult: null,
    manualResult: null,
    dpiResult: null,
    dpiSamples: [],
    mouseEnv: null,
    pollTimer: null,
    latestRaw: null,
  };

  function renderMouseEnvBanner() {
    const el = document.getElementById("calMouseEnvBanner");
    if (!el || !state.mouseEnv) return;
    const env = state.mouseEnv;
    el.className = `notice mb-12 ${env.healthy ? "emerald" : "amber"}`;
    el.innerHTML = `<strong>Windows 鼠标环境体检：</strong>${SensAPI.esc(env.advice)}`;
  }

  function updateMouseEnv(env) {
    state.mouseEnv = env;
    renderMouseEnvBanner();
  }

  function render() {
    const root = document.getElementById("view-calibrator");
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">任意游戏标定 & 鼠标真 DPI 校准</h1>
          <p class="page-subtitle">没有内置数据库的新游、冷门单机或搜打撤，30 秒实测反推真实 yaw 与推荐灵敏度并一键建档</p>
        </div>
        <div class="segmented" id="calTabSeg">
          <button class="seg-btn ${state.tab === "raw" ? "active" : ""}" data-tab="raw">Raw Input 实时标定（免量尺）</button>
          <button class="seg-btn ${state.tab === "manual" ? "active" : ""}" data-tab="manual">物理尺量标定（通用保底）</button>
          <button class="seg-btn cyan ${state.tab === "dpi" ? "active" : ""}" data-tab="dpi">鼠标真实 DPI 校准</button>
        </div>
      </div>

      <div id="calMouseEnvBanner" class="notice mb-12">正在读取 Windows 指针速度与系统加速状态...</div>
      <div id="calPanelBody"></div>
    `;
    renderMouseEnvBanner();

    document.getElementById("calTabSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tab]");
      if (!btn) return;
      state.tab = btn.dataset.tab;
      document.querySelectorAll("#calTabSeg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === state.tab));
      renderPanel();
    });

    renderPanel();
  }

  function renderPanel() {
    const panel = document.getElementById("calPanelBody");
    const cs2 = window.CS2Studio ? window.CS2Studio.getState() : { dpi: 800, sensitivity: 1.0 };
    const defaultTargetCm = +(914.4 / (cs2.dpi * cs2.sensitivity * (cs2.m_yaw || 0.022))).toFixed(2);

    if (state.tab === "raw") {
      panel.innerHTML = `
        <div class="card stack">
          <div class="card-title-row" style="margin-bottom:0">
            <h2 class="card-title">模式 A：Windows Raw Input 实时捕获（零注入、只读）</h2>
            <span class="badge badge-emerald" id="rawStatusBadge">就绪</span>
          </div>
          <div class="notice">
            操作步骤：在任意 FPS 游戏里对准某个参照物 → 按全局热键 <strong>F8</strong>（或点击下方「开始记录」）→ 纯水平匀速转刚好 <strong>360°（或 180°）</strong> → 再按 <strong>F8</strong> 停止 → 点击「立即反推灵敏度」。
          </div>

          <div class="live-readout">
            <div class="readout-item">
              <div class="label">净水平计数 (net_dx)</div>
              <div class="val mono" id="rawNetDx">0</div>
            </div>
            <div class="readout-item">
              <div class="label">推算水平距离</div>
              <div class="val mono" id="rawNetCm">0.000 cm</div>
            </div>
            <div class="readout-item">
              <div class="label">已捕获事件 / 耗时</div>
              <div class="val mono" id="rawEvents">0 / 0.0s</div>
            </div>
          </div>

          <div id="rawBlockedWarn" class="notice rose hidden">
            连续 2.5 秒未捕获到任何 Raw Input 位移。若你正在运行 Valorant (Vanguard) 等内核反作弊游戏，后台输入可能被系统隔离，请切换至「物理尺量标定」保底模式。
          </div>

          <div class="row-inline">
            <button class="btn btn-cyan" id="rawStartBtn">开始记录 (F8)</button>
            <button class="btn btn-rose" id="rawStopBtn">停止记录 (F8)</button>
            <button class="btn btn-ghost" id="rawResetBtn">清零</button>
          </div>

          <div class="grid-4">
            <div class="field">
              <label>当前鼠标 DPI</label>
              <input class="input mono" id="rawDpi" type="number" value="${cs2.dpi}" />
            </div>
            <div class="field">
              <label>游戏内当前灵敏度</label>
              <input class="input mono" id="rawCurSens" type="number" step="0.01" value="1.0" />
            </div>
            <div class="field">
              <label>本次转身角度</label>
              <select class="select mono" id="rawDeg">
                <option value="360">360°（推荐最准）</option>
                <option value="180">180°（垫子偏小）</option>
                <option value="90">90°</option>
              </select>
            </div>
            <div class="field">
              <label>目标 cm/360°（默认 CS2 当前）</label>
              <input class="input mono" id="rawTargetCm" type="number" step="0.1" value="${defaultTargetCm}" />
            </div>
          </div>

          <button class="btn btn-amber btn-lg" id="rawCalcBtn">立即反推真实 yaw 与推荐灵敏度</button>
          <div id="rawResultBox"></div>
        </div>
      `;

      document.getElementById("rawStartBtn").addEventListener("click", () => SensAPI.post("/api/raw-input/start").then(updateRawReadout));
      document.getElementById("rawStopBtn").addEventListener("click", () => SensAPI.post("/api/raw-input/stop").then(updateRawReadout));
      document.getElementById("rawResetBtn").addEventListener("click", () => SensAPI.post("/api/raw-input/reset").then(updateRawReadout));
      document.getElementById("rawCalcBtn").addEventListener("click", async () => {
        const dpi = parseFloat(document.getElementById("rawDpi").value) || 800;
        const netDx = state.latestRaw ? Math.abs(state.latestRaw.net_dx) : 0;
        if (netDx <= 0) {
          SensAPI.toast("当前净水平计数为 0，请先按 F8 或点击开始记录并转一圈", "err");
          return;
        }
        try {
          const res = await SensAPI.post("/api/calibrate/unknown", {
            mode: "raw_input",
            current_sens: parseFloat(document.getElementById("rawCurSens").value) || 1.0,
            dpi,
            turn_degrees: parseFloat(document.getElementById("rawDeg").value) || 360,
            net_dx: netDx,
            target_cm_360: parseFloat(document.getElementById("rawTargetCm").value) || defaultTargetCm,
            target_dpi: dpi,
          });
          state.rawResult = res;
          renderSaveGameBox("rawResultBox", res);
        } catch (err) {
          SensAPI.toast(err.message, "err");
        }
      });
      startPolling();
      return;
    }

    stopPolling();

    if (state.tab === "manual") {
      panel.innerHTML = `
        <div class="card stack">
          <h2 class="card-title">模式 B：物理尺量 / 鼠标垫标定（100% 通用保底）</h2>
          <div class="notice">
            不受任何反作弊限制。在游戏里紧贴参照物水平转动 180° 或 360°，用尺子量出鼠标移动的厘米数填入即可反推。
          </div>
          <div class="grid-4">
            <div class="field">
              <label>当前鼠标 DPI</label>
              <input class="input mono" id="manDpi" type="number" value="${cs2.dpi}" />
            </div>
            <div class="field">
              <label>游戏内当前灵敏度</label>
              <input class="input mono" id="manCurSens" type="number" step="0.01" value="1.0" />
            </div>
            <div class="field">
              <label>本次转身角度</label>
              <select class="select mono" id="manDeg">
                <option value="360">360°</option>
                <option value="180">180°</option>
                <option value="90">90°</option>
              </select>
            </div>
            <div class="field">
              <label>实测移动距离 (cm)</label>
              <input class="input mono" id="manCm" type="number" step="0.1" value="35.0" />
            </div>
          </div>
          <div class="field" style="max-width:280px">
            <label>希望对齐的目标 cm/360°</label>
            <input class="input mono" id="manTargetCm" type="number" step="0.1" value="${defaultTargetCm}" />
          </div>
          <button class="btn btn-amber btn-lg" id="manCalcBtn">反推真实 yaw 并计算推荐灵敏度</button>
          <div id="manResultBox"></div>
        </div>
      `;
      document.getElementById("manCalcBtn").addEventListener("click", async () => {
        try {
          const dpi = parseFloat(document.getElementById("manDpi").value) || 800;
          const res = await SensAPI.post("/api/calibrate/unknown", {
            mode: "manual",
            current_sens: parseFloat(document.getElementById("manCurSens").value) || 1.0,
            dpi,
            turn_degrees: parseFloat(document.getElementById("manDeg").value) || 360,
            measured_cm: parseFloat(document.getElementById("manCm").value) || 35,
            target_cm_360: parseFloat(document.getElementById("manTargetCm").value) || defaultTargetCm,
            target_dpi: dpi,
          });
          state.manualResult = res;
          renderSaveGameBox("manResultBox", res);
        } catch (err) {
          SensAPI.toast(err.message, "err");
        }
      });
      return;
    }

    // 真 DPI 校准
    panel.innerHTML = `
      <div class="card stack">
        <h2 class="card-title">鼠标真实有效 DPI 校准</h2>
        <div class="notice">
          厂商标称 DPI 常存在 ±3%~±10% 传感器偏差。按 <strong>F8</strong> 开始记录，将鼠标沿直尺严格直线拖动已知距离（建议 10 cm），再按 <strong>F8</strong> 停止，即可算出真实 DPI。
        </div>
        <div class="live-readout">
          <div class="readout-item">
            <div class="label">水平计数 (net_dx)</div>
            <div class="val mono" id="rawNetDx">0</div>
          </div>
          <div class="readout-item">
            <div class="label">垂直偏移 (net_dy)</div>
            <div class="val mono" id="rawNetDy">0</div>
          </div>
          <div class="readout-item">
            <div class="label">事件 / 耗时</div>
            <div class="val mono" id="rawEvents">0 / 0.0s</div>
          </div>
        </div>
        <div class="row-inline">
          <button class="btn btn-cyan" id="dpiStartBtn">开始测量 (F8)</button>
          <button class="btn btn-rose" id="dpiStopBtn">停止测量 (F8)</button>
          <button class="btn btn-ghost" id="dpiResetBtn">清零</button>
        </div>
        <div class="grid-2" style="max-width:520px">
          <div class="field">
            <label>鼠标标称 DPI</label>
            <input class="input mono" id="dpiNominal" type="number" value="${cs2.dpi}" />
          </div>
          <div class="field">
            <label>实际沿尺拖动距离 (cm)</label>
            <input class="input mono" id="dpiDistance" type="number" step="0.5" value="10" />
          </div>
        </div>
        <div class="row-inline">
          <button class="btn btn-emerald btn-lg" id="dpiCalcBtn">计算并记入本轮样本</button>
          <button class="btn btn-ghost" id="dpiClearSamplesBtn">清空多测样本</button>
        </div>
        <div id="dpiResultBox"></div>
      </div>
    `;
    document.getElementById("dpiStartBtn").addEventListener("click", () => SensAPI.post("/api/raw-input/start").then(updateRawReadout));
    document.getElementById("dpiStopBtn").addEventListener("click", () => SensAPI.post("/api/raw-input/stop").then(updateRawReadout));
    document.getElementById("dpiResetBtn").addEventListener("click", () => SensAPI.post("/api/raw-input/reset").then(updateRawReadout));
    document.getElementById("dpiClearSamplesBtn").addEventListener("click", () => {
      state.dpiSamples = [];
      renderDpiMultiResult();
      SensAPI.toast("已清空 DPI 测量样本", "ok");
    });
    document.getElementById("dpiCalcBtn").addEventListener("click", async () => {
      const snap = state.latestRaw || { net_dx: 0, net_dy: 0 };
      try {
        const res = await SensAPI.post("/api/calibrate/true-dpi", {
          nominal_dpi: parseFloat(document.getElementById("dpiNominal").value) || 800,
          distance_cm: parseFloat(document.getElementById("dpiDistance").value) || 10,
          net_dx: snap.net_dx,
          net_dy: snap.net_dy,
        });
        const straightErr = Math.abs(snap.net_dx) > 0 ? Math.abs(snap.net_dy / snap.net_dx) * 100 : 0;
        state.dpiResult = res;
        state.dpiSamples.push({ ...res, straightErr: Number(straightErr.toFixed(1)) });
        renderDpiMultiResult();
      } catch (err) {
        SensAPI.toast(err.message, "err");
      }
    });
    renderDpiMultiResult();
    startPolling();
  }

  function renderDpiMultiResult() {
    const box = document.getElementById("dpiResultBox");
    if (!box) return;
    if (state.dpiSamples.length === 0) {
      box.innerHTML = "";
      return;
    }
    const vals = state.dpiSamples.map((s) => s.true_dpi);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((a, b) => a + (b - avg) ** 2, 0) / vals.length;
    const std = Math.sqrt(variance);
    const last = state.dpiSamples[state.dpiSamples.length - 1];
    const devPct = ((avg - last.nominal_dpi) / last.nominal_dpi) * 100;
    const rowsHtml = state.dpiSamples
      .map(
        (s, i) => `
      <tr>
        <td class="mono">#${i + 1}</td>
        <td class="mono">${Math.round(s.true_dpi)}</td>
        <td class="mono">${s.measured_counts}</td>
        <td class="mono">${s.deviation_pct > 0 ? "+" : ""}${s.deviation_pct}%</td>
        <td class="mono">${s.straightErr > 8 ? '<span class="badge badge-amber">略歪 ' + s.straightErr + '%</span>' : '<span class="badge badge-emerald">直线良好</span>'}</td>
      </tr>`
      )
      .join("");

    box.innerHTML = `
      <div class="convert-result-box mt-12">
        <div>
          <div class="kpi-label" style="color:#6ee7b7">${state.dpiSamples.length > 1 ? `${state.dpiSamples.length} 次平均真实有效 DPI` : "实测真实有效 DPI"}</div>
          <div class="convert-target-num mono">${Math.round(avg)}</div>
          <div class="kpi-sub mono" style="color:#e2e8f0;margin-top:8px">
            标称 ${last.nominal_dpi} · 偏差 ${devPct > 0 ? "+" : ""}${devPct.toFixed(2)}% ${state.dpiSamples.length > 1 ? `· 波动 ±${std.toFixed(1)}` : ""}
          </div>
        </div>
        <button class="btn btn-emerald btn-lg" id="dpiSyncGlobalBtn">同步至工作台和靶场硬件 DPI</button>
      </div>
      <div class="table-wrap mt-12">
        <table class="data-table">
          <thead><tr><th>轮次</th><th>实测 DPI</th><th>计数</th><th>偏差</th><th>直线度</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
    document.getElementById("dpiSyncGlobalBtn").addEventListener("click", () => {
      const rounded = Math.round(avg);
      if (rounded <= 0) return SensAPI.toast("测量值过小，请重新测量", "err");
      window.Arena3D?.setHardwareDpi(rounded);
      window.CS2Studio.applySettings({ dpi: rounded });
      SensAPI.toast(`已更新硬件 DPI 和当前工作台参数为 ${rounded}，默认档位未变`, "ok");
    });
  }

  function renderSaveGameBox(boxId, res) {
    const box = document.getElementById(boxId);
    if (!box) return;
    box.innerHTML = `
      <div class="convert-result-box mt-12">
        <div>
          <div class="kpi-label" style="color:#fde68a">对齐目标手感后的推荐灵敏度</div>
          <div class="convert-target-num mono">${res.recommended_sens !== null ? res.recommended_sens.toFixed(4) : "--"}</div>
          <div class="kpi-sub mono" style="color:#e2e8f0;margin-top:8px">
            实测 ${res.measured_cm_360.toFixed(2)} cm/360° · 反推 yaw = <strong>${res.inferred_yaw}</strong> · CS2 等价倍率 ×${res.sensitivity_ratio_to_cs2}
          </div>
        </div>
        ${res.recommended_sens !== null ? `<button class="btn btn-amber" onclick="SensAPI.copyText('${res.recommended_sens.toFixed(4)}','推荐灵敏度')">复制推荐值</button>` : ""}
      </div>

      <div class="card mt-12" style="background:rgba(10,16,27,0.8)">
        <div class="card-title-row"><h3 class="card-title">保存为自定义游戏（加入跨游戏换算库与总表）</h3></div>
        <div class="grid-3">
          <div class="field">
            <label>游戏名称</label>
            <input class="input" id="${boxId}_name" placeholder="例如：某新游 / 潜行者2" />
          </div>
          <div class="field">
            <label>进程名（选填，用于自动识别）</label>
            <input class="input mono" id="${boxId}_proc" placeholder="例如：Game.exe" />
          </div>
          <div class="field">
            <label>默认 FOV（参考）</label>
            <input class="input mono" id="${boxId}_fov" type="number" value="103" />
          </div>
        </div>
        <button class="btn btn-emerald mt-12" id="${boxId}_saveBtn">一键建档保存</button>
      </div>
    `;
    document.getElementById(`${boxId}_saveBtn`).addEventListener("click", async () => {
      const name = document.getElementById(`${boxId}_name`).value.trim();
      if (!name) {
        SensAPI.toast("请输入自定义游戏名称", "err");
        return;
      }
      const proc = document.getElementById(`${boxId}_proc`).value.trim();
      const fov = parseFloat(document.getElementById(`${boxId}_fov`).value) || 103;
      try {
        await SensAPI.post("/api/games/custom", {
          name,
          yaw: res.inferred_yaw,
          default_fov: fov,
          processes: proc ? [proc] : [],
          note: `实测标定：${res.measured_cm_360.toFixed(2)} cm/360°`,
        });
        SensAPI.toast(`已保存自定义游戏：${name}`, "ok");
        if (window.SensApp) await window.SensApp.reloadGames();
      } catch (err) {
        SensAPI.toast(err.message, "err");
      }
    });
  }

  function updateRawReadout(snap) {
    if (!snap) return;
    state.latestRaw = snap;
    const dxEl = document.getElementById("rawNetDx");
    const dyEl = document.getElementById("rawNetDy");
    const cmEl = document.getElementById("rawNetCm");
    const evEl = document.getElementById("rawEvents");
    const badge = document.getElementById("rawStatusBadge");
    const warn = document.getElementById("rawBlockedWarn");

    if (dxEl) dxEl.textContent = String(snap.net_dx);
    if (dyEl) dyEl.textContent = String(snap.net_dy);
    if (cmEl) cmEl.textContent = `${snap.net_distance_cm.toFixed(3)} cm`;
    if (evEl) evEl.textContent = `${snap.event_count} / ${snap.elapsed_sec.toFixed(1)}s`;
    if (badge) {
      badge.className = `badge ${snap.recording ? "badge-rose" : "badge-emerald"}`;
      badge.textContent = snap.recording ? "正在记录中 (F8 停止)" : snap.active ? "监听就绪 (F8 开始)" : "未启用";
    }
    if (warn) warn.classList.toggle("hidden", !snap.possible_blocked);
  }

  function startPolling() {
    stopPolling();
    if (!document.getElementById("view-calibrator").classList.contains("active")) return;
    const tick = async () => {
      const dpiEl = document.getElementById("rawDpi") || document.getElementById("dpiNominal");
      const dpi = dpiEl ? parseFloat(dpiEl.value) || 800 : 800;
      try {
        const snap = await SensAPI.get(`/api/raw-input/status?dpi=${dpi}`);
        updateRawReadout(snap);
      } catch (_) {}
    };
    tick();
    state.pollTimer = setInterval(tick, 180);
  }

  function stopPolling() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function onViewActive(active) {
    if (active && (state.tab === "raw" || state.tab === "dpi")) startPolling();
    else stopPolling();
  }

  return { init: render, render, onViewActive, updateMouseEnv };
})();
