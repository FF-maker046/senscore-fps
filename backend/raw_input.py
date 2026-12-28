"""Windows Raw Input 只读鼠标硬件位移监听模块（零注入、零拦截、支持全局热键 F8）。"""

from __future__ import annotations

import ctypes
import math
import sys
import threading
import time
from ctypes import wintypes
from typing import Any, Dict, Optional

# Win32 常量
WM_DESTROY = 0x0002
WM_INPUT = 0x00FF
WM_HOTKEY = 0x0312
WM_USER_QUIT = 0x8001

HWND_MESSAGE = wintypes.HWND(-3)
RID_INPUT = 0x10000003
RIDEV_INPUTSINK = 0x00000100
RIDEV_REMOVE = 0x00000001
RIM_TYPEMOUSE = 0
MOUSE_MOVE_ABSOLUTE = 0x01
HID_USAGE_PAGE_GENERIC = 0x01
HID_USAGE_GENERIC_MOUSE = 0x02

HOTKEY_ID_TOGGLE = 1
VK_F8 = 0x77
MOD_NOREPEAT = 0x4000

PM_REMOVE = 0x0001
CM_PER_INCH = 2.54

LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)


class RAWINPUTDEVICE(ctypes.Structure):
    _fields_ = [
        ("usUsagePage", wintypes.USHORT),
        ("usUsage", wintypes.USHORT),
        ("dwFlags", wintypes.DWORD),
        ("hwndTarget", wintypes.HWND),
    ]


class RAWINPUTHEADER(ctypes.Structure):
    _fields_ = [
        ("dwType", wintypes.DWORD),
        ("dwSize", wintypes.DWORD),
        ("hDevice", wintypes.HANDLE),
        ("wParam", wintypes.WPARAM),
    ]


class _RAWMOUSE_BUTTONS(ctypes.Structure):
    _fields_ = [
        ("usButtonFlags", wintypes.USHORT),
        ("usButtonData", wintypes.USHORT),
    ]


class _RAWMOUSE_UNION(ctypes.Union):
    _fields_ = [
        ("ulButtons", wintypes.ULONG),
        ("buttons", _RAWMOUSE_BUTTONS),
    ]


class RAWMOUSE(ctypes.Structure):
    _anonymous_ = ("_u",)
    _fields_ = [
        ("usFlags", wintypes.USHORT),
        ("_u", _RAWMOUSE_UNION),
        ("ulRawButtons", wintypes.ULONG),
        ("lLastX", wintypes.LONG),
        ("lLastY", wintypes.LONG),
        ("ulExtraInformation", wintypes.ULONG),
    ]


class RAWINPUT(ctypes.Structure):
    _fields_ = [
        ("header", RAWINPUTHEADER),
        ("mouse", RAWMOUSE),
    ]


class WNDCLASSEXW(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.UINT),
        ("style", wintypes.UINT),
        ("lpfnWndProc", WNDPROC),
        ("cbClsExtra", ctypes.c_int),
        ("cbWndExtra", ctypes.c_int),
        ("hInstance", wintypes.HINSTANCE),
        ("hIcon", wintypes.HICON),
        ("hCursor", wintypes.HANDLE),
        ("hbrBackground", wintypes.HBRUSH),
        ("lpszMenuName", wintypes.LPCWSTR),
        ("lpszClassName", wintypes.LPCWSTR),
        ("hIconSm", wintypes.HICON),
    ]


SIZEOF_RAWINPUTHEADER = ctypes.sizeof(RAWINPUTHEADER)
SIZEOF_RAWMOUSE = ctypes.sizeof(RAWMOUSE)


class RawInputMonitor:
    """后台线程只读捕获鼠标 Raw Input 相对位移与全局热键 F8。"""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._thread: Optional[threading.Thread] = None
        self._ready = threading.Event()
        self._hwnd: Optional[int] = None
        self._wndproc_ref: Any = None
        self._running = False

        self.supported = sys.platform == "win32"
        self.active = False
        self.hotkey_registered = False
        self.last_error: Optional[str] = None

        # 录制状态
        self._recording = False
        self._completed_by_hotkey = False
        self._net_dx = 0
        self._net_dy = 0
        self._abs_dx = 0
        self._abs_dy = 0
        self._event_count = 0
        self._started_ts: Optional[float] = None
        self._stopped_ts: Optional[float] = None
        self._last_event_ts: Optional[float] = None

    def launch(self) -> None:
        if not self.supported:
            self.last_error = "当前平台不是 Windows，无法启用 Raw Input 监听"
            return
        with self._lock:
            if self._running:
                return
            self._running = True
            self._ready.clear()
            self._thread = threading.Thread(target=self._run_loop, name="SensCoreRawInput", daemon=True)
            self._thread.start()
        self._ready.wait(timeout=3.0)

    def shutdown(self) -> None:
        with self._lock:
            if not self._running:
                return
            self._running = False
            hwnd = self._hwnd
        if hwnd and self.supported:
            try:
                user32 = ctypes.windll.user32
                user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
                user32.PostMessageW(wintypes.HWND(hwnd), WM_USER_QUIT, 0, 0)
            except Exception:
                pass
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        self._thread = None
        self._hwnd = None
        self.active = False
        self.hotkey_registered = False

    def start(self) -> Dict[str, Any]:
        with self._lock:
            self._reset_counters_locked()
            self._recording = True
            self._completed_by_hotkey = False
            self._started_ts = time.time()
            self._stopped_ts = None
        return self.get_snapshot()

    def stop(self, by_hotkey: bool = False) -> Dict[str, Any]:
        with self._lock:
            if self._recording:
                self._recording = False
                self._stopped_ts = time.time()
                self._completed_by_hotkey = by_hotkey
        return self.get_snapshot()

    def reset(self) -> Dict[str, Any]:
        with self._lock:
            self._recording = False
            self._completed_by_hotkey = False
            self._reset_counters_locked()
        return self.get_snapshot()

    def _reset_counters_locked(self) -> None:
        self._net_dx = 0
        self._net_dy = 0
        self._abs_dx = 0
        self._abs_dy = 0
        self._event_count = 0
        self._started_ts = None
        self._stopped_ts = None
        self._last_event_ts = None

    def toggle_from_hotkey(self) -> None:
        with self._lock:
            if self._recording:
                self._recording = False
                self._stopped_ts = time.time()
                self._completed_by_hotkey = True
            else:
                self._reset_counters_locked()
                self._recording = True
                self._completed_by_hotkey = False
                self._started_ts = time.time()

    def get_snapshot(self, dpi: float = 800.0) -> Dict[str, Any]:
        safe_dpi = float(dpi) if dpi and float(dpi) > 0 else 800.0
        with self._lock:
            now = time.time()
            if self._started_ts is None:
                elapsed = 0.0
            elif self._recording:
                elapsed = max(0.0, now - self._started_ts)
            else:
                elapsed = max(0.0, (self._stopped_ts or now) - self._started_ts)

            net_dx = self._net_dx
            net_dy = self._net_dy
            abs_dx = self._abs_dx
            abs_dy = self._abs_dy
            event_count = self._event_count
            recording = self._recording
            possible_blocked = recording and elapsed >= 2.5 and event_count == 0
            euclid_counts = math.hypot(net_dx, net_dy)
            net_distance_cm = abs(net_dx) / safe_dpi * CM_PER_INCH
            euclid_distance_cm = euclid_counts / safe_dpi * CM_PER_INCH

            return {
                "supported": self.supported,
                "active": self.active,
                "hotkey_registered": self.hotkey_registered,
                "hotkey_label": "F8",
                "recording": recording,
                "completed_by_hotkey": self._completed_by_hotkey,
                "net_dx": net_dx,
                "net_dy": net_dy,
                "abs_dx": abs_dx,
                "abs_dy": abs_dy,
                "euclid_counts": round(euclid_counts, 2),
                "net_distance_cm": round(net_distance_cm, 3),
                "euclid_distance_cm": round(euclid_distance_cm, 3),
                "event_count": event_count,
                "elapsed_sec": round(elapsed, 2),
                "possible_blocked": possible_blocked,
                "last_error": self.last_error,
            }

    def _run_loop(self) -> None:
        user32 = ctypes.windll.user32
        kernel32 = ctypes.windll.kernel32

        user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
        user32.DefWindowProcW.restype = LRESULT
        user32.GetRawInputData.argtypes = [
            wintypes.HANDLE,
            wintypes.UINT,
            ctypes.c_void_p,
            ctypes.POINTER(wintypes.UINT),
            wintypes.UINT,
        ]
        user32.GetRawInputData.restype = wintypes.UINT
        user32.RegisterRawInputDevices.argtypes = [ctypes.POINTER(RAWINPUTDEVICE), wintypes.UINT, wintypes.UINT]
        user32.RegisterRawInputDevices.restype = wintypes.BOOL
        user32.RegisterClassExW.argtypes = [ctypes.POINTER(WNDCLASSEXW)]
        user32.RegisterClassExW.restype = wintypes.ATOM
        user32.UnregisterClassW.argtypes = [wintypes.LPCWSTR, wintypes.HINSTANCE]
        user32.UnregisterClassW.restype = wintypes.BOOL
        user32.CreateWindowExW.argtypes = [
            wintypes.DWORD,
            wintypes.LPCWSTR,
            wintypes.LPCWSTR,
            wintypes.DWORD,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
            wintypes.HWND,
            wintypes.HMENU,
            wintypes.HINSTANCE,
            wintypes.LPVOID,
        ]
        user32.CreateWindowExW.restype = wintypes.HWND
        user32.DestroyWindow.argtypes = [wintypes.HWND]
        user32.DestroyWindow.restype = wintypes.BOOL
        user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
        user32.PostMessageW.restype = wintypes.BOOL
        user32.RegisterHotKey.argtypes = [wintypes.HWND, ctypes.c_int, wintypes.UINT, wintypes.UINT]
        user32.RegisterHotKey.restype = wintypes.BOOL
        user32.UnregisterHotKey.argtypes = [wintypes.HWND, ctypes.c_int]
        user32.UnregisterHotKey.restype = wintypes.BOOL
        user32.GetMessageW.argtypes = [ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT]
        user32.GetMessageW.restype = wintypes.BOOL
        user32.TranslateMessage.argtypes = [ctypes.POINTER(wintypes.MSG)]
        user32.DispatchMessageW.argtypes = [ctypes.POINTER(wintypes.MSG)]
        kernel32.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]
        kernel32.GetModuleHandleW.restype = wintypes.HMODULE

        buf_size = ctypes.sizeof(RAWINPUT) + 64
        raw_buf = ctypes.create_string_buffer(buf_size)

        def wndproc(hwnd: int, msg: int, wparam: int, lparam: int) -> int:
            if msg == WM_INPUT:
                size = wintypes.UINT(buf_size)
                ret = user32.GetRawInputData(
                    wintypes.HANDLE(lparam),
                    RID_INPUT,
                    raw_buf,
                    ctypes.byref(size),
                    SIZEOF_RAWINPUTHEADER,
                )
                if ret != 0xFFFFFFFF and ret >= SIZEOF_RAWINPUTHEADER + SIZEOF_RAWMOUSE:
                    header = RAWINPUTHEADER.from_buffer_copy(raw_buf, 0)
                    if header.dwType == RIM_TYPEMOUSE:
                        mouse = RAWMOUSE.from_buffer_copy(raw_buf, SIZEOF_RAWINPUTHEADER)
                        if (mouse.usFlags & MOUSE_MOVE_ABSOLUTE) == 0:
                            dx = int(mouse.lLastX)
                            dy = int(mouse.lLastY)
                            if dx != 0 or dy != 0:
                                with self._lock:
                                    if self._recording:
                                        self._net_dx += dx
                                        self._net_dy += dy
                                        self._abs_dx += abs(dx)
                                        self._abs_dy += abs(dy)
                                        self._event_count += 1
                                        self._last_event_ts = time.time()
                return 0
            if msg == WM_HOTKEY and wparam == HOTKEY_ID_TOGGLE:
                self.toggle_from_hotkey()
                return 0
            if msg == WM_USER_QUIT:
                user32.DestroyWindow(wintypes.HWND(hwnd))
                return 0
            if msg == WM_DESTROY:
                user32.PostQuitMessage(0)
                return 0
            return int(user32.DefWindowProcW(wintypes.HWND(hwnd), msg, wparam, lparam))

        self._wndproc_ref = WNDPROC(wndproc)
        hinst = kernel32.GetModuleHandleW(None)
        class_name = f"SensCoreRawInputClass_{id(self)}"

        wc = WNDCLASSEXW()
        wc.cbSize = ctypes.sizeof(WNDCLASSEXW)
        wc.lpfnWndProc = self._wndproc_ref
        wc.hInstance = hinst
        wc.lpszClassName = class_name
        atom = user32.RegisterClassExW(ctypes.byref(wc))
        if not atom:
            err = ctypes.get_last_error()
            self.last_error = f"注册隐藏窗口类失败 (err={err})"
            self._ready.set()
            return

        hwnd = user32.CreateWindowExW(
            0, class_name, "SensCoreRawInput", 0, 0, 0, 0, 0, HWND_MESSAGE, None, hinst, None
        )
        if not hwnd:
            self.last_error = "创建 HWND_MESSAGE 隐藏窗口失败"
            user32.UnregisterClassW(class_name, hinst)
            self._ready.set()
            return

        self._hwnd = int(hwnd)

        rid = RAWINPUTDEVICE()
        rid.usUsagePage = HID_USAGE_PAGE_GENERIC
        rid.usUsage = HID_USAGE_GENERIC_MOUSE
        rid.dwFlags = RIDEV_INPUTSINK
        rid.hwndTarget = hwnd
        if not user32.RegisterRawInputDevices(ctypes.byref(rid), 1, ctypes.sizeof(RAWINPUTDEVICE)):
            self.last_error = "RegisterRawInputDevices 失败"
        else:
            self.active = True

        # 注册全局热键 F8（失败不崩溃，仍可使用页面按钮）
        if user32.RegisterHotKey(hwnd, HOTKEY_ID_TOGGLE, MOD_NOREPEAT, VK_F8):
            self.hotkey_registered = True
        else:
            # 某些系统/软件已占用 F8，保持 active=True 但提示热键不可用
            self.hotkey_registered = False

        self._ready.set()

        msg = wintypes.MSG()
        try:
            while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                user32.TranslateMessage(ctypes.byref(msg))
                user32.DispatchMessageW(ctypes.byref(msg))
        finally:
            try:
                if self.hotkey_registered:
                    user32.UnregisterHotKey(hwnd, HOTKEY_ID_TOGGLE)
                rid_remove = RAWINPUTDEVICE()
                rid_remove.usUsagePage = HID_USAGE_PAGE_GENERIC
                rid_remove.usUsage = HID_USAGE_GENERIC_MOUSE
                rid_remove.dwFlags = RIDEV_REMOVE
                rid_remove.hwndTarget = None
                user32.RegisterRawInputDevices(ctypes.byref(rid_remove), 1, ctypes.sizeof(RAWINPUTDEVICE))
                user32.UnregisterClassW(class_name, hinst)
            except Exception:
                pass
            self.active = False
            self.hotkey_registered = False
            self._hwnd = None


raw_input_monitor = RawInputMonitor()


SPI_GETMOUSE = 0x0003
SPI_GETMOUSESPEED = 0x0070


def inspect_windows_mouse_env() -> Dict[str, Any]:
    """只读检测 Windows 指针速度（标准 6/11 为 10）与「提高指针精确度」鼠标加速状态。"""
    if sys.platform != "win32":
        return {
            "supported": False,
            "pointer_speed": None,
            "is_standard_speed": True,
            "ep_precision_enabled": False,
            "raw_thresholds": None,
            "healthy": True,
            "advice": "当前平台非 Windows，已跳过系统指针环境检测。",
        }
    try:
        user32 = ctypes.windll.user32
        user32.SystemParametersInfoW.argtypes = [wintypes.UINT, wintypes.UINT, ctypes.c_void_p, wintypes.UINT]
        user32.SystemParametersInfoW.restype = wintypes.BOOL

        speed = ctypes.c_int(0)
        ok_speed = bool(user32.SystemParametersInfoW(SPI_GETMOUSESPEED, 0, ctypes.byref(speed), 0))
        mouse_params = (ctypes.c_int * 3)(0, 0, 0)
        ok_accel = bool(user32.SystemParametersInfoW(SPI_GETMOUSE, 0, ctypes.byref(mouse_params), 0))

        ptr_speed = int(speed.value) if ok_speed else None
        ep_enabled = bool(mouse_params[2] != 0) if ok_accel else False
        is_std_speed = (ptr_speed == 10) if ptr_speed is not None else True

        issues: list[str] = []
        if ep_enabled:
            issues.append("检测到已开启「提高指针精确度」（Windows 鼠标加速），部分非 Raw Input 场景会导致甩枪速度不稳定，建议关闭。")
        if ptr_speed is not None and ptr_speed != 10:
            issues.append(f"当前 Windows 指针速度为 {ptr_speed}/20（非标准 6/11 即 10/20），建议调回第 6 格保持 1:1 无缩放。")

        healthy = len(issues) == 0
        advice = "Windows 指针环境健康（6/11 标准无缩放，已关闭系统鼠标加速）。" if healthy else " ".join(issues)
        return {
            "supported": True,
            "pointer_speed": ptr_speed,
            "is_standard_speed": is_std_speed,
            "ep_precision_enabled": ep_enabled,
            "raw_thresholds": [int(mouse_params[0]), int(mouse_params[1]), int(mouse_params[2])] if ok_accel else None,
            "healthy": healthy,
            "advice": advice,
        }
    except Exception as exc:
        return {
            "supported": False,
            "pointer_speed": None,
            "is_standard_speed": True,
            "ep_precision_enabled": False,
            "raw_thresholds": None,
            "healthy": True,
            "advice": f"无法读取系统鼠标参数：{exc}",
        }
