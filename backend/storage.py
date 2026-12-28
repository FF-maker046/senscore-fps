"""本地 JSON 持久化存储（原子写入，支持通过路径参数/环境变量隔离测试）。"""

from __future__ import annotations

import json
import math
import os
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_PATH = PROJECT_ROOT / "data" / "state.json"


class StateError(RuntimeError):
    """本地数据不可用，禁止用新档案覆盖原文件。"""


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
        "challenge_records": [],
    }


class LocalStore:
    """线程安全的本地 JSON 存储管理器。"""

    def __init__(self, path: Optional[Path] = None) -> None:
        env_path = os.environ.get("SENSCORE_DATA_PATH")
        self.path = Path(path) if path is not None else (Path(env_path) if env_path else DEFAULT_DATA_PATH)
        self.backup = self.path.with_name(self.path.name + ".bak")
        self.recovery_notice: Optional[str] = None
        self._lock = threading.Lock()
        if not self.path.exists() and not self.backup.exists():
            self._atomic_write(_default_state())

    @staticmethod
    def _replace(path: Path, content: bytes) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        fh = tempfile.NamedTemporaryFile(dir=path.parent, prefix=path.name + ".", suffix=".tmp", delete=False)
        tmp = Path(fh.name)
        try:
            with fh:
                fh.write(content)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)

    @staticmethod
    def _decode(content: bytes) -> Dict[str, Any]:
        data = json.loads(content.decode("utf-8-sig"))
        if not isinstance(data, dict) or not isinstance(data.get("settings"), dict):
            raise ValueError("个人设置格式不正确")
        defaults = _default_state()
        for key in ("profiles", "custom_games", "psa_sessions", "calibration_history", "challenge_records"):
            items = data.setdefault(key, defaults[key])
            if not isinstance(items, list) or not all(isinstance(item, dict) for item in items):
                raise ValueError(f"{key} 格式不正确")
        for key, value in defaults["settings"].items():
            data["settings"].setdefault(key, value)

        def require_positive(item: Dict[str, Any], *keys: str) -> None:
            for key in keys:
                value = item.get(key)
                if type(value) not in (int, float) or not (0 < value < math.inf):
                    raise ValueError(f"{key} 数值不正确")

        require_positive(data["settings"], "dpi", "pad_width_cm")
        for item in data["profiles"] + data["custom_games"]:
            if not all(isinstance(item.get(k), str) and item[k] for k in ("id", "name")):
                raise ValueError("档位或自定义游戏缺少标识和名称")
        for profile in data["profiles"]:
            for key in ("game_id", "m_yaw", "res_w", "res_h", "aspect_mode"):
                profile.setdefault(key, defaults["profiles"][0][key])
            profile.setdefault("zoom_ratio", 1.0)
            profile.setdefault("zoom_mode", "custom")
            require_positive(profile, "dpi", "sensitivity", "m_yaw", "zoom_ratio", "res_w", "res_h")
            if not isinstance(profile.get("aspect_mode"), str):
                raise ValueError("档位缺少画面比例")
        for game in data["custom_games"]:
            require_positive(game, "yaw")
            if not isinstance(game.get("processes", []), list):
                raise ValueError("自定义游戏的进程列表格式不正确")
        return data

    def _atomic_write(self, data: Dict[str, Any]) -> None:
        try:
            content = json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False).encode("utf-8")
            self._decode(content)
            if self.path.exists():
                previous = self.path.read_bytes()
                self._decode(previous)
                self._replace(self.backup, previous)
            self._replace(self.path, content)
        except (OSError, ValueError) as exc:
            raise StateError("无法保存个人设置，请检查数据文件和目录权限。") from exc

    def _load(self) -> Dict[str, Any]:
        try:
            original = self.path.read_bytes()
        except FileNotFoundError:
            original = None
        except OSError as exc:
            raise StateError("无法读取个人设置，请检查数据文件权限。") from exc
        if original is not None:
            try:
                return self._decode(original)
            except ValueError:
                pass
        # 只在文件缺失或解析失败时恢复，临时读写错误不能触发重置。
        try:
            previous = self.backup.read_bytes()
            recovered = self._decode(previous)
            if original is not None:
                damaged = self.path.with_name(f"{self.path.name}.corrupt-{uuid.uuid4().hex[:8]}")
                self._replace(damaged, original)
            self._replace(self.path, previous)
            self.recovery_notice = "个人数据文件异常，已从上一次有效备份恢复。请核对最近保存的档位。"
            return recovered
        except (OSError, ValueError) as exc:
            raise StateError("个人数据无法恢复。请检查 state.json 和 state.json.bak，原文件未被重置。") from exc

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
            state["settings"]["dpi"] = item["dpi"]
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
                if state["profiles"]:
                    state["settings"]["dpi"] = state["profiles"][0]["dpi"]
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

    def update_custom_game(self, game_id: str, payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        with self._lock:
            state = self._load()
            for item in state["custom_games"]:
                if item["id"] == game_id:
                    raw_procs = payload.get("processes")
                    if raw_procs is not None:
                        if isinstance(raw_procs, str):
                            procs = [p.strip() for p in raw_procs.replace(";", ",").split(",") if p.strip()]
                        else:
                            procs = [str(p).strip() for p in raw_procs if str(p).strip()]
                        item["processes"] = procs
                    if payload.get("name") is not None:
                        name = str(payload["name"]).strip()
                        if name:
                            item["name"] = name
                            item["short_name"] = str(payload.get("short_name") or name).strip()[:14]
                    if payload.get("category") is not None:
                        item["category"] = str(payload["category"]).strip() or "自定义游戏"
                    if payload.get("yaw") is not None:
                        item["yaw"] = float(payload["yaw"])
                    if payload.get("fov_type") is not None:
                        item["fov_type"] = str(payload["fov_type"])
                    if payload.get("default_fov") is not None:
                        item["default_fov"] = float(payload["default_fov"])
                    if payload.get("note") is not None:
                        item["note"] = str(payload["note"]).strip()
                    self._atomic_write(state)
                    return item
            return None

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

    def list_challenges(self) -> List[Dict[str, Any]]:
        with self._lock:
            return list(self._load()["challenge_records"])

    def record_challenge(self, entry: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            state = self._load()
            item = {
                "id": f"chl-{uuid.uuid4().hex[:8]}",
                "score": int(entry["score"]),
                "kills": int(entry.get("kills", 0)),
                "accuracy_pct": round(float(entry.get("accuracy_pct", 0.0)), 1),
                "headshot_pct": round(float(entry.get("headshot_pct", 0.0)), 1),
                "on_target_pct": round(float(entry.get("on_target_pct", 0.0)), 1),
                "avg_ttk_ms": round(float(entry.get("avg_ttk_ms", 0.0)), 0),
                "dpi": float(entry["dpi"]),
                "sensitivity": float(entry["sensitivity"]),
                "cm_360": round(float(entry["cm_360"]), 2),
                "weapon_id": str(entry.get("weapon_id", "ak47")),
                "created_at": int(time.time()),
            }
            records = state["challenge_records"] + [item]
            records.sort(key=lambda r: (r.get("score", 0), r.get("headshot_pct", 0)), reverse=True)
            state["challenge_records"] = records[:30]
            self._atomic_write(state)
            return item

    def export_bundle(self) -> Dict[str, Any]:
        with self._lock:
            state = self._load()
            return {
                "schema": "senscore-backup-v1",
                "exported_at": int(time.time()),
                "settings": state["settings"],
                "profiles": state["profiles"],
                "custom_games": state["custom_games"],
                "challenge_records": state["challenge_records"],
            }

    def import_bundle(self, bundle: Dict[str, Any], merge: bool = True) -> Dict[str, Any]:
        if not isinstance(bundle, dict):
            raise ValueError("备份文件格式不正确")
        with self._lock:
            current = self._load()
            candidate = {
                "settings": bundle.get("settings") if isinstance(bundle.get("settings"), dict) else dict(current["settings"]),
                "profiles": bundle.get("profiles") if isinstance(bundle.get("profiles"), list) else [],
                "custom_games": bundle.get("custom_games") if isinstance(bundle.get("custom_games"), list) else [],
                "psa_sessions": current.get("psa_sessions", []),
                "calibration_history": current.get("calibration_history", []),
                "challenge_records": bundle.get("challenge_records") if isinstance(bundle.get("challenge_records"), list) else [],
            }
            if merge:
                def _merge_list(existing: List[Dict[str, Any]], incoming: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
                    seen_ids = {str(x.get("id")) for x in existing}
                    out = list(existing)
                    for item in incoming:
                        if not isinstance(item, dict):
                            continue
                        iid = str(item.get("id") or "")
                        if iid and iid in seen_ids:
                            continue
                        out.append(item)
                        if iid:
                            seen_ids.add(iid)
                    return out

                next_state = {
                    "settings": dict(current["settings"]),
                    "profiles": _merge_list(current["profiles"], candidate["profiles"]),
                    "custom_games": _merge_list(current["custom_games"], candidate["custom_games"]),
                    "psa_sessions": current["psa_sessions"],
                    "calibration_history": current["calibration_history"],
                    "challenge_records": sorted(
                        _merge_list(current["challenge_records"], candidate["challenge_records"]),
                        key=lambda r: (r.get("score", 0), r.get("headshot_pct", 0)),
                        reverse=True,
                    )[:30],
                }
            else:
                next_state = candidate

            encoded = json.dumps(next_state, ensure_ascii=False, indent=2, allow_nan=False).encode("utf-8")
            validated = self._decode(encoded)
            self._atomic_write(validated)
            return {
                "profiles_count": len(validated["profiles"]),
                "custom_games_count": len(validated["custom_games"]),
                "challenges_count": len(validated["challenge_records"]),
            }
