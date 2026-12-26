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
    source_ar: 16 / 9,
    target_ar: 16 / 9,
    source_m_yaw: 0.022,
    target_m_yaw: 0.022,
    lastResult: null,
  };
  let revision = 0;
  const aspectRatios = [["16:9", 16/9], ["4:3", 4/3], ["16:10", 16/10], ["5:4", 5/4], ["21:9", 21/9]];

  function getGame(id) {
    return state.games.find((g) => g.id === id) || state.games[0];
  }

  function viewFields(side, game) {
    const prefix = side === "source" ? "convSrc" : "convDst";
    const ratio = state[`${side}_ar`];
    const options = aspectRatios.slice();
    if (!options.some(([, value]) => value === ratio)) options.push([`${ratio.toFixed(3)}:1`, ratio]);
    return `
      <div class="grid-2 convert-fields">
        <div class="field">
          <label for="${prefix}Ar">渲染画面比例</label>
          <select class="select mono" id="${prefix}Ar">
            ${options.map(([label, value]) => `<option value="${value}" ${ratio === value ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </div>
        ${game.supports_m_yaw ? `
          <div class="field">
            <label for="${prefix}Yaw">水平系数 m_yaw</label>
            <input class="input mono" id="${prefix}Yaw" type="number" min="0.00001" step="0.0005" value="${state[side + "_m_yaw"]}" />
          </div>` : ""}
      </div>`;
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
          <h1 class="page-title">跨游戏灵敏度换算</h1>
          <p class="page-subtitle">比较两款游戏的转身距离，预览按游戏滑块步长取整后的误差。</p>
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
          <div class="grid-2 convert-fields">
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
            <label for="convSrcFov">源 FOV（留空使用默认值 ${src.default_fov}°）</label>
            <input class="input mono" id="convSrcFov" type="number" min="2" max="178" step="1" placeholder="${src.default_fov}" value="${state.source_fov ?? ""}" />
          </div>
          ${viewFields("source", src)}
        </div>

        <div class="card stack">
          <h2 class="card-title">目标游戏与匹配准则</h2>
          <div class="field">
            <label>目标游戏</label>
            <select class="select" id="convDstGame">${opts(state.target_game_id)}</select>
          </div>
          <div class="grid-2 convert-fields">
            <div class="field">
              <label>目标 DPI</label>
              <input class="input mono" id="convDstDpi" type="number" min="50" max="30000" step="50" value="${state.target_dpi}" />
            </div>
            <div class="field">
              <label>目标 FOV（默认 ${dst ? dst.default_fov : 103}°）</label>
              <input class="input mono" id="convDstFov" type="number" min="2" max="178" step="1" placeholder="${dst.default_fov}" value="${state.target_fov ?? ""}" />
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
          ${viewFields("target", dst)}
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
        <div class="convert-option">
          <div class="card-title-row">
            <strong>换算目标值</strong>
            <button class="btn btn-xs btn-amber" id="convCopyBtn" disabled>复制目标值</button>
          </div>
          <div class="convert-target-num mono" id="convOutSens">--</div>
          <div class="convert-meta" id="convOutMeta" aria-live="polite">计算中…</div>
        </div>
        <div class="convert-option">
          <div class="card-title-row">
            <strong id="convStepLabel">滑块参考值</strong>
            <button class="btn btn-xs btn-cyan" id="convStepCopyBtn" disabled>复制滑块值</button>
          </div>
          <div class="convert-target-num mono" id="convStepSens">--</div>
          <div class="convert-meta" id="convStepMeta"></div>
        </div>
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

  function changeGame(side, id) {
    state[side + "_game_id"] = id;
    state[side + "_fov"] = null;
    state[side + "_m_yaw"] = getGame(id).default_m_yaw || 0.022;
    state[side + "_mult"] = getGame(id).default_multiplier_unit || 0.02;
  }

  function bindEvents() {
    document.getElementById("convSrcGame").addEventListener("change", (e) => {
      changeGame("source", e.target.value);
      render();
    });
    document.getElementById("convDstGame").addEventListener("change", (e) => {
      changeGame("target", e.target.value);
      render();
    });
    const fields = { Dpi: "dpi", Sens: "sens", Fov: "fov", Ar: "ar", Yaw: "m_yaw", Mult: "mult" };
    for (const [prefix, side] of [["convSrc", "source"], ["convDst", "target"]]) {
      for (const [suffix, key] of Object.entries(fields)) {
        const input = document.getElementById(prefix + suffix);
        if (!input) continue;
        input.addEventListener(input.tagName === "SELECT" ? "change" : "input", () => {
          state[side + "_" + key] = input.value === "" ? null : Number(input.value);
          compute();
        });
      }
    }

    document.getElementById("convMatchSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-m]");
      if (!btn) return;
      state.match_method = btn.dataset.m;
      document.querySelectorAll("#convMatchSeg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.m === state.match_method));
      compute();
    });

    document.getElementById("convSwapBtn").addEventListener("click", () => {
      if (!state.lastResult) return;
      state.source_sens = Number(state.lastResult.target_metrics.sensitivity.toPrecision(12));
      for (const key of ["game_id", "dpi", "fov", "ar", "m_yaw", "mult"]) {
        const src = "source_" + key;
        const dst = "target_" + key;
        [state[src], state[dst]] = [state[dst], state[src]];
      }
      render();
    });

    document.getElementById("convSyncCs2Btn").addEventListener("click", () => {
      const cs2 = window.CS2Studio.getState();
      changeGame("source", "cs2");
      state.source_dpi = cs2.dpi;
      state.source_sens = cs2.sensitivity;
      state.source_m_yaw = cs2.m_yaw;
      state.source_ar = cs2.res_w / cs2.res_h;
      render();
      SensAPI.toast("已同步 CS2 工作台参数作为源基准", "ok");
    });

    document.getElementById("convCopyBtn").addEventListener("click", () => {
      if (state.lastResult) SensAPI.copyText(state.lastResult.target_sensitivity_display, "目标灵敏度");
    });
    document.getElementById("convStepCopyBtn").addEventListener("click", () => {
      if (state.lastResult) SensAPI.copyText(String(state.lastResult.step_match.sensitivity), "滑块参考值");
    });
  }

  async function compute() {
    const requestId = ++revision;
    state.lastResult = null;
    const actions = ["convCopyBtn", "convStepCopyBtn", "convSwapBtn"].map((id) => document.getElementById(id));
    actions.forEach((button) => { button.disabled = true; });
    document.getElementById("convOutSens").textContent = "--";
    document.getElementById("convStepSens").textContent = "--";
    document.getElementById("convStepMeta").textContent = "";
    document.getElementById("convOutMeta").textContent = "计算中…";
    document.getElementById("convNoteBox").classList.add("hidden");
    document.getElementById("convScopesCard").classList.add("hidden");
    try {
      if (![state.source_dpi, state.target_dpi, state.source_sens, state.source_m_yaw, state.target_m_yaw].every((n) => n > 0)) {
        throw new Error("DPI、灵敏度和水平系数均需大于 0。");
      }
      if ([state.source_fov, state.target_fov].some((fov) => fov !== null && !(fov > 1 && fov < 179))) {
        throw new Error("FOV 需大于 1° 且小于 179°，也可留空。");
      }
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
        source_ar: state.source_ar,
        target_ar: state.target_ar,
        source_m_yaw: state.source_m_yaw,
        target_m_yaw: state.target_m_yaw,
      });
      if (requestId !== revision) return;
      state.lastResult = res;
      actions.forEach((button) => { button.disabled = false; });
      document.getElementById("convOutSens").textContent = res.target_sensitivity_display;
      document.getElementById("convOutMeta").textContent =
        `${res.source_metrics.cm_360.toFixed(2)} → ${res.target_metrics.cm_360.toFixed(2)} cm/360° · eDPI ${res.target_metrics.edpi.toFixed(1)} · HFOV ${res.target_metrics.actual_hfov}°`;
      const match = res.step_match;
      const sign = match.distance_error_pct > 0 ? "+" : "";
      document.getElementById("convStepLabel").textContent = `滑块参考值 · 步长 ${match.step}`;
      document.getElementById("convStepSens").textContent = match.sensitivity;
      document.getElementById("convStepMeta").textContent =
        `${match.cm_360.toFixed(2)} cm/360° · 较理想距离 ${sign}${match.distance_error_pct.toFixed(3)}%`;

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
      if (requestId === revision) document.getElementById("convOutMeta").textContent = err.message;
    }
  }

  function setTargetGame(gameId) {
    if (!state.games.some((g) => g.id === gameId)) return;
    changeGame("target", gameId);
    render();
  }

  function updateGames(allGames) {
    state.games = allGames || [];
    if (!state.games.some((g) => g.id === state.source_game_id)) changeGame("source", "cs2");
    if (!state.games.some((g) => g.id === state.target_game_id)) changeGame("target", "valorant");
    render();
  }

  return { init: updateGames, updateGames, setTargetGame };
})();
