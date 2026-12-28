/* 我的手感库、自定义游戏编辑、JSON 备份恢复、全游戏筛选总表与 60 秒挑战排行榜 */

window.ProfilesView = (function () {
  const state = {
    profiles: [],
    customGames: [],
    challenges: [],
    settings: {},
    matrix: null,
    baseline: null,
    r6Mult: 0.02,
    searchQuery: "",
    categoryFilter: "全部",
    editingGameId: null,
  };

  let reloadRevision = 0;
  async function reload() {
    const revision = ++reloadRevision;
    try {
      const [pRes, gRes, cRes] = await Promise.all([
        SensAPI.get("/api/profiles"),
        SensAPI.get("/api/games"),
        SensAPI.get("/api/arena/challenges"),
      ]);
      if (revision !== reloadRevision) return;
      const cs2 = window.CS2Studio.getState();
      const baseline = cs2.dpi * cs2.sensitivity * cs2.m_yaw;
      const matrix = await SensAPI.post("/api/convert/matrix", {
        cm_360: 914.4 / baseline,
        dpi: cs2.dpi,
        cs2_m_yaw: cs2.m_yaw,
        r6_multiplier_unit: state.r6Mult,
      });
      if (revision !== reloadRevision) return;
      state.profiles = pRes.profiles || [];
      state.settings = pRes.settings || {};
      state.customGames = gRes.custom || [];
      state.challenges = cRes.records || [];
      state.baseline = baseline;
      state.matrix = matrix;
      render();
    } catch (err) {
      if (revision === reloadRevision) SensAPI.toast(err.message, "err");
    }
  }

  function speedComparison(p) {
    const change = (p.dpi * p.sensitivity * p.m_yaw / state.baseline - 1) * 100;
    if (Math.abs(change) < 0.05) return "与工作台等速";
    return `比工作台${change > 0 ? "快" : "慢"} ${Math.abs(change).toFixed(1)}%`;
  }

  function getFilteredRows() {
    if (!state.matrix) return [];
    const q = state.searchQuery.trim().toLowerCase();
    return state.matrix.rows.filter((r) => {
      const matchCat = state.categoryFilter === "全部" || r.category === state.categoryFilter;
      const matchQ =
        !q ||
        String(r.name || "").toLowerCase().includes(q) ||
        String(r.short_name || "").toLowerCase().includes(q) ||
        String(r.category || "").toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function renderMatrixTableRows() {
    const rows = getFilteredRows();
    if (rows.length === 0) {
      return `<tr><td colspan="6" class="card-hint" style="text-align:center;padding:18px">未匹配到符合条件的游戏</td></tr>`;
    }
    return rows
      .map(
        (r) => `
      <tr class="${r.game_id === "cs2" ? "highlight-row" : ""}">
        <td>
          <strong>${SensAPI.esc(r.name)}</strong>
          ${!r.is_builtin ? '<span class="badge badge-cyan" style="margin-left:6px">自定义</span>' : ""}
        </td>
        <td class="card-hint">${SensAPI.esc(r.category)}</td>
        <td class="mono" style="color:var(--amber);font-weight:700">${SensAPI.esc(r.sensitivity_display)}</td>
        <td class="mono">${r.cm_360.toFixed(2)} cm</td>
        <td class="mono">${r.edpi.toFixed(1)}</td>
        <td><button class="btn btn-xs btn-ghost" data-copy-val="${SensAPI.esc(r.sensitivity_display)}">复制</button></td>
      </tr>
    `
      )
      .join("");
  }

  function render() {
    const root = document.getElementById("view-profiles");
    const activeId = state.settings.active_profile_id;
    const cats = ["全部", ...new Set((state.matrix?.rows || []).map((r) => r.category))];

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">手感库 & 全游戏总表</h1>
          <p class="page-subtitle">管理个人手感档位、自定义游戏编辑、JSON 备份恢复、全游戏筛选导出与 60 秒挑战排行榜</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-ghost" id="profExportBackupBtn">导出 JSON 备份</button>
          <button class="btn btn-ghost" id="profImportBackupBtn">导入备份恢复</button>
          <input type="file" id="profImportFile" accept=".json" class="hidden" />
          <button class="btn btn-amber" id="profRefreshBtn">刷新对照矩阵</button>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title-row">
            <h2 class="card-title">我的个人手感档位</h2>
            <span class="card-hint">${state.profiles.length} 个档位</span>
          </div>
          <div class="stack" style="gap:10px">
            ${
              state.profiles.length === 0
                ? `<div class="card-hint">暂无档位，可在「CS2 精调工作台」点击“保存至手感库”。</div>`
                : state.profiles
                    .map(
                      (p) => `
                  <div class="notice profile-item ${p.id === activeId ? "amber" : ""}">
                    <div class="profile-heading">
                      <strong>${SensAPI.esc(p.name)} ${p.id === activeId ? '<span class="badge badge-amber">默认</span>' : ""}</strong>
                      <span class="badge badge-cyan">${speedComparison(p)}</span>
                    </div>
                    <div class="mono profile-metrics">
                      <span>${p.dpi} DPI × ${p.sensitivity} · eDPI ${p.edpi} · ${p.cm_360} cm/360°</span>
                      <span>${p.res_w}×${p.res_h} ${p.aspect_mode.includes("stretched") ? "拉伸" : p.aspect_mode.includes("blackbars") ? "黑边" : "原生"} · m_yaw ${p.m_yaw} · 开镜 ${p.zoom_ratio}</span>
                    </div>
                    <div class="row-inline">
                      <button class="btn btn-xs btn-amber" data-try-prof="${SensAPI.esc(p.id)}">靶场试用</button>
                      <button class="btn btn-xs btn-ghost" data-load-prof="${SensAPI.esc(p.id)}">${p.id === activeId ? "加载至工作台" : "加载并设为默认"}</button>
                      <button class="btn btn-xs btn-rose" data-del-prof="${SensAPI.esc(p.id)}">删除</button>
                    </div>
                  </div>
                `
                    )
                    .join("")
            }
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-title-row">
              <h2 class="card-title">已建档的自定义游戏</h2>
              <span class="card-hint">${state.customGames.length} 款</span>
            </div>
            <div class="stack" style="gap:10px">
              ${
                state.customGames.length === 0
                  ? `<div class="card-hint">尚未添加自定义游戏。前往「任意游戏标定」完成一次 360° 实测后即可一键保存。</div>`
                  : state.customGames
                      .map((g) => {
                        if (state.editingGameId === g.id) {
                          return `
                            <div class="notice amber stack" style="gap:8px">
                              <div class="grid-2" style="gap:8px">
                                <input class="input" id="editGameName" value="${SensAPI.esc(g.name)}" placeholder="游戏名称" />
                                <input class="input mono" id="editGameYaw" type="number" step="0.0001" value="${g.yaw}" placeholder="yaw" />
                              </div>
                              <div class="grid-2" style="gap:8px">
                                <input class="input mono" id="editGameFov" type="number" value="${g.default_fov}" placeholder="默认 FOV" />
                                <input class="input mono" id="editGameProc" value="${SensAPI.esc((g.processes || []).join(", "))}" placeholder="进程名" />
                              </div>
                              <div class="row-inline">
                                <button class="btn btn-xs btn-emerald" data-save-game="${SensAPI.esc(g.id)}">保存修改</button>
                                <button class="btn btn-xs btn-ghost" id="cancelEditGameBtn">取消</button>
                              </div>
                            </div>
                          `;
                        }
                        return `
                          <div class="notice" style="display:flex;justify-content:space-between;align-items:center;gap:10px">
                            <div>
                              <div style="font-weight:650;color:#fff">${SensAPI.esc(g.name)}</div>
                              <div class="mono card-hint" style="margin-top:4px">yaw ${g.yaw} · FOV ${g.default_fov}° · ${SensAPI.esc((g.processes || []).join(", ") || "未绑定进程")}</div>
                            </div>
                            <div class="row-inline">
                              <button class="btn btn-xs btn-ghost" data-edit-game="${SensAPI.esc(g.id)}">编辑</button>
                              <button class="btn btn-xs btn-rose" data-del-game="${SensAPI.esc(g.id)}">删除</button>
                            </div>
                          </div>
                        `;
                      })
                      .join("")
              }
            </div>
          </div>

          <div class="card">
            <div class="card-title-row">
              <h2 class="card-title">⏱ 3D 靶场 60 秒挑战排行榜</h2>
              <span class="card-hint">Top ${Math.min(8, state.challenges.length)}</span>
            </div>
            ${
              state.challenges.length === 0
                ? `<div class="card-hint">尚未有挑战记录。前往「3D 实景压枪靶场 → 60秒挑战」打一局即可上榜。</div>`
                : `<div class="table-wrap"><table class="data-table">
                    <thead><tr><th>#</th><th>得分</th><th>参数 (cm/360°)</th><th>爆头/命中</th><th>均 TTK</th></tr></thead>
                    <tbody>
                      ${state.challenges
                        .slice(0, 8)
                        .map(
                          (c, idx) => `
                        <tr>
                          <td class="mono">${idx + 1}</td>
                          <td class="mono" style="color:var(--amber);font-weight:700">${c.score}</td>
                          <td class="mono">${c.dpi}×${Number(c.sensitivity).toFixed(3)} (${c.cm_360}cm)</td>
                          <td class="mono">${c.headshot_pct}% / ${c.accuracy_pct}%</td>
                          <td class="mono">${Math.round(c.avg_ttk_ms)}ms</td>
                        </tr>`
                        )
                        .join("")}
                    </tbody>
                  </table></div>`
            }
          </div>
        </div>
      </div>

      <div class="card mt-16">
        <div class="card-title-row" style="flex-wrap:wrap;gap:10px">
          <h2 class="card-title">全游戏灵敏度对照总表（基准：${state.matrix ? `${state.matrix.cm_360} cm/360° @ ${state.matrix.dpi} DPI` : "--"}）</h2>
          <div class="row-inline">
            <button class="btn btn-xs btn-ghost" id="profCopyMdBtn">复制 Markdown</button>
            <button class="btn btn-xs btn-ghost" id="profExportCsvBtn">导出 CSV</button>
            <span class="card-hint">R6S：</span>
            <select class="select mono" id="profR6Mult" style="width:94px;padding:4px 8px">
              <option value="0.02" ${state.r6Mult === 0.02 ? "selected" : ""}>0.02</option>
              <option value="0.002" ${state.r6Mult === 0.002 ? "selected" : ""}>0.002</option>
            </select>
          </div>
        </div>
        <div class="matrix-filter-bar">
          <input class="input" id="profSearchInput" type="search" placeholder="搜索游戏名称或类型..." value="${SensAPI.esc(state.searchQuery)}" style="max-width:240px" />
          <div class="segmented" id="profCatSeg">
            ${cats
              .map(
                (cat) => `<button class="seg-btn ${cat === state.categoryFilter ? "active" : ""}" data-cat="${SensAPI.esc(cat)}">${SensAPI.esc(cat)}</button>`
              )
              .join("")}
          </div>
        </div>
        <div class="table-wrap mt-12">
          <table class="data-table">
            <thead>
              <tr>
                <th>游戏名称</th>
                <th>类型</th>
                <th>推荐灵敏度</th>
                <th>360° 距离</th>
                <th>eDPI</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody id="profMatrixBody">${renderMatrixTableRows()}</tbody>
          </table>
        </div>
      </div>
    `;

    bindEvents();
  }

  function bindMatrixCopy() {
    const tbody = document.getElementById("profMatrixBody");
    if (!tbody) return;
    tbody.querySelectorAll("[data-copy-val]").forEach((btn) => {
      btn.addEventListener("click", () => SensAPI.copyText(btn.dataset.copyVal, "灵敏度"));
    });
  }

  function bindEvents() {
    const root = document.getElementById("view-profiles");
    document.getElementById("profRefreshBtn").addEventListener("click", reload);
    document.getElementById("profR6Mult").addEventListener("change", (e) => {
      state.r6Mult = parseFloat(e.target.value);
      reload();
    });

    document.getElementById("profSearchInput").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      document.getElementById("profMatrixBody").innerHTML = renderMatrixTableRows();
      bindMatrixCopy();
    });

    document.getElementById("profCatSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cat]");
      if (!btn) return;
      state.categoryFilter = btn.dataset.cat;
      document.querySelectorAll("#profCatSeg .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      document.getElementById("profMatrixBody").innerHTML = renderMatrixTableRows();
      bindMatrixCopy();
    });

    document.getElementById("profCopyMdBtn").addEventListener("click", () => {
      const rows = getFilteredRows();
      const lines = [
        `| 游戏 | 推荐灵敏度 | cm/360° | eDPI |`,
        `| --- | --- | --- | --- |`,
        ...rows.map((r) => `| ${r.name} | \`${r.sensitivity_display}\` | ${r.cm_360.toFixed(2)} cm | ${r.edpi.toFixed(1)} |`),
      ];
      SensAPI.copyText(lines.join("\n"), " Markdown 总表");
    });

    document.getElementById("profExportCsvBtn").addEventListener("click", () => {
      const rows = getFilteredRows();
      const csv = [
        "Game,Category,Sensitivity,cm_360,eDPI,Yaw",
        ...rows.map((r) => `"${String(r.name).replace(/"/g, '""')}","${r.category}",${r.sensitivity_display},${r.cm_360},${r.edpi},${r.yaw}`),
      ].join("\n");
      downloadFile("\uFEFF" + csv, "senscore_games_matrix.csv", "text/csv;charset=utf-8");
      SensAPI.toast("已导出 CSV 总表", "ok");
    });

    document.getElementById("profExportBackupBtn").addEventListener("click", async () => {
      try {
        const bundle = await SensAPI.get("/api/backup/export");
        downloadFile(JSON.stringify(bundle, null, 2), "senscore_backup.json", "application/json");
        SensAPI.toast("已导出 JSON 备份文件", "ok");
      } catch (err) {
        SensAPI.toast(err.message, "err");
      }
    });

    const fileInput = document.getElementById("profImportFile");
    document.getElementById("profImportBackupBtn").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const bundle = JSON.parse(text);
        const res = await SensAPI.post("/api/backup/import", { bundle, merge: true });
        SensAPI.toast(`已合并恢复：${res.profiles_count} 个档位 · ${res.custom_games_count} 款自定义游戏`, "ok");
        await window.SensApp?.reloadGames();
        reload();
      } catch (err) {
        SensAPI.toast(`导入失败：${err.message}`, "err");
      } finally {
        fileInput.value = "";
      }
    });

    root.querySelectorAll("[data-try-prof]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const profile = state.profiles.find((p) => p.id === btn.dataset.tryProf);
        if (!profile) return;
        window.CS2Studio.applySettings(profile);
        window.SensApp.switchView(window.Arena3D?.initialized ? "view-arena" : "view-cs2");
        SensAPI.toast(`正在试用 ${profile.name}，默认档位未变`, "ok");
      });
    });

    root.querySelectorAll("[data-load-prof]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.loadProf;
        try {
          const res = await SensAPI.put(`/api/profiles/${id}/activate`);
          const p = res.profile;
          window.CS2Studio.applySettings(p);
          window.SensApp.switchView("view-cs2");
          SensAPI.toast(`已加载档位：${p.name}`, "ok");
        } catch (err) {
          SensAPI.toast(err.message, "err");
        }
      });
    });

    root.querySelectorAll("[data-del-prof]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ok = await SensAPI.confirmModal("删除档位", "确定要删除这个个人手感档位吗？此操作不可撤销。", "删除");
        if (!ok) return;
        try {
          await SensAPI.del(`/api/profiles/${btn.dataset.delProf}`);
          SensAPI.toast("档位已删除", "ok");
          reload();
        } catch (err) {
          SensAPI.toast(err.message, "err");
        }
      });
    });

    root.querySelectorAll("[data-edit-game]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.editingGameId = btn.dataset.editGame;
        render();
      });
    });

    document.getElementById("cancelEditGameBtn")?.addEventListener("click", () => {
      state.editingGameId = null;
      render();
    });

    root.querySelectorAll("[data-save-game]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.saveGame;
        const name = document.getElementById("editGameName").value.trim();
        const yaw = parseFloat(document.getElementById("editGameYaw").value);
        const default_fov = parseFloat(document.getElementById("editGameFov").value) || 103;
        const processes = document.getElementById("editGameProc").value.trim();
        if (!name || !(yaw > 0)) {
          return SensAPI.toast("请填写有效的游戏名称和大于 0 的 yaw", "err");
        }
        try {
          await SensAPI.put(`/api/games/custom/${id}`, { name, yaw, default_fov, processes });
          state.editingGameId = null;
          SensAPI.toast("自定义游戏已更新", "ok");
          await window.SensApp?.reloadGames();
          reload();
        } catch (err) {
          SensAPI.toast(err.message, "err");
        }
      });
    });

    root.querySelectorAll("[data-del-game]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ok = await SensAPI.confirmModal("删除自定义游戏", "确定要移除该自定义标定游戏吗？", "删除");
        if (!ok) return;
        try {
          await SensAPI.del(`/api/games/custom/${btn.dataset.delGame}`);
          SensAPI.toast("自定义游戏已移除", "ok");
          if (window.SensApp) await window.SensApp.reloadGames();
          reload();
        } catch (err) {
          SensAPI.toast(err.message, "err");
        }
      });
    });

    bindMatrixCopy();
  }

  return { init: reload, reload };
})();
