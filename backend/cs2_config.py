"""CS2 本地 cfg 目录只读探测、参数解析与独立 senscore_cs2.cfg 安全导出。"""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

try:
    import winreg
except ImportError:  # pragma: no cover
    winreg = None  # type: ignore[assignment]

CS2_REL_CFG = Path("steamapps") / "common" / "Counter-Strike Global Offensive" / "game" / "csgo" / "cfg"
EXPORT_FILENAME = "senscore_cs2.cfg"

_CMD_PATTERNS = {
    "sensitivity": re.compile(r'^\s*sensitivity\s+"?([0-9]+(?:\.[0-9]+)?)"?', re.IGNORECASE),
    "zoom_sensitivity_ratio": re.compile(
        r'^\s*zoom_sensitivity_ratio(?:_mouse)?\s+"?([0-9]+(?:\.[0-9]+)?)"?', re.IGNORECASE
    ),
    "m_yaw": re.compile(r'^\s*m_yaw\s+"?([0-9]+(?:\.[0-9]+)?)"?', re.IGNORECASE),
}


def _extract_library_paths(steam_path: Path) -> List[Path]:
    libs: List[Path] = [steam_path]
    vdf = steam_path / "steamapps" / "libraryfolders.vdf"
    if vdf.is_file():
        try:
            text = vdf.read_text(encoding="utf-8", errors="ignore")
            for match in re.finditer(r'"path"\s+"([^"]+)"', text):
                raw = match.group(1).replace("\\\\", "\\")
                p = Path(raw)
                if p not in libs:
                    libs.append(p)
        except OSError:
            pass
    return libs


def detect_cs2_cfg_dir() -> Optional[Path]:
    """只读探测本机 CS2 的 game\\csgo\\cfg 目录，未找到返回 None。"""
    candidates: List[Path] = []
    if winreg is not None:
        for hive, subkey, name in (
            (winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Valve\Steam", "InstallPath"),
        ):
            try:
                with winreg.OpenKey(hive, subkey) as key:
                    val, _ = winreg.QueryValueEx(key, name)
                    if val:
                        for lib in _extract_library_paths(Path(val)):
                            candidates.append(lib / CS2_REL_CFG)
            except OSError:
                continue

    # 补充常见盘符默认路径
    for base in (
        r"C:\Program Files (x86)\Steam",
        r"C:\Steam",
        r"D:\Steam",
        r"D:\SteamLibrary",
        r"E:\Steam",
        r"E:\SteamLibrary",
        r"F:\SteamLibrary",
    ):
        p = Path(base) / CS2_REL_CFG
        if p not in candidates:
            candidates.append(p)

    for cand in candidates:
        if cand.is_dir():
            return cand
    return None


def _parse_cfg_file(file_path: Path) -> Dict[str, float]:
    found: Dict[str, float] = {}
    if not file_path.is_file():
        return found
    try:
        content = file_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return found

    for line in content.splitlines():
        stripped = line.split("//", 1)[0].strip()
        if not stripped:
            continue
        for key, pattern in _CMD_PATTERNS.items():
            m = pattern.match(stripped)
            if m:
                try:
                    found[key] = float(m.group(1))
                except ValueError:
                    pass
    return found


def read_existing_cs2_settings(cfg_dir: Path) -> Dict[str, Any]:
    """只读扫描 senscore_cs2.cfg / autoexec.cfg 中的灵敏度相关设置。"""
    sources: List[Dict[str, Any]] = []
    merged: Dict[str, float] = {}
    for fname in ("autoexec.cfg", EXPORT_FILENAME):
        fpath = cfg_dir / fname
        if fpath.is_file():
            parsed = _parse_cfg_file(fpath)
            if parsed:
                sources.append({"file": fname, "path": str(fpath), "values": parsed})
                merged.update(parsed)
    return {
        "cfg_dir": str(cfg_dir),
        "found_files": sources,
        "merged": merged,
    }


def export_senscore_cfg(
    cfg_dir: Path,
    sensitivity: float,
    zoom_ratio: float,
    m_yaw: float = 0.022,
) -> Dict[str, Any]:
    """仅导出独立的 senscore_cs2.cfg，绝不覆写用户的 autoexec.cfg。"""
    target_dir = Path(cfg_dir).resolve()
    if not target_dir.is_dir():
        raise FileNotFoundError(f"CS2 cfg 目录不存在: {target_dir}")

    # 安全限制：只允许写入名为 cfg 的目录
    if target_dir.name.lower() != "cfg":
        raise ValueError("出于安全考虑，仅允许导出到 CS2 的 cfg 目录内")

    sens_fmt = f"{float(sensitivity):.4f}".rstrip("0").rstrip(".") or "1.0"
    zoom_fmt = f"{float(zoom_ratio):.6f}".rstrip("0").rstrip(".") or "1.0"
    myaw_fmt = f"{float(m_yaw):.5f}".rstrip("0").rstrip(".") or "0.022"

    content = "\n".join(
        [
            "// ========================================================",
            "// 由 SensCore 自动生成的独立 CS2 灵敏度配置",
            "// 本文件绝不会覆盖您的 autoexec.cfg",
            "// 使用方法：游戏内控制台输入 `exec senscore_cs2`",
            "// 或在 Steam CS2 启动项中加入 `+exec senscore_cs2`",
            "// ========================================================",
            f"sensitivity {sens_fmt}",
            f"zoom_sensitivity_ratio {zoom_fmt}",
            f"m_yaw {myaw_fmt}",
            "echo [SensCore] CS2 sensitivity profile loaded!",
            "",
        ]
    )

    out_path = target_dir / EXPORT_FILENAME
    out_path.write_text(content, encoding="utf-8")
    return {
        "path": str(out_path),
        "filename": EXPORT_FILENAME,
        "console_load_cmd": "exec senscore_cs2",
        "launch_option": "+exec senscore_cs2",
    }
