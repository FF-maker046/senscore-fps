/* PSA 7 轮科学找手感向导 */

window.PSAWizard = (function () {
  const state = {
    dpi: 800,
    m_yaw: 0.022,
    pad_width_cm: 45,
    mode: "pad", // "pad" | "sens"
    base_sens: null,
    round: null,
    history: [],
    snapshots: [], // 用于撤销上一步
    finished: null,
  };

  function render() {
    const root = document.getElementById("view-psa");
    if (!state.round && !state.finished) {
      root.innerHTML = `
        <div class="page-header">
          <div>
            <h1 class="page-title">PSA 7 轮科学找手感</h1>
            <p class="page-subtitle">通过经典二分逼近法（Perfect Sensitivity Approximation），7 轮快速锁定最契合你肌肉控制的 CS2 黄金灵敏度</p>
          </div>
        </div>

        <div class="grid-2">
          <div class="card stack">
            <h2 class="card-title">初始化起始基准</h2>
            <div class="segmented" id="psaModeSeg">
              <button class="seg-btn cyan ${state.mode === "pad" ? "active" : ""}" data-mode="pad">按鼠标垫宽度直算（推荐）</button>
              <button class="seg-btn cyan ${state.mode === "sens" ? "active" : ""}" data-mode="sens">从当前 CS2 参数开始</button>
            </div>

            <div class="grid-2">
              <div class="field">
                <label>鼠标 DPI</label>
                <input class="input mono" id="psaDpiInput" type="number" min="50" max="30000" step="50" value="${state.dpi}" />
              </div>
              <div class="field">
                <label>m_yaw</label>
                <input class="input mono" id="psaMyawInput" type="number" min="0.005" max="0.1" step="0.001" value="${state.m_yaw}" />
              </div>
            </div>

            <div class="field" id="psaPadWrap" style="${state.mode === "pad" ? "" : "display:none"}">
              <label>你的鼠标垫可用宽度 (cm，从左边缘划到右边缘刚好转 360° 的基准)</label>
              <input class="input mono" id="psaPadInput" type="number" min="20" max="120" step="1" value="${state.pad_width_cm}" />
            </div>

            <div class="field" id="psaSensWrap" style="${state.mode === "sens" ? "" : "display:none"}">
              <label>起始 CS2 sensitivity</label>
              <input class="input mono" id="psaBaseSensInput" type="number" min="0.05" max="10" step="0.01" value="${(window.CS2Studio?.getState().sensitivity || 1.0).toFixed(4)}" />
            </div>

            <div class="row-inline">
              <button class="btn btn-cyan btn-lg" id="psaStartBtn">开始第 1 / 7 轮测试</button>
              <button class="btn btn-ghost" id="psaUseCurrentBtn">同步 CS2 工作台 DPI</button>
            </div>
          </div>

          <div class="card stack">
            <h2 class="card-title">如何快速完成准确测试？</h2>
            <div class="notice">
              1. 进入 CS2 创意工坊练枪图（如 Aim Botz）或死亡竞赛热身。<br/>
              2. 每轮会给出 <strong>低敏</strong> 与 <strong>高敏</strong> 两个候选值，点卡片上的「复制命令」粘贴到 CS2 控制台。<br/>
              3. 分别体验 1~2 分钟的 <strong>跟枪移动目标</strong> 与 <strong>左右转身拉枪</strong>，选择更稳、更跟手的那一个。<br/>
              4. 7 轮收敛结束后即可一键应用回 CS2 工作台并保存为个人档案。
            </div>
            <div id="psaHistoryMini"></div>
          </div>
        </div>
      `;
      bindInitEvents();
      loadHistory();
      return;
    }

    if (state.finished) {
      root.innerHTML = `
        <div class="page-header">
          <div>
            <h1 class="page-title">PSA 7 轮测试完成！</h1>
            <p class="page-subtitle">已为你收敛出最契合当前 DPI 与鼠标垫范围的黄金 CS2 灵敏度</p>
          </div>
          <div class="header-actions">
            <button class="btn btn-ghost" id="psaRestartBtn">重新开始测试</button>
          </div>
        </div>

        <div class="convert-result-box mb-12">
          <div>
            <div class="kpi-label" style="color:#fde68a">推荐黄金 CS2 sensitivity</div>
            <div class="convert-target-num mono">${state.finished.final_sens.toFixed(4)}</div>
            <div class="kpi-sub mono" style="color:#e2e8f0;margin-top:8px">
              DPI ${state.dpi} · eDPI ${state.finished.final_edpi} · ${state.finished.final_cm_360} cm/360°
            </div>
          </div>
          <div class="row-inline">
            <button class="btn btn-ghost" id="psaCopyFinalBtn">复制命令</button>
            <button class="btn btn-emerald" id="psaSaveFinalBtn">保存至手感库</button>
            <button class="btn btn-amber btn-lg" id="psaApplyToCs2Btn">一键应用到 CS2 工作台</button>
          </div>
        </div>

        <div class="card mt-16">
          <div class="card-title-row">
            <h2 class="card-title">7 轮二分收敛轨迹图</h2>
            <span class="card-hint">展示低敏 / 高敏区间逐步收窄至黄金值</span>
          </div>
          <div id="psaChartSvg"></div>
        </div>
      `;
      renderChart();
      document.getElementById("psaRestartBtn").addEventListener("click", resetWizard);
      document.getElementById("psaCopyFinalBtn").addEventListener("click", () => {
        SensAPI.copyText(`sensitivity ${state.finished.final_sens.toFixed(4)}`, " PSA 推荐命令");
      });
      document.getElementById("psaSaveFinalBtn").addEventListener("click", async () => {
        try {
          await SensAPI.post("/api/profiles", {
            name: `PSA 7轮推荐 (${state.dpi}×${state.finished.final_sens.toFixed(3)})`,
            game_id: "cs2",
            dpi: state.dpi,
            sensitivity: state.finished.final_sens,
            m_yaw: state.m_yaw,
            cm_360: state.finished.final_cm_360,
            edpi: state.finished.final_edpi,
            note: "由 PSA 7 轮二分逼近收敛生成",
          });
          SensAPI.toast("已保存至个人手感库", "ok");
          window.ProfilesView?.reload();
        } catch (err) {
          SensAPI.toast(err.message, "err");
        }
      });
      document.getElementById("psaApplyToCs2Btn").addEventListener("click", () => {
        window.CS2Studio.applySettings({
          dpi: state.dpi,
          sensitivity: state.finished.final_sens,
          m_yaw: state.m_yaw,
        });
        window.SensApp.switchView("view-cs2");
        SensAPI.toast("已将 PSA 黄金灵敏度应用到 CS2 工作台", "ok");
      });
      return;
    }

    const r = state.round;
    const pct = Math.round((r.round_index / r.total_rounds) * 100);
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">第 ${r.round_number} / ${r.total_rounds} 轮测试</h1>
          <p class="page-subtitle">当前基准：<span class="mono">${r.base.sensitivity.toFixed(4)}</span>（eDPI ${r.base.edpi} / ${r.base.cm_360} cm/360°）</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-amber" id="psaArenaTrialBtn">🎯 进入 3D 靶场 AB 盲测本轮 (Q秒切)</button>
          <button class="btn btn-ghost" id="psaUndoBtn" ${state.snapshots.length === 0 ? "disabled" : ""}>撤销上一轮</button>
          <button class="btn btn-ghost" id="psaRestartBtn">重置</button>
        </div>
      </div>

      <div style="height:6px;background:#1e293b;border-radius:99px;overflow:hidden;margin-bottom:18px">
        <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#22d3ee,#f59e0b);transition:width 0.25s ease"></div>
      </div>

      <div class="psa-pair">
        <div class="psa-choice-card">
          <div class="row-inline" style="justify-content:space-between">
            <span class="badge badge-cyan">低敏候选 (×${r.low.factor.toFixed(2)})</span>
            <button class="btn btn-xs btn-ghost" id="psaCopyLowBtn">复制 CS2 命令</button>
          </div>
          <div class="psa-sens-big mono">${r.low.sensitivity.toFixed(4)}</div>
          <div class="kpi-sub mono">eDPI ${r.low.edpi} · ${r.low.cm_360} cm/360°</div>
          <div class="cmd-box"><code class="mono">${r.low.console_cmd}</code></div>
          <button class="btn btn-cyan btn-lg" id="psaPickLowBtn">这个更稳、更顺手</button>
        </div>

        <div class="psa-choice-card">
          <div class="row-inline" style="justify-content:space-between">
            <span class="badge badge-amber">高敏候选 (×${r.high.factor.toFixed(2)})</span>
            <button class="btn btn-xs btn-ghost" id="psaCopyHighBtn">复制 CS2 命令</button>
          </div>
          <div class="psa-sens-big mono">${r.high.sensitivity.toFixed(4)}</div>
          <div class="kpi-sub mono">eDPI ${r.high.edpi} · ${r.high.cm_360} cm/360°</div>
          <div class="cmd-box"><code class="mono">${r.high.console_cmd}</code></div>
          <button class="btn btn-amber btn-lg" id="psaPickHighBtn">这个更灵、更跟手</button>
        </div>
      </div>

      <div class="card mt-16">
        <div class="card-title-row">
          <h2 class="card-title">实时收敛轨迹</h2>
          <span class="card-hint">已完成 ${state.history.length} 轮</span>
        </div>
        <div id="psaChartSvg"></div>
      </div>
    `;

    renderChart();
    document.getElementById("psaArenaTrialBtn").addEventListener("click", () => {
      if (!window.Arena3D || !window.Arena3D.startPsaTrial) {
        SensAPI.toast("3D 靶场尚未就绪", "err");
        return;
      }
      window.Arena3D.startPsaTrial({
        roundNumber: r.round_number,
        totalRounds: r.total_rounds,
        low: r.low,
        high: r.high,
        dpi: state.dpi,
        mYaw: state.m_yaw,
        onChoose: (choice) => step(choice),
      });
    });
    document.getElementById("psaCopyLowBtn").addEventListener("click", () => SensAPI.copyText(r.low.console_cmd, "低敏命令"));
    document.getElementById("psaCopyHighBtn").addEventListener("click", () => SensAPI.copyText(r.high.console_cmd, "高敏命令"));
    document.getElementById("psaPickLowBtn").addEventListener("click", () => step("low"));
    document.getElementById("psaPickHighBtn").addEventListener("click", () => step("high"));
    document.getElementById("psaUndoBtn").addEventListener("click", undo);
    document.getElementById("psaRestartBtn").addEventListener("click", resetWizard);
  }

  function bindInitEvents() {
    document.getElementById("psaModeSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mode]");
      if (!btn) return;
      state.mode = btn.dataset.mode;
      document.querySelectorAll("#psaModeSeg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === state.mode));
      document.getElementById("psaPadWrap").style.display = state.mode === "pad" ? "" : "none";
      document.getElementById("psaSensWrap").style.display = state.mode === "sens" ? "" : "none";
    });

    document.getElementById("psaUseCurrentBtn").addEventListener("click", () => {
      const cs2 = window.CS2Studio.getState();
      state.dpi = cs2.dpi;
      state.m_yaw = cs2.m_yaw;
      state.pad_width_cm = cs2.pad_width_cm;
      document.getElementById("psaDpiInput").value = cs2.dpi;
      document.getElementById("psaMyawInput").value = cs2.m_yaw;
      document.getElementById("psaPadInput").value = cs2.pad_width_cm;
      document.getElementById("psaBaseSensInput").value = cs2.sensitivity.toFixed(4);
      SensAPI.toast("已同步 CS2 工作台当前参数", "ok");
    });

    document.getElementById("psaStartBtn").addEventListener("click", async () => {
      state.dpi = parseFloat(document.getElementById("psaDpiInput").value) || 800;
      state.m_yaw = parseFloat(document.getElementById("psaMyawInput").value) || 0.022;
      state.pad_width_cm = parseFloat(document.getElementById("psaPadInput").value) || 45;
      const baseSens = parseFloat(document.getElementById("psaBaseSensInput").value) || 1.0;
      try {
        const res = await SensAPI.post("/api/psa/init", {
          mode: state.mode,
          dpi: state.dpi,
          pad_width_cm: state.pad_width_cm,
          base_sens: state.mode === "sens" ? baseSens : null,
          m_yaw: state.m_yaw,
        });
        state.base_sens = res.base_sens;
        state.round = res.round;
        state.history = [];
        state.snapshots = [];
        state.finished = null;
        render();
      } catch (err) {
        SensAPI.toast(err.message, "err");
      }
    });
  }

  async function step(choice) {
    const r = state.round;
    if (!r) return;
    state.snapshots.push({
      base_sens: state.base_sens,
      round: state.round,
      history: [...state.history],
    });
    const entry = {
      round: r.round_number,
      base: r.base.sensitivity,
      low: r.low.sensitivity,
      high: r.high.sensitivity,
      choice,
      picked: choice === "low" ? r.low.sensitivity : r.high.sensitivity,
    };
    const nextHist = [...state.history, entry];
    try {
      const res = await SensAPI.post("/api/psa/step", {
        base_sens: state.base_sens,
        round_index: r.round_index,
        choice,
        dpi: state.dpi,
        m_yaw: state.m_yaw,
        history: nextHist,
      });
      state.history = nextHist;
      if (res.is_finished) {
        state.round = null;
        state.finished = res;
        SensAPI.toast(`PSA 收敛完成！推荐 ${res.final_sens.toFixed(4)}`, "ok");
      } else {
        state.base_sens = res.base_sens;
        state.round = res.round;
      }
      render();
      return res;
    } catch (err) {
      state.snapshots.pop();
      SensAPI.toast(err.message, "err");
      return null;
    }
  }

  function undo() {
    const snap = state.snapshots.pop();
    if (!snap) return;
    state.base_sens = snap.base_sens;
    state.round = snap.round;
    state.history = snap.history;
    state.finished = null;
    render();
  }

  function resetWizard() {
    state.base_sens = null;
    state.round = null;
    state.history = [];
    state.snapshots = [];
    state.finished = null;
    render();
  }

  function renderChart() {
    const box = document.getElementById("psaChartSvg");
    if (!box) return;
    const hist = state.history;
    if (hist.length === 0) {
      box.innerHTML = `<div class="card-hint">完成第 1 轮选择后将绘制收敛曲线。</div>`;
      return;
    }
    const W = 820;
    const H = 190;
    const L = 52;
    const R = 28;
    const T = 20;
    const B = 32;
    const vals = [];
    hist.forEach((h) => vals.push(h.low, h.high, h.base));
    if (state.finished) vals.push(state.finished.final_sens);
    const minV = Math.min(...vals) * 0.94;
    const maxV = Math.max(...vals) * 1.06;
    const spanV = Math.max(0.01, maxV - minV);
    const xOf = (i) => L + (i / 6) * (W - L - R);
    const yOf = (v) => T + (1 - (v - minV) / spanV) * (H - T - B);

    const bars = hist
      .map((h, i) => {
        const x = xOf(i);
        return `
          <line x1="${x}" y1="${yOf(h.high)}" x2="${x}" y2="${yOf(h.low)}" stroke="rgba(148,163,184,0.4)" stroke-width="5" stroke-linecap="round"/>
          <circle cx="${x}" cy="${yOf(h.picked)}" r="4.5" fill="${h.choice === "low" ? "#22d3ee" : "#f59e0b"}"/>
          <text x="${x}" y="${H - 10}" fill="#64748b" font-size="11" text-anchor="middle">R${h.round}</text>
        `;
      })
      .join("");

    const linePts = hist.map((h, i) => `${xOf(i)},${yOf(h.base)}`).join(" ");
    const finalDot = state.finished
      ? `<circle cx="${xOf(Math.min(6, hist.length - 1))}" cy="${yOf(state.finished.final_sens)}" r="6" fill="#10b981" stroke="#fff" stroke-width="1.5"/>`
      : "";

    box.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">
        <line x1="${L}" y1="${yOf(minV)}" x2="${W - R}" y2="${yOf(minV)}" stroke="rgba(148,163,184,0.12)"/>
        <line x1="${L}" y1="${yOf(maxV)}" x2="${W - R}" y2="${yOf(maxV)}" stroke="rgba(148,163,184,0.12)"/>
        <text x="${L - 8}" y="${yOf(maxV) + 4}" fill="#64748b" font-size="10.5" text-anchor="end" font-family="Consolas,monospace">${maxV.toFixed(2)}</text>
        <text x="${L - 8}" y="${yOf(minV) + 4}" fill="#64748b" font-size="10.5" text-anchor="end" font-family="Consolas,monospace">${minV.toFixed(2)}</text>
        ${bars}
        <polyline fill="none" stroke="#e2e8f0" stroke-width="2" points="${linePts}"/>
        ${finalDot}
      </svg>
    `;
  }

  async function loadHistory() {
    const box = document.getElementById("psaHistoryMini");
    if (!box) return;
    try {
      const res = await SensAPI.get("/api/psa/history");
      const list = (res.sessions || []).slice(0, 4);
      if (list.length === 0) {
        box.innerHTML = "";
        return;
      }
      box.innerHTML = `
        <div class="card-hint" style="margin-bottom:6px">最近完成记录</div>
        ${list
          .map(
            (s) => `<div class="notice" style="padding:7px 10px;margin-bottom:6px;display:flex;justify-content:space-between">
              <span class="mono">DPI ${s.dpi} → <strong>${Number(s.final_sens).toFixed(4)}</strong></span>
              <span class="mono" style="color:var(--text-dim)">${s.final_cm_360} cm/360°</span>
            </div>`
          )
          .join("")}
      `;
    } catch (_) {}
  }

  function init(settings) {
    if (settings && settings.dpi) state.dpi = settings.dpi;
    if (settings && settings.m_yaw) state.m_yaw = settings.m_yaw;
    if (settings && settings.pad_width_cm) state.pad_width_cm = settings.pad_width_cm;
    render();
  }

  return { init, render };
})();
