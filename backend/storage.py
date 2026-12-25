"""本地 JSON 持久化存储（原子写入，支持通过路径参数/环境变量隔离测试）。"""

from __future__ import annotations

import json
import os
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_PATH = PROJECT_ROOT / "data" / "state.json"


def _default_state() -> Dict[str, Any]:
    now = int(time.time())
    return {
        "settings": {
            "dpi": 800,
            "pad_width_cm": 45.0,
            "active_profile_id": "cs2-balanced",
        },
        "profiles": [
            {
                "id": "cs2-balanced",
                "name": "CS2 主力均衡档",
                "game_id": "cs2",
                "dpi": 800,
                "sensitivity": 1.0,
                "zoom_ratio": 0.818933,
                "zoom_mode": "mdh_0",
                "m_yaw": 0.022,
                "res_w": 1920,
                "res_h": 1080,
                "aspect_mode": "16:9",
                "cm_360": 51.95,
                "edpi": 800.0,
                "note": "默认示例档位：800 DPI × 1.00，AWP 0% MDH (0.818933)",
                "created_at": now,
            }
        ],
        "custom_games": [],
        "psa_sessions": [],
        "calibration_history": [],
    }


class LocalStore:
    """线程安全的本地 JSON 存储管理器。"""

    def __init__(self, path: Optional[Path] = None) -> None:
        env_path = os.environ.get("SENSCORE_DATA_PATH")
        self.path = Path(path) if path is not None else (Path(env_path) if env_path else DEFAULT_DATA_PATH)
        self._lock = threading.Lock()
        self._ensure_initialized()

    def _ensure_initialized(self) -> None:
        with self._lock:
            if not self.path.exists():
                self._atomic_write(_default_state())

    def _atomic_write(self, data: Dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = self.path.with_suffix(".json.tmp")
        with tmp_path.open("w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, self.path)

    def _load(self) -> Dict[str, Any]:
        if not self.path.exists():
            state = _default_state()
            self._atomic_write(state)
            return state
        try:
            with self.path.open("r", encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, json.JSONDecodeError):
            data = _default_state()
            self._atomic_write(data)
        defaults = _default_state()
        for k, v in defaults.items():
            data.setdefault(k, v)
        return data

    def get_settings(self) -> Dict[str, Any]:
        with self._lock:
            return dict(self._load()["settings"])

    def update_settings(self, updates: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            state = self._load()
            for key in ("dpi", "pad_width_cm", "active_profile_id"):
                if key in updates and updates[key] is not None:
                    state["settings"][key] = updates[key]
            self._atomic_write(state)
            return dict(state["settings"])

    def list_profiles(self) -> List[Dict[str, Any]]:
        with self._lock:
            return list(self._load()["profiles"])

    def add_profile(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            state = self._load()
            item = {
                "id": payload.get("id") or f"prof-{uuid.uuid4().hex[:8]}",
                "name": str(payload["name"]).strip() or "未命名档位",
                "game_id": payload.get("game_id", "cs2"),
                "dpi": float(payload["dpi"]),
                "sensitivity": float(payload["sensitivity"]),
                "zoom_ratio": float(payload.get("zoom_ratio", 1.0)),
                "zoom_mode": payload.get("zoom_mode", "custom"),
                "m_yaw": float(payload.get("m_yaw", 0.022)),
                "res_w": int(payload.get("res_w", 1920)),
                "res_h": int(payload.get("res_h", 1080)),
                "aspect_mode": payload.get("aspect_mode", "16:9"),
                "cm_360": round(float(payload["cm_360"]), 2),
                "edpi": round(
                    float(payload["edpi"])
                    if payload.get("edpi") is not None
                    else float(payload["dpi"]) * float(payload["sensitivity"]),
                    2,
                ),
                "note": str(payload.get("note", "")).strip(),
                "created_at": int(time.time()),
            }
            state["profiles"].insert(0, item)
            state["settings"]["active_profile_id"] = item["id"]
            self._atomic_write(state)
            return item

    def activate_profile(self, profile_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            state = self._load()
            for item in state["profiles"]:
                if item["id"] == profile_id:
                    state["settings"]["active_profile_id"] = profile_id
                    state["settings"]["dpi"] = item.get("dpi", state["settings"]["dpi"])
                    self._atomic_write(state)
                    return item
            return None

    def delete_profile(self, profile_id: str) -> bool:
        with self._lock:
            state = self._load()
            before = len(state["profiles"])
            state["profiles"] = [p for p in state["profiles"] if p["id"] != profile_id]
            if len(state["profiles"]) == before:
                return False
            if state["settings"].get("active_profile_id") == profile_id:
                state["settings"]["active_profile_id"] = (
                    state["profiles"][0]["id"] if state["profiles"] else None
                )
            self._atomic_write(state)
            return True

    def list_custom_games(self) -> List[Dict[str, Any]]:
        with self._lock:
            return list(self._load()["custom_games"])

    def add_custom_game(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            state = self._load()
            raw_procs = payload.get("processes") or []
            if isinstance(raw_procs, str):
                procs = [p.strip() for p in raw_procs.replace(";", ",").split(",") if p.strip()]
            else:
                procs = [str(p).strip() for p in raw_procs if str(p).strip()]
            item = {
                "id": f"custom-{uuid.uuid4().hex[:8]}",
                "name": str(payload["name"]).strip(),
                "short_name": str(payload.get("short_name") or payload["name"]).strip()[:14],
                "category": str(payload.get("category") or "自定义游戏").strip(),
                "yaw": float(payload["yaw"]),
                "supports_m_yaw": False,
                "supports_multiplier_unit": False,
                "fov_type": payload.get("fov_type", "hfov_16_9"),
                "default_fov": float(payload.get("default_fov", 103.0)),
                "min_fov": 50.0,
                "max_fov": 140.0,
                "default_sens": float(payload.get("default_sens", 1.0)),
                "sens_step": 0.01,
                "sens_decimals": 4,
                "processes": procs,
                "is_builtin": False,
                "note": str(payload.get("note") or "由 SensCore 实测标定生成").strip(),
                "scopes": [],
                "created_at": int(time.time()),
            }
            state["custom_games"].insert(0, item)
            self._atomic_write(state)
            return item

    def delete_custom_game(self, game_id: str) -> bool:
        with self._lock:
            state = self._load()
            before = len(state["custom_games"])
            state["custom_games"] = [g for g in state["custom_games"] if g["id"] != game_id]
            if len(state["custom_games"]) == before:
                return False
            self._atomic_write(state)
            return True

    def list_psa_sessions(self) -> List[Dict[str, Any]]:
        with self._lock:
            return list(self._load()["psa_sessions"])

    def record_psa_session(self, session: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            state = self._load()
            item = {**session, "id": f"psa-{uuid.uuid4().hex[:8]}", "created_at": int(time.time())}
            state["psa_sessions"].insert(0, item)
            state["psa_sessions"] = state["psa_sessions"][:20]
            self._atomic_write(state)
            return item

    def record_calibration(self, entry: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            state = self._load()
            item = {**entry, "id": f"cal-{uuid.uuid4().hex[:8]}", "created_at": int(time.time())}
            state["calibration_history"].insert(0, item)
            state["calibration_history"] = state["calibration_history"][:20]
            self._atomic_write(state)
            return item
