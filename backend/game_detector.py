"""纯只读游戏进程识别模块（仅使用 CreateToolhelp32Snapshot，零 OpenProcess，反作弊安全）。"""

from __future__ import annotations

import ctypes
import sys
from ctypes import wintypes
from typing import Any, Dict, List, Optional

TH32CS_SNAPPROCESS = 0x00000002
INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value
MAX_PATH = 260


class PROCESSENTRY32W(ctypes.Structure):
    _fields_ = [
        ("dwSize", wintypes.DWORD),
        ("cntUsage", wintypes.DWORD),
        ("th32ProcessID", wintypes.DWORD),
        ("th32DefaultHeapID", ctypes.c_size_t),
        ("th32ModuleID", wintypes.DWORD),
        ("cntThreads", wintypes.DWORD),
        ("th32ParentProcessID", wintypes.DWORD),
        ("pcPriClassBase", ctypes.c_long),
        ("dwFlags", wintypes.DWORD),
        ("szExeFile", wintypes.WCHAR * MAX_PATH),
    ]


def _get_foreground_pid() -> Optional[int]:
    if sys.platform != "win32":
        return None
    try:
        user32 = ctypes.windll.user32
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return None
        pid = wintypes.DWORD(0)
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        return int(pid.value) if pid.value else None
    except Exception:
        return None


def _snapshot_processes() -> List[Dict[str, Any]]:
    if sys.platform != "win32":
        return []
    kernel32 = ctypes.windll.kernel32
    kernel32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    kernel32.Process32FirstW.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
    kernel32.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]

    snap = kernel32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
    if not snap or snap == INVALID_HANDLE_VALUE:
        return []

    procs: List[Dict[str, Any]] = []
    entry = PROCESSENTRY32W()
    entry.dwSize = ctypes.sizeof(PROCESSENTRY32W)
    try:
        if kernel32.Process32FirstW(snap, ctypes.byref(entry)):
            while True:
                procs.append({"pid": int(entry.th32ProcessID), "name": entry.szExeFile})
                if not kernel32.Process32NextW(snap, ctypes.byref(entry)):
                    break
    finally:
        kernel32.CloseHandle(snap)
    return procs


def detect_running_games(all_games: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    """检测当前运行中的内置/自定义 FPS 游戏及其前台状态。"""
    proc_map: Dict[str, Dict[str, Any]] = {}
    for game in all_games.values():
        for pname in game.get("processes", []):
            low = str(pname).strip().lower()
            if low:
                proc_map[low] = game

    if not proc_map:
        return {"detected": [], "foreground_game": None}

    fg_pid = _get_foreground_pid()
    seen_ids = set()
    detected: List[Dict[str, Any]] = []
    foreground_game: Optional[Dict[str, Any]] = None

    for proc in _snapshot_processes():
        low_name = proc["name"].lower()
        game = proc_map.get(low_name)
        if not game:
            continue
        is_fg = fg_pid is not None and proc["pid"] == fg_pid
        gid = game["id"]
        if gid in seen_ids:
            if is_fg:
                for item in detected:
                    if item["game_id"] == gid:
                        item["is_foreground"] = True
                        foreground_game = item
            continue
        seen_ids.add(gid)
        item = {
            "game_id": gid,
            "name": game["name"],
            "short_name": game.get("short_name", game["name"]),
            "process_name": proc["name"],
            "pid": proc["pid"],
            "is_foreground": is_fg,
        }
        detected.append(item)
        if is_fg:
            foreground_game = item

    # 若前台不是游戏但有检测到的游戏，保持 foreground_game 为 None
    return {
        "detected": detected,
        "foreground_game": foreground_game,
    }
