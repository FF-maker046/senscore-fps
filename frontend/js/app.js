/* SensCore 主应用入口：导航切换、游戏自动识别轮询与跨模块联动 */

window.SensApp = (function () {
  let detectedGameId = null;
  let currentCs2 = null;

  function switchView(viewId) {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewId);
    });
    document.querySelectorAll(".view").forEach((sec) => {
      sec.classList.toggle("active", sec.id === viewId);
    });
    if (window.Arena3D && window.Arena3D.onViewActive) {
      window.Arena3D.onViewActive(viewId === "view-arena");
    }
    if (window.CalibratorView) {
      window.CalibratorView.onViewActive(viewId === "view-calibrator");
    }
    if (viewId === "view-profiles" && window.ProfilesView) {
      window.ProfilesView.reload();
    }
  }

  async function reloadGames() {
    const gamesResp = await SensAPI.get("/api/games");
    if (window.ConverterView) {
      window.ConverterView.updateGames(gamesResp.all || []);
    }
    return gamesResp;
  }

  function onCs2Updated(info) {
    currentCs2 = info;
    if (window.Arena3D && window.Arena3D.syncParams) {
      window.Arena3D.syncParams(info);
    }
  }

  async function pollSystemStatus() {
    const dpi = currentCs2 ? currentCs2.dpi : 800;
    try {
      const st = await SensAPI.get(`/api/system/status?dpi=${dpi}`);
      const games = st.games || { detected: [], foreground_game: null };
      const dot = document.getElementById("gameDetectDot");
      const text = document.getElementById("gameDetectText");
      const switchBtn = document.getElementById("gameDetectSwitchBtn");

      const top = games.foreground_game || (games.detected && games.detected[0]) || null;
      if (top) {
        detectedGameId = top.game_id;
        dot.className = top.is_foreground ? "status-dot online" : "status-dot amber";
        text.textContent = `${top.short_name}${top.is_foreground ? "（前台中）" : "（后台运行）"}`;
        switchBtn.classList.remove("hidden");
      } else {
        detectedGameId = null;
        dot.className = "status-dot";
        text.textContent = "未检测到运行中的 FPS 游戏";
        switchBtn.classList.add("hidden");
      }

      const raw = st.raw_input || {};
      const rawDot = document.getElementById("rawInputDot");
      const rawText = document.getElementById("rawInputSideText");
      if (raw.recording) {
        rawDot.className = "status-dot recording";
        rawText.textContent = `录制中 · ${raw.net_dx} cnt`;
      } else if (raw.active) {
        rawDot.className = "status-dot online";
        rawText.textContent = raw.hotkey_registered ? "监听就绪 · 热键 F8" : "监听就绪 · 用页面按钮";
      } else {
        rawDot.className = "status-dot";
        rawText.textContent = "监听未启用";
      }
    } catch (_) {}
  }

  async function bootstrap() {
    document.getElementById("navList").addEventListener("click", (e) => {
      const btn = e.target.closest(".nav-item");
      if (!btn) return;
      switchView(btn.dataset.view);
    });

    document.getElementById("gameDetectSwitchBtn").addEventListener("click", () => {
      if (!detectedGameId) return;
      if (detectedGameId === "cs2") {
        switchView("view-cs2");
      } else {
        window.ConverterView.setTargetGame(detectedGameId);
        switchView("view-converter");
      }
    });

    try {
      const [gamesResp, profResp] = await Promise.all([
        SensAPI.get("/api/games"),
        SensAPI.get("/api/profiles"),
      ]);
      const settings = profResp.settings || {};
      const active = profResp.profiles.find((p) => p.id === settings.active_profile_id && p.game_id === "cs2");
      window.CS2Studio.init(gamesResp, settings, active);
      window.PSAWizard.init(window.CS2Studio.getState());
      window.ConverterView.init(gamesResp.all || []);
      window.CalibratorView.init();
      if (profResp.recovery_notice) SensAPI.toast(profResp.recovery_notice, "err");
    } catch (err) {
      const warning = document.createElement("div");
      warning.className = "notice rose mb-12";
      warning.setAttribute("role", "alert");
      warning.textContent = `初始化失败，请检查后刷新页面。${err.message}`;
      document.querySelector(".main-area").prepend(warning);
      return;
    }

    pollSystemStatus();
    setInterval(pollSystemStatus, 2500);
  }

  document.addEventListener("DOMContentLoaded", bootstrap);

  return { switchView, reloadGames, onCs2Updated };
})();
