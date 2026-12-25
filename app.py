"""SensCore 桌面应用启动入口（FastAPI 后端 + Edge 独立应用窗口，关闭窗口自动清理后台进程）。"""

from __future__ import annotations

import argparse
import os
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path
from typing import Optional

import uvicorn

PROJECT_ROOT = Path(__file__).resolve().parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import backend.server as server_module  # noqa: E402
from backend.raw_input import raw_input_monitor  # noqa: E402
from backend.server import app  # noqa: E402

EDGE_CANDIDATES = (
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
)


def _find_edge() -> Optional[str]:
    for path in EDGE_CANDIDATES:
        if os.path.isfile(path):
            return path
    return None


def _is_port_free(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


def _pick_port(preferred: int = 18765) -> int:
    for p in range(preferred, preferred + 20):
        if _is_port_free(p):
            return p
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _wait_for_health(url: str, timeout: float = 10.0) -> bool:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with opener.open(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.15)
    return False


def _is_edge_lock_active(profile_dir: Path) -> bool:
    lock_file = profile_dir / "Lockfile"
    if not lock_file.exists():
        return False
    try:
        with open(lock_file, "r+b"):
            return False
    except OSError:
        return True


def main() -> int:
    parser = argparse.ArgumentParser(description="SensCore CS2 专精 FPS 灵敏度助手")
    parser.add_argument("--server-only", action="store_true", help="仅启动本地 HTTP 服务，不打开桌面窗口")
    parser.add_argument("--port", type=int, default=18765, help="指定监听端口（默认 18765，占用时自动顺延）")
    args = parser.parse_args()

    port = args.port if (args.server_only and _is_port_free(args.port)) else _pick_port(args.port)
    url = f"http://127.0.0.1:{port}"

    config = uvicorn.Config(
        app,
        host="127.0.0.1",
        port=port,
        log_level="warning",
        access_log=False,
    )
    server = uvicorn.Server(config)

    if args.server_only:
        print(f"SensCore 服务已启动: {url}")
        try:
            server.run()
        except KeyboardInterrupt:
            pass
        finally:
            raw_input_monitor.shutdown()
        return 0

    server_thread = threading.Thread(target=server.run, name="SensCoreUvicorn", daemon=True)
    server_thread.start()

    if not _wait_for_health(f"{url}/api/health", timeout=12.0):
        print("错误：SensCore 本地服务未能按时启动。")
        server.should_exit = True
        raw_input_monitor.shutdown()
        return 1

    edge_path = _find_edge()
    proc: Optional[subprocess.Popen] = None

    def _handle_signal(_sig, _frame) -> None:
        server.should_exit = True
        raw_input_monitor.shutdown()
        if proc and proc.poll() is None:
            try:
                proc.terminate()
            except Exception:
                pass

    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)

    try:
        if edge_path:
            profile_dir = PROJECT_ROOT / ".runtime" / "edge_profile"
            profile_dir.mkdir(parents=True, exist_ok=True)
            cmd = [
                edge_path,
                f"--app={url}",
                f"--user-data-dir={profile_dir}",
                "--window-size=1360,900",
                "--no-first-run",
                "--no-default-browser-check",
                "--no-proxy-server",
                "--disable-background-mode",
                "--disable-extensions",
                "--new-window",
                "--disable-features=TranslateUI",
            ]
            launched_at = time.time()
            proc = subprocess.Popen(cmd)
            proc.wait()

            # 若 Edge 主进程交接导致 proc 在 5 秒内提前退出，则依赖锁文件与前端心跳保活
            if time.time() - launched_at < 5.0:
                time.sleep(2.0)
                while server_thread.is_alive():
                    idle = time.time() - server_module.LAST_REQUEST_TS
                    if _is_edge_lock_active(profile_dir) or idle < 10.0:
                        time.sleep(1.0)
                    else:
                        break
        else:
            webbrowser.open(url)
            print(f"未检测到 Edge 浏览器，已在默认浏览器中打开: {url}")
            print("按 Ctrl+C 退出服务。")
            while server_thread.is_alive():
                time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.should_exit = True
        raw_input_monitor.shutdown()
        server_thread.join(timeout=3.0)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
