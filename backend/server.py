"""SensCore FastAPI 后端服务与静态前端托管。"""

from __future__ import annotations

import os
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from backend.cs2_config import detect_cs2_cfg_dir, export_senscore_cfg, read_existing_cs2_settings
from backend.game_detector import detect_running_games
from backend.games_db import BUILTIN_GAMES, CS2_PRO_BENCHMARKS, CS2_RES_PRESETS
from backend.math_engine import (
    CS2_DEFAULT_YAW,
    analyze_cs2,
    calibrate_true_dpi,
    calibrate_unknown_game,
    convert_sensitivity,
    psa_base_from_pad,
    psa_compute_round,
    psa_next_base,
)
from backend.raw_input import inspect_windows_mouse_env, raw_input_monitor
from backend.storage import LocalStore, StateError

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = PROJECT_ROOT / "frontend"

store = LocalStore()


def _all_games() -> Dict[str, Dict[str, Any]]:
    combined: Dict[str, Dict[str, Any]] = {k: dict(v) for k, v in BUILTIN_GAMES.items()}
    for g in store.list_custom_games():
        combined[g["id"]] = dict(g)
    return combined


@asynccontextmanager
async def lifespan(_: FastAPI):
    disable_raw = os.environ.get("SENSCORE_DISABLE_RAW_INPUT") == "1"
    if not disable_raw:
        raw_input_monitor.launch()
    try:
        yield
    finally:
        if not disable_raw:
            raw_input_monitor.shutdown()


app = FastAPI(title="SensCore API", version="3.0.0", lifespan=lifespan)

LAST_REQUEST_TS = time.time()


@app.exception_handler(StateError)
async def _state_error(_request, exc: StateError):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.middleware("http")
async def _track_last_request(request, call_next):
    global LAST_REQUEST_TS
    LAST_REQUEST_TS = time.time()
    return await call_next(request)


# ---- 请求模型 ----
class CS2AnalyzeRequest(BaseModel):
    dpi: float = Field(..., gt=0)
    sensitivity: float = Field(..., gt=0)
    zoom_ratio: float = Field(1.0, gt=0)
    zoom_mode: str = "custom"
    m_yaw: float = Field(CS2_DEFAULT_YAW, gt=0)
    res_w: int = Field(1920, gt=0)
    res_h: int = Field(1080, gt=0)
    aspect_mode: str = "16:9"
    monitor_ar: float = Field(16.0 / 9.0, gt=0)
    pad_width_cm: float = Field(45.0, gt=0)


class CS2ExportCfgRequest(BaseModel):
    cfg_dir: Optional[str] = None
    sensitivity: float = Field(..., gt=0)
    zoom_ratio: float = Field(1.0, gt=0)
    m_yaw: float = Field(CS2_DEFAULT_YAW, gt=0)


class ConvertRequest(BaseModel):
    source_game_id: str
    target_game_id: str
    source_sens: float = Field(..., gt=0)
    source_dpi: float = Field(..., gt=0)
    target_dpi: float = Field(..., gt=0)
    match_method: str = "360"
    source_fov: Optional[float] = None
    target_fov: Optional[float] = None
    source_ar: float = Field(16.0 / 9.0, gt=0)
    target_ar: float = Field(16.0 / 9.0, gt=0)
    source_m_yaw: Optional[float] = None
    target_m_yaw: Optional[float] = None
    source_mult: Optional[float] = None
    target_mult: Optional[float] = None


class ConvertMatrixRequest(BaseModel):
    cm_360: float = Field(..., gt=0)
    dpi: float = Field(..., gt=0)
    r6_multiplier_unit: float = Field(0.02, gt=0)
    cs2_m_yaw: float = Field(CS2_DEFAULT_YAW, gt=0)


class PSAInitRequest(BaseModel):
    mode: str = "pad"  # "pad" | "sens"
    dpi: float = Field(..., gt=0)
    pad_width_cm: float = Field(45.0, gt=0)
    base_sens: Optional[float] = None
    m_yaw: float = Field(CS2_DEFAULT_YAW, gt=0)


class PSAStepRequest(BaseModel):
    base_sens: float = Field(..., gt=0)
    round_index: int = Field(..., ge=0, le=6)
    choice: str
    dpi: float = Field(..., gt=0)
    m_yaw: float = Field(CS2_DEFAULT_YAW, gt=0)
    history: List[Dict[str, Any]] = Field(default_factory=list)


class UnknownCalibrateRequest(BaseModel):
    mode: str  # "raw_input" | "manual"
    current_sens: float = Field(..., gt=0)
    dpi: float = Field(..., gt=0)
    turn_degrees: float = Field(360.0, gt=0)
    net_dx: Optional[float] = None
    measured_cm: Optional[float] = None
    target_cm_360: Optional[float] = Field(None, gt=0)
    target_dpi: Optional[float] = Field(None, gt=0)


class TrueDpiRequest(BaseModel):
    nominal_dpi: float = Field(..., gt=0)
    distance_cm: float = Field(..., gt=0)
    net_dx: float
    net_dy: float = 0.0


class CustomGameCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)
    name: str = Field(..., min_length=1, max_length=60)
    short_name: Optional[str] = None
    category: Optional[str] = "自定义游戏"
    yaw: float = Field(..., gt=0)
    fov_type: str = "hfov_16_9"
    default_fov: float = Field(103.0, gt=1, lt=179)
    default_sens: float = Field(1.0, gt=0)
    processes: str | List[str] = Field(default_factory=list)
    note: Optional[str] = ""


class ProfileCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)
    name: str = Field(..., min_length=1, max_length=60)
    game_id: str = "cs2"
    dpi: float = Field(..., gt=0)
    sensitivity: float = Field(..., gt=0)
    zoom_ratio: float = Field(1.0, gt=0)
    zoom_mode: str = "custom"
    m_yaw: float = Field(CS2_DEFAULT_YAW, gt=0)
    res_w: int = Field(1920, gt=0)
    res_h: int = Field(1080, gt=0)
    aspect_mode: str = "16:9"
    cm_360: float = Field(..., gt=0)
    edpi: Optional[float] = None
    note: str = ""


class ChallengeRecordRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    score: int = Field(..., ge=0)
    kills: int = Field(0, ge=0)
    accuracy_pct: float = Field(0.0, ge=0, le=100)
    headshot_pct: float = Field(0.0, ge=0, le=100)
    on_target_pct: float = Field(0.0, ge=0, le=100)
    avg_ttk_ms: float = Field(0.0, ge=0)
    dpi: float = Field(..., gt=0)
    sensitivity: float = Field(..., gt=0)
    cm_360: float = Field(..., gt=0)
    weapon_id: str = "ak47"


class BackupImportRequest(BaseModel):
    bundle: Dict[str, Any]
    merge: bool = True


class SettingsUpdateRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    dpi: Optional[float] = Field(None, gt=0)
    pad_width_cm: Optional[float] = Field(None, gt=0)
    active_profile_id: Optional[str] = None


# ---- 路由 ----
@app.get("/api/health")
def api_health() -> Dict[str, Any]:
    return {"ok": True, "service": "SensCore", "version": app.version}


@app.get("/api/games")
def api_games() -> Dict[str, Any]:
    builtin = list(BUILTIN_GAMES.values())
    custom = store.list_custom_games()
    return {
        "builtin": builtin,
        "custom": custom,
        "all": builtin + custom,
        "cs2_pro_benchmarks": CS2_PRO_BENCHMARKS,
        "cs2_res_presets": CS2_RES_PRESETS,
    }


@app.post("/api/games/custom")
def api_add_custom_game(req: CustomGameCreateRequest) -> Dict[str, Any]:
    item = store.add_custom_game(req.model_dump())
    return {"ok": True, "game": item}


@app.put("/api/games/custom/{game_id}")
def api_update_custom_game(game_id: str, req: CustomGameCreateRequest) -> Dict[str, Any]:
    item = store.update_custom_game(game_id, req.model_dump())
    if not item:
        raise HTTPException(status_code=404, detail="未找到该自定义游戏")
    return {"ok": True, "game": item}


@app.delete("/api/games/custom/{game_id}")
def api_delete_custom_game(game_id: str) -> Dict[str, Any]:
    if not store.delete_custom_game(game_id):
        raise HTTPException(status_code=404, detail="未找到该自定义游戏")
    return {"ok": True}


@app.post("/api/cs2/analyze")
def api_cs2_analyze(req: CS2AnalyzeRequest) -> Dict[str, Any]:
    try:
        return analyze_cs2(**req.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/cs2/detect-cfg")
def api_cs2_detect_cfg() -> Dict[str, Any]:
    cfg_dir = detect_cs2_cfg_dir()
    if cfg_dir is None:
        return {"found": False, "cfg_dir": None, "found_files": [], "merged": {}}
    info = read_existing_cs2_settings(cfg_dir)
    return {"found": True, **info}


@app.post("/api/cs2/export-cfg")
def api_cs2_export_cfg(req: CS2ExportCfgRequest) -> Dict[str, Any]:
    cfg_dir = Path(req.cfg_dir) if req.cfg_dir else detect_cs2_cfg_dir()
    if cfg_dir is None:
        raise HTTPException(status_code=404, detail="未自动检测到本机 CS2 cfg 目录，请手动指定目录路径")
    try:
        res = export_senscore_cfg(cfg_dir, req.sensitivity, req.zoom_ratio, req.m_yaw)
        return {"ok": True, **res}
    except (FileNotFoundError, ValueError, OSError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/convert")
def api_convert(req: ConvertRequest) -> Dict[str, Any]:
    games = _all_games()
    src = games.get(req.source_game_id)
    dst = games.get(req.target_game_id)
    if not src:
        raise HTTPException(status_code=404, detail=f"未找到源游戏: {req.source_game_id}")
    if not dst:
        raise HTTPException(status_code=404, detail=f"未找到目标游戏: {req.target_game_id}")
    try:
        return convert_sensitivity(
            source_game=src,
            target_game=dst,
            source_sens=req.source_sens,
            source_dpi=req.source_dpi,
            target_dpi=req.target_dpi,
            match_method=req.match_method,
            source_fov=req.source_fov,
            target_fov=req.target_fov,
            source_ar=req.source_ar,
            target_ar=req.target_ar,
            source_m_yaw=req.source_m_yaw,
            target_m_yaw=req.target_m_yaw,
            source_mult=req.source_mult,
            target_mult=req.target_mult,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/convert/matrix")
def api_convert_matrix(req: ConvertMatrixRequest) -> Dict[str, Any]:
    # 以基准 cm/360° 推导等价 CS2 灵敏度，再逐个换算至所有内置与自定义游戏
    cs2 = BUILTIN_GAMES["cs2"]
    cs2_sens = 914.4 / (req.cm_360 * CS2_DEFAULT_YAW * req.dpi)
    rows: List[Dict[str, Any]] = []
    for game in _all_games().values():
        res = convert_sensitivity(
            source_game=cs2,
            target_game=game,
            source_sens=cs2_sens,
            source_dpi=req.dpi,
            target_dpi=req.dpi,
            match_method="360",
            target_m_yaw=req.cs2_m_yaw if game["id"] == "cs2" else None,
            target_mult=req.r6_multiplier_unit if game.get("supports_multiplier_unit") else None,
        )
        rows.append(
            {
                "game_id": game["id"],
                "name": game["name"],
                "short_name": game.get("short_name", game["name"]),
                "category": game.get("category", "FPS"),
                "is_builtin": bool(game.get("is_builtin", True)),
                "sensitivity_display": res["target_sensitivity_display"],
                "sensitivity": res["target_sensitivity"],
                "cm_360": res["target_metrics"]["cm_360"],
                "edpi": res["target_metrics"]["edpi"],
                "yaw": res["target_metrics"]["yaw"],
                "note": game.get("note", ""),
                "supports_multiplier_unit": bool(game.get("supports_multiplier_unit")),
            }
        )
    return {"cm_360": round(req.cm_360, 2), "dpi": req.dpi, "rows": rows}


@app.post("/api/psa/init")
def api_psa_init(req: PSAInitRequest) -> Dict[str, Any]:
    try:
        if req.mode == "sens":
            if req.base_sens is None or req.base_sens <= 0:
                raise ValueError("请输入大于 0 的起始基准灵敏度")
            base = float(req.base_sens)
        else:
            base = psa_base_from_pad(req.pad_width_cm, req.dpi, req.m_yaw)
        round_data = psa_compute_round(base, 0, req.dpi, req.m_yaw)
        return {"ok": True, "base_sens": round(base, 6), "round": round_data}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/psa/step")
def api_psa_step(req: PSAStepRequest) -> Dict[str, Any]:
    try:
        step_res = psa_next_base(req.base_sens, req.round_index, req.choice)
        if step_res["is_finished"]:
            final_sens = step_res["final_sens"]
            final_cm = 914.4 / (final_sens * req.m_yaw * req.dpi)
            record = store.record_psa_session(
                {
                    "dpi": req.dpi,
                    "m_yaw": req.m_yaw,
                    "final_sens": final_sens,
                    "final_edpi": round(final_sens * req.dpi, 2),
                    "final_cm_360": round(final_cm, 2),
                    "history": req.history,
                }
            )
            return {
                "ok": True,
                "is_finished": True,
                "final_sens": final_sens,
                "final_edpi": record["final_edpi"],
                "final_cm_360": record["final_cm_360"],
                "picked_sens": step_res["picked_sens"],
                "session": record,
            }
        next_round = psa_compute_round(step_res["next_base"], step_res["next_round_index"], req.dpi, req.m_yaw)
        return {
            "ok": True,
            "is_finished": False,
            "picked_sens": step_res["picked_sens"],
            "base_sens": step_res["next_base"],
            "round": next_round,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/psa/history")
def api_psa_history() -> Dict[str, Any]:
    return {"sessions": store.list_psa_sessions()}


@app.get("/api/raw-input/status")
def api_raw_input_status(dpi: float = Query(800.0, gt=0)) -> Dict[str, Any]:
    return raw_input_monitor.get_snapshot(dpi=dpi)


@app.post("/api/raw-input/start")
def api_raw_input_start() -> Dict[str, Any]:
    return raw_input_monitor.start()


@app.post("/api/raw-input/stop")
def api_raw_input_stop() -> Dict[str, Any]:
    return raw_input_monitor.stop(by_hotkey=False)


@app.post("/api/raw-input/reset")
def api_raw_input_reset() -> Dict[str, Any]:
    return raw_input_monitor.reset()


@app.post("/api/calibrate/unknown")
def api_calibrate_unknown(req: UnknownCalibrateRequest) -> Dict[str, Any]:
    try:
        res = calibrate_unknown_game(**req.model_dump())
        store.record_calibration({"type": "unknown_game", **res})
        return {"ok": True, **res}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/calibrate/true-dpi")
def api_calibrate_true_dpi(req: TrueDpiRequest) -> Dict[str, Any]:
    try:
        res = calibrate_true_dpi(**req.model_dump())
        store.record_calibration({"type": "true_dpi", **res})
        return {"ok": True, **res}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/system/status")
def api_system_status(dpi: float = Query(800.0, gt=0)) -> Dict[str, Any]:
    games_status = detect_running_games(_all_games())
    return {
        "games": games_status,
        "raw_input": raw_input_monitor.get_snapshot(dpi=dpi),
        "mouse_env": inspect_windows_mouse_env(),
        "settings": store.get_settings(),
    }


@app.get("/api/backup/export")
def api_export_backup() -> Dict[str, Any]:
    return store.export_bundle()


@app.post("/api/backup/import")
def api_import_backup(req: BackupImportRequest) -> Dict[str, Any]:
    try:
        summary = store.import_bundle(req.bundle, merge=req.merge)
        return {"ok": True, **summary}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/arena/challenges")
def api_list_challenges() -> Dict[str, Any]:
    return {"records": store.list_challenges()}


@app.post("/api/arena/challenges")
def api_record_challenge(req: ChallengeRecordRequest) -> Dict[str, Any]:
    item = store.record_challenge(req.model_dump())
    return {"ok": True, "record": item, "records": store.list_challenges()}


@app.get("/api/profiles")
def api_list_profiles() -> Dict[str, Any]:
    return {
        "profiles": store.list_profiles(),
        "settings": store.get_settings(),
        "recovery_notice": store.recovery_notice,
    }


@app.post("/api/profiles")
def api_add_profile(req: ProfileCreateRequest) -> Dict[str, Any]:
    payload = req.model_dump()
    if req.game_id == "cs2":
        # 保存时以同一组输入重新计算，避免前端上一次分析的指标混入新档位。
        try:
            analysis = analyze_cs2(
                dpi=req.dpi, sensitivity=req.sensitivity, zoom_mode=req.zoom_mode,
                zoom_ratio=req.zoom_ratio, m_yaw=req.m_yaw, res_w=req.res_w,
                res_h=req.res_h, aspect_mode=req.aspect_mode,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        payload.update(
            cm_360=analysis["basic"]["cm_360"], edpi=analysis["basic"]["edpi"],
            zoom_ratio=analysis["zoom_ratio"],
        )
    item = store.add_profile(payload)
    return {"ok": True, "profile": item}


@app.put("/api/profiles/{profile_id}/activate")
def api_activate_profile(profile_id: str) -> Dict[str, Any]:
    item = store.activate_profile(profile_id)
    if not item:
        raise HTTPException(status_code=404, detail="未找到指定档位")
    return {"ok": True, "profile": item}


@app.delete("/api/profiles/{profile_id}")
def api_delete_profile(profile_id: str) -> Dict[str, Any]:
    if not store.delete_profile(profile_id):
        raise HTTPException(status_code=404, detail="未找到指定档位")
    return {"ok": True}


@app.put("/api/settings")
def api_update_settings(req: SettingsUpdateRequest) -> Dict[str, Any]:
    return {"ok": True, "settings": store.update_settings(req.model_dump(exclude_none=True))}


# ---- 静态前端资源托管 ----
if FRONTEND_DIR.is_dir():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
def serve_index():
    index_file = FRONTEND_DIR / "index.html"
    if not index_file.is_file():
        return JSONResponse({"ok": False, "detail": "前端界面文件尚未生成"}, status_code=503)
    return FileResponse(str(index_file))
