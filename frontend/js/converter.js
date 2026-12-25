/* 跨游戏无损灵敏度换算器 */

window.ConverterView = (function () {
  const state = {
    games: [],
    source_game_id: "cs2",
    target_game_id: "valorant",
    source_sens: 1.0,
    source_dpi: 800,
    target_dpi: 800,
    match_method: "360",
    source_mult: 0.02,
    target_mult: 0.02,
    source_fov: null,
    target_fov: null,
    lastResult: null,
  };

  function getGame(id) {
    return state.games.find((g) => g.id === id) || state.games[0];
  }

  function render() {
    const root = document.getElementById("view-converter");
    const opts = (selectedId) =>
      state.games
        .map((g) => `<option value="${SensAPI.esc(g.id)}" ${g.id === selectedId ? "selected" : ""}>${SensAPI.esc(g.name)}</option>`)
        .join("");

    const src = getGame(state.source_game_id);
    const dst = getGame(state.target_game_id);

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">跨游戏无损换算</h1>
          <p class="page-subtitle">支持 CS2 与 Valorant / R6S / Apex / OW2 / COD / 三角洲行动及自定义标定游戏双向精确转换</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-ghost" id="convSyncCs2Btn">从 CS2 工作台导入源参数</button>
          <button class="btn btn-amber" id="convSwapBtn">⇄ 互换源 / 目标</button>
        </div>
      </div>

      <div class="grid-2">
        <div class="card stack">
          <h2 class="card-title">源游戏设置</h2>
          <div class="field">
            <label>源游戏</label>
            <select class="select" id="convSrcGame">${opts(state.source_game_id)}</select>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>源 DPI</label>
              <input class="input mono" id="convSrcDpi" type="number" min="50" max="30000" step="50" value="${state.source_dpi}" />
            </div>
            <div class="field">
              <label>源灵敏度</label>
              <input class="input mono" id="convSrcSens" type="number" min="0.001" max="200" step="0.01" value="${state.source_sens}" />
            </div>
          </div>
          ${
            src && src.supports_multiplier_unit
              ? `<div class="field">
                   <label>R6S MultiplierUnit</label>
                   <select class="select mono" id="convSrcMult">
                     <option value="0.02" ${state.source_mult === 0.02 ? "selected" : ""}>0.02 (默认)</option>
                     <option value="0.002" ${state.source_mult === 0.002 ? "selected" : ""}>0.002 (精细档 ×10)</option>
                   </select>
                 </div>`
              : ""
          }
          <div class="field">
            <label>源 FOV（留空使用默认值 ${src ? src.default_fov : 90}°）</label>
            <input class="input mono" id="convSrcFov" type="number" min="50" max="150" step="1" placeholder="${src ? src.default_fov : 90}" value="${state.source_fov ?? ""}" />
          </div>
        </div>

        <div class="card stack">
          <h2 class="card-title">目标游戏与匹配准则</h2>
          <div class="field">
            <label>目标游戏</label>
            <select class="select" id="convDstGame">${opts(state.target_game_id)}</select>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>目标 DPI</label>
              <input class="input mono" id="convDstDpi" type="number" min="50" max="30000" step="50" value="${state.target_dpi}" />
            </div>
            <div class="field">
              <label>目标 FOV（默认 ${dst ? dst.default_fov : 103}°）</label>
              <input class="input mono" id="convDstFov" type="number" min="50" max="150" step="1" placeholder="${dst ? dst.default_fov : 103}" value="${state.target_fov ?? ""}" />
            </div>
          </div>
          ${
            dst && dst.supports_multiplier_unit
              ? `<div class="field">
                   <label>目标 R6S MultiplierUnit</label>
                   <select class="select mono" id="convDstMult">
                     <option value="0.02" ${state.target_mult === 0.02 ? "selected" : ""}>0.02 (默认)</option>
                     <option value="0.002" ${state.target_mult === 0.002 ? "selected" : ""}>0.002 (精细档 ×10)</option>
                   </select>
                 </div>`
              : ""
          }
          <div class="field">
            <label>对齐算法</label>
            <div class="segmented" id="convMatchSeg">
              <button class="seg-btn ${state.match_method === "360" ? "active" : ""}" data-m="360">cm/360° 无损</button>
              <button class="seg-btn ${state.match_method === "mdh_0" ? "active" : ""}" data-m="mdh_0">0% MDH 准星速度</button>
              <button class="seg-btn ${state.match_method === "mdh_100" ? "active" : ""}" data-m="mdh_100">100% MDH 边缘</button>
              <button class="seg-btn ${state.match_method === "mdv_100" ? "active" : ""}" data-m="mdv_100">100% MDV 垂直</button>
            </div>
          </div>
        </div>
      </div>

      <div class="convert-result-box mt-16" id="convResultBox">
        <div>
          <div class="kpi-label" style="color:#fde68a">推荐目标灵敏度</div>
          <div class="convert-target-num mono" id="convOutSens">--</div>
          <div class="kpi-sub mono" id="convOutMeta" style="color:#e2e8f0;margin-top:8px">计算中...</div>
        </div>
        <button class="btn btn-amber btn-lg" id="convCopyBtn">复制目标灵敏度</button>
      </div>

      <div id="convNoteBox" class="notice amber mt-12 hidden"></div>

      <div class="card mt-16" id="convScopesCard">
        <div class="card-title-row">
          <h2 class="card-title">目标游戏常用倍镜推荐</h2>
          <span class="card-hint">基于 0% MDH 准星中心切线速度对齐</span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>倍镜 / 武器</th>
                <th>推荐参数</th>
                <th>说明与开镜 360° 距离</th>
              </tr>
            </thead>
            <tbody id="convScopesBody"></tbody>
          </table>
        </div>
      </div>
    `;

    bindEvents();
    compute();
  }

  function bindEvents() {
    document.getElementById("convSrcGame").addEventListener("change", (e) => {
      state.source_game_id = e.target.value;
      state.source_fov = null;
      render();
    });
    document.getElementById("convDstGame").addEventListener("change", (e) => {
      state.target_game_id = e.target.value;
      state.target_fov = null;
      render();
    });
    document.getElementById("convSrcDpi").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      if (v > 0) { state.source_dpi = v; compute(); }
    });
    document.getElementById("convDstDpi").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      if (v > 0) { state.target_dpi = v; compute(); }
    });
    document.getElementById("convSrcSens").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      if (v > 0) { state.source_sens = v; compute(); }
    });
    document.getElementById("convSrcFov").addEventListener("input", (e) => {
      state.source_fov = e.target.value ? parseFloat(e.target.value) : null;
      compute();
    });
    document.getElementById("convDstFov").addEventListener("input", (e) => {
      state.target_fov = e.target.value ? parseFloat(e.target.value) : null;
      compute();
    });

    const srcMult = document.getElementById("convSrcMult");
    if (srcMult) {
      srcMult.addEventListener("change", () => {
        state.source_mult = parseFloat(srcMult.value);
        compute();
      });
    }
    const dstMult = document.getElementById("convDstMult");
    if (dstMult) {
      dstMult.addEventListener("change", () => {
        state.target_mult = parseFloat(dstMult.value);
        compute();
      });
    }

    document.getElementById("convMatchSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-m]");
      if (!btn) return;
      state.match_method = btn.dataset.m;
      document.querySelectorAll("#convMatchSeg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.m === state.match_method));
      compute();
    });

    document.getElementById("convSwapBtn").addEventListener("click", () => {
      const tmpId = state.source_game_id;
      state.source_game_id = state.target_game_id;
      state.target_game_id = tmpId;
      if (state.lastResult) {
        state.source_sens = state.lastResult.target_sensitivity;
      }
      const tmpDpi = state.source_dpi;
      state.source_dpi = state.target_dpi;
      state.target_dpi = tmpDpi;
      state.source_fov = null;
      state.target_fov = null;
      render();
    });

    document.getElementById("convSyncCs2Btn").addEventListener("click", () => {
      const cs2 = window.CS2Studio.getState();
      state.source_game_id = "cs2";
      state.source_dpi = cs2.dpi;
      state.target_dpi = cs2.dpi;
      state.source_sens = cs2.sensitivity;
      render();
      SensAPI.toast("已同步 CS2 工作台参数作为源基准", "ok");
    });

    document.getElementById("convCopyBtn").addEventListener("click", () => {
      if (state.lastResult) SensAPI.copyText(state.lastResult.target_sensitivity_display, "目标灵敏度");
    });
  }

  async function compute() {
    try {
      const res = await SensAPI.post("/api/convert", {
        source_game_id: state.source_game_id,
        target_game_id: state.target_game_id,
        source_sens: state.source_sens,
        source_dpi: state.source_dpi,
        target_dpi: state.target_dpi,
        match_method: state.match_method,
        source_fov: state.source_fov,
        target_fov: state.target_fov,
        source_mult: state.source_mult,
        target_mult: state.target_mult,
      });
      state.lastResult = res;
      document.getElementById("convOutSens").textContent = res.target_sensitivity_display;
      document.getElementById("convOutMeta").textContent =
        `${res.target_game_name} · ${res.target_metrics.cm_360.toFixed(2)} cm/360° · eDPI ${res.target_metrics.edpi.toFixed(1)} · 目标 HFOV ${res.target_metrics.actual_hfov}°`;

      const noteBox = document.getElementById("convNoteBox");
      if (res.target_note) {
        noteBox.classList.remove("hidden");
        noteBox.textContent = res.target_note;
      } else {
        noteBox.classList.add("hidden");
      }

      const scopesCard = document.getElementById("convScopesCard");
      const scopesBody = document.getElementById("convScopesBody");
      if (res.target_scopes && res.target_scopes.length > 0) {
        scopesCard.classList.remove("hidden");
        scopesBody.innerHTML = res.target_scopes
          .map(
            (s) => `
            <tr>
              <td><strong>${SensAPI.esc(s.name)}</strong></td>
              <td class="mono" style="color:var(--cyan)">${SensAPI.esc(s.recommended)}</td>
              <td class="card-hint">${SensAPI.esc(s.hint)}</td>
            </tr>
          `
          )
          .join("");
      } else {
        scopesCard.classList.add("hidden");
      }
    } catch (err) {
      SensAPI.toast(err.message, "err");
    }
  }

  function setTargetGame(gameId) {
    if (!state.games.some((g) => g.id === gameId)) return;
    state.target_game_id = gameId;
    render();
  }

  function updateGames(allGames) {
    state.games = allGames || [];
    render();
  }

  return { init: updateGames, updateGames, setTargetGame };
})();
