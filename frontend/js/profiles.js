/* 我的手感库 & 全游戏灵敏度总表 */

window.ProfilesView = (function () {
  const state = {
    profiles: [],
    customGames: [],
    settings: {},
    matrix: null,
    r6Mult: 0.02,
  };

  async function reload() {
    try {
      const [pRes, gRes] = await Promise.all([
        SensAPI.get("/api/profiles"),
        SensAPI.get("/api/games"),
      ]);
      state.profiles = pRes.profiles || [];
      state.settings = pRes.settings || {};
      state.customGames = gRes.custom || [];

      const active = state.profiles.find((p) => p.id === state.settings.active_profile_id) || state.profiles[0];
      const cs2 = window.CS2Studio ? window.CS2Studio.getState() : null;
      const baseCm = cs2 && cs2.lastResult ? cs2.lastResult.basic.cm_360 : (active ? active.cm_360 : 51.95);
      const baseDpi = cs2 ? cs2.dpi : (active ? active.dpi : 800);

      state.matrix = await SensAPI.post("/api/convert/matrix", {
        cm_360: baseCm,
        dpi: baseDpi,
        r6_multiplier_unit: state.r6Mult,
      });
      render();
    } catch (err) {
      SensAPI.toast(err.message, "err");
    }
  }

  function render() {
    const root = document.getElementById("view-profiles");
    const activeId = state.settings.active_profile_id;

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">手感库 & 全游戏总表</h1>
          <p class="page-subtitle">统一管理个人常用手感档位，一键生成所有内置 FPS 与自定义标定游戏的对照设置表</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-ghost" id="profRefreshBtn">刷新对照矩阵</button>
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
                  <div class="notice" style="display:flex;justify-content:space-between;align-items:center;gap:10px;${p.id === activeId ? "border-color:rgba(245,158,11,0.5);background:rgba(245,158,11,0.08)" : ""}">
                    <div>
                      <div style="font-weight:650;color:#fff">${SensAPI.esc(p.name)} ${p.id === activeId ? '<span class="badge badge-amber" style="margin-left:6px">当前</span>' : ""}</div>
                      <div class="mono card-hint" style="margin-top:4px">DPI ${p.dpi} · sens ${p.sensitivity} · eDPI ${p.edpi} · ${p.cm_360} cm/360°</div>
                    </div>
                    <div class="row-inline">
                      <button class="btn btn-xs btn-amber" data-load-prof="${SensAPI.esc(p.id)}">加载到 CS2</button>
                      <button class="btn btn-xs btn-rose" data-del-prof="${SensAPI.esc(p.id)}">删除</button>
                    </div>
                  </div>
                `
                    )
                    .join("")
            }
          </div>
        </div>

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
                    .map(
                      (g) => `
                  <div class="notice" style="display:flex;justify-content:space-between;align-items:center;gap:10px">
                    <div>
                      <div style="font-weight:650;color:#fff">${SensAPI.esc(g.name)}</div>
                      <div class="mono card-hint" style="margin-top:4px">yaw ${g.yaw} · ${SensAPI.esc((g.processes || []).join(", ") || "未绑定进程")}</div>
                    </div>
                    <button class="btn btn-xs btn-rose" data-del-game="${SensAPI.esc(g.id)}">删除</button>
                  </div>
                `
                    )
                    .join("")
            }
          </div>
        </div>
      </div>

      <div class="card mt-16">
        <div class="card-title-row">
          <h2 class="card-title">全游戏灵敏度对照总表（基准：${state.matrix ? `${state.matrix.cm_360} cm/360° @ ${state.matrix.dpi} DPI` : "--"}）</h2>
          <div class="row-inline">
            <span class="card-hint">R6S MultiplierUnit：</span>
            <select class="select mono" id="profR6Mult" style="width:120px;padding:4px 8px">
              <option value="0.02" ${state.r6Mult === 0.02 ? "selected" : ""}>0.02</option>
              <option value="0.002" ${state.r6Mult === 0.002 ? "selected" : ""}>0.002</option>
            </select>
          </div>
        </div>
        <div class="table-wrap">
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
            <tbody>
              ${
                state.matrix
                  ? state.matrix.rows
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
                      .join("")
                  : ""
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("profRefreshBtn").addEventListener("click", reload);
    document.getElementById("profR6Mult").addEventListener("change", (e) => {
      state.r6Mult = parseFloat(e.target.value);
      reload();
    });

    root.querySelectorAll("[data-load-prof]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.loadProf;
        try {
          const res = await SensAPI.put(`/api/profiles/${id}/activate`);
          const p = res.profile;
          window.CS2Studio.applySettings({
            dpi: p.dpi,
            sensitivity: p.sensitivity,
            zoom_ratio: p.zoom_ratio,
            zoom_mode: p.zoom_mode,
            m_yaw: p.m_yaw,
          });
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

    root.querySelectorAll("[data-copy-val]").forEach((btn) => {
      btn.addEventListener("click", () => SensAPI.copyText(btn.dataset.copyVal, "灵敏度"));
    });
  }

  return { init: reload, reload };
})();
