/* CS2 精调工作台（核心首页） */

window.CS2Studio = (function () {
  const state = {
    dpi: 800,
    sensitivity: 1.0,
    zoom_mode: "mdh_0",
    zoom_ratio: 0.818933,
    m_yaw: 0.022,
    res_preset_id: "1920x1080",
    res_w: 1920,
    res_h: 1080,
    aspect_mode: "16:9",
    monitor_ar: 16 / 9,
    pad_width_cm: 45,
    lastResult: null,
    cfgInfo: null,
  };

  let timer = null;
  let analysisRevision = 0;
  let proBenchmarks = [];
  let resPresets = [];

  function setResultReady(ready) {
    if (!ready) state.lastResult = null;
    for (const id of ["cs2CopyCmdBtn", "cs2CopySnippetBtn", "cs2ApplyVisualYawBtn", "cs2SaveProfileBtn", "cs2ExportBtn"]) {
      document.getElementById(id).disabled = !ready;
    }
  }

  function scheduleAnalyze() {
    analysisRevision++;
    setResultReady(false);
    clearTimeout(timer);
    timer = setTimeout(analyze, 80);
  }

  function renderShell() {
    const root = document.getElementById("view-cs2");
    const presetOptions = resPresets
      .map(
        (p) =>
          `<option value="${SensAPI.esc(p.id)}" ${p.id === state.res_preset_id ? "selected" : ""}>${SensAPI.esc(p.label)}</option>`
      )
      .join("");

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">CS2 精调工作台</h1>
          <p class="page-subtitle">深度精校 eDPI、像素跳格、4:3 拉伸 m_yaw 与全倍镜开镜系数，安全导出独立 senscore_cs2.cfg</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-ghost" id="cs2DetectBtn">读取本机 CS2 cfg</button>
          <button class="btn btn-ghost" id="cs2SaveProfileBtn">保存至手感库</button>
          <button class="btn btn-amber" id="cs2ExportBtn">导出 senscore_cs2.cfg</button>
        </div>
      </div>

      <!-- 顶部 KPI -->
      <div class="grid-4 mb-12" id="cs2Kpis">
        <div class="kpi-card accent-amber">
          <div class="kpi-label">eDPI (DPI × Sens)</div>
          <div class="kpi-value mono" id="kpiEdpi">--</div>
          <div class="kpi-sub" id="kpiStyle">加载中...</div>
        </div>
        <div class="kpi-card accent-cyan">
          <div class="kpi-label">360° 物理距离</div>
          <div class="kpi-value mono"><span id="kpiCm">--</span><span class="kpi-unit">cm</span></div>
          <div class="kpi-sub mono" id="kpiIn">-- in / 360°</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">鼠标垫 360° 占比</div>
          <div class="kpi-value mono"><span id="kpiPadPct">--</span><span class="kpi-unit">%</span></div>
          <div class="kpi-sub mono" id="kpiTurnsPerPad">-- 圈 / 垫宽</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">像素跳格检测</div>
          <div class="kpi-value mono"><span id="kpiPxCount">--</span><span class="kpi-unit">px/cnt</span></div>
          <div class="kpi-sub" id="kpiPxBadge">检测中...</div>
        </div>
      </div>

      <!-- 主调节区 + SVG 标尺与命令 -->
      <div class="grid-cs2-top">
        <div class="card stack">
          <div class="card-title-row" style="margin-bottom:0">
            <h2 class="card-title">基础手感调节</h2>
            <span class="card-hint">修改任意参数即时联动</span>
          </div>

          <div class="field">
            <label>鼠标 DPI（点击下方档位可无损保持 eDPI 切换）</label>
            <div class="row-inline">
              <input class="input mono" id="cs2DpiInput" type="number" min="50" max="30000" step="50" style="width:120px" value="${state.dpi}" />
              <div class="segmented" id="cs2DpiQuick">
                ${[400, 800, 1600, 3200]
                  .map(
                    (d) => `<button class="seg-btn ${d === state.dpi ? "active" : ""}" data-dpi="${d}">${d}</button>`
                  )
                  .join("")}
              </div>
            </div>
          </div>

          <div class="field">
            <label>游戏内灵敏度 <span class="mono" style="color:var(--amber)">sensitivity</span></label>
            <div class="range-row">
              <input id="cs2SensRange" type="range" min="0.1" max="5.0" step="0.01" value="${state.sensitivity}" />
              <input class="input mono" id="cs2SensInput" type="number" min="0.01" max="20" step="0.001" value="${state.sensitivity}" />
            </div>
            <div class="row-inline">
              <button class="btn btn-xs btn-ghost" data-nudge="-0.05">-0.05</button>
              <button class="btn btn-xs btn-ghost" data-nudge="-0.01">-0.01</button>
              <button class="btn btn-xs btn-ghost" data-nudge="0.01">+0.01</button>
              <button class="btn btn-xs btn-ghost" data-nudge="0.05">+0.05</button>
              <span class="card-hint" id="cs2DpiEqInline"></span>
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label>分辨率与拉伸预设</label>
              <select class="select" id="cs2ResSelect">${presetOptions}</select>
            </div>
            <div class="field">
              <label>鼠标垫宽度 (cm)</label>
              <div class="row-inline">
                <input class="input mono" id="cs2PadInput" type="number" min="20" max="120" step="1" value="${state.pad_width_cm}" style="width:92px" />
                <div class="segmented" id="cs2PadQuick">
                  ${[40, 45, 49, 50]
                    .map(
                      (w) => `<button class="seg-btn ${w === state.pad_width_cm ? "active" : ""}" data-pad="${w}">${w}</button>`
                    )
                    .join("")}
                </div>
              </div>
            </div>
          </div>

          <div class="field">
            <label>开镜系数模式 <span class="mono" style="color:var(--cyan)">zoom_sensitivity_ratio</span></label>
            <div class="segmented" id="cs2ZoomMode">
              <button class="seg-btn cyan ${state.zoom_mode === "mdh_0" ? "active" : ""}" data-zmode="mdh_0">0% MDH (0.818933)</button>
              <button class="seg-btn cyan ${state.zoom_mode === "classic_1" ? "active" : ""}" data-zmode="classic_1">经典 1.0</button>
              <button class="seg-btn cyan ${state.zoom_mode === "mdv_100" ? "active" : ""}" data-zmode="mdv_100">100% MDV</button>
              <button class="seg-btn cyan ${state.zoom_mode === "mdh_100" ? "active" : ""}" data-zmode="mdh_100">100% MDH</button>
              <button class="seg-btn cyan ${state.zoom_mode === "custom" ? "active" : ""}" data-zmode="custom">自定义</button>
            </div>
            <div class="row-inline mt-12" style="margin-top:6px">
              <span class="card-hint">当前 zoom_ratio：</span>
              <input class="input mono" id="cs2ZoomInput" type="number" min="0.05" max="5" step="0.0001" style="width:130px" value="${state.zoom_ratio}" />
              <span class="card-hint" style="margin-left:10px">m_yaw：</span>
              <input class="input mono" id="cs2MyawInput" type="number" min="0.005" max="0.1" step="0.0005" style="width:110px" value="${state.m_yaw}" />
              <button class="btn btn-xs btn-ghost" id="cs2ResetMyawBtn">恢复 0.022</button>
            </div>
          </div>
        </div>

        <div class="stack">
          <!-- 控制台命令 & autoexec -->
          <div class="card">
            <div class="card-title-row">
              <h2 class="card-title">一键复制控制台命令</h2>
              <span class="badge badge-amber">CS2 实时语法</span>
            </div>
            <div class="cmd-box">
              <code id="cs2ConsoleCmd">sensitivity 1; zoom_sensitivity_ratio 0.818933; m_yaw 0.022</code>
              <button class="btn btn-xs btn-amber" id="cs2CopyCmdBtn">复制</button>
            </div>
            <div class="field mt-12">
              <div class="card-title-row" style="margin-bottom:6px">
                <label style="margin:0">autoexec.cfg / senscore_cs2.cfg 片段</label>
                <button class="btn btn-xs btn-ghost" id="cs2CopySnippetBtn">复制全部</button>
              </div>
              <textarea class="textarea" id="cs2SnippetBox" readonly></textarea>
            </div>
            <div id="cs2CfgNotice" class="notice mt-12 hidden"></div>
          </div>

          <!-- 像素跳格 & 拉伸对比 -->
          <div class="card">
            <div class="card-title-row">
              <h2 class="card-title">4:3 拉伸 m_yaw & 像素跳格诊断</h2>
              <button class="btn btn-xs btn-ghost hidden" id="cs2ApplyVisualYawBtn">切换视觉一致 m_yaw</button>
            </div>
            <div id="cs2DiagBox" class="stack" style="gap:10px"></div>
          </div>
        </div>
      </div>

      <!-- SVG 鼠标垫 360° 标尺 -->
      <div class="card mt-16">
        <div class="card-title-row">
          <h2 class="card-title">鼠标垫 360° 行程标尺 & CS2 职业选手参考</h2>
          <span class="card-hint" id="cs2RulerHint">按真实垫宽比例显示</span>
        </div>
        <div id="cs2RulerSvg"></div>
      </div>

      <!-- 底部：全倍镜表 + 跨 DPI 等价表 -->
      <div class="grid-cs2-top mt-16">
        <div class="card">
          <div class="card-title-row">
            <h2 class="card-title">CS2 全倍镜开镜精校表</h2>
            <span class="card-hint">点击系数可设为当前 zoom_ratio</span>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>武器 / 倍镜</th>
                  <th>实际 HFOV</th>
                  <th>开镜 cm/360°</th>
                  <th>0% MDH 系数</th>
                  <th>100% MDV 系数</th>
                </tr>
              </thead>
              <tbody id="cs2ScopesBody"></tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-title-row">
            <h2 class="card-title">跨 DPI 等价换算表（保持同一手感）</h2>
            <span class="card-hint">点击行直接无损切换</span>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>鼠标 DPI</th>
                  <th>等价 sensitivity</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody id="cs2DpiEqBody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    bindEvents();
  }

  function bindEvents() {
    const dpiInput = document.getElementById("cs2DpiInput");
    const sensRange = document.getElementById("cs2SensRange");
    const sensInput = document.getElementById("cs2SensInput");
    const resSelect = document.getElementById("cs2ResSelect");
    const padInput = document.getElementById("cs2PadInput");
    const zoomInput = document.getElementById("cs2ZoomInput");
    const myawInput = document.getElementById("cs2MyawInput");

    const fields = [
      [dpiInput, "dpi"], [sensInput, "sensitivity"], [padInput, "pad_width_cm"],
      [zoomInput, "zoom_ratio"], [myawInput, "m_yaw"],
    ];
    for (const [input, key] of fields) {
      input.addEventListener("input", () => {
        if (input.valueAsNumber > 0) {
          input.removeAttribute("aria-invalid");
          return;
        }
        input.setAttribute("aria-invalid", "true");
        clearTimeout(timer);
        analysisRevision++;
        setResultReady(false);
        document.getElementById("cs2ConsoleCmd").textContent = "请输入大于 0 的数值";
        document.getElementById("cs2SnippetBox").value = "";
      });
      input.addEventListener("blur", () => {
        if (input.valueAsNumber > 0) return;
        input.value = state[key];
        input.removeAttribute("aria-invalid");
        scheduleAnalyze();
      });
    }

    dpiInput.addEventListener("input", () => {
      const v = parseFloat(dpiInput.value);
      if (v > 0) {
        state.dpi = v;
        syncDpiActive();
        scheduleAnalyze();
      }
    });

    document.getElementById("cs2DpiQuick").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-dpi]");
      if (!btn) return;
      const newDpi = parseFloat(btn.dataset.dpi);
      switchDpiKeepEdpi(newDpi);
    });

    sensRange.addEventListener("input", () => {
      const v = parseFloat(sensRange.value);
      state.sensitivity = v;
      sensInput.value = v.toFixed(3);
      scheduleAnalyze();
    });

    sensInput.addEventListener("input", () => {
      const v = parseFloat(sensInput.value);
      if (v > 0) {
        state.sensitivity = v;
        sensRange.value = Math.min(5, Math.max(0.1, v));
        scheduleAnalyze();
      }
    });

    document.querySelectorAll("[data-nudge]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const delta = parseFloat(btn.dataset.nudge);
        const next = Math.max(0.01, +(state.sensitivity + delta).toFixed(4));
        state.sensitivity = next;
        sensInput.value = next;
        sensRange.value = Math.min(5, Math.max(0.1, next));
        scheduleAnalyze();
      });
    });

    resSelect.addEventListener("change", () => {
      const preset = resPresets.find((p) => p.id === resSelect.value);
      if (!preset) return;
      state.res_preset_id = preset.id;
      state.res_w = preset.res_w;
      state.res_h = preset.res_h;
      state.aspect_mode = preset.aspect_mode;
      scheduleAnalyze();
    });

    padInput.addEventListener("input", () => {
      const v = parseFloat(padInput.value);
      if (v > 0) {
        state.pad_width_cm = v;
        syncPadActive();
        scheduleAnalyze();
      }
    });
    padInput.addEventListener("change", () => {
      if (Number(padInput.value) > 0) {
        SensAPI.put("/api/settings", { pad_width_cm: state.pad_width_cm })
          .catch((err) => SensAPI.toast(err.message, "err"));
      }
    });

    document.getElementById("cs2PadQuick").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pad]");
      if (!btn) return;
      state.pad_width_cm = parseFloat(btn.dataset.pad);
      padInput.value = state.pad_width_cm;
      syncPadActive();
      SensAPI.put("/api/settings", { pad_width_cm: state.pad_width_cm }).catch(() => {});
      scheduleAnalyze();
    });

    document.getElementById("cs2ZoomMode").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-zmode]");
      if (!btn) return;
      state.zoom_mode = btn.dataset.zmode;
      syncZoomActive();
      scheduleAnalyze();
    });

    zoomInput.addEventListener("input", () => {
      const v = parseFloat(zoomInput.value);
      if (v > 0) {
        state.zoom_ratio = v;
        state.zoom_mode = "custom";
        syncZoomActive();
        scheduleAnalyze();
      }
    });

    myawInput.addEventListener("input", () => {
      const v = parseFloat(myawInput.value);
      if (v > 0) {
        state.m_yaw = v;
        scheduleAnalyze();
      }
    });

    document.getElementById("cs2ResetMyawBtn").addEventListener("click", () => {
      state.m_yaw = 0.022;
      myawInput.value = "0.022";
      scheduleAnalyze();
    });

    document.getElementById("cs2CopyCmdBtn").addEventListener("click", () => {
      if (state.lastResult) SensAPI.copyText(state.lastResult.console_cmd, " CS2 控制台命令");
    });

    document.getElementById("cs2CopySnippetBtn").addEventListener("click", () => {
      if (state.lastResult) SensAPI.copyText(state.lastResult.autoexec_snippet, " autoexec.cfg 片段");
    });

    document.getElementById("cs2ApplyVisualYawBtn").addEventListener("click", () => {
      if (!state.lastResult) return;
      state.m_yaw = state.lastResult.stretch.visual_match_m_yaw;
      document.getElementById("cs2MyawInput").value = state.m_yaw;
      SensAPI.toast(`已切换 m_yaw 为 ${state.m_yaw}（视觉横向一致）`, "ok");
      analyze();
    });

    document.getElementById("cs2DetectBtn").addEventListener("click", detectCfgAndOfferImport);
    document.getElementById("cs2ExportBtn").addEventListener("click", exportCfg);
    document.getElementById("cs2SaveProfileBtn").addEventListener("click", saveAsProfile);
  }

  function syncDpiActive() {
    document.querySelectorAll("#cs2DpiQuick .seg-btn").forEach((b) => {
      b.classList.toggle("active", parseFloat(b.dataset.dpi) === state.dpi);
    });
  }

  function syncPadActive() {
    document.querySelectorAll("#cs2PadQuick .seg-btn").forEach((b) => {
      b.classList.toggle("active", parseFloat(b.dataset.pad) === state.pad_width_cm);
    });
  }

  function syncZoomActive() {
    document.querySelectorAll("#cs2ZoomMode .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.zmode === state.zoom_mode);
    });
  }

  function switchDpiKeepEdpi(newDpi) {
    if (newDpi <= 0) return;
    const oldEdpi = state.dpi * state.sensitivity;
    state.dpi = newDpi;
    state.sensitivity = Number((oldEdpi / newDpi).toPrecision(12));
    document.getElementById("cs2DpiInput").value = newDpi;
    document.getElementById("cs2SensInput").value = state.sensitivity;
    document.getElementById("cs2SensRange").value = Math.min(5, Math.max(0.1, state.sensitivity));
    syncDpiActive();
    SensAPI.toast(`本次切换至 ${newDpi} DPI，eDPI 保持 ${oldEdpi.toFixed(0)}`, "ok");
    scheduleAnalyze();
  }

  function renderRulerSvg(result) {
    const container = document.getElementById("cs2RulerSvg");
    const padW = result.mousepad.pad_width_cm;
    const cm360 = result.basic.cm_360;
    const maxCm = Math.max(padW, cm360, 80);
    const W = 900;
    const H = 132;
    const L = 40;
    const R = 40;
    const span = W - L - R;
    const xOf = (cm) => L + Math.min(1, Math.max(0, cm / maxCm)) * span;

    const padEndX = xOf(padW);
    const turnX = xOf(cm360);
    const halfX = xOf(cm360 * 0.5);

    const ticks = [];
    const tickStep = Math.max(10, Math.ceil(maxCm / 100) * 10);
    for (let i = 0; i <= 10; i++) {
      const cm = i * tickStep;
      if (cm > maxCm) break;
      const x = xOf(cm);
      ticks.push(`
        <line x1="${x}" y1="62" x2="${x}" y2="70" stroke="rgba(148,163,184,0.45)" stroke-width="1"/>
        <text x="${x}" y="84" fill="#64748b" font-size="11" text-anchor="middle" font-family="Consolas,monospace">${cm}cm</text>
      `);
    }

    const proMarkers = proBenchmarks
      .filter((p) => p.cm_360 <= maxCm)
      .map((p, idx) => {
        const x = xOf(p.cm_360);
        const yOff = idx % 2 === 0 ? 104 : 120;
        return `
          <line x1="${x}" y1="54" x2="${x}" y2="${yOff - 10}" stroke="rgba(148,163,184,0.35)" stroke-dasharray="2,2"/>
          <circle cx="${x}" cy="58" r="3" fill="#94a3b8"/>
          <text x="${x}" y="${yOff}" fill="#94a3b8" font-size="10.5" text-anchor="middle">${SensAPI.esc(p.name)} (${p.edpi})</text>
        `;
      })
      .join("");

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">
        <!-- 鼠标垫范围背景 -->
        <rect x="${L}" y="42" width="${Math.max(4, padEndX - L)}" height="20" rx="6" fill="rgba(34,211,238,0.12)" stroke="rgba(34,211,238,0.4)"/>
        <text x="${padEndX}" y="34" fill="#67e8f9" font-size="11" text-anchor="end">你的垫宽 ${padW} cm</text>

        <!-- 当前 180° 与 360° 行程条 -->
        <rect x="${L}" y="46" width="${Math.max(4, turnX - L)}" height="12" rx="4" fill="url(#sensBarGrad)"/>
        <line x1="${halfX}" y1="38" x2="${halfX}" y2="66" stroke="#22d3ee" stroke-width="2"/>
        <text x="${halfX}" y="20" fill="#67e8f9" font-size="11" text-anchor="middle">180° (${(cm360 * 0.5).toFixed(1)}cm)</text>

        <line x1="${turnX}" y1="34" x2="${turnX}" y2="68" stroke="#f59e0b" stroke-width="2.5"/>
        <circle cx="${turnX}" cy="52" r="5" fill="#f59e0b"/>
        <text x="${Math.min(W - 48, Math.max(48, turnX))}" y="20" fill="#fcd34d" font-size="11.5" font-weight="700" text-anchor="middle">360° (${cm360.toFixed(1)}cm)</text>

        ${ticks.join("")}
        ${proMarkers}

        <defs>
          <linearGradient id="sensBarGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#22d3ee"/>
            <stop offset="65%" stop-color="#f59e0b"/>
            <stop offset="100%" stop-color="#f97316"/>
          </linearGradient>
        </defs>
      </svg>
    `;
    document.getElementById("cs2RulerHint").textContent =
      cm360 <= padW
        ? `当前一划全垫可转 ${result.mousepad.turns_per_pad} 圈`
        : `当前需抬鼠，全垫一次最多转 ${Math.round(result.mousepad.turns_per_pad * 360)}°`;
  }

  function updateUI(res) {
    state.lastResult = res;
    state.zoom_ratio = res.zoom_ratio;
    document.getElementById("cs2ZoomInput").value = res.zoom_ratio;

    document.getElementById("kpiEdpi").textContent = res.basic.edpi.toFixed(0);
    document.getElementById("kpiStyle").textContent = res.basic.style_label;
    document.getElementById("kpiCm").textContent = res.basic.cm_360.toFixed(2);
    document.getElementById("kpiIn").textContent = `${res.basic.in_360.toFixed(2)} in / 360°`;
    document.getElementById("kpiPadPct").textContent = res.mousepad.pad_360_pct.toFixed(1);
    document.getElementById("kpiTurnsPerPad").textContent = `${res.mousepad.turns_per_pad} 圈 / 垫宽`;
    document.getElementById("kpiPxCount").textContent = res.pixel_skip.pixels_per_count.toFixed(2);
    document.getElementById("kpiPxBadge").innerHTML = `<span class="badge badge-${res.pixel_skip.status}">${SensAPI.esc(res.pixel_skip.label)}</span>`;

    document.getElementById("cs2ConsoleCmd").textContent = res.console_cmd;
    document.getElementById("cs2SnippetBox").value = res.autoexec_snippet;

    // 诊断框
    const stretchBtn = document.getElementById("cs2ApplyVisualYawBtn");
    stretchBtn.classList.toggle("hidden", !res.stretch.is_stretched);

    const diagBox = document.getElementById("cs2DiagBox");
    diagBox.innerHTML = `
      <div class="notice ${res.pixel_skip.status === "warning" ? "amber" : "emerald"}">
        <strong>像素跳格：</strong>${SensAPI.esc(res.pixel_skip.advice)}
      </div>
      <div class="notice ${res.stretch.is_stretched ? "amber" : ""}">
        <strong>拉伸与 m_yaw：</strong>${SensAPI.esc(res.stretch.advice)}
      </div>
      <div class="card-hint mono">
        实际视野 HFOV ${res.fov.actual_hfov}° / VFOV ${res.fov.actual_vfov}° · 每度计数 ${(res.basic.counts_360 / 360).toFixed(2)} cnt/°
      </div>
    `;

    // 倍镜表
    const scopesBody = document.getElementById("cs2ScopesBody");
    scopesBody.innerHTML = res.scopes
      .map(
        (s) => `
        <tr>
          <td><strong>${SensAPI.esc(s.name)}</strong></td>
          <td class="mono">${s.actual_hfov}°</td>
          <td class="mono">${s.scoped_cm_360.toFixed(2)} cm</td>
          <td><button class="btn btn-xs btn-ghost mono" data-set-zoom="${s.mdh_0_ratio}">${s.mdh_0_ratio.toFixed(6)}</button></td>
          <td><button class="btn btn-xs btn-ghost mono" data-set-zoom="${s.mdv_100_ratio}">${s.mdv_100_ratio.toFixed(6)}</button></td>
        </tr>
      `
      )
      .join("");
    scopesBody.querySelectorAll("[data-set-zoom]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.zoom_ratio = parseFloat(btn.dataset.setZoom);
        state.zoom_mode = "custom";
        document.getElementById("cs2ZoomInput").value = state.zoom_ratio;
        syncZoomActive();
        scheduleAnalyze();
      });
    });

    // 跨 DPI 等价表
    const eqBody = document.getElementById("cs2DpiEqBody");
    eqBody.innerHTML = res.dpi_equivalents
      .map(
        (eq) => `
        <tr class="${eq.is_current ? "highlight-row" : ""}">
          <td class="mono"><strong>${eq.dpi} DPI</strong></td>
          <td class="mono">${eq.sensitivity.toFixed(4)}</td>
          <td>${eq.is_current ? '<span class="badge badge-amber">当前</span>' : '<span class="card-hint">无损等价</span>'}</td>
          <td>${eq.is_current ? "-" : `<button class="btn btn-xs btn-ghost" data-eq-dpi="${eq.dpi}">切换</button>`}</td>
        </tr>
      `
      )
      .join("");
    eqBody.querySelectorAll("[data-eq-dpi]").forEach((btn) => {
      btn.addEventListener("click", () => switchDpiKeepEdpi(parseFloat(btn.dataset.eqDpi)));
    });

    renderRulerSvg(res);

    // 同步一份到全局共享基准（供 PSA/换算/总表读取）
    if (window.SensApp) {
      window.SensApp.onCs2Updated({
        dpi: state.dpi,
        sensitivity: state.sensitivity,
        cm_360: res.basic.cm_360,
        m_yaw: state.m_yaw,
        zoom_ratio: res.zoom_ratio,
      });
    }
  }

  async function analyze() {
    clearTimeout(timer);
    const revision = ++analysisRevision;
    setResultReady(false);
    try {
      const res = await SensAPI.post("/api/cs2/analyze", {
        dpi: state.dpi,
        sensitivity: state.sensitivity,
        zoom_ratio: state.zoom_ratio,
        zoom_mode: state.zoom_mode,
        m_yaw: state.m_yaw,
        res_w: state.res_w,
        res_h: state.res_h,
        aspect_mode: state.aspect_mode,
        monitor_ar: state.monitor_ar,
        pad_width_cm: state.pad_width_cm,
      });
      if (revision !== analysisRevision) return;
      updateUI(res);
      setResultReady(true);
    } catch (err) {
      if (revision === analysisRevision) SensAPI.toast(err.message, "err");
    }
  }

  async function detectCfgAndOfferImport() {
    try {
      const info = await SensAPI.get("/api/cs2/detect-cfg");
      state.cfgInfo = info;
      const notice = document.getElementById("cs2CfgNotice");
      notice.classList.remove("hidden", "amber", "emerald");
      if (!info.found) {
        notice.classList.add("amber");
        notice.textContent = "未自动检测到本机 CS2 game\\csgo\\cfg 目录（可能尚未安装或 Steam 在自定义位置）。你仍可一键复制命令使用。";
        return;
      }
      const m = info.merged || {};
      const hasValues = Object.keys(m).length > 0;
      notice.classList.add("emerald");
      notice.innerHTML = `已检测到 CS2 目录：<span class="mono">${SensAPI.esc(info.cfg_dir)}</span>` +
        (hasValues ? `<br/>读取到配置：${Object.entries(m).map(([k, v]) => `<span class="mono">${SensAPI.esc(k)}=${v}</span>`).join(" · ")}` : `<br/>未在 autoexec.cfg / senscore_cs2.cfg 中发现灵敏度指令，可直接导出独立文件。`);

      if (hasValues) {
        const ok = await SensAPI.confirmModal(
          "导入本地 CS2 参数",
          `检测到以下参数：<br/><span class="mono">${Object.entries(m).map(([k, v]) => `${SensAPI.esc(k)} = ${v}`).join("<br/>")}</span><br/><br/>是否一键导入到工作台？`,
          "导入参数"
        );
        if (ok) {
          if (m.sensitivity) {
            state.sensitivity = m.sensitivity;
            document.getElementById("cs2SensInput").value = m.sensitivity;
            document.getElementById("cs2SensRange").value = Math.min(5, Math.max(0.1, m.sensitivity));
          }
          if (m.zoom_sensitivity_ratio) {
            state.zoom_ratio = m.zoom_sensitivity_ratio;
            state.zoom_mode = "custom";
            document.getElementById("cs2ZoomInput").value = m.zoom_sensitivity_ratio;
            syncZoomActive();
          }
          if (m.m_yaw) {
            state.m_yaw = m.m_yaw;
            document.getElementById("cs2MyawInput").value = m.m_yaw;
          }
          SensAPI.toast("已导入本机 CS2 参数", "ok");
          analyze();
        }
      }
    } catch (err) {
      SensAPI.toast(err.message, "err");
    }
  }

  async function exportCfg() {
    const result = state.lastResult;
    if (!result) return;
    let info = state.cfgInfo;
    if (!info) {
      try {
        info = await SensAPI.get("/api/cs2/detect-cfg");
        state.cfgInfo = info;
      } catch (_) {}
    }
    if (!info || !info.found) {
      SensAPI.toast("未检测到本机 CS2 cfg 目录，请先复制控制台命令使用", "err");
      return;
    }
    if (result !== state.lastResult) return;
    const ok = await SensAPI.confirmModal(
      "安全导出 senscore_cs2.cfg",
      `将仅在以下目录创建/更新独立文件 <strong>senscore_cs2.cfg</strong>（<span style="color:#6ee7b7">绝不修改您的 autoexec.cfg</span>）：<br/><br/><span class="mono">${SensAPI.esc(info.cfg_dir)}\\senscore_cs2.cfg</span><br/><br/>内容：<br/><span class="mono">${SensAPI.esc(state.lastResult.console_cmd)}</span>`,
      "确认导出"
    );
    if (!ok) return;
    try {
      const out = await SensAPI.post("/api/cs2/export-cfg", {
        cfg_dir: info.cfg_dir,
        sensitivity: result.sensitivity,
        zoom_ratio: result.zoom_ratio,
        m_yaw: result.m_yaw,
      });
      const notice = document.getElementById("cs2CfgNotice");
      notice.classList.remove("hidden", "amber");
      notice.classList.add("emerald");
      notice.innerHTML = `已导出至 <span class="mono">${SensAPI.esc(out.path)}</span>。在 CS2 控制台输入 <strong class="mono">${SensAPI.esc(out.console_load_cmd)}</strong> 或在启动项添加 <strong class="mono">${SensAPI.esc(out.launch_option)}</strong> 即可生效。`;
      SensAPI.toast("导出 senscore_cs2.cfg 成功", "ok");
    } catch (err) {
      SensAPI.toast(err.message, "err");
    }
  }

  async function saveAsProfile() {
    if (!state.lastResult) return;
    const name = window.prompt("请输入手感档位名称：", `CS2 档位 (${state.dpi}×${state.sensitivity})`);
    if (!name || !name.trim()) return;
    try {
      await SensAPI.post("/api/profiles", {
        name: name.trim(),
        game_id: "cs2",
        dpi: state.dpi,
        sensitivity: state.sensitivity,
        zoom_ratio: state.zoom_ratio,
        zoom_mode: state.zoom_mode,
        m_yaw: state.m_yaw,
        res_w: state.res_w,
        res_h: state.res_h,
        aspect_mode: state.aspect_mode,
        cm_360: state.lastResult.basic.cm_360,
        edpi: state.lastResult.basic.edpi,
        note: `zoom_ratio=${state.zoom_ratio} | ${resPresets.find((p) => p.id === state.res_preset_id)?.label || ""}`,
      });
      SensAPI.toast("已保存并设为下次启动的默认档位", "ok");
      if (window.ProfilesView) window.ProfilesView.reload();
    } catch (err) {
      SensAPI.toast(err.message, "err");
    }
  }

  function applySettings({ dpi, sensitivity, zoom_ratio, zoom_mode, m_yaw, pad_width_cm, res_w, res_h, aspect_mode }) {
    if (res_w && res_h && aspect_mode) {
      const preset = resPresets.find((p) =>
        p.res_w === res_w && p.res_h === res_h && p.aspect_mode === aspect_mode
      );
      const select = document.getElementById("cs2ResSelect");
      select.querySelector('[value="profile"]')?.remove();
      if (!preset) select.add(new Option(`${res_w}×${res_h}（${aspect_mode}）`, "profile"));
      state.res_preset_id = preset?.id || "profile";
      select.value = state.res_preset_id;
      Object.assign(state, { res_w, res_h, aspect_mode });
    }
    if (dpi) {
      state.dpi = dpi;
      document.getElementById("cs2DpiInput").value = dpi;
      syncDpiActive();
    }
    if (sensitivity) {
      state.sensitivity = sensitivity;
      document.getElementById("cs2SensInput").value = sensitivity;
      document.getElementById("cs2SensRange").value = Math.min(5, Math.max(0.1, sensitivity));
    }
    if (zoom_ratio) {
      state.zoom_ratio = zoom_ratio;
      document.getElementById("cs2ZoomInput").value = zoom_ratio;
    }
    if (zoom_mode) {
      state.zoom_mode = zoom_mode;
      syncZoomActive();
    }
    if (m_yaw) {
      state.m_yaw = m_yaw;
      document.getElementById("cs2MyawInput").value = m_yaw;
    }
    if (pad_width_cm) {
      state.pad_width_cm = pad_width_cm;
      document.getElementById("cs2PadInput").value = pad_width_cm;
      syncPadActive();
    }
    analyze();
  }

  function init(gamesResp, settings, activeProfile) {
    proBenchmarks = gamesResp.cs2_pro_benchmarks || [];
    resPresets = gamesResp.cs2_res_presets || [];
    if (settings && settings.dpi) state.dpi = settings.dpi;
    if (settings && settings.pad_width_cm) state.pad_width_cm = settings.pad_width_cm;
    renderShell();
    applySettings(activeProfile || {});
  }

  return {
    init,
    applySettings,
    getState: () => ({ ...state }),
  };
})();
